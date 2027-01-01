import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';

const RANGE_DAYS: Record<string, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const rangeKey = typeof req.query.range === 'string' && req.query.range in RANGE_DAYS ? req.query.range : '30d';
  const days = RANGE_DAYS[rangeKey];
  const sinceDate = new Date(Date.now() - days * 86400 * 1000).toISOString().slice(0, 10);

  const supabase = getSupabaseForUser(ctx.token);
  const { data: channel } = await supabase
    .from('channels')
    .select('id, handle, name, subscriber_count, video_count')
    .eq('owner_id', ctx.user.id)
    .maybeSingle();

  if (!channel) {
    return res.status(404).json({ error: 'No creator channel found' });
  }

  const [{ data: dailyRows }, { data: topVideos }] = await Promise.all([
    supabase
      .from('video_daily_stats')
      .select('day, views, watch_seconds')
      .eq('channel_id', channel.id)
      .gte('day', sinceDate)
      .order('day', { ascending: true }),
    supabase
      .from('videos')
      .select('id, title, status, visibility, view_count, like_count, comment_count, published_at')
      .eq('channel_id', channel.id)
      .order('view_count', { ascending: false })
      .limit(5),
  ]);

  // Aggregate daily rows by day across all videos in the channel
  const byDay = new Map<string, { day: string; views: number; watchSeconds: number }>();
  let totalViews = 0;
  let totalWatchSeconds = 0;

  for (const r of dailyRows ?? []) {
    const v = Number(r.views);
    const w = Number(r.watch_seconds);
    totalViews += v;
    totalWatchSeconds += w;
    const existing = byDay.get(r.day);
    if (existing) {
      existing.views += v;
      existing.watchSeconds += w;
    } else {
      byDay.set(r.day, { day: r.day, views: v, watchSeconds: w });
    }
  }

  return res.status(200).json({
    range: rangeKey,
    summary: {
      views: totalViews,
      watchSeconds: totalWatchSeconds,
      subscribers: channel.subscriber_count,
      publishedVideos: channel.video_count,
    },
    daily: Array.from(byDay.values()),
    topVideos: (topVideos ?? []).map((v) => ({
      ...v,
      view_count: Number(v.view_count),
    })),
  });
}
