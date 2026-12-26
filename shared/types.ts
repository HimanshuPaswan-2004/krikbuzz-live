export type Role = 'fan' | 'admin';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export type WicketType = 'none' | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';

export type ShotZone =
  | 'cover'
  | 'mid_off'
  | 'mid_on'
  | 'mid_wicket'
  | 'square_leg'
  | 'fine_leg'
  | 'third_man'
  | 'straight'
  | 'none';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
}

export interface TeamInfo {
  code: string;
  name: string;
  color: string;
  accent: string;
}

export interface MatchSummary {
  id: string;
  title: string;
  venue: string;
  format: string;
  maxOvers: number;
  status: 'live' | 'innings_break' | 'completed';
  cycle: number;
  currentInnings: 1 | 2;
  target: number | null;
  teamA: TeamInfo;
  teamB: TeamInfo;
  tossSummary: string;
  resultText: string | null;
  simulatorRunning: boolean;
  lastSeq: number;
  scoreboard: Scoreboard;
  updatedAt: string;
}

export interface BallEvent {
  seq: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  /** 1-indexed over number (Over 1 = 0.1..0.6, Over 2 = 1.1..1.6) */
  over: number;
  /** Legal ball count within the over (1..6), or 0/current for extras */
  ballInOver: number;
  /** Legal deliveries in this innings after this ball (used for exact X.Y overs) */
  legalBallsTotal: number;
  isLegal: boolean;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extraType: ExtraType;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType;
  dismissedBatter: string | null;
  shotZone: ShotZone;
  battingTeam: string;
  bowlingTeam: string;
  commentary: string | null;
  commentarySource: 'llm' | 'grounded-engine' | 'pending';
  commentaryMeta?: CommentaryMeta;
  createdAt: string;
}

export interface CommentaryMeta {
  provider: string;
  model: string;
  status: 'generated' | 'fallback' | 'guardrail_fallback' | 'selective_deterministic';
  ballSeq: number;
  usedFallback: boolean;
}

export interface BatterStats {
  name: string;
  team: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  isOnStrike: boolean;
  isAtCrease: boolean;
}

export interface BowlerStats {
  name: string;
  team: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  dots: number;
  isCurrent: boolean;
}

export interface OverAggregate {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  balls: Array<{
    seq: number;
    label: string;
    totalRuns: number;
    isWicket: boolean;
    isBoundary: boolean;
    isExtra: boolean;
    shotZone: ShotZone;
  }>;
  bucket: PredictionBucket;
  isComplete: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  scoreAtFall: number;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: WicketType;
  seq: number;
}

export interface InningsScore {
  innings: 1 | 2;
  battingTeam: string;
  battingTeamCode: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
}

export interface Scoreboard {
  innings: 1 | 2;
  battingTeam: string;
  battingTeamCode: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  requiredRunRate: number | null;
  winProbBatting: number;
  currentOver: number;
  currentOverBalls: number;
  nextPredictableOver: number;
  partnershipRuns: number;
  partnershipBalls: number;
  striker: BatterStats | null;
  nonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  firstInnings: InningsScore | null;
  secondInnings: InningsScore | null;
  status: 'live' | 'innings_break' | 'completed';
  resultText: string | null;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  userName: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number | null;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  totalPredictions: number;
  streak: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: Role;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  scoreLine: string;
  headline: string;
  highlights: [string, string, string];
  source: 'llm' | 'grounded-engine';
  seqStart: number;
  seqEnd: number;
  createdAt: string;
}

export interface AskMatchResponse {
  answer: string;
  grounded: boolean;
  verified: boolean;
  refused: boolean;
  source: 'llm' | 'grounded-engine';
  citations: number[];
  factSummary: string[];
  latencyMs: number;
  generatedAt?: string;
  seqRange?: [number, number] | null;
  verificationNote?: string;
}

export interface MatchMomentum {
  phase: 'Powerplay' | 'Middle' | 'Death';
  recentRunRate: number;
  overallRunRate: number;
  delta: number;
  trend: 'surging' | 'steady' | 'pressure';
  boundaryPercent: number;
  dotPercent: number;
  recentWickets: number;
  label: string;
}

export interface ModerationLog {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  reason: string;
  method: 'rules' | 'llm' | 'hybrid';
  createdAt: string;
}

export type WsServerMessage =
  | {
      type: 'snapshot';
      match: MatchSummary;
      replayedCount?: number;
      replayMode?: 'ring' | 'db' | 'none';
      resynced?: boolean;
      lastSeq: number;
      instanceId: string;
      serverTime: number;
    }
  | {
      type: 'ball';
      seq: number;
      matchId: string;
      ball: BallEvent;
      scoreboard: Scoreboard;
      matchStatus: 'live' | 'innings_break' | 'completed';
      replayed?: boolean;
      serverTime: number;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      source: 'llm' | 'grounded-engine';
      meta?: CommentaryMeta;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'prediction_scored';
      matchId: string;
      cycle: number;
      innings: 1 | 2;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
      scoredCount: number;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryRecord;
    }
  | {
      type: 'match_cycle';
      matchId: string;
      cycle: number;
      lastSeq: number;
      scoreboard: Scoreboard;
      resultText: string | null;
    }
  | {
      type: 'pong';
      ts: number;
      serverTime: number;
    };

export const BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function runsToBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  actualBucket: PredictionBucket;
  points: number;
} {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actualBucket));
  if (diff === 0) return { actualBucket, points: 10 };
  if (diff === 1) return { actualBucket, points: 3 };
  return { actualBucket, points: 0 };
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
