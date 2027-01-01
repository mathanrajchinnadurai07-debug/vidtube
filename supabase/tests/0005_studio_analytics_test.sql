-- ============================================================================
-- Phase 5 Gate Proof: Creator Studio Analytics Match Raw Database Rows 100%
-- ============================================================================
begin;

insert into public.users (id, email, display_name, role, status)
values
  ('p5_creator', 'p5_creator@test.local', 'Studio Creator', 'creator', 'active'),
  ('p5_other',   'p5_other@test.local',   'Other User',     'viewer',  'active');

insert into public.channels (owner_id, handle, name)
values ('p5_creator', 'p5_studio_ch', 'Studio Channel');

with ch as (select id from public.channels where owner_id = 'p5_creator')
insert into public.videos (channel_id, owner_id, provider_asset_id, status, visibility, title)
select ch.id, 'p5_creator', 'p5_vid_1', 'ready', 'public', 'Video One' from ch
union all
select ch.id, 'p5_creator', 'p5_vid_2', 'ready', 'public', 'Video Two' from ch;

do $$
declare
  v1 uuid; v2 uuid; v_ch uuid;
  v_raw_views bigint; v_raw_watch bigint;
  v_daily_views bigint; v_daily_watch bigint;
  v_video_views bigint;
begin
  select id into v_ch from public.channels where owner_id = 'p5_creator';
  select id into v1 from public.videos where provider_asset_id = 'p5_vid_1';
  select id into v2 from public.videos where provider_asset_id = 'p5_vid_2';

  -- Same session refreshes 3 times in same hour with increasing watch_seconds: must count as 1 view, 120s watch time!
  perform public.rpc_record_video_view(v1, 'sess_a', 30, 'p5_other', now() - interval '2 days');
  perform public.rpc_record_video_view(v1, 'sess_a', 75, 'p5_other', now() - interval '2 days');
  perform public.rpc_record_video_view(v1, 'sess_a', 120, 'p5_other', now() - interval '2 days');

  -- Distinct sessions across days
  perform public.rpc_record_video_view(v1, 'sess_b', 200, null, now() - interval '1 day');
  perform public.rpc_record_video_view(v2, 'sess_c', 90, null, now());

  select count(*), coalesce(sum(watch_seconds), 0)
    into v_raw_views, v_raw_watch
    from public.video_view_events where channel_id = v_ch;

  select coalesce(sum(views), 0), coalesce(sum(watch_seconds), 0)
    into v_daily_views, v_daily_watch
    from public.video_daily_stats where channel_id = v_ch;

  select coalesce(sum(view_count), 0)
    into v_video_views
    from public.videos where channel_id = v_ch;

  if v_raw_views <> 3 or v_raw_watch <> 410 then
    raise exception 'FAIL raw events: views=% watch=%', v_raw_views, v_raw_watch;
  end if;
  if v_daily_views <> v_raw_views or v_daily_watch <> v_raw_watch or v_video_views <> v_raw_views then
    raise exception 'FAIL mismatch: daily=%/%, video_views=%, raw=%/%',
      v_daily_views, v_daily_watch, v_video_views, v_raw_views, v_raw_watch;
  end if;
end $$;

-- Verify RLS: p5_other cannot read p5_creator's analytics
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"p5_other","role":"authenticated"}', true);
do $$
declare v_cnt int;
begin
  select count(*) into v_cnt from public.video_daily_stats;
  if v_cnt <> 0 then
    raise exception 'FAIL RLS: other user saw % analytics rows', v_cnt;
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE5_STUDIO_ANALYTICS_EXACT_MATCH_PASSED' as result;
