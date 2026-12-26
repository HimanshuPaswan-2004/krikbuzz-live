# Architecture & Walkthrough Guide — Krikbuzz Live

This document explains the implemented architecture of **Krikbuzz Live**, its core engineering invariants, and the **planned** production deployment topology (**Vercel + AWS EC2 + Nginx/Certbot + Supabase PostgreSQL + optional Redis 7**).

> **Deployment Status:** The application is **implemented and verified locally** (including against Supabase PostgreSQL 17.12). Public deployment on **Vercel**, **AWS EC2**, **HTTPS/WSS**, **Redis multi-instance runtime**, and **device Web Push delivery** are **NOT yet deployed or production-verified**.

---

## 1. Planned Production Deployment Architecture

```mermaid
flowchart LR
  subgraph Users["Fans & Admins (Mobile / Desktop)"]
    PWA["Browser / Installed PWA (Offline Cache + Voice Ask)"]
    SW["Service Worker (sw.js — Shell Cache + Web Push)"]
  end

  subgraph Vercel["Vercel (Frontend CDN — Planned)"]
    FE["React 19 + Vite 6 SPA (HTTPS)\nVITE_API_BASE_URL / VITE_WS_URL"]
  end

  subgraph EC2["AWS EC2 — Ubuntu 24.04 (Backend — Planned)"]
    NG["Nginx + Certbot / Let's Encrypt\nHTTPS + WSS Upgrade (proxy_read_timeout 3600s)"]
    PM2["PM2 Process Manager"]
    N1["Node.js 24 Backend (node-1)\nExpress 4 + ws Hub + Ball Simulator"]
    N2["Optional Node 2 (G1 — node-2)\nSIMULATOR_AUTO_START=false"]
    RD["Optional Redis 7 Pub/Sub\nChannel: krikbuzz:match-events"]
  end

  subgraph DataAndAI["Managed Data & Zero-Cost AI Chain"]
    PG["Supabase PostgreSQL 17.12\n(Session Pooler :5432)"]
    GEM["Primary: Google Gemini\ngemini-3.8-flash"]
    GROQ["Secondary: Groq\nopenai/gpt-oss-20b"]
    DET["Final Fallback:\nDeterministic Grounded Engine"]
  end

  Users -->|Static Assets HTTPS| FE
  Users -->|REST HTTPS & WS WSS Direct| NG
  PWA -.-> SW
  SW -. "VAPID Web Push (Wickets)" .- N1
  NG --> PM2
  PM2 --> N1
  NG -. "ip_hash (optional G1)" .-> N2
  N1 --> PG
  N2 -.-> PG
  N1 <-. "Pub/Sub (if REDIS_URL set)" .-> RD
  N2 <-. "Pub/Sub" .-> RD
  N1 -. "Async, circuit-breaker" .-> GEM
  GEM -. "429 / 5xx / timeout / budget" .-> GROQ
  GROQ -. "429 / 5xx / timeout / budget" .-> DET
```

> **Important:** Vercel does **not** proxy REST or WebSocket traffic to EC2. The user's browser loads the static SPA from Vercel (`HTTPS`) and connects **directly** to AWS EC2 (`VITE_API_BASE_URL=https://api.example.com`, `VITE_WS_URL=wss://api.example.com/ws`), with CORS enabled via `CLIENT_ORIGIN` on the backend.

### Component Responsibilities
| Component | Status | Role |
| --- | --- | --- |
| **Vercel** (`vercel.json`) | Config Ready (Not Deployed) | Builds and serves static React 19 + Vite SPA (`dist/frontend`) over global HTTPS CDN with SPA fallback rewrites. |
| **AWS EC2 + PM2** | Planned (Not Deployed) | Hosts persistent Node.js 24 backend serving Express REST API, `/ws` WebSocket hub, and the always-live `demo` ball simulator. |
| **Nginx + Certbot / Let's Encrypt** | Planned (Not Deployed) | Terminates TLS (`HTTPS`/`WSS`) so Vercel HTTPS clients avoid mixed-content blocks, proxies `/ws` with HTTP/1.1 `Upgrade` and `3600s` read timeout, and supports optional `ip_hash` load balancing (`infra/nginx.conf`). |
| **Supabase PostgreSQL 17.12** | Locally Verified | Durable storage for all 8 tables (`users`, `matches`, `balls`, `predictions`, `chat_messages`, `moderation_logs`, `innings_summaries`, `push_subscriptions`). Local zero-config fallback: `node:sqlite` (WAL). |
| **Redis 7 (`redis.ts`)** | Implemented (Not Multi-Node Tested) | Optional Pub/Sub bridge (`krikbuzz:match-events`) when scaling beyond 1 backend node. When `REDIS_URL` is empty, runs cleanly as a single-node no-op. |
| **AI Chain (`provider.ts`)** | Implemented & Verified | `Gemini (gemini-3.8-flash) → Groq (openai/gpt-oss-20b) → Deterministic` with rolling RPM/RPD budgets and single-flight `HALF_OPEN` recovery lock. |
| **Web Push & PWA (`push.ts`, `sw.js`)** | Implemented (HTTPS Push Test Pending) | `web-push` VAPID wicket notifications + Service Worker shell/API cache + `localStorage` offline scorecard snapshot. |

