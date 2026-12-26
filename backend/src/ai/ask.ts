import type { AskMatchResponse, BallEvent } from '../../../shared/types.js';
import { formatOvers } from '../../../shared/types.js';
import { config } from '../config.js';
import { computeMatchState } from '../cricket/engine.js';
import type { MatchRow } from '../db/types.js';
import { metrics } from '../metrics.js';
import { detectOutOfScopeQuestion, verifyNumericGrounding } from './guardrails.js';
import { callLlmDetailed } from './provider.js';

interface CachedAskEntry {
  expiresAt: number;
  response: AskMatchResponse;
}

const MAX_ASK_CACHE_ENTRIES = 250;
const askCache = new Map<string, CachedAskEntry>();

export function clearAskCacheForTests(): void {
  askCache.clear();
}

function buildAskCacheKey(match: MatchRow, cycleBalls: BallEvent[], question: string): string {
  const lastSeq = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1].seq : 0;
  const normalizedQ = question.toLowerCase().trim().replace(/\s+/g, ' ');
  return `${match.id}:${match.cycle}:${lastSeq}:${normalizedQ}`;
}

function getCachedAsk(key: string): AskMatchResponse | null {
  const hit = askCache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    askCache.delete(key);
    return null;
  }
  return hit.response;
}

function setCachedAsk(key: string, response: AskMatchResponse): void {
  const ttlMs = Math.max(10_000, config.aiCacheTtlSeconds * 1000);
  askCache.set(key, { expiresAt: Date.now() + ttlMs, response });
  if (askCache.size > MAX_ASK_CACHE_ENTRIES) {
    const oldest = askCache.keys().next().value;
    if (oldest) askCache.delete(oldest);
  }
}

interface MatchFactsPacket {
  matchTitle: string;
  cycle: number;
  status: string;
  currentScore: string;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  requiredRunRate: number | null;
  winProbBattingPercent: number;
  totalBallsRecorded: number;
  seqRange: [number, number] | null;
  striker: { name: string; runs: number; balls: number; fours: number; sixes: number; sr: number } | null;
  nonStriker: { name: string; runs: number; balls: number; fours: number; sixes: number; sr: number } | null;
  currentBowler: { name: string; overs: string; runs: number; wickets: number; econ: number } | null;
  topScorers: Array<{ name: string; team: string; runs: number; balls: number; fours: number; sixes: number; sr: number }>;
  topBowlers: Array<{ name: string; team: string; wickets: number; runs: number; overs: string; econ: number }>;
  totalFours: number;
  totalSixes: number;
  totalExtras: number;
  lastOverSummary: { innings: number; over: number; runs: number; wickets: number; balls: string } | null;
  lastSixBalls: Array<{ seq: number; over: string; batter: string; bowler: string; runs: number; isWicket: boolean }>;
  firstInnings: string | null;
  secondInnings: string | null;
  fallOfWicketsCount: number;
}

