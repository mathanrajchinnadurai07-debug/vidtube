-- ============================================================================
-- Phase 6 Gate Proof: Live pgvector Recommendations, Hybrid RRF & Captions RLS
-- ============================================================================
begin;

insert into public.users (id, email, display_name, role, status)
values
  ('p6_alice', 'p6_alice@test.local', 'Alice', 'viewer', 'active'),
  ('p6_bob',   'p6_bob@test.local',   'Bob',   'creator', 'active');

insert into public.channels (owner_id, handle, name)
values ('p6_bob', 'p6_bob_ml', 'Bob ML');

with ch as (select id from public.channels where owner_id = 'p6_bob')
insert into public.videos (channel_id, owner_id, provider_asset_id, status, visibility, title, category)
select ch.id, 'p6_bob', 'p6_k8s_1', 'ready', 'public', 'Kubernetes Basics', 'tech' from ch
union all
select ch.id, 'p6_bob', 'p6_k8s_2', 'ready', 'public', 'Docker & Containers', 'tech' from ch
union all
select ch.id, 'p6_bob', 'p6_cook_1', 'ready', 'public', 'Tamil Sambar Recipe', 'lifestyle' from ch
union all
select ch.id, 'p6_bob', 'p6_priv_1', 'ready', 'private', 'Private Draft', 'tech' from ch;

-- Insert 768-dim normalized vectors: k8s_1 & k8s_2 near e1, cook_1 near e2
do $$
declare
  v_k8s1 uuid; v_k8s2 uuid; v_cook uuid; v_priv uuid;
  vec_tech extensions.vector(768);
  vec_cook extensions.vector(768);
  v_top_rec uuid;
  v_rec_cnt int;
  v_hyb_top uuid;
begin
  select id into v_k8s1 from public.videos where provider_asset_id = 'p6_k8s_1';
  select id into v_k8s2 from public.videos where provider_asset_id = 'p6_k8s_2';
  select id into v_cook from public.videos where provider_asset_id = 'p6_cook_1';
  select id into v_priv from public.videos where provider_asset_id = 'p6_priv_1';

  vec_tech := ('[' || array_to_string(array_cat(array[1.0, 0.0], array_fill(0.0::float, array[766])), ',') || ']')::extensions.vector(768);
  vec_cook := ('[' || array_to_string(array_cat(array[0.0, 1.0], array_fill(0.0::float, array[766])), ',') || ']')::extensions.vector(768);

  insert into public.video_embeddings (video_id, embedding) values
    (v_k8s1, vec_tech),
    (v_k8s2, vec_tech),
    (v_cook, vec_cook);

  -- Private video caption must NOT be readable by Alice
  insert into public.video_captions (video_id, language, source, vtt_content, transcript_text)
  values (v_priv, 'en', 'auto', 'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nSecret', 'Secret');

  -- 1. recommend_videos excluding v_k8s1 must return v_k8s2 #1 and NEVER return v_k8s1
  select id into v_top_rec from public.recommend_videos(vec_tech, array[v_k8s1], 5) limit 1;
  select count(*) into v_rec_cnt from public.recommend_videos(vec_tech, array[v_k8s1], 5) where id = v_k8s1;
  if v_top_rec <> v_k8s2 or v_rec_cnt <> 0 then
    raise exception 'FAIL recommend_videos: top=%, excluded_found=%', v_top_rec, v_rec_cnt;
  end if;

  -- 2. search_videos_hybrid with synonym query + tech vector must find tech videos
  select id into v_hyb_top from public.search_videos_hybrid('orchestration', vec_tech, null, 5) limit 1;
  if v_hyb_top not in (v_k8s1, v_k8s2) then
    raise exception 'FAIL search_videos_hybrid: top=%', v_hyb_top;
  end if;
end $$;

-- 3. Captions RLS isolation check: Alice cannot read private video caption
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"p6_alice","role":"authenticated"}', true);
do $$
declare v_cnt int;
begin
  select count(*) into v_cnt from public.video_captions;
  if v_cnt <> 0 then
    raise exception 'FAIL Captions RLS: Alice read % private captions', v_cnt;
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE6_PGVECTOR_AND_CAPTIONS_RLS_PASSED' as result;
