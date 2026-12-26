import type { BallEvent, CommentaryMeta, Scoreboard, ShotZone } from '../../../shared/types.js';
import { formatOvers } from '../../../shared/types.js';
import { metrics } from '../metrics.js';
import { verifyNumericGrounding } from './guardrails.js';
import { callLlmDetailed } from './provider.js';

export interface GeneratedCommentary {
  commentary: string;
  source: 'llm' | 'grounded-engine';
  meta: CommentaryMeta;
  deduplicated?: boolean;
}

const MAX_DEDUP_ENTRIES = 500;
const completedByBall = new Map<string, GeneratedCommentary>();
const inflightByBall = new Map<string, Promise<GeneratedCommentary>>();

export function resetCommentaryDedupForTests(): void {
  completedByBall.clear();
  inflightByBall.clear();
}

const ZONE_LABELS: Record<ShotZone, string> = {
  cover: 'through the covers',
  mid_off: 'past mid-off',
  mid_on: 'past mid-on',
  mid_wicket: 'over mid-wicket',
  square_leg: 'through square leg',
  fine_leg: 'down to fine leg',
  third_man: 'towards third man',
  straight: 'straight back down the ground',
  none: '',
};

function deterministicCommentary(ball: BallEvent): string {
  const ov = formatOvers(ball.legalBallsTotal);
  const zone = ZONE_LABELS[ball.shotZone] || '';

  if (ball.isWicket) {
    const how =
      ball.wicketType === 'bowled'
        ? 'cleans him up!'
        : ball.wicketType === 'lbw'
          ? 'pins him in front, LBW!'
          : ball.wicketType === 'stumped'
            ? 'beats the edge and the keeper whips the bails off!'
            : ball.wicketType === 'run_out'
              ? 'direct hit—caught short of the crease!'
              : 'sends a skier and it is safely taken!';
    return `${ov}: OUT! ${ball.bowler} ${how} ${ball.batter} departs.`;
  }

  if (ball.extraType === 'wide') {
    return `${ov}: ${ball.bowler} strays down the channel — wide called, ${ball.extraRuns} extra added.`;
  }
  if (ball.extraType === 'no_ball') {
    const extraBit =
      ball.runsOffBat > 0
        ? ` and ${ball.batter} cashes in for ${ball.runsOffBat} off the bat`
        : '';
    return `${ov}: No-ball from ${ball.bowler}! ${ball.extraRuns} extra${extraBit} (${ball.totalRuns} total).`;
  }
  if (ball.runsOffBat === 6) {
    return `${ov}: MASSIVE SIX! ${ball.batter} launches ${ball.bowler} ${zone || 'deep into the stands'}!`;
  }
  if (ball.runsOffBat === 4) {
    return `${ov}: FOUR! Crisp timing from ${ball.batter}, punching ${ball.bowler} ${zone || 'to the rope'}.`;
  }
  if (ball.runsOffBat === 3) {
    return `${ov}: Superb running! ${ball.batter} threads ${ball.bowler} ${zone} for 3.`;
  }
  if (ball.runsOffBat === 2) {
    return `${ov}: ${ball.batter} tucks ${ball.bowler} ${zone} and dashes back for 2.`;
  }
  if (ball.runsOffBat === 1) {
    return `${ov}: ${ball.batter} works ${ball.bowler} ${zone || 'into the gap'} for a single.`;
  }
  return `${ov}: Dot ball. ${ball.bowler} keeps it tight to ${ball.batter}, no run.`;
}

function crossedMilestone(prevValue: number, nextValue: number, milestones: number[]): number | null {
  for (const m of milestones) {
    if (prevValue < m && nextValue >= m) return m;
  }
  return null;
}

/**
 * Selective AI usage policy to preserve zero-cost free-tier quota:
 * - Deterministic (no LLM call): dot balls, normal singles, routine deliveries
 * - AI-worthy: wickets, fours, sixes, and major batting/team milestones
 */
export function shouldUseAiForBall(
  ball: BallEvent,
  scoreboard?: Scoreboard,
): { useAi: boolean; reason: string } {
  if (ball.isWicket) return { useAi: true, reason: 'wicket' };
  if (ball.runsOffBat === 6) return { useAi: true, reason: 'six' };
  if (ball.runsOffBat === 4) return { useAi: true, reason: 'boundary_four' };

  if (scoreboard) {
    const teamPrev = scoreboard.runs - ball.totalRuns;
    if (crossedMilestone(teamPrev, scoreboard.runs, [50, 100, 150, 200, 250])) {
      return { useAi: true, reason: 'team_milestone' };
    }
    const batter =
      scoreboard.striker?.name === ball.batter
        ? scoreboard.striker
        : scoreboard.nonStriker?.name === ball.batter
          ? scoreboard.nonStriker
          : null;
    if (batter && ball.runsOffBat > 0) {
      const batterPrev = batter.runs - ball.runsOffBat;
      if (crossedMilestone(batterPrev, batter.runs, [25, 50, 75, 100])) {
        return { useAi: true, reason: 'batter_milestone' };
      }
    }
  }

  if (ball.totalRuns === 0) return { useAi: false, reason: 'dot_ball' };
  if (ball.extraType === 'none' && ball.runsOffBat === 1) return { useAi: false, reason: 'normal_single' };
  return { useAi: false, reason: 'routine_delivery' };
}

