import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAnon } from '@/lib/db/supabaseServer';
import { VIDEO_CATEGORIES } from '@/lib/security/schemas';
import type { VideoCategory, VideoFeedItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawCategory = typeof req.query.category === 'string' ? req.query.category : '';
  const category = (VIDEO_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as VideoCategory)
    : null;

  const limitParam = Number(req.query.limit ?? 24);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 48) : 24;
  const offsetParam = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetParam) ? Math.max(Math.floor(offsetParam), 0) : 0;

  const supabase = getSupabaseAnon();
  let query = supabase
    .from('videos')
    .select(
      'id, title, category, duration_seconds, thumbnail_url, view_count, published_at, created_at, channels!inner(id, handle, name, avatar_url)'
    )
    .eq('visibility', 'public')
    .eq('status', 'ready')
    .order('view_count', { ascending: false })
    .order('published_at', { ascending: false, nullsFirst: false })
    .range(offset, offset + limit);

  if (category) {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[api/feed/trending] query error:', error.message);
    return res.status(500).json({ error: 'Failed to load trending feed' });
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;

  const items: VideoFeedItem[] = slice.map((row) => {
    const ch = Array.isArray(row.channels) ? row.channels[0] : row.channels;
    return {
      id: row.id,
      title: row.title,
      category: row.category as VideoCategory,
      duration_seconds: row.duration_seconds,
      thumbnail_url: row.thumbnail_url,
      view_count: Number(row.view_count),
      published_at: row.published_at,
      created_at: row.created_at,
      channel: {
        id: ch.id,
        handle: ch.handle,
        name: ch.name,
        avatar_url: ch.avatar_url,
      },
    };
  });

  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');
  return res.status(200).json({
    items,
    nextOffset: hasMore ? offset + limit : null,
  });
}
