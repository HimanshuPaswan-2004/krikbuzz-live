import { config, type AiProviderName } from '../config.js';
import { metrics } from '../metrics.js';

export interface LlmOptions {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  purpose?: 'commentary' | 'ask' | 'summary' | 'moderation';
}

export interface LlmCallResult {
  text: string;
  provider: Exclude<AiProviderName, 'none'> | 'simulated';
  model: string;
  latencyMs: number;
  fellBack: boolean;
}

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface ProviderHealthStatus {
  provider: Exclude<AiProviderName, 'none'>;
  model: string;
  configured: boolean;
  circuitState: CircuitState;
  cooldownRemainingMs: number;
  lastStatus: string;
  lastLatencyMs: number;
  avgLatencyMs: number;
  requestCount: number;
  successCount: number;
  failureCount: number;
  quotaExhaustionCount: number;
  authFailureCount: number;
  fallbackCount: number;
  probeInFlight: boolean;
  budget: {
    rpmLimit: number;
    rpdLimit: number;
    rpmUsed: number;
    rpdUsed: number;
    exhausted: boolean;
    blockedCount: number;
  };
}

interface ProviderRuntime {
  circuitState: CircuitState;
  cooldownUntil: number;
  lastStatus: string;
  lastLatencyMs: number;
  totalLatencyMs: number;
  latencySamples: number;
  requestCount: number;
  successCount: number;
  failureCount: number;
  quotaExhaustionCount: number;
  authFailureCount: number;
  fallbackCount: number;
  budgetBlockedCount: number;
  probeInFlight: boolean;
  rpmTimestamps: number[];
  rpdTimestamps: number[];
  lastWarnAt: number;
}

type ConcreteProvider = Exclude<AiProviderName, 'none'>;

function emptyRuntime(): ProviderRuntime {
  return {
    circuitState: 'closed',
    cooldownUntil: 0,
    lastStatus: 'idle',
    lastLatencyMs: 0,
    totalLatencyMs: 0,
    latencySamples: 0,
    requestCount: 0,
    successCount: 0,
    failureCount: 0,
    quotaExhaustionCount: 0,
    authFailureCount: 0,
    fallbackCount: 0,
    budgetBlockedCount: 0,
    probeInFlight: false,
    rpmTimestamps: [],
    rpdTimestamps: [],
    lastWarnAt: 0,
  };
}

const runtime: Record<ConcreteProvider, ProviderRuntime> = {
  gemini: emptyRuntime(),
  groq: emptyRuntime(),
  openrouter: emptyRuntime(),
};

export type LlmOverrideFn = (opts: LlmOptions) => Promise<string | null>;
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

let testOverride: LlmOverrideFn | null = null;
let testFetchOverride: FetchLike | null = null;
let testChainOverride: {
  providers?: ConcreteProvider[];
  apiKeys?: Partial<Record<ConcreteProvider, string>>;
  models?: Partial<Record<ConcreteProvider, string>>;
  budgets?: Partial<Record<ConcreteProvider, { rpm: number; rpd: number }>>;
  maxRetries?: number;
} | null = null;
let testNowOverride: (() => number) | null = null;

const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 86_400_000;

function nowMs(): number {
  return testNowOverride ? testNowOverride() : Date.now();
}

function getProviderBudgetLimits(provider: ConcreteProvider): { rpm: number; rpd: number } {
  const override = testChainOverride?.budgets?.[provider];
  if (override) return override;
  if (provider === 'gemini') {
    return { rpm: config.geminiRpmLimit, rpd: config.geminiRpdLimit };
  }
  if (provider === 'groq') {
    return { rpm: config.groqRpmLimit, rpd: config.groqRpdLimit };
  }
  return { rpm: 10, rpd: 200 };
}

function pruneBudgetWindows(st: ProviderRuntime, now: number): void {
  const rpmCutoff = now - ONE_MINUTE_MS;
  while (st.rpmTimestamps.length > 0 && st.rpmTimestamps[0] <= rpmCutoff) {
    st.rpmTimestamps.shift();
  }
  const rpdCutoff = now - ONE_DAY_MS;
  while (st.rpdTimestamps.length > 0 && st.rpdTimestamps[0] <= rpdCutoff) {
    st.rpdTimestamps.shift();
  }
}

function isBudgetExhausted(provider: ConcreteProvider): boolean {
  const st = runtime[provider];
  pruneBudgetWindows(st, nowMs());
  const limits = getProviderBudgetLimits(provider);
  return st.rpmTimestamps.length >= limits.rpm || st.rpdTimestamps.length >= limits.rpd;
}

