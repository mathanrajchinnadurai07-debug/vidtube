import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);
  const { data, error } = await supabase
    .from('videos')
    .select(
      'id, title, description, category, tags, visibility, status, duration_seconds, thumbnail_url, view_count, like_count, dislike_count, comment_count, published_at, created_at'
    )
    .eq('owner_id', ctx.user.id)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    return res.status(500).json({ error: 'Failed to load studio videos' });
  }

  return res.status(200).json({ videos: data ?? [] });
}
