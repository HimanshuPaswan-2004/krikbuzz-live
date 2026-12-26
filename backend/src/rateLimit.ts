/**
 * Sliding-window rate limiter.
 * Chat contract: max 5 messages per 10 seconds per user.
 * Clean memory pruning keeps bounded heap under load.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterMs: number;
  limit: number;
  windowMs: number;
}

export class SlidingWindowLimiter {
  private buckets = new Map<string, number[]>();
  private cleanupTimer: NodeJS.Timeout;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {
    this.cleanupTimer = setInterval(() => this.prune(), Math.max(windowMs * 2, 30_000));
    this.cleanupTimer.unref();
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= this.limit) {
      const oldest = timestamps[0];
      const retryAfterMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        resetAt: oldest + this.windowMs,
        retryAfterMs,
        limit: this.limit,
        windowMs: this.windowMs,
      };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - timestamps.length),
      resetAt: timestamps[0] + this.windowMs,
      retryAfterMs: 0,
      limit: this.limit,
      windowMs: this.windowMs,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private prune(): void {
    const cutoff = Date.now() - this.windowMs;
    for (const [key, list] of this.buckets) {
      const fresh = list.filter((t) => t > cutoff);
      if (fresh.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, fresh);
    }
  }

  destroy(): void {
    clearInterval(this.cleanupTimer);
  }
}
