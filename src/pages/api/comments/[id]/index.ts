import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid comment ID' });
  }

  const supabase = getSupabaseForUser(ctx.token);
  const { error } = await supabase
    .from('comments')
    .delete()
    .eq('id', parsedId.data)
    .eq('user_id', ctx.user.id);

  if (error) {
    return res.status(403).json({ error: error.message });
  }
  return res.status(200).json({ deleted: true });
}
