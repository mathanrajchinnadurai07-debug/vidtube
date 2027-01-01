import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { watchHistoryUpsertSchema } from '@/lib/security/schemas';
import type { VideoCategory, WatchHistoryItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);

  if (req.method === 'GET') {
    const limitParam = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 100) : 30;

    const { data, error } = await supabase
      .from('watch_history')
      .select(
        'video_id, last_position_seconds, watch_duration_seconds, completed, watched_at, videos!inner(id, title, category, duration_seconds, thumbnail_url, view_count, published_at, channels!inner(id, handle, name, avatar_url))'
      )
      .eq('user_id', ctx.user.id)
      .order('watched_at', { ascending: false })
      .limit(limit);

    if (error) {
      return res.status(500).json({ error: 'Failed to load watch history' });
    }

    const items: WatchHistoryItem[] = (data ?? []).map((row) => {
      const v = Array.isArray(row.videos) ? row.videos[0] : row.videos;
      const ch = Array.isArray(v.channels) ? v.channels[0] : v.channels;
      return {
        video_id: row.video_id,
        last_position_seconds: row.last_position_seconds,
        watch_duration_seconds: row.watch_duration_seconds,
        completed: row.completed,
        watched_at: row.watched_at,
        video: {
          id: v.id,
          title: v.title,
          category: v.category as VideoCategory,
          duration_seconds: v.duration_seconds,
          thumbnail_url: v.thumbnail_url,
          view_count: Number(v.view_count),
          published_at: v.published_at,
          channel: {
            id: ch.id,
            handle: ch.handle,
            name: ch.name,
            avatar_url: ch.avatar_url,
          },
        },
      };
    });

    return res.status(200).json({ items });
  }

  if (req.method === 'POST') {
    const parsed = watchHistoryUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid watch history payload',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { video_id, last_position_seconds, watch_duration_seconds, completed } = parsed.data;

    const { error } = await supabase.from('watch_history').upsert(
      {
        user_id: ctx.user.id,
        video_id,
        last_position_seconds,
        watch_duration_seconds: watch_duration_seconds ?? last_position_seconds,
        completed: completed ?? false,
        watched_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,video_id' }
    );

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(200).json({ ok: true });
  }

  // DELETE /api/library/history — clear user's own watch history
  const { error } = await supabase
    .from('watch_history')
    .delete()
    .eq('user_id', ctx.user.id);

  if (error) {
    return res.status(500).json({ error: error.message });
  }
  return res.status(200).json({ cleared: true });
}
