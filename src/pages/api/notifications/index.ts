import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { markNotificationsReadSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, actor_id, video_id, comment_id, payload, read_at, created_at')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return res.status(500).json({ error: 'Failed to load notifications' });
    }

    const items = data ?? [];
    const unreadCount = items.filter((n) => !n.read_at).length;

    return res.status(200).json({ notifications: items, unreadCount });
  }

  // POST /api/notifications — mark read
  const parsed = markNotificationsReadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  const now = new Date().toISOString();
  let query = supabase
    .from('notifications')
    .update({ read_at: now })
    .eq('user_id', ctx.user.id)
    .is('read_at', null);

  if (!parsed.data.all && parsed.data.ids && parsed.data.ids.length > 0) {
    query = query.in('id', parsed.data.ids);
  }

  const { error } = await query;
  if (error) {
    return res.status(500).json({ error: error.message });
  }
  return res.status(200).json({ ok: true });
}
