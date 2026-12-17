# FlowPilot — Automated Website Audit & AI Optimization SaaS

FlowPilot is a full-stack TypeScript MERN subscription SaaS built with **Next.js (App Router)**, **Express**, **MongoDB/Mongoose**, a **MongoDB-backed background job queue**, **Razorpay test-mode + mock billing**, a **live HTTP/Cheerio audit engine**, and **free-tier AI suggestions with deterministic fallback**.

---

## Architecture Overview

```mermaid
flowchart LR
  User["Browser (Next.js App Router)"] -->|"JWT in memory + httpOnly refresh cookie"| API["Express REST API (/api/v1)"]
  API -->|"Mongoose"| Mongo[("MongoDB / Atlas M0")]
  API -->|"Checkout / Webhook"| Billing["BillingProvider (Razorpay Test / Mock)"]
  Cron["node-cron Scheduler (1m tick)"] -->|"Enqueue due + recover stale"| Mongo
  Worker["Background Worker Loop"] -->|"Atomic claim (Business priority first)"| Mongo
  Worker -->|"SSRF-guarded crawl + robots.txt"| Target["Live Public Website"]
  Worker -->|"Structured report JSON"| AI["AIProvider (Groq / Gemini / OpenRouter / Rule Fallback)"]
  AI -->|"Save AISuggestion"| Mongo
```

---

## Local Setup (< 10 Minutes)

### Prerequisites
- **Node.js** `>= 20` (tested on Node 22 / 26)
- **npm** `>= 10`
- **MongoDB**: either Docker (`docker compose up -d`) OR a local `mongod` instance OR a free **MongoDB Atlas M0** connection string.

### 1. Install Dependencies & Build Shared Package
```bash
git clone https://github.com/aditya-gaikwad-27/flowpilot.git
cd flowpilot
cp .env.example .env
npm install
npm run build:shared
```

### 2. Start Local MongoDB (Docker)
```bash
docker compose up -d
```
*(Or set `MONGODB_URI` in `.env` to your MongoDB Atlas M0 URI or local `mongod` URI.)*

### 3. Seed Demo Data
Creates the demo user on the Pro plan and one real website (`https://example.com`) with **no fabricated audit reports**:
```bash
npm run seed
```
*(Optional: to seed or rotate a local admin user, pass `SEED_ADMIN_EMAIL` and a 12+ char `SEED_ADMIN_PASSWORD` via environment variables; admin creation is skipped when unset.)*

### 4. Run Development Servers
In two terminals (or run `ENABLE_WORKER=true` in the API process as configured in `.env.example`):
```bash
# Terminal 1: Express API + embedded scheduler/worker (http://localhost:4000)
npm run dev:api

# Terminal 2: Next.js Frontend (http://localhost:3000)
npm run dev:web
```
*(To run the background worker as a separate process, set `ENABLE_WORKER=false` in `.env` and run `npm run worker` in a third terminal.)*

---

## Seeded Test Account (Assessment Demo Only)

| Role | Email | Password | Plan |
| --- | --- | --- | --- |
| Demo User | `demo@flowpilot.local` | `DemoPass123!` | Pro |

> Admin credentials are never published in documentation or seeded with hardcoded defaults. Pass `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` explicitly when running `npm run seed` to create or rotate an admin account.

---

## Billing & AI Modes (Zero-Cost / Zero-Key Ready)

### Payment Testing
- **Razorpay Test Mode (Active on Live Production Deployment)**:
  1. When `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are set (as on `https://flowpilot-fodr.onrender.com`), `/billing` launches Razorpay Test Mode Checkout.
  2. Callbacks (`POST /api/v1/billing/razorpay/verify`) and webhooks (`POST /api/v1/billing/webhook`) verify HMAC SHA-256 signatures and process events idempotently.
