# MG Pro — TikTok browser worker inside m-hamo

## Status: integration scaffold, NOT production-ready

This opt-in path is distinct from Login Kit OAuth. It creates a real temporary
TikTok browser context **after informed customer consent** on an owned recharge
order. The site receives only a cropped QR, username, observed balance and status;
no TikTok cookies, passwords or card fields. The existing OAuth flow stays intact
until the owner separately enables this path.

**Not verified for live automation or charging.** The username and balance
selectors were observed on the official coin page, but live worker login, QR
handoff, challenge behavior, regional checkout, card frames and receipt format
still need attended validation. The starter template leaves challenge and
payment selectors blank for read-only testing only. The worker never solves or
bypasses CAPTCHA or other verification; an unexpected state must be handled by
the account owner on TikTok. No password/OTP proxy or stealth login is included.
A payment with an unknown result is never retried.

## Deployment gates — no automatic production changes

1. Owner approves applying `supabase/manual/tiktok_browser_sessions.sql` to the
   **existing** Supabase. It adds a service-only table/RPCs; no old data rewrite.
   Do not use the older `tiktok_auto_charge.sql` installer for this path.
2. Run the worker as the `tiktok-worker` process group in the existing
   `m-hamo` Fly app, on its own 1GB Machine with no public service. The root
   Dockerfile includes Chromium; website `app` Machines remain separate at
   512MB. Do not create a separate Fly app, mount browser profiles or expose
   CDP/debug ports. Deployment still uses the existing owner-approved flow.
3. Set a new random `TIKTOK_WORKER_TOKEN` (at least 32 characters) securely in
   **both** website runtime and worker runtime; never in VITE_ or chat. Website:
   `TIKTOK_BROWSER_ENABLED=true` only AFTER worker and schema validation.
4. Worker runtime: `MGPRO_SITE_URL=https://mag-pro1.com`,
   `TIKTOK_BROWSER_CONCURRENCY=1` initially (1–4, set the SAME value on the
   website; total worker capacity must be at least that value), and
   `TIKTOK_PAYMENT_ENABLED=false`. The bundled `selectors.example.json` is the default selector file. It contains
   the QR locator and the username/balance locators observed on the official
   coin page. Its challenge selector and payment selectors intentionally remain
   blank for read-only validation. A challenge is never solved or bypassed.
   Payment mode remains blocked until a reviewed challenge selector and every
   checkout selector are supplied. Override selectors only with a reviewed
   `TIKTOK_SELECTORS_JSON` or `TIKTOK_SELECTORS_FILE`.
5. Validate two simultaneous consented test accounts/orders with payments OFF.
   On approval in this mode the worker stops to manual; it does not simulate
   success. Validate QR refresh, expiry, cancellation and restart isolation.
6. Only with separate permission for real charges: configure
   `TIKTOK_CARD_NUMBER`, `TIKTOK_CARD_EXPIRY`, `TIKTOK_CARD_CVV` on the worker
   Machine's own runtime config, never as app-wide Fly secrets or website env,
   and enable `TIKTOK_PAYMENT_ENABLED=true`. Never set these in JSON config,
   images, build args, logs, repo or Supabase. Use runtime secrets, not
   plaintext Docker COPY. If checkout uses a card iframe, explicitly allow its
   reviewed HTTPS hostname in `TIKTOK_PAYMENT_FRAME_HOSTS` (comma-separated
   exact hosts). No wildcard.
7. Checkout selectors must expose the exact account, integer coin quantity,
   **numeric decimal-point amount only**, ISO currency and unique provider
   transaction receipt. Other formats fail closed. Current supported currencies
   all use 2 decimal places. A generic success banner is NOT a receipt.
8. Owner deploys the site through the existing `git pull` + `deploy.ps1` flow.
   Perform an attended low-value live transaction only with separate permission.

Run worker: `bun install --frozen-lockfile` then `bun run start` from this folder.
With `TIKTOK_BROWSER_ENABLED` unset or false, the worker stays idle without
launching Chromium or taking jobs, and shuts down cleanly on SIGTERM. This lets
the same-app Machine be inspected before enabling customer sessions. The runtime
image installs Chromium's shared-library dependencies as well as its binaries;
dependencies installed in the intermediate build stage alone do not reach runtime.
The root Dockerfile includes the bundled selector template with the worker;
never deploy this folder as a separate Fly app. Inject secrets at runtime. Disable core dumps; do not
turn on Playwright tracing, videos, HAR or verbose browser logs.

## Approval and persistence

- Customer: selects normal store package → uploads proof → consents → QR inside
  the order → account and observed balance → awaits staff review. Every context
  is new, has no saved profile and is destroyed on exit/expiry/restart.
- Staff: existing order access + admin/employee role → receives the order
  (`confirmed`) → reviews proof, account and package → enters exact coin quantity
  and maximum TikTok cost/currency → explicitly approves one charge.
- Coin quantity is **not inferred from a product name**. Existing products have
  no numeric coin-package field; staff enters it against the displayed order.
  Store price is never mistaken for the provider's debit amount.
- SQL rechecks status, proof, generation, account, role, lease and amount bounds.
  Approval metadata persists; customer cannot reset an approved session.
- Before final click: worker re-reads account/quantity/currency/price, commits the
  `charging` fence, then clicks **once**. A timeout/crash/lease loss makes payment
  `uncertain`, never queued again. Provider exactly-once cannot be guaranteed by
  browser automation; manual reconciliation is mandatory for uncertain results.
- Success requires a unique provider receipt; there is no success-by-balance or
  generic success-message shortcut. Orders are not auto-completed, and previous
  records are not modified. Staff can complete the order through its normal UI.
- Login QR has a 15-minute window; account verification opens a separate 30-minute
  review window, approval a 5-minute checkout window and the final fence a
  2-minute receipt window. Worker uses server-returned deadlines. Admission counts
  all queued/live contexts under a transaction lock and rejects excess new starts
  explicitly as busy, rather than queueing behind review sessions to time out.
- A stale worker cannot report into a restarted generation. A fresh worker never
  inherits a live/possibly charged context. No browser storage survives restarts.
- QR codes are sensitive short-lived login credentials: returned only after
  browser ownership validation and never shown to staff or logged. Database
  direct access is service-only; responses are no-store.

## Checks

`bun run test` in this folder: payment protocol test doubles, not live charging.
Root `bun run test -- src/lib/tiktok --maxWorkers=2`: SQL/state/security tests.
Live provider login/payment and an actual Node container boot remain unverified.
