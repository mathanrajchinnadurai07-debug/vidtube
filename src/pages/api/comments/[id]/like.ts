import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid comment ID' });
  }

  const { data, error } = await getSupabaseAdmin().rpc('rpc_toggle_comment_like', {
    p_user_id: ctx.user.id,
    p_comment_id: parsedId.data,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return res.status(400).json({ error: error?.message || 'Failed to toggle comment like' });
  }

  const row = data[0] as { liked: boolean; like_count: number };
  return res.status(200).json({ liked: row.liked, likeCount: row.like_count });
}
