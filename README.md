# AWS University Quiz — Dual-Screen Live Multiplayer Platform

Real-time dual-screen quiz platform built with **React + Vite (JavaScript, HTML, CSS)** and **Express + WebSockets (`ws`)**, designed for **Vercel Free Tier (Fluid Compute)** and hundreds of concurrent attendees.

## Architecture

- **`/packages/shared`**: Shared constants, symbol palette (`▲ ◆ ● ■`), EN/FR bilingual content helpers (`i18n.js`), nickname sanitization, profanity filter & case-insensitive uniqueness helpers, and unit-tested scoring engine (`scoring.test.js`).
- **`/packages/backend`**: Express REST API + `ws` WebSocket server + strict finite state machine (`DRAFT -> LOBBY_OPEN -> LOBBY_FROZEN -> QUESTION_PREVIEW -> QUESTION_ACTIVE -> QUESTION_REVEAL -> PODIUM_FINAL`).
  - Uses **Upstash Redis** (`REDIS_URL`) for atomic `SET NX` answer idempotency and cross-instance Pub/Sub broadcasts when deployed on Vercel.
  - Falls back automatically to an **In-Memory Store** for zero-config local development and testing.
- **`/packages/frontend`**: React + Vite SPA with 5 views:
  - `/` — Player Join Page (Room Code + Nickname only — no public host button)
  - `/host` — Protected Host Portal (requires `ADMIN_ACCESS_KEY` passcode to create a quiz)
  - `/stage/:sessionId` — High-contrast AWS Stage Projector Display (`#0F1B2A` / `#FF9900`, `EN` / `FR` switcher, QR code, 5s lobby polling, smooth countdown, 2×2 options grid, distribution bars, Top 5 Leaderboard, Top 3 Fireworks Podium)
  - `/play/:sessionId` — Mobile Player Controller (EN/FR switcher, `100dvh` locked viewport, Screen Wake Lock, haptic feedback, symbol-only 2×2 pad, exponential backoff WebSocket reconnect)
  - `/admin/:sessionId` — Host Control Deck (`Space`/`→` keyboard shortcuts, bilingual EN/FR question editor + dynamic EN ↔ FR auto-translation, JSON import/export, Co-Host invite link)
- **`/api/index.js` & `vercel.json`**: Vercel Fluid Compute entry point serving both HTTP REST routes and `/ws` WebSocket upgrades alongside the built frontend.
- **`/scripts/load-test.mjs`**: Concurrency load test registering 300 virtual players, opening 300 WebSockets, and firing 300 simultaneous `SUBMIT_ANSWER` events + 300 duplicate replay probes.

---

## Local Development

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`

### Run Unit Tests

```bash
npm test
```

### Run 300-Player Concurrency Load Test

```bash
npm run load-test
```

### Production Build Check

```bash
npm run build
```

---

## Deploying to Vercel Free Tier (for Hundreds of Users)

1. **Create a Free Upstash Redis Database** (500k commands/month free):
   - Copy the **Redis TCP URL** (`rediss://default:...@....upstash.io:6379`).
   - *Why?* Vercel Fluid Compute may spin up multiple serverless function instances under 200–500+ concurrent users. Redis ensures shared atomic state, duplicate-answer locking, and cross-instance WebSocket Pub/Sub.
2. **Import your GitHub repo in Vercel**:
   - Framework Preset: **Other** (Vercel reads `vercel.json` automatically).
   - Verify **Fluid Compute** is enabled in Vercel Project Settings -> Functions.
3. **Add Environment Variables in Vercel**:
   - `REDIS_URL`: your Upstash `rediss://...` connection string
   - `JWT_SECRET`: a strong random string (e.g., 32+ characters)
   - `ADMIN_ACCESS_KEY`: your private host passcode (required on `/host` to create new quiz sessions)
4. **Deploy!** Vercel serves the React static bundle from CDN and routes `/api/*` and `/ws` to `api/index.js`.
