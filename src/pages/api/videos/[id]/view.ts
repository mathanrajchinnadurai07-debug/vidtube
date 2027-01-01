import crypto from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { getClientIp } from '@/lib/security/rateLimit';
import { uuidSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }

  const watchSeconds = Math.max(0, Math.min(86400, Math.floor(Number(req.body?.watch_seconds ?? 0))));
  const verified = await verifyRequestToken(req, false);
  const viewerId = verified?.decoded.uid ?? null;

  const ip = getClientIp(req);
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const sessionHash = crypto
    .createHash('sha256')
    .update(`${viewerId ?? ip}:${ua}`)
    .digest('hex')
    .slice(0, 32);

  const { data, error } = await getSupabaseAdmin().rpc('rpc_record_video_view', {
    p_video_id: parsedId.data,
    p_session_hash: sessionHash,
    p_watch_seconds: watchSeconds,
    p_viewer_id: viewerId,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    return res.status(400).json({ error: error?.message || 'Failed to record view' });
  }

  const row = data[0] as { counted_new_view: boolean; total_views: number };
  return res.status(200).json({
    countedNewView: row.counted_new_view,
    totalViews: Number(row.total_views),
  });
}