---

## 2. Walkthrough Deep-Dive #1: Race-Free Reconnect Replay (`backend/src/ws/hub.ts`)

A naive reconnect flow queries the database for `seq > since`, sends missed balls, and *then* joins the room — losing or reordering any ball arriving mid-query.

```mermaid
sequenceDiagram
  participant Fan
  participant Hub as MatchWsHub
  participant Cache as RAM Ring (250 balls)
  participant DB as PostgreSQL / SQLite

  Fan->>Hub: WS Connect /ws?matchId=demo&since=40
  Note over Hub: 1. Join room in state="syncing" (buffer=[])
  alt Within 250-ball ring window
    Hub->>Cache: Read seq > 40 ascending (replayMode="ring")
  else Ring buffer overflow (>250 missed)
    Hub->>DB: SELECT * FROM balls WHERE match_id='demo' AND seq > 40 ORDER BY seq ASC
    Note over Hub: replayMode="db", resynced=true
  end
  Note over Hub: Live ball #43 arrives -> appended to client.buffer
  Hub->>Fan: snapshot (lastSeq, replayMode, resynced, instanceId)
  Hub->>Fan: ball #41, #42 (replayed: true)
  Note over Hub: 2. Drain buffer sorted ascending where seq > lastSentSeq (42)
  Hub->>Fan: ball #43
  Note over Hub: 3. Flip client.state = "live"
```

**Guarantees:**
- **Zero gaps & zero duplicates:** Per-client `lastSentSeq` skips overlapping frames; strict ascending order.
- **Future cursor protection:** If `since > lastSeq`, cursor safely resets to `lastSeq` rather than stalling forever.
- **Monotonic across loops:** When `demo` completes both innings and starts a new `cycle`, `seq` never resets and the ring buffer is retained.
- **Client reconnect (`useMatchStream.ts`):** Exponential backoff with jitter (`600ms → 15s`, `[0.7x..1.3x]`), single-flight reconnect guard, full listener cleanup, and real socket-driven `ConnectionStatus` (`LIVE`, `SYNCING`, `RECONNECTING`, `OFFLINE`).

---

## 3. Walkthrough Deep-Dive #2: Anti-Hallucination & Zero-Cost AI Chain

### 3-Layer Grounding
1. **Deterministic Fact Engine (`engine.ts` + `ask.ts`):** Score, wickets, overs, legal balls, CRR/RRR, strike rate, economy, extras, win probability, prediction points, and leaderboard ranks are computed solely in pure TypeScript + PostgreSQL.
2. **Scope Guardrail (`guardrails.ts`):** Career stats, historical records, weather, umpires, and future guarantees are refused before invoking any LLM.
3. **Numeric Fact Verifier (`verifyNumericGrounding`):** Every number inside an LLM reply is checked against the exact `MatchFactsPacket`. Any invented number or sycophantic false score premise (e.g. `"India has scored 500/2, right?"`) is discarded and replaced with deterministic output. Bare `CANNOT_ANSWER.` responses also fall through cleanly to deterministic correction/refusal.

### Zero-Cost Multi-Provider Resilience (`provider.ts`)
- **Provider order:** `Gemini (gemini-3.8-flash)` → `Groq (openai/gpt-oss-20b)` → `Deterministic`.
- **Circuit breaker:** `CLOSED → OPEN` immediately on `HTTP 429` (parsing `Retry-After` / `retryDelay`, clamped `[5s, 600s]`), `401`/`403` (`600s`), or `404` (`300s`); transient `5xx`/network errors allow bounded retries (`AI_MAX_RETRIES=1`) then trip `30s` cooldown.
- **Single-flight `HALF_OPEN` recovery lock:** Atomic `probeInFlight` flag ensures simultaneous requests after cooldown send **exactly one** recovery probe while concurrent calls immediately fall through to Groq. Lock always releases in `finally`.
- **Sanitized structured logs:** `[ai:circuit]` emits `ts`, `provider`, `event`, `from`, `to`, `reason`, and `cooldown` once per transition — zero secrets, prompts, or auth headers.
- **Rolling RPM/RPD request budgets:** Configurable sliding `60s` RPM and `24h` RPD windows (`GEMINI_RPM_LIMIT`, `GEMINI_RPD_LIMIT`, `GROQ_RPM_LIMIT`, `GROQ_RPD_LIMIT`) stop optional background calls (`commentary`, `summary`) when exhausted without assuming a fixed local reset clock.
- **Selective AI & caching:** Routine deliveries (dot, single, double, triple, wide, plain no-ball) stay deterministic (`0` AI calls). Wickets, fours, sixes, and milestones call AI asynchronously (`maxTokens: 80`) with `${matchId}:${seq}` deduplication and skip deliveries that already have valid commentary. Ask Match uses compact score-only JSON prompts (`maxTokens: 120`) and a bounded 250-entry TTL cache keyed by `(matchId, cycle, lastSeq, normalizedQuestion)`.

