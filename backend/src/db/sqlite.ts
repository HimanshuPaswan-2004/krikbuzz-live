import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { scorePrediction } from '../../../shared/types.js';
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  ModerationLog,
  PredictionBucket,
  PredictionRecord,
  Role,
  User,
} from '../../../shared/types.js';
import type { Database, MatchRow, PushSubscriptionRow, StoredUser } from './types.js';

function toUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as Role,
    createdAt: String(row.created_at),
  };
}

function toBall(row: Record<string, unknown>): BallEvent {
  return {
    seq: Number(row.seq),
    matchId: String(row.match_id),
    cycle: Number(row.cycle),
    innings: Number(row.innings) as 1 | 2,
    over: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    legalBallsTotal: Number(row.legal_balls_total),
    isLegal: Boolean(row.is_legal),
    batter: String(row.batter),
    nonStriker: String(row.non_striker),
    bowler: String(row.bowler),
    runsOffBat: Number(row.runs_off_bat),
    extraType: row.extra_type as BallEvent['extraType'],
    extraRuns: Number(row.extra_runs),
    totalRuns: Number(row.total_runs),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type as BallEvent['wicketType'],
    dismissedBatter: row.dismissed_batter ? String(row.dismissed_batter) : null,
    shotZone: row.shot_zone as BallEvent['shotZone'],
    battingTeam: String(row.batting_team),
    bowlingTeam: String(row.bowling_team),
    commentary: row.commentary ? String(row.commentary) : null,
    commentarySource: (row.commentary_source as BallEvent['commentarySource']) || 'pending',
    createdAt: String(row.created_at),
  };
}

function toMatch(row: Record<string, unknown>): MatchRow {
  return {
    id: String(row.id),
    title: String(row.title),
    venue: String(row.venue),
    format: String(row.format),
    maxOvers: Number(row.max_overs),
    status: row.status as MatchRow['status'],
    cycle: Number(row.cycle),
    currentInnings: Number(row.current_innings) as 1 | 2,
    target: row.target === null || row.target === undefined ? null : Number(row.target),
    teamA: JSON.parse(String(row.team_a_json)),
    teamB: JSON.parse(String(row.team_b_json)),
    tossSummary: String(row.toss_summary),
    resultText: row.result_text ? String(row.result_text) : null,
    simulatorRunning: Boolean(row.simulator_running),
    lastSeq: Number(row.last_seq),
    updatedAt: String(row.updated_at),
  };
}

function toPrediction(row: Record<string, unknown>): PredictionRecord {
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    cycle: Number(row.cycle),
    userId: String(row.user_id),
    userName: String(row.user_name),
    innings: Number(row.innings) as 1 | 2,
    over: Number(row.over_num),
    bucket: row.bucket as PredictionBucket,
    status: row.status as 'pending' | 'scored',
    actualRuns: row.actual_runs === null || row.actual_runs === undefined ? null : Number(row.actual_runs),
    actualBucket: row.actual_bucket ? (row.actual_bucket as PredictionBucket) : null,
    pointsAwarded:
      row.points_awarded === null || row.points_awarded === undefined
        ? null
        : Number(row.points_awarded),
    createdAt: String(row.created_at),
    scoredAt: row.scored_at ? String(row.scored_at) : null,
  };
}

