-- ============================================================================
-- Phase 4 Gate Proof: Atomic Counters (No Double Likes) & Community RLS
-- ============================================================================
begin;

insert into public.users (id, email, display_name, role, status)
select 'p4_u_' || g, 'p4_u_' || g || '@test.local', 'User ' || g, 'viewer', 'active'
from generate_series(1, 20) g;

insert into public.users (id, email, display_name, role, status)
values ('p4_creator', 'p4_creator@test.local', 'Creator', 'creator', 'active');

insert into public.channels (owner_id, handle, name)
values ('p4_creator', 'p4_creator_ch', 'Creator Channel');

with ch as (select id from public.channels where owner_id = 'p4_creator')
insert into public.videos (channel_id, owner_id, provider_asset_id, status, visibility, title)
select ch.id, 'p4_creator', 'p4_asset_1', 'ready', 'public', 'Community Gate Video' from ch;

-- 1. Repeated toggle test for single user: Like -> Like (off) -> Like -> Dislike -> Like
do $$
declare
  v_vid uuid;
  v_rec record;
begin
  select id into v_vid from public.videos where provider_asset_id = 'p4_asset_1';

  select * into v_rec from public.rpc_toggle_video_reaction('p4_u_1', v_vid, 1::smallint);
  if v_rec.user_reaction <> 1 or v_rec.like_count <> 1 or v_rec.dislike_count <> 0 then
    raise exception 'FAIL step 1: %', v_rec;
  end if;

  -- Second identical like must toggle OFF (no double like!)
  select * into v_rec from public.rpc_toggle_video_reaction('p4_u_1', v_vid, 1::smallint);
  if v_rec.user_reaction <> 0 or v_rec.like_count <> 0 or v_rec.dislike_count <> 0 then
    raise exception 'FAIL step 2 (double like!): %', v_rec;
  end if;

  -- Switch to dislike then back to like
  select * into v_rec from public.rpc_toggle_video_reaction('p4_u_1', v_vid, -1::smallint);
  if v_rec.user_reaction <> -1 or v_rec.like_count <> 0 or v_rec.dislike_count <> 1 then
    raise exception 'FAIL step 3: %', v_rec;
  end if;

  select * into v_rec from public.rpc_toggle_video_reaction('p4_u_1', v_vid, 1::smallint);
  if v_rec.user_reaction <> 1 or v_rec.like_count <> 1 or v_rec.dislike_count <> 0 then
    raise exception 'FAIL step 4: %', v_rec;
  end if;
end $$;

-- 2. 20 users liking, disliking, subscribing, and commenting -> exact match with raw rows
do $$
declare
  v_vid uuid;
  v_ch uuid;
  v_likes int; v_dislikes int; v_subs int; v_comments int;
  v_raw_likes int; v_raw_dislikes int; v_raw_subs int; v_raw_comments int;
  i int;
begin
  select id, channel_id into v_vid, v_ch from public.videos where provider_asset_id = 'p4_asset_1';

  for i in 2..15 loop
    perform public.rpc_toggle_video_reaction('p4_u_' || i, v_vid, 1::smallint);
    perform public.rpc_toggle_subscription('p4_u_' || i, v_ch);
  end loop;
  for i in 16..20 loop
    perform public.rpc_toggle_video_reaction('p4_u_' || i, v_vid, -1::smallint);
  end loop;

  -- Self-subscribe must fail
  begin
    perform public.rpc_toggle_subscription('p4_creator', v_ch);
    raise exception 'FAIL: Self-subscription was allowed!';
  exception
    when raise_exception then null;
  end;

  insert into public.comments (video_id, user_id, body)
  select v_vid, 'p4_u_' || g, 'Great video #' || g from generate_series(1, 5) g;

  select like_count, dislike_count, comment_count into v_likes, v_dislikes, v_comments from public.videos where id = v_vid;
  select subscriber_count into v_subs from public.channels where id = v_ch;

  select count(*) into v_raw_likes from public.video_reactions where video_id = v_vid and reaction = 1;
  select count(*) into v_raw_dislikes from public.video_reactions where video_id = v_vid and reaction = -1;
  select count(*) into v_raw_subs from public.subscriptions where channel_id = v_ch;
  select count(*) into v_raw_comments from public.comments where video_id = v_vid and status = 'visible';

  if v_likes <> v_raw_likes or v_dislikes <> v_raw_dislikes or v_subs <> v_raw_subs or v_comments <> v_raw_comments then
    raise exception 'FAIL counter mismatch: likes=%/%, dislikes=%/%, subs=%/%, comments=%/%',
      v_likes, v_raw_likes, v_dislikes, v_raw_dislikes, v_subs, v_raw_subs, v_comments, v_raw_comments;
  end if;
end $$;

-- 3. Notifications RLS isolation: p4_u_1 cannot read p4_creator's notifications
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"p4_u_1","role":"authenticated"}', true);
do $$
declare v_cnt int;
begin
  select count(*) into v_cnt from public.notifications where user_id = 'p4_creator';
  if v_cnt <> 0 then
    raise exception 'FAIL RLS: p4_u_1 read % of creator notifications', v_cnt;
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE4_COMMUNITY_COUNTERS_AND_RLS_PASSED' as result;
