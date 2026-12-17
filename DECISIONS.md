# Architectural Decisions & Engineering Trade-Offs — FlowPilot

This document records the architectural choices, deliberate trade-offs, mocked/fallback boundaries, algorithms, and scaling roadmap for **FlowPilot**.

---

## 1. What Was Built vs. Skipped (and Why)

### Built in Full
- **Monorepo (`npm` workspaces)**: `packages/shared`, `apps/api`, `apps/web` with strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Authentication & RBAC**: Email/password signup & login (`bcryptjs`), short-lived JWT access tokens kept in memory on the frontend, opaque 48-byte refresh tokens stored SHA-256 hashed in MongoDB inside `httpOnly` cookies with atomic rotation, token-family reuse detection, Origin/Referer CSRF validation, single-use hashed password reset tokens, and admin account enable/disable with immediate session revocation.
- **Subscription Billing & Plan Enforcement**: Clean `BillingProvider` interface with `RazorpayBillingProvider` (test mode) and automatic `MockBillingProvider` fallback. Both route through the exact same HMAC-verified, idempotent webhook/event pipeline (`WebhookEvent` unique `eventId` index). Server-side limits enforce website count, schedule interval minimums, queue priority, and AI access.
- **Website Management & SSRF Guard**: Deterministic URL normalization (preserving `www` vs non-`www` and non-root paths), per-user duplicate index `(userId, normalizedUrl)`, DNS + private/loopback/link-local IP blocking on initial check and every HTTP redirect, pause/resume, and orphan-free cascading delete.
- **Live Website Audit Engine**: Real `fetch` + `cheerio` crawler (homepage + up to 5 internal pages), `robots.txt` agent/wildcard parsing & enforcement, 14 structured checks with `fetchedAt`, `finalUrl`, and raw measured evidence, optional PageSpeed Insights v5 (cleanly skipped when unset), and deterministic 0–100 scoring.
- **Background Job Queue & Scheduler**: `node-cron` minute scheduler + MongoDB-backed `AuditRun` queue with atomic `findOneAndUpdate` locking, Business-first priority ordering, `lockedAt`/`lockExpiresAt` stale-lock recovery, overdue schedule coalescing, exponential backoff retries, and embed/standalone worker toggle (`ENABLE_WORKER`).
- **AI Suggestions & Rule-Based Fallback**: `AIProvider` interface supporting Groq, Gemini, and OpenRouter free tiers, strict Zod validation of JSON responses, and a deterministic `RuleBasedFallbackProvider` derived strictly from saved `AuditReport` issues.
- **Frontend Dashboard**: Responsive Next.js App Router + Tailwind UI following the EdgeLink navy/teal/amber design system across Auth, Dashboard, Websites, Website Detail (report + gauge + score trend + AI panel + run history), Billing, and Admin screens.

### Intentionally Skipped / Deferred
- **Redis / BullMQ**: Replaced with a MongoDB-backed job queue + `node-cron` to keep local setup and free-tier hosting zero-cost and single-dependency.
- **Real SMTP / OAuth Login**: Email delivery is mocked via an `EmailProvider` interface (`MockEmailProvider`) writing reset emails to MongoDB `EmailOutbox` in non-production environments without exposing any outbox route in production. Social OAuth was omitted to keep focus on core JWT rotation, billing, and background audit pipelines.
- **Headless Browser (Playwright/Puppeteer) Rendering**: Audits use `fetch` + `cheerio` so the worker runs comfortably inside free-tier 512 MB RAM containers without Chromium memory pressure. Trade-off: purely client-side SPAs that render all content via JS after load will score lower on HTML checks unless SSR is used.

---

## 2. Three Hardest Trade-Offs

### Trade-Off 1: MongoDB-Backed Job Queue + `node-cron` vs. BullMQ + Redis
- **Choice**: Implemented a MongoDB collection (`AuditRun`) with atomic `findOneAndUpdate` claiming and `node-cron` minute ticks.
- **Why**: Free tiers on Render/Railway and MongoDB Atlas M0 give 0 free Redis instances (or require separate third-party Redis accounts with tight connection/request caps). Using MongoDB keeps the entire backend state in one free database.
- **Consequence**: Polling every `5s` (`WORKER_POLL_INTERVAL_MS`) adds slight latency (up to 5s) before a newly queued manual job starts, and high-throughput polling at scale would eventually warrant a dedicated broker (see Section 8).
- **Free-Tier Honesty**: On Render/Railway free plans, web services sleep after 15 minutes of inactivity and may restart unpredictably. Therefore, **exact 15-minute cron precision is best-effort on a sleeping free instance**. We mitigate downtime via stale-lock recovery and overdue schedule coalescing (see Section 3).

### Trade-Off 2: Embedded Worker (`ENABLE_WORKER=true`) vs. Separate Worker Process
- **Choice**: Support both modes via `ENABLE_WORKER` env flag (`true` runs `node-cron` + worker loop inside the API process; `false` lets `npm run worker` run independently).
- **Why**: Free-tier PaaS accounts (Render free web service) only let you run one always-on web process without paying for a background worker service. Embedding the worker makes single-process free-tier deployment work out of the box, while keeping `worker.ts` separate preserves clean separation for multi-worker scaling.
- **Consequence**: Heavy crawls share the Node event loop with HTTP requests. We bound concurrency to 1 job at a time per worker loop and set strict fetch timeouts (`AUDIT_TIMEOUT_MS=10000`).

### Trade-Off 3: `MockBillingProvider` Dispatching Through the Same Webhook Handler
- **Choice**: Instead of letting `/billing/mock/complete` directly update `User.planId`, `MockBillingProvider` constructs a signed JSON webhook event and routes it through `billingService.processWebhook` + `applyIdempotentEvent`.
- **Why**: Reviewers without Razorpay test keys can click through the entire billing lifecycle (success, failure, cancellation, downgrade) while exercising the exact same signature verification, idempotency, and website reconciliation code path used by Razorpay webhooks.

---

## 3. Step-by-Step Core Mechanisms

### A. Refresh-Token Rotation & Reuse Detection
1. On **login/signup**, the server generates a JWT access token (`15m`) returned in JSON (kept in JS memory on the client) and a random 48-byte opaque refresh token stored in an `httpOnly` cookie (`fp_refresh_token`, `Path=/api/v1/auth`).
2. Only the **SHA-256 hash** of the refresh token is saved in `RefreshToken` alongside a shared `familyId` UUID.
3. On `POST /api/v1/auth/refresh`:
   - `verifyTrustedOrigin` verifies `Origin` (or `Referer`) matches `FRONTEND_URL`.
   - The server hashes the incoming cookie and looks up the `RefreshToken` record.
   - If the user is disabled (`isDisabled: true`), all user refresh tokens are revoked and `403 ACCOUNT_DISABLED` is returned.
   - **Reuse Detection**: If `tokenDoc.revokedAt !== null` (an already-rotated or logged-out token was replayed), the server immediately revokes **every token in that `familyId`** and returns `401 TOKEN_REUSE_DETECTED`.
   - Otherwise, `RefreshTokenModel.findOneAndUpdate({ _id, revokedAt: null }, { $set: { revokedAt: now, replacedByTokenHash } })` atomically marks the old token rotated and issues a new pair in the same `familyId`.
4. **Logout**, **password reset**, and **admin disable** revoke the token family / all user refresh tokens immediately.

### B. Billing Webhook Sync & Idempotency
1. Every checkout creates or updates a `Subscription` record with `pendingPlanId` and `providerOrderId`, never upgrading `planId` upfront.
2. When a webhook arrives at `POST /api/v1/billing/webhook` (or via `MockBillingProvider` / Razorpay callback verification):
   - **Signature Check**: `rawBody` (captured via `express.json({ verify })`) is verified against `X-Razorpay-Signature` (HMAC SHA-256 with `RAZORPAY_WEBHOOK_SECRET`) or `X-Mock-Signature` using constant-time comparison (`crypto.timingSafeEqual`). Invalid signatures fail with `401`.
   - **Idempotency Check**: `WebhookEventModel.create({ eventId, ... })` attempts to insert into a `unique` index on `eventId`. If MongoDB returns duplicate key error `11000`, the handler returns `{ duplicate: true, processed: false }` immediately (HTTP 200 no-op).
   - **State Transitions**:
     - `payment.succeeded` / `plan.changed`: Updates `Subscription` (`planId`, `status: 'active'`) and `User` summary, then runs `reconcileUserWebsitesForPlan`.
     - `payment.failed`: Preserves the existing `planId` untouched, sets `status: 'payment_failed'`, records `failureReason`, and leaves websites intact.
     - `subscription.cancelled`: If `currentPeriodEnd` is in the future and cancellation is not immediate, sets `status: 'cancelled'` and `cancelAtPeriodEnd: true` so paid access continues until period end (auto-reverting on expiry). If no active period exists (mock mode or immediate cancel), reverts to `free` immediately and runs downgrade reconciliation.

### C. Job Queue Idempotency, Stale-Lock Recovery & Overdue Coalescing
1. **Scheduled Window Idempotency**: Each `Website` stores `nextRunAt`. When the minute scheduler sees `status: 'active'` and `nextRunAt <= now`, it builds a unique `runKey = sched:${websiteId}:${scheduledFor.toISOString()}` (backed by a unique index on `AuditRun.runKey`) and skips enqueueing if an active `queued`/`running` scheduled job already exists.
2. **Overdue Coalescing**: After a server sleep/restart where `nextRunAt` is hours in the past, the scheduler creates **at most one** catch-up job and immediately advances `nextRunAt = now + effectiveIntervalMinutes * 60_000`. No burst of missed runs ever occurs.
3. **Atomic Claiming**: Workers claim jobs with `AuditRunModel.findOneAndUpdate({ status: 'queued', runAfter: { $lte: now } }, { $set: { status: 'running', lockedAt: now, lockExpiresAt: now + JOB_LOCK_TTL_MS }, $inc: { attempts: 1 } }, { sort: { priority: -1, runAfter: 1, createdAt: 1 } })`. Business websites (`priority: 10`) always preempt Pro (`5`) and Free (`0`).
4. **Stale-Lock Recovery**: On startup and on every scheduler tick, any `running` job with `lockExpiresAt <= now` is returned to `queued` with exponential backoff (`15s * 2^(attempts - 1)`) if `attempts < maxAttempts`, or marked `failed` once `maxAttempts` is exhausted.

---

## 4. Preferred Stack Changes & Mocked Services

| Component | Implementation | Reason / Trade-Off |
| --- | --- | --- |
| Queue / Scheduler | `node-cron` + MongoDB `AuditRun` collection | Preferred zero-cost option; avoids separate Redis service while keeping atomic locks and priorities. |
| Payments | `RazorpayBillingProvider` (test mode) + `MockBillingProvider` fallback | Razorpay Test Mode is active on the live production backend (`flowpilot-fodr.onrender.com`); `MockBillingProvider` provides zero-key local fallback using the exact same webhook pipeline. |
| AI Suggestions | `GeminiAIProvider` / `GroqAIProvider` / `OpenRouterAIProvider` + `RuleBasedFallbackProvider` | **Gemini (`gemini-3.1-flash-lite`)** is the AI provider configured on the live deployment; Groq, OpenRouter, and the deterministic rule-based fallback are supported alternatives. If keys are unset or rate-limited, suggestions fall back deterministically and label the UI `Rule-based analysis (fallback)`. |
| PageSpeed CWV | Google PageSpeed Insights API v5 (optional) | Runs live only when `PAGESPEED_API_KEY` is configured; otherwise recorded as `status: 'skipped'`, excluded from overall score, and shown as `Not measured` in the UI Perf card. |
| Email | `MockEmailProvider` saving to `EmailOutbox` collection | Zero external SMTP credentials required; production never exposes an outbox endpoint and `/forgot-password` returns a neutral confirmation message. |
| Password Hashing | `bcryptjs` (pure JS, 10 rounds) | Avoids native `argon2`/`bcrypt` C++ build failures across macOS/Linux CI containers while remaining strong and standard. |

---

## 5. Deterministic Audit Scoring Logic

