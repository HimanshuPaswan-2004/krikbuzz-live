import { config } from '../config.js';
import type { Database, MatchRow } from '../db/types.js';
import { computeMatchState } from './engine.js';
import { getSquadByCode, TEAM_AUS, TEAM_IND } from './rosters.js';
import type {
  BallEvent,
  ExtraType,
  InningsSummaryRecord,
  LeaderboardEntry,
  PredictionBucket,
  Scoreboard,
  ShotZone,
  WicketType,
} from '../../../shared/types.js';
import { scorePrediction } from '../../../shared/types.js';

export interface SimulateBallOverride {
  runsOffBat?: number;
  extraType?: ExtraType;
  extraRuns?: number;
  isWicket?: boolean;
  wicketType?: WicketType;
  shotZone?: ShotZone;
}

export interface SimulationCallbacks {
  onBall(ball: BallEvent, scoreboard: Scoreboard, matchStatus: MatchRow['status']): Promise<void>;
  onOverScored(payload: {
    matchId: string;
    cycle: number;
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: PredictionBucket;
    scoredCount: number;
    leaderboard: LeaderboardEntry[];
  }): Promise<void>;
  onInningsEnd(payload: {
    match: MatchRow;
    innings: 1 | 2;
    ballsInInnings: BallEvent[];
    scoreboard: Scoreboard;
  }): Promise<InningsSummaryRecord | null>;
  onInningsStart?(match: MatchRow, scoreboard: Scoreboard): Promise<void>;
  onMatchCycleReset(match: MatchRow, scoreboard: Scoreboard, previousResult: string | null): Promise<void>;
}

const SHOT_ZONES: ShotZone[] = [
  'cover',
  'mid_off',
  'mid_on',
  'mid_wicket',
  'square_leg',
  'fine_leg',
  'third_man',
  'straight',
];

const WICKET_TYPES: WicketType[] = ['caught', 'caught', 'bowled', 'lbw', 'caught', 'stumped', 'run_out'];

interface CreaseState {
  striker: string;
  nonStriker: string;
  nextBatterIdx: number;
  bowlerIdx: number;
}

export function deriveCreaseState(battingCode: string, bowlingCode: string, innBalls: BallEvent[]): CreaseState {
  const batSquad = getSquadByCode(battingCode).batters;
  const bowlSquad = getSquadByCode(bowlingCode).bowlers;

  if (innBalls.length === 0) {
    return {
      striker: batSquad[0],
      nonStriker: batSquad[1],
      nextBatterIdx: 2,
      bowlerIdx: 0,
    };
  }

  let striker = innBalls[0].batter;
  let nonStriker = innBalls[0].nonStriker;
  const usedBatters = new Set<string>([striker, nonStriker]);
  let bowlerIdx = 0;

  for (const ball of innBalls) {
    striker = ball.batter;
    nonStriker = ball.nonStriker;
    usedBatters.add(striker);
    usedBatters.add(nonStriker);

    if (ball.isWicket) {
      const next = batSquad.find((name) => !usedBatters.has(name));
      if (next) {
        if (ball.dismissedBatter === nonStriker) nonStriker = next;
        else striker = next;
        usedBatters.add(next);
      }
    } else if (
      ball.runsOffBat % 2 === 1 ||
      ((ball.extraType === 'bye' || ball.extraType === 'leg_bye') && ball.extraRuns % 2 === 1) ||
      (ball.extraType === 'wide' && ball.extraRuns > 1 && (ball.extraRuns - 1) % 2 === 1)
    ) {
      // Plain no-ball (extraRuns=1, runsOffBat=0) or single wide does NOT rotate strike.
      [striker, nonStriker] = [nonStriker, striker];
    }

    // Rotate strike & bowler at end of over
    if (ball.isLegal && ball.legalBallsTotal % 6 === 0) {
      [striker, nonStriker] = [nonStriker, striker];
      bowlerIdx = Math.floor(ball.legalBallsTotal / 6) % bowlSquad.length;
    }
  }

  const nextIdx = batSquad.findIndex((name) => !usedBatters.has(name));
  return {
    striker,
    nonStriker,
    nextBatterIdx: nextIdx === -1 ? batSquad.length : nextIdx,
    bowlerIdx,
  };
}

