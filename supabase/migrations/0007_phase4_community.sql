-- ============================================================================
-- Migration 0007: Phase 4 Community
-- Tables: video_reactions, comments, comment_reactions, subscriptions,
--         notifications, push_tokens
-- Atomic RPCs: toggle_video_reaction, toggle_comment_like, toggle_subscription
-- ============================================================================

-- 1. VIDEO REACTIONS (PK prevents double-likes)
create table if not exists public.video_reactions (
  user_id text not null references public.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  reaction smallint not null check (reaction in (1, -1)),
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index if not exists video_reactions_video_idx
  on public.video_reactions (video_id);

alter table public.video_reactions enable row level security;
alter table public.video_reactions force row level security;

create policy "video_reactions_select_own"
  on public.video_reactions
  for select
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'));

-- 2. COMMENTS (nested replies via parent_id)
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  like_count integer not null default 0 check (like_count >= 0),
  status text not null default 'visible'
    check (status in ('visible', 'flagged', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists comments_video_recent_idx
  on public.comments (video_id, parent_id, created_at desc);

create index if not exists comments_video_top_idx
  on public.comments (video_id, parent_id, like_count desc, created_at desc);

create index if not exists comments_user_idx on public.comments (user_id);
create index if not exists comments_parent_idx on public.comments (parent_id);

create trigger comments_set_updated_at
  before update on public.comments
  for each row execute function public.set_updated_at();

alter table public.comments enable row level security;
alter table public.comments force row level security;

create policy "comments_select_visible_or_own"
  on public.comments
  for select
  to anon, authenticated
  using (
    status = 'visible'
    or user_id = ((select auth.jwt()) ->> 'sub')
  );

create policy "comments_insert_own_active"
  on public.comments
  for insert
  to authenticated
  with check (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

create policy "comments_update_own_active"
  on public.comments
  for update
  to authenticated
  using (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  )
  with check (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

create policy "comments_delete_own_active"
  on public.comments
  for delete
  to authenticated
  using (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- Keep videos.comment_count synchronized
create or replace function public.sync_video_comment_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was_visible boolean := false;
  v_is_visible boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was_visible := (old.status = 'visible');
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is_visible := (new.status = 'visible');
  end if;

  if not v_was_visible and v_is_visible then
    update public.videos set comment_count = comment_count + 1 where id = new.video_id;
  elsif v_was_visible and not v_is_visible then
    update public.videos set comment_count = greatest(comment_count - 1, 0) where id = old.video_id;
  end if;

  return coalesce(new, old);
end;
$$;

revoke execute on function public.sync_video_comment_count() from public, anon, authenticated;

create trigger comments_sync_video_count_trg
  after insert or update of status or delete on public.comments
  for each row execute function public.sync_video_comment_count();

-- 3. COMMENT REACTIONS (PK prevents double comment likes)
create table if not exists public.comment_reactions (
  user_id text not null references public.users(id) on delete cascade,
  comment_id uuid not null references public.comments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, comment_id)
);

create index if not exists comment_reactions_comment_idx
  on public.comment_reactions (comment_id);

alter table public.comment_reactions enable row level security;
alter table public.comment_reactions force row level security;

create policy "comment_reactions_select_own"
  on public.comment_reactions
  for select
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'));

-- 4. SUBSCRIPTIONS (PK prevents duplicate subscriptions)
create table if not exists public.subscriptions (
  subscriber_id text not null references public.users(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  notifications_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (subscriber_id, channel_id)
);

create index if not exists subscriptions_channel_idx
  on public.subscriptions (channel_id);

alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;

create policy "subscriptions_select_own"
  on public.subscriptions
  for select
  to authenticated
  using (subscriber_id = ((select auth.jwt()) ->> 'sub'));

-- 5. NOTIFICATIONS & PUSH TOKENS (strictly private per user)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(id) on delete cascade,
  type text not null check (type in ('new_video', 'comment_reply', 'new_subscriber', 'system')),
  actor_id text references public.users(id) on delete set null,
  video_id uuid references public.videos(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, read_at, created_at desc);
create index if not exists notifications_actor_idx on public.notifications (actor_id);
create index if not exists notifications_video_idx on public.notifications (video_id);
create index if not exists notifications_comment_idx on public.notifications (comment_id);

alter table public.notifications enable row level security;
alter table public.notifications force row level security;

create policy "notifications_select_own"
  on public.notifications
  for select
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'));

create policy "notifications_update_own"
  on public.notifications
  for update
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'))
  with check (user_id = ((select auth.jwt()) ->> 'sub'));

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('web', 'android', 'ios')),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
alter table public.push_tokens force row level security;

create policy "push_tokens_own_all"
  on public.push_tokens
  for all
  to authenticated
  using (user_id = ((select auth.jwt()) ->> 'sub'))
  with check (
    user_id = ((select auth.jwt()) ->> 'sub')
    and private.is_active_user(((select auth.jwt()) ->> 'sub'))
  );

-- ============================================================================
-- HARDENED ATOMIC COUNTER RPCs (in private schema, called via service_role
-- from server-verified API routes so anon/authenticated cannot call directly)
-- ============================================================================

create or replace function private.toggle_video_reaction(
  p_user_id text,
  p_video_id uuid,
  p_reaction smallint
)
returns table (user_reaction smallint, like_count integer, dislike_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing smallint;
  v_like_delta integer := 0;
  v_dislike_delta integer := 0;
  v_next smallint;
  v_likes integer;
  v_dislikes integer;
begin
  if p_reaction not in (1, -1) then
    raise exception 'Invalid reaction value';
  end if;

  -- Lock parent video row to serialize concurrent reactions on this video
  perform 1 from public.videos where id = p_video_id for update;
  if not found then
    raise exception 'Video not found';
  end if;

  select vr.reaction into v_existing
  from public.video_reactions vr
  where vr.user_id = p_user_id and vr.video_id = p_video_id;

  if v_existing is null then
    insert into public.video_reactions (user_id, video_id, reaction)
    values (p_user_id, p_video_id, p_reaction);
    v_next := p_reaction;
    if p_reaction = 1 then v_like_delta := 1; else v_dislike_delta := 1; end if;
  elsif v_existing = p_reaction then
    delete from public.video_reactions
    where user_id = p_user_id and video_id = p_video_id;
    v_next := 0;
    if p_reaction = 1 then v_like_delta := -1; else v_dislike_delta := -1; end if;
  else
    update public.video_reactions
    set reaction = p_reaction
    where user_id = p_user_id and video_id = p_video_id;
    v_next := p_reaction;
    if p_reaction = 1 then
      v_like_delta := 1;
      v_dislike_delta := -1;
    else
      v_like_delta := -1;
      v_dislike_delta := 1;
    end if;
  end if;

  update public.videos
  set like_count = greatest(videos.like_count + v_like_delta, 0),
      dislike_count = greatest(videos.dislike_count + v_dislike_delta, 0)
  where id = p_video_id
  returning videos.like_count, videos.dislike_count into v_likes, v_dislikes;

  return query select v_next, v_likes, v_dislikes;
end;
$$;

create or replace function private.toggle_comment_like(
  p_user_id text,
  p_comment_id uuid
)
returns table (liked boolean, like_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exists boolean;
  v_delta integer;
  v_likes integer;
begin
  perform 1 from public.comments where id = p_comment_id for update;
  if not found then
    raise exception 'Comment not found';
  end if;

  select exists(
    select 1 from public.comment_reactions
    where user_id = p_user_id and comment_id = p_comment_id
  ) into v_exists;

  if v_exists then
    delete from public.comment_reactions
    where user_id = p_user_id and comment_id = p_comment_id;
    v_delta := -1;
  else
    insert into public.comment_reactions (user_id, comment_id)
    values (p_user_id, p_comment_id);
    v_delta := 1;
  end if;

  update public.comments
  set like_count = greatest(comments.like_count + v_delta, 0)
  where id = p_comment_id
  returning comments.like_count into v_likes;

  return query select (not v_exists), v_likes;
end;
$$;

create or replace function private.toggle_subscription(
  p_subscriber_id text,
  p_channel_id uuid
)
returns table (subscribed boolean, subscriber_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id text;
  v_exists boolean;
  v_delta integer;
  v_subs integer;
begin
  select owner_id into v_owner_id
  from public.channels
  where id = p_channel_id
  for update;

  if not found then
    raise exception 'Channel not found';
  end if;
  if v_owner_id = p_subscriber_id then
    raise exception 'Cannot subscribe to your own channel';
  end if;

  select exists(
    select 1 from public.subscriptions
    where subscriber_id = p_subscriber_id and channel_id = p_channel_id
  ) into v_exists;

  if v_exists then
    delete from public.subscriptions
    where subscriber_id = p_subscriber_id and channel_id = p_channel_id;
    v_delta := -1;
  else
    insert into public.subscriptions (subscriber_id, channel_id)
    values (p_subscriber_id, p_channel_id);
    v_delta := 1;

    insert into public.notifications (user_id, type, actor_id, payload)
    values (v_owner_id, 'new_subscriber', p_subscriber_id, jsonb_build_object('channel_id', p_channel_id));
  end if;

  update public.channels
  set subscriber_count = greatest(channels.subscriber_count + v_delta, 0)
  where id = p_channel_id
  returning channels.subscriber_count into v_subs;

  return query select (not v_exists), v_subs;
end;
$$;

-- Service-role only public RPC wrappers (revoked from public, anon, authenticated!)
create or replace function public.rpc_toggle_video_reaction(
  p_user_id text,
  p_video_id uuid,
  p_reaction smallint
)
returns table (user_reaction smallint, like_count integer, dislike_count integer)
language sql
security definer
set search_path = ''
as $$
  select * from private.toggle_video_reaction(p_user_id, p_video_id, p_reaction);
$$;

create or replace function public.rpc_toggle_comment_like(
  p_user_id text,
  p_comment_id uuid
)
returns table (liked boolean, like_count integer)
language sql
security definer
set search_path = ''
as $$
  select * from private.toggle_comment_like(p_user_id, p_comment_id);
$$;

create or replace function public.rpc_toggle_subscription(
  p_subscriber_id text,
  p_channel_id uuid
)
returns table (subscribed boolean, subscriber_count integer)
language sql
security definer
set search_path = ''
as $$
  select * from private.toggle_subscription(p_subscriber_id, p_channel_id);
$$;

revoke execute on function private.toggle_video_reaction(text, uuid, smallint) from public, anon, authenticated;
revoke execute on function private.toggle_comment_like(text, uuid) from public, anon, authenticated;
revoke execute on function private.toggle_subscription(text, uuid) from public, anon, authenticated;
revoke execute on function public.rpc_toggle_video_reaction(text, uuid, smallint) from public, anon, authenticated;
revoke execute on function public.rpc_toggle_comment_like(text, uuid) from public, anon, authenticated;
revoke execute on function public.rpc_toggle_subscription(text, uuid) from public, anon, authenticated;

grant execute on function public.rpc_toggle_video_reaction(text, uuid, smallint) to service_role;
grant execute on function public.rpc_toggle_comment_like(text, uuid) to service_role;
grant execute on function public.rpc_toggle_subscription(text, uuid) to service_role;
