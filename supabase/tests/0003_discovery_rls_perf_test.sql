-- ============================================================================
-- Phase 3 Gate Proof: 500-Video Performance Benchmark & Discovery RLS Isolation
-- Runs inside a rolled-back transaction so no synthetic rows persist.
-- ============================================================================
begin;

insert into public.users (id, email, display_name, role, status)
values
  ('p3_alice', 'p3_alice@test.local', 'Alice', 'viewer', 'active'),
  ('p3_bob',   'p3_bob@test.local',   'Bob',   'creator', 'active');

insert into public.channels (owner_id, handle, name)
values ('p3_bob', 'p3_bob_studio', 'Bob Studio');

-- Seed 500 public ready videos across categories
with ch as (select id from public.channels where owner_id = 'p3_bob'),
     cats as (select array['general','education','music','gaming','tech','news','sports','entertainment','lifestyle'] as arr)
insert into public.videos (
  channel_id, owner_id, provider_asset_id, status, visibility,
  title, description, category, tags, duration_seconds, view_count, published_at
)
select
  ch.id,
  'p3_bob',
  'p3_asset_' || g,
  'ready',
  'public',
  case when g % 25 = 0 then 'Kubernetes Tutorial Deep Dive #' || g else 'Sample Video Episode #' || g end,
  'Detailed guide covering topic number ' || g || ' with practical demos.',
  cats.arr[1 + (g % 9)],
  case when g % 25 = 0 then array['kubernetes','devops','tech'] else array['video','demo'] end,
  120 + (g % 900),
  (g * 17) % 100000,
  now() - make_interval(hours => g)
from ch, cats, generate_series(1, 500) as g;

-- Seed private watch history & playlists for Bob
insert into public.watch_history (user_id, video_id, last_position_seconds)
select 'p3_bob', id, 42 from public.videos where owner_id = 'p3_bob' limit 3;

insert into public.playlists (owner_id, title, visibility, is_watch_later)
values
  ('p3_bob', 'Watch Later', 'private', true),
  ('p3_bob', 'Public Tech Picks', 'public', false);

-- Verify duplicate Watch Later is blocked by unique index
do $$
begin
  insert into public.playlists (owner_id, title, visibility, is_watch_later)
  values ('p3_bob', 'Duplicate WL', 'private', true);
  raise exception 'FAIL: Duplicate Watch Later was allowed!';
exception
  when unique_violation then
    null;
end $$;

-- Verify Alice cannot read Bob's watch_history or private playlists
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"p3_alice","role":"authenticated"}', true);

do $$
declare v_hist int; v_priv_pl int; v_pub_pl int;
begin
  select count(*) into v_hist from public.watch_history where user_id = 'p3_bob';
  select count(*) into v_priv_pl from public.playlists where owner_id = 'p3_bob' and visibility = 'private';
  select count(*) into v_pub_pl from public.playlists where owner_id = 'p3_bob' and visibility = 'public';
  if v_hist <> 0 or v_priv_pl <> 0 or v_pub_pl <> 1 then
    raise exception 'FAIL RLS: hist=%, priv_pl=%, pub_pl=%', v_hist, v_priv_pl, v_pub_pl;
  end if;
end $$;

-- Benchmark FTS search across 500 videos
do $$
declare
  v_t0 timestamptz;
  v_ms numeric;
  v_fts_cnt int;
begin
  v_t0 := clock_timestamp();
  select count(*) into v_fts_cnt from public.search_videos_fts('kubernetes tutorial', null, 24, 0);
  v_ms := extract(epoch from (clock_timestamp() - v_t0)) * 1000;
  if v_fts_cnt <> 20 then
    raise exception 'FAIL FTS: expected 20 matches, got %', v_fts_cnt;
  end if;
  if v_ms > 500 then
    raise exception 'FAIL PERF: FTS took % ms (> 500ms)', v_ms;
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE3_DISCOVERY_RLS_AND_500_VIDEO_TESTS_PASSED' as result;