- **Mock Billing Fallback (Zero-Key Local Dev)**:
  1. When `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are unset, FlowPilot automatically falls back to `MockBillingProvider`.
  2. `/billing` opens the **Mock Test-Mode Checkout** modal with **Simulate Payment Success** and **Simulate Payment Failure** buttons—both emit signed webhook payloads processed by the exact same server-side webhook handler.

### PageSpeed Insights & Core Web Vitals
- Core Web Vitals (`pagespeed_vitals`) runs **only** when `PAGESPEED_API_KEY` is configured on the backend.
- When `PAGESPEED_API_KEY` is unset, `pagespeed_vitals` is recorded as `status: 'skipped'` and excluded from the overall score denominator, and the report UI's **Perf** category card displays **`Not measured`** (with measured TTFB & HTML size shown in **Measured Checks** below) rather than presenting a skipped check as `100`.

### AI Suggestions
- **Live deployment**: **Gemini (`gemini-3.1-flash-lite`)** is the AI provider configured on the live deployment; **Groq**, **OpenRouter**, and the deterministic **rule-based fallback** are supported alternatives.
- Set any free-tier key (`GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY`) in `.env` and set `AI_PROVIDER=auto`.
- If no AI key is provided (or if an external provider fails/rate-limits), FlowPilot automatically uses `RuleBasedFallbackProvider`, generating structured steps from the saved audit issues and labelling them clearly in the UI as **Rule-based analysis (fallback)**.
- Free-plan users see the full audit report and an upgrade prompt; AI suggestions are blocked server-side on the Free plan.

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `4000` | Express API port |
| `FRONTEND_URL` | `http://localhost:3000` | Primary allowed CORS & CSRF origin |
| `CORS_ORIGIN` | `""` | Optional comma-separated additional allowed CORS/CSRF origins (set to Vercel URL in prod) |
| `API_BASE_URL` | `http://localhost:4000` | Public base URL of the Express API |
| `MONGODB_URI` | `mongodb://localhost:27017/flowpilot` | Local MongoDB or Atlas M0 URI |
| `JWT_ACCESS_SECRET` | dev default | 32+ char secret for access JWTs |
| `JWT_REFRESH_SECRET` | dev default | 32+ char secret for refresh config |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token TTL |
| `JWT_REFRESH_EXPIRES_DAYS` | `7` | Refresh cookie & DB TTL |
| `PASSWORD_RESET_EXPIRES_MINUTES` | `30` | Password reset token TTL in minutes |
| `COOKIE_SECURE` | `false` | Set `true` in HTTPS production (`SameSite=None; Secure`) |
| `ENABLE_WORKER` | `true` | Run scheduler/worker inside API process |
| `WORKER_POLL_INTERVAL_MS` | `5000` | Worker queue poll interval |
| `JOB_LOCK_TTL_MS` | `180000` | Stale job lock expiration |
| `JOB_MAX_ATTEMPTS` | `3` | Max retry attempts with exponential backoff |
| `RAZORPAY_KEY_ID` | `""` | Optional Razorpay test key ID |
| `RAZORPAY_KEY_SECRET` | `""` | Optional Razorpay test key secret |
| `RAZORPAY_WEBHOOK_SECRET` | `""` | Optional Razorpay webhook HMAC secret |
| `AI_PROVIDER` | `auto` | `auto`, `groq`, `gemini`, `openrouter`, or `fallback` |
| `GROQ_API_KEY` | `""` | Optional Groq free API key |
| `GROQ_MODEL` | `llama-3.1-8b-instant` | Groq model identifier |
| `GEMINI_API_KEY` | `""` | Optional Google Gemini free API key |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Gemini model identifier |
| `OPENROUTER_API_KEY` | `""` | Optional OpenRouter free API key |
| `OPENROUTER_MODEL` | `meta-llama/llama-3.1-8b-instruct:free` | OpenRouter model identifier |
| `PAGESPEED_API_KEY` | `""` | Optional Google PageSpeed Insights key |
| `AUDIT_USER_AGENT` | `FlowPilotAudit/1.0` | HTTP User-Agent used by the website audit crawler |
| `AUDIT_TIMEOUT_MS` | `10000` | Audit fetch timeout in milliseconds |
| `EMAIL_PROVIDER` | `mock` | `mock` (DB outbox) or `smtp` |
| `SMTP_HOST` | `""` | Optional SMTP host |
| `SMTP_PORT` | `587` | Optional SMTP port |
| `SMTP_USER` | `""` | Optional SMTP username |
| `SMTP_PASS` | `""` | Optional SMTP password |
| `SMTP_FROM` | `no-reply@flowpilot.local` | Sender address for outbound emails |
| `SEED_ADMIN_EMAIL` | `""` | Optional email for admin creation/rotation via `npm run seed` |
| `SEED_ADMIN_PASSWORD` | `""` | Optional 12+ char password for admin creation/rotation via `npm run seed` |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api/v1` | Frontend API base URL (accepts base URL with or without `/api/v1`) |
| `NEXT_PUBLIC_APP_NAME` | `FlowPilot` | Public display name in frontend |

---

## Verification Commands

```bash
npm run build:shared
npm run lint
npm run typecheck
npm test          # Uses mongodb-memory-server + local HTTP fixture servers (no external network/keys)
npm run build
```

---

## Free-Tier Deployment Guide

### Live URLs
- **Frontend (Vercel)**: `https://flowpilot-sigma-sand.vercel.app`
- **Backend (Render)**: `https://flowpilot-fodr.onrender.com`
- **Health Check**: [`https://flowpilot-fodr.onrender.com/health`](https://flowpilot-fodr.onrender.com/health) (and `/api/v1/health`) → `200 OK`
- **Razorpay Webhook URL**: `https://flowpilot-fodr.onrender.com/api/v1/billing/webhook`

> **Render Free-Tier Sleep Note**: Free Render web services spin down after 15 minutes of inactivity. The **first request after sleep takes 30–60 seconds** while the Node service wakes up. FlowPilot automatically recovers stale locks and coalesces overdue schedules into a single catch-up audit on wake-up, so exact 15-minute timing is best-effort on free tiers.

### 1. Database — MongoDB Atlas M0 (Free)
1. Create a free **M0** cluster on MongoDB Atlas.
2. Under **Database Access**, create a database user with **Read and write to any database** permissions.
3. Under **Network Access**, add IP address `0.0.0.0/0` (required for Render/Vercel dynamic outbound IPs).
4. Click **Connect → Drivers** and copy the `mongodb+srv://...` connection string (replace the DB password placeholder and include `/flowpilot` before `?retryWrites=...`).

### 2. Backend — Render (Free Web Service)
A `render.yaml` Blueprint is included at the repository root. Because `apps/api` depends on the workspace package `@flowpilot/shared`, use the monorepo root (`.`):
- **Root Directory**: `.` *(if you set Root Directory to `apps/api`, use `cd ../.. && npm ci --include=dev && npm run build:shared && npm run build --workspace=apps/api` as Build Command and `npm run start` as Start Command)*
- **Build Command**: `npm ci --include=dev && npm run build:shared && npm run build --workspace=apps/api`
- **Start Command**: `npm run start --workspace=apps/api`
- **Health Check Path**: `/health` (also exposed at `/api/v1/health`)
- **Required Env Vars on Render**:
  - `NODE_ENV=production`
  - `ENABLE_WORKER=true`
  - `COOKIE_SECURE=true` *(forces `Secure; SameSite=None` on the `httpOnly` refresh cookie at `Path=/api/v1/auth`)*
  - `MONGODB_URI` *(MongoDB Atlas M0 SRV string)*
  - `JWT_ACCESS_SECRET` *(32+ char random secret)*
  - `JWT_REFRESH_SECRET` *(32+ char random secret)*
  - `FRONTEND_URL` *(exact `https://...vercel.app` URL, no trailing slash)*
  - `CORS_ORIGIN` *(exact `https://...vercel.app` URL)*
  - **Do not hardcode `PORT`** on Render — Render injects `PORT` automatically at runtime.
- **Optional Env Vars on Render**:
  - `AI_PROVIDER=auto` + `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY` (falls back automatically to `RuleBasedFallbackProvider` if missing or rate-limited)
  - `PAGESPEED_API_KEY` *(free Google PageSpeed Insights API key; when unset, Core Web Vitals is marked `skipped` / `Not measured`)*
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Test Mode keys; active on live Render deployment)
- **Razorpay Webhook URL (if using Razorpay Test Mode)**:
  - Set Webhook URL in Razorpay Dashboard → **Webhooks** to:
    `https://flowpilot-fodr.onrender.com/api/v1/billing/webhook`
  - Select events: `payment.captured`, `order.paid`, `payment.failed`, `subscription.charged`, `subscription.cancelled`, `subscription.updated`, and set `RAZORPAY_WEBHOOK_SECRET` on Render to the exact same secret.

