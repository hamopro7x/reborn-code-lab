# Secret leak remediation (do in this order)

Supabase `sb_secret_*` keys were committed in `.env`, `selfhost/.env` and `FLYIO.md`
(Sept 7–11, 2026). Treat every key listed below as compromised.

1. Make the GitHub repository **Private** (Settings → General → Danger Zone).
2. Rotate Supabase secret keys (Dashboard → Settings → API Keys): create new, update
   Fly (`fly secrets set SUPABASE_SERVICE_ROLE_KEY=...`) and the VPS `.env`, then delete the old ones.
3. Rotate every Bybit API key (create new READ-ONLY keys with an IP allow-list, re-enter them
   in the admin UI, delete the old ones on Bybit).
4. Rotate `SYNC_HOOK_SECRET` (and `MAIL_SYNC_SECRET` if set). Optional hardening.
5. Review Supabase logs and Bybit account activity since 2026-09-07 for unknown access.
6. (Optional) purge history — rotation is what actually protects you:
   ```bash
   pip install git-filter-repo
   git clone --mirror https://github.com/hamopro7x/reborn-code-lab.git && cd reborn-code-lab.git
   git filter-repo --invert-paths --path .env --path selfhost/.env --path-glob '**/.env'
   # FLYIO.md also had a key in older revisions:
   git filter-repo --replace-text <(echo 'regex:sb_secret_[A-Za-z0-9_-]{20,}==>REDACTED')
   git push --force --mirror
   ```
   Everyone with an existing clone/fork keeps the old data, so step 2–3 are mandatory.
