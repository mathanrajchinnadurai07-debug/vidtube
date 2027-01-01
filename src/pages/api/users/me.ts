import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { updateProfileSchema } from '@/lib/security/schemas';
import type { Channel, UserProfile } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  // Use user-scoped Supabase client so Postgres RLS enforces row ownership
  const supabase = getSupabaseForUser(ctx.token);

  if (req.method === 'GET') {
    const [{ data: user, error: userErr }, { data: channel, error: chErr }] = await Promise.all([
      supabase.from('users').select('*').eq('id', ctx.user.id).single<UserProfile>(),
      supabase.from('channels').select('*').eq('owner_id', ctx.user.id).maybeSingle<Channel>(),
    ]);

    if (userErr || !user) {
      return res.status(500).json({ error: userErr?.message || 'Failed to load profile' });
    }
    if (chErr) {
      return res.status(500).json({ error: chErr.message });
    }

    return res.status(200).json({ user, channel: channel ?? null });
  }

  // PATCH /api/users/me
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid profile update payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  if (Object.keys(parsed.data).length === 0) {
    return res.status(400).json({ error: 'No updatable fields provided' });
  }

  const { data: updated, error: updateErr } = await supabase
    .from('users')
    .update(parsed.data)
    .eq('id', ctx.user.id)
    .select('*')
    .single<UserProfile>();

  if (updateErr || !updated) {
    return res.status(400).json({ error: updateErr?.message || 'Failed to update profile' });
  }

  return res.status(200).json({ user: updated });
}
