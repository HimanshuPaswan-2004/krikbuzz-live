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
  battingCard: Record<1 | 2, BatterStats[]>;
  bowlingCard: Record<1 | 2, BowlerStats[]>;
  oversSummary: Record<1 | 2, OverAggregate[]>;
  fallOfWickets: Record<1 | 2, FallOfWicket[]>;
  inningsTotals: Record<1 | 2, InningsScore | null>;
  inningsSummaries: InningsSummaryRecord[];
  recentBalls: BallEvent[];
}

export type ActiveTab = 'feed' | 'predict' | 'chat' | 'ask' | 'scorecard';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'replay' | 'wicket' | 'boundary' | 'points' | 'error';
  title: string;
  subtitle?: string;
}
