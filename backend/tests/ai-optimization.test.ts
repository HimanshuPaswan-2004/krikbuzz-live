import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { BallEvent } from '../../shared/types.js';
import { askTheMatch, clearAskCacheForTests } from '../src/ai/ask.js';
import { generateBallCommentary, resetCommentaryDedupForTests } from '../src/ai/commentary.js';
import {
  getAiProviderStatus,
  resetProviderStateForTests,
  setLlmChainTestHooks,
  setLlmOverrideForTests,
} from '../src/ai/provider.js';
import { TEAM_AUS, TEAM_IND } from '../src/cricket/rosters.js';
import type { MatchRow } from '../src/db/types.js';
import { metrics } from '../src/metrics.js';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeBall(seq: number, partial: Partial<BallEvent> = {}): BallEvent {
  return {
    seq,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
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

function makeMatch(lastSeq: number): MatchRow {
  return {
    id: 'demo',
    title: 'IND vs AUS',
    venue: 'Mumbai',
    format: 'T10',
    maxOvers: 10,
    status: 'live',
    cycle: 1,
    currentInnings: 1,
    target: null,
    teamA: TEAM_IND.info,
    teamB: TEAM_AUS.info,
    tossSummary: 'IND bat',
    resultText: null,
    simulatorRunning: true,
    lastSeq,
    updatedAt: new Date().toISOString(),
  };
}

describe('AI API consumption optimization (mocked, zero real API calls)', () => {
  afterEach(() => {
    setLlmOverrideForTests(null);
    setLlmChainTestHooks(null);
    resetProviderStateForTests();
    resetCommentaryDedupForTests();
    clearAskCacheForTests();
  });

  it('generates ZERO AI requests across 100 routine deliveries while keeping deterministic commentary working', async () => {
    let outboundCalls = 0;
    setLlmChainTestHooks({
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-g', groq: 'mock-q' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      fetchFn: async () => {
        outboundCalls += 1;
        return jsonRes({ candidates: [{ content: { parts: [{ text: 'Unexpected LLM call.' }] } }] });
      },
    });

    const deterministicBefore = metrics.deterministicResponses;

    for (let i = 1; i <= 100; i += 1) {
      const mod = i % 6;
      const partial: Partial<BallEvent> =
        mod === 0
          ? { runsOffBat: 0, totalRuns: 0 } // dot
          : mod === 1
            ? { runsOffBat: 1, totalRuns: 1 } // single
            : mod === 2
              ? { runsOffBat: 2, totalRuns: 2 } // double
              : mod === 3
                ? { runsOffBat: 3, totalRuns: 3 } // triple
                : mod === 4
                  ? { extraType: 'wide', extraRuns: 1, totalRuns: 1, isLegal: false } // wide
                  : { extraType: 'no_ball', extraRuns: 1, totalRuns: 1, isLegal: false }; // plain no-ball

      const out = await generateBallCommentary(makeBall(1000 + i, partial));
      assert.equal(out.source, 'grounded-engine');
      assert.equal(out.meta.status, 'selective_deterministic');
      assert.ok(out.commentary.length >= 10, `Expected non-empty deterministic commentary for ball ${i}`);
    }

    assert.equal(outboundCalls, 0, '100 routine deliveries must trigger zero AI API calls');
    assert.ok(metrics.deterministicResponses >= deterministicBefore + 100);
  });

  it('triggers exactly ONE AI request for duplicate events and ZERO for balls with existing valid commentary', async () => {
    let outboundCalls = 0;
    setLlmChainTestHooks({
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-g', groq: 'mock-q' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      fetchFn: async () => {
        outboundCalls += 1;
        return jsonRes({
          candidates: [{ content: { parts: [{ text: 'Starc cleans up Jaiswal for a huge wicket!' }] } }],
        });
      },
    });

    const wicketBall = makeBall(2001, { isWicket: true, wicketType: 'bowled', dismissedBatter: 'Yashasvi Jaiswal' });
    const [a, b] = await Promise.all([generateBallCommentary(wicketBall), generateBallCommentary(wicketBall)]);
    const c = await generateBallCommentary(wicketBall);

    assert.equal(outboundCalls, 1, 'Duplicate wicket events must trigger at most 1 AI request');
    assert.equal(a.commentary, b.commentary);
    assert.equal(b.deduplicated, true);
    assert.equal(c.deduplicated, true);

    // Ball that already has persisted valid commentary -> 0 AI calls
    const existing = makeBall(2002, {
      runsOffBat: 6,
      totalRuns: 6,
      commentary: 'MASSIVE SIX already saved in database.',
      commentarySource: 'llm',
    });
    const skipped = await generateBallCommentary(existing);
    assert.equal(outboundCalls, 1, 'Already-commented delivery must not call AI');
    assert.equal(skipped.commentary, 'MASSIVE SIX already saved in database.');
    assert.equal(skipped.deduplicated, true);
  });

  it('triggers exactly ONE AI request for a wicket with maxOutputTokens <= 80', async () => {
    let outboundCalls = 0;
    let capturedMaxTokens = 0;
    setLlmChainTestHooks({
      providers: ['gemini'],
      apiKeys: { gemini: 'mock-g' },
      models: { gemini: 'gemini-3.8-flash' },
      fetchFn: async (_url, init) => {
        outboundCalls += 1;
        const body = JSON.parse(String(init?.body || '{}')) as {
          generationConfig?: { maxOutputTokens?: number };
        };
        capturedMaxTokens = body.generationConfig?.maxOutputTokens ?? 0;
        return jsonRes({
          candidates: [{ content: { parts: [{ text: 'OUT! Starc castles Jaiswal to break the opening stand.' }] } }],
        });
      },
    });

    const out = await generateBallCommentary(
      makeBall(3001, { isWicket: true, wicketType: 'bowled', dismissedBatter: 'Yashasvi Jaiswal' }),
    );
    assert.equal(outboundCalls, 1);
    assert.equal(out.source, 'llm');
    assert.equal(out.meta.provider, 'gemini');
    assert.ok(capturedMaxTokens > 0 && capturedMaxTokens <= 80, `Expected maxOutputTokens <= 80, got ${capturedMaxTokens}`);
  });

  it('caches normalized Ask Match queries, sends compact prompt for score-only queries, and invalidates on new balls', async () => {
    const promptSizes: number[] = [];
    let outboundCalls = 0;

    setLlmChainTestHooks({
      providers: ['gemini'],
      apiKeys: { gemini: 'mock-g' },
      models: { gemini: 'gemini-3.8-flash' },
      fetchFn: async (_url, init) => {
        outboundCalls += 1;
        const body = JSON.parse(String(init?.body || '{}')) as {
          contents?: Array<{ parts?: Array<{ text?: string }> }>;
        };
        const userText = body.contents?.[0]?.parts?.[0]?.text || '';
        promptSizes.push(userText.length);
        return jsonRes({
          candidates: [{ content: { parts: [{ text: 'India XI 10/0 (0.2 ov).' }] } }],
        });
      },
    });

    const balls2 = [
      makeBall(1, { runsOffBat: 4, totalRuns: 4 }),
      makeBall(2, { runsOffBat: 6, totalRuns: 6 }),
    ];

    // 1. Score-only query (compact prompt)
    const r1 = await askTheMatch(makeMatch(2), balls2, 'What is the current score?');
    assert.equal(r1.source, 'llm');
    assert.equal(outboundCalls, 1);

    // 2. Normalized repeat query (extra spaces + mixed case) -> cache hit, 0 new calls
    const beforeHits = metrics.askCacheHits;
    const r2 = await askTheMatch(makeMatch(2), balls2, '  what IS   the current SCORE? ');
    assert.equal(outboundCalls, 1, 'Repeated normalized question must hit cache');
    assert.equal(metrics.askCacheHits, beforeHits + 1);
    assert.match(r2.verificationNote || '', /cache/i);

    // 3. New ball arrives (lastSeq changes 2 -> 3) -> cache invalidated -> new LLM call
    const balls3 = [...balls2, makeBall(3, { runsOffBat: 0, totalRuns: 0 })];
    await askTheMatch(makeMatch(3), balls3, 'What is the current score?');
    assert.equal(outboundCalls, 2, 'Cache must invalidate when match state advances');

    // 4. Detailed query (top scorer) sends full facts JSON -> larger than score-only compact prompt
    await askTheMatch(makeMatch(3), balls3, 'Who is the top scorer?');
    assert.equal(outboundCalls, 3);
    assert.ok(
      promptSizes[0] < promptSizes[2],
      `Expected compact score prompt (${promptSizes[0]}) < detailed prompt (${promptSizes[2]})`,
    );
  });

  it('stops optional AI commentary requests when local RPM/RPD budgets are exhausted and falls back deterministically', async () => {
    let fakeNow = 5_000_000;
    let geminiCalls = 0;
    let groqCalls = 0;

    setLlmChainTestHooks({
      nowFn: () => fakeNow,
      providers: ['gemini', 'groq'],
      apiKeys: { gemini: 'mock-g', groq: 'mock-q' },
      models: { gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' },
      budgets: {
        gemini: { rpm: 1, rpd: 10 },
        groq: { rpm: 1, rpd: 10 },
      },
      fetchFn: async (url) => {
        if (url.includes('googleapis')) {
          geminiCalls += 1;
          return jsonRes({
            candidates: [{ content: { parts: [{ text: 'FOUR! Driven nicely through the covers by Jaiswal.' }] } }],
          });
        }
        groqCalls += 1;
        return jsonRes({
          choices: [{ message: { content: 'SIX! Launched over mid-wicket by Jaiswal.' } }],
        });
      },
    });

    // Ball 1: Gemini uses its 1 RPM slot
    const b1 = await generateBallCommentary(makeBall(4001, { runsOffBat: 4, totalRuns: 4 }));
    assert.equal(b1.meta.provider, 'gemini');
    assert.equal(geminiCalls, 1);

    // Ball 2 (same minute): Gemini budget exhausted -> falls over to Groq (uses Groq's 1 RPM slot)
    const b2 = await generateBallCommentary(makeBall(4002, { runsOffBat: 6, totalRuns: 6 }));
    assert.equal(b2.meta.provider, 'groq');
    assert.equal(geminiCalls, 1, 'Gemini must not be called once local RPM budget is exhausted');
    assert.equal(groqCalls, 1);

    // Ball 3 (same minute): Both local RPM budgets exhausted -> deterministic fallback, 0 outbound calls!
    const b3 = await generateBallCommentary(makeBall(4003, { isWicket: true, wicketType: 'bowled' }));
    assert.equal(b3.source, 'grounded-engine');
    assert.equal(b3.meta.provider, 'deterministic');
    assert.equal(geminiCalls, 1);
    assert.equal(groqCalls, 1);

    const status = getAiProviderStatus().providers;
    assert.equal(status.find((p) => p.provider === 'gemini')?.budget.exhausted, true);
    assert.equal(status.find((p) => p.provider === 'groq')?.budget.exhausted, true);

    // Advance rolling 60s window -> budgets naturally replenish without fixed clock reset!
    fakeNow += 61_000;
    const b4 = await generateBallCommentary(makeBall(4004, { runsOffBat: 4, totalRuns: 4 }));
    assert.equal(b4.meta.provider, 'gemini');
    assert.equal(geminiCalls, 2);
  });
});
