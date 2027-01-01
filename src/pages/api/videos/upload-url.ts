import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { createUploadUrlSchema } from '@/lib/security/schemas';
import { getVideoProvider } from '@/lib/video/providerRegistry';
import type { Channel, VideoRecord } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res, { checkRevoked: true });
  if (!ctx) return;

  // Per-creator daily upload cap (prevents storage abuse / cost spikes)
  const allowed = await enforceRateLimit(res, `videos:upload:${ctx.user.id}`, 10, 86400);
  if (!allowed) return;

  const parsed = createUploadUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid upload request',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: channel, error: chErr } = await supabaseUser
    .from('channels')
    .select('id, owner_id, handle')
    .eq('owner_id', ctx.user.id)
    .maybeSingle<Pick<Channel, 'id' | 'owner_id' | 'handle'>>();

  if (chErr) {
    return res.status(500).json({ error: 'Failed to load creator channel' });
  }
  if (!channel) {
    return res.status(400).json({
      error: 'You must create a channel before uploading videos.',
      code: 'CHANNEL_REQUIRED',
    });
  }

  const input = parsed.data;
  const requireSignedUrls = input.visibility !== 'public';

  let upload;
  try {
    const provider = getVideoProvider();
    upload = await provider.createDirectUpload({
      maxDurationSeconds: input.max_duration_seconds,
      creatorId: ctx.user.id,
      requireSignedUrls,
      meta: {
        name: input.title,
        uploadLength: String(input.file_size),
        mimeType: input.mime_type,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Video provider unavailable';
    console.error('[api/videos/upload-url] provider error:', message);
    return res.status(503).json({
      error: message,
      code: 'VIDEO_PROVIDER_ERROR',
    });
  }

  const { data: video, error: insertErr } = await supabaseUser
    .from('videos')
    .insert({
      channel_id: channel.id,
      owner_id: ctx.user.id,
      provider_asset_id: upload.providerAssetId,
      status: 'pending_upload',
      visibility: input.visibility,
      title: input.title,
      description: input.description,
      category: input.category,
      tags: input.tags,
      language: input.language,
    })
    .select('*')
    .single<VideoRecord>();

  if (insertErr || !video) {
    // Clean up orphaned Cloudflare asset if DB insert fails
    try {
      await getVideoProvider().deleteAsset(upload.providerAssetId);
    } catch {
      // Best-effort cleanup
    }
    return res.status(500).json({ error: insertErr?.message || 'Failed to create draft video' });
  }

  // Ensure role is creator if not already moderator/admin
  if (ctx.user.role === 'viewer') {
    await getSupabaseAdmin()
      .from('users')
      .update({ role: 'creator' })
      .eq('id', ctx.user.id);
  }

  return res.status(201).json({
    video: {
      id: video.id,
      status: video.status,
      visibility: video.visibility,
      title: video.title,
    },
    uploadUrl: upload.uploadUrl,
    expiresAt: upload.expiresAt,
  });
}
