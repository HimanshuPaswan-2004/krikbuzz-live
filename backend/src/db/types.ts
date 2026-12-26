import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  ModerationLog,
  PredictionBucket,
  PredictionRecord,
  Role,
  TeamInfo,
  User,
} from '../../../shared/types.js';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface MatchRow {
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
  updatedAt: string;
}

export interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  userId: string | null;
  matchId: string;
  createdAt: string;
}

export interface Database {
  readonly driver: 'sqlite' | 'postgres';
  init(): Promise<void>;
  ping(): Promise<{ ok: boolean; latencyMs: number; error?: string }>;
  close(): Promise<void>;

  // Users
  createUser(input: {
    id: string;
    email: string;
    name: string;
    role: Role;
    passwordHash: string;
  }): Promise<StoredUser>;
  getUserByEmail(email: string): Promise<StoredUser | null>;
  getUserById(id: string): Promise<User | null>;

  // Matches
  upsertMatch(match: MatchRow): Promise<void>;
  getMatch(id: string): Promise<MatchRow | null>;
  listMatches(): Promise<MatchRow[]>;
  updateMatchState(
    id: string,
    patch: Partial<
      Pick<
        MatchRow,
        'status' | 'cycle' | 'currentInnings' | 'target' | 'resultText' | 'simulatorRunning' | 'lastSeq'
      >
    >,
  ): Promise<void>;

  // Balls (strictly monotonic seq per match)
  getNextSeq(matchId: string): Promise<number>;
  insertBall(ball: BallEvent): Promise<void>;
  updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'llm' | 'grounded-engine',
  ): Promise<void>;
  getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]>;
  getBallsForCycle(matchId: string, cycle: number): Promise<BallEvent[]>;
  getBallBySeq(matchId: string, seq: number): Promise<BallEvent | null>;

  // Predictions (unique per userId + matchId + cycle + innings + over)
  createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    userId: string;
    userName: string;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord>;
  getPendingPredictionsForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    over: number,
  ): Promise<PredictionRecord[]>;
  scorePredictionsBatch(
    updates: Array<{
      id: string;
      actualRuns: number;
      actualBucket: PredictionBucket;
      pointsAwarded: number;
    }>,
  ): Promise<void>;
  getUserPredictions(matchId: string, userId: string, cycle?: number): Promise<PredictionRecord[]>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;

  // Chat & moderation
  insertChatMessage(msg: ChatMessage): Promise<void>;
  getRecentChat(matchId: string, limit: number): Promise<ChatMessage[]>;
  insertModerationLog(log: ModerationLog): Promise<void>;
  getModerationLogs(matchId: string, limit: number): Promise<ModerationLog[]>;

  // Innings summaries (G2)
  saveInningsSummary(summary: InningsSummaryRecord): Promise<void>;
  getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]>;

  // Push subscriptions (Bonus)
  savePushSubscription(sub: PushSubscriptionRow): Promise<void>;
  deletePushSubscription(endpoint: string): Promise<void>;
  listPushSubscriptions(matchId?: string): Promise<PushSubscriptionRow[]>;
}
