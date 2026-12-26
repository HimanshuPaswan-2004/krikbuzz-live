import type {
  AskMatchResponse,
  BallEvent,
  BatterStats,
  BowlerStats,
  ChatMessage,
  FallOfWicket,
  InningsScore,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchMomentum,
  MatchSummary,
  ModerationLog,
  OverAggregate,
  PredictionBucket,
  PredictionRecord,
  Scoreboard,
  User,
  WsServerMessage,
} from '../../shared/types';

export type {
  AskMatchResponse,
  BallEvent,
  BatterStats,
  BowlerStats,
  ChatMessage,
  FallOfWicket,
  InningsScore,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchMomentum,
  MatchSummary,
  ModerationLog,
  OverAggregate,
  PredictionBucket,
  PredictionRecord,
  Scoreboard,
  User,
  WsServerMessage,
};

export interface MatchDetailPayload {
  match: MatchSummary;
  scoreboard: Scoreboard;
  momentum?: MatchMomentum;
  battingCard: Record<1 | 2, BatterStats[]>;
  bowlingCard: Record<1 | 2, BowlerStats[]>;
  oversSummary: Record<1 | 2, OverAggregate[]>;
  fallOfWickets: Record<1 | 2, FallOfWicket[]>;
  inningsTotals: Record<1 | 2, InningsScore | null>;
  inningsSummaries: InningsSummaryRecord[];
  recentBalls: BallEvent[];
}

export type AppPage =
  | 'home'
  | 'live'
  | 'scorecard'
  | 'predictions'
  | 'chat'
  | 'ask'
  | 'simulator'
  | 'profile';

export type ActiveTab = 'feed' | 'predict' | 'chat' | 'ask' | 'scorecard';

export interface HealthInfo {
  status: string;
  instanceId: string;
  db: string;
  dbConnected?: boolean;
  dbLatencyMs?: number;
  redis: string;
  aiProvider: string;
  connectedClients: number;
  demoMatchSeq: number;
  uptimeSeconds: number;
}

export interface MetricsPayload {
  instanceId: string;
  db: string;
  dbPing: { ok: boolean; latencyMs: number; error?: string };
  uptimeSeconds: number;
  memoryMb: number;
  api: {
    totalRequests: number;
    errors4xx: number;
    errors5xx: number;
    p50Ms: number;
    p95Ms: number;
    maxMs: number;
    avgMs: number;
  };
  ws: {
    connectionsTotal: number;
    activeConnections: number;
    ballsBroadcast: number;
    replaysFromRam: number;
    replaysFromDb: number;
    replayedBallsTotal: number;
    lastBroadcastFanoutMs: number;
  };
  ai: {
    commentaryLlm: number;
    commentaryFallback: number;
    askLlm: number;
    askFallback: number;
    askRefused: number;
    guardrailBlocks: number;
    moderationBlocks: number;
  };
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'replay' | 'wicket' | 'boundary' | 'points' | 'error';
  title: string;
  subtitle?: string;
}