### 3. Frontend — Vercel (Hobby Free Tier)
1. Import the GitHub repository in Vercel and set **Root Directory** to `apps/web` (`apps/web/vercel.json` builds `@flowpilot/shared` and Next.js automatically).
2. Set environment variable:
   - `NEXT_PUBLIC_API_URL=https://flowpilot-fodr.onrender.com/api/v1` *(or base URL without `/api/v1`)*
3. Deploy, copy the live Vercel URL, set `FRONTEND_URL` and `CORS_ORIGIN` on Render to that exact URL, and redeploy the backend.

### 4. Seeding & Test Payments on Live Deployment
- **Sign Up or Demo Login**: On the live deployment (`https://flowpilot-sigma-sand.vercel.app`), sign in with the seeded Pro demo account (`demo@flowpilot.local` / `DemoPass123!`) or register any fresh Free-plan account at `/signup`. To re-seed or rotate an admin user against Atlas, run `npm run seed` locally with `MONGODB_URI`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD` in your shell environment (never commit `.env`).
- **Razorpay Test Mode (Active on Live Deployment)**:
  1. Sign in at `https://flowpilot-sigma-sand.vercel.app` and open **Billing & Plans** (`/billing`).
  2. Click **Subscribe to Pro** or **Subscribe to Business** to launch Razorpay Test Mode checkout.
  3. Complete payment with Razorpay test UPI (`success@razorpay`) or any Razorpay test card/netbanking success option.
  4. Both the signed callback (`POST /api/v1/billing/razorpay/verify`) and webhook (`POST https://flowpilot-fodr.onrender.com/api/v1/billing/webhook`) activate the subscription idempotently.
