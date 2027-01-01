-- ============================================================================
-- Migration 0001: Phase 1 Foundation
-- Tables: public.users, public.channels, private.rate_limits
-- Security: RLS + FORCE RLS, privilege-escalation trigger, hardened RPCs
-- ============================================================================

create schema if not exists private;

-- Reusable updated_at trigger function (hardened search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. USERS (private account data; keyed by Firebase UID)
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id text primary key,
  email text unique,
  phone text unique,
  display_name text not null check (char_length(display_name) between 1 and 80),
  avatar_url text,
  role text not null default 'viewer'
    check (role in ('viewer', 'creator', 'moderator', 'admin')),
  locale text not null default 'en'
    check (locale in ('en', 'ta')),
  theme text not null default 'system'
    check (theme in ('light', 'dark', 'system')),
  low_data_mode boolean not null default false,
  status text not null default 'active'
    check (status in ('active', 'suspended', 'banned')),
  suspended_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger users_set_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- Prevent authenticated users from modifying role, status, or suspended_until
create or replace function public.prevent_user_privilege_escalation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.role is distinct from old.role then
      raise exception 'Permission denied: cannot modify role'
        using errcode = '42501';
    end if;
    if new.status is distinct from old.status
       or new.suspended_until is distinct from old.suspended_until then
      raise exception 'Permission denied: cannot modify account status'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger users_prevent_privilege_escalation
  before update on public.users
  for each row execute function public.prevent_user_privilege_escalation();

alter table public.users enable row level security;
alter table public.users force row level security;

create policy "users_select_own"
  on public.users
  for select
  to authenticated
  using (id = (select auth.jwt() ->> 'sub'));

create policy "users_update_own_active"
  on public.users
  for update
  to authenticated
  using (
    id = (select auth.jwt() ->> 'sub')
    and status = 'active'
  )
  with check (
    id = (select auth.jwt() ->> 'sub')
    and status = 'active'
  );

-- Helper to verify active status without exposing other users' rows
create or replace function private.is_active_user(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = p_user_id
      and u.status = 'active'
  );
$$;

revoke all on function private.is_active_user(text) from public;
grant execute on function private.is_active_user(text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. CHANNELS (public creator identity; 1:1 with user in v1)
-- ----------------------------------------------------------------------------
create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null unique references public.users(id) on delete cascade,
  handle text not null unique
    check (handle ~ '^[a-z0-9][a-z0-9_-]{2,29}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  banner_url text,
  avatar_url text,
  subscriber_count integer not null default 0 check (subscriber_count >= 0),
  video_count integer not null default 0 check (video_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create index if not exists channels_handle_idx on public.channels (handle);

create trigger channels_set_updated_at
  before update on public.channels
  for each row execute function public.set_updated_at();

alter table public.channels enable row level security;
alter table public.channels force row level security;

create policy "channels_select_public"
  on public.channels
  for select
  to anon, authenticated
  using (true);

create policy "channels_insert_own_active"
  on public.channels
  for insert
  to authenticated
  with check (
    owner_id = (select auth.jwt() ->> 'sub')
    and private.is_active_user((select auth.jwt() ->> 'sub'))
  );

create policy "channels_update_own_active"
  on public.channels
  for update
  to authenticated
  using (
    owner_id = (select auth.jwt() ->> 'sub')
    and private.is_active_user((select auth.jwt() ->> 'sub'))
  )
  with check (
    owner_id = (select auth.jwt() ->> 'sub')
    and private.is_active_user((select auth.jwt() ->> 'sub'))
  );

create policy "channels_delete_own_active"
  on public.channels
  for delete
  to authenticated
  using (
    owner_id = (select auth.jwt() ->> 'sub')
    and private.is_active_user((select auth.jwt() ->> 'sub'))
  );

-- ----------------------------------------------------------------------------
-- 3. DISTRIBUTED RATE LIMITER (private UNLOGGED table; service_role only)
-- ----------------------------------------------------------------------------
create unlogged table if not exists private.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_reset_at timestamptz not null
);

create or replace function private.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_new_reset timestamptz := v_now + make_interval(secs => p_window_seconds);
  v_count integer;
  v_reset timestamptz;
begin
  insert into private.rate_limits as rl (key, count, window_reset_at)
  values (p_key, 1, v_new_reset)
  on conflict (key) do update
    set count = case
          when rl.window_reset_at <= v_now then 1
          else rl.count + 1
        end,
        window_reset_at = case
          when rl.window_reset_at <= v_now then v_new_reset
          else rl.window_reset_at
        end
  returning rl.count, rl.window_reset_at into v_count, v_reset;

  return query
  select
    (v_count <= p_limit) as allowed,
    greatest(p_limit - v_count, 0) as remaining,
    v_reset as reset_at;
end;
$$;

revoke all on function private.check_rate_limit(text, integer, integer) from public;
grant execute on function private.check_rate_limit(text, integer, integer) to service_role;

-- Public wrapper callable via supabaseAdmin.rpc('check_rate_limit', ...)
create or replace function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select * from private.check_rate_limit(p_key, p_limit, p_window_seconds);
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
