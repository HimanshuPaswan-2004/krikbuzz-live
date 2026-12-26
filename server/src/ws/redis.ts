import { createClient, type RedisClientType } from 'redis';
import type { WsServerMessage } from '../../../shared/types.js';
import { config } from '../config.js';

export type RedisBridgeHandler = (matchId: string, message: WsServerMessage) => void;

/**
 * Optional Redis pub/sub bridge for G1: scaling WebSocket hub across 2+ instances.
 * When REDIS_URL is unset, operates cleanly as a local single-instance no-op.
 */
export class RedisPubSubBridge {
  private pub: RedisClientType | null = null;
  private sub: RedisClientType | null = null;
  public connected = false;
  private readonly channel = 'krikbuzz:match-events';

  constructor(
    private readonly instanceId: string,
    private readonly onMessage: RedisBridgeHandler,
  ) {}

  async connect(redisUrl = config.redisUrl): Promise<void> {
    if (!redisUrl) return;
    try {
      this.pub = createClient({ url: redisUrl });
      this.sub = this.pub.duplicate();
      this.pub.on('error', (err) => console.error('[redis:pub]', err.message));
      this.sub.on('error', (err) => console.error('[redis:sub]', err.message));

      await this.pub.connect();
      await this.sub.connect();
      await this.sub.subscribe(this.channel, (raw) => {
        try {
          const envelope = JSON.parse(raw) as {
            origin: string;
            matchId: string;
            payload: WsServerMessage;
          };
          // Skip our own messages (already delivered locally with zero extra hop)
          if (envelope.origin === this.instanceId) return;
          this.onMessage(envelope.matchId, envelope.payload);
        } catch {
          // ignore malformed pub/sub frames
        }
      });
      this.connected = true;
      console.log(`[redis] Pub/Sub bridge connected on ${this.channel} (${this.instanceId})`);
    } catch (err) {
      console.warn('[redis] Unavailable, continuing in single-instance mode:', (err as Error).message);
      this.connected = false;
    }
  }

  async publish(matchId: string, payload: WsServerMessage): Promise<void> {
    if (!this.connected || !this.pub) return;
    try {
      await this.pub.publish(
        this.channel,
        JSON.stringify({ origin: this.instanceId, matchId, payload }),
      );
    } catch {
      // Never break local fan-out if Redis blips
    }
  }

  async close(): Promise<void> {
    try {
      if (this.sub?.isOpen) await this.sub.quit();
      if (this.pub?.isOpen) await this.pub.quit();
    } catch {
      // ignore close errors
    }
    this.connected = false;
  }
}