- **Mock Billing Fallback**: When `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are unset, `/billing` opens the built-in **Mock Test-Mode Checkout** modal with **Simulate Payment Success** and **Simulate Payment Failure** buttons.

---

## API Overview (`/api/v1`)

- **Health**: `GET /health`, `GET /ready`
- **Auth**: `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`
- **Billing**: `GET /billing/plans`, `GET /billing/my-subscription`, `POST /billing/checkout`, `POST /billing/change-plan`, `POST /billing/cancel`, `POST /billing/mock/complete`, `POST /billing/razorpay/verify`, `POST /billing/webhook`
- **Websites & Runs**: `GET/POST /websites`, `GET/PATCH/DELETE /websites/:id`, `POST /websites/:id/pause`, `POST /websites/:id/resume`, `POST /websites/:id/run-now`, `GET /websites/:id/runs`, `GET /runs/:runId`
- **Admin**: `GET /admin/users`, `PATCH /admin/users/:id/status`, `GET /admin/overview`

---

## Project Structure

```text
flowpilot/
├── apps/
│   ├── api/                 # Express API, Mongoose models, audit crawler, scheduler, worker
│   └── web/                 # Next.js App Router frontend
├── packages/
│   └── shared/              # Shared TypeScript types, plan constants, Zod schemas
├── .github/workflows/ci.yml # Lint, typecheck, test, build CI pipeline
├── docker-compose.yml       # Local MongoDB 7.0
├── render.yaml              # Render free-tier deployment blueprint
├── DECISIONS.md             # Architecture decisions, trade-offs & scaling analysis
├── SECURITY.md              # Security controls & honest known gaps
└── README.md
```

---

## Submission Checklist & Screen Recording Script

### Submission Checklist
- [x] Live Vercel frontend URL verified (`https://flowpilot-sigma-sand.vercel.app/`) with working demo credentials (`demo@flowpilot.local` / `DemoPass123!`)
- [x] Backend deployed on Render (`https://flowpilot-fodr.onrender.com`) with MongoDB Atlas M0 and `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` paired
- [x] Test payment flow verified (Razorpay Test Mode active on live deployment using `success@razorpay`; Mock checkout fallback in local dev)
- [x] Public GitHub repo pushed with `.github/workflows/ci.yml` passing lint, typecheck, tests, and build
- [x] `README.md`, `DECISIONS.md`, and `SECURITY.md` complete at repo root
- [ ] 2–4 minute screen recording uploaded (link ready)
- [ ] Submission email sent to `hr@edgelinktechnology.com` with subject `Technical Assessment — MERN Stack Developer — Aditya Gaikwad`

### 2–4 Minute Screen Recording Script
1. **0:00–0:30 — Sign up & Auth**: Open FlowPilot landing page, sign up a fresh account (or log in), briefly point out access token in memory + `httpOnly` refresh cookie security model.
2. **0:30–1:15 — Test-Mode Subscription**: Navigate to **Billing & Plan**, subscribe to **Pro** via Razorpay test mode (`success@razorpay`) or Mock Checkout locally, demonstrating the webhook state transition activating Pro limits (10 sites, hourly schedule, AI enabled).
3. **1:15–1:45 — Add a Real Website**: Go to **Dashboard / Websites**, add `https://example.com` (mention DNS/SSRF validation & URL normalization), show next scheduled audit time.
4. **1:45–2:30 — Background Job & Audit Report**: Click **Run**, show the `queued` → `running` → `succeeded` auto-refresh state transition from the background worker, inspect measured checks, score gauge, and issues list.
5. **2:30–3:15 — AI Suggestions & Plan Enforcement**: Show the **AI Optimization Suggestions** panel (labelled `AI: gemini (gemini-3.1-flash-lite)` on live or rule-based fallback locally) and mention Free-plan enforcement.