function recordOutboundRequest(provider: ConcreteProvider): void {
  const st = runtime[provider];
  const now = nowMs();
  pruneBudgetWindows(st, now);
  st.requestCount += 1;
  st.rpmTimestamps.push(now);
  st.rpdTimestamps.push(now);
  if (provider === 'gemini') metrics.geminiRequests += 1;
  else if (provider === 'groq') metrics.groqRequests += 1;
}

/**
 * Simple override for unit/judgment tests that want to return a mocked string
 * or `null` directly without exercising HTTP status handling.
 */
export function setLlmOverrideForTests(fn: LlmOverrideFn | null): void {
  testOverride = fn;
}

/**
 * Lower-level test hook that exercises the FULL production provider chain,
 * Retry-After parsing, circuit breaker, and Gemini -> Groq -> deterministic
 * fallback logic against simulated HTTP responses without touching real APIs.
 */
export function setLlmChainTestHooks(hooks: {
  fetchFn?: FetchLike | null;
  providers?: ConcreteProvider[];
  apiKeys?: Partial<Record<ConcreteProvider, string>>;
  models?: Partial<Record<ConcreteProvider, string>>;
  budgets?: Partial<Record<ConcreteProvider, { rpm: number; rpd: number }>>;
  maxRetries?: number;
  nowFn?: (() => number) | null;
} | null): void {
  if (!hooks) {
    testFetchOverride = null;
    testChainOverride = null;
    testNowOverride = null;
    return;
  }
  if ('fetchFn' in hooks) testFetchOverride = hooks.fetchFn ?? null;
  if ('nowFn' in hooks) testNowOverride = hooks.nowFn ?? null;
  testChainOverride = {
    providers: hooks.providers,
    apiKeys: hooks.apiKeys,
    models: hooks.models,
    budgets: hooks.budgets,
    maxRetries: hooks.maxRetries,
  };
}

export function resetProviderStateForTests(): void {
  runtime.gemini = emptyRuntime();
  runtime.groq = emptyRuntime();
  runtime.openrouter = emptyRuntime();
}

function getProviderApiKey(provider: ConcreteProvider): string {
  if (testChainOverride?.apiKeys && provider in testChainOverride.apiKeys) {
    return testChainOverride.apiKeys[provider] || '';
  }
  if (provider === 'gemini') return config.geminiApiKey;
  if (provider === 'groq') return config.groqApiKey;
  return config.openrouterApiKey;
}

export function getProviderModel(provider: ConcreteProvider): string {
  if (testChainOverride?.models?.[provider]) {
    return testChainOverride.models[provider]!;
  }
  if (provider === 'gemini') return config.geminiModel;
  if (provider === 'groq') return config.groqModel;
  return config.openrouterModel;
}

export function getActiveLlmModel(): string {
  if (config.aiProvider === 'none') return 'deterministic-fallback';
  return getProviderModel(config.aiProvider);
}

export function getProviderChain(): ConcreteProvider[] {
  if (testChainOverride?.providers) {
    return testChainOverride.providers;
  }
  const chain: ConcreteProvider[] = [];
  const pushUnique = (p: AiProviderName) => {
    if (p !== 'none' && !chain.includes(p)) chain.push(p);
  };
  pushUnique(config.aiProvider);
  pushUnique(config.aiFallbackProvider);
  // Zero-cost chain safety: if only Groq is configured and primary wasn't Groq, ensure it's tried.
  if (!chain.includes('groq') && config.groqApiKey && config.aiProvider !== 'none') {
    pushUnique('groq');
  }
  return chain;
}

function warnRateLimited(provider: ConcreteProvider, message: string): void {
  const st = runtime[provider];
  const now = nowMs();
  if (testFetchOverride || now - st.lastWarnAt > 30_000) {
    st.lastWarnAt = now;
    console.warn(`[ai:${provider}] ${message}`);
  }
}

function recordLatency(st: ProviderRuntime, latencyMs: number): void {
  const rounded = Math.max(0, Math.round(latencyMs));
  st.lastLatencyMs = rounded;
  st.totalLatencyMs += rounded;
  st.latencySamples += 1;
}

function logCircuitEvent(
  provider: ConcreteProvider,
  event: 'transition' | 'probe_started' | 'probe_succeeded' | 'probe_failed',
  prevState: CircuitState,
  nextState: CircuitState,
  reason: string,
  cooldownMs = 0,
): void {
  const ts = new Date(nowMs()).toISOString();
  const cooldownSec = Math.round(Math.max(0, cooldownMs) / 1000);
  console.info(
    `[ai:circuit] ts=${ts} provider=${provider} event=${event} from=${prevState} to=${nextState} reason=${reason} cooldown=${cooldownSec}s`,
  );
}

