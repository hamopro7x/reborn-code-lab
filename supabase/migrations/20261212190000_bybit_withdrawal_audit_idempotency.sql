-- Durable, service-role-only audit/idempotency ledger for Bybit withdrawals.
-- No withdrawal execution is enabled by this migration.
create table if not exists public.bybit_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  client_request_id uuid not null,
  bybit_request_id varchar(32) not null,
  payload_fingerprint text not null,
  coin text not null check (coin ~ '^[A-Z0-9]{2,20}$'),
  chain text not null check (length(chain) between 1 and 40),
  amount numeric(36, 18) not null check (amount > 0),
  destination_sha256 text not null check (destination_sha256 ~ '^[0-9a-f]{64}$'),
  destination_last4 text not null check (length(destination_last4) <= 4),
  status text not null default 'prepared'
    check (status in ('prepared','submitting','submitted','unknown','rejected','failed','reconciled')),
  bybit_withdrawal_id text,
  error_code text,
  error_message text,
  submitted_at timestamptz,
  reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bybit_withdrawal_client_request_unique unique (account_id, client_request_id),
  constraint bybit_withdrawal_provider_request_unique unique (bybit_request_id)
);

comment on table public.bybit_withdrawal_requests is
  'Private audit/idempotency ledger for Bybit withdrawals. Stores only a destination hash and last four characters; never store API credentials or full destination addresses.';
comment on column public.bybit_withdrawal_requests.bybit_request_id is
  'Unique Bybit requestId sent to /v5/asset/withdraw/create; generated server-side and never reused for a different payload.';
comment on column public.bybit_withdrawal_requests.payload_fingerprint is
  'SHA-256 fingerprint of normalized immutable withdrawal parameters, used to reject idempotency-key reuse with changed data.';

create index if not exists bybit_withdrawal_requests_account_created_idx
  on public.bybit_withdrawal_requests (account_id, created_at desc);
create index if not exists bybit_withdrawal_requests_status_created_idx
  on public.bybit_withdrawal_requests (status, created_at desc);

alter table public.bybit_withdrawal_requests enable row level security;
revoke all on table public.bybit_withdrawal_requests from public, anon, authenticated;
grant select, insert, update on table public.bybit_withdrawal_requests to service_role;
