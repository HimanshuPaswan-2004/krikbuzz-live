import { formatOvers, runsToBucket } from '../../../shared/types.js';
import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  FallOfWicket,
  InningsScore,
  MatchMomentum,
  OverAggregate,
  Scoreboard,
} from '../../../shared/types.js';
import type { MatchRow } from '../db/types.js';

export interface ComputedMatchState {
  scoreboard: Scoreboard;
  momentum: MatchMomentum;
  battingCard: Record<1 | 2, BatterStats[]>;
  bowlingCard: Record<1 | 2, BowlerStats[]>;
  oversSummary: Record<1 | 2, OverAggregate[]>;
  fallOfWickets: Record<1 | 2, FallOfWicket[]>;
  inningsTotals: Record<1 | 2, InningsScore | null>;
}

/**
 * Deterministic rolling match-momentum analytics over the last 12 legal deliveries
 * (2 overs) vs the current innings run rate.
 */
export function computeMatchMomentum(
  innBalls: BallEvent[],
  maxOvers: number,
  overallRunRate: number,
): MatchMomentum {
  const legalCount = innBalls.filter((b) => b.isLegal).length;
  const currentOver = Math.floor(legalCount / 6) + 1;
  const phase: MatchMomentum['phase'] =
    currentOver <= Math.max(2, Math.round(maxOvers * 0.3))
      ? 'Powerplay'
      : currentOver > Math.max(1, maxOvers - Math.max(2, Math.round(maxOvers * 0.3)))
        ? 'Death'
        : 'Middle';

  if (innBalls.length === 0) {
    return {
      phase,
      recentRunRate: 0,
      overallRunRate: 0,
      delta: 0,
      trend: 'steady',
      boundaryPercent: 0,
      dotPercent: 0,
      recentWickets: 0,
      label: 'Awaiting first ball',
    };
  }

  // Take trailing window covering last 12 legal balls (including extras in that span)
  let legalSeen = 0;
  let startIdx = innBalls.length;
  for (let i = innBalls.length - 1; i >= 0; i--) {
    startIdx = i;
    if (innBalls[i].isLegal) {
      legalSeen += 1;
      if (legalSeen >= 12) break;
    }
  }
  const windowBalls = innBalls.slice(startIdx);
  const windowRuns = windowBalls.reduce((s, b) => s + b.totalRuns, 0);
  const windowLegal = windowBalls.filter((b) => b.isLegal).length;
  const recentWickets = windowBalls.filter((b) => b.isWicket).length;
  const recentRunRate = windowLegal > 0 ? Number(((windowRuns / windowLegal) * 6).toFixed(2)) : 0;
  const delta = Number((recentRunRate - overallRunRate).toFixed(2));

  const totalBoundaries = innBalls.filter((b) => b.runsOffBat === 4 || b.runsOffBat === 6).length;
  const totalDots = innBalls.filter((b) => b.isLegal && b.totalRuns === 0).length;
  const boundaryPercent = legalCount > 0 ? Math.round((totalBoundaries / legalCount) * 100) : 0;
  const dotPercent = legalCount > 0 ? Math.round((totalDots / legalCount) * 100) : 0;

  let trend: MatchMomentum['trend'] = 'steady';
  let label = 'Steady tempo';
  if (recentWickets >= 2 && delta <= 0) {
    trend = 'pressure';
    label = `Bowling surge (${recentWickets} wkts in last ${windowLegal}b)`;
  } else if (delta >= 1.5 && recentWickets <= 1) {
    trend = 'surging';
    label = `Batting surge (+${delta.toFixed(1)} above CRR)`;
  } else if (delta <= -1.5) {
    trend = 'pressure';
    label = `Squeezed (${delta.toFixed(1)} below CRR)`;
  } else if (recentWickets === 1) {
    label = `Balanced · ${recentWickets} recent wicket`;
  }

  return {
    phase,
    recentRunRate,
    overallRunRate,
    delta,
    trend,
    boundaryPercent,
    dotPercent,
    recentWickets,
    label,
  };
}

