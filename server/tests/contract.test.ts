import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { WebSocket } from 'ws';
import type { WsServerMessage } from '../../shared/types.js';
import { config } from '../src/config.js';
import { startServer, type ServerInstance } from '../src/index.js';

let server: ServerInstance;
let baseUrl = '';
let wsUrl = '';
let fanToken = '';
let adminToken = '';

async function req(path: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

function collectWsBalls(url: string, count: number, timeoutMs = 4000): Promise<Extract<WsServerMessage, { type: 'ball' }>[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const balls: Extract<WsServerMessage, { type: 'ball' }>[] = [];
    const timer = setTimeout(() => {
      ws.close();
      resolve(balls);
    }, timeoutMs);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as WsServerMessage;
      if (msg.type === 'ball') {
        balls.push(msg);
        if (balls.length >= count) {
          clearTimeout(timer);
          ws.close();
          resolve(balls);
        }
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Required API & WebSocket contract (end-to-end)', () => {
  before(async () => {
    server = await startServer({
      port: 0,
      sqlitePath: ':memory:',
      databaseUrl: '',
      autoStartSimulator: false,
    });
    const addr = server.httpServer.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  });

  after(async () => {
    await server.close();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const { status, body } = await req('/api/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
  });

  it('M1: signup always assigns fan role; login works; admin route enforces 401/403', async () => {
    // Public signup trying to escalate to admin MUST still become fan
    const signup = await req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'fan1@test.local',
        password: 'password123',
        name: 'Test Fan',
        role: 'admin',
      }),
    });
    assert.equal(signup.status, 201);
    assert.ok(typeof signup.body.token === 'string');
    const user = signup.body.user as { role: string };
    assert.equal(user.role, 'fan');
    fanToken = signup.body.token as string;

    // Duplicate email -> 409
    const dup = await req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'fan1@test.local', password: 'password123', name: 'Dup' }),
    });
    assert.equal(dup.status, 409);

    // Unauth simulate -> 401
    const unauthSim = await req('/api/matches/demo/simulate', { method: 'POST', body: '{}' });
    assert.equal(unauthSim.status, 401);

    // Fan simulate -> 403
    const fanSim = await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: '{}',
    });
    assert.equal(fanSim.status, 403);

    // Seeded admin login -> 200
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.body.token as string;
    assert.equal((adminLogin.body.user as { role: string }).role, 'admin');
  });

  it('M2/M3: admin simulates balls, HTTP ?since & WS reconnect replay deliver missed balls in order', async () => {
    // Trigger 3 legal balls (total 6 runs -> over 1 is active, bucket 6-10 once completed)
    for (const runsOffBat of [2, 4, 0]) {
      const sim = await req('/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runsOffBat }),
      });
      assert.equal(sim.status, 201);
    }

    // HTTP balls since=1 -> seq 2 and 3
    const ballsRes = await req('/api/matches/demo/balls?since=1');
    assert.equal(ballsRes.status, 200);
    const list = ballsRes.body.balls as Array<{ seq: number }>;
    assert.deepEqual(
      list.map((b) => b.seq),
      [2, 3],
    );

    // WS reconnect replay from since=1 -> MUST receive seq 2, 3 BEFORE live seq 4!
    const replayPromise = collectWsBalls(`${wsUrl}?matchId=demo&since=1`, 3, 3000);
    await new Promise((r) => setTimeout(r, 120));
    await req('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 1 }),
    });
    const received = await replayPromise;
    assert.deepEqual(
      received.map((m) => m.seq),
      [2, 3, 4],
    );
  });

  it('M4: prediction locks started over, prevents duplicates, and scores after over completes', async () => {
    // Over 1 already has 4 balls bowled -> MUST reject with 409
    const locked = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(locked.status, 409);

    // Predict Over 2 -> allowed (201)
    const okPred = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(okPred.status, 201);

    // Duplicate Over 2 prediction -> 409
    const dupPred = await req('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    assert.equal(dupPred.status, 409);

    // Finish Over 1 (2 balls left) + bowl all 6 balls of Over 2 (total 8 runs => bucket 6-10 -> +10 pts!)
    const runsPlan = [0, 0, 1, 2, 1, 2, 1, 1];
    for (const runsOffBat of runsPlan) {
      await req('/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ runsOffBat }),
      });
    }

    const lb = await req('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    const rows = lb.body.leaderboard as Array<{ name: string; points: number; exactHits: number }>;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].points, 10);
    assert.equal(rows[0].exactHits, 1);
  });

  it('M5: chat blocks abuse with 422 and enforces 5 messages / 10s rate limit (429)', async () => {
    // Abusive message -> 422
    const blocked = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'shut up you fucking idiot' }),
    });
    assert.equal(blocked.status, 422);

    // First 5 clean messages pass (note: blocked attempt checked limiter too? Let's verify cleanly with fresh fan!)
    const fan2 = await req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'fan2@test.local', password: 'password123', name: 'Chat Fan' }),
    });
    const token2 = fan2.body.token as string;

    for (let i = 1; i <= 5; i++) {
      const ok = await req('/api/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token2}` },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      assert.equal(ok.status, 201, `expected message ${i} to succeed`);
    }

    const sixth = await req('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token2}` },
      body: JSON.stringify({ text: 'One message too fast!' }),
    });
    assert.equal(sixth.status, 429);
  });

  it('M6b: Ask the match returns grounded answer & refuses unanswerable question', async () => {
    const ok = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(ok.status, 200);
    assert.equal(typeof ok.body.answer, 'string');
    assert.equal(ok.body.refused, false);
    assert.equal(ok.body.grounded, true);

    const refused = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the weather forecast tomorrow?' }),
    });
    assert.equal(refused.status, 200);
    assert.equal(refused.body.refused, true);
  });
});
