import crypto from 'node:crypto';
import http from 'node:http';
import { createApp } from './app.js';
import { generateBallCommentary } from './ai/commentary.js';
import { generateInningsSummary } from './ai/summary.js';
import { getProviderChain } from './ai/provider.js';
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { BallSimulator } from './cricket/simulator.js';
import { createDatabase } from './db/index.js';
import { metrics } from './metrics.js';
import { PushNotificationService } from './push.js';
import { MatchWsHub } from './ws/hub.js';

export interface ServerInstance {
  httpServer: http.Server;
  db: ReturnType<typeof createDatabase>;
  hub: MatchWsHub;
  simulator: BallSimulator;
  close(): Promise<void>;
}

export async function startServer(options?: {
  port?: number;
  sqlitePath?: string;
  databaseUrl?: string;
  autoStartSimulator?: boolean;
  simulatorIntervalMs?: number;
}): Promise<ServerInstance> {
  const startedAt = Date.now();
  let closing = false;
  const db = createDatabase(options?.databaseUrl ?? config.databaseUrl, options?.sqlitePath ?? config.sqlitePath);
  await db.init();

  // Ensure seeded admin user exists (cannot be created via public signup)
  const existingAdmin = await db.getUserByEmail(config.adminEmail);
  if (!existingAdmin) {
    await db.createUser({
      id: crypto.randomUUID(),
      email: config.adminEmail,
      name: config.adminName,
      role: 'admin',
      passwordHash: hashPassword(config.adminPassword),
    });
  }

  const push = new PushNotificationService(db);
  const httpServer = http.createServer();
  const hub = new MatchWsHub(httpServer, db, config.instanceId);
  await hub.initRedis();

  const simulator = new BallSimulator(
    db,
    {
      async onBall(ball, scoreboard, matchStatus) {
        // 1) Broadcast ball IMMEDIATELY (sub-second fan-out!)
        await hub.broadcast(ball.matchId, {
          type: 'ball',
          seq: ball.seq,
          matchId: ball.matchId,
          ball,
          scoreboard,
          matchStatus,
          serverTime: Date.now(),
        });

        // 2) Fire-and-forget selective AI commentary (M6a: NEVER blocks live feed)
        void generateBallCommentary(ball, scoreboard)
          .then(async ({ commentary, source, meta }) => {
            if (closing) return;
            if (source === 'llm') metrics.commentaryLlm += 1;
            else metrics.commentaryFallback += 1;
            await db.updateBallCommentary(ball.matchId, ball.seq, commentary, source);
            if (closing) return;
            await hub.broadcast(ball.matchId, {
              type: 'commentary',
              matchId: ball.matchId,
              seq: ball.seq,
              commentary,
              source,
              meta,
            });
          })
          .catch((err) => {
            if (!closing) console.error('[ai:commentary]', (err as Error).message);
          });

        // 3) Fire-and-forget Web Push on wickets (Bonus)
        if (ball.isWicket) {
          void push.notifyWicket(ball, scoreboard).catch(() => undefined);
        }
      },

      async onOverScored(payload) {
        await hub.broadcast(payload.matchId, {
          type: 'prediction_scored',
          ...payload,
        });
      },

      async onInningsEnd({ match, innings, ballsInInnings }) {
        try {
          const allCycleBalls = await db.getBallsForCycle(match.id, match.cycle);
          const summary = await generateInningsSummary(match, innings, ballsInInnings, allCycleBalls);
          await db.saveInningsSummary(summary);
          await hub.broadcast(match.id, {
            type: 'innings_summary',
            matchId: match.id,
            summary,
          });
          return summary;
        } catch (err) {
          console.error('[ai:summary]', (err as Error).message);
          return null;
        }
      },

      async onInningsStart(match, scoreboard) {
        hub.updateMatchMeta(match.id, {
          status: match.status,
          currentInnings: match.currentInnings,
          target: match.target,
          scoreboard,
        });
        await hub.broadcast(match.id, {
          type: 'snapshot',
          match: { ...match, scoreboard },
          lastSeq: match.lastSeq,
          instanceId: hub.instanceId,
          serverTime: Date.now(),
        });
      },

      async onMatchCycleReset(match, scoreboard, previousResult) {
        await hub.broadcast(match.id, {
          type: 'match_cycle',
          matchId: match.id,
          cycle: match.cycle,
          lastSeq: match.lastSeq,
          scoreboard,
          resultText: previousResult,
        });
      },
    },
    options?.simulatorIntervalMs ?? config.simulatorIntervalMs,
  );

  await simulator.ensureDemoMatch();

  const app = createApp({ db, hub, simulator, push, startedAt });
  httpServer.on('request', app);

  const port = options?.port ?? config.port;
  await new Promise<void>((resolve) => {
    httpServer.listen(port, () => resolve());
  });

  if (options?.autoStartSimulator ?? config.simulatorAutoStart) {
    simulator.start();
  }

  return {
    httpServer,
    db,
    hub,
    simulator,
    async close() {
      closing = true;
      simulator.stop();
      await hub.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      await db.close();
    },
  };
}

// Run when invoked directly (not imported by tests)
const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isEntrypoint) {
  startServer()
    .then((inst) => {
      const addr = inst.httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : config.port;
      console.log(
        `[krikbuzz-live] Ready on http://localhost:${port} | db=${inst.db.driver} | redis=${inst.hub.redis.connected ? 'on' : 'off'} | ai=${getProviderChain().join('->') || 'deterministic'} | instance=${config.instanceId}`,
      );
      const shutdown = async () => {
        console.log('\n[krikbuzz-live] Shutting down gracefully...');
        await inst.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('[krikbuzz-live] Fatal boot error:', err);
      process.exit(1);
    });
}
