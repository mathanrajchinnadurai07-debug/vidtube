-- ============================================================================
-- Migration 0003: Phase 2 Videos, Full-Text Search Trigger & RLS
-- ============================================================================

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null,
  owner_id text not null,
  provider_asset_id text unique,
  status text not null default 'pending_upload'
    check (status in ('pending_upload', 'processing', 'ready', 'failed', 'removed')),
  visibility text not null default 'private'
    check (visibility in ('public', 'unlisted', 'private')),
  title text not null check (char_length(title) between 1 and 150),
  description text not null default '' check (char_length(description) <= 5000),
  category text not null default 'general'
    check (category in (
      'general', 'education', 'music', 'gaming',
      'tech', 'news', 'sports', 'entertainment', 'lifestyle'
    )),
  tags text[] not null default '{}',
  language text not null default 'en',
  duration_seconds integer check (duration_seconds >= 0),
  thumbnail_url text,
  is_age_restricted boolean not null default false,
  view_count bigint not null default 0 check (view_count >= 0),
  like_count integer not null default 0 check (like_count >= 0),
  dislike_count integer not null default 0 check (dislike_count >= 0),
  comment_count integer not null default 0 check (comment_count >= 0),
  search_vector tsvector,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint videos_channel_owner_fk
    foreign key (channel_id, owner_id)
    references public.channels (id, owner_id)
    on delete cascade
);

create index if not exists videos_public_feed_idx
  on public.videos (published_at desc)
  where visibility = 'public' and status = 'ready';

create index if not exists videos_channel_created_idx
  on public.videos (channel_id, created_at desc);

create index if not exists videos_search_vector_gin_idx
  on public.videos using gin (search_vector);

create trigger videos_set_updated_at
  before update on public.videos
  for each row execute function public.set_updated_at();

-- Populate weighted search_vector via trigger (avoids IMMUTABLE restriction on array_to_string)
create or replace function public.videos_update_search_vector()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_vector :=
    setweight(to_tsvector('pg_catalog.simple', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('pg_catalog.simple', coalesce(array_to_string(new.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('pg_catalog.simple', coalesce(new.description, '')), 'C');
  return new;
end;
$$;

create trigger videos_search_vector_trg
  before insert or update of title, tags, description on public.videos
  for each row execute function public.videos_update_search_vector();

-- Keep channels.video_count synchronized when public ready videos change
create or replace function public.sync_channel_video_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was_public boolean := false;
  v_is_public boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was_public := (old.visibility = 'public' and old.status = 'ready');
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is_public := (new.visibility = 'public' and new.status = 'ready');
  end if;

  if not v_was_public and v_is_public then
    update public.channels
    set video_count = video_count + 1
    where id = new.channel_id;
  elsif v_was_public and not v_is_public then
    update public.channels
    set video_count = greatest(video_count - 1, 0)
    where id = old.channel_id;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger videos_sync_channel_count_trg
  after insert or update of visibility, status or delete on public.videos
  for each row execute function public.sync_channel_video_count();

-- Row Level Security
alter table public.videos enable row level security;
alter table public.videos force row level security;

-- Public ready videos are readable by everyone; private/unlisted ONLY by owner.
-- Unlisted videos are served exclusively via server-verified GET /api/videos/[id].
create policy "videos_select_public_or_owner"
  on public.videos
  for select
  to anon, authenticated
  using (
    (visibility = 'public' and status = 'ready')
    or owner_id = ((select auth.jwt()) ->> 'sub')
  );

create policy "videos_insert_owner_active"
  on public.videos
  for insert
  to authenticated
  with check (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

create policy "videos_update_owner_active"
  on public.videos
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

create policy "videos_delete_owner_active"
  on public.videos
  for delete
  to authenticated
  using (
    owner_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- Storage bucket for custom thumbnails (publicly readable, owner-writable via API/signed URL)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'thumbnails',
  'thumbnails',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
