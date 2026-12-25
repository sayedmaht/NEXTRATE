-- NextRate AI v2.0 — Supabase PostgreSQL Schema & Strict RLS
-- Run this in Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  is_admin boolean not null default false,
  pro_expires_at timestamptz,
  daily_ai_scans int not null default 0 check (daily_ai_scans >= 0),
  last_scan_date date,
  created_at timestamptz not null default now()
);

-- 2. Watchlists
create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  asset_type text not null default 'crypto' check (asset_type in ('crypto', 'fiat')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);

-- 3. Price Alerts
create table if not exists public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  target_price numeric not null check (target_price > 0),
  direction text not null check (direction in ('above', 'below')),
  is_active boolean not null default true,
  triggered_at timestamptz,
  created_at timestamptz not null default now()
);

-- 4. Saved AI Market Desk Reports
create table if not exists public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  timeframe text not null,
  bias text not null,
  conviction int not null check (conviction >= 0 and conviction <= 100),
  safety_mode boolean not null default false,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

-- 5. Razorpay Subscriptions Ledger
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  razorpay_order_id text not null unique,
  razorpay_payment_id text,
  status text not null,
  amount_paise int not null check (amount_paise > 0),
  currency text not null default 'INR',
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_watchlists_user_sort on public.watchlists (user_id, sort_order, created_at);
create index if not exists idx_price_alerts_user_active on public.price_alerts (user_id, is_active, created_at desc);
create index if not exists idx_saved_reports_user_created on public.saved_reports (user_id, created_at desc);
create index if not exists idx_subscriptions_user_created on public.subscriptions (user_id, created_at desc);

-- Auto-create profile row on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, plan, is_admin, daily_ai_scans)
  values (new.id, new.email, 'free', false, 0)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Prevent authenticated users from escalating their own plan, pro_expires_at, or is_admin
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    if new.plan is distinct from old.plan
       or new.is_admin is distinct from old.is_admin
       or new.pro_expires_at is distinct from old.pro_expires_at then
      raise exception 'Insufficient privileges to modify billing or admin fields';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_escalation on public.profiles;
create trigger trg_prevent_profile_escalation
  before update on public.profiles
  for each row execute procedure public.prevent_profile_privilege_escalation();

-- Enable Row-Level Security on every table
alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.price_alerts enable row level security;
alter table public.saved_reports enable row level security;
alter table public.subscriptions enable row level security;

-- Profiles RLS
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can update own non-privileged profile" on public.profiles;
create policy "Users can update own non-privileged profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Watchlists RLS
drop policy if exists "Users manage own watchlists" on public.watchlists;
create policy "Users manage own watchlists"
  on public.watchlists for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Price Alerts RLS
drop policy if exists "Users manage own price alerts" on public.price_alerts;
create policy "Users manage own price alerts"
  on public.price_alerts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Saved Reports RLS
drop policy if exists "Users manage own saved reports" on public.saved_reports;
create policy "Users manage own saved reports"
  on public.saved_reports for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Subscriptions RLS (read-only for owner; writes strictly via Worker service_role)
drop policy if exists "Users can view own subscriptions" on public.subscriptions;
create policy "Users can view own subscriptions"
  on public.subscriptions for select
  using (auth.uid() = user_id);
