-- ============================================================================
-- Migration 0004: Phase 2 Advisor Fixes
-- 1. Revoke direct EXECUTE on trigger function sync_channel_video_count
-- 2. Add covering index for composite FK videos_channel_owner_fk
-- ============================================================================

revoke execute on function public.sync_channel_video_count() from public, anon, authenticated;

create index if not exists videos_channel_owner_idx
  on public.videos (channel_id, owner_id);
