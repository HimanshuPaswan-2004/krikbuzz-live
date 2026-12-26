# Krikbuzz Live — Real-Time AI Cricket Match Centre

A mobile-first, broadcast-grade cricket match centre engineered for **sub-second WebSocket fan-out**, **race-free reconnect replay**, **grounded anti-hallucination AI**, **over predictions with live leaderboard**, **AI-moderated fan chat**, and **all 3 bonus features working out of the box** (Web Push wicket alerts, Offline PWA scorecard, and Voice "Ask the match").

## What Makes This Stand Out

1. **Zero-Gap Reconnect Replay (Demoable Right in the Header!)** — Click **Test Replay** to intentionally drop the WebSocket for 8 seconds while the live match continues, then watch the client reconnect with `?since=<lastSeq>` and replay every missed delivery in strict ascending order before switching back to live.
2. **3-Layer Anti-Hallucination AI** — Every LLM answer and commentary line is constrained to a deterministic match-facts packet, checked by a numeric fact verifier (`backend/src/ai/guardrails.ts`), and paired with explicit source-ball sequence citations (`seq #12–#19`) and safe refusals for career/weather/trivia questions.
3. **Always-Monotonic Sequence Numbers Across Loops** — When the always-live `demo` T10 match finishes both innings and loops into a new cycle, `seq` keeps incrementing forever (`240 → 241`) so reconnecting clients and tests never see a backwards jump.
4. **Broadcast Visual Telemetry** — Pure-SVG **Win Probability Tug-of-War**, **Manhattan Over Chart**, **Wagon-Wheel Shot Radar**, clickable last-12-balls timeline, subtle Web Audio chimes (press `M`), and keyboard shortcuts (`1–5`).
5. **Dual-Engine Persistence** — Zero-config persistent SQLite (`node:sqlite`) locally; set `DATABASE_URL` to switch seamlessly to PostgreSQL (`pg`).
6. **G1 Multi-Instance Scale (Implemented & Ready for Multi-Node Validation)** — Optional Redis Pub/Sub bridge (`REDIS_URL`) + `docker-compose.yml` running **2 app nodes** behind Nginx (`ip_hash`). *Implemented and ready for multi-node validation; local verification ran single-node without Docker Compose.*
7. **G2 AI Innings Summary** — Automatically generates and broadcasts 3 grounded highlights when each innings finishes.
8. **All 3 Bonus Features Included** — Web Push notifications on wickets (`sw.js` + `web-push`; *VAPID & Service Worker handler implemented — end-to-end device delivery pending verification on deployed HTTPS origin*), offline-ready PWA scorecard (caches shell + live snapshot), and Voice "Ask the match" (`Web Speech API` + speech synthesis).

---

## Project Structure

```text
krikbuzz-live/
├── shared/                   # Shared TypeScript domain contracts & scoring helpers
│   └── types.ts
├── backend/                  # Express + ws WebSocket hub + ball simulator
│   ├── src/
│   │   ├── ai/               # Gemini/Groq/OpenRouter provider, guardrails, commentary, ask, summary, moderation
│   │   ├── cricket/          # Deterministic scoreboard engine, rosters, always-live simulator
│   │   ├── db/               # Dual adapters (Supabase/PostgreSQL + local SQLite)
│   │   ├── ws/               # Race-free replay hub (RAM ring buffer) + Redis Pub/Sub bridge (G1)
│   │   ├── scripts/          # 50-client WebSocket latency & fan-out benchmark
│   │   ├── app.ts            # REST API routes matching the required contract
│   │   ├── auth.ts           # scrypt password hashing + HS256 JWT + RBAC middleware
│   │   ├── config.ts         # Typed environment configuration
│   │   ├── index.ts          # Server bootstrap & graceful shutdown
│   │   ├── push.ts           # Web Push VAPID wicket notifications (Bonus)
│   │   └── rateLimit.ts      # Sliding-window rate limiter (5 msgs / 10s)
│   └── tests/                # Unit tests (engine, guardrails) & end-to-end contract tests
├── frontend/                 # React 19 + Vite 6 + Tailwind v4 mobile-first PWA
│   ├── public/               # PWA manifest, Service Worker (offline + push), icons, hero artwork
│   └── src/
│       ├── components/
│       │   ├── layout/       # Navbar, Sidebar
│       │   ├── pages/        # HomePage, AdminDashboardPage, ProfilePage
│       │   ├── match/        # ScoreHero, FeedTab, AnalyticsPanel, ScorecardTab, PredictTab, ChatTab, AskAiTab
│       │   └── ui/           # AuthModal, ReplayToast
│       ├── hooks/            # useMatchStream (WS reconnect replay, chimes, offline fallback)
│       └── lib/              # Typed REST client, offline cache, Web Audio chimes
├── infra/
│   └── nginx.conf            # ip_hash WebSocket load balancer for G1 multi-instance mode
├── Dockerfile
├── docker-compose.yml        # Postgres + Redis + 2 app nodes + Nginx
├── render.yaml               # 1-click Render deployment blueprint
├── ARCHITECTURE.md           # Deep walkthrough guide (replay, guardrails, 100k scaling)
└── README.md
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS v4, Lucide Icons, PWA Service Worker |
| Backend | Node.js 24, Express 4, `ws` WebSockets, TypeScript |
| Database | PostgreSQL (`pg`) in production, `node:sqlite` zero-setup fallback locally |
| Realtime Scale (G1) | Redis Pub/Sub (`redis`) + Nginx `ip_hash` WebSocket load balancer |
| AI | Gemini / Groq / OpenRouter provider adapter + deterministic grounded fallback + numeric fact verifier |
| Auth | `scrypt` per-user salted hashes (`timingSafeEqual`) + HS256 JWT Bearer auth |
| Testing | Node native test runner (`node:test`) unit + end-to-end contract tests + 50-client WS load verifier |

---

## Required API & WebSocket Contract

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Pings DB and returns `{ status: "ok" \| "degraded", dbConnected, dbLatencyMs, instanceId, db, redis, aiProvider, demoMatchSeq }` (`503` if DB unreachable) |
| `GET /api/metrics` | **Admin only**: real API latency (`p50/p95/max`), WS replay counts (RAM vs DB), AI LLM vs fallback, guardrail/moderation blocks, RSS memory |
| `GET /api/matches/:id/players` | Real batters & bowlers computed from stored cycle deliveries for player comparison |
| `POST /api/auth/signup` | `{ email, password, name }` → `201 { token, user }` (always assigns `role: "fan"`) |
| `POST /api/auth/login` | `{ email, password }` → `200 { token, user }` |
| `GET /api/auth/me` | Bearer token → `{ user }` |
| `GET /api/matches` | Lists matches with live scoreboard (includes always-live `demo`) |
| `GET /api/matches/:id` | Full match snapshot, **live match momentum**, batting/bowling cards, overs summary, FOW, innings summaries |
| `GET /api/matches/:id/balls?since=<seq>` | `{ balls: [...] }` strictly after `seq`, ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Replays missed balls (`type: "ball"`, increasing `seq`) before live deliveries |
| `POST /api/matches/:id/predictions` | Auth required: `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+` |
| `GET /api/matches/:id/leaderboard` | Ranked fans (10 exact, 3 adjacent, 0 wrong) |
| `POST /api/matches/:id/chat` | Auth required: `{ text }`, rate-limited **5 msgs / 10s** (`429`), AI-moderated (`422`) |
| `POST /api/matches/:id/ask` | `{ question }` → `{ answer, grounded, verified, refused, citations, factSummary }` |
| `POST /api/matches/:id/simulate` | **Admin only** (`401` unauth, `403` fan): triggers one delivery (optional overrides) |
| `GET /api/push/public-key` & `POST /api/push/subscribe` | Web Push VAPID wicket notifications |

---

## Quick Start (Local)

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000`. The app serves **both** the React PWA and Express/WebSocket server on the same origin with zero Docker or database setup required!

