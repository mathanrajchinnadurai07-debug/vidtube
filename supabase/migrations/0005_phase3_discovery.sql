-- ============================================================================
-- Migration 0005: Phase 3 Discovery
-- Tables: watch_history, playlists, playlist_items
-- Indexes: trending, category feed, partial unique Watch Later, FK covering
-- RPC: search_videos_fts (SECURITY INVOKER — enforces RLS automatically)
-- ============================================================================

-- Additional discovery indexes on videos
create index if not exists videos_trending_idx
  on public.videos (view_count desc, published_at desc)
  where visibility = 'public' and status = 'ready';

create index if not exists videos_category_feed_idx
  on public.videos (category, published_at desc)
  where visibility = 'public' and status = 'ready';

-- ----------------------------------------------------------------------------
-- 1. WATCH HISTORY (strictly private per user)
-- ----------------------------------------------------------------------------
create table if not exists public.watch_history (
  user_id text not null references public.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  last_position_seconds integer not null default 0 check (last_position_seconds >= 0),
  watch_duration_seconds integer not null default 0 check (watch_duration_seconds >= 0),
  completed boolean not null default false,
  watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index if not exists watch_history_user_recent_idx
  on public.watch_history (user_id, watched_at desc);

create index if not exists watch_history_video_idx
  on public.watch_history (video_id);

alter table public.watch_history enable row level security;
alter table public.watch_history force row level security;

create policy "watch_history_own_all"
  on public.watch_history
  for all
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'))
  with check (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- ----------------------------------------------------------------------------
-- 2. PLAYLISTS & WATCH LATER
-- ----------------------------------------------------------------------------
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  visibility text not null default 'private'
    check (visibility in ('public', 'unlisted', 'private')),
  is_watch_later boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Guarantee at most ONE Watch Later playlist per user
create unique index if not exists playlists_one_watch_later_idx
  on public.playlists (owner_id)
  where is_watch_later = true;

create index if not exists playlists_owner_updated_idx
  on public.playlists (owner_id, updated_at desc);

create trigger playlists_set_updated_at
  before update on public.playlists
  for each row execute function public.set_updated_at();

alter table public.playlists enable row level security;
alter table public.playlists force row level security;

create policy "playlists_select_public_or_owner"
  on public.playlists
  for select
  to anon, authenticated
  using (
    visibility = 'public'
    or owner_id = ((select auth.jwt()) ->> 'sub')
  );

create policy "playlists_insert_owner_active"
  on public.playlists
  for insert
  to authenticated
  with check (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

create policy "playlists_update_owner_active"
  on public.playlists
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

create policy "playlists_delete_owner_active"
  on public.playlists
  for delete
  to authenticated
  using (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and is_watch_later = false
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- ----------------------------------------------------------------------------
-- 3. PLAYLIST ITEMS
-- ----------------------------------------------------------------------------
create table if not exists public.playlist_items (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  added_at timestamptz not null default now(),
  primary key (playlist_id, video_id)
);

create index if not exists playlist_items_order_idx
  on public.playlist_items (playlist_id, position asc, added_at desc);

create index if not exists playlist_items_video_idx
  on public.playlist_items (video_id);

alter table public.playlist_items enable row level security;
alter table public.playlist_items force row level security;

create policy "playlist_items_select_visible"
  on public.playlist_items
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.playlists p
      where p.id = playlist_items.playlist_id
        and (
          p.visibility = 'public'
          or p.owner_id = ((select auth.jwt()) ->> 'sub')
        )
    )
  );

create policy "playlist_items_modify_owner"
  on public.playlist_items
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  )
  with check (
    exists (
      select 1
      from public.playlists p
      where p.id = playlist_items.playlist_id
        and p.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );

-- ----------------------------------------------------------------------------
-- 4. FULL-TEXT SEARCH RPC (SECURITY INVOKER — respects RLS automatically)
-- ----------------------------------------------------------------------------
create or replace function public.search_videos_fts(
  p_query text,
  p_category text default null,
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (
  id uuid,
  channel_id uuid,
  title text,
  description text,
  category text,
  tags text[],
  duration_seconds integer,
  thumbnail_url text,
  view_count bigint,
  published_at timestamptz,
  channel_handle text,
  channel_name text,
  channel_avatar_url text,
  rank real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select websearch_to_tsquery('pg_catalog.simple', coalesce(p_query, '')) as tsq
  )
  select
    v.id,
    v.channel_id,
    v.title,
    v.description,
    v.category,
    v.tags,
    v.duration_seconds,
    v.thumbnail_url,
    v.view_count,
    v.published_at,
    c.handle as channel_handle,
    c.name as channel_name,
    c.avatar_url as channel_avatar_url,
    ts_rank_cd(v.search_vector, q.tsq) as rank
  from public.videos v
  join public.channels c on c.id = v.channel_id
  cross join q
  where v.visibility = 'public'
    and v.status = 'ready'
    and (p_category is null or v.category = p_category)
    and (
      (q.tsq <> ''::tsquery and v.search_vector @@ q.tsq)
      or v.title ilike '%' || replace(coalesce(p_query, ''), '%', '') || '%'
    )
  order by rank desc, v.view_count desc, v.published_at desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
$$;