1. Each audit executes 14 checks across 5 categories:
   - **SEO (weight 0.25)**: `title_tag`, `meta_description`, `sitemap_xml`
   - **Performance (weight 0.20)**: `response_time`, `page_size`, `pagespeed_vitals` (optional)
   - **Accessibility (weight 0.20)**: `image_alt_coverage`, `html_lang`
   - **Content (weight 0.15)**: `heading_structure`, `structured_data`
   - **Technical (weight 0.20)**: `https_enabled`, `http_status`, `internal_links_health`, `robots_txt`
2. Every check produces a `status` (`pass`, `warning`, `fail`, `skipped`, `error`) and a numeric `score` (`0–100`) or `null` when `skipped`/`error`.
3. **Exclusion of Skipped/Error Checks**: Any check with `status === 'skipped'`, `status === 'error'`, or `score === null` is **excluded from both the category mean and the overall weighted denominator**. When `PAGESPEED_API_KEY` is unset, `pagespeed_vitals` is `skipped` (`score: null`), and the UI **Perf** card explicitly displays **`Not measured`** (with a note that TTFB and HTML size are still shown in Measured Checks) so a skipped Core Web Vitals check is never presented as a `100` score.
4. **Overall Score**: Weighted average across non-null category scores, re-normalized over active category weights and rounded to an integer `0–100`.
5. **AI Separation**: `AISuggestion` documents are stored in their own collection linked by `runId` and **never mutate** `AuditReport` scores, checks, or issues.

---

## 6. Downgrade & Cancellation Behaviour

When a user's plan changes (e.g., Business with 40 websites → Free, or cancellation with no active future period):
1. All websites owned by the user are fetched sorted by `createdAt ASC` (**oldest first**).
2. Manually paused websites (`status: 'paused'`) remain `'paused'`.
3. Among eligible websites, up to `plan.maxWebsites` (Free: `1`, Pro: `10`, Business: unlimited) remain `'active'` (oldest kept active); excess websites transition to `status: 'paused_by_plan'`.
4. Any `queued` scheduled `AuditRun` jobs for newly paused websites are deleted so they do not execute.
5. Any website whose `scheduleIntervalMinutes` is faster than `plan.minScheduleMinutes` (Free: `1440`, Pro: `60`, Business: `15`) is clamped up to the new plan minimum and `nextRunAt` adjusted accordingly.
6. On a subsequent upgrade, `paused_by_plan` websites are automatically reactivated (oldest first) up to the new `maxWebsites` limit, while manually `paused` sites stay paused.

---

## 7. Scaling to 10,000 Users (and the First Bottleneck)

### What Breaks First at 10k Users
Assuming ~20,000–30,000 active websites across 10k users, **the FIRST bottleneck will be the single-process Node crawler/worker throughput and outbound HTTP I/O saturation**, closely followed by MongoDB `AuditRun` polling/index contention if dozens of workers poll every 5s.
- A single sequential crawl (homepage + up to 5 internal pages + 10 link checks + `robots.txt` + `sitemap.xml`) takes ~2–6 seconds. A single worker processes ~15–20 audits/minute (~1,000/hour). Even 5,000 Business/Pro websites on 15m/60m schedules will overwhelm 1 worker within minutes, causing `nextRunAt` lag.

### Architecture Changes for 10k Users
1. **Separate & Horizontally Scale Workers**: Set `ENABLE_WORKER=false` on the API web tier and run a dedicated pool of stateless worker containers (`npm run worker`) with bounded per-worker concurrency (e.g., 10–20 concurrent HTTP audits per worker) and per-target-domain politeness rate limiting.
2. **Move Queue from Mongo Polling to Redis/BullMQ (or SQS)**: Replace `setInterval` Mongo `findOneAndUpdate` polling with push-based queue delivery and native delayed/priority queues so MongoDB IOPS are reserved for transactional reads/writes.
3. **Time-Series / Archival Strategy for `AuditReport`**: Add TTL or cold-storage archiving (S3/R2) for older detailed `checks` arrays beyond 30–90 days while retaining summary `AuditRun` score history for charts.
4. **Centralized Rate Limiting & Caching**: Replace `express-rate-limit`'s default in-memory store with a Redis store across API replicas, and cache `GET /billing/plans` and user summary lookups briefly.
