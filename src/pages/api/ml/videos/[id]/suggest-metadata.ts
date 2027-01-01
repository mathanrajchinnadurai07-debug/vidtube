import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { uuidSchema } from '@/lib/security/schemas';
import { suggestTitleAndTags } from '@/lib/ml/gemini';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `ml:suggest:${ctx.user.id}`, 20, 3600);
  if (!allowed) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: video } = await supabaseUser
    .from('videos')
    .select('id, owner_id, title, description, category')
    .eq('id', parsedId.data)
    .eq('owner_id', ctx.user.id)
    .maybeSingle();

  if (!video) {
    return res.status(403).json({ error: 'Video not found or not owned by you' });
  }

  const suggestions = await suggestTitleAndTags({
    title: video.title,
    description: video.description,
    category: video.category,
  });

  return res.status(200).json(suggestions);
}