export class SqliteDatabase implements Database {
  readonly driver = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(private readonly filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        venue TEXT NOT NULL,
        format TEXT NOT NULL,
        max_overs INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'live',
        cycle INTEGER NOT NULL DEFAULT 1,
        current_innings INTEGER NOT NULL DEFAULT 1,
        target INTEGER,
        team_a_json TEXT NOT NULL,
        team_b_json TEXT NOT NULL,
        toss_summary TEXT NOT NULL,
        result_text TEXT,
        simulator_running INTEGER NOT NULL DEFAULT 1,
        last_seq INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS balls (
        match_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_num INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        legal_balls_total INTEGER NOT NULL,
        is_legal INTEGER NOT NULL,
        batter TEXT NOT NULL,
        non_striker TEXT NOT NULL,
        bowler TEXT NOT NULL,
        runs_off_bat INTEGER NOT NULL,
        extra_type TEXT NOT NULL,
        extra_runs INTEGER NOT NULL,
        total_runs INTEGER NOT NULL,
        is_wicket INTEGER NOT NULL,
        wicket_type TEXT NOT NULL,
        dismissed_batter TEXT,
        shot_zone TEXT NOT NULL,
        batting_team TEXT NOT NULL,
        bowling_team TEXT NOT NULL,
        commentary TEXT,
        commentary_source TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        PRIMARY KEY (match_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_balls_match_cycle ON balls(match_id, cycle, seq);

      CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        innings INTEGER NOT NULL,
        over_num INTEGER NOT NULL,
        bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
        status TEXT NOT NULL DEFAULT 'pending',
        actual_runs INTEGER,
        actual_bucket TEXT,
        points_awarded INTEGER,
        created_at TEXT NOT NULL,
        scored_at TEXT,
        UNIQUE (user_id, match_id, cycle, innings, over_num)
      );
      CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions(match_id, cycle, innings, over_num, status);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages(match_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS moderation_logs (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        text TEXT NOT NULL,
        reason TEXT NOT NULL,
        method TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS innings_summaries (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        batting_team TEXT NOT NULL,
        score_line TEXT NOT NULL,
        headline TEXT NOT NULL,
        highlights_json TEXT NOT NULL,
        source TEXT NOT NULL,
        seq_start INTEGER NOT NULL,
        seq_end INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (match_id, cycle, innings)
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_id TEXT,
        match_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const t0 = Date.now();
    try {
      this.db.prepare('SELECT 1 AS ok').get();
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: (err as Error).message };
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async createUser(input: {
    id: string;
    email: string;
    name: string;
    role: Role;
    passwordHash: string;
  }): Promise<StoredUser> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO users (id, email, name, role, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(input.id, input.email.toLowerCase(), input.name, input.role, input.passwordHash, createdAt);
    return {
      id: input.id,
      email: input.email.toLowerCase(),
      name: input.name,
      role: input.role,
      passwordHash: input.passwordHash,
      createdAt,
    };
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare(`SELECT * FROM users WHERE email = ?`)
      .get(email.toLowerCase()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return { ...toUser(row), passwordHash: String(row.password_hash) };
  }

  async getUserById(id: string): Promise<User | null> {
    const row = this.db
      .prepare(`SELECT id, email, name, role, created_at FROM users WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    return row ? toUser(row) : null;
  }

  async upsertMatch(match: MatchRow): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO matches (
          id, title, venue, format, max_overs, status, cycle, current_innings, target,
          team_a_json, team_b_json, toss_summary, result_text, simulator_running, last_seq, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          venue = excluded.venue,
          format = excluded.format,
          max_overs = excluded.max_overs,
          status = excluded.status,
          cycle = excluded.cycle,
          current_innings = excluded.current_innings,
          target = excluded.target,
          team_a_json = excluded.team_a_json,
          team_b_json = excluded.team_b_json,
          toss_summary = excluded.toss_summary,
          result_text = excluded.result_text,
          simulator_running = excluded.simulator_running,
          last_seq = excluded.last_seq,
          updated_at = excluded.updated_at`,
      )
      .run(
        match.id,
        match.title,
        match.venue,
        match.format,
        match.maxOvers,
        match.status,
        match.cycle,
        match.currentInnings,
        match.target,
        JSON.stringify(match.teamA),
        JSON.stringify(match.teamB),
        match.tossSummary,
        match.resultText,
        match.simulatorRunning ? 1 : 0,
        match.lastSeq,
        match.updatedAt,
      );
  }

  async getMatch(id: string): Promise<MatchRow | null> {
    const row = this.db
      .prepare(`SELECT * FROM matches WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    return row ? toMatch(row) : null;
  }

  async listMatches(): Promise<MatchRow[]> {
    const rows = this.db
      .prepare(`SELECT * FROM matches ORDER BY id = 'demo' DESC, updated_at DESC`)
      .all() as Record<string, unknown>[];
    return rows.map(toMatch);
  }

  async updateMatchState(
    id: string,
    patch: Partial<
      Pick<
        MatchRow,
        'status' | 'cycle' | 'currentInnings' | 'target' | 'resultText' | 'simulatorRunning' | 'lastSeq'
      >
    >,
  ): Promise<void> {
    const existing = await this.getMatch(id);
    if (!existing) return;
    await this.upsertMatch({
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  async getNextSeq(matchId: string): Promise<number> {
    const row = this.db
      .prepare(`SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?`)
      .get(matchId) as Record<string, unknown>;
    return Number(row.max_seq || 0) + 1;
  }

  async insertBall(ball: BallEvent): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO balls (
          match_id, seq, cycle, innings, over_num, ball_in_over, legal_balls_total, is_legal,
          batter, non_striker, bowler, runs_off_bat, extra_type, extra_runs, total_runs,
          is_wicket, wicket_type, dismissed_batter, shot_zone, batting_team, bowling_team,
          commentary, commentary_source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ball.matchId,
        ball.seq,
        ball.cycle,
        ball.innings,
        ball.over,
        ball.ballInOver,
        ball.legalBallsTotal,
        ball.isLegal ? 1 : 0,
        ball.batter,
        ball.nonStriker,
        ball.bowler,
        ball.runsOffBat,
        ball.extraType,
        ball.extraRuns,
        ball.totalRuns,
        ball.isWicket ? 1 : 0,
        ball.wicketType,
        ball.dismissedBatter,
        ball.shotZone,
        ball.battingTeam,
        ball.bowlingTeam,
        ball.commentary,
        ball.commentarySource,
        ball.createdAt,
      );
    this.db
      .prepare(`UPDATE matches SET last_seq = MAX(last_seq, ?), updated_at = ? WHERE id = ?`)
      .run(ball.seq, ball.createdAt, ball.matchId);
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'llm' | 'grounded-engine',
  ): Promise<void> {
    this.db
      .prepare(`UPDATE balls SET commentary = ?, commentary_source = ? WHERE match_id = ? AND seq = ?`)
      .run(commentary, source, matchId, seq);
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    const rows = this.db
      .prepare(`SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`)
      .all(matchId, sinceSeq) as Record<string, unknown>[];
    return rows.map(toBall);
  }

  async getBallsForCycle(matchId: string, cycle: number): Promise<BallEvent[]> {
    const rows = this.db
      .prepare(`SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC`)
      .all(matchId, cycle) as Record<string, unknown>[];
    return rows.map(toBall);
  }

  async getBallBySeq(matchId: string, seq: number): Promise<BallEvent | null> {
    const row = this.db
      .prepare(`SELECT * FROM balls WHERE match_id = ? AND seq = ?`)
      .get(matchId, seq) as Record<string, unknown> | undefined;
    return row ? toBall(row) : null;
  }

  async createPrediction(input: {
    id: string;
    matchId: string;
    cycle: number;
    userId: string;
    userName: string;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO predictions (
          id, match_id, cycle, user_id, user_name, innings, over_num, bucket, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      )
      .run(
        input.id,
        input.matchId,
        input.cycle,
        input.userId,
        input.userName,
        input.innings,
        input.over,
        input.bucket,
        createdAt,
      );
    return {
      ...input,
      status: 'pending',
      actualRuns: null,
      actualBucket: null,
      pointsAwarded: null,
      createdAt,
      scoredAt: null,
    };
  }

  async getPendingPredictionsForOver(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    over: number,
  ): Promise<PredictionRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM predictions
         WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? AND status = 'pending'`,
      )
      .all(matchId, cycle, innings, over) as Record<string, unknown>[];
    return rows.map(toPrediction);
  }

  async scorePredictionsBatch(
    updates: Array<{
      id: string;
      actualRuns: number;
      actualBucket: PredictionBucket;
      pointsAwarded: number;
    }>,
  ): Promise<void> {
    if (updates.length === 0) return;
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `UPDATE predictions
       SET status = 'scored', actual_runs = ?, actual_bucket = ?, points_awarded = ?, scored_at = ?
       WHERE id = ?`,
    );
    this.db.exec('BEGIN TRANSACTION');
    try {
      for (const u of updates) {
        stmt.run(u.actualRuns, u.actualBucket, u.pointsAwarded, now, u.id);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async getUserPredictions(
    matchId: string,
    userId: string,
    cycle?: number,
  ): Promise<PredictionRecord[]> {
    const rows =
      cycle !== undefined
        ? (this.db
            .prepare(
              `SELECT * FROM predictions WHERE match_id = ? AND user_id = ? AND cycle = ? ORDER BY created_at DESC LIMIT 50`,
            )
            .all(matchId, userId, cycle) as Record<string, unknown>[])
        : (this.db
            .prepare(
              `SELECT * FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 50`,
            )
            .all(matchId, userId) as Record<string, unknown>[]);
    return rows.map(toPrediction);
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = this.db
      .prepare(
        `SELECT user_id, user_name, bucket, actual_runs, points_awarded, status, scored_at, created_at
         FROM predictions WHERE match_id = ? AND status = 'scored'
         ORDER BY COALESCE(scored_at, created_at) ASC`,
      )
      .all(matchId) as Record<string, unknown>[];

    const map = new Map<
      string,
      { userId: string; name: string; points: number; exactHits: number; adjacentHits: number; totalPredictions: number; streak: number }
    >();

    for (const r of rows) {
      const uid = String(r.user_id);
      const pts =
        r.points_awarded !== null && r.points_awarded !== undefined
          ? Number(r.points_awarded)
          : scorePrediction(r.bucket as PredictionBucket, Number(r.actual_runs || 0)).points;
      let entry = map.get(uid);
      if (!entry) {
        entry = {
          userId: uid,
          name: String(r.user_name),
          points: 0,
          exactHits: 0,
          adjacentHits: 0,
          totalPredictions: 0,
          streak: 0,
        };
        map.set(uid, entry);
      }
      entry.points += pts;
      entry.totalPredictions += 1;
      if (pts === 10) {
        entry.exactHits += 1;
        entry.streak += 1;
      } else if (pts === 3) {
        entry.adjacentHits += 1;
        entry.streak = 0;
      } else {
        entry.streak = 0;
      }
    }

    return Array.from(map.values())
      .sort(
        (a, b) =>
          b.points - a.points ||
          b.exactHits - a.exactHits ||
          a.totalPredictions - b.totalPredictions ||
          a.name.localeCompare(b.name),
      )
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }

  async insertChatMessage(msg: ChatMessage): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(msg.id, msg.matchId, msg.userId, msg.userName, msg.userRole, msg.text, msg.createdAt);
  }

  async getRecentChat(matchId: string, limit: number): Promise<ChatMessage[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(matchId, limit) as Record<string, unknown>[];
    return rows
      .reverse()
      .map((r) => ({
        id: String(r.id),
        matchId: String(r.match_id),
        userId: String(r.user_id),
        userName: String(r.user_name),
        userRole: r.user_role as Role,
        text: String(r.text),
        createdAt: String(r.created_at),
      }));
  }

  async insertModerationLog(log: ModerationLog): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO moderation_logs (id, match_id, user_id, user_name, text, reason, method, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(log.id, log.matchId, log.userId, log.userName, log.text, log.reason, log.method, log.createdAt);
  }

  async getModerationLogs(matchId: string, limit: number): Promise<ModerationLog[]> {
    const rows = this.db
      .prepare(`SELECT * FROM moderation_logs WHERE match_id = ? ORDER BY created_at DESC LIMIT ?`)
      .all(matchId, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      userName: String(r.user_name),
      text: String(r.text),
      reason: String(r.reason),
      method: r.method as ModerationLog['method'],
      createdAt: String(r.created_at),
    }));
  }

  async saveInningsSummary(summary: InningsSummaryRecord): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO innings_summaries (
          id, match_id, cycle, innings, batting_team, score_line, headline,
          highlights_json, source, seq_start, seq_end, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
          headline = excluded.headline,
          highlights_json = excluded.highlights_json,
          source = excluded.source`,
      )
      .run(
        summary.id,
        summary.matchId,
        summary.cycle,
        summary.innings,
        summary.battingTeam,
        summary.scoreLine,
        summary.headline,
        JSON.stringify(summary.highlights),
        summary.source,
        summary.seqStart,
        summary.seqEnd,
        summary.createdAt,
      );
  }

  async getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]> {
    const rows =
      cycle !== undefined
        ? (this.db
            .prepare(
              `SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`,
            )
            .all(matchId, cycle) as Record<string, unknown>[])
        : (this.db
            .prepare(
              `SELECT * FROM innings_summaries WHERE match_id = ? ORDER BY created_at DESC LIMIT 6`,
            )
            .all(matchId) as Record<string, unknown>[]);
    return rows.map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      cycle: Number(r.cycle),
      innings: Number(r.innings) as 1 | 2,
      battingTeam: String(r.batting_team),
      scoreLine: String(r.score_line),
      headline: String(r.headline),
      highlights: JSON.parse(String(r.highlights_json)) as [string, string, string],
      source: r.source as 'llm' | 'grounded-engine',
      seqStart: Number(r.seq_start),
      seqEnd: Number(r.seq_end),
      createdAt: String(r.created_at),
    }));
  }

  async savePushSubscription(sub: PushSubscriptionRow): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, match_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, match_id = excluded.match_id`,
      )
      .run(sub.endpoint, sub.p256dh, sub.auth, sub.userId, sub.matchId, sub.createdAt);
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    this.db.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).run(endpoint);
  }

  async listPushSubscriptions(matchId?: string): Promise<PushSubscriptionRow[]> {
    const rows = matchId
      ? (this.db
          .prepare(`SELECT * FROM push_subscriptions WHERE match_id = ?`)
          .all(matchId) as Record<string, unknown>[])
      : (this.db.prepare(`SELECT * FROM push_subscriptions`).all() as Record<string, unknown>[]);
    return rows.map((r) => ({
      endpoint: String(r.endpoint),
      p256dh: String(r.p256dh),
      auth: String(r.auth),
      userId: r.user_id ? String(r.user_id) : null,
      matchId: String(r.match_id),
      createdAt: String(r.created_at),
    }));
  }
}