function ballLabel(ball: BallEvent): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extraRuns > 1 ? `${ball.extraRuns}WD` : 'WD';
  if (ball.extraType === 'no_ball') return ball.runsOffBat > 0 ? `${ball.runsOffBat}NB` : 'NB';
  if (ball.extraType === 'bye') return `${ball.extraRuns}B`;
  if (ball.extraType === 'leg_bye') return `${ball.extraRuns}LB`;
  if (ball.totalRuns === 0) return '•';
  return String(ball.totalRuns);
}

function formatDismissal(ball: BallEvent): string {
  switch (ball.wicketType) {
    case 'bowled':
      return `b ${ball.bowler}`;
    case 'caught':
      return `c field b ${ball.bowler}`;
    case 'lbw':
      return `lbw b ${ball.bowler}`;
    case 'stumped':
      return `st keeper b ${ball.bowler}`;
    case 'run_out':
      return `run out`;
    default:
      return `out b ${ball.bowler}`;
  }
}

/**
 * Deterministic win probability model (0..100 for batting team).
 * Transparent, explainable, and updates on every single delivery.
 */
export function computeWinProbability(params: {
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legalBalls: number;
  maxBalls: number;
  target: number | null;
  status: MatchRow['status'];
  resultText: string | null;
}): number {
  const { innings, runs, wickets, legalBalls, maxBalls, target, status, resultText } = params;
  if (status === 'completed' && resultText) {
    return innings === 2 && target !== null && runs >= target ? 100 : 0;
  }

  const wicketsLeft = Math.max(0, 10 - wickets);
  const ballsLeft = Math.max(0, maxBalls - legalBalls);

  if (innings === 1) {
    const crr = legalBalls > 0 ? (runs / legalBalls) * 6 : 8.5;
    const parRate = 9.0; // lively T10 par
    const projected = runs + (ballsLeft / 6) * (crr * 0.55 + parRate * 0.45) * (0.65 + (wicketsLeft / 10) * 0.45);
    const parTotal = (maxBalls / 6) * parRate;
    const raw = 50 + (projected - parTotal) * 1.15 - (wickets - 2) * 2.2;
    return Math.round(Math.max(8, Math.min(92, raw)));
  }

  // 2nd innings chase equation
  const needed = Math.max(0, (target ?? 0) - runs);
  if (needed === 0) return 100;
  if (ballsLeft === 0 || wicketsLeft === 0) return 0;

  const rrr = (needed / ballsLeft) * 6;
  const crr = legalBalls > 0 ? (runs / legalBalls) * 6 : 8.0;
  const pressure = rrr - Math.max(6.0, crr);
  const raw = 52 - pressure * 5.2 + (wicketsLeft - 5) * 4.5 + (ballsLeft < 18 ? (needed <= ballsLeft * 1.2 ? 8 : -8) : 0);
  return Math.round(Math.max(3, Math.min(97, raw)));
}

