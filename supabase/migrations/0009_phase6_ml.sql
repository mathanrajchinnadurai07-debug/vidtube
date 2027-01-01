-- ============================================================================
-- Migration 0009: Phase 6 ML Features (pgvector, Captions, ML Jobs, Moderation)
-- ============================================================================

create extension if not exists vector with schema extensions;

-- 1. ISOLATED VIDEO EMBEDDINGS TABLE (prevents HNSW rewrites on view/like churn)
create table if not exists public.video_embeddings (
  video_id uuid primary key references public.videos(id) on delete cascade,
  embedding extensions.vector(768) not null,
  model text not null default 'text-embedding-004',
  updated_at timestamptz not null default now()
);

create index if not exists video_embeddings_hnsw_idx
  on public.video_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.video_embeddings enable row level security;
alter table public.video_embeddings force row level security;

create policy "video_embeddings_select_visible"
  on public.video_embeddings
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_embeddings.video_id
        and (
          (v.visibility = 'public' and v.status = 'ready')
          or v.owner_id = ((select auth.jwt()) ->> 'sub')
        )
    )
  );

-- 2. VIDEO CAPTIONS & TRANSCRIPTS (RLS mirrors videos visibility/ownership)
create table if not exists public.video_captions (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  language text not null default 'en'
    check (language in ('en', 'ta', 'hi', 'es', 'fr')),
  source text not null check (source in ('auto', 'creator')),
  vtt_content text not null,
  transcript_text text not null,
  updated_at timestamptz not null default now(),
  unique (video_id, language)
);

create index if not exists video_captions_video_idx
  on public.video_captions (video_id);

alter table public.video_captions enable row level security;
alter table public.video_captions force row level security;

create policy "video_captions_select_visible"
  on public.video_captions
  for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_captions.video_id
        and (
          (v.visibility = 'public' and v.status = 'ready')
          or v.owner_id = ((select auth.jwt()) ->> 'sub')
        )
    )
  );

create policy "video_captions_insert_owner"
  on public.video_captions
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.videos v
      where v.id = video_captions.video_id
        and v.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );

create policy "video_captions_update_owner"
  on public.video_captions
  for update
  to authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_captions.video_id
        and v.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  )
  with check (
    exists (
      select 1 from public.videos v
      where v.id = video_captions.video_id
        and v.owner_id = ((select auth.jwt()) ->> 'sub')
        and private.is_active_user(((select auth.jwt()) ->> 'sub'))
    )
  );

-- 3. DURABLE ASYNC ML JOB QUEUE
create table if not exists public.video_ml_jobs (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  job_type text not null check (job_type in ('embed', 'moderate', 'captions')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists video_ml_jobs_pending_idx
  on public.video_ml_jobs (status, created_at asc);

create index if not exists video_ml_jobs_video_idx
  on public.video_ml_jobs (video_id);

create trigger video_ml_jobs_set_updated_at
  before update on public.video_ml_jobs
  for each row execute function public.set_updated_at();

alter table public.video_ml_jobs enable row level security;
alter table public.video_ml_jobs force row level security;

create policy "video_ml_jobs_select_owner"
  on public.video_ml_jobs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.videos v
      where v.id = video_ml_jobs.video_id
        and v.owner_id = ((select auth.jwt()) ->> 'sub')
    )
  );

-- 4. UNIFIED MODERATION QUEUE (AI flags + User Reports + Copyright Claims)
create table if not exists public.moderation_items (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('ai', 'user_report', 'copyright')),
  reporter_id text references public.users(id) on delete set null,
  target_type text not null check (target_type in ('video', 'comment', 'channel')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 200),
  details jsonb not null default '{}'::jsonb,
  risk_score numeric(4,3) check (risk_score between 0 and 1),
  decision text not null default 'pending'
    check (decision in ('pending', 'approved', 'age_restricted', 'removed')),
  reviewer_id text references public.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists moderation_items_queue_idx
  on public.moderation_items (decision, created_at desc);

create index if not exists moderation_items_reporter_idx
  on public.moderation_items (reporter_id);

create index if not exists moderation_items_reviewer_idx
  on public.moderation_items (reviewer_id);

