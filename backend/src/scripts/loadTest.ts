/**
 * 50-Client Realtime Fan-Out & Latency Verifier
 * Usage:
 *   npm run test:load -- http://localhost:3000
 *   (or against your deployed live link: npm run test:load -- https://your-app.onrender.com)
 */
import { WebSocket } from 'ws';

const targetHttp = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
const targetWs = targetHttp.replace(/^http/, 'ws') + '/ws?matchId=demo';
const CLIENT_COUNT = Number(process.argv[3] || 50);

console.log(`[load-test] Connecting ${CLIENT_COUNT} concurrent WS clients to ${targetWs}...`);

interface ClientResult {
  connected: boolean;
  receivedSeqs: number[];
  latenciesMs: number[];
}

const results: ClientResult[] = Array.from({ length: CLIENT_COUNT }, () => ({
  connected: false,
  receivedSeqs: [],
  latenciesMs: [],
}));

const sockets: WebSocket[] = [];

await new Promise<void>((resolve) => {
  let opened = 0;
  let targetBallSeq: number | null = null;
  let done = false;

  const finish = () => {
    if (done) return;
    done = true;
    for (const s of sockets) s.close();
    resolve();
  };

  const hardTimeout = setTimeout(finish, 12_000);

  for (let i = 0; i < CLIENT_COUNT; i++) {
    const ws = new WebSocket(targetWs);
    sockets.push(ws);

    ws.on('open', () => {
      results[i].connected = true;
      opened += 1;
      if (opened === CLIENT_COUNT) {
        console.log(`[load-test] All ${opened}/${CLIENT_COUNT} clients connected. Waiting for next live ball...`);
      }
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; seq?: number; serverTime?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        if (targetBallSeq === null) targetBallSeq = msg.seq;
        if (msg.seq === targetBallSeq) {
          results[i].receivedSeqs.push(msg.seq);
          if (msg.serverTime) results[i].latenciesMs.push(Math.max(0, Date.now() - msg.serverTime));

          const gotCount = results.filter((r) => r.receivedSeqs.includes(targetBallSeq!)).length;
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
const allLatencies = results.flatMap((r) => r.latenciesMs).sort((a, b) => a - b);
const receivedClients = results.filter((r) => r.receivedSeqs.length > 0).length;
const p50 = allLatencies[Math.floor(allLatencies.length * 0.5)] ?? -1;
const p95 = allLatencies[Math.floor(allLatencies.length * 0.95)] ?? -1;
const max = allLatencies[allLatencies.length - 1] ?? -1;

console.log('────────────────────────────────────────────────');
console.log(`Connected clients : ${connectedCount}/${CLIENT_COUNT}`);
console.log(`Received live ball: ${receivedClients}/${CLIENT_COUNT}`);
console.log(`Latency p50 / p95 : ${p50} ms / ${p95} ms`);
console.log(`Latency max       : ${max} ms (SLA < 1000 ms)`);
console.log('────────────────────────────────────────────────');

if (receivedClients < CLIENT_COUNT || max > 1000) {
  process.exit(1);
}
