import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import type { VideoCategory, VideoFeedItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);
  const { data: subs, error: subsErr } = await supabase
    .from('subscriptions')
    .select('channel_id, notifications_enabled, channels!inner(id, handle, name, avatar_url, subscriber_count)')
    .eq('subscriber_id', ctx.user.id)
    .order('created_at', { ascending: false });

  if (subsErr) {
    return res.status(500).json({ error: 'Failed to load subscriptions' });
  }

  const channels = (subs ?? []).map((row) => {
    const ch = Array.isArray(row.channels) ? row.channels[0] : row.channels;
    return {
      id: ch.id,
      handle: ch.handle,
      name: ch.name,
      avatar_url: ch.avatar_url,
      subscriber_count: ch.subscriber_count,
      notifications_enabled: row.notifications_enabled,
    };
  });

  if (channels.length === 0) {
    return res.status(200).json({ channels: [], videos: [] });
  }

  const channelIds = channels.map((c) => c.id);
  const { data: vids } = await supabase
    .from('videos')
    .select('id, title, category, duration_seconds, thumbnail_url, view_count, published_at, channels!inner(id, handle, name, avatar_url)')
    .in('channel_id', channelIds)
    .eq('visibility', 'public')
    .eq('status', 'ready')
    .order('published_at', { ascending: false })
    .limit(36);

  const videos: VideoFeedItem[] = (vids ?? []).map((row) => {
    const ch = Array.isArray(row.channels) ? row.channels[0] : row.channels;
    return {
      id: row.id,
      title: row.title,
      category: row.category as VideoCategory,
      duration_seconds: row.duration_seconds,
      thumbnail_url: row.thumbnail_url,
      view_count: Number(row.view_count),
      published_at: row.published_at,
      channel: {
        id: ch.id,
        handle: ch.handle,
        name: ch.name,
        avatar_url: ch.avatar_url,
      },
    };
  });

  return res.status(200).json({ channels, videos });
}
