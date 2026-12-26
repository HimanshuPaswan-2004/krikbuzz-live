import type { Server as HttpServer } from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallEvent, WsServerMessage } from '../../../shared/types.js';
import { config } from '../config.js';
import { computeMatchState } from '../cricket/engine.js';
import type { Database } from '../db/types.js';
import { RedisPubSubBridge } from './redis.js';

interface ClientConn {
  ws: WebSocket;
  matchId: string;
  state: 'syncing' | 'live';
  lastSentSeq: number;
  buffer: WsServerMessage[];
  isAlive: boolean;
}

/**
 * WebSocket Hub with race-free reconnect replay:
 *   1) Subscribe client in `syncing` state before querying DB.
 *   2) Any live event arriving during DB read is queued in `client.buffer`.
 *   3) Replay missed balls (`seq > since`) from DB in ascending seq order.
 *   4) Drain buffered events where `seq > lastSentSeq` (deduped & ordered).
 *   5) Flip client to `live` state for direct sub-millisecond fan-out.
 *
 * Also supports Redis pub/sub (G1) to fan out across multiple server instances.
 */
export class MatchWsHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientConn>>();
  private heartbeatTimer: NodeJS.Timeout;
  public readonly redis: RedisPubSubBridge;

  constructor(
    server: HttpServer,
    private readonly db: Database,
    public readonly instanceId = config.instanceId,
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.redis = new RedisPubSubBridge(this.instanceId, (matchId, msg) => {
      this.deliverLocal(matchId, msg);
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req.url || '/ws');
    });

    // Heartbeat keeps dead mobile sockets pruned
    this.heartbeatTimer = setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const client of room) {
          if (!client.isAlive) {
            client.ws.terminate();
            room.delete(client);
            continue;
          }
          client.isAlive = false;
          try {
            client.ws.ping();
          } catch {
            room.delete(client);
          }
        }
      }
    }, 25_000);
    this.heartbeatTimer.unref();
  }

  async initRedis(): Promise<void> {
    await this.redis.connect(config.redisUrl);
  }

  private getRoom(matchId: string): Set<ClientConn> {
    let set = this.rooms.get(matchId);
    if (!set) {
      set = new Set();
      this.rooms.set(matchId, set);
    }
    return set;
  }

  private sendRaw(ws: WebSocket, msg: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    const parsed = new URL(rawUrl, 'http://localhost');
    const matchId = parsed.searchParams.get('matchId') || 'demo';
    const sinceParam = parsed.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam !== '';
    const parsedSince = hasSince ? Number(sinceParam) : NaN;
    const sinceSeq = Number.isFinite(parsedSince) && parsedSince >= 0 ? Math.floor(parsedSince) : null;

    const client: ClientConn = {
      ws,
      matchId,
      state: 'syncing',
      lastSentSeq: sinceSeq ?? 0,
      buffer: [],
      isAlive: true,
    };

    const room = this.getRoom(matchId);
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg?.type === 'ping') {
          this.sendRaw(ws, { type: 'pong', ts: Number(msg.ts || Date.now()), serverTime: Date.now() });
        }
      } catch {
        // Ignore non-JSON pings
      }
    });

    const cleanup = () => {
      room.delete(client);
    };
    ws.on('close', cleanup);
    ws.on('error', cleanup);

    try {
      const match = await this.db.getMatch(matchId);
      if (!match) {
        this.sendRaw(ws, { type: 'pong', ts: 0, serverTime: Date.now() });
        ws.close(1008, `Unknown matchId: ${matchId}`);
        return;
      }

      // Replay missed balls when `since` is supplied (ordered strictly ascending)
      let missed: BallEvent[] = [];
      if (sinceSeq !== null) {
        missed = await this.db.getBallsSince(matchId, sinceSeq);
      }

      const cycleBalls = await this.db.getBallsForCycle(matchId, match.cycle);
      const computed = computeMatchState(match, cycleBalls);

      this.sendRaw(ws, {
        type: 'snapshot',
        match: { ...match, scoreboard: computed.scoreboard },
        replayedCount: missed.length,
        lastSeq: match.lastSeq,
        instanceId: this.instanceId,
        serverTime: Date.now(),
      });

      // Deliver missed balls in strict seq order BEFORE any buffered/live balls
      for (const ball of missed) {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (ball.seq <= client.lastSentSeq) continue;
        // Compute accurate scoreboard at the latest state for replayed ball
        const replayMsg: WsServerMessage = {
          type: 'ball',
          seq: ball.seq,
          matchId,
          ball,
          scoreboard: computed.scoreboard,
          matchStatus: match.status,
          replayed: true,
          serverTime: Date.now(),
        };
        this.sendRaw(ws, replayMsg);
        client.lastSentSeq = ball.seq;
      }

      // Drain any live events buffered during DB catch-up (ordered & deduplicated)
      const bufferedBalls = client.buffer
        .filter((m): m is Extract<WsServerMessage, { type: 'ball' }> => m.type === 'ball')
        .sort((a, b) => a.seq - b.seq);
      const bufferedOthers = client.buffer.filter((m) => m.type !== 'ball');
      client.buffer = [];

      for (const bMsg of bufferedBalls) {
        if (bMsg.seq > client.lastSentSeq) {
          this.sendRaw(ws, bMsg);
          client.lastSentSeq = bMsg.seq;
        }
      }
      for (const other of bufferedOthers) {
        this.sendRaw(ws, other);
      }

      client.state = 'live';
    } catch (err) {
      console.error('[ws] sync error:', (err as Error).message);
      client.state = 'live';
    }
  }

  private deliverLocal(matchId: string, msg: WsServerMessage): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    const encoded = JSON.stringify(msg);
    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        room.delete(client);
        continue;
      }
      if (client.state === 'syncing') {
        client.buffer.push(msg);
        continue;
      }
      if (msg.type === 'ball') {
        if (msg.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = msg.seq;
      }
      client.ws.send(encoded);
    }
  }

  async broadcast(matchId: string, msg: WsServerMessage): Promise<void> {
    this.deliverLocal(matchId, msg);
    await this.redis.publish(matchId, msg);
  }

  getConnectionCount(matchId?: string): number {
    if (matchId) return this.rooms.get(matchId)?.size || 0;
    let total = 0;
    for (const room of this.rooms.values()) total += room.size;
    return total;
  }

  async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    await this.redis.close();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