alter table public.moderation_items enable row level security;
alter table public.moderation_items force row level security;

-- Reporters can view their own reports; moderators/admins access via service_role APIs
create policy "moderation_items_select_own_reports"
  on public.moderation_items
  for select
  to authenticated
  using (reporter_id = ((select auth.jwt()) ->> 'sub'));

create policy "moderation_items_insert_user_report"
  on public.moderation_items
  for insert
  to authenticated
  with check (
    source in ('user_report', 'copyright')
    and reporter_id = ((select auth.jwt()) ->> 'sub')
    and decision = 'pending'
    and reviewer_id is null
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- 5. PGVECTOR RECOMMENDATIONS RPC (excludes watched/current videos — zero repeats)
create or replace function public.recommend_videos(
  p_query_embedding extensions.vector(768),
  p_exclude_ids uuid[] default '{}',
  p_limit integer default 12
)
returns table (
  id uuid,
  channel_id uuid,
  title text,
  category text,
  duration_seconds integer,
  thumbnail_url text,
  view_count bigint,
  published_at timestamptz,
  channel_handle text,
  channel_name text,
  channel_avatar_url text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    v.id,
    v.channel_id,
    v.title,
    v.category,
    v.duration_seconds,
    v.thumbnail_url,
    v.view_count,
    v.published_at,
    c.handle as channel_handle,
    c.name as channel_name,
    c.avatar_url as channel_avatar_url,
    (1 - (ve.embedding operator(extensions.<=>) p_query_embedding))::double precision as similarity
  from public.video_embeddings ve
  join public.videos v on v.id = ve.video_id
  join public.channels c on c.id = v.channel_id
  where v.visibility = 'public'
    and v.status = 'ready'
    and not (v.id = any(coalesce(p_exclude_ids, '{}')))
  order by ve.embedding operator(extensions.<=>) p_query_embedding asc
  limit least(greatest(p_limit, 1), 40);
$$;

-- 6. HYBRID SEMANTIC + FULL-TEXT SEARCH RPC (Reciprocal Rank Fusion)
create or replace function public.search_videos_hybrid(
  p_query text,
  p_query_embedding extensions.vector(768),
  p_category text default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  channel_id uuid,
  title text,
  category text,
  duration_seconds integer,
  thumbnail_url text,
  view_count bigint,
  published_at timestamptz,
  channel_handle text,
  channel_name text,
  channel_avatar_url text,
  rrf_score double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  with fts as (
    select
      v.id,
      row_number() over (
        order by ts_rank_cd(v.search_vector, websearch_to_tsquery('pg_catalog.simple', coalesce(p_query, ''))) desc,
                 v.view_count desc
      ) as rnk
    from public.videos v
    where v.visibility = 'public'
      and v.status = 'ready'
      and (p_category is null or v.category = p_category)
      and websearch_to_tsquery('pg_catalog.simple', coalesce(p_query, '')) <> ''::tsquery
      and v.search_vector @@ websearch_to_tsquery('pg_catalog.simple', coalesce(p_query, ''))
    limit 60
  ),
  sem as (
    select
      ve.video_id as id,
      row_number() over (order by ve.embedding operator(extensions.<=>) p_query_embedding asc) as rnk
    from public.video_embeddings ve
    join public.videos v on v.id = ve.video_id
    where v.visibility = 'public'
      and v.status = 'ready'
      and (p_category is null or v.category = p_category)
    limit 60
  ),
  combined as (
    select
      coalesce(fts.id, sem.id) as id,
      coalesce(1.0 / (60 + fts.rnk), 0.0) + coalesce(1.0 / (60 + sem.rnk), 0.0) as score
    from fts
    full outer join sem on fts.id = sem.id
  )
  select
    v.id,
    v.channel_id,
    v.title,
    v.category,
    v.duration_seconds,
    v.thumbnail_url,
    v.view_count,
    v.published_at,
    c.handle as channel_handle,
    c.name as channel_name,
    c.avatar_url as channel_avatar_url,
    combined.score::double precision as rrf_score
  from combined
  join public.videos v on v.id = combined.id
  join public.channels c on c.id = v.channel_id
  order by combined.score desc, v.view_count desc
  limit least(greatest(p_limit, 1), 50);
$$;
