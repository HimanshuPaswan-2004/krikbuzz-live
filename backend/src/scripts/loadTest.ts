/**
 * Task 2 — Production-Grade 50-Client WebSocket Load Test & Report Generator
 *
 * Usage:
 *   npm run test:load -- --url=http://localhost:3000 --clients=50
 *   npm run test:load -- --url=https://YOUR-BACKEND-URL --clients=50 --duration=15 --reconnect-pct=20 --mode=churn
 *   (Also keeps backward-compat positional args: npm run test:load -- http://localhost:3000 50)
 *
 * Outputs:
 *   reports/load-test-report.json
 *   reports/load-test-report.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';

interface CliConfig {
  baseUrl: string;
  wsUrl: string;
  clients: number;
  durationSec: number;
  reconnectPct: number;
  mode: 'steady' | 'churn';
}

function parseArgs(argv: string[]): CliConfig {
  let rawUrl = 'http://localhost:3000';
  let clients = 50;
  let durationSec = 14;
  let reconnectPct = 20;
  let mode: 'steady' | 'churn' = 'churn';

  const positional: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith('--url=')) rawUrl = arg.slice(6).trim();
    else if (arg.startsWith('--clients=')) clients = Math.max(1, Math.min(500, Number(arg.slice(10)) || 50));
    else if (arg.startsWith('--duration=')) durationSec = Math.max(5, Math.min(120, Number(arg.slice(11)) || 14));
    else if (arg.startsWith('--reconnect-pct=')) reconnectPct = Math.max(0, Math.min(100, Number(arg.slice(16)) || 0));
    else if (arg.startsWith('--mode=')) mode = arg.slice(7).toLowerCase() === 'steady' ? 'steady' : 'churn';
    else if (!arg.startsWith('--')) positional.push(arg);
  }
  if (positional[0]) rawUrl = positional[0];
  if (positional[1]) clients = Math.max(1, Math.min(500, Number(positional[1]) || 50));

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    console.error(`[load-test] ERROR: Invalid URL "${rawUrl}". Use http://host:port or https://host.`);
    process.exit(1);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    console.error(`[load-test] ERROR: Unsupported protocol "${parsed.protocol}". Use http:// or https://.`);
    process.exit(1);
  }

  const baseUrl = rawUrl.replace(/\/$/, '');
  const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProto}//${parsed.host}/ws?matchId=demo`;
  if (mode === 'steady') reconnectPct = 0;

  return { baseUrl, wsUrl, clients, durationSec, reconnectPct, mode };
}

function pct(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

function stats(arr: number[]) {
  const s = [...arr].sort((a, b) => a - b);
  return {
    samples: s.length,
    p50: pct(s, 50),
    p95: pct(s, 95),
    p99: pct(s, 99),
    max: s.length ? Number(s[s.length - 1].toFixed(2)) : null,
  };
}

const cfg = parseArgs(process.argv.slice(2));
const isLocal = /localhost|127\.0\.0\.1/i.test(cfg.baseUrl);
const startedAt = new Date().toISOString();

console.log(`[load-test] Target: ${cfg.wsUrl} | clients=${cfg.clients} | duration=${cfg.durationSec}s | mode=${cfg.mode} | reconnect=${cfg.reconnectPct}%`);

// Pre-flight health probe
let healthStatus = 'unknown';
let healthPayload: Record<string, unknown> = {};
try {
  const hRes = await fetch(`${cfg.baseUrl}/api/health`);
  healthPayload = (await hRes.json().catch(() => ({}))) as Record<string, unknown>;
  healthStatus = `HTTP ${hRes.status} (${String(healthPayload.status || 'unknown')})`;
} catch (err) {
  console.error(`[load-test] ERROR: Cannot reach ${cfg.baseUrl}/api/health — ${(err as Error).message}`);
  process.exit(1);
}

interface ClientTracker {
  id: number;
  connected: boolean;
  disconnectedUnexpectedly: boolean;
  reconnectedAttempted: boolean;
  reconnectedOk: boolean;
  connectMs: number | null;
  rttSamples: number[];
  seenSeqs: number[];
  seenSet: Set<number>;
  duplicateCount: number;
  gapCount: number;
  lastSeq: number;
  errors: number;
  ws: WebSocket | null;
}

const trackers: ClientTracker[] = Array.from({ length: cfg.clients }, (_, id) => ({
  id,
  connected: false,
  disconnectedUnexpectedly: false,
  reconnectedAttempted: false,
  reconnectedOk: false,
  connectMs: null,
  rttSamples: [],
  seenSeqs: [],
  seenSet: new Set(),
  duplicateCount: 0,
  gapCount: 0,
  lastSeq: 0,
  errors: 0,
  ws: null,
}));

const ballFirstRecv = new Map<number, number>();
const ballSpreadSamples: number[] = [];
const clockDeltaSamples: number[] = [];
let totalErrors = 0;

function attachClient(t: ClientTracker, sinceSeq: number | null, isReconnect: boolean): Promise<void> {
  return new Promise((resolve) => {
    const startPerf = performance.now();
    const url = sinceSeq !== null ? `${cfg.wsUrl}&since=${sinceSeq}` : cfg.wsUrl;
    const ws = new WebSocket(url);
    t.ws = ws;
    let pingSentAt: number | null = null;
    let resolved = false;
    const done = () => {
      if (!resolved) {
        resolved = true;
        resolve();
      }
    };

    const connectTimer = setTimeout(() => {
      t.errors += 1;
      totalErrors += 1;
      done();
    }, 8000);

    ws.on('open', () => {
      clearTimeout(connectTimer);
      const elapsed = performance.now() - startPerf;
      if (isReconnect) {
        t.reconnectedOk = true;
      } else {
        t.connected = true;
        t.connectMs = elapsed;
      }
      pingSentAt = performance.now();
      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      done();
    });

    ws.on('message', (raw) => {
      const nowPerf = performance.now();
      const nowEpoch = Date.now();
      let msg: { type: string; seq?: number; serverTime?: number; replayed?: boolean };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        t.errors += 1;
        totalErrors += 1;
        return;
      }

      if (msg.type === 'pong' && pingSentAt !== null) {
        t.rttSamples.push(nowPerf - pingSentAt);
        pingSentAt = null;
        return;
      }

      if (msg.type === 'ball' && typeof msg.seq === 'number') {
        if (t.seenSet.has(msg.seq)) {
          t.duplicateCount += 1;
        } else {
          if (t.lastSeq > 0 && msg.seq > t.lastSeq + 1) {
            t.gapCount += msg.seq - t.lastSeq - 1;
          }
          t.seenSet.add(msg.seq);
          t.seenSeqs.push(msg.seq);
          if (msg.seq > t.lastSeq) t.lastSeq = msg.seq;
        }

        if (!msg.replayed) {
          if (!ballFirstRecv.has(msg.seq)) {
            ballFirstRecv.set(msg.seq, nowPerf);
          } else {
            ballSpreadSamples.push(nowPerf - ballFirstRecv.get(msg.seq)!);
          }
          if (isLocal && msg.serverTime) {
            clockDeltaSamples.push(Math.max(0, nowEpoch - msg.serverTime));
          }
        }
      }
    });

    ws.on('error', () => {
      t.errors += 1;
      totalErrors += 1;
      done();
    });

    ws.on('close', () => {
      if (!t.reconnectedAttempted && !shuttingDown && t.connected) {
        t.disconnectedUnexpectedly = true;
      }
    });
  });
}

let shuttingDown = false;
await Promise.all(trackers.map((t) => attachClient(t, null, false)));

// Trigger one periodic ping per client halfway through & run controlled reconnect churn if enabled
const churnCount = Math.round((cfg.clients * cfg.reconnectPct) / 100);
if (churnCount > 0) {
  await new Promise((r) => setTimeout(r, Math.min(3500, cfg.durationSec * 250)));
  const targets = trackers.filter((t) => t.connected).slice(0, churnCount);
  await Promise.all(
    targets.map(async (t) => {
      const savedCursor = t.lastSeq;
      t.reconnectedAttempted = true;
      t.ws?.terminate();
      await new Promise((r) => setTimeout(r, 1200 + Math.floor(Math.random() * 1800)));
      await attachClient(t, savedCursor, true);
    }),
  );
}

// Wait remainder of configured duration to gather live deliveries
const remainingMs = Math.max(2000, cfg.durationSec * 1000 - (performance.now() > 0 ? Math.min(cfg.durationSec * 500, 6000) : 0));
await new Promise((r) => setTimeout(r, remainingMs));

shuttingDown = true;
for (const t of trackers) {
  t.ws?.close();
}

// Optional server-side fan-out metric when ADMIN_TOKEN provided in env (never hardcoded!)
let serverFanoutMs: number | null = null;
if (process.env.ADMIN_TOKEN) {
  try {
    const mRes = await fetch(`${cfg.baseUrl}/api/metrics`, {
      headers: { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` },
    });
    if (mRes.ok) {
      const mData = (await mRes.json()) as { ws?: { lastBroadcastFanoutMs?: number } };
      serverFanoutMs = mData.ws?.lastBroadcastFanoutMs ?? null;
    }
  } catch {
    serverFanoutMs = null;
  }
}

const connectedCount = trackers.filter((t) => t.connected).length;
const unexpectedDrops = trackers.filter((t) => t.disconnectedUnexpectedly).length;
const reconnectAttempted = trackers.filter((t) => t.reconnectedAttempted).length;
const reconnectSucceeded = trackers.filter((t) => t.reconnectedOk).length;
const totalDuplicates = trackers.reduce((s, t) => s + t.duplicateCount, 0);
const totalGaps = trackers.reduce((s, t) => s + t.gapCount, 0);
const totalBallsReceived = trackers.reduce((s, t) => s + t.seenSeqs.length, 0);

const report = {
  environment: isLocal ? 'LOCAL' : 'PUBLIC_REMOTE',
  startedAt,
  finishedAt: new Date().toISOString(),
  target: cfg.wsUrl,
  healthCheck: healthStatus,
  config: cfg,
  methodology: {
    localElapsedTiming: 'performance.now() monotonic high-resolution clock',
    crossMachineCaveat: isLocal
      ? 'Clock delta is valid only because client & server share localhost clock.'
      : 'Clock delta omitted for cross-machine target; rely on Ping/Pong RTT and fan-out spread.',
    serverFanoutSource: serverFanoutMs !== null ? 'GET /api/metrics (ADMIN_TOKEN)' : 'Not queried (set ADMIN_TOKEN env var to include)',
  },
  summary: {
    connectionSuccessRatePct: Number(((connectedCount / cfg.clients) * 100).toFixed(2)),
    connectedClients: connectedCount,
    targetClients: cfg.clients,
    unexpectedDisconnects: unexpectedDrops,
    reconnectAttempted,
    reconnectSucceeded,
    reconnectSuccessRatePct: reconnectAttempted > 0 ? Number(((reconnectSucceeded / reconnectAttempted) * 100).toFixed(2)) : null,
    totalBallsReceived,
    sequenceGaps: totalGaps,
    duplicateEvents: totalDuplicates,
    totalErrors,
    errorRatePct: Number(((totalErrors / Math.max(1, cfg.clients + totalBallsReceived)) * 100).toFixed(3)),
    serverFanoutMs,
  },
  latenciesMs: {
    connectionEstablish: stats(trackers.map((t) => t.connectMs).filter((v): v is number => v !== null)),
    wsPingPongRtt: stats(trackers.flatMap((t) => t.rttSamples)),
    ballFanoutSpread: stats(ballSpreadSamples),
    sameHostClockDelta: isLocal ? stats(clockDeltaSamples) : null,
  },
};

const reportsDir = path.resolve(process.cwd(), 'reports');
fs.mkdirSync(reportsDir, { recursive: true });
const jsonPath = path.join(reportsDir, 'load-test-report.json');
const mdPath = path.join(reportsDir, 'load-test-report.md');

fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

const fmt = (s: ReturnType<typeof stats> | null) =>
  s && s.samples > 0 ? `${s.p50} / ${s.p95} / ${s.p99} ms (max ${s.max} ms, n=${s.samples})` : 'N/A';

const md = `# Load Test Report — Krikbuzz Live

- **Environment:** \`${report.environment}\`
- **Target:** \`${cfg.wsUrl}\`
- **Health Check:** ${healthStatus}
- **Timestamp:** ${startedAt} → ${report.finishedAt}
- **Config:** \`${cfg.clients}\` clients · \`${cfg.durationSec}s\` · mode \`${cfg.mode}\` · reconnect churn \`${cfg.reconnectPct}%\`

## Summary Metrics

| Metric | Value |
| --- | --- |
| Connection success rate | **${report.summary.connectionSuccessRatePct}%** (${connectedCount}/${cfg.clients}) |
| Unexpected disconnects | ${unexpectedDrops} |
| Reconnection success rate | ${report.summary.reconnectSuccessRatePct !== null ? `**${report.summary.reconnectSuccessRatePct}%** (${reconnectSucceeded}/${reconnectAttempted})` : 'N/A (0% churn)'} |
| Total balls received | ${totalBallsReceived} |
| Event sequence gaps | **${totalGaps}** |
| Duplicate event count | **${totalDuplicates}** |
| Errors / Error rate | ${totalErrors} (${report.summary.errorRatePct}%) |
| Server fan-out duration | ${serverFanoutMs !== null ? `${serverFanoutMs} ms` : 'N/A (pass ADMIN_TOKEN env var)'} |

## Latency Measurements (\`p50 / p95 / p99\`)

| Measurement | Result |
| --- | --- |
| Connection establishment | ${fmt(report.latenciesMs.connectionEstablish)} |
| WS Ping/Pong RTT (\`performance.now()\`) | ${fmt(report.latenciesMs.wsPingPongRtt)} |
| Ball fan-out delivery spread | ${fmt(report.latenciesMs.ballFanoutSpread)} |
| Same-host clock delta | ${report.latenciesMs.sameHostClockDelta ? fmt(report.latenciesMs.sameHostClockDelta) : 'Omitted (cross-machine target)'} |

## Methodology Notes

- ${report.methodology.localElapsedTiming}
- ${report.methodology.crossMachineCaveat}
- ${report.methodology.serverFanoutSource}
`;

fs.writeFileSync(mdPath, md, 'utf8');

console.log('────────────────────────────────────────────────────────────────');
console.log(`Environment       : ${report.environment}`);
console.log(`Connected         : ${connectedCount}/${cfg.clients} (${report.summary.connectionSuccessRatePct}%)`);
console.log(`Reconnect rate    : ${report.summary.reconnectSuccessRatePct !== null ? `${report.summary.reconnectSuccessRatePct}% (${reconnectSucceeded}/${reconnectAttempted})` : 'N/A'}`);
console.log(`Connect p50/95/99 : ${fmt(report.latenciesMs.connectionEstablish)}`);
console.log(`Ping RTT p50/95/99: ${fmt(report.latenciesMs.wsPingPongRtt)}`);
console.log(`Spread p50/95/99  : ${fmt(report.latenciesMs.ballFanoutSpread)}`);
console.log(`Gaps / Duplicates : ${totalGaps} / ${totalDuplicates}`);
console.log(`Errors            : ${totalErrors} (${report.summary.errorRatePct}%)`);
console.log(`Reports saved     : reports/load-test-report.json & .md`);
console.log('────────────────────────────────────────────────────────────────');

if (connectedCount < cfg.clients || totalDuplicates > 0 || totalGaps > 0) {
  process.exit(1);
}
