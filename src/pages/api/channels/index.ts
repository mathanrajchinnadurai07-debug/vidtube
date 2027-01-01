import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { createChannelSchema } from '@/lib/security/schemas';
import type { Channel } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res, { checkRevoked: true });
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `channels:create:${ctx.user.id}`, 5, 3600);
  if (!allowed) return;

  const parsed = createChannelSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid channel details',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const supabase = getSupabaseForUser(ctx.token);
  const { data: channel, error } = await supabase
    .from('channels')
    .insert({
      owner_id: ctx.user.id,
      handle: parsed.data.handle,
      name: parsed.data.name,
      description: parsed.data.description,
      avatar_url: ctx.user.avatar_url,
    })
    .select('*')
    .single<Channel>();

  if (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'Channel handle is already taken or you already have a channel.',
        code: 'CONFLICT',
      });
    }
    return res.status(400).json({ error: error.message });
  }

  // Upgrade viewer -> creator server-side (never client-supplied)
  if (ctx.user.role === 'viewer') {
    await getSupabaseAdmin()
      .from('users')
      .update({ role: 'creator' })
      .eq('id', ctx.user.id);
  }

  return res.status(201).json({ channel });
}
