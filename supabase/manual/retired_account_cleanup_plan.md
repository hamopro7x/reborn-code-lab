# Former OKX cleanup plan — superseded, do not execute

## Current decision

On 14 December 2026 the owner explicitly requested restoration of the OKX system. The earlier removal and account-cleanup decision is superseded. This file is retained only as historical context; it is not a cleanup checklist and must not be used to delete OKX accounts, credentials, ledger rows, assignments or shifts.

No SQL in this historical plan is executed by the application. Restoration does not recreate deleted production rows or credentials. The owner links OKX accounts again through the admin interface and securely supplies new or existing API credentials there.

## Shared schema remains required

Keep `public.bybit_accounts.provider`, `bybit_accounts_provider_check`, and `bybit_accounts_provider_idx`. Bybit reads only `provider='bybit'` or legacy null-provider rows; OKX reads only `provider='okx'`. Both providers use account-scoped central-ledger identities and the existing shift-assignment path.

Do not drop or alter shared tables, provider constraints, existing Bybit data, employee history, credentials, roles, RLS or RPCs as part of restoring OKX.