### Development Mode (Hot Reload)

```bash
# Terminal 1 (API + WS on :3000)
npm run dev:backend

# Terminal 2 (Vite SPA on :5173 with /api + /ws proxy)
npm run dev:frontend
```

### Multi-Instance G1 Mode (2 Nodes + Redis + Postgres)

```bash
docker compose up --build
```

Open `http://localhost:8080`. `app-1` runs the ball simulator, publishes every ball to Redis Pub/Sub, and `app-2` fans out to its connected fans in milliseconds.

---

## Environment Variables

Copy `.env.example` to `.env`:

- `PORT` (default `3000`)
- `JWT_SECRET` (required strong secret in production)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` (seeded admin account; public signup cannot become admin)
- `DATABASE_URL` (optional Postgres URL; leave empty for SQLite at `data/krikbuzz.db`)
- `REDIS_URL` (optional Redis URL for G1 multi-instance WebSocket fan-out)
- `SIMULATOR_INTERVAL_MS` (default `2600`, always < 3s)
- `AI_PROVIDER` (`gemini` | `groq` | `openrouter` | `none`) + corresponding API key
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (optional; auto-generated if omitted)

---

## Verification & Tests

```bash
# 20 automated tests (4 suites: engine, AI guardrails/moderation, HTTP/WS contract, Phase-2 reliability)
npm test

# 50-concurrent-WebSocket-client high-resolution benchmark (performance.now() RTT & fan-out spread)
npm run test:load -- http://localhost:3000 50
```

**Latest local verification (26 Dec 2026, `http://127.0.0.1:3000`, Supabase Postgres 17.12):**
- Automated test suite (`npm test`): **20 passed / 0 failed** (`1.72s`)
- 50-client WebSocket benchmark: **50/50 connected, 50/50 received**
  - Connect time `p50 / p95 / max`: **24.79 / 27.5 / 27.76 ms**
  - WS Ping/Pong RTT `p50 / p95 / max`: **2.45 / 5.17 / 8.93 ms**
  - Fan-out spread `p50 / p95 / max`: **1.92 / 3.63 / 3.74 ms**
  - Same-host clock delta `p50 / p95 / max`: **2 / 4 / 4 ms** (server `deliverLocal` fan-out previously observed at **3.45 ms**)
- AI quota note: After 5,050+ live deliveries, Gemini free-tier returned `HTTP 429`; the deterministic grounded fallback took over seamlessly with zero downtime.

> **Deployment status:** Verified locally against Supabase PostgreSQL 17.12. Public HTTPS deployment verification (health check, login, WSS live stream, device Web Push) is still required on the final hosted URL before submission.

## Deployment (Render / Railway / Fly.io)

Use the included [`Dockerfile`](./Dockerfile) and [`render.yaml`](./render.yaml). A single persistent Node container hosts the REST API, `/ws` WebSocket server, always-live ball simulator, and static React PWA — avoiding serverless WebSocket timeouts. Attach a free PostgreSQL database (Neon/Supabase/Render) via `DATABASE_URL` for durable production persistence across restarts.
