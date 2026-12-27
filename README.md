# Krikbuzz Live — Real-Time AI Cricket Match Centre

A mobile-first, real-time cricket match centre engineered for **sub-second WebSocket fan-out**, **race-free reconnect replay**, **grounded anti-hallucination AI** (`Gemini → Groq → Deterministic`), **over predictions with live leaderboard**, **AI-moderated fan chat**, **Offline PWA scorecard**, **Web Push wicket alerts**, and **Voice "Ask the Match"**.

## Live Deployment Links

- **Live Frontend (Vercel HTTPS):** https://krikbuzz-live-ph49.vercel.app
- **Live Backend Health (AWS EC2 HTTPS/WSS):** https://43.204.231.44.nip.io/api/health
- **GitHub Repository (Public):** https://github.com/HimanshuPaswan-2004/krikbuzz-live

## Test Logins (Hackathon Evaluation)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **Admin (Demo)** | `admin@krikbuzz.live` | `Admin@Krikbuzz2026` | Full access: Admin Dashboard, `/api/metrics`, manual ball simulation, simulator pause/resume, cycle reset, moderation audit logs |
| **Fan** | *Sign up via UI or `POST /api/auth/signup`* | *Your chosen password (min 6 chars)* | Live feed, predictions, leaderboard, fan chat, Ask the Match AI (public signup always enforces `role: "fan"`) |

> *Note: These are dedicated seeded demo credentials configured via `ADMIN_EMAIL` / `ADMIN_PASSWORD` (rotate after evaluation if desired).*

