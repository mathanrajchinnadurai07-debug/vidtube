import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { channelHandleSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `subscribe:${ctx.user.id}`, 30, 60);
  if (!allowed) return;

  const rawHandle = Array.isArray(req.query.handle) ? req.query.handle[0] : req.query.handle;
  const parsedHandle = channelHandleSchema.safeParse(rawHandle);
  if (!parsedHandle.success) {
    return res.status(400).json({ error: 'Invalid channel handle' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: channel } = await supabaseAdmin
    .from('channels')
    .select('id')
    .eq('handle', parsedHandle.data)
    .maybeSingle();

  if (!channel) {
    return res.status(404).json({ error: 'Channel not found' });
  }

  const { data, error } = await supabaseAdmin.rpc('rpc_toggle_subscription', {
    p_subscriber_id: ctx.user.id,
    p_channel_id: channel.id,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return res.status(400).json({ error: error?.message || 'Subscription toggle failed' });
  }

  const row = data[0] as { subscribed: boolean; subscriber_count: number };
  return res.status(200).json({
    subscribed: row.subscribed,
    subscriberCount: row.subscriber_count,
  });
}
