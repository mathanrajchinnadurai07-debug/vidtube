-- ============================================================================
-- Migration 0011: Denormalize safe public comment author fields + Open CC-BY HLS Catalog
-- ============================================================================

alter table public.comments
  add column if not exists author_name text not null default 'Viewer' check (char_length(author_name) between 1 and 80),
  add column if not exists author_avatar_url text;

-- Seed 3 open-media showcase creator accounts & channels (idempotent)
insert into public.users (id, email, display_name, role, status)
values
  ('sys_blender_foundation', 'openmovies@vidtube.local', 'Blender Open Movies (CC-BY)', 'creator', 'active'),
  ('sys_vidtube_eng',        'engineering@vidtube.local', 'VidTube Engineering',         'creator', 'active'),
  ('sys_tamil_tech',         'tamiltech@vidtube.local',   'Tamil Tech Academy',          'creator', 'active')
on conflict (id) do nothing;

insert into public.channels (owner_id, handle, name, description, subscriber_count)
values
  (
    'sys_blender_foundation',
    'blender_open_movies',
    'Blender Open Movies',
    'Official Creative Commons Attribution 3.0 (CC-BY) open films created by the Blender Foundation. Legally free to stream and share with attribution.',
    18420
  ),
  (
    'sys_vidtube_eng',
    'vidtube_engineering',
    'VidTube Engineering',
    'Adaptive Bitrate HLS streaming benchmarks, Kubernetes media delivery demos, and player calibration streams.',
    9350
  ),
  (
    'sys_tamil_tech',
    'tamil_tech_academy',
    'Tamil Tech Academy (தமிழ் டெக்)',
    'தமிழ் மற்றும் ஆங்கிலத்தில் கிளவுட், ஸ்ட்ரீமிங் மற்றும் மென்பொருள் பொறியியல் வழிகாட்டிகள்.',
    14200
  )
on conflict (owner_id) do nothing;

-- Seed 5 live verified CORS-enabled multi-bitrate HLS (.m3u8) open videos
with
  ch_blender as (select id from public.channels where handle = 'blender_open_movies'),
  ch_eng     as (select id from public.channels where handle = 'vidtube_engineering'),
  ch_tamil   as (select id from public.channels where handle = 'tamil_tech_academy')
insert into public.videos (
  channel_id, owner_id, provider_asset_id, status, visibility,
  title, description, category, tags, language,
  duration_seconds, thumbnail_url, view_count, like_count, published_at
)
select
  ch_blender.id, 'sys_blender_foundation',
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  'ready', 'public',
  'Big Buck Bunny — Full HD Adaptive HLS Open Movie (CC-BY 3.0)',
  'Big Buck Bunny (2008) by the Blender Institute. Licensed under Creative Commons Attribution 3.0 (https://peach.blender.org). Multi-bitrate HLS stream served via Mux Open Test Streams.',
  'entertainment', array['animation', 'blender', 'open-movie', 'cc-by', 'hls'], 'en',
  634, '/posters/bbb.png', 142850, 9420, now() - interval '5 days'
from ch_blender
union all
select
  ch_blender.id, 'sys_blender_foundation',
  'https://test-streams.mux.dev/tos_ismc/main.m3u8',
  'ready', 'public',
  'Tears of Steel — Sci-Fi VFX Open Film in Adaptive HLS (CC-BY 3.0)',
  'Tears of Steel (2012) by the Blender Institute Amsterdam. Licensed under Creative Commons Attribution 3.0 (https://mango.blender.org). Real-time VFX & live-action open movie.',
  'entertainment', array['scifi', 'vfx', 'blender', 'tears-of-steel', 'cc-by'], 'en',
  734, '/posters/tos.png', 98410, 6810, now() - interval '4 days'
from ch_blender
union all
select
  ch_eng.id, 'sys_vidtube_eng',
  'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
  'ready', 'public',
  'Kubernetes Cloud-Native HLS Packaging & Origin Architecture Demo',
  'End-to-end demonstration of cloud-native dynamic HLS packaging running on Kubernetes using Tears of Steel (CC-BY 3.0 Blender Foundation).',
  'tech', array['kubernetes', 'hls', 'streaming', 'cloud', 'devops'], 'en',
  734, '/posters/k8s-tos.png', 46200, 3190, now() - interval '3 days'
from ch_eng
union all
select
  ch_eng.id, 'sys_vidtube_eng',
  'https://test-streams.mux.dev/test_001/stream.m3u8',
  'ready', 'public',
  'Adaptive Bitrate (ABR) Ladder Switching & Low-Data Network Benchmark',
  'Open HLS engineering test stream for verifying ABR quality switching (360p to 1080p), buffer recovery, and low-data mode capping.',
  'education', array['abr', 'network', 'video-engineering', 'benchmark'], 'en',
  120, '/posters/abr-bench.png', 28900, 1940, now() - interval '2 days'
from ch_eng
union all
select
  ch_tamil.id, 'sys_tamil_tech',
  'https://test-streams.mux.dev/pts_shift/master.m3u8',
  'ready', 'public',
  'வீடியோ ஸ்ட்ரீமிங் & HLS தொழில்நுட்பம் — Audio/Video PTS Sync Demo',
  'HLS காணொளி தொழில்நுட்பம் எவ்வாறு செயல்படுகிறது? Open HLS PTS timestamp synchronization showcase with English and Tamil WebVTT captions.',
  'education', array['tamil', 'streaming', 'hls', 'tutorial', 'tech'], 'ta',
  180, '/posters/tamil-hls.png', 53700, 4650, now() - interval '1 day'
from ch_tamil
on conflict (provider_asset_id) do nothing;

-- Seed English & Tamil WebVTT captions for the open videos
insert into public.video_captions (video_id, language, source, vtt_content, transcript_text)
select
  v.id,
  'en',
  'creator',
  E'WEBVTT\n\n00:00:00.000 --> 00:00:06.000\nWelcome to VidTube Adaptive HLS Streaming.\n\n00:00:06.000 --> 00:00:14.000\nLicensed under Creative Commons Attribution 3.0 — use the gear icon to switch quality or playback speed.',
  'Welcome to VidTube Adaptive HLS Streaming. Licensed under Creative Commons Attribution 3.0 — use the gear icon to switch quality or playback speed.'
from public.videos v
where v.owner_id in ('sys_blender_foundation', 'sys_vidtube_eng', 'sys_tamil_tech')
on conflict (video_id, language) do nothing;

insert into public.video_captions (video_id, language, source, vtt_content, transcript_text)
select
  v.id,
  'ta',
  'creator',
  E'WEBVTT\n\n00:00:00.000 --> 00:00:06.000\nVidTube அடாப்டிவ் HLS ஸ்ட்ரீமிங்கிற்கு வரவேற்கிறோம்.\n\n00:00:06.000 --> 00:00:14.000\nதரம் மற்றும் வேகத்தை மாற்ற பிளேயரில் உள்ள அமைப்புகள் பொத்தானைப் பயன்படுத்தவும்.',
  'VidTube அடாப்டிவ் HLS ஸ்ட்ரீமிங்கிற்கு வரவேற்கிறோம். தரம் மற்றும் வேகத்தை மாற்ற பிளேயரில் உள்ள அமைப்புகள் பொத்தானைப் பயன்படுத்தவும்.'
from public.videos v
where v.owner_id in ('sys_blender_foundation', 'sys_vidtube_eng', 'sys_tamil_tech')
on conflict (video_id, language) do nothing;

-- Seed 768-dim pgvector topic embeddings so Up Next (pgvector) & Hybrid Search work live!
insert into public.video_embeddings (video_id, embedding, model)
select
  v.id,
  case
    when v.category = 'entertainment' then
      ('[' || array_to_string(array_cat(array[0.95, 0.25, 0.05], array_fill(0.0::float, array[765])), ',') || ']')::extensions.vector(768)
    when v.category = 'tech' then
      ('[' || array_to_string(array_cat(array[0.10, 0.96, 0.20], array_fill(0.0::float, array[765])), ',') || ']')::extensions.vector(768)
    else
      ('[' || array_to_string(array_cat(array[0.08, 0.45, 0.90], array_fill(0.0::float, array[765])), ',') || ']')::extensions.vector(768)
  end,
  'topic-seed-768'
from public.videos v
where v.owner_id in ('sys_blender_foundation', 'sys_vidtube_eng', 'sys_tamil_tech')
on conflict (video_id) do nothing;

-- Seed starter community comments (only if none exist yet)
insert into public.comments (video_id, user_id, author_name, body, like_count)
select
  v.id,
  'sys_tamil_tech',
  'Tamil Tech Academy',
  'Adaptive HLS quality switching and Tamil/English captions work smoothly on both Web and Android!',
  24
from public.videos v
where v.provider_asset_id = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
  and not exists (select 1 from public.comments c where c.video_id = v.id);