function storeDedup(key: string, value: GeneratedCommentary): void {
  completedByBall.set(key, value);
  if (completedByBall.size > MAX_DEDUP_ENTRIES) {
    const oldest = completedByBall.keys().next().value;
    if (oldest) completedByBall.delete(oldest);
  }
}

/**
 * Generates one concise, grounded line of commentary from ball data ONLY.
 * Runs asynchronously after the ball is broadcast so it never blocks the live feed.
 * Deduplicates duplicate ball events so the same delivery never triggers 2 AI calls.
 */
export async function generateBallCommentary(
  ball: BallEvent,
  scoreboard?: Scoreboard,
): Promise<GeneratedCommentary> {
  // Never re-generate AI commentary for a delivery that already has valid commentary.
  if (ball.commentary && ball.commentary.trim().length > 0 && ball.commentarySource !== 'pending') {
    metrics.commentaryDeduplicated += 1;
    return {
      commentary: ball.commentary,
      source: ball.commentarySource,
      meta: ball.commentaryMeta ?? {
        provider: ball.commentarySource === 'llm' ? 'llm' : 'deterministic',
        model: ball.commentarySource === 'llm' ? 'cached-existing' : 'fact-engine-v1',
        status: ball.commentarySource === 'llm' ? 'generated' : 'selective_deterministic',
        ballSeq: ball.seq,
        usedFallback: ball.commentarySource !== 'llm',
      },
      deduplicated: true,
    };
  }

  const dedupKey = `${ball.matchId}:${ball.seq}`;
  const cached = completedByBall.get(dedupKey);
  if (cached) {
    metrics.commentaryDeduplicated += 1;
    return { ...cached, deduplicated: true };
  }
  const inflight = inflightByBall.get(dedupKey);
  if (inflight) {
    metrics.commentaryDeduplicated += 1;
    const result = await inflight;
    return { ...result, deduplicated: true };
  }

  const work = (async (): Promise<GeneratedCommentary> => {
    const policy = shouldUseAiForBall(ball, scoreboard);
    if (!policy.useAi) {
      metrics.commentarySelectiveDeterministic += 1;
      metrics.deterministicResponses += 1;
      const result: GeneratedCommentary = {
        commentary: deterministicCommentary(ball),
        source: 'grounded-engine',
        meta: {
          provider: 'deterministic',
          model: 'fact-engine-v1',
          status: 'selective_deterministic',
          ballSeq: ball.seq,
          usedFallback: true,
        },
      };
      storeDedup(dedupKey, result);
      return result;
    }

    const facts = {
      over: formatOvers(ball.legalBallsTotal),
      batter: ball.batter,
      bowler: ball.bowler,
      runsOffBat: ball.runsOffBat,
      extraType: ball.extraType,
      extraRuns: ball.extraRuns,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType,
      shotZone: ball.shotZone,
    };
    const factsText = JSON.stringify(facts);

    const llmRes = await callLlmDetailed({
      purpose: 'commentary',
      system:
        'Cricket commentator. Write EXACTLY ONE lively sentence (max 20 words) from the JSON ball facts ONLY. Never invent scores, speeds, distances, or history.',
      user: `Facts: ${factsText}`,
      maxTokens: 80,
      temperature: 0.35,
      timeoutMs: 8000,
    });

    if (llmRes) {
      const cleaned = llmRes.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
      const check = verifyNumericGrounding(cleaned, factsText);
      if (check.ok && cleaned.length >= 12 && cleaned.length <= 220) {
        const result: GeneratedCommentary = {
          commentary: cleaned,
          source: 'llm',
          meta: {
            provider: llmRes.provider,
            model: llmRes.model,
            status: 'generated',
            ballSeq: ball.seq,
            usedFallback: false,
          },
        };
        storeDedup(dedupKey, result);
        return result;
      }
      metrics.deterministicResponses += 1;
      const guarded: GeneratedCommentary = {
        commentary: deterministicCommentary(ball),
        source: 'grounded-engine',
        meta: {
          provider: 'deterministic',
          model: 'fact-engine-v1',
          status: 'guardrail_fallback',
          ballSeq: ball.seq,
          usedFallback: true,
        },
      };
      storeDedup(dedupKey, guarded);
      return guarded;
    }

    metrics.deterministicResponses += 1;
    const fallback: GeneratedCommentary = {
      commentary: deterministicCommentary(ball),
      source: 'grounded-engine',
      meta: {
        provider: 'deterministic',
        model: 'fact-engine-v1',
        status: 'fallback',
        ballSeq: ball.seq,
        usedFallback: true,
      },
    };
    storeDedup(dedupKey, fallback);
    return fallback;
  })();

  inflightByBall.set(dedupKey, work);
  try {
    return await work;
  } finally {
    inflightByBall.delete(dedupKey);
  }
}