function getCircuitState(provider: ConcreteProvider): CircuitState {
  const st = runtime[provider];
  if (st.circuitState === 'open' && nowMs() >= st.cooldownUntil) {
    st.circuitState = 'half-open';
    logCircuitEvent(provider, 'transition', 'open', 'half-open', 'cooldown_elapsed', 0);
  }
  return st.circuitState;
}

function tripCircuit(provider: ConcreteProvider, cooldownMs: number, statusLabel: string): void {
  const st = runtime[provider];
  const prevState = st.circuitState;
  st.circuitState = 'open';
  st.cooldownUntil = nowMs() + cooldownMs;
  st.lastStatus = statusLabel;
  if (prevState !== 'open') {
    logCircuitEvent(provider, 'transition', prevState, 'open', statusLabel, cooldownMs);
  }
}

function parseRetryAfterMs(headerValue: string | null, bodyText: string, defaultMs: number): number {
  if (headerValue) {
    const trimmed = headerValue.trim();
    const numericSec = Number(trimmed);
    if (Number.isFinite(numericSec) && numericSec > 0) {
      return Math.min(600_000, Math.max(5_000, Math.round(numericSec * 1000)));
    }
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      const delta = parsedDate - nowMs();
      if (delta > 0) return Math.min(600_000, Math.max(5_000, delta));
    }
  }
  // Google Gemini error JSON often includes "retryDelay": "32s" or "12.5s"
  const retryDelayMatch = bodyText.match(/"retryDelay"\s*:\s*"([0-9.]+)s"/i);
  if (retryDelayMatch) {
    const sec = Number(retryDelayMatch[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(600_000, Math.max(5_000, Math.round(sec * 1000)));
    }
  }
  return defaultMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function invokeSingleProvider(
  provider: ConcreteProvider,
  apiKey: string,
  model: string,
  opts: LlmOptions,
): Promise<{ text: string | null; latencyMs: number; retryable: boolean; statusLabel: string }> {
  const fetchFn: FetchLike = testFetchOverride ?? fetch;
  const maxTokens = opts.maxTokens ?? 160;
  const temperature = opts.temperature ?? 0.2;
  const timeoutMs = opts.timeoutMs ?? 4500;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = performance.now();
  const st = runtime[provider];
  recordOutboundRequest(provider);

  try {
    let res: Response;
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      res = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts: [{ text: opts.user }] }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature,
          },
        }),
      });
    } else {
      const url =
        provider === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
      const isReasoningModel = provider === 'groq' && /gpt-oss|qwen3/i.test(model);
      const effectiveMaxTokens = isReasoningModel ? Math.max(256, maxTokens) : maxTokens;
      const payload: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: opts.system },
          { role: 'user', content: opts.user },
        ],
        max_tokens: effectiveMaxTokens,
        temperature,
      };
      if (isReasoningModel) {
        payload.reasoning_effort = 'low';
      }
      res = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });
    }

    const latencyMs = performance.now() - t0;
    recordLatency(st, latencyMs);

    if (!res.ok) {
      st.failureCount += 1;
      const bodyText = await res.text().catch(() => '');
      const retryHeader = res.headers?.get?.('retry-after') ?? null;

      if (res.status === 429) {
        st.quotaExhaustionCount += 1;
        metrics.quotaExhaustions += 1;
        const cooldownMs = parseRetryAfterMs(retryHeader, bodyText, 60_000);
        tripCircuit(provider, cooldownMs, `http_429_quota`);
        return { text: null, latencyMs, retryable: false, statusLabel: 'http_429' };
      }

      if (res.status === 401 || res.status === 403) {
        st.authFailureCount += 1;
        // Invalid credentials: NEVER retry in a loop — cool down for 10 minutes.
        tripCircuit(provider, 600_000, `http_${res.status}_auth`);
        return { text: null, latencyMs, retryable: false, statusLabel: `http_${res.status}` };
      }

      if (res.status === 404) {
        tripCircuit(provider, 300_000, 'http_404_model_unavailable');
        return { text: null, latencyMs, retryable: false, statusLabel: 'http_404' };
      }

      if (res.status >= 500) {
        st.lastStatus = `http_${res.status}`;
        warnRateLimited(provider, `HTTP ${res.status} on model ${model} (${Math.round(latencyMs)}ms)`);
        return { text: null, latencyMs, retryable: true, statusLabel: `http_${res.status}` };
      }

      st.lastStatus = `http_${res.status}`;
      warnRateLimited(provider, `HTTP ${res.status} on model ${model} (${Math.round(latencyMs)}ms)`);
      return { text: null, latencyMs, retryable: false, statusLabel: `http_${res.status}` };
    }

    let text: string | null = null;
    if (provider === 'gemini') {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    } else {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      text = data.choices?.[0]?.message?.content?.trim() || null;
    }

    if (!text) {
      st.failureCount += 1;
      st.lastStatus = 'empty_response';
      return { text: null, latencyMs, retryable: false, statusLabel: 'empty_response' };
    }

    st.successCount += 1;
    const prevState = st.circuitState;
    st.circuitState = 'closed';
    st.cooldownUntil = 0;
    st.lastStatus = 'http_200';
    if (prevState !== 'closed') {
      logCircuitEvent(provider, 'transition', prevState, 'closed', 'http_200', 0);
    }
    return { text, latencyMs, retryable: false, statusLabel: 'http_200' };
  } catch (err) {
    const latencyMs = performance.now() - t0;
    recordLatency(st, latencyMs);
    st.failureCount += 1;
    const isAbort = (err as Error)?.name === 'AbortError' || /timeout|abort/i.test((err as Error)?.message || '');
    const label = isAbort ? 'timeout' : 'network_error';
    st.lastStatus = label;
    warnRateLimited(provider, `${label} on model ${model} (${Math.round(latencyMs)}ms)`);
    return { text: null, latencyMs, retryable: !isAbort, statusLabel: label };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes the zero-cost multi-provider chain:
 *   Gemini 3.8 Flash -> Groq GPT-OSS 20B -> deterministic fallback (null)
 * Never logs or exposes API keys, prompts, or raw provider bodies.
 */
export async function callLlmDetailed(opts: LlmOptions): Promise<LlmCallResult | null> {
  if (testOverride) {
    const t0 = performance.now();
    const text = await testOverride(opts);
    if (!text) return null;
    return {
      text,
      provider: 'simulated',
      model: 'simulated-override',
      latencyMs: Math.round(performance.now() - t0),
      fellBack: false,
    };
  }

  const chain = getProviderChain();
  if (chain.length === 0) return null;

  const maxRetries = testChainOverride?.maxRetries ?? config.aiMaxRetries;
  let fellBack = false;

  for (let i = 0; i < chain.length; i += 1) {
    const provider = chain[i];
    const apiKey = getProviderApiKey(provider);
    if (!apiKey) {
      if (i === 0) fellBack = true;
      continue;
    }

    const st = runtime[provider];
    const circuit = getCircuitState(provider);
    if (circuit === 'open') {
      st.fallbackCount += 1;
      metrics.providerFallbacks += 1;
      fellBack = true;
      continue;
    }

    // Stop optional background AI requests (commentary, summary) when local rolling
    // RPM/RPD budget is exhausted so free-tier quota is preserved for user queries.
    const isOptionalRequest = opts.purpose === 'commentary' || opts.purpose === 'summary';
    if (isOptionalRequest && isBudgetExhausted(provider)) {
      st.budgetBlockedCount += 1;
      st.fallbackCount += 1;
      metrics.budgetBlocked += 1;
      metrics.providerFallbacks += 1;
      fellBack = true;
      warnRateLimited(provider, `local_budget_exhausted purpose=${opts.purpose} — skipping outbound request`);
      continue;
    }

    // Single-flight HALF_OPEN recovery probe lock (atomic check-and-set before any await):
    // exactly ONE request probes the recovering provider; concurrent requests fall through immediately.
    let isHalfOpenProbe = false;
    if (circuit === 'half-open') {
      if (st.probeInFlight) {
        st.fallbackCount += 1;
        metrics.providerFallbacks += 1;
        fellBack = true;
        continue;
      }
      st.probeInFlight = true;
      isHalfOpenProbe = true;
      logCircuitEvent(provider, 'probe_started', 'half-open', 'half-open', 'cooldown_elapsed', 0);
    }

    const model = getProviderModel(provider);
    let result: { text: string | null; latencyMs: number; retryable: boolean; statusLabel: string } | null = null;
    try {
      result = await invokeSingleProvider(provider, apiKey, model, opts);

      if (result.text) {
        if (isHalfOpenProbe) {
          logCircuitEvent(provider, 'probe_succeeded', 'half-open', 'closed', 'http_200', 0);
        }
        if (!testFetchOverride && !testOverride) {
          console.info(
            `[ai:telemetry] provider=${provider} model=${model} status=http_200 latencyMs=${Math.round(result.latencyMs)} fallback=${fellBack} fallbacks=${metrics.providerFallbacks} cacheHits=${metrics.askCacheHits} quotaHits=${metrics.quotaExhaustions} circuit=${st.circuitState}`,
          );
        }
        return {
          text: result.text,
          provider,
          model,
          latencyMs: Math.round(result.latencyMs),
          fellBack,
        };
      }

      // Bounded retries ONLY for transient 5xx / network errors (never 429, 401/403, or HALF_OPEN probes!)
      if (!isHalfOpenProbe) {
        let retryCount = 0;
        while (result.retryable && retryCount < maxRetries) {
          retryCount += 1;
          if (!testFetchOverride) {
            await sleep(180 * retryCount);
          }
          result = await invokeSingleProvider(provider, apiKey, model, opts);
          if (result.text) {
            return {
              text: result.text,
              provider,
              model,
              latencyMs: Math.round(result.latencyMs),
              fellBack,
            };
          }
        }
      }

      // Trip cooldown after persistent transient failure (or any failed HALF_OPEN probe)
      if (isHalfOpenProbe) {
        if (st.circuitState !== 'open') {
          tripCircuit(provider, 30_000, result.statusLabel);
        }
        const cooldownLeft = Math.max(0, st.cooldownUntil - nowMs());
        logCircuitEvent(provider, 'probe_failed', 'half-open', 'open', result.statusLabel, cooldownLeft);
      } else if (result.retryable || result.statusLabel === 'timeout') {
        tripCircuit(provider, 30_000, result.statusLabel);
      }
    } catch (err) {
      // Defensive guard: never leave HALF_OPEN probe lock stuck on unexpected errors
      if (isHalfOpenProbe && st.circuitState !== 'open') {
        tripCircuit(provider, 30_000, 'unexpected_error');
        const cooldownLeft = Math.max(0, st.cooldownUntil - nowMs());
        logCircuitEvent(provider, 'probe_failed', 'half-open', 'open', 'unexpected_error', cooldownLeft);
      }
      throw err;
    } finally {
      if (isHalfOpenProbe) {
        st.probeInFlight = false;
      }
    }

    // Record fallback before trying the next provider in the chain
    st.fallbackCount += 1;
    metrics.providerFallbacks += 1;
    fellBack = true;
  }

  return null;
}

export async function callLlm(opts: LlmOptions): Promise<string | null> {
  const res = await callLlmDetailed(opts);
  return res ? res.text : null;
}

/**
 * Returns sanitized provider health & circuit breaker status.
 * ZERO API keys, headers, prompts, or secrets are ever included.
 */
export function getAiProviderStatus(): {
  chain: ConcreteProvider[];
  maxRetries: number;
  cacheTtlSeconds: number;
  providers: ProviderHealthStatus[];
} {
  const all: ConcreteProvider[] = ['gemini', 'groq'];
  if (config.openrouterApiKey || config.aiProvider === 'openrouter') {
    all.push('openrouter');
  }
  const now = nowMs();
  const providers: ProviderHealthStatus[] = all.map((p) => {
    const st = runtime[p];
    pruneBudgetWindows(st, now);
    const limits = getProviderBudgetLimits(p);
    const circuit = getCircuitState(p);
    const rpmUsed = st.rpmTimestamps.length;
    const rpdUsed = st.rpdTimestamps.length;
    return {
      provider: p,
      model: getProviderModel(p),
      configured: Boolean(getProviderApiKey(p)),
      circuitState: circuit,
      cooldownRemainingMs: circuit === 'open' ? Math.max(0, st.cooldownUntil - now) : 0,
      lastStatus: st.lastStatus,
      lastLatencyMs: st.lastLatencyMs,
      avgLatencyMs: st.latencySamples > 0 ? Math.round(st.totalLatencyMs / st.latencySamples) : 0,
      requestCount: st.requestCount,
      successCount: st.successCount,
      failureCount: st.failureCount,
      quotaExhaustionCount: st.quotaExhaustionCount,
      authFailureCount: st.authFailureCount,
      fallbackCount: st.fallbackCount,
      probeInFlight: st.probeInFlight,
      budget: {
        rpmLimit: limits.rpm,
        rpdLimit: limits.rpd,
        rpmUsed,
        rpdUsed,
        exhausted: rpmUsed >= limits.rpm || rpdUsed >= limits.rpd,
        blockedCount: st.budgetBlockedCount,
      },
    };
  });
  return {
    chain: getProviderChain(),
    maxRetries: config.aiMaxRetries,
    cacheTtlSeconds: config.aiCacheTtlSeconds,
    providers,
  };
}
