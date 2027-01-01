import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth, verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { updateVideoSchema, uuidSchema } from '@/lib/security/schemas';
import { getVideoProvider } from '@/lib/video/providerRegistry';
import type { Channel, UserProfile, VideoRecord, VideoWatchPayload } from '@/lib/types';

const SIGNED_PLAYBACK_TTL_SECONDS = 3600; // 1 hour

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'GET, PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }
  const videoId = parsedId.data;

  if (req.method === 'GET') {
    return handleGetVideo(req, res, videoId);
  }
  if (req.method === 'PATCH') {
    return handlePatchVideo(req, res, videoId);
  }
  return handleDeleteVideo(req, res, videoId);
}

async function handleGetVideo(
  req: NextApiRequest,
  res: NextApiResponse,
  videoId: string
) {
  // Optional viewer auth (required for private videos and owner drafts)
  const verified = process.env.FIREBASE_PRIVATE_KEY
    ? await verifyRequestToken(req, false)
    : null;
  const viewerId = verified?.decoded.uid ?? null;

  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const db = hasServiceRole
    ? getSupabaseAdmin()
    : verified
    ? getSupabaseForUser(verified.token)
    : (await import('@/lib/db/supabaseServer')).getSupabaseAnon();

  const { data: video, error } = await db
    .from('videos')
    .select('*')
    .eq('id', videoId)
    .maybeSingle<VideoRecord>();

  if (error) {
    return res.status(500).json({ error: 'Failed to load video' });
  }
  if (!video || video.status === 'removed') {
    return res.status(404).json({ error: 'Video not found' });
  }

  let isPrivileged = false;
  if (hasServiceRole && viewerId && viewerId !== video.owner_id) {
    const { data: viewer } = await getSupabaseAdmin()
      .from('users')
      .select('role, status')
      .eq('id', viewerId)
      .maybeSingle<Pick<UserProfile, 'role' | 'status'>>();
    isPrivileged =
      viewer?.status === 'active' &&
      (viewer.role === 'moderator' || viewer.role === 'admin');
  }

  const isOwner = Boolean(viewerId && viewerId === video.owner_id);

  // Strict server-side authorization gate for private videos and non-ready drafts
  if (video.visibility === 'private' && !isOwner && !isPrivileged) {
    return res.status(403).json({
      error: 'This video is private.',
      code: 'VIDEO_PRIVATE',
    });
  }

  if (video.status !== 'ready' && !isOwner && !isPrivileged) {
    return res.status(404).json({ error: 'Video is not available yet.' });
  }

  const { data: channel, error: chErr } = await db
    .from('channels')
    .select('id, handle, name, avatar_url, subscriber_count')
    .eq('id', video.channel_id)
    .single<Pick<Channel, 'id' | 'handle' | 'name' | 'avatar_url' | 'subscriber_count'>>();

  if (chErr || !channel) {
    return res.status(500).json({ error: 'Failed to load channel info' });
  }

  let playbackHlsUrl: string | null = null;
  let resolvedThumbUrl = video.thumbnail_url;

  if (video.status === 'ready' && video.provider_asset_id) {
    // Support verified open-licensed direct HTTPS HLS streams alongside Cloudflare Stream UIDs
    if (
      video.visibility === 'public' &&
      /^https:\/\/.+\.m3u8(\?.*)?$/i.test(video.provider_asset_id)
    ) {
      playbackHlsUrl = video.provider_asset_id;
    } else {
      const provider = getVideoProvider();
      try {
        if (video.visibility === 'public') {
          playbackHlsUrl = provider.getPublicPlaybackUrl(video.provider_asset_id);
          if (!resolvedThumbUrl) {
            resolvedThumbUrl = provider.getPublicThumbnailUrl(video.provider_asset_id);
          }
        } else {
          playbackHlsUrl = provider.getSignedPlaybackUrl(
            video.provider_asset_id,
            SIGNED_PLAYBACK_TTL_SECONDS
          );
          if (!resolvedThumbUrl) {
            resolvedThumbUrl = provider.getSignedThumbnailUrl(
              video.provider_asset_id,
              SIGNED_PLAYBACK_TTL_SECONDS
            );
          }
        }
      } catch (err) {
        console.error('[api/videos/[id]] playback URL signing failed:', err);
        return res.status(503).json({
          error: 'Video playback signing is not configured.',
          code: 'PLAYBACK_SIGNING_ERROR',
        });
      }
    }
  }

  const payload: VideoWatchPayload = {
    id: video.id,
    status: video.status,
    visibility: video.visibility,
    title: video.title,
    description: video.description,
    category: video.category,
    tags: video.tags,
    language: video.language,
    duration_seconds: video.duration_seconds,
    thumbnail_url: resolvedThumbUrl,
    is_age_restricted: video.is_age_restricted,
    view_count: Number(video.view_count),
    like_count: video.like_count,
    dislike_count: video.dislike_count,
    comment_count: video.comment_count,
    published_at: video.published_at,
    created_at: video.created_at,
    is_owner: isOwner,
    playback_hls_url: playbackHlsUrl,
    channel,
  };

  if (video.visibility !== 'public') {
    res.setHeader('Cache-Control', 'private, no-store');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  }

  return res.status(200).json({ video: payload });
}