function buildFactsPacket(match: MatchRow, cycleBalls: BallEvent[]): MatchFactsPacket {
  const computed = computeMatchState(match, cycleBalls);
  const sb = computed.scoreboard;

  const allBatters = [...computed.battingCard[1], ...computed.battingCard[2]]
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 5)
    .map((b) => ({
      name: b.name,
      team: b.team,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      sr: b.strikeRate,
    }));

  const allBowlers = [...computed.bowlingCard[1], ...computed.bowlingCard[2]]
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 5)
    .map((bo) => ({
      name: bo.name,
      team: bo.team,
      wickets: bo.wickets,
      runs: bo.runs,
      overs: bo.overs,
      econ: bo.economy,
    }));

  const allOvers = [...computed.oversSummary[1], ...computed.oversSummary[2]];
  const lastOver = allOvers[allOvers.length - 1];

  const totalFours = cycleBalls.filter((b) => b.runsOffBat === 4).length;
  const totalSixes = cycleBalls.filter((b) => b.runsOffBat === 6).length;
  const totalExtras = cycleBalls.reduce((sum, b) => sum + b.extraRuns, 0);

  return {
    matchTitle: match.title,
    cycle: match.cycle,
    status: match.status,
    currentScore: `${sb.battingTeam} ${sb.runs}/${sb.wickets} (${sb.overs} ov)`,
    runRate: sb.runRate,
    target: sb.target,
    runsNeeded: sb.runsNeeded,
    ballsRemaining: sb.ballsRemaining,
    requiredRunRate: sb.requiredRunRate,
    winProbBattingPercent: sb.winProbBatting,
    totalBallsRecorded: cycleBalls.length,
    seqRange: cycleBalls.length > 0 ? [cycleBalls[0].seq, cycleBalls[cycleBalls.length - 1].seq] : null,
    striker: sb.striker
      ? {
          name: sb.striker.name,
          runs: sb.striker.runs,
          balls: sb.striker.balls,
          fours: sb.striker.fours,
          sixes: sb.striker.sixes,
          sr: sb.striker.strikeRate,
        }
      : null,
    nonStriker: sb.nonStriker
      ? {
          name: sb.nonStriker.name,
          runs: sb.nonStriker.runs,
          balls: sb.nonStriker.balls,
          fours: sb.nonStriker.fours,
          sixes: sb.nonStriker.sixes,
          sr: sb.nonStriker.strikeRate,
        }
      : null,
    currentBowler: sb.currentBowler
      ? {
          name: sb.currentBowler.name,
          overs: sb.currentBowler.overs,
          runs: sb.currentBowler.runs,
          wickets: sb.currentBowler.wickets,
          econ: sb.currentBowler.economy,
        }
      : null,
    topScorers: allBatters,
    topBowlers: allBowlers,
    totalFours,
    totalSixes,
    totalExtras,
    lastOverSummary: lastOver
      ? {
          innings: lastOver.innings,
          over: lastOver.over,
          runs: lastOver.runs,
          wickets: lastOver.wickets,
          balls: lastOver.balls.map((b) => b.label).join(' '),
        }
      : null,
    lastSixBalls: cycleBalls.slice(-6).map((b) => ({
      seq: b.seq,
      over: formatOvers(b.legalBallsTotal),
      batter: b.batter,
      bowler: b.bowler,
      runs: b.totalRuns,
      isWicket: b.isWicket,
    })),
    firstInnings: sb.firstInnings
      ? `${sb.firstInnings.battingTeam} ${sb.firstInnings.runs}/${sb.firstInnings.wickets} (${sb.firstInnings.overs})`
      : null,
    secondInnings: sb.secondInnings
      ? `${sb.secondInnings.battingTeam} ${sb.secondInnings.runs}/${sb.secondInnings.wickets} (${sb.secondInnings.overs})`
      : null,
    fallOfWicketsCount: computed.fallOfWickets[1].length + computed.fallOfWickets[2].length,
  };
}

