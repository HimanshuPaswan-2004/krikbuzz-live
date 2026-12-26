/**
 * Task 1 — Automated Production WebSocket Replay & Reconnect Test Suite
 * Run: npm run test:ws-production
 *
 * Covers all 10 required scenarios:
 *  1. Normal connection & snapshot sync
 *  2. Unexpected disconnect (terminate)
 *  3. Automatic reconnect with cursor preservation
 *  4. Reconnect after missing 5 ball events
 *  5. Strict replay ordering
 *  6. Duplicate event prevention
 *  7. Zero sequence gaps
 *  8. Simultaneous replay + live event delivery (race condition)
 *  9. Server restart recovery using persisted data
 * 10. Ring buffer overflow (> 250 balls) & safe DB resynchronization
 *  + 3 independent clients disconnecting & reconnecting at staggered times
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { WebSocket } from 'ws';
import type { BallEvent, WsServerMessage } from '../../shared/types.js';
import { config } from '../src/config.js';
import { startServer } from '../src/index.js';

async function apiJson(baseUrl: string, route: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

async function loginAdmin(baseUrl: string): Promise<string> {
  const res = await apiJson(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
  });
  assert.equal(res.status, 200);
  return res.body.token as string;
}

async function simulateN(baseUrl: string, token: string, count: number): Promise<number[]> {
  const seqs: number[] = [];
  for (let i = 0; i < count; i++) {
    const r = await apiJson(baseUrl, '/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ runsOffBat: i % 5 === 0 ? 4 : 1 }),
    });
    assert.equal(r.status, 201);
    seqs.push((r.body.ball as { seq: number }).seq);
  }
  return seqs;
}

interface TrackedClient {
  ws: WebSocket;
  seen: number[];
  duplicates: number[];
  snapshots: Extract<WsServerMessage, { type: 'snapshot' }>[];
  lastSeq: number;
}

function openTracked(url: string, initialLastSeq = 0): Promise<TrackedClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const client: TrackedClient = { ws, seen: [], duplicates: [], snapshots: [], lastSeq: initialLastSeq };
    const seenSet = new Set<number>();

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as WsServerMessage;
      if (msg.type === 'snapshot') {
        client.snapshots.push(msg);
      } else if (msg.type === 'ball') {
        if (seenSet.has(msg.seq)) {
          client.duplicates.push(msg.seq);
        } else {
          seenSet.add(msg.seq);
          client.seen.push(msg.seq);
          if (msg.seq > client.lastSeq) client.lastSeq = msg.seq;
        }
      }
    });

    ws.once('open', () => resolve(client));
    ws.once('error', reject);
  });
}

async function waitForSeqCount(client: TrackedClient, minCount: number, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (client.seen.length < minCount && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }
}

function assertStrictlyIncreasingNoGaps(seqs: number[], label: string): void {
  assert.ok(seqs.length > 0, `${label}: expected non-empty seq list`);
  for (let i = 1; i < seqs.length; i++) {
    assert.equal(
      seqs[i],
      seqs[i - 1] + 1,
      `${label}: sequence gap or out-of-order at index ${i}: ${JSON.stringify(seqs)}`,
    );
  }
}

describe('Task 1 — Production WebSocket replay & reconnect suite', () => {
  it('scenarios 1–8: normal connect, terminate, reconnect after 5 missed balls, strict order, no dupes/gaps, simultaneous replay+live, 3 independent clients', async () => {
    const srv = await startServer({
      port: 0,
      sqlitePath: ':memory:',
      databaseUrl: '',
      autoStartSimulator: false,
    });
    const addr = srv.httpServer.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;
    const wsBase = `ws://127.0.0.1:${addr.port}/ws?matchId=demo`;

    try {
      const token = await loginAdmin(base);

      // 1. Normal connection with 3 staggered clients
      const cA = await openTracked(`${wsBase}&since=0`);
      const cB = await openTracked(`${wsBase}&since=0`);
      const cC = await openTracked(`${wsBase}&since=0`);

      await simulateN(base, token, 3); // seq 1, 2, 3
      await Promise.all([waitForSeqCount(cA, 3), waitForSeqCount(cB, 3), waitForSeqCount(cC, 3)]);
      assert.deepEqual(cA.seen, [1, 2, 3]);
      assert.deepEqual(cB.seen, [1, 2, 3]);
      assert.deepEqual(cC.seen, [1, 2, 3]);

      // 2. Unexpected disconnect on Client A (hard TCP terminate)
      const cursorA = cA.lastSeq; // 3
      cA.ws.terminate();
      await new Promise((r) => setTimeout(r, 60));

      // 4. Emit 5 balls while Client A is offline (seq 4..8)
      await simulateN(base, token, 5);
      await waitForSeqCount(cB, 8);
      assert.deepEqual(cB.seen, [1, 2, 3, 4, 5, 6, 7, 8]);

      // Client B disconnects at seq 8
      const cursorB = cB.lastSeq;
      cB.ws.terminate();
      await new Promise((r) => setTimeout(r, 60));

      // 3 & 8. Reconnect Client A WITH simultaneous live balls (seq 9, 10) hitting during sync!
      const cAReconn = await openTracked(`${wsBase}&since=${cursorA}`, cursorA);
      const livePromise = simulateN(base, token, 2); // seq 9, 10
      await livePromise;
      await waitForSeqCount(cAReconn, 7); // 4,5,6,7,8 replayed + 9,10 live

      // 5, 6, 7. Strict ascending order, zero duplicates, zero gaps!
      assert.deepEqual(cAReconn.duplicates, []);
      assertStrictlyIncreasingNoGaps(cAReconn.seen, 'Client A replay+live');
      assert.deepEqual(cAReconn.seen, [4, 5, 6, 7, 8, 9, 10]);
      assert.equal(cAReconn.snapshots[0]?.replayMode, 'ring');

      // Reconnect Client B independently from seq 8 -> must receive 9, 10 only
      const cBReconn = await openTracked(`${wsBase}&since=${cursorB}`, cursorB);
      await waitForSeqCount(cBReconn, 2);
      assert.deepEqual(cBReconn.seen, [9, 10]);
      assert.deepEqual(cBReconn.duplicates, []);

      // Client C stayed connected the entire time -> 1..10 exact with zero dupes!
      await waitForSeqCount(cC, 10);
      assert.deepEqual(cC.duplicates, []);
      assertStrictlyIncreasingNoGaps(cC.seen, 'Client C continuous');
      assert.deepEqual(cC.seen, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

      cAReconn.ws.close();
      cBReconn.ws.close();
      cC.ws.close();
    } finally {
      await srv.close();
    }
  });

  it('scenario 9: server restart recovery preserves persisted balls and replays seamlessly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-ws-restart-'));
    const dbFile = path.join(tmpDir, 'ws.db');

    const srv1 = await startServer({ port: 0, sqlitePath: dbFile, databaseUrl: '', autoStartSimulator: false });
    const port1 = (srv1.httpServer.address() as { port: number }).port;
    const base1 = `http://127.0.0.1:${port1}`;

    try {
      const token1 = await loginAdmin(base1);
      await simulateN(base1, token1, 6); // seq 1..6 persisted
    } finally {
      await srv1.close();
    }

    const srv2 = await startServer({ port: 0, sqlitePath: dbFile, databaseUrl: '', autoStartSimulator: false });
    const port2 = (srv2.httpServer.address() as { port: number }).port;
    const base2 = `http://127.0.0.1:${port2}`;
    const ws2 = `ws://127.0.0.1:${port2}/ws?matchId=demo&since=2`;

    try {
      const client = await openTracked(ws2, 2);
      const token2 = await loginAdmin(base2);
      await simulateN(base2, token2, 2); // seq 7, 8 after restart
      await waitForSeqCount(client, 6); // 3,4,5,6 replayed + 7,8 live
      assert.deepEqual(client.seen, [3, 4, 5, 6, 7, 8]);
      assert.deepEqual(client.duplicates, []);
      client.ws.close();
    } finally {
      await srv2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('scenario 10: ring buffer overflow (> 250 balls) safely resynchronizes via database replay', async () => {
    const srv = await startServer({
      port: 0,
      sqlitePath: ':memory:',
      databaseUrl: '',
      autoStartSimulator: false,
    });
    const port = (srv.httpServer.address() as { port: number }).port;
    const wsBase = `ws://127.0.0.1:${port}/ws?matchId=demo`;

    try {
      // Seed 265 persisted balls directly so seq 1..15 fall OUTSIDE the 250-ball RAM ring buffer!
      const now = new Date().toISOString();
      for (let seq = 1; seq <= 265; seq++) {
        const ball: BallEvent = {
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
          runsOffBat: seq % 4 === 0 ? 4 : 1,
          extraType: 'none',
          extraRuns: 0,
          totalRuns: seq % 4 === 0 ? 4 : 1,
          isWicket: false,
          wicketType: 'none',
          dismissedBatter: null,
          shotZone: 'cover',
          battingTeam: 'India XI',
          bowlingTeam: 'Australia XI',
          commentary: null,
          commentarySource: 'pending',
          createdAt: now,
        };
        await srv.db.insertBall(ball);
      }

      // Connect with cursor seq=5 (evicted from 250-ball ring buffer [16..265])
      const client = await openTracked(`${wsBase}&since=5`, 5);
      await waitForSeqCount(client, 260, 5000);

      assert.equal(client.snapshots[0]?.replayMode, 'db', 'expected overflow to trigger DB replay');
      assert.equal(client.snapshots[0]?.resynced, true, 'expected resynced=true flag');
      assert.equal(client.seen.length, 260, 'expected seq 6..265 (260 balls)');
      assert.equal(client.seen[0], 6);
      assert.equal(client.seen[client.seen.length - 1], 265);
      assert.deepEqual(client.duplicates, []);
      assertStrictlyIncreasingNoGaps(client.seen, 'Overflow DB resync');
      client.ws.close();

      // Bonus check: future cursor (since=999 > lastSeq=265) safely resyncs without wedging
      const futureClient = await openTracked(`${wsBase}&since=999`, 999);
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(futureClient.snapshots[0]?.resynced, true);
      futureClient.ws.close();
    } finally {
      await srv.close();
    }
  });
});
