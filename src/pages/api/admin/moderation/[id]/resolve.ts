import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';
import { getVideoProvider } from '@/lib/video/providerRegistry';

const resolveSchema = z
  .object({
    decision: z.enum(['approved', 'age_restricted', 'removed']),
    notes: z.string().trim().max(1000).default(''),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res, {
    roles: ['moderator', 'admin'],
    checkRevoked: true,
  });
  if (!ctx) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid moderation item ID' });
  }

  const parsedBody = resolveSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid resolution payload',
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: item, error: loadErr } = await supabaseAdmin
    .from('moderation_items')
    .select('*')
    .eq('id', parsedId.data)
    .maybeSingle();

  if (loadErr || !item) {
    return res.status(404).json({ error: 'Moderation item not found' });
  }

  const { decision, notes } = parsedBody.data;

  // Apply enforcement action to target resource
  if (item.target_type === 'video') {
    if (decision === 'age_restricted') {
      await supabaseAdmin
        .from('videos')
        .update({ is_age_restricted: true })
        .eq('id', item.target_id);
    } else if (decision === 'removed') {
      const { data: vid } = await supabaseAdmin
        .from('videos')
        .update({ status: 'removed', visibility: 'private' })
        .eq('id', item.target_id)
        .select('provider_asset_id')
        .maybeSingle();

      // Immediately revoke public HLS URL on Cloudflare Stream if configured
      if (vid?.provider_asset_id && process.env.CLOUDFLARE_STREAM_API_TOKEN) {
        try {
          await getVideoProvider().updateAssetAccess(vid.provider_asset_id, {
            requireSignedUrls: true,
          });
        } catch (err) {
          console.error('[admin/moderation/resolve] provider revoke failed:', err);
        }
      }
    }
  } else if (item.target_type === 'comment' && decision === 'removed') {
    await supabaseAdmin
      .from('comments')
      .update({ status: 'removed' })
      .eq('id', item.target_id);
  }

  const { data: updated, error: updErr } = await supabaseAdmin
    .from('moderation_items')
    .update({
      decision,
      reviewer_id: ctx.user.id,
      notes,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', item.id)
    .select('*')
    .single();

  if (updErr || !updated) {
    return res.status(500).json({ error: updErr?.message || 'Failed to update moderation item' });
  }

  await supabaseAdmin.from('audit_logs').insert({
    actor_id: ctx.user.id,
    action: `moderation.${decision}`,
    target_type: item.target_type,
    target_id: String(item.target_id),
    metadata: { moderation_item_id: item.id, source: item.source, notes },
  });

  return res.status(200).json({ item: updated });
}