function buildInningsStats(
  balls: BallEvent[],
  innings: 1 | 2,
  battingTeam: string,
  battingTeamCode: string,
  bowlingTeam: string,
): {
  summary: InningsScore;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  overs: OverAggregate[];
  fow: FallOfWicket[];
  partnershipRuns: number;
  partnershipBalls: number;
} {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let partnershipRuns = 0;
  let partnershipBalls = 0;

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();
  const overMap = new Map<number, OverAggregate>();
  const overRunsByBowler = new Map<string, number>();
  const overLegalByBowler = new Map<string, number>();
  const fow: FallOfWicket[] = [];

  const ensureBatter = (name: string) => {
    let b = batterMap.get(name);
    if (!b) {
      b = {
        name,
        team: battingTeam,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: null,
        isOnStrike: false,
        isAtCrease: true,
      };
      batterMap.set(name, b);
    }
    return b;
  };

  const ensureBowler = (name: string) => {
    let bo = bowlerMap.get(name);
    if (!bo) {
      bo = {
        name,
        team: bowlingTeam,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        dots: 0,
        isCurrent: false,
      };
      bowlerMap.set(name, bo);
    }
    return bo;
  };

  let lastStriker: string | null = null;
  let lastNonStriker: string | null = null;
  let lastBowler: string | null = null;

  for (const ball of balls) {
    runs += ball.totalRuns;
    extras += ball.extraRuns;
    if (ball.isLegal) legalBalls += 1;

    const batter = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    const bowler = ensureBowler(ball.bowler);

    // Balls faced: wides don't count as a ball faced; no-balls do
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
      partnershipBalls += 1;
    }
    batter.runs += ball.runsOffBat;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;
    partnershipRuns += ball.totalRuns;

    // Bowler figures: byes & leg-byes don't count against bowler runs
    const runsConcededByBowler =
      ball.extraType === 'bye' || ball.extraType === 'leg_bye' ? 0 : ball.totalRuns;
    bowler.runs += runsConcededByBowler;
    if (ball.isLegal) bowler.legalBalls += 1;
    if (ball.totalRuns === 0 && ball.isLegal) bowler.dots += 1;

    // Track maiden per over
    const key = `${ball.over}:${ball.bowler}`;
    overRunsByBowler.set(key, (overRunsByBowler.get(key) || 0) + runsConcededByBowler);
    if (ball.isLegal) {
      overLegalByBowler.set(key, (overLegalByBowler.get(key) || 0) + 1);
      if (overLegalByBowler.get(key) === 6 && (overRunsByBowler.get(key) || 0) === 0) {
        bowler.maidens += 1;
      }
    }

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      outBatter.isAtCrease = false;
      outBatter.dismissal = formatDismissal(ball);
      if (ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }
      fow.push({
        wicketNumber: wickets,
        scoreAtFall: runs,
        overs: formatOvers(legalBalls),
        batter: outName,
        bowler: ball.bowler,
        wicketType: ball.wicketType,
        seq: ball.seq,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    // Over aggregate
    let ov = overMap.get(ball.over);
    if (!ov) {
      ov = {
        innings,
        over: ball.over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        balls: [],
        bucket: '0-5',
        isComplete: false,
      };
      overMap.set(ball.over, ov);
    }
    ov.runs += ball.totalRuns;
    if (ball.isWicket) ov.wickets += 1;
    if (ball.isLegal) ov.legalBalls += 1;
    ov.isComplete = ov.legalBalls >= 6;
    ov.bucket = runsToBucket(ov.runs);
    ov.balls.push({
      seq: ball.seq,
      label: ballLabel(ball),
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
      isBoundary: ball.runsOffBat === 4 || ball.runsOffBat === 6,
      isExtra: ball.extraType !== 'none',
      shotZone: ball.shotZone,
    });

    lastStriker = ball.batter;
    lastNonStriker = ball.nonStriker;
    lastBowler = ball.bowler;
  }

  for (const b of batterMap.values()) {
    b.strikeRate = b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0;
    b.isOnStrike = !b.out && b.name === lastStriker;
    b.isAtCrease = !b.out && (b.name === lastStriker || b.name === lastNonStriker);
  }

  for (const bo of bowlerMap.values()) {
    bo.overs = formatOvers(bo.legalBalls);
    bo.economy = bo.legalBalls > 0 ? Number(((bo.runs / bo.legalBalls) * 6).toFixed(2)) : 0;
    bo.isCurrent = bo.name === lastBowler;
  }

  const runRate = legalBalls > 0 ? Number(((runs / legalBalls) * 6).toFixed(2)) : 0;

  return {
    summary: {
      innings,
      battingTeam,
      battingTeamCode,
      bowlingTeam,
      runs,
      wickets,
      legalBalls,
      overs: formatOvers(legalBalls),
      runRate,
      extras,
    },
    batters: Array.from(batterMap.values()),
    bowlers: Array.from(bowlerMap.values()),
    overs: Array.from(overMap.values()).sort((a, b) => a.over - b.over),
    fow,
    partnershipRuns,
    partnershipBalls,
  };
}

export function computeMatchState(match: MatchRow, ballsForCycle: BallEvent[]): ComputedMatchState {
  const inn1Balls = ballsForCycle.filter((b) => b.innings === 1);
  const inn2Balls = ballsForCycle.filter((b) => b.innings === 2);

  const inn1 = buildInningsStats(inn1Balls, 1, match.teamA.name, match.teamA.code, match.teamB.name);
  const inn2 = buildInningsStats(inn2Balls, 2, match.teamB.name, match.teamB.code, match.teamA.name);

  const active = match.currentInnings === 1 ? inn1 : inn2;
  const maxBalls = match.maxOvers * 6;
  const ballsRemaining = Math.max(0, maxBalls - active.summary.legalBalls);
  const currentOver = Math.min(match.maxOvers, Math.floor(active.summary.legalBalls / 6) + 1);
  const currentOverBalls = active.summary.legalBalls % 6;

  // Prediction opens for next unstarted over:
  // If 0 legal balls bowled in innings, over 1 hasn't started -> open over 1.
  // Once 1+ ball of over 1 is bowled -> over 1 locked -> open over 2.
  const nextPredictableOver =
    active.summary.legalBalls === 0
      ? 1
      : Math.floor(active.summary.legalBalls / 6) + 2;

  const target = match.currentInnings === 2 ? match.target : null;
  const runsNeeded = target !== null ? Math.max(0, target - active.summary.runs) : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining > 0
      ? Number(((runsNeeded / ballsRemaining) * 6).toFixed(2))
      : null;

  const winProbBatting = computeWinProbability({
    innings: match.currentInnings,
    runs: active.summary.runs,
    wickets: active.summary.wickets,
    legalBalls: active.summary.legalBalls,
    maxBalls,
    target,
    status: match.status,
    resultText: match.resultText,
  });

  const striker = active.batters.find((b) => b.isOnStrike) || active.batters.find((b) => !b.out) || null;
  const nonStriker =
    active.batters.find((b) => b.isAtCrease && b.name !== striker?.name) || null;
  const currentBowler = active.bowlers.find((bo) => bo.isCurrent) || null;

  const scoreboard: Scoreboard = {
    innings: match.currentInnings,
    battingTeam: active.summary.battingTeam,
    battingTeamCode: active.summary.battingTeamCode,
    bowlingTeam: active.summary.bowlingTeam,
    runs: active.summary.runs,
    wickets: active.summary.wickets,
    legalBalls: active.summary.legalBalls,
    overs: active.summary.overs,
    runRate: active.summary.runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    winProbBatting,
    currentOver,
    currentOverBalls,
    nextPredictableOver,
    partnershipRuns: active.partnershipRuns,
    partnershipBalls: active.partnershipBalls,
    striker,
    nonStriker,
    currentBowler,
    firstInnings: inn1Balls.length > 0 || match.currentInnings === 2 ? inn1.summary : null,
    secondInnings: inn2Balls.length > 0 ? inn2.summary : null,
    status: match.status,
    resultText: match.resultText,
  };

  const activeInnBalls = match.currentInnings === 1 ? inn1Balls : inn2Balls;
  const momentum = computeMatchMomentum(activeInnBalls, match.maxOvers, active.summary.runRate);

  return {
    scoreboard,
    momentum,
    battingCard: { 1: inn1.batters, 2: inn2.batters },
    bowlingCard: { 1: inn1.bowlers, 2: inn2.bowlers },
    oversSummary: { 1: inn1.overs, 2: inn2.overs },
    fallOfWickets: { 1: inn1.fow, 2: inn2.fow },
    inningsTotals: {
      1: inn1Balls.length > 0 ? inn1.summary : null,
      2: inn2Balls.length > 0 ? inn2.summary : null,
    },
  };
}