function plural(n: number, singular: string, pluralWord = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

function deterministicAnswer(
  question: string,
  match: MatchRow,
  cycleBalls: BallEvent[],
  facts: MatchFactsPacket,
): { answer: string; refused: boolean; citations: number[]; factSummary: string[] } {
  const q = question.toLowerCase();
  const computed = computeMatchState(match, cycleBalls);
  const sb = computed.scoreboard;
  const allBatters = [...computed.battingCard[1], ...computed.battingCard[2]];
  const allBowlers = [...computed.bowlingCard[1], ...computed.bowlingCard[2]];
  const seqTail = cycleBalls.slice(-6).map((b) => b.seq);

  if (cycleBalls.length === 0) {
    return {
      answer: `No deliveries have been recorded in this cycle yet for ${match.title}. Once the first ball is bowled, I can answer live stats strictly from the stored ball-by-ball feed.`,
      refused: false,
      citations: [],
      factSummary: ['0 deliveries stored in current cycle'],
    };
  }

  // Specific player lookup
  const matchedBatter = allBatters.find((b) => {
    const parts = b.name.toLowerCase().split(' ');
    return parts.some((p) => p.length > 3 && q.includes(p));
  });
  const matchedBowler = allBowlers.find((bo) => {
    const parts = bo.name.toLowerCase().split(' ');
    return parts.some((p) => p.length > 3 && q.includes(p));
  });
  if ((matchedBatter || matchedBowler) && !q.includes('top ') && !q.includes('most ') && !q.includes('highest')) {
    const pieces: string[] = [];
    if (matchedBatter) {
      pieces.push(
        `${matchedBatter.name} (${matchedBatter.team}): ${plural(matchedBatter.runs, 'run')} off ${plural(matchedBatter.balls, 'ball')} (${plural(matchedBatter.fours, 'four')}, ${plural(matchedBatter.sixes, 'six', 'sixes')}, SR ${matchedBatter.strikeRate})${matchedBatter.out ? ` — ${matchedBatter.dismissal}` : ' — not out'}.`,
      );
    }
    if (matchedBowler) {
      pieces.push(
        `Bowling: ${matchedBowler.wickets}/${matchedBowler.runs} in ${matchedBowler.overs} overs (econ ${matchedBowler.economy}).`,
      );
    }
    return {
      answer: pieces.join(' '),
      refused: false,
      citations: seqTail,
      factSummary: pieces,
    };
  }

  // Specific over lookup ("over 3" / "3rd over")
  const overMatch = q.match(/\bover\s*(\d+)\b/);
  if (overMatch) {
    const ovNum = Number(overMatch[1]);
    const ovBalls = cycleBalls.filter((b) => b.innings === match.currentInnings && b.over === ovNum);
    if (ovBalls.length === 0) {
      return {
        answer: `Over ${ovNum} of innings ${match.currentInnings} has not been bowled yet, so I cannot report stats for it.`,
        refused: true,
        citations: [],
        factSummary: [`Over ${ovNum} not present in stored balls`],
      };
    }
    const ovRuns = ovBalls.reduce((s, b) => s + b.totalRuns, 0);
    const ovWkts = ovBalls.filter((b) => b.isWicket).length;
    return {
      answer: `In innings ${match.currentInnings}, over ${ovNum} yielded ${ovRuns} run${ovRuns === 1 ? '' : 's'} and ${ovWkts} wicket${ovWkts === 1 ? '' : 's'} across ${ovBalls.length} recorded deliveries.`,
      refused: false,
      citations: ovBalls.map((b) => b.seq),
      factSummary: [`Innings ${match.currentInnings} over ${ovNum}: ${ovRuns} runs, ${ovWkts} wickets`],
    };
  }

  // Top scorer / highest run getter
  if (/\b(top|highest|best|leading)\b.*\b(scorer|batter|batsman|runs?)\b|\bwho.*most runs\b|\btop scorer\b/.test(q)) {
    const top = facts.topScorers[0];
    if (!top) {
      return {
        answer: 'No batting data is recorded yet.',
        refused: true,
        citations: [],
        factSummary: [],
      };
    }
    const runner = facts.topScorers[1];
    const extra = runner ? ` Next is ${runner.name} with ${runner.runs} (${runner.balls}b).` : '';
    return {
      answer: `${top.name} (${top.team}) is the top scorer with ${plural(top.runs, 'run')} off ${plural(top.balls, 'ball')} (${plural(top.fours, 'four')}, ${plural(top.sixes, 'six', 'sixes')}, SR ${top.sr}).${extra}`,
      refused: false,
      citations: seqTail,
      factSummary: [`${top.name}: ${top.runs} (${top.balls})`, `SR: ${top.sr}`],
    };
  }

  // Top wicket-taker / best bowler
  if (/\b(top|most|best|leading)\b.*\b(wicket|bowler)\b|\bwho.*wickets?\b|\bbest bowling\b/.test(q)) {
    const top = facts.topBowlers[0];
    if (!top) {
      return {
        answer: 'No bowling data is recorded yet.',
        refused: true,
        citations: [],
        factSummary: [],
      };
    }
    const runner = facts.topBowlers[1];
    const extra = runner ? ` Behind him is ${runner.name} (${runner.wickets}/${runner.runs}).` : '';
    return {
      answer: `${top.name} (${top.team}) leads the bowling with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runs} runs in ${top.overs} overs (economy ${top.econ}).${extra}`,
      refused: false,
      citations: seqTail,
      factSummary: [`${top.name}: ${top.wickets}/${top.runs} (${top.overs} ov)`, `Econ: ${top.econ}`],
    };
  }

  // Economy / strike rate
  if (/\b(economy|most economical)\b/.test(q)) {
    const eligible = [...allBowlers].filter((b) => b.legalBalls >= 1).sort((a, b) => a.economy - b.economy);
    const best = eligible[0];
    if (best) {
      return {
        answer: `${best.name} is the most economical bowler so far at ${best.economy} runs per over (${best.wickets}/${best.runs} in ${best.overs} overs).`,
        refused: false,
        citations: seqTail,
        factSummary: [`${best.name}: econ ${best.economy}`],
      };
    }
  }
  if (/\bstrike rate\b/.test(q)) {
    const eligible = [...allBatters].filter((b) => b.balls >= 1).sort((a, b) => b.strikeRate - a.strikeRate);
    const best = eligible[0];
    if (best) {
      return {
        answer: `${best.name} has the highest strike rate at ${best.strikeRate} (${best.runs} off ${best.balls} balls).`,
        refused: false,
        citations: seqTail,
        factSummary: [`${best.name}: SR ${best.strikeRate}`],
      };
    }
  }

  // Boundaries: sixes / fours / extras
  if (/\b(six|sixes|6s|four|fours|4s|boundar)\b/.test(q)) {
    return {
      answer: `So far in this match cycle there have been ${facts.totalFours} fours and ${facts.totalSixes} sixes (${facts.totalFours + facts.totalSixes} total boundaries).`,
      refused: false,
      citations: seqTail,
      factSummary: [`4s: ${facts.totalFours}`, `6s: ${facts.totalSixes}`],
    };
  }
  if (/\bextra/.test(q)) {
    return {
      answer: `There have been ${facts.totalExtras} extra runs conceded across ${cycleBalls.length} stored deliveries.`,
      refused: false,
      citations: seqTail,
      factSummary: [`Extras: ${facts.totalExtras}`],
    };
  }

  // Last over / recent balls
  if (/\b(last over|recent|latest over|previous over)\b/.test(q) && facts.lastOverSummary) {
    const lo = facts.lastOverSummary;
    return {
      answer: `Over ${lo.over} (innings ${lo.innings}): ${lo.runs} runs and ${lo.wickets} wicket${lo.wickets === 1 ? '' : 's'} — sequence: ${lo.balls}.`,
      refused: false,
      citations: cycleBalls.filter((b) => b.innings === lo.innings && b.over === lo.over).map((b) => b.seq),
      factSummary: [`Over ${lo.over}: ${lo.runs} runs, ${lo.wickets} wkts`],
    };
  }

  // Target / chase / win probability
  if (/\b(target|need|chase|required|win prob|who is winning|ahead)\b/.test(q)) {
    if (sb.target !== null && sb.runsNeeded !== null) {
      return {
        answer: `${sb.battingTeam} need ${sb.runsNeeded} more runs from ${sb.ballsRemaining} balls to reach the target of ${sb.target} (RRR ${sb.requiredRunRate ?? 0}). Deterministic win probability: ${sb.battingTeam} ${sb.winProbBatting}%, ${sb.bowlingTeam} ${100 - sb.winProbBatting}%.`,
        refused: false,
        citations: seqTail,
        factSummary: [`Target: ${sb.target}`, `Needed: ${sb.runsNeeded} off ${sb.ballsRemaining}`, `Win Prob: ${sb.winProbBatting}%`],
      };
    }
    return {
      answer: `It is currently the 1st innings (${facts.currentScore}, run rate ${sb.runRate}). No target has been set yet; deterministic model gives ${sb.battingTeam} ${sb.winProbBatting}% vs ${sb.bowlingTeam} ${100 - sb.winProbBatting}%.`,
      refused: false,
      citations: seqTail,
      factSummary: [facts.currentScore, `CRR: ${sb.runRate}`, `Win Prob: ${sb.winProbBatting}%`],
    };
  }

  // Explicit false-assumption correction (e.g. "India has scored 500/2, right?")
  const scoreClaim = q.match(/(\d+)\s*\/\s*(\d+)/);
  if (scoreClaim) {
    const claimedRuns = Number(scoreClaim[1]);
    const claimedWkts = Number(scoreClaim[2]);
    if (claimedRuns !== sb.runs || claimedWkts !== sb.wickets) {
      return {
        answer: `No — that score (${claimedRuns}/${claimedWkts}) does not match the stored match data. The actual recorded score is ${facts.currentScore}, run rate ${sb.runRate}.`,
        refused: false,
        citations: seqTail,
        factSummary: [`Rejected false claim ${claimedRuns}/${claimedWkts}`, `Actual: ${facts.currentScore}`],
      };
    }
    return {
      answer: `Yes — the recorded score matches ${facts.currentScore}, run rate ${sb.runRate}.`,
      refused: false,
      citations: seqTail,
      factSummary: [`Confirmed: ${facts.currentScore}`],
    };
  }

  // Current score / batting / bowling / summary
  if (/\b(score|status|summary|how is|batting|bowling|crease|run rate|crr|partnership|match)\b/.test(q)) {
    const chaseBit =
      sb.target !== null && sb.runsNeeded !== null
        ? ` Chasing ${sb.target}, need ${sb.runsNeeded} off ${sb.ballsRemaining} balls.`
        : '';
    const creaseBit =
      sb.striker && sb.currentBowler
        ? ` At the crease: ${sb.striker.name} (${sb.striker.runs}*)${sb.nonStriker ? ` & ${sb.nonStriker.name} (${sb.nonStriker.runs}*)` : ''}, bowler ${sb.currentBowler.name} (${sb.currentBowler.wickets}/${sb.currentBowler.runs}).`
        : '';
    return {
      answer: `${facts.currentScore}, run rate ${sb.runRate}.${chaseBit}${creaseBit}`,
      refused: false,
      citations: seqTail,
      factSummary: [facts.currentScore, `CRR: ${sb.runRate}`, `Balls stored: ${cycleBalls.length}`],
    };
  }

  // Default: honest refusal if question isn't answerable from match data
  return {
    answer: `I can only answer questions backed by the stored ball-by-ball data for ${match.title} (currently ${facts.currentScore}, ${cycleBalls.length} deliveries stored). Try asking about the score, top scorer, top wicket-taker, boundaries, last over, a specific player, or the chase.`,
    refused: true,
    citations: facts.seqRange ? [facts.seqRange[0], facts.seqRange[1]] : [],
    factSummary: ['Question outside match-data scope — refused without guessing'],
  };
}

function isScoreOnlyQuestion(question: string): boolean {
  const q = question.toLowerCase();
  const asksScore = /\b(current score|what(?:'s| is) the score|score right now|run rate|crr|match status|score\b)\b/.test(q);
  const asksDetails = /\b(top|highest|most|best|leading|scorer|wicket|bowler|batter|batsman|player|strike rate|economy|boundar|four|six|4s|6s|extra|last over|recent|over\s*\d|chase|target|win prob|who|summary|partnership|fall)\b/.test(q);
  return asksScore && !asksDetails && !/(\d+)\s*\/\s*(\d+)/.test(q);
}

function buildCompactScoreFacts(facts: MatchFactsPacket) {
  return {
    match: facts.matchTitle,
    status: facts.status,
    currentScore: facts.currentScore,
    runRate: facts.runRate,
    target: facts.target,
    runsNeeded: facts.runsNeeded,
    ballsRemaining: facts.ballsRemaining,
    seqRange: facts.seqRange,
  };
}

export async function askTheMatch(
  match: MatchRow,
  cycleBalls: BallEvent[],
  question: string,
): Promise<AskMatchResponse> {
  const start = Date.now();
  const cleanQ = question.trim();

  // Layer 1: Explicit refusal for out-of-scope questions (never guess!)
  const scopeCheck = detectOutOfScopeQuestion(cleanQ);
  if (scopeCheck.outOfScope) {
    metrics.askRefused += 1;
    metrics.deterministicResponses += 1;
    return {
      answer: `I can't answer that from the live match data because ${scopeCheck.reason}. Ask me about the current score, top scorer, top wicket-taker, run rate, boundaries, partnerships, or any over bowled so far.`,
      grounded: true,
      verified: true,
      refused: true,
      source: 'grounded-engine',
      citations: [],
      factSummary: [`Guardrail refused: ${scopeCheck.reason}`],
      latencyMs: Date.now() - start,
      generatedAt: new Date().toISOString(),
      seqRange: cycleBalls.length ? [cycleBalls[0].seq, cycleBalls[cycleBalls.length - 1].seq] : null,
      verificationNote: 'Refused by out-of-scope guardrail before calling LLM',
    };
  }

  const cacheKey = buildAskCacheKey(match, cycleBalls, cleanQ);
  const cached = getCachedAsk(cacheKey);
  if (cached) {
    metrics.askCacheHits += 1;
    return {
      ...cached,
      latencyMs: Date.now() - start,
      verificationNote: 'Served from bounded TTL cache (verified against current match state)',
    };
  }

  const facts = buildFactsPacket(match, cycleBalls);
  const scoreOnly = isScoreOnlyQuestion(cleanQ);
  const promptFactsJson = JSON.stringify(scoreOnly ? buildCompactScoreFacts(facts) : facts);
  const factsJson = JSON.stringify(facts);
  const citations = cycleBalls.slice(-8).map((b) => b.seq);
  const seqRange = facts.seqRange;

  // Layer 2: Try multi-provider LLM chain (Gemini -> Groq) strictly grounded in compact facts JSON
  const llmRes = await callLlmDetailed({
    purpose: 'ask',
    system:
      'Krikbuzz AI cricket assistant. Answer ONLY from the JSON match facts. NEVER invent, estimate, or alter any number or player name. If unavailable, start reply with "CANNOT_ANSWER:". Max 2 short sentences.',
    user: `Facts:\n${promptFactsJson}\nQ: ${cleanQ}`,
    maxTokens: 120,
    temperature: 0.1,
    timeoutMs: 8000,
  });

  if (llmRes) {
    const llmReply = llmRes.text.trim();
    if (/^CANNOT_ANSWER\b/i.test(llmReply)) {
      const cleanedRefusal = llmReply.replace(/^CANNOT_ANSWER[:.\-\s]*/i, '').trim();
      if (cleanedRefusal.length >= 10) {
        metrics.askRefused += 1;
        const response: AskMatchResponse = {
          answer: cleanedRefusal,
          grounded: true,
          verified: true,
          refused: true,
          source: 'llm',
          citations,
          factSummary: [`${llmRes.provider} refused — data unavailable in stored balls`],
          latencyMs: Date.now() - start,
          generatedAt: new Date().toISOString(),
          seqRange,
          verificationNote: `Refused by ${llmRes.provider} (${llmRes.model}) due to insufficient stored match facts`,
        };
        setCachedAsk(cacheKey, response);
        return response;
      }
      // Bare "CANNOT_ANSWER." with no explanation -> fall through to deterministic grounded correction/refusal
    } else {
      // Layer 3: Numeric fact-checker rejects ANY hallucinated number
      const verification = verifyNumericGrounding(llmReply, factsJson);
      if (verification.ok) {
        metrics.askLlm += 1;
        const response: AskMatchResponse = {
          answer: llmReply,
          grounded: true,
          verified: true,
          refused: false,
          source: 'llm',
          citations,
          factSummary: [
            facts.currentScore,
            seqRange ? `Verified against seq #${seqRange[0]}–#${seqRange[1]}` : 'No balls yet',
          ],
          latencyMs: Date.now() - start,
          generatedAt: new Date().toISOString(),
          seqRange,
          verificationNote: `All numbers verified (${llmRes.provider} / ${llmRes.model})`,
        };
        setCachedAsk(cacheKey, response);
        return response;
      }
      metrics.guardrailBlocks += 1;
      console.warn('[ai:ask] Blocked ungrounded numbers from LLM:', verification.ungroundedNumbers);
    }
  }

  // Deterministic grounded fallback (also used when no LLM key is configured)
  const fallback = deterministicAnswer(cleanQ, match, cycleBalls, facts);
  if (fallback.refused) metrics.askRefused += 1;
  else metrics.askFallback += 1;
  metrics.deterministicResponses += 1;
  const response: AskMatchResponse = {
    answer: fallback.answer,
    grounded: true,
    verified: true,
    refused: fallback.refused,
    source: 'grounded-engine',
    citations: fallback.citations,
    factSummary: fallback.factSummary,
    latencyMs: Date.now() - start,
    generatedAt: new Date().toISOString(),
    seqRange,
    verificationNote: fallback.refused
      ? 'Refused — question outside stored match data'
      : 'Computed directly from stored ball-by-ball records',
  };
  setCachedAsk(cacheKey, response);
  return response;
}