---

## 4. Walkthrough Deep-Dive #3: What Breaks First at 100,000 Fans?

1. **Single-process WS socket & JSON CPU (~10k–20k sockets/node)** → scale horizontally behind Nginx/Envoy with Redis Pub/Sub (`redis.ts`), pre-serializing frames once per room (already done), and moving to dedicated fan-out tiers (uWebSockets.js / Go) at 100k+.
2. **Reconnect thundering herd** → pair the existing RAM ring buffer with a shared Redis ring cache (`ZRANGEBYSCORE`) and client jittered backoff (already implemented).
3. **Database pool saturation** → PgBouncer, read replicas, and short-TTL (`1s`) CDN caching on `GET /api/matches`.
4. **Chat broadcast amplification** → partition chat into regional/team shards (500–2,000 fans/room) + 250ms frontend coalescing.
5. **Per-node state divergence** → move rate limiters, circuit breaker state, rolling AI budgets, and Ask Match cache into Redis; protect the ball simulator with a Redis distributed lock (`SET sim:lock:demo NX PX 5000`).

---

## 5. Web Push & PWA Architecture

- **Offline PWA:** `frontend/public/manifest.webmanifest` + `frontend/public/sw.js` cache the app shell and static assets; `useMatchStream.ts` saves the latest match detail snapshot to `localStorage` so fans still see the last known scorecard with timestamp and a reconnect trigger when offline.
- **Web Push Wicket Alerts (`backend/src/push.ts`):** Uses `web-push` with VAPID keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; auto-generated ephemerally if omitted). Subscriptions persist in `push_subscriptions` (`GET /api/push/public-key`, `POST/DELETE /api/push/subscribe`). On wickets, `index.ts` sends alerts fire-and-forget without blocking the live feed.
- *Status:* Implemented locally; **actual push delivery to devices requires verification on a public HTTPS origin**.

---

## 6. Data Model Invariants

All 8 tables are auto-migrated identically on **PostgreSQL** and **SQLite (`WAL`)**:
- **`users`:** `UNIQUE (email)`, `CHECK (role IN ('fan','admin'))`, salted `scrypt` hashes.
- **`matches`:** Tracks `cycle`, `current_innings`, `target`, `last_seq`.
- **`balls`:** `PRIMARY KEY (match_id, seq)` + `INDEX (match_id, cycle, seq)`.
- **`predictions`:** `UNIQUE (user_id, match_id, cycle, innings, over_num)` prevents double predictions under race conditions.
- **`chat_messages`:** `INDEX (match_id, created_at DESC)`.
- **`moderation_logs`:** Audit trail for blocked messages (`HTTP 422`).
- **`innings_summaries`:** `UNIQUE (match_id, cycle, innings)`.
- **`push_subscriptions`:** `PRIMARY KEY (endpoint)`.

---

## 7. Verification Scope (Implemented vs Locally Tested vs Production-Verified)

| Area | Implemented | Locally Tested | Production-Verified |
| --- | --- | --- | --- |
| Auth, RBAC, M2–M6 API & WS contracts | Yes | Yes (`20/20` `npm test`, `22/22` live QA) | **No** (pending deploy) |
| WS reconnect, replay, restart, >250-ball overflow | Yes | Yes (`3/3` `test:ws-production`) | **No** (pending deploy) |
| 50-client WS churn benchmark | Yes | Yes (`127.0.0.1`: `50/50`, `0` gaps/dupes, RTT `p95 6.78 ms`) | **No** (pending deploy) |
| Single-flight circuit breaker & AI consumption optimization | Yes | Yes (`10/10` mocked tests, `16/16` `test:ai-judgment`) | **No** (pending deploy) |
| Live Groq (`openai/gpt-oss-20b`) & Gemini (`gemini-3.8-flash`) | Yes | Groq passed (`233–540 ms`); Gemini returned `429`/`503` | **No** (pending deploy) |
| Redis 7 multi-instance Pub/Sub (G1) | Yes | **No** (single-node only) | **No** |
| Web Push device delivery | Yes | Key/subscribe endpoints only | **No** (requires HTTPS origin) |
| Physical mobile viewport audit (`320px`–`390px`) | Yes | Build only | **No** |
