import pg from 'pg';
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

const { Pool } = pg;

function toUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as Role,
    createdAt: new Date(String(row.created_at)).toISOString(),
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
    createdAt: new Date(String(row.created_at)).toISOString(),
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
    teamA: typeof row.team_a_json === 'string' ? JSON.parse(row.team_a_json) : (row.team_a_json as MatchRow['teamA']),
    teamB: typeof row.team_b_json === 'string' ? JSON.parse(row.team_b_json) : (row.team_b_json as MatchRow['teamB']),
    tossSummary: String(row.toss_summary),
    resultText: row.result_text ? String(row.result_text) : null,
    simulatorRunning: Boolean(row.simulator_running),
    lastSeq: Number(row.last_seq),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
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
    createdAt: new Date(String(row.created_at)).toISOString(),
    scoredAt: row.scored_at ? new Date(String(row.scored_at)).toISOString() : null,
  };
}

export class PostgresDatabase implements Database {
  readonly driver = 'postgres' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: connectionString.includes('localhost') || connectionString.includes('@postgres')
        ? false
        : { rejectUnauthorized: false },
    });
    // Prevent idle remote Supabase/Neon disconnects from crashing the Node process
    this.pool.on('error', (err) => {
      console.error('[postgres:pool] Idle client error (will reconnect automatically):', err.message);
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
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
        team_a_json JSONB NOT NULL,
        team_b_json JSONB NOT NULL,
        toss_summary TEXT NOT NULL,
        result_text TEXT,
        simulator_running BOOLEAN NOT NULL DEFAULT TRUE,
        last_seq INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS balls (
        match_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_num INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        legal_balls_total INTEGER NOT NULL,
        is_legal BOOLEAN NOT NULL,
        batter TEXT NOT NULL,
        non_striker TEXT NOT NULL,
        bowler TEXT NOT NULL,
        runs_off_bat INTEGER NOT NULL,
        extra_type TEXT NOT NULL,
        extra_runs INTEGER NOT NULL,
        total_runs INTEGER NOT NULL,
        is_wicket BOOLEAN NOT NULL,
        wicket_type TEXT NOT NULL,
        dismissed_batter TEXT,
        shot_zone TEXT NOT NULL,
        batting_team TEXT NOT NULL,
        bowling_team TEXT NOT NULL,
        commentary TEXT,
        commentary_source TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL,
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
        created_at TIMESTAMPTZ NOT NULL,
        scored_at TIMESTAMPTZ,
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
        created_at TIMESTAMPTZ NOT NULL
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
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS innings_summaries (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        batting_team TEXT NOT NULL,
        score_line TEXT NOT NULL,
        headline TEXT NOT NULL,
        highlights_json JSONB NOT NULL,
        source TEXT NOT NULL,
        seq_start INTEGER NOT NULL,
        seq_end INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        UNIQUE (match_id, cycle, innings)
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_id TEXT,
        match_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      );
    `);
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const t0 = Date.now();
    try {
      await this.pool.query('SELECT 1');
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: (err as Error).message };
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async createUser(input: {
    id: string;
    email: string;
    name: string;
    role: Role;
    passwordHash: string;
  }): Promise<StoredUser> {
    const createdAt = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
      [input.id, input.email.toLowerCase(), input.name, input.role, input.passwordHash, createdAt],
    );
    return { ...input, email: input.email.toLowerCase(), createdAt };
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE email = $1`, [email.toLowerCase()]);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return { ...toUser(row), passwordHash: String(row.password_hash) };
  }

  async getUserById(id: string): Promise<User | null> {
    const res = await this.pool.query(
      `SELECT id, email, name, role, created_at FROM users WHERE id = $1`,
      [id],
    );
    return res.rows.length ? toUser(res.rows[0]) : null;
  }

  async upsertMatch(match: MatchRow): Promise<void> {
    await this.pool.query(
      `INSERT INTO matches (
        id, title, venue, format, max_overs, status, cycle, current_innings, target,
        team_a_json, team_b_json, toss_summary, result_text, simulator_running, last_seq, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      ON CONFLICT(id) DO UPDATE SET
        title = EXCLUDED.title, venue = EXCLUDED.venue, format = EXCLUDED.format,
        max_overs = EXCLUDED.max_overs, status = EXCLUDED.status, cycle = EXCLUDED.cycle,
        current_innings = EXCLUDED.current_innings, target = EXCLUDED.target,
        team_a_json = EXCLUDED.team_a_json, team_b_json = EXCLUDED.team_b_json,
        toss_summary = EXCLUDED.toss_summary, result_text = EXCLUDED.result_text,
        simulator_running = EXCLUDED.simulator_running, last_seq = EXCLUDED.last_seq,
        updated_at = EXCLUDED.updated_at`,
      [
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
        match.simulatorRunning,
        match.lastSeq,
        match.updatedAt,
      ],
    );
  }

  async getMatch(id: string): Promise<MatchRow | null> {
    const res = await this.pool.query(`SELECT * FROM matches WHERE id = $1`, [id]);
    return res.rows.length ? toMatch(res.rows[0]) : null;
  }

  async listMatches(): Promise<MatchRow[]> {
    const res = await this.pool.query(
      `SELECT * FROM matches ORDER BY (id = 'demo') DESC, updated_at DESC`,
    );
    return res.rows.map(toMatch);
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
    await this.upsertMatch({ ...existing, ...patch, updatedAt: new Date().toISOString() });
  }

  async getNextSeq(matchId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`,
      [matchId],
    );
    return Number(res.rows[0].max_seq || 0) + 1;
  }

  async insertBall(ball: BallEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO balls (
        match_id, seq, cycle, innings, over_num, ball_in_over, legal_balls_total, is_legal,
        batter, non_striker, bowler, runs_off_bat, extra_type, extra_runs, total_runs,
        is_wicket, wicket_type, dismissed_batter, shot_zone, batting_team, bowling_team,
        commentary, commentary_source, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
      [
        ball.matchId, ball.seq, ball.cycle, ball.innings, ball.over, ball.ballInOver,
        ball.legalBallsTotal, ball.isLegal, ball.batter, ball.nonStriker, ball.bowler,
        ball.runsOffBat, ball.extraType, ball.extraRuns, ball.totalRuns, ball.isWicket,
        ball.wicketType, ball.dismissedBatter, ball.shotZone, ball.battingTeam, ball.bowlingTeam,
        ball.commentary, ball.commentarySource, ball.createdAt,
      ],
    );
    await this.pool.query(
      `UPDATE matches SET last_seq = GREATEST(last_seq, $1), updated_at = $2 WHERE id = $3`,
      [ball.seq, ball.createdAt, ball.matchId],
    );
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: 'llm' | 'grounded-engine',
  ): Promise<void> {
    await this.pool.query(
      `UPDATE balls SET commentary = $1, commentary_source = $2 WHERE match_id = $3 AND seq = $4`,
      [commentary, source, matchId, seq],
    );
  }

  async getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
    const res = await this.pool.query(
      `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
      [matchId, sinceSeq],
    );
    return res.rows.map(toBall);
  }

  async getBallsForCycle(matchId: string, cycle: number): Promise<BallEvent[]> {
    const res = await this.pool.query(
      `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC`,
      [matchId, cycle],
    );
    return res.rows.map(toBall);
  }

  async getBallBySeq(matchId: string, seq: number): Promise<BallEvent | null> {
    const res = await this.pool.query(`SELECT * FROM balls WHERE match_id = $1 AND seq = $2`, [
      matchId,
      seq,
    ]);
    return res.rows.length ? toBall(res.rows[0]) : null;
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
    await this.pool.query(
      `INSERT INTO predictions (
        id, match_id, cycle, user_id, user_name, innings, over_num, bucket, status, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9)`,
      [
        input.id, input.matchId, input.cycle, input.userId, input.userName,
        input.innings, input.over, input.bucket, createdAt,
      ],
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
    const res = await this.pool.query(
      `SELECT * FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4 AND status = 'pending'`,
      [matchId, cycle, innings, over],
    );
    return res.rows.map(toPrediction);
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
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const now = new Date().toISOString();
      for (const u of updates) {
        await client.query(
          `UPDATE predictions
           SET status = 'scored', actual_runs = $1, actual_bucket = $2, points_awarded = $3, scored_at = $4
           WHERE id = $5`,
          [u.actualRuns, u.actualBucket, u.pointsAwarded, now, u.id],
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getUserPredictions(
    matchId: string,
    userId: string,
    cycle?: number,
  ): Promise<PredictionRecord[]> {
    const res =
      cycle !== undefined
        ? await this.pool.query(
            `SELECT * FROM predictions WHERE match_id = $1 AND user_id = $2 AND cycle = $3 ORDER BY created_at DESC LIMIT 50`,
            [matchId, userId, cycle],
          )
        : await this.pool.query(
            `SELECT * FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 50`,
            [matchId, userId],
          );
    return res.rows.map(toPrediction);
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const res = await this.pool.query(
      `SELECT user_id, user_name, points_awarded, scored_at, created_at
       FROM predictions WHERE match_id = $1 AND status = 'scored'
       ORDER BY COALESCE(scored_at, created_at) ASC`,
      [matchId],
    );
    const map = new Map<
      string,
      { userId: string; name: string; points: number; exactHits: number; adjacentHits: number; totalPredictions: number; streak: number }
    >();
    for (const r of res.rows) {
      const uid = String(r.user_id);
      const pts = Number(r.points_awarded || 0);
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
    await this.pool.query(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [msg.id, msg.matchId, msg.userId, msg.userName, msg.userRole, msg.text, msg.createdAt],
    );
  }

  async getRecentChat(matchId: string, limit: number): Promise<ChatMessage[]> {
    const res = await this.pool.query(
      `SELECT * FROM chat_messages WHERE match_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [matchId, limit],
    );
    return res.rows.reverse().map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      userName: String(r.user_name),
      userRole: r.user_role as Role,
      text: String(r.text),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async insertModerationLog(log: ModerationLog): Promise<void> {
    await this.pool.query(
      `INSERT INTO moderation_logs (id, match_id, user_id, user_name, text, reason, method, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [log.id, log.matchId, log.userId, log.userName, log.text, log.reason, log.method, log.createdAt],
    );
  }

  async getModerationLogs(matchId: string, limit: number): Promise<ModerationLog[]> {
    const res = await this.pool.query(
      `SELECT * FROM moderation_logs WHERE match_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [matchId, limit],
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      userId: String(r.user_id),
      userName: String(r.user_name),
      text: String(r.text),
      reason: String(r.reason),
      method: r.method as ModerationLog['method'],
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async saveInningsSummary(summary: InningsSummaryRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO innings_summaries (
        id, match_id, cycle, innings, batting_team, score_line, headline,
        highlights_json, source, seq_start, seq_end, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
        headline = EXCLUDED.headline, highlights_json = EXCLUDED.highlights_json, source = EXCLUDED.source`,
      [
        summary.id, summary.matchId, summary.cycle, summary.innings, summary.battingTeam,
        summary.scoreLine, summary.headline, JSON.stringify(summary.highlights), summary.source,
        summary.seqStart, summary.seqEnd, summary.createdAt,
      ],
    );
  }

  async getInningsSummaries(matchId: string, cycle?: number): Promise<InningsSummaryRecord[]> {
    const res =
      cycle !== undefined
        ? await this.pool.query(
            `SELECT * FROM innings_summaries WHERE match_id = $1 AND cycle = $2 ORDER BY innings ASC`,
            [matchId, cycle],
          )
        : await this.pool.query(
            `SELECT * FROM innings_summaries WHERE match_id = $1 ORDER BY created_at DESC LIMIT 6`,
            [matchId],
          );
    return res.rows.map((r) => ({
      id: String(r.id),
      matchId: String(r.match_id),
      cycle: Number(r.cycle),
      innings: Number(r.innings) as 1 | 2,
      battingTeam: String(r.batting_team),
      scoreLine: String(r.score_line),
      headline: String(r.headline),
      highlights:
        typeof r.highlights_json === 'string'
          ? (JSON.parse(r.highlights_json) as [string, string, string])
          : (r.highlights_json as [string, string, string]),
      source: r.source as 'llm' | 'grounded-engine',
      seqStart: Number(r.seq_start),
      seqEnd: Number(r.seq_end),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async savePushSubscription(sub: PushSubscriptionRow): Promise<void> {
    await this.pool.query(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, match_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, match_id = EXCLUDED.match_id`,
      [sub.endpoint, sub.p256dh, sub.auth, sub.userId, sub.matchId, sub.createdAt],
    );
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    await this.pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
  }

  async listPushSubscriptions(matchId?: string): Promise<PushSubscriptionRow[]> {
    const res = matchId
      ? await this.pool.query(`SELECT * FROM push_subscriptions WHERE match_id = $1`, [matchId])
      : await this.pool.query(`SELECT * FROM push_subscriptions`);
    return res.rows.map((r) => ({
      endpoint: String(r.endpoint),
      p256dh: String(r.p256dh),
      auth: String(r.auth),
      userId: r.user_id ? String(r.user_id) : null,
      matchId: String(r.match_id),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }
}
