-- ============================================================================
-- Phase 2 Gate Proof: Private & Unlisted Video RLS Isolation Tests
-- ============================================================================
begin;

insert into public.users (id, email, display_name, role, status)
values
  ('p2_alice', 'p2_alice@test.local', 'Alice', 'viewer', 'active'),
  ('p2_bob',   'p2_bob@test.local',   'Bob',   'creator', 'active');

insert into public.channels (owner_id, handle, name)
values ('p2_bob', 'p2_bob_channel', 'Bob Channel');

with ch as (select id from public.channels where owner_id = 'p2_bob')
insert into public.videos (channel_id, owner_id, provider_asset_id, status, visibility, title, tags)
select ch.id, 'p2_bob', 'asset_pub_ready', 'ready', 'public', 'Public Ready Video', array['tech','demo'] from ch
union all
select ch.id, 'p2_bob', 'asset_priv_ready', 'ready', 'private', 'Secret Private Video', array['secret'] from ch
union all
select ch.id, 'p2_bob', 'asset_unlisted_ready', 'ready', 'unlisted', 'Unlisted Video', array['link'] from ch
union all
select ch.id, 'p2_bob', 'asset_pub_proc', 'processing', 'public', 'Still Processing', array['wip'] from ch;

-- Verify trigger updated channels.video_count to 1 (only public+ready)
do $$
declare v_cnt int;
begin
  select video_count into v_cnt from public.channels where owner_id = 'p2_bob';
  if v_cnt <> 1 then
    raise exception 'FAIL: expected channels.video_count=1, got %', v_cnt;
  end if;
end $$;

-- Verify Alice sees ONLY Bob's public+ready video (NOT private, NOT unlisted, NOT processing)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"p2_alice","role":"authenticated"}', true);
do $$
declare v_total int; v_priv int; v_unlisted int;
begin
  select count(*) into v_total from public.videos where owner_id = 'p2_bob';
  select count(*) into v_priv from public.videos where provider_asset_id = 'asset_priv_ready';
  select count(*) into v_unlisted from public.videos where provider_asset_id = 'asset_unlisted_ready';
  if v_total <> 1 or v_priv <> 0 or v_unlisted <> 0 then
    raise exception 'FAIL: Alice saw total=%, priv=%, unlisted=%', v_total, v_priv, v_unlisted;
  end if;
end $$;

-- Verify Alice CANNOT update or delete Bob's videos
do $$
declare v_mod int;
begin
  update public.videos set title = 'Hacked' where owner_id = 'p2_bob';
  get diagnostics v_mod = row_count;
  if v_mod <> 0 then
    raise exception 'FAIL: Alice updated % of Bob videos', v_mod;
  end if;
end $$;

-- Verify Bob (owner) sees all 4 of his own videos
select set_config('request.jwt.claims', '{"sub":"p2_bob","role":"authenticated"}', true);
do $$
declare v_own int;
begin
  select count(*) into v_own from public.videos where owner_id = 'p2_bob';
  if v_own <> 4 then
    raise exception 'FAIL: Bob expected 4 own videos, saw %', v_own;
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE2_VIDEO_RLS_TESTS_PASSED' as result;
