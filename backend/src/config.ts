import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

export type AiProviderName = 'gemini' | 'groq' | 'openrouter' | 'none';

function resolveAiProvider(): AiProviderName {
  const explicit = (process.env.AI_PROVIDER || '').toLowerCase().trim();
  if (explicit === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (explicit === 'groq' && process.env.GROQ_API_KEY) return 'groq';
  if (explicit === 'openrouter' && process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (explicit === 'none') return 'none';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return 'none';
}

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  instanceId: process.env.INSTANCE_ID || `node-${crypto.randomBytes(2).toString('hex')}`,
  clientOrigin: process.env.CLIENT_ORIGIN || '*',
  jwtSecret:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === 'production'
      ? crypto.randomBytes(32).toString('hex')
      : 'krikbuzz-dev-secret-change-in-production'),
  jwtExpiresInSeconds: 60 * 60 * 24 * 7, // 7 days
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@Krikbuzz2026',
  adminName: process.env.ADMIN_NAME || 'Match Referee',
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data', 'krikbuzz.db'),
  redisUrl: process.env.REDIS_URL || '',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 2600)),
  simulatorAutoStart: process.env.SIMULATOR_AUTO_START !== 'false',
  demoMaxOvers: Math.max(2, Math.min(20, Number(process.env.DEMO_MAX_OVERS || 10))),
  aiProvider: resolveAiProvider(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
};
