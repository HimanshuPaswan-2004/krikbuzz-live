import crypto from 'node:crypto';
import type { BallEvent, InningsSummaryRecord } from '../../../shared/types.js';
import { formatOvers } from '../../../shared/types.js';
import { computeMatchState } from '../cricket/engine.js';
import type { MatchRow } from '../db/types.js';
import { verifyNumericGrounding } from './guardrails.js';
import { callLlm } from './provider.js';

/**
 * G2: Generates an AI Innings Summary with exactly 3 grounded highlights
 * when an innings ends. Never invents stats.
 */
export async function generateInningsSummary(
  match: MatchRow,
  innings: 1 | 2,
  ballsInInnings: BallEvent[],
  allCycleBalls: BallEvent[],
): Promise<InningsSummaryRecord> {
  const computed = computeMatchState(match, allCycleBalls);
  const summary = computed.inningsTotals[innings];
  const batters = [...computed.battingCard[innings]].sort((a, b) => b.runs - a.runs);
  const bowlers = [...computed.bowlingCard[innings]].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
  const overs = computed.oversSummary[innings];
  const bigOver = [...overs].sort((a, b) => b.runs - a.runs)[0];

  const battingTeam = summary?.battingTeam || (innings === 1 ? match.teamA.name : match.teamB.name);
  const scoreLine = summary ? `${summary.runs}/${summary.wickets} (${summary.overs} ov)` : '0/0 (0.0 ov)';
  const seqStart = ballsInInnings[0]?.seq ?? 0;
  const seqEnd = ballsInInnings[ballsInInnings.length - 1]?.seq ?? 0;

  const h1 = batters[0]
    ? `${batters[0].name} led the batting with ${batters[0].runs} off ${batters[0].balls} ball${batters[0].balls === 1 ? '' : 's'} (${batters[0].fours} four${batters[0].fours === 1 ? '' : 's'}, ${batters[0].sixes} six${batters[0].sixes === 1 ? '' : 'es'}).`
    : `${battingTeam} finished on ${scoreLine}.`;
  const h2 = bowlers[0]
    ? `${bowlers[0].name} stood out with the ball: ${bowlers[0].wickets}/${bowlers[0].runs} in ${bowlers[0].overs} overs (econ ${bowlers[0].economy}).`
    : `Run rate settled at ${summary?.runRate ?? 0} per over.`;
  const h3 = bigOver
    ? `Momentum peak: over ${bigOver.over} produced ${bigOver.runs} runs (${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}).`
    : `Total extras conceded: ${summary?.extras ?? 0}.`;

  const headline =
    innings === 1 && match.target
      ? `${battingTeam} set a target of ${match.target} after posting ${scoreLine}.`
      : match.resultText || `${battingTeam} closed innings ${innings} at ${scoreLine}.`;

  const factsJson = JSON.stringify({
    battingTeam,
    innings,
    scoreLine,
    target: match.target,
    resultText: match.resultText,
    runRate: summary?.runRate ?? 0,
    topBatter: batters[0] || null,
    topBowler: bowlers[0] || null,
    biggestOver: bigOver ? { over: bigOver.over, runs: bigOver.runs, wickets: bigOver.wickets } : null,
    totalLegalOvers: formatOvers(summary?.legalBalls ?? 0),
  });

  let source: 'llm' | 'grounded-engine' = 'grounded-engine';
  let finalHeadline = headline;
  let finalHighlights: [string, string, string] = [h1, h2, h3];

  const llmText = await callLlm({
    purpose: 'summary',
    system:
      'Summarize a completed cricket innings in valid JSON ONLY: {"headline":"...","highlights":["...","...","..."]}. Use ONLY the provided stats. Exactly 3 concise highlights.',
    user: `Innings facts: ${factsJson}`,
    maxTokens: 180,
    temperature: 0.2,
    timeoutMs: 6000,
  });

  if (llmText) {
    try {
      const jsonMatch = llmText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as { headline?: string; highlights?: string[] };
        if (
          parsed.headline &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          verifyNumericGrounding(
            `${parsed.headline} ${parsed.highlights.join(' ')}`,
            factsJson,
          ).ok
        ) {
          finalHeadline = parsed.headline;
          finalHighlights = [
            String(parsed.highlights[0]),
            String(parsed.highlights[1]),
            String(parsed.highlights[2]),
          ];
          source = 'llm';
        }
      }
    } catch {
      // fall back silently to deterministic highlights
    }
  }

  return {
    id: crypto.randomUUID(),
    matchId: match.id,
    cycle: match.cycle,
    innings,
    battingTeam,
    scoreLine,
    headline: finalHeadline,
    highlights: finalHighlights,
    source,
    seqStart,
    seqEnd,
    createdAt: new Date().toISOString(),
  };
}