function pickRandomOutcome(override?: SimulateBallOverride, isDeathOver = false): {
  runsOffBat: number;
  extraType: ExtraType;
  extraRuns: number;
  isWicket: boolean;
  wicketType: WicketType;
  shotZone: ShotZone;
} {
  if (override && Object.keys(override).length > 0) {
    const extraType: ExtraType = override.extraType || 'none';
    const isWicket = Boolean(override.isWicket);
    const runsOffBat = isWicket ? 0 : Math.max(0, Math.min(6, Number(override.runsOffBat ?? 0)));
    const extraRuns =
      extraType === 'wide' || extraType === 'no_ball'
        ? Math.max(1, Number(override.extraRuns ?? 1))
        : extraType === 'bye' || extraType === 'leg_bye'
          ? Math.max(1, Number(override.extraRuns ?? 1))
          : 0;
    return {
      runsOffBat,
      extraType,
      extraRuns,
      isWicket,
      wicketType: isWicket ? override.wicketType || 'caught' : 'none',
      shotZone: override.shotZone || (runsOffBat > 0 ? SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)] : 'none'),
    };
  }

  const r = Math.random();
  // Slightly more exciting scoring in death overs
  if (r < (isDeathOver ? 0.085 : 0.055)) {
    return {
      runsOffBat: 0,
      extraType: 'none',
      extraRuns: 0,
      isWicket: true,
      wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
      shotZone: 'none',
    };
  }
  if (r < 0.115) {
    return { runsOffBat: 0, extraType: 'wide', extraRuns: 1, isWicket: false, wicketType: 'none', shotZone: 'none' };
  }
  if (r < 0.13) {
    return {
      runsOffBat: Math.random() < 0.4 ? 4 : 1,
      extraType: 'no_ball',
      extraRuns: 1,
      isWicket: false,
      wicketType: 'none',
      shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
    };
  }
  if (r < 0.34) {
    return { runsOffBat: 0, extraType: 'none', extraRuns: 0, isWicket: false, wicketType: 'none', shotZone: 'none' };
  }
  if (r < 0.63) {
    return {
      runsOffBat: 1,
      extraType: 'none',
      extraRuns: 0,
      isWicket: false,
      wicketType: 'none',
      shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
    };
  }
  if (r < 0.76) {
    return {
      runsOffBat: 2,
      extraType: 'none',
      extraRuns: 0,
      isWicket: false,
      wicketType: 'none',
      shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
    };
  }
  if (r < 0.79) {
    return {
      runsOffBat: 3,
      extraType: 'none',
      extraRuns: 0,
      isWicket: false,
      wicketType: 'none',
      shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
    };
  }
  if (r < (isDeathOver ? 0.90 : 0.92)) {
    return {
      runsOffBat: 4,
      extraType: 'none',
      extraRuns: 0,
      isWicket: false,
      wicketType: 'none',
      shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
    };
  }
  return {
    runsOffBat: 6,
    extraType: 'none',
    extraRuns: 0,
    isWicket: false,
    wicketType: 'none',
    shotZone: SHOT_ZONES[Math.floor(Math.random() * SHOT_ZONES.length)],
  };
}

export class BallSimulator {
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private pauseTicks = 0;

  constructor(
    private readonly db: Database,
    private readonly callbacks: SimulationCallbacks,
    private readonly intervalMs = config.simulatorIntervalMs,
  ) {}

  async ensureDemoMatch(): Promise<MatchRow> {
    const existing = await this.db.getMatch('demo');
    if (existing) return existing;
    const match: MatchRow = {
      id: 'demo',
      title: 'IND vs AUS · Live T10 Thriller',
      venue: 'Wankhede Stadium, Mumbai',
      format: `T${config.demoMaxOvers}`,
      maxOvers: config.demoMaxOvers,
      status: 'live',
      cycle: 1,
      currentInnings: 1,
      target: null,
      teamA: TEAM_IND.info,
      teamB: TEAM_AUS.info,
      tossSummary: 'India XI won the toss and opted to bat first',
      resultText: null,
      simulatorRunning: config.simulatorAutoStart,
      lastSeq: 0,
      updatedAt: new Date().toISOString(),
    };
    await this.db.upsertMatch(match);
    return match;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick('demo');
    }, this.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(matchId: string): Promise<void> {
    if (this.busy) return;
    const match = await this.db.getMatch(matchId);
    if (!match || !match.simulatorRunning) return;

    if (this.pauseTicks > 0) {
      this.pauseTicks -= 1;
      if (this.pauseTicks === 0 && match.status === 'completed') {
        await this.startNewCycle(match);
      } else if (this.pauseTicks === 0 && match.status === 'innings_break') {
        const updated: MatchRow = {
          ...match,
          status: 'live',
          currentInnings: 2,
          updatedAt: new Date().toISOString(),
        };
        await this.db.upsertMatch(updated);
        if (this.callbacks.onInningsStart) {
          const cycleBalls = await this.db.getBallsForCycle(updated.id, updated.cycle);
          const computed = computeMatchState(updated, cycleBalls);
          await this.callbacks.onInningsStart(updated, computed.scoreboard);
        }
      }
      return;
    }

    await this.simulateOneBall(matchId);
  }

