# Architecture & Walkthrough Guide

This document explains how **Krikbuzz Live** works end-to-end — written specifically to make the engineering trade-offs, invariants, and scaling bottlenecks transparent.

## 1. High-Level System Architecture

```mermaid
flowchart LR
  subgraph Clients["Mobile-First React PWA Clients"]
    C1["Fan Browser / Installed PWA"]
    C2["Admin Console"]
    SW["Service Worker (Offline Cache + Push)"]
  end

  subgraph Edge["Load Balancer (Nginx ip_hash)"]
    LB["/api & /ws Upgrade"]
  end

  subgraph Cluster["Stateless App Nodes"]
    N1["Node 1 (Express + ws Hub + Ball Simulator)"]
    N2["Node 2 (Express + ws Hub)"]
  end

  subgraph Infra["Shared Data & Messaging"]
    PG["PostgreSQL (or local node:sqlite)"]
    RD["Redis Pub/Sub (krikbuzz:match-events)"]
    AI["LLM Provider (Gemini / Groq / OpenRouter)"]
  end

  C1 --> LB
  C2 --> LB
  SW -. "Web Push (Wickets)" .- N1
  LB --> N1
  LB --> N2
  N1 --> PG
  N2 --> PG
  N1 <--> RD
  N2 <--> RD
  N1 -. "Async, non-blocking" .-> AI
```

---

## 2. Walkthrough Deep-Dive #1: How a Reconnecting Fan Gets Missed Balls (Zero Gaps, Zero Duplicates)

A naive implementation does:
1. Query DB for `seq > since`
2. Send missed balls
3. Add client to broadcast room

**Bug:** Any ball broadcast *between step 1 and step 3* is **permanently lost** — or if you subscribe first without buffering, the live ball arrives *before* the replayed balls (out of order!).

### Our Race-Free State Machine (`backend/src/ws/hub.ts`)

```mermaid
sequenceDiagram
  participant Fan
  participant Hub as MatchWsHub
  participant DB as Postgres / SQLite

  Fan->>Hub: WS Connect /ws?matchId=demo&since=40
  Note over Hub: 1. Add socket to room in state="syncing" (buffer=[])
  Hub->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 40 ORDER BY seq ASC
  Note over Hub: Meanwhile live ball #43 arrives → pushed into client.buffer!
  DB-->>Hub: Returns [#41, #42]
  Hub->>Fan: snapshot (lastSeq, instanceId)
  Hub->>Fan: ball #41 (replayed:true), ball #42 (replayed:true)
  Note over Hub: 2. Drain buffer sorted by seq where seq > lastSentSeq (42)
  Hub->>Fan: ball #43
  Note over Hub: 3. Flip client.state = "live" (direct fan-out, monotonic guard)
```

**Guarantees:**
- **Strict order:** Replayed balls always arrive ascending before any live ball.
- **No duplicates:** Per-client `lastSentSeq` skips any overlapping ball.
- **Monotonic across match loops:** When `demo` completes both innings and loops to cycle #2, `cycle` increments while `seq` **never resets** (e.g., `#121 → #122`).

---

## 3. Walkthrough Deep-Dive #2: How We Stop the AI From Inventing Stats

LLMs hallucinate cricket numbers when given open-ended prompts. We prevent that with **3 independent layers**:

1. **Deterministic Fact Engine (`backend/src/cricket/engine.ts` + `ask.ts`)**:
   - Every stat (runs, balls, SR, economy, extras, fall of wickets, last over, boundaries, win probability) is computed strictly in pure TypeScript from stored `balls` rows.
   - The LLM never receives raw unaggregated guessable context — it receives a compact, verified JSON `MatchFactsPacket`.
2. **Scope Guardrail (`backend/src/ai/guardrails.ts`)**:
   - Out-of-scope queries (career averages, IPL history, weather, umpire names, betting/future guarantees) are intercepted and refused honestly before the LLM is even called.
3. **Numeric Fact-Checker**:
   - Every numeric token in the LLM's reply is extracted and checked against the exact numbers present in `MatchFactsPacket`.
   - If even one number cannot be traced back to the facts packet, the LLM response is discarded and replaced by our deterministic grounded response (also used whenever no API key is configured or the provider times out).
4. **Non-Blocking Commentary (M6a)**:
   - Ball broadcast happens **first** in `onBall()`. AI commentary runs in a detached promise, patches PostgreSQL/SQLite, and pushes a lightweight `{ type: "commentary", seq, commentary }` frame afterwards — so slow LLM latency never slows down the live score.

---

## 4. Walkthrough Deep-Dive #3: What Breaks First at 100,000 Fans?

If 100,000 fans open the same match simultaneously, here is the exact order things break and how to fix each one:

1. **Single-process WS socket ceiling & JSON serialization CPU** *(breaks first ~10k–20k sockets/node)*:
   - *Fix:* Run horizontally behind Nginx/Envoy with Redis Pub/Sub (already wired in `backend/src/ws/redis.ts`). Pre-serialize `JSON.stringify(msg)` **once per room** (already done in `deliverLocal`), and at 100k+ move to a dedicated fan-out tier (Go/uWebSockets.js or managed Ably/Pusher) or shard rooms across Redis channels.
