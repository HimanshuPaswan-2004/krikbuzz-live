import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatOvers, runsToBucket, scorePrediction } from '../../shared/types.js';
import type { BallEvent } from '../../shared/types.js';
import { computeMatchState, computeWinProbability } from '../src/cricket/engine.js';
import { TEAM_AUS, TEAM_IND } from '../src/cricket/rosters.js';
import type { MatchRow } from '../src/db/types.js';

function baseMatch(overrides?: Partial<MatchRow>): MatchRow {
  return {
    id: 'demo',
    title: 'IND vs AUS',
    venue: 'Mumbai',
    format: 'T10',
    maxOvers: 10,
    status: 'live',
    cycle: 1,
    currentInnings: 1,
    target: null,
    teamA: TEAM_IND.info,
    teamB: TEAM_AUS.info,
    tossSummary: 'IND bat',
    resultText: null,
    simulatorRunning: true,
    lastSeq: 0,
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeBall(seq: number, partial: Partial<BallEvent>): BallEvent {
  return {
    seq,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: seq,
    legalBallsTotal: seq,
    isLegal: true,
    batter: 'Rohit Sharma',
    nonStriker: 'Yashasvi Jaiswal',
    bowler: 'Mitchell Starc',
    runsOffBat: 0,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 0,
    isWicket: false,
    wicketType: 'none',
    dismissedBatter: null,
    shotZone: 'none',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('cricket engine & prediction scoring', () => {
  it('formats legal overs accurately', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(14), '2.2');
  });

  it('excludes wides & no-balls from legal ball count while adding runs', () => {
    const balls: BallEvent[] = [
      makeBall(1, { legalBallsTotal: 1, ballInOver: 1, runsOffBat: 4, totalRuns: 4, shotZone: 'cover' }),
      makeBall(2, {
        legalBallsTotal: 1,
        ballInOver: 1,
        isLegal: false,
        extraType: 'wide',
        extraRuns: 1,
        totalRuns: 1,
      }),
      makeBall(3, {
        legalBallsTotal: 1,
        ballInOver: 1,
        isLegal: false,
        extraType: 'no_ball',
        extraRuns: 1,
        runsOffBat: 6,
        totalRuns: 7,
      }),
      makeBall(4, { legalBallsTotal: 2, ballInOver: 2, runsOffBat: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit Sharma' }),
    ];

    const state = computeMatchState(baseMatch(), balls);
    assert.equal(state.scoreboard.runs, 12);
    assert.equal(state.scoreboard.wickets, 1);
    assert.equal(state.scoreboard.legalBalls, 2);
    assert.equal(state.scoreboard.overs, '0.2');
    assert.equal(state.scoreboard.runRate, 36); // 12 runs in 2 legal balls => 36 RPO
    assert.equal(state.scoreboard.nextPredictableOver, 2); // over 1 already started -> locked!
    assert.equal(state.fallOfWickets[1].length, 1);
    assert.equal(state.bowlingCard[1][0].wickets, 1);
    assert.equal(state.bowlingCard[1][0].legalBalls, 2);
  });

  it('opens over 1 when no deliveries have been bowled yet', () => {
    const state = computeMatchState(baseMatch(), []);
    assert.equal(state.scoreboard.nextPredictableOver, 1);
    assert.equal(state.scoreboard.overs, '0.0');
  });

  it('scores prediction buckets accurately (10 exact, 3 adjacent, 0 far)', () => {
    assert.equal(runsToBucket(0), '0-5');
    assert.equal(runsToBucket(5), '0-5');
    assert.equal(runsToBucket(6), '6-10');
    assert.equal(runsToBucket(10), '6-10');
    assert.equal(runsToBucket(11), '11+');

    assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
    assert.deepEqual(scorePrediction('0-5', 7), { actualBucket: '6-10', points: 3 });
    assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
    assert.deepEqual(scorePrediction('6-10', 12), { actualBucket: '11+', points: 3 });
    assert.deepEqual(scorePrediction('11+', 15), { actualBucket: '11+', points: 10 });
  });

  it('computes chase win probability monotonically', () => {
    const easy = computeWinProbability({
      innings: 2,
      runs: 90,
      wickets: 1,
      legalBalls: 42,
      maxBalls: 60,
      target: 100,
      status: 'live',
      resultText: null,
    });
    const hard = computeWinProbability({
      innings: 2,
      runs: 40,
      wickets: 7,
      legalBalls: 48,
      maxBalls: 60,
      target: 120,
      status: 'live',
      resultText: null,
    });
    assert.ok(easy > hard, `expected easy (${easy}) > hard (${hard})`);
    assert.ok(easy >= 80 && hard <= 20);
  });
});
