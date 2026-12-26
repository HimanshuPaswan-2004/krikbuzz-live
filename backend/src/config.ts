import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';

export type AiProviderName = 'gemini' | 'groq' | 'openrouter' | 'none';

function normalizeProviderName(value: string | undefined, fallback: AiProviderName): AiProviderName {
  const clean = (value || '').toLowerCase().trim();
  if (clean === 'gemini' || clean === 'groq' || clean === 'openrouter' || clean === 'none') {
    return clean;
  }
  return fallback;
}

function resolveAiProvider(): AiProviderName {
  const explicit = normalizeProviderName(process.env.AI_PROVIDER, 'gemini');
  if (explicit === 'none') return 'none';
  if (explicit === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (explicit === 'groq' && process.env.GROQ_API_KEY) return 'groq';
  if (explicit === 'openrouter' && process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return 'none';
}

function resolveFallbackProvider(primary: AiProviderName): AiProviderName {
  const explicit = normalizeProviderName(process.env.AI_FALLBACK_PROVIDER, 'groq');
  if (explicit === 'none' || explicit === primary) return 'none';
  return explicit;
}

const resolvedPrimary = resolveAiProvider();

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
  aiProvider: resolvedPrimary,
  aiFallbackProvider: resolveFallbackProvider(resolvedPrimary),
  aiMaxRetries: Math.max(0, Math.min(2, Number(process.env.AI_MAX_RETRIES ?? 1))),
  aiCacheTtlSeconds: Math.max(10, Math.min(3600, Number(process.env.AI_CACHE_TTL_SECONDS || 300))),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  geminiRpmLimit: Math.max(1, Number(process.env.GEMINI_RPM_LIMIT || 5)),
  geminiRpdLimit: Math.max(1, Number(process.env.GEMINI_RPD_LIMIT || 100)),
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
  groqRpmLimit: Math.max(1, Number(process.env.GROQ_RPM_LIMIT || 12)),
  groqRpdLimit: Math.max(1, Number(process.env.GROQ_RPD_LIMIT || 250)),
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
};
