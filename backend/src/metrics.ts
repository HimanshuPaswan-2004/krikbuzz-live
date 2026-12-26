/**
 * Lightweight in-process API, WebSocket, and AI performance monitor.
 * Keeps bounded circular buffers (last 200 samples) so memory stays flat forever.
 */
const MAX_SAMPLES = 200;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(1));
}

export interface MetricsSnapshot {
  api: {
    totalRequests: number;
    errors4xx: number;
    errors5xx: number;
    p50Ms: number;
    p95Ms: number;
    maxMs: number;
    avgMs: number;
  };
  ws: {
    connectionsTotal: number;
    activeConnections: number;
    ballsBroadcast: number;
    replaysFromRam: number;
    replaysFromDb: number;
    replayedBallsTotal: number;
    lastBroadcastFanoutMs: number;
  };
  ai: {
    geminiRequests: number;
    groqRequests: number;
    deterministicResponses: number;
    commentaryLlm: number;
    commentaryFallback: number;
    commentarySelectiveDeterministic: number;
    commentaryDeduplicated: number;
    askLlm: number;
    askFallback: number;
    askRefused: number;
    askCacheHits: number;
    guardrailBlocks: number;
    moderationBlocks: number;
    providerFallbacks: number;
    quotaExhaustions: number;
    budgetBlocked: number;
  };
}

class PerformanceMetrics {
  private apiSamples: number[] = [];
  private totalRequests = 0;
  private errors4xx = 0;
  private errors5xx = 0;

  public connectionsTotal = 0;
  public ballsBroadcast = 0;
  public replaysFromRam = 0;
  public replaysFromDb = 0;
  public replayedBallsTotal = 0;
  public lastBroadcastFanoutMs = 0;

  public geminiRequests = 0;
  public groqRequests = 0;
  public deterministicResponses = 0;
  public commentaryLlm = 0;
  public commentaryFallback = 0;
  public commentarySelectiveDeterministic = 0;
  public commentaryDeduplicated = 0;
  public askLlm = 0;
  public askFallback = 0;
  public askRefused = 0;
  public askCacheHits = 0;
  public guardrailBlocks = 0;
  public moderationBlocks = 0;
  public providerFallbacks = 0;
  public quotaExhaustions = 0;
  public budgetBlocked = 0;

  recordApiRequest(durationMs: number, statusCode: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) this.errors5xx += 1;
    else if (statusCode >= 400) this.errors4xx += 1;
    this.apiSamples.push(durationMs);
    if (this.apiSamples.length > MAX_SAMPLES) {
      this.apiSamples.shift();
    }
  }

  snapshot(activeConnections: number): MetricsSnapshot {
    const sorted = [...this.apiSamples].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    return {
      api: {
        totalRequests: this.totalRequests,
        errors4xx: this.errors4xx,
        errors5xx: this.errors5xx,
        p50Ms: percentile(sorted, 50),
        p95Ms: percentile(sorted, 95),
        maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(1)) : 0,
        avgMs: sorted.length ? Number((sum / sorted.length).toFixed(1)) : 0,
      },
      ws: {
        connectionsTotal: this.connectionsTotal,
        activeConnections,
        ballsBroadcast: this.ballsBroadcast,
        replaysFromRam: this.replaysFromRam,
        replaysFromDb: this.replaysFromDb,
        replayedBallsTotal: this.replayedBallsTotal,
        lastBroadcastFanoutMs: Number(this.lastBroadcastFanoutMs.toFixed(2)),
      },
      ai: {
        geminiRequests: this.geminiRequests,
        groqRequests: this.groqRequests,
        deterministicResponses: this.deterministicResponses,
        commentaryLlm: this.commentaryLlm,
        commentaryFallback: this.commentaryFallback,
        commentarySelectiveDeterministic: this.commentarySelectiveDeterministic,
        commentaryDeduplicated: this.commentaryDeduplicated,
        askLlm: this.askLlm,
        askFallback: this.askFallback,
        askRefused: this.askRefused,
        askCacheHits: this.askCacheHits,
        guardrailBlocks: this.guardrailBlocks,
        moderationBlocks: this.moderationBlocks,
        providerFallbacks: this.providerFallbacks,
        quotaExhaustions: this.quotaExhaustions,
        budgetBlocked: this.budgetBlocked,
      },
    };
  }
}

export const metrics = new PerformanceMetrics();
