-- ============================================================================
-- Migration 0002: Phase 1 Supabase Security & Performance Advisor Fixes
-- 1. Explicitly revoke EXECUTE on check_rate_limit from anon & authenticated
-- 2. Wrap (select auth.jwt()) in RLS policies for Postgres initPlan caching
-- 3. Drop duplicate channels_handle_idx (handle already has UNIQUE index)
-- ============================================================================

revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

revoke execute on function private.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function private.check_rate_limit(text, integer, integer) to service_role;

drop index if exists public.channels_handle_idx;

drop policy if exists "users_select_own" on public.users;
create policy "users_select_own"
  on public.users
  for select
  to authenticated
  using (id = ((select auth.jwt()) ->> 'sub'));

drop policy if exists "users_update_own_active" on public.users;
create policy "users_update_own_active"
  on public.users
  for update
  to authenticated
  using (
    id = ((select auth.jwt()) ->> 'sub')
    and status = 'active'
  )
  with check (
    id = ((select auth.jwt()) ->> 'sub')
    and status = 'active'
  );

drop policy if exists "channels_insert_own_active" on public.channels;
create policy "channels_insert_own_active"
  on public.channels
  for insert
  to authenticated
  with check (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

drop policy if exists "channels_update_own_active" on public.channels;
create policy "channels_update_own_active"
  on public.channels
  for update
  to authenticated
  using (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  )
  with check (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

drop policy if exists "channels_delete_own_active" on public.channels;
create policy "channels_delete_own_active"
  on public.channels
  for delete
  to authenticated
  using (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );
