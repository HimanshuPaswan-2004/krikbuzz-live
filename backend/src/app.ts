import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { BUCKETS } from '../../shared/types.js';
import type { ChatMessage, MatchSummary, PredictionBucket } from '../../shared/types.js';
import { askTheMatch } from './ai/ask.js';
import { moderateChatMessage } from './ai/moderation.js';
import { getAiProviderStatus, getProviderChain } from './ai/provider.js';
import {
  type AuthedRequest,
  hashPassword,
  makeAuthMiddleware,
  signToken,
  verifyPassword,
} from './auth.js';
import { config } from './config.js';
import { computeMatchState } from './cricket/engine.js';
import type { BallSimulator, SimulateBallOverride } from './cricket/simulator.js';
import type { Database } from './db/types.js';
import { metrics } from './metrics.js';
import type { PushNotificationService } from './push.js';
import { SlidingWindowLimiter } from './rateLimit.js';
import type { MatchWsHub } from './ws/hub.js';

const asyncHandler =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };

export interface AppDeps {
  db: Database;
  hub: MatchWsHub;
  simulator: BallSimulator;
  push: PushNotificationService;
  startedAt: number;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createApp(deps: AppDeps) {
  const { db, hub, simulator, push, startedAt } = deps;
  const app = express();
  const { requireAuth, requireAdmin, optionalAuth } = makeAuthMiddleware((id) => db.getUserById(id));

  // M5 rate limit: 5 messages per 10 seconds per user
  const chatLimiter = new SlidingWindowLimiter(5, 10_000);
  // Protect /ask from spam while allowing generous live usage
  const askLimiter = new SlidingWindowLimiter(20, 60_000);

  app.use(
    cors({
      origin: config.clientOrigin === '*' ? true : config.clientOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '128kb' }));

  // Request latency telemetry (feeds /api/metrics & Admin System Health dashboard)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next();
      return;
    }
    const t0 = performance.now();
    res.on('finish', () => {
      metrics.recordApiRequest(performance.now() - t0, res.statusCode);
    });
    next();
  });

  // ────────────────────────── Health & Metrics ──────────────────────────
  app.get('/api/health', asyncHandler(async (_req: Request, res: Response) => {
    const dbPing = await db.ping();
    const demo = dbPing.ok ? await db.getMatch('demo') : null;
    const status = dbPing.ok ? 'ok' : 'degraded';
    res.status(dbPing.ok ? 200 : 503).json({
      status,
      instanceId: hub.instanceId,
      db: db.driver,
      dbConnected: dbPing.ok,
      dbLatencyMs: dbPing.latencyMs,
      redis: hub.redis.connected ? 'connected' : 'single-node',
      aiProvider: config.aiProvider,
      aiChain: getProviderChain(),
      connectedClients: hub.getConnectionCount(),
      demoMatchSeq: demo?.lastSeq ?? 0,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    });
  }));

  app.get('/api/metrics', requireAdmin, asyncHandler(async (_req: Request, res: Response) => {
    const dbPing = await db.ping();
    res.json({
      instanceId: hub.instanceId,
      db: db.driver,
      dbPing,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      memoryMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
      aiProviders: getAiProviderStatus(),
      ...metrics.snapshot(hub.getConnectionCount()),
    });
  }));

  // ────────────────────────── Auth (M1) ──────────────────────────
  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || '').trim();

      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (name.length < 2 || name.length > 40) {
        res.status(400).json({ error: 'Name must be between 2 and 40 characters.' });
        return;
      }

      const existing = await db.getUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      // SECURITY: Public signup ALWAYS receives `fan` role — ignores any client-supplied role.
      const created = await db.createUser({
        id: crypto.randomUUID(),
        email,
        name,
        role: 'fan',
        passwordHash: hashPassword(password),
      });

      const user = {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        createdAt: created.createdAt,
      };
      const token = signToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      const msg = (err as Error).message || '';
      if (/unique|duplicate|constraint/i.test(msg)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      console.error('[auth:signup]', err);
      res.status(500).json({ error: 'Could not create account.' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const stored = await db.getUserByEmail(email);
      if (!stored || !verifyPassword(password, stored.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user = {
        id: stored.id,
        email: stored.email,
        name: stored.name,
        role: stored.role,
        createdAt: stored.createdAt,
      };
      const token = signToken(user);
      res.json({ token, user });
    } catch (err) {
      console.error('[auth:login]', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // ────────────────────────── Matches & Balls (M2/M3) ──────────────────────────
  app.get('/api/matches', async (_req: Request, res: Response) => {
    const rows = await db.listMatches();
    const matches: MatchSummary[] = await Promise.all(
      rows.map(async (row) => {
        const cycleBalls = await db.getBallsForCycle(row.id, row.cycle);
        const computed = computeMatchState(row, cycleBalls);
        return { ...row, scoreboard: computed.scoreboard };
      }),
    );
    res.json({ matches });
  });

  app.get('/api/matches/:id', asyncHandler(async (req: Request, res: Response) => {
    const match = await db.getMatch(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const cycleBalls = await db.getBallsForCycle(match.id, match.cycle);
    const computed = computeMatchState(match, cycleBalls);
    const summaries = await db.getInningsSummaries(match.id, match.cycle);
    res.json({
      match: { ...match, scoreboard: computed.scoreboard },
      scoreboard: computed.scoreboard,
      momentum: computed.momentum,
      battingCard: computed.battingCard,
      bowlingCard: computed.bowlingCard,
      oversSummary: computed.oversSummary,
      fallOfWickets: computed.fallOfWickets,
      inningsTotals: computed.inningsTotals,
      inningsSummaries: summaries,
      recentBalls: cycleBalls.slice(-30).reverse(),
    });
  }));

  app.get('/api/matches/:id/players', asyncHandler(async (req: Request, res: Response) => {
    const match = await db.getMatch(String(req.params.id));
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const cycleBalls = await db.getBallsForCycle(match.id, match.cycle);
    const computed = computeMatchState(match, cycleBalls);
    res.json({
      matchId: match.id,
      cycle: match.cycle,
      batters: [...computed.battingCard[1], ...computed.battingCard[2]],
      bowlers: [...computed.bowlingCard[1], ...computed.bowlingCard[2]],
    });
  }));

  app.get('/api/matches/:id/balls', async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const sinceParam = req.query.since;
    const since = sinceParam !== undefined ? Number(sinceParam) : 0;
    if (!Number.isFinite(since) || since < 0) {
      res.status(400).json({ error: 'Query parameter `since` must be a non-negative integer.' });
      return;
    }
    const balls = await db.getBallsSince(matchId, Math.floor(since));
    res.json({ balls, lastSeq: match.lastSeq });
  });

  // ────────────────────────── Predictions & Leaderboard (M4) ──────────────────────────
  app.post('/api/matches/:id/predictions', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = String(req.body?.bucket || '') as PredictionBucket;

    if (innings !== 1 && innings !== 2) {
      res.status(400).json({ error: 'innings must be 1 or 2.' });
      return;
    }
    if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
      res.status(400).json({ error: `over must be an integer between 1 and ${match.maxOvers}.` });
      return;
    }
    if (!BUCKETS.includes(bucket)) {
      res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", or "11+".' });
      return;
    }

    const cycleBalls = await db.getBallsForCycle(matchId, match.cycle);
    const computed = computeMatchState(match, cycleBalls);

    // Locking check: an over locks as soon as its first delivery is bowled
    if (match.status === 'completed') {
      res.status(409).json({ error: 'Match cycle has completed. Wait for the next cycle to begin.' });
      return;
    }
    if (innings < match.currentInnings) {
      res.status(409).json({ error: `Innings ${innings} is already finished and locked.` });
      return;
    }
    if (innings === match.currentInnings && over < computed.scoreboard.nextPredictableOver) {
      res.status(409).json({
        error: `Over ${over} has already started and is locked. Next open over is ${computed.scoreboard.nextPredictableOver}.`,
        nextPredictableOver: computed.scoreboard.nextPredictableOver,
      });
      return;
    }

    try {
      const prediction = await db.createPrediction({
        id: crypto.randomUUID(),
        matchId,
        cycle: match.cycle,
        userId: req.user!.id,
        userName: req.user!.name,
        innings: innings as 1 | 2,
        over,
        bucket,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      const msg = (err as Error).message || '';
      if (/unique|constraint/i.test(msg)) {
        res.status(409).json({ error: `You already submitted a prediction for innings ${innings}, over ${over}.` });
        return;
      }
      console.error('[predictions:create]', err);
      res.status(500).json({ error: 'Failed to save prediction.' });
    }
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const predictions = await db.getUserPredictions(matchId, req.user!.id, match.cycle);
    res.json({ predictions });
  });

  app.get('/api/matches/:id/leaderboard', async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const leaderboard = await db.getLeaderboard(matchId);
    res.json({ leaderboard });
  });

  // ────────────────────────── Fan Chat (M5) ──────────────────────────
  app.get('/api/matches/:id/chat', async (req: Request, res: Response) => {
    const matchId = String(req.params.id);
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 50)));
    const messages = await db.getRecentChat(matchId, limit);
    res.json({ messages });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const text = String(req.body?.text || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Message text cannot be empty.' });
      return;
    }
    if (text.length > 280) {
      res.status(400).json({ error: 'Message must be 280 characters or fewer.' });
      return;
    }

    // 1) Enforce 5 messages per 10 seconds sliding window
    const rate = chatLimiter.check(`${matchId}:${req.user!.id}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
      res.status(429).json({
        error: 'Rate limit exceeded: max 5 messages per 10 seconds.',
        retryAfterMs: rate.retryAfterMs,
        remaining: 0,
      });
      return;
    }

    // 2) Hybrid AI moderation (blocks abuse with HTTP 422)
    const mod = await moderateChatMessage(text);
    if (!mod.allowed) {
      metrics.moderationBlocks += 1;
      await db.insertModerationLog({
        id: crypto.randomUUID(),
        matchId,
        userId: req.user!.id,
        userName: req.user!.name,
        text,
        reason: mod.reason || 'Blocked by moderation',
        method: mod.method,
        createdAt: new Date().toISOString(),
      });
      res.status(422).json({
        error: `Message blocked by AI moderator: ${mod.reason || 'inappropriate content'}.`,
        reason: mod.reason,
        moderated: true,
        method: mod.method,
      });
      return;
    }

    const message: ChatMessage = {
      id: crypto.randomUUID(),
      matchId,
      userId: req.user!.id,
      userName: req.user!.name,
      userRole: req.user!.role,
      text,
      createdAt: new Date().toISOString(),
    };
    await db.insertChatMessage(message);
    await hub.broadcast(matchId, { type: 'chat', matchId, message });

    res.status(201).json({
      message,
      rateLimit: { remaining: rate.remaining, limit: rate.limit, windowMs: rate.windowMs },
    });
  });

  // ────────────────────────── Ask the Match (M6b) ──────────────────────────
  app.post('/api/matches/:id/ask', optionalAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please provide a question.' });
      return;
    }
    if (question.length > 300) {
      res.status(400).json({ error: 'Question must be 300 characters or fewer.' });
      return;
    }

    const limiterKey = req.user?.id || req.ip || 'anon';
    const rl = askLimiter.check(limiterKey);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many AI questions. Please wait a moment.' });
      return;
    }

    const cycleBalls = await db.getBallsForCycle(matchId, match.cycle);
    const response = await askTheMatch(match, cycleBalls, question);
    res.json(response);
  });

  // ────────────────────────── Admin Endpoints (M1 RBAC) ──────────────────────────
  app.post('/api/matches/:id/simulate', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }

    const override: SimulateBallOverride | undefined =
      req.body && Object.keys(req.body).length > 0 ? (req.body as SimulateBallOverride) : undefined;
    const result = await simulator.simulateOneBall(matchId, override);
    if (!result) {
      res.status(409).json({ error: 'Simulator busy processing previous ball. Retry shortly.' });
      return;
    }
    res.status(201).json({
      ball: result.ball,
      scoreboard: result.scoreboard,
      status: result.match.status,
    });
  });

  app.post('/api/matches/:id/simulator/toggle', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const running = Boolean(req.body?.running);
    await db.updateMatchState(matchId, { simulatorRunning: running });
    hub.updateMatchMeta(matchId, { simulatorRunning: running });
    res.json({ matchId, simulatorRunning: running });
  });

  app.post('/api/matches/:id/reset', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.id);
    const match = await db.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const resetMatch = await simulator.startNewCycle(match);
    res.json({ match: resetMatch });
  });

  app.get('/api/matches/:id/moderation-logs', requireAdmin, async (req: AuthedRequest, res: Response) => {
    const logs = await db.getModerationLogs(String(req.params.id), 30);
    res.json({ logs });
  });

  // ────────────────────────── Web Push (Bonus) ──────────────────────────
  app.get('/api/push/public-key', (_req: Request, res: Response) => {
    res.json({ enabled: push.enabled, publicKey: push.publicKey });
  });

  app.post('/api/push/subscribe', optionalAuth, async (req: AuthedRequest, res: Response) => {
    const sub = req.body?.subscription;
    const matchId = String(req.body?.matchId || 'demo');
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      res.status(400).json({ error: 'Invalid PushSubscription object.' });
      return;
    }
    await db.savePushSubscription({
      endpoint: String(sub.endpoint),
      p256dh: String(sub.keys.p256dh),
      auth: String(sub.keys.auth),
      userId: req.user?.id || null,
      matchId,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ ok: true });
  });

  app.delete('/api/push/subscribe', async (req: Request, res: Response) => {
    const endpoint = String(req.body?.endpoint || '');
    if (endpoint) await db.deletePushSubscription(endpoint);
    res.json({ ok: true });
  });

  // ────────────────────────── Static Frontend SPA ──────────────────────────
  const frontendDist = path.resolve(process.cwd(), 'dist', 'frontend');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Fallback 404 for unknown API paths
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server:error]', err.message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
