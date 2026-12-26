import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { WebSocket } from 'ws';
import type { BallEvent, WsServerMessage } from '../../shared/types.js';
import { askTheMatch } from '../src/ai/ask.js';
import { config } from '../src/config.js';
import { computeMatchMomentum } from '../src/cricket/engine.js';
import { deriveCreaseState } from '../src/cricket/simulator.js';
import { TEAM_AUS, TEAM_IND } from '../src/cricket/rosters.js';
import type { MatchRow } from '../src/db/types.js';
import { startServer } from '../src/index.js';

function makeBall(seq: number, partial: Partial<BallEvent>): BallEvent {
  return {
    seq,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
    legalBallsTotal: seq,
    isLegal: true,
    batter: 'Yashasvi Jaiswal',
    nonStriker: 'Rohit Sharma',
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

async function apiJson(baseUrl: string, route: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

describe('Phase 2 reliability & edge cases', () => {
  it('handles strike rotation correctly for plain no-ball, wide, and bye extras', () => {
    // Plain no-ball (0 off bat, 1 extra) MUST NOT rotate strike
    const nbDot = deriveCreaseState('IND', 'AUS', [
      makeBall(1, { isLegal: false, legalBallsTotal: 0, extraType: 'no_ball', extraRuns: 1, runsOffBat: 0, totalRuns: 1 }),
    ]);
    assert.equal(nbDot.striker, 'Yashasvi Jaiswal');

    // No-ball with 1 run off bat MUST rotate strike
    const nbSingle = deriveCreaseState('IND', 'AUS', [
      makeBall(1, { isLegal: false, legalBallsTotal: 0, extraType: 'no_ball', extraRuns: 1, runsOffBat: 1, totalRuns: 2 }),
    ]);
    assert.equal(nbSingle.striker, 'Rohit Sharma');

    // Single wide MUST NOT rotate strike
    const singleWide = deriveCreaseState('IND', 'AUS', [
      makeBall(1, { isLegal: false, legalBallsTotal: 0, extraType: 'wide', extraRuns: 1, totalRuns: 1 }),
    ]);
    assert.equal(singleWide.striker, 'Yashasvi Jaiswal');

    // Bye for 1 run MUST rotate strike
    const singleBye = deriveCreaseState('IND', 'AUS', [
      makeBall(1, { isLegal: true, legalBallsTotal: 1, extraType: 'bye', extraRuns: 1, totalRuns: 1 }),
    ]);
    assert.equal(singleBye.striker, 'Rohit Sharma');
  });

  it('computes match momentum surging/pressure phases deterministically', () => {
    // Fast scoring window -> surging
    const fastBalls = [
      ...Array.from({ length: 12 }, (_, i) => makeBall(i + 1, { runsOffBat: 0, totalRuns: 0 })),
      ...Array.from({ length: 12 }, (_, i) => makeBall(i + 13, { runsOffBat: i % 2 === 0 ? 4 : 1, totalRuns: i % 2 === 0 ? 4 : 1 })),
    ];
    const surge = computeMatchMomentum(fastBalls, 10, 7.5);
    assert.equal(surge.trend, 'surging');
    assert.ok(surge.recentRunRate > 12);
    assert.ok(surge.boundaryPercent > 0);
    assert.ok(surge.dotPercent > 0);

    // Collapse window (2 wickets, 0 runs) -> pressure
    const collapseBalls = [
      ...Array.from({ length: 6 }, (_, i) => makeBall(i + 1, { runsOffBat: 4, totalRuns: 4 })),
      ...Array.from({ length: 6 }, (_, i) =>
        makeBall(i + 7, { runsOffBat: 0, totalRuns: 0, isWicket: i < 2, wicketType: i < 2 ? 'bowled' : 'none' }),
      ),
    ];
    const pressure = computeMatchMomentum(collapseBalls, 10, 12);
    assert.equal(pressure.trend, 'pressure');
    assert.equal(pressure.recentWickets, 2);
  });

  it('prevents concurrent duplicate predictions, enforces /api/metrics RBAC, and survives simulated DB outage', async () => {
    const srv = await startServer({
      port: 0,
      sqlitePath: ':memory:',
      databaseUrl: '',
      autoStartSimulator: false,
    });
    const addr = srv.httpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const fanRes = await apiJson(base, '/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'race@test.local', password: 'password123', name: 'Race Fan' }),
      });
      const fanToken = fanRes.body.token as string;
      const adminRes = await apiJson(base, '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
      });
      const adminToken = adminRes.body.token as string;

      // 10 simultaneous predictions for the exact same (innings=1, over=1) -> EXACTLY 1 x 201 and 9 x 409
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          apiJson(base, '/api/matches/demo/predictions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${fanToken}` },
            body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
          }),
        ),
      );
      const created = results.filter((r) => r.status === 201).length;
      const conflicts = results.filter((r) => r.status === 409).length;
      assert.equal(created, 1, `expected exactly 1 created prediction, got ${created}`);
      assert.equal(conflicts, 9, `expected 9 conflicts, got ${conflicts}`);

      // /api/metrics RBAC: 401 unauth, 403 fan, 200 admin
      assert.equal((await apiJson(base, '/api/metrics')).status, 401);
      assert.equal(
        (await apiJson(base, '/api/metrics', { headers: { Authorization: `Bearer ${fanToken}` } })).status,
        403,
      );
      const metricsOk = await apiJson(base, '/api/metrics', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(metricsOk.status, 200);
      assert.ok((metricsOk.body.api as { totalRequests: number }).totalRequests > 0);
      assert.ok(typeof metricsOk.body.memoryMb === 'number');

      // /api/matches/demo/players returns real arrays
      const playersRes = await apiJson(base, '/api/matches/demo/players');
      assert.equal(playersRes.status, 200);
      assert.ok(Array.isArray(playersRes.body.batters));
      assert.ok(Array.isArray(playersRes.body.bowlers));

      // Simulate DB outage & recovery on /api/health
      const origPing = srv.db.ping.bind(srv.db);
      srv.db.ping = async () => ({ ok: false, latencyMs: 5, error: 'Simulated disconnect' });
      const degraded = await apiJson(base, '/api/health');
      assert.equal(degraded.status, 503);
      assert.equal(degraded.body.status, 'degraded');
      assert.equal(degraded.body.dbConnected, false);

      srv.db.ping = origPing;
      const recovered = await apiJson(base, '/api/health');
      assert.equal(recovered.status, 200);
      assert.equal(recovered.body.status, 'ok');
      assert.equal(recovered.body.dbConnected, true);
    } finally {
      await srv.close();
    }
  });

  it('persists monotonic sequence numbers across simulator restarts and cross-cycle WS replay', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-restart-'));
    const dbFile = path.join(tmpDir, 'test.db');

    // Boot #1: simulate 3 balls + reset cycle + simulate 2 balls
    const srv1 = await startServer({ port: 0, sqlitePath: dbFile, databaseUrl: '', autoStartSimulator: false });
    const addr1 = srv1.httpServer.address();
    assert.ok(addr1 && typeof addr1 === 'object');
    const base1 = `http://127.0.0.1:${addr1.port}`;

    try {
      const admin1 = await apiJson(base1, '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
      });
      const token1 = admin1.body.token as string;
      for (let i = 0; i < 3; i++) {
        await apiJson(base1, '/api/matches/demo/simulate', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token1}` },
          body: JSON.stringify({ runsOffBat: 1 }),
        });
      }
      // Reset to cycle #2 -> seq must NOT reset!
      await apiJson(base1, '/api/matches/demo/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` },
      });
      await apiJson(base1, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ runsOffBat: 4 }),
      });
      await apiJson(base1, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` },
        body: JSON.stringify({ runsOffBat: 6 }),
      });
    } finally {
      await srv1.close();
    }

    // Boot #2 on same SQLite file: seq MUST continue at 6!
    const srv2 = await startServer({ port: 0, sqlitePath: dbFile, databaseUrl: '', autoStartSimulator: false });
    const addr2 = srv2.httpServer.address();
    assert.ok(addr2 && typeof addr2 === 'object');
    const base2 = `http://127.0.0.1:${addr2.port}`;
    const ws2 = `ws://127.0.0.1:${addr2.port}/ws?matchId=demo&since=2`;

    try {
      const admin2 = await apiJson(base2, '/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
      });
      const sim6 = await apiJson(base2, '/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${admin2.body.token}` },
        body: JSON.stringify({ runsOffBat: 2 }),
      });
      assert.equal(sim6.status, 201);
      assert.equal((sim6.body.ball as { seq: number }).seq, 6);

      // Reconnect replay from cycle 1 seq=2 -> must receive 3, 4, 5, 6 in exact order across cycle boundary!
      const replayed = await new Promise<number[]>((resolve, reject) => {
        const ws = new WebSocket(ws2);
        const seqs: number[] = [];
        const timer = setTimeout(() => {
          ws.close();
          resolve(seqs);
        }, 3000);
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as WsServerMessage;
          if (msg.type === 'ball') {
            seqs.push(msg.seq);
            if (seqs.length >= 4) {
              clearTimeout(timer);
              ws.close();
              resolve(seqs);
            }
          }
        });
        ws.on('error', reject);
      });
      assert.deepEqual(replayed, [3, 4, 5, 6]);
    } finally {
      await srv2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Ask the match returns timestamped, grounded deterministic metadata when LLM is unavailable', async () => {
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
      lastSeq: 2,
      updatedAt: new Date().toISOString(),
    };
    const res = await askTheMatch(
      match,
      [makeBall(1, { runsOffBat: 4, totalRuns: 4 }), makeBall(2, { runsOffBat: 6, totalRuns: 6 })],
      'Who is the top scorer?',
    );
    assert.equal(res.grounded, true);
    assert.equal(res.verified, true);
    assert.ok(Boolean(res.generatedAt));
    assert.deepEqual(res.seqRange, [1, 2]);
    assert.ok(Boolean(res.verificationNote));
  });
});
