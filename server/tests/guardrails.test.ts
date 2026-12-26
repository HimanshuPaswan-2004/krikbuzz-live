import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { askTheMatch } from '../src/ai/ask.js';
import { detectOutOfScopeQuestion, verifyNumericGrounding } from '../src/ai/guardrails.js';
import { moderateChatMessage } from '../src/ai/moderation.js';
import { TEAM_AUS, TEAM_IND } from '../src/cricket/rosters.js';
import type { BallEvent } from '../../shared/types.js';
import type { MatchRow } from '../src/db/types.js';

const match: MatchRow = {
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
  lastSeq: 3,
  updatedAt: new Date().toISOString(),
};

const sampleBalls: BallEvent[] = [
  {
    seq: 1,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    legalBallsTotal: 1,
    isLegal: true,
    batter: 'Yashasvi Jaiswal',
    nonStriker: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    runsOffBat: 4,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 4,
    isWicket: false,
    wicketType: 'none',
    dismissedBatter: null,
    shotZone: 'cover',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
  },
  {
    seq: 2,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 2,
    legalBallsTotal: 2,
    isLegal: true,
    batter: 'Yashasvi Jaiswal',
    nonStriker: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    runsOffBat: 6,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 6,
    isWicket: false,
    wicketType: 'none',
    dismissedBatter: null,
    shotZone: 'mid_wicket',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
  },
  {
    seq: 3,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 3,
    legalBallsTotal: 3,
    isLegal: true,
    batter: 'Yashasvi Jaiswal',
    nonStriker: 'Rohit Sharma',
    bowler: 'Mitchell Starc',
    runsOffBat: 0,
    extraType: 'none',
    extraRuns: 0,
    totalRuns: 0,
    isWicket: true,
    wicketType: 'bowled',
    dismissedBatter: 'Yashasvi Jaiswal',
    shotZone: 'none',
    battingTeam: 'India XI',
    bowlingTeam: 'Australia XI',
    commentary: null,
    commentarySource: 'pending',
    createdAt: new Date().toISOString(),
  },
];

describe('AI grounding guardrails & moderation', () => {
  it('blocks hallucinated numbers not present in facts', () => {
    const facts = JSON.stringify({ batter: 'Jaiswal', runs: 10, balls: 3, fours: 1, sixes: 1 });
    assert.equal(verifyNumericGrounding('Jaiswal has 10 runs off 3 balls with 1 six.', facts).ok, true);
    const bad = verifyNumericGrounding('Jaiswal scored 47 runs at a strike rate of 195.', facts);
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.ungroundedNumbers, ['47', '195']);
  });

  it('refuses out-of-scope career and weather questions', async () => {
    assert.equal(detectOutOfScopeQuestion("What is Rohit Sharma's career ODI average?").outOfScope, true);
    assert.equal(detectOutOfScopeQuestion('Will it rain in Mumbai tonight?').outOfScope, true);
    assert.equal(detectOutOfScopeQuestion('Who is the top scorer?').outOfScope, false);

    const ans = await askTheMatch(match, sampleBalls, "What is Rohit's career average in IPL?");
    assert.equal(ans.refused, true);
    assert.equal(ans.grounded, true);
  });

  it('answers top scorer and wicket-taker strictly from stored balls', async () => {
    const scorer = await askTheMatch(match, sampleBalls, 'Who is the top scorer?');
    assert.equal(scorer.refused, false);
    assert.match(scorer.answer, /Yashasvi Jaiswal/);
    assert.match(scorer.answer, /10 runs/);
    assert.ok(scorer.citations.length > 0);

    const bowler = await askTheMatch(match, sampleBalls, 'Who has the most wickets?');
    assert.equal(bowler.refused, false);
    assert.match(bowler.answer, /Mitchell Starc/);
    assert.match(bowler.answer, /1 wicket/);
  });

  it('moderates EN and Hinglish abuse while allowing normal cricket banter', async () => {
    assert.equal((await moderateChatMessage('What a cracking cover drive! Come on India!')).allowed, true);
    assert.equal((await moderateChatMessage('That was a terrible short ball')).allowed, true);
    assert.equal((await moderateChatMessage('you are a fucking idiot')).allowed, false);
    assert.equal((await moderateChatMessage('f*ck this bowler')).allowed, false);
    assert.equal((await moderateChatMessage('ye chutiya bowler hai')).allowed, false);
  });
});
