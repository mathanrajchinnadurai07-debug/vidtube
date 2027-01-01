import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res, { roles: ['moderator', 'admin'] });
  if (!ctx) return;

  const decision = typeof req.query.decision === 'string' ? req.query.decision : 'pending';
  const supabaseAdmin = getSupabaseAdmin();

  let query = supabaseAdmin
    .from('moderation_items')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (decision !== 'all') {
    query = query.eq('decision', decision);
  }

  const { data, error } = await query;
  if (error) {
    return res.status(500).json({ error: 'Failed to load moderation queue' });
  }

  return res.status(200).json({ items: data ?? [] });
}
