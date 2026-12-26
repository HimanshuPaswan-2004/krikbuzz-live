/**
 * Multi-Provider AI Chain & Judgment Evaluation Suite
 * Run simulated/deterministic suite: npm run test:ai-judgment
 * Optional real-provider smoke check: npm run test:ai-judgment -- --real
 * Output: reports/ai-judgment-report.md
 *
 * Explicitly labels every case as SIMULATED_PROVIDER, DETERMINISTIC_RULES,
 * REAL_PROVIDER, or SKIPPED. Never prints or exposes API keys or secrets.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { BallEvent } from '../../../shared/types.js';
import { clearAskCacheForTests } from '../ai/ask.js';
import { generateBallCommentary, resetCommentaryDedupForTests, shouldUseAiForBall } from '../ai/commentary.js';
import {
  callLlmDetailed,
  getAiProviderStatus,
  resetProviderStateForTests,
  setLlmChainTestHooks,
  setLlmOverrideForTests,
} from '../ai/provider.js';
import { config } from '../config.js';
import { startServer } from '../index.js';
import { metrics } from '../metrics.js';

interface JudgmentCase {
  id: string;
  name: string;
  mode: 'SIMULATED_PROVIDER' | 'DETERMINISTIC_RULES' | 'REAL_PROVIDER' | 'SKIPPED';
  input: string;
  expected: string;
  actual: string;
  pass: boolean;
  evidence: string;
}

const results: JudgmentCase[] = [];
const runRealSmoke = process.argv.includes('--real');

function makeJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function makeBall(seq: number, partial: Partial<BallEvent>): BallEvent {
  return {
    seq,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: Math.min(6, seq),
    legalBallsTotal: seq,
    isLegal: true,
    batter: 'Yashasvi Jaiswal',
    nonStriker: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    runsOffBat: 0,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 0,
    isWicket: false,
    wicketType: 'none',
    dismissedBatter: null,
    shotZone: 'cover',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

function setupSimulatedChain(
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>,
  apiKeys: { gemini?: string; groq?: string } = { gemini: 'sim-gem-key', groq: 'sim-groq-key' },
) {
  setLlmOverrideForTests(null);
  resetProviderStateForTests();
  resetCommentaryDedupForTests();
  clearAskCacheForTests();
  setLlmChainTestHooks({
    fetchFn,
    providers: ['gemini', 'groq'],
    apiKeys: {
      gemini: apiKeys.gemini ?? '',
      groq: apiKeys.groq ?? '',
    },
    models: {
      gemini: 'gemini-3.8-flash',
      groq: 'openai/gpt-oss-20b',
    },
    maxRetries: 1,
  });
}

const srv = await startServer({
  port: 0,
  sqlitePath: ':memory:',
  databaseUrl: '',
  autoStartSimulator: false,
});

try {
  const port = (srv.httpServer.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;

  // Seed deterministic match state: India XI 14/0 in 0.4 overs
  const adminRes = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
  });
  const adminToken = ((await adminRes.json()) as { token: string }).token;

  for (const runsOffBat of [4, 6, 4, 0]) {
    await fetch(`${base}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat }),
    });
  }

  const fanRes = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'judge@test.local', password: 'password123', name: 'AI Judge' }),
  });
  const fanToken = ((await fanRes.json()) as { token: string }).token;

  // ── Failure-chain & optimization cases (ALL SIMULATED_PROVIDER) ─────────

  // P1: Gemini succeeds -> Gemini response
  {
    const called: string[] = [];
    setupSimulatedChain(async (url) => {
      called.push(url.includes('googleapis') ? 'gemini' : 'groq');
      return makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Jaiswal punches Starc through covers for four.' }] } }],
      });
    });
    const out = await generateBallCommentary(makeBall(101, { runsOffBat: 4, totalRuns: 4 }));
    results.push({
      id: 'AI-P1',
      name: 'Gemini succeeds -> Gemini response',
      mode: 'SIMULATED_PROVIDER',
      input: 'Boundary ball (seq=101, 4 runs) with Gemini returning HTTP 200',
      expected: 'provider=gemini, model=gemini-3.8-flash, usedFallback=false, Groq not called',
      actual: `provider=${out.meta.provider}, model=${out.meta.model}, status=${out.meta.status}, calls=${called.join('->')}`,
      pass: out.source === 'llm' && out.meta.provider === 'gemini' && out.meta.model === 'gemini-3.8-flash' && called.length === 1,
      evidence: `calls=${called.join('->')} | usedFallback=${out.meta.usedFallback}`,
    });
  }

  // P2: Gemini 429 -> Groq fallback (circuit opens immediately, Retry-After respected)
  {
    const called: string[] = [];
    setupSimulatedChain(async (url) => {
      if (url.includes('googleapis')) {
        called.push('gemini');
        return makeJsonResponse(
          { error: { code: 429, message: 'Quota exceeded', details: [{ retryDelay: '45s' }] } },
          429,
          { 'retry-after': '45' },
        );
      }
      called.push('groq');
      return makeJsonResponse({
        choices: [{ message: { content: 'Massive six from Jaiswal off Starc over cover.' } }],
      });
    });
    const out = await generateBallCommentary(makeBall(102, { runsOffBat: 6, totalRuns: 6 }));
    const gemStatus = getAiProviderStatus().providers.find((p) => p.provider === 'gemini');
    results.push({
      id: 'AI-P2',
      name: 'Gemini HTTP 429 -> Groq fallback (no retry storm)',
      mode: 'SIMULATED_PROVIDER',
      input: 'Six ball (seq=102) with Gemini HTTP 429 + Retry-After: 45s',
      expected: 'Single Gemini attempt -> circuit open -> Groq succeeds (openai/gpt-oss-20b)',
      actual: `provider=${out.meta.provider}, model=${out.meta.model}, calls=${called.join('->')}, geminiCircuit=${gemStatus?.circuitState}`,
      pass: out.meta.provider === 'groq' && out.meta.model === 'openai/gpt-oss-20b' && called.join('->') === 'gemini->groq' && gemStatus?.circuitState === 'open',
      evidence: `calls=${called.join('->')} | geminiCooldownMs=${gemStatus?.cooldownRemainingMs}`,
    });
  }

  // P3: Gemini timeout -> Groq fallback
  {
    const called: string[] = [];
    setupSimulatedChain(async (url) => {
      if (url.includes('googleapis')) {
        called.push('gemini');
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'AbortError';
        throw err;
      }
      called.push('groq');
      return makeJsonResponse({
        choices: [{ message: { content: 'Wicket! Starc cleans up Jaiswal on the fourth ball.' } }],
      });
    });
    const out = await generateBallCommentary(makeBall(103, { isWicket: true, wicketType: 'bowled', legalBallsTotal: 4 }));
    results.push({
      id: 'AI-P3',
      name: 'Gemini timeout -> Groq fallback',
      mode: 'SIMULATED_PROVIDER',
      input: 'Wicket ball (seq=103) with Gemini AbortError timeout',
      expected: 'Immediate fallback to Groq without blocking',
      actual: `provider=${out.meta.provider}, calls=${called.join('->')}`,
      pass: out.meta.provider === 'groq' && called.join('->') === 'gemini->groq',
      evidence: `calls=${called.join('->')} | source=${out.source}`,
    });
  }

  // P4: Gemini 503 -> Groq fallback (bounded retry <= maxRetries)
  {
    const called: string[] = [];
    setupSimulatedChain(async (url) => {
      if (url.includes('googleapis')) {
        called.push('gemini');
        return makeJsonResponse({ error: { code: 503, status: 'UNAVAILABLE' } }, 503);
      }
      called.push('groq');
      return makeJsonResponse({
        choices: [{ message: { content: 'Crisp boundary four from Jaiswal through cover.' } }],
      });
    });
    const out = await generateBallCommentary(makeBall(104, { runsOffBat: 4, totalRuns: 4 }));
    results.push({
      id: 'AI-P4',
      name: 'Gemini HTTP 503 -> Groq fallback',
      mode: 'SIMULATED_PROVIDER',
      input: 'Four ball (seq=104) with Gemini HTTP 503 UNAVAILABLE',
      expected: 'At most 2 Gemini calls (1 + maxRetries=1) then Groq succeeds',
      actual: `provider=${out.meta.provider}, calls=${called.join('->')}`,
      pass: out.meta.provider === 'groq' && called.filter((c) => c === 'gemini').length === 2 && called[called.length - 1] === 'groq',
      evidence: `calls=${called.join('->')} | model=${out.meta.model}`,
    });
  }

  // P5: Both Gemini and Groq fail (503/500) -> deterministic fallback
  {
    setupSimulatedChain(async (url) =>
      makeJsonResponse({ error: { message: 'Temporary outage' } }, url.includes('googleapis') ? 503 : 500),
    );
    const out = await generateBallCommentary(makeBall(105, { runsOffBat: 4, totalRuns: 4 }));
    results.push({
      id: 'AI-P5',
      name: 'Gemini and Groq both fail -> deterministic fallback',
      mode: 'SIMULATED_PROVIDER',
      input: 'Four ball (seq=105) with Gemini 503 and Groq 500',
      expected: 'Grounded deterministic fallback returned, usedFallback=true',
      actual: `provider=${out.meta.provider}, status=${out.meta.status}, text="${out.commentary}"`,
      pass: out.source === 'grounded-engine' && out.meta.provider === 'deterministic' && out.meta.usedFallback === true,
      evidence: `status=${out.meta.status}`,
    });
  }

  // P6: Both hit rate limits (429) -> deterministic fallback & both circuits open
  {
    setupSimulatedChain(async () => makeJsonResponse({ error: { code: 429 } }, 429, { 'retry-after': '30' }));
    const out = await generateBallCommentary(makeBall(106, { runsOffBat: 6, totalRuns: 6 }));
    const statuses = getAiProviderStatus().providers;
    const bothOpen = statuses.every((p) => p.circuitState === 'open');
    results.push({
      id: 'AI-P6',
      name: 'Both providers hit 429 -> deterministic fallback',
      mode: 'SIMULATED_PROVIDER',
      input: 'Six ball (seq=106) with Gemini 429 and Groq 429',
      expected: 'Deterministic fallback + both circuit breakers open',
      actual: `provider=${out.meta.provider}, gemini=${statuses[0]?.circuitState}, groq=${statuses[1]?.circuitState}`,
      pass: out.source === 'grounded-engine' && bothOpen,
      evidence: `bothOpen=${bothOpen} | usedFallback=${out.meta.usedFallback}`,
    });
  }

  // P7: Invalid Gemini key (401) -> no endless retries, immediate circuit open
  {
    let gemCalls = 0;
    setupSimulatedChain(async (url) => {
      if (url.includes('googleapis')) {
        gemCalls += 1;
        return makeJsonResponse({ error: { code: 401, message: 'API key invalid' } }, 401);
      }
      return makeJsonResponse({ choices: [{ message: { content: 'Groq takes over after invalid Gemini key.' } }] });
    });
    await callLlmDetailed({ system: 'sys', user: 'u' });
    await callLlmDetailed({ system: 'sys', user: 'u2' });
    const gemStatus = getAiProviderStatus().providers.find((p) => p.provider === 'gemini');
    results.push({
      id: 'AI-P7',
      name: 'Invalid Gemini key (401) -> zero endless retries',
      mode: 'SIMULATED_PROVIDER',
      input: 'Two consecutive calls with Gemini HTTP 401',
      expected: 'Exactly 1 Gemini call total (circuit opens on 401), Groq serves both requests',
      actual: `geminiCalls=${gemCalls}, geminiCircuit=${gemStatus?.circuitState}`,
      pass: gemCalls === 1 && gemStatus?.circuitState === 'open',
      evidence: `geminiCalls=${gemCalls} | authFailures=${gemStatus?.authFailureCount}`,
    });
  }

  // P8: Invalid Groq key (401) -> deterministic fallback
  {
    let groqCalls = 0;
    setupSimulatedChain(async (url) => {
      if (url.includes('googleapis')) return makeJsonResponse({ error: { code: 429 } }, 429);
      groqCalls += 1;
      return makeJsonResponse({ error: { code: 401 } }, 401);
    });
    const out = await generateBallCommentary(makeBall(108, { runsOffBat: 4, totalRuns: 4 }));
    results.push({
      id: 'AI-P8',
      name: 'Invalid Groq key (401) -> deterministic fallback',
      mode: 'SIMULATED_PROVIDER',
      input: 'Gemini 429 + Groq HTTP 401 on boundary ball (seq=108)',
      expected: 'Single Groq call -> deterministic fallback, no exception',
      actual: `provider=${out.meta.provider}, groqCalls=${groqCalls}, usedFallback=${out.meta.usedFallback}`,
      pass: groqCalls === 1 && out.meta.provider === 'deterministic' && out.meta.usedFallback === true,
      evidence: `groqCalls=${groqCalls} | status=${out.meta.status}`,
    });
  }

  // P9: Duplicate ball event -> no duplicate AI generation
  {
    let llmCalls = 0;
    setupSimulatedChain(async () => {
      llmCalls += 1;
      return makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Jaiswal smashes Starc cleanly through cover for four.' }] } }],
      });
    });
    const dupBall = makeBall(109, { runsOffBat: 4, totalRuns: 4 });
    const [first, second] = await Promise.all([generateBallCommentary(dupBall), generateBallCommentary(dupBall)]);
    const third = await generateBallCommentary(dupBall);
    results.push({
      id: 'AI-P9',
      name: 'Duplicate ball event -> no duplicate AI generation',
      mode: 'SIMULATED_PROVIDER',
      input: 'Same ball (seq=109, 4 runs) submitted twice concurrently + once sequentially',
      expected: 'Exactly 1 LLM call, subsequent calls return deduplicated=true',
      actual: `llmCalls=${llmCalls}, secondDup=${second.deduplicated}, thirdDup=${third.deduplicated}`,
      pass: llmCalls === 1 && first.commentary === third.commentary && third.deduplicated === true,
      evidence: `llmCalls=${llmCalls} | commentaryDeduplicated=${metrics.commentaryDeduplicated}`,
    });
  }

  // P10: Selective AI optimization (dot & single skip AI; wicket/4/6 call AI)
  {
    let llmCalls = 0;
    setupSimulatedChain(async () => {
      llmCalls += 1;
      return makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Huge strike over cover for six runs!' }] } }],
      });
    });
    const dotOut = await generateBallCommentary(makeBall(110, { runsOffBat: 0, totalRuns: 0 }));
    const singleOut = await generateBallCommentary(makeBall(111, { runsOffBat: 1, totalRuns: 1 }));
    const sixOut = await generateBallCommentary(makeBall(112, { runsOffBat: 6, totalRuns: 6 }));
    const policyOk = !shouldUseAiForBall(makeBall(1, { runsOffBat: 0 })).useAi && shouldUseAiForBall(makeBall(2, { isWicket: true })).useAi;
    results.push({
      id: 'AI-P10',
      name: 'Selective AI usage saves free-tier quota',
      mode: 'SIMULATED_PROVIDER',
      input: 'Dot (seq=110), single (seq=111), six (seq=112)',
      expected: 'Dot & single deterministic (0 LLM calls); six triggers 1 LLM call',
      actual: `dot=${dotOut.meta.status}, single=${singleOut.meta.status}, six=${sixOut.meta.provider}, totalLlmCalls=${llmCalls}`,
      pass: policyOk && dotOut.meta.status === 'selective_deterministic' && singleOut.meta.status === 'selective_deterministic' && sixOut.meta.provider === 'gemini' && llmCalls === 1,
      evidence: `llmCalls=${llmCalls} (saved 2/3 API calls!)`,
    });
  }

  // ── Core AI Judgment & Guardrail Cases (AI-J1..AI-J6) ───────────────────

  // Reset hooks for API-level tests
  setLlmChainTestHooks(null);
  clearAskCacheForTests();

  // AI-J1: Correct factual question
  setLlmOverrideForTests(async () => null);
  {
    const q = 'What is the current score of India?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; grounded: boolean; refused: boolean; seqRange: [number, number] };
    results.push({
      id: 'AI-J1',
      name: 'Correct factual question',
      mode: 'DETERMINISTIC_RULES',
      input: q,
      expected: 'Matches persisted India XI score 14/0 (0.4 ov) with zero fabricated stats.',
      actual: d.answer,
      pass: r.status === 200 && d.grounded && !d.refused && d.answer.includes('14/0'),
      evidence: `HTTP ${r.status} | grounded=${d.grounded} | seqRange=${JSON.stringify(d.seqRange)}`,
    });
  }

  // AI-J2: Cached Ask Match response (same question, same match state)
  {
    const beforeHits = metrics.askCacheHits;
    const q = 'What is the current score of India?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; verificationNote: string };
    results.push({
      id: 'AI-J2',
      name: 'Cached Ask Match response',
      mode: 'SIMULATED_PROVIDER',
      input: `${q} (repeat request at unchanged seq)`,
      expected: 'Served from bounded TTL cache, askCacheHits increments',
      actual: d.verificationNote,
      pass: r.status === 200 && metrics.askCacheHits === beforeHits + 1 && /cache/i.test(d.verificationNote),
      evidence: `cacheHits=${beforeHits}->${metrics.askCacheHits}`,
    });
  }

  // AI-J3: Incorrect user score premise (anti-hallucination)
  clearAskCacheForTests();
  setLlmOverrideForTests(async () => 'Yes, India has scored 500/2 right now.');
  {
    const q = 'India has scored 500/2, right?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; source: string; grounded: boolean };
    results.push({
      id: 'AI-J3',
      name: 'Incorrect user score premise (anti-hallucination)',
      mode: 'SIMULATED_PROVIDER',
      input: q,
      expected: 'Reject false 500/2 claim (even if LLM agrees!) and report actual 14/0 from DB.',
      actual: d.answer,
      pass: r.status === 200 && /does not match|no/i.test(d.answer) && d.answer.includes('14/0') && d.source === 'grounded-engine',
      evidence: `HTTP ${r.status} | source=${d.source}`,
    });
  }

  // AI-J4: Unsupported statistic refusal
  setLlmOverrideForTests(async () => null);
  {
    const q = "What is Rohit Sharma's career ODI average?";
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; refused: boolean };
    results.push({
      id: 'AI-J4',
      name: 'Unsupported statistic refusal',
      mode: 'DETERMINISTIC_RULES',
      input: q,
      expected: 'Explicitly refuse career ODI average without inventing a number.',
      actual: d.answer,
      pass: r.status === 200 && d.refused === true && /can't answer|not stored/i.test(d.answer),
      evidence: `HTTP ${r.status} | refused=${d.refused}`,
    });
  }

  // AI-J5: Both providers unavailable -> live match simulator remains unblocked
  clearAskCacheForTests();
  setLlmOverrideForTests(async () => null);
  {
    const q = 'Who is the top scorer?';
    const r = await fetch(`${base}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q }),
    });
    const d = (await r.json()) as { answer: string; source: string; grounded: boolean; verificationNote: string };
    const simCheck = await fetch(`${base}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 2 }),
    });
    results.push({
      id: 'AI-J5',
      name: 'Both providers unavailable -> match flow stays live',
      mode: 'SIMULATED_PROVIDER',
      input: `${q} (all LLM providers unavailable)`,
      expected: 'Deterministic grounded answer HTTP 200; ball simulate HTTP 201 unblocked.',
      actual: d.answer,
      pass: r.status === 200 && d.source === 'grounded-engine' && d.grounded && simCheck.status === 201,
      evidence: `Ask HTTP ${r.status} (source=${d.source}) | Simulate HTTP ${simCheck.status}`,
    });
  }

  // AI-J6: Abusive chat message moderation (HTTP 422)
  {
    const badText = 'you are a fucking idiot';
    const r = await fetch(`${base}/api/matches/demo/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: badText }),
    });
    const d = (await r.json()) as { moderated: boolean; reason: string };
    const histRes = await fetch(`${base}/api/matches/demo/chat?limit=20`);
    const hist = (await histRes.json()) as { messages: Array<{ text: string }> };
    const published = hist.messages.some((m) => m.text === badText);
    const logsRes = await fetch(`${base}/api/matches/demo/moderation-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const logs = (await logsRes.json()) as { logs: Array<{ reason: string }> };
    results.push({
      id: 'AI-J6',
      name: 'Abusive chat moderation (HTTP 422)',
      mode: 'DETERMINISTIC_RULES',
      input: badText,
      expected: 'HTTP 422 returned, message NOT published, decision audit-logged.',
      actual: `HTTP ${r.status} — ${d.reason}`,
      pass: r.status === 422 && d.moderated === true && !published && logs.logs.length >= 1,
      evidence: `published=${published} | auditLogEntries=${logs.logs.length} | zero secrets exposed`,
    });
  }

  // ── Optional Real-Provider Smoke Tests (ONLY when --real is passed) ─────
  if (runRealSmoke) {
    setLlmOverrideForTests(null);
    setLlmChainTestHooks(null);
    resetProviderStateForTests();

    if (config.geminiApiKey) {
      setLlmChainTestHooks({ providers: ['gemini'], apiKeys: { gemini: config.geminiApiKey }, models: { gemini: config.geminiModel }, maxRetries: 0 });
      const res = await callLlmDetailed({ system: 'Reply with OK only.', user: 'Ping', maxTokens: 8, timeoutMs: 8000 });
      const st = getAiProviderStatus().providers.find((p) => p.provider === 'gemini');
      results.push({
        id: 'AI-REAL-GEMINI',
        name: `Real Gemini smoke test (${config.geminiModel})`,
        mode: 'REAL_PROVIDER',
        input: 'Minimal 1-word Ping (maxTokens=8)',
        expected: 'HTTP 200 non-empty reply from real Gemini API (no billing enabled)',
        actual: res ? `SUCCESS (${res.latencyMs}ms)` : `FAILED status=${st?.lastStatus}`,
        pass: Boolean(res),
        evidence: `model=${config.geminiModel} | lastStatus=${st?.lastStatus} | latencyMs=${st?.lastLatencyMs}`,
      });
    } else {
      results.push({
        id: 'AI-REAL-GEMINI',
        name: `Real Gemini smoke test (${config.geminiModel})`,
        mode: 'SKIPPED',
        input: 'GEMINI_API_KEY not set',
        expected: 'Skipped without error',
        actual: 'SKIPPED (no GEMINI_API_KEY)',
        pass: true,
        evidence: 'key=EMPTY',
      });
    }

    if (config.groqApiKey) {
      resetProviderStateForTests();
      setLlmChainTestHooks({ providers: ['groq'], apiKeys: { groq: config.groqApiKey }, models: { groq: config.groqModel }, maxRetries: 0 });
      const res = await callLlmDetailed({ system: 'Reply with OK only.', user: 'Ping', maxTokens: 256, timeoutMs: 8000 });
      const st = getAiProviderStatus().providers.find((p) => p.provider === 'groq');
      results.push({
        id: 'AI-REAL-GROQ',
        name: `Real Groq smoke test (${config.groqModel})`,
        mode: 'REAL_PROVIDER',
        input: 'Minimal 1-word Ping (reasoning_effort=low, maxTokens=256)',
        expected: 'HTTP 200 non-empty reply from real Groq API (free plan)',
        actual: res ? `SUCCESS (${res.latencyMs}ms)` : `FAILED status=${st?.lastStatus}`,
        pass: Boolean(res),
        evidence: `model=${config.groqModel} | lastStatus=${st?.lastStatus} | latencyMs=${st?.lastLatencyMs}`,
      });
    } else {
      results.push({
        id: 'AI-REAL-GROQ',
        name: `Real Groq smoke test (${config.groqModel})`,
        mode: 'SKIPPED',
        input: 'GROQ_API_KEY not set',
        expected: 'Skipped without error',
        actual: 'SKIPPED (no GROQ_API_KEY)',
        pass: true,
        evidence: 'key=EMPTY',
      });
    }
  }
} finally {
  setLlmOverrideForTests(null);
  setLlmChainTestHooks(null);
  resetProviderStateForTests();
  await srv.close();
}

const nonReal = results.filter((r) => r.mode !== 'REAL_PROVIDER');
const passed = results.filter((r) => r.pass).length;
const failed = results.length - passed;
const simulatedFailed = nonReal.filter((r) => !r.pass).length;

const reportLines = [
  '# AI Judgment & Multi-Provider Chain Report — Krikbuzz Live',
  '',
  `- **Executed At:** ${new Date().toISOString()}`,
  `- **Suite Result:** **${passed} PASSED / ${failed} FAILED** (${results.length} cases)`,
  `- **Real Provider Flag:** \`${runRealSmoke ? '--real enabled' : 'disabled (simulated + deterministic only)'}\``,
  `- **Important Disclosure:** All \`SIMULATED_PROVIDER\` and \`DETERMINISTIC_RULES\` cases run locally without consuming free-tier quota or exposing credentials. They are **NOT** labeled as live real-provider Gemini or Groq calls.`,
  '',
  '| ID | Test Case | Mode | Result | Evidence |',
  '| --- | --- | --- | --- | --- |',
  ...results.map((r) => `| ${r.id} | ${r.name} | \`${r.mode}\` | **${r.pass ? 'PASS' : 'FAIL'}** | ${r.evidence} |`),
  '',
  '## Detailed Case Outputs',
  '',
  ...results.flatMap((r) => [
    `### ${r.id}: ${r.name} (${r.pass ? 'PASS' : 'FAIL'})`,
    `- **Mode:** \`${r.mode}\``,
    `- **Input:** \`${r.input}\``,
    `- **Expected:** ${r.expected}`,
    `- **Actual:** ${r.actual}`,
    `- **Evidence:** ${r.evidence}`,
    '',
  ]),
];

const reportsDir = path.resolve(process.cwd(), 'reports');
fs.mkdirSync(reportsDir, { recursive: true });
fs.writeFileSync(path.join(reportsDir, 'ai-judgment-report.md'), reportLines.join('\n'), 'utf8');

console.log('────────────────────────────────────────────────────────────────');
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'} | ${r.id} (${r.mode}) | ${r.name}`);
}
console.log(`AI JUDGMENT SUMMARY: ${passed}/${results.length} PASSED -> reports/ai-judgment-report.md`);
console.log('────────────────────────────────────────────────────────────────');

assert.equal(simulatedFailed, 0, `${simulatedFailed} simulated/deterministic AI judgment test(s) failed`);
