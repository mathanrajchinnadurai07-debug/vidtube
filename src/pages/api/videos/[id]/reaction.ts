import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { uuidSchema, videoReactionSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `reaction:${ctx.user.id}`, 60, 60);
  if (!allowed) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }

  const parsedBody = videoReactionSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Reaction must be 1 (like) or -1 (dislike)' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data, error } = await supabaseAdmin.rpc('rpc_toggle_video_reaction', {
    p_user_id: ctx.user.id,
    p_video_id: parsedId.data,
    p_reaction: parsedBody.data.reaction,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return res.status(400).json({ error: error?.message || 'Failed to update reaction' });
  }

  const row = data[0] as {
    user_reaction: number;
    like_count: number;
    dislike_count: number;
  };

  return res.status(200).json({
    userReaction: row.user_reaction,
    likeCount: row.like_count,
    dislikeCount: row.dislike_count,
  });
}
