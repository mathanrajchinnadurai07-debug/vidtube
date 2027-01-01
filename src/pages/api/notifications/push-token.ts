import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { pushTokenSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const parsed = pushTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid push token payload' });
  }

  const supabase = getSupabaseForUser(ctx.token);
  const { error } = await supabase.from('push_tokens').upsert(
    {
      user_id: ctx.user.id,
      token: parsed.data.token,
      platform: parsed.data.platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'token' }
  );

  if (error) {
    return res.status(400).json({ error: error.message });
  }
  return res.status(200).json({ registered: true });
}
