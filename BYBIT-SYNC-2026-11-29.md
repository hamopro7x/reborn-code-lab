# MG Pro — Bybit latency repair, 29 November 2026

## Scope and evidence
Code-only changes, **not deployed to mag-pro1.com**. Existing Supabase `kcdsdaytrnzoiharmyxo`, credentials, financial classification, manual corrections, historical rows, employee/Agent/PIN behavior, Fly settings and DNS are unchanged. No production SQL/migration/data write was performed by this audit.

Read-only production inspection: `bybit_sync_state.ledger` existed, `paused=false`, with 10 accounts in its previous result. The table already has a text primary key, nullable lease/last-run timestamps, JSON result and default-false pause; no schema addition is needed. None of `bybit_ledger`, `bybit_card_txns`, `work_txn_assignments` appeared in `supabase_realtime`. The deployed Fly environment interval was **not read**; a 300000ms override is a supported cause, not an observed value.

Bybit documentation inspected:
- https://bybit-exchange.github.io/docs/v5/bybit-card/asset-records — paginated REST card history, five query types used by the existing implementation. No card webhook was found in the documented card interface; this is not a claim that a provider app push notification is available through the public API.
- https://bybit-exchange.github.io/docs/v5/rate-limit — generic 600 requests/5s/IP, per-UID endpoint limits and reset headers, 10006 throttling, mandatory 10-minute suspension after explicit IP `403 access too frequent`. The generic ceiling is **not** a proven card-specific quota for this owner's keys.

## Repaired path
1. **Always-on process polling:** Fly Node launcher starts the first tick after 1s and clamps normal `SYNC_INTERVAL_MS` to 3000–5000; VPS clamps Bybit seconds to 3–5, including old 300s values. Start-to-start scheduling subtracts elapsed work, so a slow pass does not add another full normal interval. There is no overlapping HTTP tick. Error-only backoff is capped at 30s and resets after success. VPS timeout is bounded 30–120s; mail's existing cadence/retry behavior is untouched. Non-Docker `bybit-sync.sh` now runs persistently behind its existing local flock; `--once` is diagnostic only. Docker copies the new Node scheduler dependency explicitly.
2. **Cross-instance ownership:** recent/manual/live compatibility entry points share the existing `ledger` database lease inside `syncAllRecent`, not just the public hook. Atomic conditional UPDATE admits one owner, TTL 90s exceeds the existing single DB-request deadline (30s), renewal is every 15s, and guarded writes stop after lease loss. `finally` awaits renewal and conditionally releases only the owner's current lease, recording safe `ok`, numeric counters and duration. An import/callback failure is inside that cleanup boundary. A DB outage can prevent recording/releasing; expiry is the fallback, never a promise that a failed database accepted a result write.
3. **Recent cards first:** two account workers, at most five card-type requests per worker; newest page/type only, with one attempt and 5s request deadline in the fast path. Accounts persist/mirror/assign independently. Key/list read failures now surface instead of silently reporting a healthy empty pass. Optional unsupported card types still do not hide successful types. Per-card reset cooldown and explicit IP-ban handling reduce repeated API pressure.
4. **Background work:** assets use their own state/lease and 60s process cooldown. Historical confirmation/reversal follow-up uses a distinct state/lease and one persisted history page per 15s background opportunity. Neither is awaited by the recent hook or screen reads. Auxiliary `assets`/`card-followup` rows are initialized idempotently by the application on first deployed use; they are scheduler state, not financial data, and were not created in production during this work. The central pause is respected before starting auxiliary work. Full traversal duration remains dependent on history size/provider latency; no one-hour traversal SLA was established.
5. **Targeted assignment:** mirror writes still use `(account_id,kind,ref_id)` and archive confirmation RPC `(account_id,txn_id)`. Shift linking now reads only touched account-scoped references instead of rescanning/upserting up to 5000 shift movements per account/pass. Existing ledger-ID uniqueness/ignore-duplicates, shift start eligibility and P2P/side-2/settlement exclusions remain. A failed assignment fails the recent pass; the next pass retries it even if the ledger row is unchanged.
6. **Shared saved-data refresh:** central and employee tables read the ledger/assignment projections; individual account rows read the same confirmed archive from which the ledger is mirrored. Visible reads no longer initiate a full provider history walk or provider fallback. One read-only refresh loop per QueryClient updates all active card/ledger/shift/summary/total keys every 5s, including individual accounts and explicitly selected shifts. Realtime mapping uses the same key contract if publication is enabled later; no publication/RLS settings changed. In-flight reads are not cancelled and inactive views are not fetched. Account transaction staleTime is 2s; the prior 300000ms brand-reference cache is unrelated to transaction arrival and remains unchanged. Spend cache is 3s; wallet/asset overview reads retain a shared 60s provider cache so 5s DB-spend refreshes do not multiply wallet requests.