2. **Reconnect "Thundering Herd" after a brief outage**:
   - When 100k phones lose signal for 5 seconds and reconnect simultaneously, every client triggers `SELECT ... FROM balls WHERE seq > since`.
   - *Fix:* Add a short **Redis ring-buffer cache** of the last 200 balls per match (`ZRANGEBYSCORE` in RAM), apply client jittered exponential backoff (`0.5s–5s` randomized), and rate-limit replay requests so PostgreSQL never sees 100k identical reads.
3. **Database write/read contention & connection pool exhaustion**:
   - *Fix:* Place **PgBouncer** in front of PostgreSQL, move prediction scoring to an async batch worker per completed over, and put read replicas / CDN short-TTL caching (`s-maxage=1`) in front of `GET /api/matches`.
4. **Chat broadcast amplification**:
   - 100k fans receiving 50 chat messages/sec = 5M frames/sec!
   - *Fix:* Partition chat into **regional/team chat rooms** (e.g., 500–2,000 fans per shard) instead of one global room, and coalesce/sample messages at 250ms ticks on the frontend.
5. **Rate limiter state divergence across nodes**:
   - *Fix:* Move the in-memory `SlidingWindowLimiter` (`backend/src/rateLimit.ts`) to a **Redis Lua atomic sliding window** (`ZREMRANGEBYSCORE` + `ZADD` + `ZCARD`) so 5 msgs / 10s holds strictly across all replicas.
6. **Leader election for the ball simulator**:
   - In `docker-compose.yml`, only `app-1` has `SIMULATOR_AUTO_START=true`. In cloud autoscaling, acquire a **Redis distributed lock** (`SET sim:lock:demo <instanceId> NX PX 5000`) with heartbeat renewal so exactly one node drives the live match even during failover.

---

## 5. Key Data Model Invariants

- **`balls`:** `PRIMARY KEY (match_id, seq)` — guarantees strict monotonic delivery ordering and idempotent replay.
- **`predictions`:** `UNIQUE (user_id, match_id, cycle, innings, over_num)` — database-level guarantee against double predictions even under concurrent race requests.
- **`users.role`:** Always assigned `'fan'` by `/api/auth/signup`. Admin privileges only exist on server-seeded accounts and are verified on every protected request via `requireAdmin`.
- **Extras accounting:** Wides and no-balls add runs to the team & over total (`runsOffBat + extraRuns`) while keeping `isLegal = false`, so overs (`Math.floor(legalBalls / 6).legalBalls % 6`) and run rate are exact to the ball.

---

## 6. Production Reliability & Observability Upgrades

- **RAM Snapshot Cache & 250-Ball Ring Buffer (`backend/src/ws/hub.ts`):** Fresh WS connects and recent `?since=<seq>` reconnects serve directly from RAM with single-flight `loadCacheOnce` deduplication — avoiding thundering-herd DB queries against remote PostgreSQL. On `match_cycle` rollover, the ring buffer retains prior cycle balls keyed by monotonic `seq` so cross-cycle reconnects remain zero-DB.
- **Database Resilience & Real Health Checks:** `PostgresDatabase` attaches `pool.on('error', ...)` so idle remote pooler drops never crash Node. `GET /api/health` executes a real `db.ping()` and returns `503 degraded` on outage. All async routes in Express 4 are wrapped with `asyncHandler`.
- **Cricket Scoring Edge Cases:** Plain no-balls (`extraRuns=1, runsOffBat=0`) and single wides do **not** rotate strike; odd runs off the bat, odd byes/leg-byes, and `no_ball` with odd runs off the bat do rotate strike. `innings_break → innings 2` broadcasts a fresh snapshot so the RAM cache never drifts.
- **In-Process Telemetry (`backend/src/metrics.ts` + `GET /api/metrics`):** Admin-only rolling latency percentiles (`p50`, `p95`, `max`), HTTP `4xx/5xx`, WS fan-out duration, RAM vs DB replay counters, LLM vs fallback counters, guardrail blocks, moderation blocks, and RSS memory.
- **AI Transparency & Graceful Degradation:** Every `AskMatchResponse` includes `generatedAt`, `seqRange`, and `verificationNote`. When the LLM provider returns `HTTP 429` (free-tier quota exhaustion), times out, or fails numeric verification, the server logs a rate-limited warning and seamlessly serves the deterministic grounded engine with zero downtime.
- **Current Verification Scope:** Automated suite (`npm test`) runs **20/20** passing checks locally. The G1 Redis Pub/Sub bridge + 2-node Docker Compose setup is **implemented and ready for multi-node validation** (not yet live-tested across 2 running containers in this environment). Web Push VAPID keys, subscription storage, and Service Worker push handler are implemented; actual device push delivery remains to be verified on a deployed HTTPS origin.
