-- ============================================================================
-- Migration 0006: Split playlist_items write policies so SELECT has a single policy
-- ============================================================================

drop policy if exists "playlist_items_modify_owner" on public.playlist_items;

create policy "playlist_items_insert_owner"
  on public.playlist_items
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );

create policy "playlist_items_update_owner"
  on public.playlist_items
  for update
  to authenticated
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  )
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );

create policy "playlist_items_delete_owner"
  on public.playlist_items
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );
