create table if not exists public.tiktok_oauth_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tiktok_oauth_states_expiry_idx on public.tiktok_oauth_states(expires_at);

create table if not exists public.tiktok_accounts (
  id uuid primary key default gen_random_uuid(),
  open_id text not null unique,
  display_name text not null,
  avatar_url text,
  profile_url text,
  bio_description text,
  scope text not null default '',
  linked_by uuid references auth.users(id) on delete set null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.tiktok_account_secrets (
  account_id uuid primary key references public.tiktok_accounts(id) on delete cascade,
  access_token_ciphertext text not null,
  refresh_token_ciphertext text not null,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.tiktok_oauth_states enable row level security;
alter table public.tiktok_accounts enable row level security;
alter table public.tiktok_account_secrets enable row level security;
revoke all on public.tiktok_oauth_states, public.tiktok_accounts, public.tiktok_account_secrets from anon, authenticated;
grant all on public.tiktok_oauth_states, public.tiktok_accounts, public.tiktok_account_secrets to service_role;