## Financial and timing boundary
The existing **30-second first-seen confirmation plus successful fresh observation** remains mandatory before a new purchase can be mirrored, assigned or counted. Raw archival happens in the first successful recent cycle. Eligible confirmed rows become visible in that cycle without waiting for assets/history; the fallback then reads them at its next 5s opportunity. Provider publication lag, API/database runtime, account-worker queueing and error cooldown can add time. This repair does **not** promise same-second arrival or a <=5s end-to-end financial publication SLA.

No outcome predicates, monthly/Cairo cutoffs, immutable archive timestamps, confirmation RPC SQL, reversal evidence matching or durable correction rules were rewritten.

## Verification actually run
- Full suite: **54 test files / 386 tests passed, 0 failed**, started `2026-11-29 00:38:22 UTC`, duration 7.73s. Earlier failures were resolved before this final run.
- New/updated regressions cover: old environment clamp, first-cycle arrival without browser, error recovery, slow nonoverlapping HTTP cycles, actual shell Bybit-vs-mail cadence, cross-instance lease admission/renewal/finally/fencing, auxiliary separation/pause, three adapters reading the same persisted identity, shared active-query refresh, targeted scoped assignment/replay/failure recovery, and provider→archive→confirmation→ledger→assignment→three-read-path integration.
- Integration uses an explicitly isolated fake provider and fake Data API via the real Supabase query builder, **not production**. Existing PGlite confirmation/reversal tests execute the unchanged SQL in a temporary local database. Lease concurrency tests simulate atomic database predicates; they do not certify real production multi-Machine timing.
- `node --check scripts/fly-start.mjs`, `node --check scripts/bybit-poll.mjs`, `sh -n selfhost/sync-loop.sh`, `bash -n selfhost/bybit-sync.sh`, `git diff --check`: passed.
- Latest observed automatic compiler/build signal: **build OK, 00:38:12 UTC**. No standalone manual TypeScript check or Node production Docker build was run; those are restricted/unavailable here. This is not a Fly artifact boot certification.
- Actual local unauthenticated scheduler POST: **503 `sync_hook_not_configured`**. The development environment lacks the scheduler secret, and the handler refused before ingestion. This checks fail-closed behavior, not a successful authenticated scheduler run.

## Owner-side gates — not silently marked complete
- **Continuous Fly availability is still blocked by the checked-in idle-stop/zero-running-Machines policy** (`auto_stop_machines='stop'`, `min_machines_running=0`). An in-process timer cannot run while its Machine is stopped. No Fly setting was changed. Always-on capacity or an existing external always-on scheduler must be verified/configured through a separately authorized owner action before claiming uninterrupted polling with no visitors.
- Owner-controlled Node container build/boot and deployment remain required. The running mag-pro1.com instance was not changed or used for an authenticated new financial-transaction test.
- Verify real per-key card quota, cycle timing across all 10 accounts, stable confirmation/late reversal observation and active staff/account UI read-back after deployment. A large/slow database can still exceed a 5s pass; no results were hidden to manufacture that target.
- Realtime publication is absent; the code fallback works without it. Enabling those tables, if desired, is a separate reviewed non-destructive owner-side database setting change, not performed here.

## Exact changed files
Runtime/configuration:
- `Dockerfile`
- `scripts/fly-start.mjs`
- `scripts/bybit-poll.mjs`
- `selfhost/sync-loop.sh`
- `selfhost/bybit-sync.sh`
- `selfhost/docker-compose.yml`
- `selfhost/.env.example` (names/default documentation only, not live secrets)

Application:
- `src/lib/bybit.server.ts`
- `src/lib/bybit.functions.ts`
- `src/lib/bybit-sync-lease.server.ts`
- `src/lib/bybit-rate-limit.ts`
- `src/lib/work-assign.server.ts`
- `src/routes/api/public/hooks/bybit-ledger-sync.ts`
- `src/lib/bybit-refresh.ts`
- `src/lib/use-ledger-sync.ts`
- `src/lib/realtime/tables.ts`
- `src/components/admin/BybitTab.tsx`
- `src/components/admin/EmployeeWorkView.tsx`

Regression tests:
- `scripts/bybit-poll.test.mjs`
- `scripts/bybit-shell.test.mjs`
- `src/lib/bybit-sync-lease.test.ts`
- `src/lib/bybit-rate-limit.test.ts`
- `src/lib/bybit-refresh.test.ts`
- `src/lib/bybit-fast-path.test.ts`
- `src/lib/work-assign-targeted.test.ts`
- `src/lib/bybit-account-isolation.test.ts`
- `src/lib/bybit-ledger-read.test.ts`

Documentation/instructions:
- `selfhost/README.md`
- `scripts/AGENTS.md`
- `src/lib/AGENTS.md`
- `roadmap.md`
- `LAUNCH-READINESS-2026-11-21.md`
- `BYBIT-SYNC-2026-11-29.md`