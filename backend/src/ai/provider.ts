import { config } from '../config.js';

export interface LlmOptions {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

export type LlmOverrideFn = (opts: LlmOptions) => Promise<string | null>;

let testOverride: LlmOverrideFn | null = null;
let lastWarnAt = 0;

/**
 * Allows automated tests (e.g., Task 4 AI judgment suite) to deterministically
 * simulate HTTP 429, timeouts, invalid output, or provider outages without
 * mutating environment variables or touching production credentials.
 */
export function setLlmOverrideForTests(fn: LlmOverrideFn | null): void {
  testOverride = fn;
}

export function getActiveLlmModel(): string {
  if (config.aiProvider === 'gemini') return config.geminiModel;
  if (config.aiProvider === 'groq') return config.groqModel;
  if (config.aiProvider === 'openrouter') return config.openrouterModel;
  return 'deterministic-fallback';
}

function warnOnce(tag: string, message: string): void {
  const now = Date.now();
  if (now - lastWarnAt > 30_000) {
    lastWarnAt = now;
    console.warn(`[ai:${tag}] ${message} — using grounded fallback.`);
  }
}

export async function callLlm(opts: LlmOptions): Promise<string | null> {
  if (testOverride) {
    return testOverride(opts);
  }
  if (config.aiProvider === 'none') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 4500);

  try {
    if (config.aiProvider === 'gemini' && config.geminiApiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': config.geminiApiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: [{ role: 'user', parts: [{ text: opts.user }] }],
          generationConfig: {
            maxOutputTokens: opts.maxTokens ?? 180,
            temperature: opts.temperature ?? 0.25,
          },
        }),
      });
      if (!res.ok) {
        warnOnce('gemini', `HTTP ${res.status} on model ${config.geminiModel}`);
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    if (
      (config.aiProvider === 'groq' && config.groqApiKey) ||
      (config.aiProvider === 'openrouter' && config.openrouterApiKey)
    ) {
      const isGroq = config.aiProvider === 'groq';
      const url = isGroq
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : 'https://openrouter.ai/api/v1/chat/completions';
      const apiKey = isGroq ? config.groqApiKey : config.openrouterApiKey;
      const model = isGroq ? config.groqModel : config.openrouterModel;

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: opts.system },
            { role: 'user', content: opts.user },
          ],
          max_tokens: opts.maxTokens ?? 180,
          temperature: opts.temperature ?? 0.25,
        }),
      });
      if (!res.ok) {
        warnOnce(config.aiProvider, `HTTP ${res.status} on model ${model}`);
        return null;
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || null;
    }

    return null;
  } catch (err) {
    const isAbort = (err as Error)?.name === 'AbortError';
    warnOnce(config.aiProvider, isAbort ? 'Request timed out' : 'Provider unreachable');
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
