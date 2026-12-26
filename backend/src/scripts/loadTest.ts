/**
 * 50-Client Realtime WebSocket Benchmark (high-resolution performance.now() timing)
 * Measures:
 *   1) Per-client Ping/Pong RTT (true round-trip latency via performance.now())
 *   2) Fan-out delivery spread across all N clients (lastRecv - firstRecv)
 *   3) Server-to-client clock delta (Date.now() - serverTime; accurate on localhost/NTP)
 *
 * Usage:
 *   npm run test:load -- http://localhost:3000 50
 *   npm run test:load -- https://your-live-url.onrender.com 50
 */
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';

const targetHttp = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const targetWs = targetHttp.replace(/^http/, 'ws') + '/ws?matchId=demo';
const CLIENT_COUNT = Number(process.argv[3] || 50);

console.log(`[load-test] Connecting ${CLIENT_COUNT} concurrent WS clients to ${targetWs}...`);

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return -1;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

interface ClientResult {
  connected: boolean;
  connectMs: number | null;
  rttMs: number | null;
  recvPerfMs: number | null;
  clockDeltaMs: number | null;
  receivedTarget: boolean;
}

const results: ClientResult[] = Array.from({ length: CLIENT_COUNT }, () => ({
  connected: false,
  connectMs: null,
  rttMs: null,
  recvPerfMs: null,
  clockDeltaMs: null,
  receivedTarget: false,
}));

const sockets: WebSocket[] = [];
const connectStart = performance.now();

await new Promise<void>((resolve) => {
  let opened = 0;
  let targetBallSeq: number | null = null;
  let done = false;
  const pingSentAt = new Map<number, number>();

  const finish = () => {
    if (done) return;
    done = true;
    for (const s of sockets) s.close();
    resolve();
  };

  const hardTimeout = setTimeout(finish, 15_000);

  for (let i = 0; i < CLIENT_COUNT; i++) {
    const ws = new WebSocket(targetWs);
    sockets.push(ws);

    ws.on('open', () => {
      results[i].connected = true;
      results[i].connectMs = performance.now() - connectStart;
      // Measure real round-trip RTT using monotonic performance.now()
      pingSentAt.set(i, performance.now());
      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      opened += 1;
      if (opened === CLIENT_COUNT) {
        console.log(`[load-test] All ${opened}/${CLIENT_COUNT} clients connected. Waiting for next live ball...`);
      }
    });

    ws.on('message', (raw) => {
      const nowPerf = performance.now();
      const nowEpoch = Date.now();
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        seq?: number;
        serverTime?: number;
        replayed?: boolean;
      };

      if (msg.type === 'pong' && pingSentAt.has(i) && results[i].rttMs === null) {
        results[i].rttMs = nowPerf - pingSentAt.get(i)!;
        return;
      }

      if (msg.type === 'ball' && !msg.replayed && typeof msg.seq === 'number') {
        if (targetBallSeq === null) targetBallSeq = msg.seq;
        if (msg.seq === targetBallSeq && !results[i].receivedTarget) {
          results[i].receivedTarget = true;
          results[i].recvPerfMs = nowPerf;
          if (msg.serverTime) {
            results[i].clockDeltaMs = Math.max(0, nowEpoch - msg.serverTime);
          }

          const gotCount = results.filter((r) => r.receivedTarget).length;
          if (gotCount === CLIENT_COUNT) {
            clearTimeout(hardTimeout);
            finish();
          }
        }
      }
    });
  }
});

const connectedCount = results.filter((r) => r.connected).length;
const receivedClients = results.filter((r) => r.receivedTarget).length;

const rtts = results.map((r) => r.rttMs).filter((v): v is number => v !== null).sort((a, b) => a - b);
const connects = results.map((r) => r.connectMs).filter((v): v is number => v !== null).sort((a, b) => a - b);
const recvTimes = results.map((r) => r.recvPerfMs).filter((v): v is number => v !== null).sort((a, b) => a - b);
const deltas = results.map((r) => r.clockDeltaMs).filter((v): v is number => v !== null).sort((a, b) => a - b);

const spreadTimes = recvTimes.length > 0 ? recvTimes.map((t) => t - recvTimes[0]) : [];

console.log('────────────────────────────────────────────────────────────────');
console.log(`Target              : ${targetWs}`);
console.log(`Connected clients   : ${connectedCount}/${CLIENT_COUNT}`);
console.log(`Received live ball  : ${receivedClients}/${CLIENT_COUNT}`);
console.log(`Connect time p50/95/max : ${percentile(connects, 50)} / ${percentile(connects, 95)} / ${percentile(connects, 100)} ms`);
console.log(`WS Ping/Pong RTT p50/95/max : ${percentile(rtts, 50)} / ${percentile(rtts, 95)} / ${percentile(rtts, 100)} ms`);
console.log(`Fan-out spread p50/95/max   : ${percentile(spreadTimes, 50)} / ${percentile(spreadTimes, 95)} / ${percentile(spreadTimes, 100)} ms`);
console.log(`Clock delta p50/95/max      : ${percentile(deltas, 50)} / ${percentile(deltas, 95)} / ${percentile(deltas, 100)} ms (same-host/NTP only)`);
console.log('────────────────────────────────────────────────────────────────');

const maxRtt = rtts[rtts.length - 1] ?? 9999;
const maxSpread = spreadTimes[spreadTimes.length - 1] ?? 9999;
if (receivedClients < CLIENT_COUNT || maxRtt > 1000 || maxSpread > 1000) {
  process.exit(1);
}
