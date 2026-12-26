-- NextRate AI v2.0 — Hardened Supabase PostgreSQL Schema, Indexes, Flags & Strict RLS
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

-- 3. Price Alerts (In-App + Cloud Telegram / Webhook)
create table if not exists public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  symbol text not null,
  target_price numeric not null check (target_price > 0),
  direction text not null check (direction in ('above', 'below')),
  is_active boolean not null default true,
  delivery_channel text not null default 'in_app' check (delivery_channel in ('in_app', 'telegram', 'webhook')),
  webhook_url text,
  telegram_chat_id text,
  cooldown_minutes int not null default 15 check (cooldown_minutes >= 1 and cooldown_minutes <= 1440),
  triggered_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.price_alerts add column if not exists delivery_channel text not null default 'in_app';
alter table public.price_alerts add column if not exists webhook_url text;
alter table public.price_alerts add column if not exists telegram_chat_id text;
alter table public.price_alerts add column if not exists cooldown_minutes int not null default 15;

alter table public.profiles add column if not exists daily_strategy_explains int not null default 0;
alter table public.profiles add column if not exists last_explain_date date;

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
  razorpay_payment_id text unique,
  status text not null,
  amount_paise int not null check (amount_paise > 0),
  currency text not null default 'INR',
  created_at timestamptz not null default now()
);

-- 6. Runtime Feature Flags (1-Click Kill-Switch)
create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default true,
  description text,
  updated_at timestamptz not null default now()
);

insert into public.feature_flags (key, enabled, description)
values
  ('ai_deep_desk', true, 'Enable Pro/Admin 4-Agent Deep Desk (gpt-oss-120b)'),
  ('ai_copilot_chat', true, 'Enable telemetry-grounded AI Copilot chat'),
  ('crowd_odds_widget', true, 'Enable Polymarket Crowd Odds Pulse widget'),
  ('razorpay_billing', true, 'Enable Razorpay Pro checkout & upgrades'),
  ('maintenance_banner', false, 'Show global maintenance notice banner')
on conflict (key) do nothing;

-- 7. Sanitized Runtime Error Logs
create table if not exists public.error_logs (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'web' check (source in ('web', 'worker')),
  route text not null default '/',
  app_version text not null default '2.0.0',
  message text not null,
  stack text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 8. Unified Crypto + Fiat + Metals Portfolio Holdings
create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  asset_code text not null,
  asset_category text not null check (asset_category in ('crypto', 'fiat', 'metal')),
  quantity numeric not null check (quantity > 0),
  avg_buy_price_usd numeric not null default 0 check (avg_buy_price_usd >= 0),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_portfolio_holdings_user
  on public.portfolio_holdings (user_id, created_at desc);

-- Explicit B-tree & Composite Indexes (Zero full-table scans)
create index if not exists idx_watchlists_user_order
  on public.watchlists (user_id, sort_order);

create index if not exists idx_price_alerts_user_active
  on public.price_alerts (user_id, is_active);

create index if not exists idx_saved_reports_user_recent
  on public.saved_reports (user_id, created_at desc);

create index if not exists idx_subscriptions_user_status
  on public.subscriptions (user_id, status);

create unique index if not exists idx_subscriptions_razorpay_order_id
  on public.subscriptions (razorpay_order_id);

create unique index if not exists idx_subscriptions_razorpay_payment_id
  on public.subscriptions (razorpay_payment_id)
  where razorpay_payment_id is not null;

create index if not exists idx_profiles_plan_admin
  on public.profiles (plan, is_admin);

create index if not exists idx_error_logs_created_at
  on public.error_logs (created_at desc);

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

-- Prevent authenticated users from escalating privileges or resetting scan quotas
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    if new.plan is distinct from old.plan
       or new.is_admin is distinct from old.is_admin
       or new.pro_expires_at is distinct from old.pro_expires_at
       or new.daily_ai_scans is distinct from old.daily_ai_scans
       or new.last_scan_date is distinct from old.last_scan_date
       or new.daily_strategy_explains is distinct from old.daily_strategy_explains
       or new.last_explain_date is distinct from old.last_explain_date then
      raise exception 'Insufficient privileges to modify billing, admin, or quota fields';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_escalation on public.profiles;
create trigger trg_prevent_profile_escalation
  before update on public.profiles
  for each row execute procedure public.prevent_profile_privilege_escalation();

-- Atomic Daily AI Scan Counter (Eliminates concurrent race conditions)
create or replace function public.consume_ai_scan(p_user_id uuid, p_limit int)
returns table (allowed boolean, remaining int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used int;
begin
  update public.profiles
  set
    daily_ai_scans = case
      when last_scan_date is distinct from current_date then 1
      else daily_ai_scans + 1
    end,
    last_scan_date = current_date
  where id = p_user_id
    and (
      last_scan_date is distinct from current_date
      or daily_ai_scans < p_limit
    )
  returning daily_ai_scans into v_used;

  if not found then
    return query select false, 0;
    return;
  end if;

  return query select true, greatest(0, p_limit - v_used);
end;
$$;

create or replace function public.consume_strategy_explain(p_user_id uuid, p_limit int)
returns table (allowed boolean, remaining int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used int;
begin
  update public.profiles
  set
    daily_strategy_explains = case
      when last_explain_date is distinct from current_date then 1
      else daily_strategy_explains + 1
    end,
    last_explain_date = current_date
  where id = p_user_id
    and (
      last_explain_date is distinct from current_date
      or daily_strategy_explains < p_limit
    )
  returning daily_strategy_explains into v_used;

  if not found then
    return query select false, 0;
    return;
  end if;

  return query select true, greatest(0, p_limit - v_used);
end;
$$;

revoke all on function public.consume_ai_scan(uuid, int) from public, anon, authenticated;
grant execute on function public.consume_ai_scan(uuid, int) to service_role;

revoke all on function public.consume_strategy_explain(uuid, int) from public, anon, authenticated;
grant execute on function public.consume_strategy_explain(uuid, int) to service_role;

-- Enable Row-Level Security on ALL 7 tables
alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.price_alerts enable row level security;
alter table public.saved_reports enable row level security;
alter table public.subscriptions enable row level security;
alter table public.feature_flags enable row level security;
alter table public.error_logs enable row level security;
alter table public.portfolio_holdings enable row level security;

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

-- Feature Flags RLS (public read; writes strictly via Worker service_role)
drop policy if exists "Public can read feature flags" on public.feature_flags;
create policy "Public can read feature flags"
  on public.feature_flags for select
  using (true);

-- Error Logs RLS (admins can read; writes strictly via Worker service_role)
drop policy if exists "Admins can view error logs" on public.error_logs;
create policy "Admins can view error logs"
  on public.error_logs for select
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_admin = true
    )
  );

-- Portfolio Holdings RLS
drop policy if exists "Users manage own portfolio holdings" on public.portfolio_holdings;
create policy "Users manage own portfolio holdings"
  on public.portfolio_holdings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