> **Status (27 Dec 2026):** **LIVE & VERIFIED** across **Vercel + AWS EC2 (Nginx + Let's Encrypt HTTPS/WSS + PM2) + Supabase PostgreSQL 17.12**. Redis Pub/Sub (G1) is implemented & Docker Compose ready; live EC2 currently runs cleanly in `single-node` mode.

---

## Table of Contents

1. [Project Overview & Purpose](#project-overview--purpose)
2. [Core Features (M1–M7, G1–G2, Bonus)](#core-features-m1m7-g1g2-bonus)
3. [Technology Stack](#technology-stack)
4. [Screenshots](#screenshots)
5. [Project Folder Structure](#project-folder-structure)
6. [Installation & Local Development](#installation--local-development)
7. [Environment Variables Reference](#environment-variables-reference)
8. [Authentication & RBAC](#authentication--rbac)
9. [API & WebSocket Contract](#api--websocket-contract)
10. [WebSocket Connection & Replay Architecture](#websocket-connection--replay-architecture)
11. [Redis Pub/Sub Architecture (Optional G1)](#redis-pubsub-architecture-optional-g1)
12. [Zero-Cost AI Provider Chain](#zero-cost-ai-provider-chain)
13. [Testing Commands & Verified Results](#testing-commands--verified-results)
14. [Live Production Deployment Architecture](#live-production-deployment-architecture)
15. [AI Usage Log](#ai-usage-log)
16. [Troubleshooting & Known Limitations](#troubleshooting--known-limitations)

---

## Project Overview & Purpose

**Krikbuzz Live** demonstrates how to serve live sports telemetry reliably to concurrent fans on mobile networks:
- Every delivery is stored with a **strictly monotonic sequence number (`seq`)** that never resets across looping match cycles.
- Reconnecting fans send `?since=<lastSeq>` and receive missed deliveries **in exact order with zero gaps or duplicates** before live frames resume.
- Scoreboards, overs (legal balls only), run rates, prediction points, and leaderboards are computed strictly by **deterministic TypeScript + PostgreSQL** — AI never invents or alters stats.
- The AI stack operates on a **₹0 budget** with automatic circuit-breaker failover (`Gemini → Groq → Deterministic`), selective ball commentary, rolling RPM/RPD request budgets, and bounded TTL caching.

---

## Core Features (M1–M7, G1–G2, Bonus)

| ID | Feature | Status | Details |
| --- | --- | --- | --- |
| **M1** | **Auth & Roles** | Implemented & Locally Tested | `scrypt` salted password hashing (`timingSafeEqual`), HS256 JWT Bearer auth. Public signup always assigns `fan`; admin routes return `401`/`403` server-side. |
| **M2** | **Live Feed & Data Model** | Implemented & Locally Tested | Always-live `demo` T10 match (`SIMULATOR_INTERVAL_MS`, looping forever), exact legal-ball overs, strike rotation, extras, CRR/RRR, Manhattan/Wagon-Wheel SVGs, match momentum analytics. |
| **M3** | **Realtime WS & Replay** | Implemented & Locally Tested | `/ws?matchId=<id>&since=<seq>`, RAM snapshot cache + 250-ball ring buffer + DB overflow resync, jittered exponential backoff reconnect, `ConnectionStatus` (`LIVE`/`SYNCING`/`RECONNECTING`/`OFFLINE`). |
| **M4** | **Predictions & Leaderboard** | Implemented & Locally Tested | Buckets `0-5`, `6-10`, `11+`, server locking once over starts (`409`), DB `UNIQUE` constraint prevents concurrent duplicates, `10`/`3`/`0` scoring, live leaderboard updates. |
| **M5** | **Fan Chat & Moderation** | Implemented & Locally Tested | Realtime WS chat, sliding-window rate limit (**5 msgs / 10s** → `429`), hybrid EN + Hinglish abuse filter (`422`), admin audit log (`moderation_logs`). |
| **M6** | **AI Commentary & Ask Match** | Implemented & Locally Tested | Async non-blocking selective commentary (`Gemini → Groq → Deterministic`), innings summaries, 3-layer grounded *Ask the Match* with citations, false-premise correction, and explicit refusals for unsupported stats. |
| **M7** | **Product Quality & UX** | Implemented & Locally Tested | 8-page white/emerald responsive UI, loading/empty/error states, keyboard shortcuts, `aria-live`, focus rings. *(Physical mobile viewport screenshots pending.)* |
| **G1** | **Multi-Instance Redis Pub/Sub** | Implemented (Not Multi-Node Tested) | Optional Redis 7 bridge (`backend/src/ws/redis.ts`) + `docker-compose.yml` + `infra/nginx.conf`. *Single-node verified; 2-container live test pending.* |
| **G2** | **AI Innings Summary** | Implemented & Locally Tested | Generates and persists 3 grounded highlights when each innings completes. |
| **Bonus 1** | **Wicket Push Alerts** | Implemented (HTTPS Device Test Pending) | `web-push` VAPID keys + subscription endpoints + Service Worker `push` handler. *Device delivery requires public HTTPS origin.* |
| **Bonus 2** | **Offline PWA Scorecard** | Implemented & Locally Tested | `manifest.webmanifest`, Service Worker shell/API cache, `localStorage` snapshot fallback with timestamp & reconnect action. |
| **Bonus 3** | **Voice "Ask the Match"** | Implemented (Browser Mic Dependent) | Web Speech API (`en-IN`) voice input + `speechSynthesis` read-aloud. |

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS v4, Lucide Icons, Service Worker PWA |
| **Backend** | Node.js 24 (`>=22.0.0`), Express 4, `ws` 8, TypeScript |
| **Database** | PostgreSQL (`pg` — Supabase PostgreSQL 17.12 in target setup); zero-config `node:sqlite` (WAL) fallback locally |
| **Realtime Scale (G1)** | Optional Redis 7 Pub/Sub (`redis` 4) + Nginx (`ip_hash` WebSocket load balancing) |
| **AI Chain (₹0)** | Google Gemini (`gemini-3.8-flash`) → Groq (`openai/gpt-oss-20b`) → Deterministic Grounded Engine |
| **Auth & Security** | Native `crypto.scrypt` + HS256 JWT + sliding-window rate limiters + CORS origin allowlist |
| **Push** | `web-push` (VAPID) |
| **Testing** | Node native `node:test`, `tsx`, custom 50-client WS churn load tester |

---

## Screenshots

> Add real screenshots after public HTTPS deployment (or capture locally from `http://localhost:3000`).

| View | Placeholder |
| --- | --- |
| Home & Hero | `![Home Page](docs/screenshots/home.png)` *(pending capture)* |
| Live Match Centre (Desktop & Mobile) | `![Live Match Centre](docs/screenshots/match-centre.png)` *(pending capture)* |
| Scorecard & Analytics | `![Scorecard](docs/screenshots/scorecard.png)` *(pending capture)* |
| Predictions & Leaderboard | `![Predictions](docs/screenshots/predictions.png)` *(pending capture)* |
| Ask the Match AI & Fan Chat | `![Ask AI & Chat](docs/screenshots/ask-chat.png)` *(pending capture)* |
| Admin Dashboard & Telemetry | `![Admin Dashboard](docs/screenshots/admin.png)` *(pending capture)* |

---

## Project Folder Structure

```text
krikbuzz-live/
├── shared/
│   └── types.ts                         # Shared domain types, bucket scoring, formatOvers()
├── backend/
│   ├── src/
│   │   ├── ai/
│   │   │   ├── provider.ts              # Gemini -> Groq -> null chain, circuit breaker, single-flight lock, rolling RPM/RPD budgets
│   │   │   ├── commentary.ts            # Selective async commentary, dedup by (matchId, seq), deterministic fallback
│   │   │   ├── ask.ts                   # Grounded Q&A, compact score prompt, TTL cache, false-premise correction
│   │   │   ├── guardrails.ts            # Numeric fact verifier & out-of-scope refusal detector
│   │   │   ├── summary.ts               # G2 innings summary (3 grounded highlights)
│   │   │   └── moderation.ts            # EN + Hinglish abuse filter + optional LLM check
│   │   ├── cricket/
│   │   │   ├── rosters.ts               # India XI & Australia XI T10 squads
│   │   │   ├── engine.ts                # Scoreboard, cards, win probability, match momentum
│   │   │   └── simulator.ts             # Always-live weighted delivery loop & strike rotation
│   │   ├── db/
│   │   │   ├── types.ts                 # Database repository interface
│   │   │   ├── postgres.ts              # PostgreSQL pool, migrations, ping(), pool error handler
│   │   │   ├── sqlite.ts                # Zero-config WAL SQLite adapter (node:sqlite)
│   │   │   └── index.ts                 # Selects Postgres when DATABASE_URL is set, else SQLite
│   │   ├── ws/
│   │   │   ├── hub.ts                   # Race-free replay hub, RAM snapshot cache, 250-ball ring buffer
│   │   │   └── redis.ts                 # Optional Redis Pub/Sub bridge (G1)
│   │   ├── scripts/
│   │   │   ├── loadTest.ts              # Configurable 50-client WS load & churn benchmark
│   │   │   └── aiJudgmentTest.ts        # 16 simulated/deterministic cases + optional --real smoke test
│   │   ├── app.ts                       # Express REST API, RBAC, rate limiters, metrics middleware
│   │   ├── auth.ts                      # scrypt + HS256 JWT + requireAuth/requireAdmin/optionalAuth
│   │   ├── config.ts                    # Typed environment loader
│   │   ├── index.ts                     # Server bootstrap, admin seed, graceful shutdown
│   │   ├── metrics.ts                   # Rolling API/WS/AI telemetry buffers
│   │   ├── push.ts                      # Web Push VAPID wicket notifier
│   │   └── rateLimit.ts                 # Sliding-window rate limiter
│   └── tests/
│       ├── engine.test.ts               # Unit: overs, extras, scoring, win probability
│       ├── guardrails.test.ts           # Unit: numeric verifier, refusals, moderation
│       ├── contract.test.ts             # E2E: HTTP + WS required contract (M1–M6b)
│       ├── reliability.test.ts          # Strike rotation, momentum, prediction races, DB outage, restart seq
│       ├── ws-production.test.ts        # 10 WS reconnect/replay scenarios + 3 clients + >250-ball overflow
│       ├── ai-optimization.test.ts      # 100 routine balls, dedup, cache invalidation, compact prompt, RPM/RPD
│       └── circuit-breaker.test.ts      # Single-flight HALF_OPEN lock, recovery, transition logs
├── frontend/
│   ├── public/                          # hero-stadium.jpg, icon.svg, manifest.webmanifest, sw.js
│   └── src/
│       ├── components/layout/           # Navbar.tsx, Sidebar.tsx
│       ├── components/match/            # ScoreHero, FeedTab, AnalyticsPanel, ScorecardTab, PredictTab, ChatTab, AskAiTab
│       ├── components/pages/            # HomePage, AdminDashboardPage, ProfilePage
│       ├── components/ui/               # AuthModal, ConnectionStatus, ReplayToast
│       ├── hooks/useMatchStream.ts      # WS auto-reconnect (jittered backoff), replay, offline fallback
│       ├── lib/                         # api.ts (split-origin aware), offline.ts, sound.ts
│       ├── App.tsx                      # App shell, navigation, keyboard shortcuts, push toggle
│       ├── index.css                    # White & emerald-green responsive design system
│       ├── main.tsx                     # Root mount & Service Worker registration
│       ├── types.ts                     # Frontend types
│       └── vite-env.d.ts                # VITE_API_BASE_URL & VITE_WS_URL env types
├── infra/nginx.conf                     # Nginx ip_hash + /ws Upgrade reverse proxy
├── reports/                             # Latest generated load-test & AI judgment reports
├── Dockerfile                           # Multi-stage node:24-alpine container
├── docker-compose.yml                   # Local G1 showcase (Postgres + Redis + 2 nodes + Nginx)
├── render.yaml                          # Alternative single-container Render blueprint
├── vercel.json                          # Vercel Vite SPA build & rewrite config
├── .env.example                         # Placeholder-only environment template
├── ARCHITECTURE.md                      # Deep architecture & planned deployment guide
└── README.md
```

---

## Installation & Local Development

### Prerequisites
- Node.js `>=22.0.0` (tested on Node.js `24.18.1`)
- npm

### Single-Origin Production Build (Local)
```bash
npm install
cp .env.example .env    # Optional: runs on SQLite + deterministic AI without editing .env
npm run build
npm start
```
Open `http://localhost:3000`. Express serves both the REST/WS backend and the built React PWA.

### Development Mode (Hot Reload)
```bash
# Terminal 1 — Backend API + WebSocket on :3000
npm run dev:backend

# Terminal 2 — Vite SPA on :5173 (proxies /api and /ws to :3000)
npm run dev:frontend
```

### Multi-Instance G1 Mode (Docker Compose, Not Yet Live-Verified Locally)
```bash
docker compose up --build
```
Serves on `http://localhost:8080` (`app-1` runs the simulator; `app-2` receives deliveries via Redis Pub/Sub).

---

## Environment Variables Reference

Copy `.env.example` to `.env`. **Never commit `.env` or share real credentials.**

| Variable | Required | Default / Placeholder | Purpose |
| --- | --- | --- | --- |
| `PORT` | Optional | `3000` | HTTP + WebSocket listen port |
| `NODE_ENV` | Optional | `development` | Set to `production` when deployed |
| `INSTANCE_ID` | Optional | `node-<hex>` | Node identifier in `/api/health`, WS snapshots, and Redis loop suppression |
| `CLIENT_ORIGIN` | Optional | `*` | Allowed CORS origin(s), comma-separated (set to exact Vercel URL in production) |
| `JWT_SECRET` | **Required (prod)** | placeholder in `.env.example` | Strong random secret used to sign/verify HS256 JWTs |
| `ADMIN_EMAIL` | Optional | seeded admin email | Seeded server-side admin login email |
| `ADMIN_PASSWORD` | **Required (prod)** | set strong value in `.env` | Seeded server-side admin password |
| `ADMIN_NAME` | Optional | `Match Referee` | Display name for seeded admin account |
| `DATABASE_URL` | Optional (prod: **Req**) | empty (SQLite fallback) | PostgreSQL connection string (e.g. Supabase Session Pooler `:5432`) |
| `SQLITE_PATH` | Optional | `data/krikbuzz.db` | Local SQLite file path when `DATABASE_URL` is empty |
| `REDIS_URL` | Optional | empty (single-node) | Redis Pub/Sub URL for G1 multi-instance WS scaling |
| `SIMULATOR_INTERVAL_MS` | Optional | `2600` (min `500`) | Interval between simulated deliveries on `demo` |
| `SIMULATOR_AUTO_START` | Optional | `true` | Set `false` on secondary replicas so only 1 node simulates balls |
| `DEMO_MAX_OVERS` | Optional | `10` (range `2..20`) | Overs per innings for the looping `demo` match |
| `AI_PROVIDER` | Optional | `gemini` | Primary AI provider (`gemini` \| `groq` \| `openrouter` \| `none`) |
| `AI_FALLBACK_PROVIDER` | Optional | `groq` | Secondary AI provider when primary fails or cools down |
| `GEMINI_API_KEY` | Optional | empty | Google AI Studio API key (free tier) |
| `GEMINI_MODEL` | Optional | `gemini-3.8-flash` | Gemini model ID |
| `GEMINI_RPM_LIMIT` | Optional | `5` | Conservative rolling 60s request budget for optional Gemini calls |
| `GEMINI_RPD_LIMIT` | Optional | `100` | Conservative rolling 24h request budget for optional Gemini calls |
| `GROQ_API_KEY` | Optional | empty | Groq API key (free tier) |
| `GROQ_MODEL` | Optional | `openai/gpt-oss-20b` | Groq model ID (`reasoning_effort: "low"`, `max_tokens >= 256`) |
| `GROQ_RPM_LIMIT` | Optional | `12` | Conservative rolling 60s request budget for optional Groq calls |
| `GROQ_RPD_LIMIT` | Optional | `250` | Conservative rolling 24h request budget for optional Groq calls |
| `OPENROUTER_API_KEY` | Optional | empty | Legacy optional provider key (not used in default chain) |
| `OPENROUTER_MODEL` | Optional | `meta-llama/llama-3.1-8b-instruct:free` | Legacy optional model ID |
| `AI_MAX_RETRIES` | Optional | `1` (range `0..2`) | Bounded retries for transient `5xx`/network errors only |
| `AI_CACHE_TTL_SECONDS` | Optional | `300` (range `10..3600`) | Ask Match bounded cache entry TTL |
| `VAPID_PUBLIC_KEY` | Optional | auto-generated | Web Push VAPID public key |
| `VAPID_PRIVATE_KEY` | Optional | auto-generated | Web Push VAPID private key |
| `VAPID_SUBJECT` | Optional | `mailto:admin@krikbuzz.live` | VAPID contact URI |
| `VITE_API_BASE_URL` | Optional (Vercel) | empty (same-origin) | Full backend HTTPS origin for split-origin builds (e.g. `https://api.example.com`) |
| `VITE_WS_URL` | Optional (Vercel) | derived from `VITE_API_BASE_URL` | Explicit WebSocket endpoint (e.g. `wss://api.example.com/ws`) |

---

## Authentication & RBAC

- **Password hashing:** `crypto.scrypt` with per-user random salt, compared with `crypto.timingSafeEqual`.
- **Tokens:** HS256 JWT Bearer tokens (7-day expiry) passed in `Authorization: Bearer <token>`.
- **Role enforcement:**
  - `POST /api/auth/signup` **always** assigns `role: "fan"`, ignoring any client-supplied role.
  - Admin accounts are seeded exclusively from server environment variables (`ADMIN_EMAIL` / `ADMIN_PASSWORD`).
  - Admin-only routes enforce `401` (unauthenticated) and `403` (authenticated `fan`) via `requireAdmin`.

---

## API & WebSocket Contract

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Real `db.ping()` health check (`200 ok` / `503 degraded`), `db`, `dbLatencyMs`, `redis`, `aiProvider`, `aiChain`, `demoMatchSeq`, `connectedClients` |
| `GET /api/metrics` | **Admin** | Rolling API latency (`p50/p95/max`), `4xx/5xx`, WS replay counts, sanitized `aiProviders` (circuit state, cooldown, rolling budget usage), RSS MB |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (forces `fan`; duplicate → `409`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { token, user }` (`401` invalid creds) |
| `GET /api/auth/me` | Bearer | Returns `{ user }` |
| `GET /api/matches` | Public | Lists matches with live scoreboard (includes always-live `demo`) |
| `GET /api/matches/:id` | Public | Full snapshot: `match`, `scoreboard`, `momentum`, `battingCard`, `bowlingCard`, `oversSummary`, `fallOfWickets`, `inningsSummaries`, `recentBalls` |
| `GET /api/matches/:id/players` | Public | Real cycle batters & bowlers for Player Comparison |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls, lastSeq }` strictly after `seq`, ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Sends `snapshot`, replays missed `type: "ball"` frames ascending before live deliveries; supports `ping`/`pong` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`); `409` if over started or duplicate |
| `GET /api/matches/:id/predictions/me` | Bearer | Current user's pending & scored predictions |
| `GET /api/matches/:id/leaderboard` | Public | Ranked fans (`10` exact, `3` adjacent, `0` far, streak tracking) |
| `GET /api/matches/:id/chat` | Public | Recent persisted chat history (`?limit=`) |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` → `201` + WS broadcast; `429` (>5 msgs/10s); `422` (AI moderation block) |
| `POST /api/matches/:id/ask` | Optional | `{ question }` → `{ answer, grounded, verified, refused, source, citations, factSummary, latencyMs, generatedAt, seqRange, verificationNote }` (`429` >20 req/min/user) |
| `POST /api/matches/:id/simulate` | **Admin** | Triggers one delivery (optional overrides) |
| `POST /api/matches/:id/simulator/toggle` | **Admin** | Pauses/resumes the always-live simulator loop |
| `POST /api/matches/:id/reset` | **Admin** | Starts next match cycle while keeping `seq` monotonic |
| `GET /api/matches/:id/moderation-logs` | **Admin** | Blocked chat audit trail |
| `GET /api/push/public-key` | Public | Returns `{ enabled, publicKey }` for Web Push subscription |
| `POST /api/push/subscribe` | Optional | Persists a browser Push subscription |
| `DELETE /api/push/subscribe` | Optional | Removes a browser Push subscription |

---

## WebSocket Connection & Replay Architecture

1. Client opens `/ws?matchId=demo&since=<lastSeq>`.
2. Hub registers the socket in `state = "syncing"` with an empty `buffer`.
3. Any live ball broadcast during replay is pushed into `client.buffer`.
4. Missed balls are served from the **250-ball RAM ring buffer** (`replayMode: "ring"`), or from PostgreSQL/SQLite if older than 250 balls (`replayMode: "db"`, `resynced: true`). Future cursors safely reset to `lastSeq`.
5. Buffered live frames drain in ascending order, skipping any `seq <= lastSentSeq`.
6. Socket transitions to `state = "live"`. On disconnect, the frontend hook (`useMatchStream.ts`) reconnects with **exponential backoff + jitter** (`600ms → 15s`, `[0.7x..1.3x]`) and updates the live `ConnectionStatus` badge (`LIVE`, `SYNCING`, `RECONNECTING`, `OFFLINE`).

---

## Redis Pub/Sub Architecture (Optional G1)

- Implemented in `backend/src/ws/redis.ts` using channel `krikbuzz:match-events`.
- When `REDIS_URL` is **empty**, the hub runs cleanly in single-node mode (`redis: "single-node"`).
- When `REDIS_URL` is **set**, every local WS broadcast is published with `{ origin: instanceId, matchId, payload }`; sibling replicas skip self-origin messages and fan out remote messages to their own connected clients.
- *Status:* Implemented and ready for multi-node validation; **not yet runtime-tested across 2 live containers in this environment**.

---

## Zero-Cost AI Provider Chain

```text
Gemini (gemini-3.8-flash)
   │  429 / quota / 401 / 403 / timeout / 5xx / local RPM-RPD budget hit
   ▼
Groq (openai/gpt-oss-20b · reasoning_effort=low · max_tokens>=256)
   │  429 / quota / 401 / 403 / timeout / failure / local RPM-RPD budget hit
   ▼
Deterministic Grounded Engine (local, zero cost, zero latency)
```

- **Circuit breaker & single-flight recovery:** `429` opens the circuit immediately respecting `Retry-After` / `retryDelay` (clamped `[5s, 600s]`). After cooldown, `HALF_OPEN` allows **exactly one** recovery probe (`probeInFlight` lock released in `finally`); concurrent calls fall straight through to Groq. Sanitized `[ai:circuit]` logs record transitions without secrets.
- **Quota optimizations:** Dot balls, singles, doubles, triples, wides, and plain no-balls use deterministic commentary (`0` AI calls). AI runs only for wickets, fours, sixes, milestones, innings summaries, and Ask Match queries. Balls already carrying valid commentary and duplicate `${matchId}:${seq}` events are skipped. Score-only Ask Match queries use compact JSON prompts (`maxTokens: 120`) and a bounded 250-entry TTL cache invalidated on every new delivery.
- **Transparency:** UI (`FeedTab.tsx`) distinguishes **`Gemini`**, **`Groq`**, **`Deterministic`**, and **`Fallback`** badges.

---

## Testing Commands & Verified Results

```bash
# TypeScript type check
npx tsc --noEmit -p tsconfig.json

# Production builds (frontend + backend)
npm run build

# M1–M7 regression suite (20 tests, 4 suites)
npm test

# WebSocket replay, reconnect, restart & >250-ball overflow suite (3 suites, 10 scenarios)
npm run test:ws-production

# Circuit-breaker single-flight recovery & AI optimization tests (mocked, zero quota)
node --import tsx --test backend/tests/circuit-breaker.test.ts backend/tests/ai-optimization.test.ts

# AI judgment & provider failure-chain suite (16 simulated/deterministic cases)
npm run test:ai-judgment

# Optional real-provider smoke check (consumes 1 tiny request per configured key)
npm run test:ai-judgment -- --real

# Configurable WebSocket load & churn benchmark (writes reports/load-test-report.{json,md})
npm run test:load -- --url=http://127.0.0.1:3000 --clients=50 --duration=14 --reconnect-pct=20 --mode=churn
```

### Latest Verified Results (27 Dec 2026)

| Suite / Benchmark | Environment | Result |
| --- | --- | --- |
| Live E2E Production Verification | **PUBLIC** (Vercel + EC2 + Supabase PG) | **`22 / 22 PASS`** (HTML, PWA, CORS `204`, auth/RBAC, advancing `seq`, WSS replay `21.8 ms` RTT, predictions `201`/`409`, chat `422`/`201`, Ask Match, Push VAPID) |
| **50-client Public WSS Churn Benchmark** ([load-test-report.md](./reports/load-test-report.md)) | **PUBLIC_REMOTE** (`wss://43.204.231.44.nip.io`) | **`50/50` connected**, **`10/10` reconnected**, **`0` gaps/dupes/errors**, connect `p50/p95/p99`: `209.58 / 221.15 / 229.65 ms`, Ping RTT: **`19.83 / 21.59 / 22.92 ms`**, fan-out spread: **`7.95 / 15.38 / 16.64 ms`** |
| `npm run build` | Local | **PASS** — Frontend `1.57 kB` HTML / `48.88 kB` CSS / `361.03 kB` JS; Backend `0` errors |
| `npm test` (M1–M7) | Local (SQLite) | **`20 / 20 PASS`** |
| `npm run test:ws-production` | Local (SQLite) | **`3 / 3 PASS`** (Scenarios 1–10 + 3 staggered clients + >250-ball overflow) |
| `circuit-breaker.test.ts` + `ai-optimization.test.ts` | Local (mocked) | **`10 / 10 PASS`** (zero real API calls) |
| `npm run test:ai-judgment` | Local (simulated/deterministic) | **`16 / 16 PASS`** (`reports/ai-judgment-report.md`) |

---

## Live Production Deployment Architecture

- **Frontend (LIVE):** **Vercel** (`https://krikbuzz-live-ph49.vercel.app`) — builds `dist/frontend` via `vercel.json`, SPA rewrite, sets `VITE_API_BASE_URL=https://43.204.231.44.nip.io` and `VITE_WS_URL=wss://43.204.231.44.nip.io/ws`. Vercel serves static assets only and does **not** proxy API/WS traffic.
- **Backend (LIVE):** **AWS EC2** (`https://43.204.231.44.nip.io`, Ubuntu 24.04 LTS, Node.js 24, Express 4, `ws`, managed by **PM2** with `pm2 save`). The browser connects **directly** to EC2 over HTTPS/WSS with `CLIENT_ORIGIN=https://krikbuzz-live-ph49.vercel.app`.
- **Reverse Proxy & SSL (LIVE):** **Nginx** (WebSocket `Upgrade` headers, `proxy_read_timeout 3600s`) + **Certbot / Let's Encrypt** (`HTTPS` + `WSS`).
- **Database (LIVE):** **Supabase PostgreSQL 17.12** (Session Pooler `:5432`, `~122 ms` ping, `33,500+` monotonic deliveries persisted).
- **AI Chain (LIVE):** `aiProvider: "gemini"`, `aiChain: ["gemini", "groq"]`, with automatic failover to the deterministic grounded engine on `429`/timeout/quota exhaustion.
- **Redis 7 (Optional G1):** Code + 2-node `docker-compose.yml` + `infra/nginx.conf` ready; currently runs cleanly in `single-node` mode on EC2.
- **Alternative single-container blueprints:** [`Dockerfile`](./Dockerfile) and [`render.yaml`](./render.yaml) are also included.

---

## AI Usage Log

Built solo with AI-assisted pair programming (**Antigravity / Gemini coding assistant**) and verified line-by-line:
- **Used AI for:** Scaffolding boilerplate components, refactoring UI layout, generating initial unit/load test templates, drafting documentation, and reviewing edge-case fixes.
- **Manually reviewed, tested & debugged:**
  - Verified strike rotation on plain no-balls, single wides, and byes.
  - Replaced coarse clock delta with `performance.now()` RTT/spread measurements in `loadTest.ts`.
  - Fixed `openai/gpt-oss-20b` reasoning-token truncation (`reasoning_effort: "low"`, `max_tokens >= 256`).
  - Added single-flight `HALF_OPEN` recovery lock (`probeInFlight`) + rolling RPM/RPD budgets in `provider.ts`.
  - Added non-JSON API response guard in `api.ts` after diagnosing a Vercel SPA white screen when `VITE_API_BASE_URL` was unset.
  - Hardened `CANNOT_ANSWER.` handling in `ask.ts` and ran all local + live production EC2/Vercel verification suites.

---

## Troubleshooting & Known Limitations

- **Gemini / Groq `HTTP 429` free-tier limits:** Both providers enforce account-specific free-tier quotas. Circuit breakers automatically protect both providers, fail over across `Gemini → Groq → Deterministic`, and auto-recover after cooldown with zero downtime.
- **In-memory state:** Rate limiters, Ask Match cache, rolling RPM/RPD budgets, circuit breakers, and `probeInFlight` locks are per Node process. Multi-replica deployments should coordinate these via Redis.
- **Mixed content (Browser on Vercel HTTPS calling EC2):** Vercel does **not** proxy API/WS traffic; the browser connects directly to EC2 via `VITE_API_BASE_URL` / `VITE_WS_URL`. Browsers block plain `http://` and `ws://` requests from `https://*.vercel.app`, so EC2 terminates TLS via Nginx + Certbot (`https://` + `wss://`).
- **Not yet externally tested:** 2-container Redis multi-node runtime (`G1`, live EC2 runs `single-node`), browser-device Push notification delivery click test, and physical mobile device screenshots (`320px`–`390px`).
- **Credential rotation:** Rotate any API keys or database passwords after the evaluation window and update EC2 `.env` (`pm2 restart krikbuzz-backend --update-env`).
