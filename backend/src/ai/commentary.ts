import type { BallEvent, CommentaryMeta, ShotZone } from '../../../shared/types.js';
import { formatOvers } from '../../../shared/types.js';
import { config } from '../config.js';
import { verifyNumericGrounding } from './guardrails.js';
import { callLlm, getActiveLlmModel } from './provider.js';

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

/**
 * Generates one concise, grounded line of commentary from ball data ONLY.
 * Runs asynchronously after the ball is broadcast so it never blocks the live feed.
 */
export async function generateBallCommentary(ball: BallEvent): Promise<{
  commentary: string;
  source: 'llm' | 'grounded-engine';
  meta: CommentaryMeta;
}> {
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

  const llmText = await callLlm({
    system:
      'You are a concise cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing this delivery. Use ONLY the provided JSON facts. Do NOT invent any scores, averages, distances, speeds, or player history.',
    user: `Ball facts: ${factsText}`,
    maxTokens: 120,
    temperature: 0.4,
    timeoutMs: 14000,
  });

  if (llmText) {
    const cleaned = llmText.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    const check = verifyNumericGrounding(cleaned, factsText);
    if (check.ok && cleaned.length >= 12 && cleaned.length <= 220) {
      return {
        commentary: cleaned,
        source: 'llm',
        meta: {
          provider: config.aiProvider,
          model: getActiveLlmModel(),
          status: 'generated',
          ballSeq: ball.seq,
          usedFallback: false,
        },
      };
    }
    return {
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
  }

  return {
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
}
