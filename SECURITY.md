# Security Architecture & Threat Model — FlowPilot

## 1. Security Controls Implemented

### Authentication & Password Handling
- **Password Hashing**: Passwords are hashed using `bcryptjs` with a cost factor of `10` (never stored or logged in plaintext).
- **Short-Lived Access Tokens**: JWT access tokens expire in `15m` (`JWT_ACCESS_EXPIRES_IN`) and are returned in the JSON response body and held **strictly in JS memory** on the frontend (`apps/web/src/lib/apiClient.ts`)—never in `localStorage` or `sessionStorage`.
- **Rotating Refresh Tokens in `httpOnly` Cookies**:
  - Refresh tokens are 48-byte cryptographically random tokens (`crypto.randomBytes`).
  - Only the **SHA-256 hash** is stored in MongoDB (`RefreshToken`).
  - The cookie (`fp_refresh_token`) is `httpOnly: true`, `Secure` in production (`COOKIE_SECURE=true`), and `Path=/api/v1/auth` so it is never transmitted on non-auth API requests.
  - **Reuse Detection**: Presenting an already-rotated/revoked refresh token immediately revokes the entire `familyId` session chain and returns `401 TOKEN_REUSE_DETECTED`.
- **CSRF Protection on Cookie Endpoints**: `/api/v1/auth/refresh` and `/api/v1/auth/logout` enforce `verifyTrustedOrigin`, checking `Origin` (or `Referer`) against `FRONTEND_URL` (required in production).
- **Single-Use Password Reset**: Reset tokens are 32-byte random strings hashed via SHA-256 in `PasswordResetToken` with strict expiry (`30m`) and single-use `usedAt` marking. Completing a password reset revokes all active refresh sessions for that user.
- **Account Disable Enforcement**: `requireAuth` checks `user.isDisabled` on every request, and disabling an account via `/api/v1/admin/users/:id/status` revokes all active refresh tokens for that user.

### Authorization & Multi-Tenant Ownership
- Every private route passes through `requireAuth`.
- Admin routes (`/api/v1/admin/*`) additionally enforce `requireRole('admin')`.
- Every website, run, report, and AI suggestion endpoint checks `resource.userId === req.user.id` (unless `req.user.role === 'admin'`).
- Plan limits (max websites, minimum schedule interval, AI suggestions access) are enforced server-side on create, edit, resume, scheduler tick, and `/runs/:runId` responses.

### SSRF (Server-Side Request Forgery) Protection
Implemented in `apps/api/src/utils/urlValidator.ts` and invoked both when saving/editing a website URL and on **every hop** during HTTP crawling (`safeFetchWithRedirects`):
- Restricts schemes strictly to `http:` and `https:`.
- Rejects URLs containing embedded credentials (`user:pass@host`).
- Blocks `localhost`, `*.localhost`, `*.local`, `*.internal`, and cloud metadata hosts (`metadata.google.internal`).
- Resolves hostnames via `dns.lookup(..., { all: true })` and verifies every returned IPv4/IPv6 address against private/reserved CIDR ranges:
  - IPv4: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`, `169.254.0.0/16` (link-local & cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `224.0.0.0/4`, `240.0.0.0/4`, and documentation ranges.
  - IPv6: `::`, `::1`, `fc00::/7` (ULA), `fe80::/10` (link-local), `ff00::/8`, and IPv4-mapped `::ffff:*` addresses.
- Uses `redirect: 'manual'` (max 5 hops) so a public URL redirecting to `http://127.0.0.1` or `http://169.254.169.254` is blocked before the redirect request is sent.

### Billing & Webhook Security
- Webhook endpoints capture raw request bytes (`req.rawBody`) and verify HMAC SHA-256 signatures (`X-Razorpay-Signature` / `X-Mock-Signature`) using `crypto.timingSafeEqual`.
- Processed `eventId` values are stored in `WebhookEvent` with a unique index so replayed webhooks are idempotent no-ops.
- The frontend cannot activate paid plans directly (`/billing/change-plan` rejects upgrades to paid tiers with `402 CHECKOUT_REQUIRED`).

### API Hardening
- `helmet` security headers enabled.
- `cors` restricted to `env.FRONTEND_URL` with `credentials: true`.
- Request body size capped at `1mb`.
- Strict Zod input validation on all auth, billing, website, and admin payloads.
- Rate limiting (`express-rate-limit`) applied to `/auth/*` and `/websites/:id/run-now`.
- **Admin Credential Isolation**: Admin accounts are never published in documentation or seeded with hardcoded defaults; when seeded, admin email/password must be supplied via private environment variables (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).
- All secrets loaded exclusively from environment variables; `.env` is gitignored.

---

## 2. Known Security Gaps & Honest Limitations

1. **DNS Rebinding (TOCTOU)**: Node's `fetch` resolves DNS independently after `assertPublicHostname` runs `dns.lookup`. A malicious DNS server with a 0-second TTL could theoretically return a public IP during validation and `127.0.0.1` milliseconds later during `fetch`. A production hardening step would pin the resolved IP in a custom `undici` dispatcher/agent with SNI preserved.
2. **Cross-Origin Cookie Deployment (`SameSite=None`)**: When the Next.js frontend is hosted on Vercel and the Express API on Render (different eTLD+1 domains), the refresh cookie uses `SameSite=None; Secure`. Some privacy-focused browsers block third-party cookies by default; deploying both under subdomains of the same parent domain (e.g., `app.example.com` + `api.example.com`) or proxying `/api/v1/*` via Next.js rewrites allows `SameSite=Lax` everywhere.
3. **In-Memory Rate Limiter**: `express-rate-limit` currently uses the default in-memory store, which resets on process restart and does not share counters across multiple API replicas.
4. **Mocked Email Outbox**: `MockEmailProvider` stores password-reset emails in the internal `EmailOutbox` MongoDB collection rather than sending real SMTP mail; no outbox endpoint is exposed in production (`NODE_ENV=production`) or in the UI.
5. **Shared Demo Assessment Account**: The seeded Pro demo user (`demo@flowpilot.local`) uses a documented non-admin password so reviewers can explore Pro features without setup, while admin credentials are strictly env-seeded (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) and never published. Shared demo/test accounts should be rotated or disabled once assessment review is complete.
