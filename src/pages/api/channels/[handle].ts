import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAnon, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { channelHandleSchema, updateChannelSchema } from '@/lib/security/schemas';
import type { Channel } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawHandle = Array.isArray(req.query.handle) ? req.query.handle[0] : req.query.handle;
  const parsedHandle = channelHandleSchema.safeParse(rawHandle);
  if (!parsedHandle.success) {
    return res.status(400).json({ error: 'Invalid channel handle' });
  }

  const handle = parsedHandle.data;

  if (req.method === 'GET') {
    const supabase = getSupabaseAnon();
    const { data: channel, error } = await supabase
      .from('channels')
      .select(
        'id, handle, name, description, banner_url, avatar_url, subscriber_count, video_count, created_at'
      )
      .eq('handle', handle)
      .maybeSingle();

    if (error) {
      return res.status(500).json({ error: 'Failed to load channel' });
    }
    if (!channel) {
      return res.status(404).json({ error: 'Channel not found' });
    }

    const { data: videos } = await supabase
      .from('videos')
      .select('id, title, category, duration_seconds, thumbnail_url, view_count, published_at')
      .eq('channel_id', channel.id)
      .eq('visibility', 'public')
      .eq('status', 'ready')
      .order('published_at', { ascending: false })
      .limit(36);

    return res.status(200).json({
      channel,
      videos: (videos ?? []).map((v) => ({
        ...v,
        view_count: Number(v.view_count),
        channel: {
          id: channel.id,
          handle: channel.handle,
          name: channel.name,
          avatar_url: channel.avatar_url,
        },
      })),
    });
  }

  // PATCH /api/channels/[handle] — owner only
  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const parsedBody = updateChannelSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid channel update payload',
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  const supabase = getSupabaseForUser(ctx.token);
  const { data: updated, error } = await supabase
    .from('channels')
    .update(parsedBody.data)
    .eq('handle', handle)
    .eq('owner_id', ctx.user.id)
    .select('*')
    .maybeSingle<Channel>();

  if (error) {
    return res.status(400).json({ error: error.message });
  }
  if (!updated) {
    return res.status(403).json({ error: 'Channel not found or not owned by you' });
  }

  return res.status(200).json({ channel: updated });
}