async function handlePatchVideo(
  req: NextApiRequest,
  res: NextApiResponse,
  videoId: string
) {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const parsed = updateVideoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid video update payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: existing, error: fetchErr } = await supabaseUser
    .from('videos')
    .select('*')
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id)
    .maybeSingle<VideoRecord>();

  if (fetchErr) {
    return res.status(500).json({ error: fetchErr.message });
  }
  if (!existing) {
    return res.status(403).json({ error: 'Video not found or not owned by you' });
  }

  const nextVisibility = parsed.data.visibility ?? existing.visibility;
  const visibilityChanged = nextVisibility !== existing.visibility;

  // Sync Cloudflare Stream requireSignedURLs BEFORE updating DB visibility
  if (visibilityChanged && existing.provider_asset_id) {
    try {
      await getVideoProvider().updateAssetAccess(existing.provider_asset_id, {
        requireSignedUrls: nextVisibility !== 'public',
      });
    } catch (err) {
      console.error('[api/videos/[id]] updateAssetAccess failed:', err);
      return res.status(502).json({
        error: 'Failed to update video access policy on media provider',
      });
    }
  }

  const updatePayload: Record<string, unknown> = { ...parsed.data };
  if (
    nextVisibility === 'public' &&
    existing.status === 'ready' &&
    !existing.published_at
  ) {
    updatePayload.published_at = new Date().toISOString();
  }

  const { data: updated, error: updateErr } = await supabaseUser
    .from('videos')
    .update(updatePayload)
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id)
    .select('*')
    .single<VideoRecord>();

  if (updateErr || !updated) {
    return res.status(400).json({ error: updateErr?.message || 'Update failed' });
  }

  return res.status(200).json({ video: updated });
}

async function handleDeleteVideo(
  req: NextApiRequest,
  res: NextApiResponse,
  videoId: string
) {
  const ctx = await requireAuth(req, res, { checkRevoked: true });
  if (!ctx) return;

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: existing, error: fetchErr } = await supabaseUser
    .from('videos')
    .select('id, owner_id, provider_asset_id')
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id)
    .maybeSingle<Pick<VideoRecord, 'id' | 'owner_id' | 'provider_asset_id'>>();

  if (fetchErr) {
    return res.status(500).json({ error: fetchErr.message });
  }
  if (!existing) {
    return res.status(403).json({ error: 'Video not found or not owned by you' });
  }

  if (existing.provider_asset_id) {
    try {
      await getVideoProvider().deleteAsset(existing.provider_asset_id);
    } catch (err) {
      console.error('[api/videos/[id]] provider delete failed:', err);
      return res.status(502).json({ error: 'Failed to delete media asset' });
    }
  }

  const { error: delErr } = await supabaseUser
    .from('videos')
    .delete()
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id);

  if (delErr) {
    return res.status(500).json({ error: delErr.message });
  }

  return res.status(200).json({ deleted: true, id: videoId });
}
