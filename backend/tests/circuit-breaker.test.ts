import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  callLlmDetailed,
  getAiProviderStatus,
  resetProviderStateForTests,
  setLlmChainTestHooks,
  setLlmOverrideForTests,
} from '../src/ai/provider.js';

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function geminiOk(text: string): Response {
  return jsonRes({
    candidates: [{ content: { parts: [{ text }] } }],
  });
}

function groqOk(text: string): Response {
  return jsonRes({
    choices: [{ message: { content: text } }],
  });
}

function gemini429(retryAfterSec = 600): Response {
  return jsonRes(
    {
      error: {
        code: 429,
        message: 'Quota exceeded',
        details: [{ retryDelay: `${retryAfterSec}s` }],
      },
    },
    429,
    { 'retry-after': String(retryAfterSec) },
  );
}

describe('Gemini circuit-breaker single-flight hardening & recovery (mocked)', () => {
  afterEach(() => {
    setLlmOverrideForTests(null);
    setLlmChainTestHooks(null);
    resetProviderStateForTests();
  });

  it('1 & 2. allows EXACTLY ONE Gemini recovery probe on simultaneous requests after cooldown while concurrent requests use Groq', async () => {
    let fakeNow = 1_000_000;
    let geminiCalls = 0;
    let groqCalls = 0;
    let releaseProbe!: (res: Response) => void;

    setLlmChainTestHooks({
      nowFn: () => fakeNow,
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-secret-gem-key', groq: 'mock-secret-groq-key' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      maxRetries: 1,
      fetchFn: async (url) => {
        if (url.includes('googleapis')) {
          geminiCalls += 1;
          if (geminiCalls === 1) return gemini429(600);
          // Hold the HALF_OPEN recovery probe open until concurrent requests run!
          return new Promise<Response>((resolve) => {
            releaseProbe = resolve;
          });
        }
        groqCalls += 1;
        return groqOk(`Groq concurrent #${groqCalls}`);
      },
    });

    // Trigger initial 429 -> OPEN (600s cooldown)
    const initial = await callLlmDetailed({ system: 's', user: 'u0' });
    assert.equal(initial?.provider, 'groq');
    assert.equal(geminiCalls, 1);

    // Advance clock past 600s cooldown
    fakeNow += 600_000;

    // Fire 5 simultaneous requests while recovery probe is in flight
    const probePromise = callLlmDetailed({ system: 's', user: 'probe-1' });
    const concurrentPromises = Array.from({ length: 4 }, (_, i) =>
      callLlmDetailed({ system: 's', user: `concurrent-${i}` }),
    );

    // Concurrent requests must immediately fall through to Groq WITHOUT probing Gemini
    const concurrentResults = await Promise.all(concurrentPromises);
    for (const r of concurrentResults) {
      assert.equal(r?.provider, 'groq');
      assert.equal(r?.fellBack, true);
    }
    assert.equal(geminiCalls, 2, 'Only ONE recovery probe may reach Gemini while HALF_OPEN');
    assert.equal(
      getAiProviderStatus().providers.find((p) => p.provider === 'gemini')?.probeInFlight,
      true,
    );

    // Now release the single Gemini probe with HTTP 200 -> CLOSED
    releaseProbe(geminiOk('Gemini probe succeeded!'));
    const probeRes = await probePromise;
    assert.equal(probeRes?.provider, 'gemini');
    assert.equal(probeRes?.fellBack, false);

    const gem = getAiProviderStatus().providers.find((p) => p.provider === 'gemini')!;
    assert.equal(gem.circuitState, 'closed');
    assert.equal(gem.probeInFlight, false);
    assert.equal(groqCalls, 5); // 1 initial + 4 concurrent
  });

  it('3. transitions OPEN -> HALF_OPEN -> CLOSED after 600s cooldown and keeps Gemini as primary', async () => {
    let fakeNow = 2_000_000;
    let geminiCalls = 0;
    let groqCalls = 0;

    setLlmChainTestHooks({
      nowFn: () => fakeNow,
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-gem', groq: 'mock-groq' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      maxRetries: 1,
      fetchFn: async (url) => {
        if (url.includes('googleapis')) {
          geminiCalls += 1;
          return geminiCalls === 1 ? gemini429(600) : geminiOk('Gemini recovered cleanly.');
        }
        groqCalls += 1;
        return groqOk('Groq served during cooldown.');
      },
    });

    const r1 = await callLlmDetailed({ system: 's', user: 'u1' });
    assert.equal(r1?.provider, 'groq');
    assert.equal(geminiCalls, 1);

    fakeNow += 600_000;
    const r2 = await callLlmDetailed({ system: 's', user: 'u2' });
    assert.equal(r2?.provider, 'gemini');
    assert.equal(r2?.fellBack, false);

    // Next request remains on Gemini (Groq untouched)
    fakeNow += 1_000;
    const r3 = await callLlmDetailed({ system: 's', user: 'u3' });
    assert.equal(r3?.provider, 'gemini');
    assert.equal(r3?.fellBack, false);
    assert.equal(geminiCalls, 3);
    assert.equal(groqCalls, 1);
  });

  it('4 & 5. reopens circuit on failed/429 recovery probe preserving Retry-After cooldown while Groq stays live', async () => {
    let fakeNow = 3_000_000;
    let geminiCalls = 0;
    let groqCalls = 0;

    setLlmChainTestHooks({
      nowFn: () => fakeNow,
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-gem', groq: 'mock-groq' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      maxRetries: 2,
      fetchFn: async (url) => {
        if (url.includes('googleapis')) {
          geminiCalls += 1;
          return gemini429(600);
        }
        groqCalls += 1;
        return groqOk('Groq still healthy.');
      },
    });

    await callLlmDetailed({ system: 's', user: 'u1' });
    assert.equal(geminiCalls, 1);

    // Advance 600s -> HALF_OPEN -> probe still 429 -> reopens for another 600s with ZERO retries
    fakeNow += 600_000;
    const r2 = await callLlmDetailed({ system: 's', user: 'u2' });
    assert.equal(r2?.provider, 'groq');
    assert.equal(geminiCalls, 2);
    assert.equal(groqCalls, 2);

    const gem = getAiProviderStatus().providers.find((p) => p.provider === 'gemini')!;
    assert.equal(gem.circuitState, 'open');
    assert.equal(gem.cooldownRemainingMs, 600_000);
    assert.equal(gem.probeInFlight, false);

    // During second 600s cooldown, Groq handles traffic with zero Gemini retries
    fakeNow += 300_000;
    const r3 = await callLlmDetailed({ system: 's', user: 'u3' });
    assert.equal(r3?.provider, 'groq');
    assert.equal(geminiCalls, 2);
  });

  it('6 & 7. releases probe lock safely on timeout / empty response and allows subsequent recovery attempt', async () => {
    let fakeNow = 4_000_000;
    let geminiCalls = 0;
    let mode: '429' | 'timeout' | 'empty' | 'ok' = '429';

    setLlmChainTestHooks({
      nowFn: () => fakeNow,
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-gem', groq: 'mock-groq' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      maxRetries: 1,
      fetchFn: async (url) => {
        if (url.includes('googleapis')) {
          geminiCalls += 1;
          if (mode === '429') return gemini429(60);
          if (mode === 'timeout') {
            const err = new Error('The operation was aborted due to timeout');
            err.name = 'AbortError';
            throw err;
          }
          if (mode === 'empty') {
            return jsonRes({ candidates: [{ content: { parts: [{ text: '   ' }] } }] });
          }
          return geminiOk('Gemini finally recovered!');
        }
        return groqOk('Groq fallback ok.');
      },
    });

    // t=0: 429 opens for 60s
    await callLlmDetailed({ system: 's', user: 'u1' });

    // t=+60s: Probe times out -> lock released, circuit reopens for 30s
    fakeNow += 60_000;
    mode = 'timeout';
    const rTimeout = await callLlmDetailed({ system: 's', user: 'u2' });
    assert.equal(rTimeout?.provider, 'groq');
    let gem = getAiProviderStatus().providers.find((p) => p.provider === 'gemini')!;
    assert.equal(gem.probeInFlight, false);
    assert.equal(gem.circuitState, 'open');
    assert.equal(gem.cooldownRemainingMs, 30_000);

    // t=+90s: Probe returns empty_response -> lock released, circuit reopens for 30s
    fakeNow += 30_000;
    mode = 'empty';
    const rEmpty = await callLlmDetailed({ system: 's', user: 'u3' });
    assert.equal(rEmpty?.provider, 'groq');
    gem = getAiProviderStatus().providers.find((p) => p.provider === 'gemini')!;
    assert.equal(gem.probeInFlight, false);
    assert.equal(gem.circuitState, 'open');

    // t=+120s: Subsequent recovery attempt succeeds -> CLOSED!
    fakeNow += 30_000;
    mode = 'ok';
    const rOk = await callLlmDetailed({ system: 's', user: 'u4' });
    assert.equal(rOk?.provider, 'gemini');
    assert.equal(rOk?.fellBack, false);
    gem = getAiProviderStatus().providers.find((p) => p.provider === 'gemini')!;
    assert.equal(gem.circuitState, 'closed');
    assert.equal(gem.probeInFlight, false);
    assert.equal(geminiCalls, 4);
  });

  it('8. emits sanitized, duplicate-free transition logs containing zero secrets or prompts', async () => {
    const secretGemKey = 'AQ.SuperSecretMockGeminiKey1234567890';
    const secretGroqKey = 'gsk_SuperSecretMockGroqKey1234567890';
    const secretPrompt = 'TOP_SECRET_USER_PROMPT_PAYLOAD';
    const capturedLogs: string[] = [];
    const origInfo = console.info;
    console.info = (...args: unknown[]) => {
      capturedLogs.push(args.map(String).join(' '));
    };

    try {
      let fakeNow = Date.parse('2026-12-26T15:00:00.000Z');
      let geminiCalls = 0;
      setLlmChainTestHooks({
        nowFn: () => fakeNow,
        providers: ['gemini', 'groq'],
        apiKeys: { gemini: secretGemKey, groq: secretGroqKey },
        models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
        maxRetries: 1,
        fetchFn: async (url) => {
          if (url.includes('googleapis')) {
            geminiCalls += 1;
            return geminiCalls === 1 ? gemini429(600) : geminiOk('Recovered');
          }
          return groqOk('Groq ok');
        },
      });

      // 1) CLOSED -> OPEN
      await callLlmDetailed({ system: secretPrompt, user: secretPrompt });
      // 2) Advance 600s -> OPEN -> HALF_OPEN -> probe_started -> HALF_OPEN -> CLOSED -> probe_succeeded
      fakeNow += 600_000;
      await callLlmDetailed({ system: secretPrompt, user: secretPrompt });

      const circuitLogs = capturedLogs.filter((l) => l.startsWith('[ai:circuit]'));
      assert.ok(circuitLogs.some((l) => l.includes('from=closed to=open') && l.includes('reason=http_429_quota') && l.includes('cooldown=600s')));
      assert.ok(circuitLogs.some((l) => l.includes('from=open to=half-open') && l.includes('event=transition')));
      assert.ok(circuitLogs.some((l) => l.includes('event=probe_started') && l.includes('provider=gemini')));
      assert.ok(circuitLogs.some((l) => l.includes('from=half-open to=closed') && l.includes('event=transition')));
      assert.ok(circuitLogs.some((l) => l.includes('event=probe_succeeded') && l.includes('provider=gemini')));

      // Strictly NO duplicate open->half-open or half-open->closed transition logs
      assert.equal(circuitLogs.filter((l) => l.includes('event=transition') && l.includes('from=open to=half-open')).length, 1);
      assert.equal(circuitLogs.filter((l) => l.includes('event=transition') && l.includes('from=half-open to=closed')).length, 1);

      // Strictly ZERO secrets, prompts, or auth headers in any log
      const joined = capturedLogs.join('\n');
      assert.equal(joined.includes(secretGemKey), false);
      assert.equal(joined.includes(secretGroqKey), false);
      assert.equal(joined.includes(secretPrompt), false);
      assert.equal(/authorization|x-goog-api-key|bearer/i.test(joined), false);
      assert.ok(circuitLogs.every((l) => /ts=\d{4}-\d{2}-\d{2}T/.test(l)));
    } finally {
      console.info = origInfo;
    }
  });
});
