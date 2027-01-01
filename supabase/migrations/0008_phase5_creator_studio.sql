-- ============================================================================
-- Migration 0008: Phase 5 Creator Studio & Analytics
-- Tables: video_view_events, video_daily_stats
-- RPC: rpc_record_video_view (dedupes same-hour refreshes & syncs daily stats)
-- ============================================================================

create table if not exists public.video_view_events (
  id bigint generated always as identity primary key,
  video_id uuid not null references public.videos(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  viewer_id text references public.users(id) on delete set null,
  session_hash text not null,
  view_bucket timestamptz not null,
  watch_seconds integer not null default 0 check (watch_seconds >= 0),
  created_at timestamptz not null default now(),
  unique (video_id, session_hash, view_bucket)
);

create index if not exists video_view_events_channel_day_idx
  on public.video_view_events (channel_id, created_at desc);

create index if not exists video_view_events_video_day_idx
  on public.video_view_events (video_id, created_at desc);

create index if not exists video_view_events_viewer_idx
  on public.video_view_events (viewer_id);

alter table public.video_view_events enable row level security;
alter table public.video_view_events force row level security;

create policy "video_view_events_select_channel_owner"
  on public.video_view_events
  for select
  to authenticated
  using (
    exists (
      select 1 from public.channels c
      where c.id = video_view_events.channel_id
        and c.owner_id = ((select auth.jwt()) ->> 'sub')
    )
  );

create table if not exists public.video_daily_stats (
  video_id uuid not null references public.videos(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  day date not null,
  views integer not null default 0 check (views >= 0),
  watch_seconds bigint not null default 0 check (watch_seconds >= 0),
  primary key (video_id, day)
);

create index if not exists video_daily_stats_channel_day_idx
  on public.video_daily_stats (channel_id, day desc);

alter table public.video_daily_stats enable row level security;
alter table public.video_daily_stats force row level security;

create policy "video_daily_stats_select_channel_owner"
  on public.video_daily_stats
  for select
  to authenticated
  using (
    exists (
      select 1 from public.channels c
      where c.id = video_daily_stats.channel_id
        and c.owner_id = ((select auth.jwt()) ->> 'sub')
    )
  );

-- Atomic view & watch-time recorder (dedupes within 1-hour bucket per session)
create or replace function private.record_video_view(
  p_video_id uuid,
  p_session_hash text,
  p_watch_seconds integer,
  p_viewer_id text default null,
  p_event_time timestamptz default now()
)
returns table (counted_new_view boolean, total_views bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel_id uuid;
  v_bucket timestamptz := date_trunc('hour', p_event_time);
  v_day date := (p_event_time at time zone 'UTC')::date;
  v_prev_watch integer;
  v_new_watch integer := greatest(coalesce(p_watch_seconds, 0), 0);
  v_watch_delta integer := 0;
  v_view_delta integer := 0;
  v_total bigint;
begin
  select channel_id into v_channel_id
  from public.videos
  where id = p_video_id and status = 'ready'
  for update;

  if not found then
    raise exception 'Video not found or not ready';
  end if;

  select watch_seconds into v_prev_watch
  from public.video_view_events
  where video_id = p_video_id
    and session_hash = p_session_hash
    and view_bucket = v_bucket;

  if not found then
    insert into public.video_view_events (
      video_id, channel_id, viewer_id, session_hash, view_bucket, watch_seconds, created_at
    ) values (
      p_video_id, v_channel_id, p_viewer_id, p_session_hash, v_bucket, v_new_watch, p_event_time
    );
    v_view_delta := 1;
    v_watch_delta := v_new_watch;
  else
    if v_new_watch > v_prev_watch then
      v_watch_delta := v_new_watch - v_prev_watch;
      update public.video_view_events
      set watch_seconds = v_new_watch
      where video_id = p_video_id
        and session_hash = p_session_hash
        and view_bucket = v_bucket;
    end if;
  end if;

  if v_view_delta > 0 or v_watch_delta > 0 then
    insert into public.video_daily_stats (video_id, channel_id, day, views, watch_seconds)
    values (p_video_id, v_channel_id, v_day, v_view_delta, v_watch_delta)
    on conflict (video_id, day) do update
      set views = video_daily_stats.views + v_view_delta,
          watch_seconds = video_daily_stats.watch_seconds + v_watch_delta;
  end if;

  if v_view_delta > 0 then
    update public.videos
    set view_count = view_count + v_view_delta
    where id = p_video_id
    returning view_count into v_total;
  else
    select view_count into v_total from public.videos where id = p_video_id;
  end if;

  return query select (v_view_delta > 0), v_total;
end;
$$;

create or replace function public.rpc_record_video_view(
  p_video_id uuid,
  p_session_hash text,
  p_watch_seconds integer,
  p_viewer_id text default null,
  p_event_time timestamptz default now()
)
returns table (counted_new_view boolean, total_views bigint)
language sql
security definer
set search_path = ''
as $$
  select * from private.record_video_view(
    p_video_id, p_session_hash, p_watch_seconds, p_viewer_id, p_event_time
  );
$$;

revoke execute on function private.record_video_view(uuid, text, integer, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.rpc_record_video_view(uuid, text, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.rpc_record_video_view(uuid, text, integer, text, timestamptz) to service_role;