  async startNewCycle(match: MatchRow): Promise<MatchRow> {
    const previousResult = match.resultText;
    const lastSeq = Math.max(match.lastSeq, (await this.db.getNextSeq(match.id)) - 1);
    const updated: MatchRow = {
      ...match,
      cycle: match.cycle + 1,
      currentInnings: 1,
      target: null,
      status: 'live',
      resultText: null,
      lastSeq, // seq stays strictly monotonic forever!
      updatedAt: new Date().toISOString(),
    };
    await this.db.upsertMatch(updated);
    const computed = computeMatchState(updated, []);
    await this.callbacks.onMatchCycleReset(updated, computed.scoreboard, previousResult);
    return updated;
  }

  /**
   * Generates, persists, scores predictions, and emits ONE delivery.
   * Safe under concurrent admin triggers thanks to the busy lock.
   */
  async simulateOneBall(
    matchId: string,
    override?: SimulateBallOverride,
  ): Promise<{ ball: BallEvent; scoreboard: Scoreboard; match: MatchRow } | null> {
    if (this.busy) {
      // Wait briefly if another tick is finishing
      await new Promise((r) => setTimeout(r, 80));
      if (this.busy) return null;
    }
    this.busy = true;
    try {
      let match = await this.db.getMatch(matchId);
      if (!match) return null;

      // If match was waiting on break/completed and an admin calls simulate, advance cleanly
      if (match.status === 'innings_break') {
        match = { ...match, status: 'live', currentInnings: 2 };
        await this.db.updateMatchState(match.id, { status: 'live', currentInnings: 2 });
        this.pauseTicks = 0;
      } else if (match.status === 'completed') {
        match = await this.startNewCycle(match);
        this.pauseTicks = 0;
      }

      const currentMatch = match;
      const cycleBalls = await this.db.getBallsForCycle(currentMatch.id, currentMatch.cycle);
      const innBalls = cycleBalls.filter((b) => b.innings === currentMatch.currentInnings);

      const battingTeam = match.currentInnings === 1 ? match.teamA : match.teamB;
      const bowlingTeam = match.currentInnings === 1 ? match.teamB : match.teamA;
      const crease = deriveCreaseState(battingTeam.code, bowlingTeam.code, innBalls);
      const bowler = getSquadByCode(bowlingTeam.code).bowlers[crease.bowlerIdx];

      const legalSoFar = innBalls.filter((b) => b.isLegal).length;
      const overNum = Math.floor(legalSoFar / 6) + 1;
      const isDeathOver = overNum >= match.maxOvers - 2;
      const outcome = pickRandomOutcome(override, isDeathOver);

      const isLegal = outcome.extraType !== 'wide' && outcome.extraType !== 'no_ball';
      const legalBallsTotal = legalSoFar + (isLegal ? 1 : 0);
      const ballInOver = isLegal ? ((legalBallsTotal - 1) % 6) + 1 : (legalSoFar % 6);
      const totalRuns = outcome.runsOffBat + outcome.extraRuns;
      const seq = await this.db.getNextSeq(match.id);

      const ball: BallEvent = {
        seq,
        matchId: match.id,
        cycle: match.cycle,
        innings: match.currentInnings,
        over: overNum,
        ballInOver,
        legalBallsTotal,
        isLegal,
        batter: crease.striker,
        nonStriker: crease.nonStriker,
        bowler,
        runsOffBat: outcome.runsOffBat,
        extraType: outcome.extraType,
        extraRuns: outcome.extraRuns,
        totalRuns,
        isWicket: outcome.isWicket,
        wicketType: outcome.wicketType,
        dismissedBatter: outcome.isWicket ? crease.striker : null,
        shotZone: outcome.shotZone,
        battingTeam: battingTeam.name,
        bowlingTeam: bowlingTeam.name,
        commentary: null,
        commentarySource: 'pending',
        createdAt: new Date().toISOString(),
      };

      await this.db.insertBall(ball);
      const allCycleBalls = [...cycleBalls, ball];
      const allInnBalls = [...innBalls, ball];

      const innRuns = allInnBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const innWickets = allInnBalls.filter((b) => b.isWicket).length;
      const maxBalls = match.maxOvers * 6;

      let nextStatus: MatchRow['status'] = match.status;
      let nextInnings: 1 | 2 = match.currentInnings;
      let target = match.target;
      let resultText: string | null = null;
      let inningsEnded: 1 | 2 | null = null;

      if (match.currentInnings === 1) {
        if (legalBallsTotal >= maxBalls || innWickets >= 10) {
          target = innRuns + 1;
          nextStatus = 'innings_break';
          inningsEnded = 1;
          this.pauseTicks = 2; // short dramatic break before 2nd innings
        }
      } else {
        if (target !== null && innRuns >= target) {
          nextStatus = 'completed';
          resultText = `${battingTeam.name} won by ${10 - innWickets} wicket${10 - innWickets === 1 ? '' : 's'}`;
          inningsEnded = 2;
          this.pauseTicks = 3; // brief celebration before looping to next match cycle
        } else if (legalBallsTotal >= maxBalls || innWickets >= 10) {
          nextStatus = 'completed';
          const inn1Runs = allCycleBalls
            .filter((b) => b.innings === 1)
            .reduce((sum, b) => sum + b.totalRuns, 0);
          if (innRuns === inn1Runs) resultText = 'Match tied!';
          else {
            const margin = inn1Runs - innRuns;
            resultText = `${bowlingTeam.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
          }
          inningsEnded = 2;
          this.pauseTicks = 3;
        }
      }

      match = {
        ...match,
        status: nextStatus,
        currentInnings: nextInnings,
        target,
        resultText,
        lastSeq: seq,
        updatedAt: ball.createdAt,
      };
      await this.db.upsertMatch(match);

      const computed = computeMatchState(match, allCycleBalls);

      // 1) IMMEDIATELY broadcast live ball (never blocked by AI commentary!)
      await this.callbacks.onBall(ball, computed.scoreboard, nextStatus);

      // 2) Settle predictions when an over completes (6 legal balls) OR innings ends mid-over
      if ((isLegal && legalBallsTotal % 6 === 0) || inningsEnded !== null) {
        await this.scoreOverIfPending(match.id, match.cycle, ball.innings, overNum, allInnBalls);
      }

      // 3) Trigger G2 AI Innings Summary on innings end (async, never blocks feed)
      if (inningsEnded !== null) {
        const snapshotMatch = match;
        void this.callbacks.onInningsEnd({
          match: snapshotMatch,
          innings: inningsEnded,
          ballsInInnings: allInnBalls,
          scoreboard: computed.scoreboard,
        });
      }

      return { ball, scoreboard: computed.scoreboard, match };
    } finally {
      this.busy = false;
    }
  }

  private async scoreOverIfPending(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    over: number,
    innBalls: BallEvent[],
  ): Promise<void> {
    const pending = await this.db.getPendingPredictionsForOver(matchId, cycle, innings, over);
    if (pending.length === 0) return;

    const overBalls = innBalls.filter((b) => b.over === over);
    const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    const updates = pending.map((p) => {
      const { actualBucket, points } = scorePrediction(p.bucket, actualRuns);
      return { id: p.id, actualRuns, actualBucket, pointsAwarded: points };
    });

    await this.db.scorePredictionsBatch(updates);
    const leaderboard = await this.db.getLeaderboard(matchId);
    const actualBucket = updates[0].actualBucket;

    await this.callbacks.onOverScored({
      matchId,
      cycle,
      innings,
      over,
      actualRuns,
      actualBucket,
      scoredCount: updates.length,
      leaderboard,
    });
  }
}
