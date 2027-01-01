import type { NextApiRequest, NextApiResponse } from 'next';
import { verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseAnon } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';
import type { VideoCategory, VideoFeedItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }
  const videoId = parsedId.data;

  const limitParam = Number(req.query.limit ?? 10);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 24) : 10;

  const supabaseAnon = getSupabaseAnon();
  const excludeIds = new Set<string>([videoId]);

  // Exclude viewer's recently watched videos so we don't recommend the same videos repeatedly
  const verified = await verifyRequestToken(req, false);
  if (verified && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const { data: recent } = await getSupabaseAdmin()
      .from('watch_history')
      .select('video_id')
      .eq('user_id', verified.decoded.uid)
      .order('watched_at', { ascending: false })
      .limit(30);
    for (const r of recent ?? []) {
      excludeIds.add(r.video_id);
    }
  }

  // Try pgvector embedding similarity first
  const { data: embRow } = await supabaseAnon
    .from('video_embeddings')
    .select('embedding')
    .eq('video_id', videoId)
    .maybeSingle();

  if (embRow?.embedding) {
    const { data: recs, error: recErr } = await supabaseAnon.rpc('recommend_videos', {
      p_query_embedding: embRow.embedding,
      p_exclude_ids: Array.from(excludeIds),
      p_limit: limit,
    });

    if (!recErr && Array.isArray(recs) && recs.length > 0) {
      const items: VideoFeedItem[] = recs.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category as VideoCategory,
        duration_seconds: r.duration_seconds,
        thumbnail_url: r.thumbnail_url,
        view_count: Number(r.view_count),
        published_at: r.published_at,
        channel: {
          id: r.channel_id,
          handle: r.channel_handle,
          name: r.channel_name,
          avatar_url: r.channel_avatar_url,
        },
      }));
      return res.status(200).json({ items, method: 'pgvector_embeddings' });
    }
  }

  // Fallback: popular videos in same category (excluding watched/current)
  const { data: currentVideo } = await supabaseAnon
    .from('videos')
    .select('category')
    .eq('id', videoId)
    .maybeSingle();

  let fallbackQuery = supabaseAnon
    .from('videos')
    .select('id, title, category, duration_seconds, thumbnail_url, view_count, published_at, channels!inner(id, handle, name, avatar_url)')
    .eq('visibility', 'public')
    .eq('status', 'ready')
    .order('view_count', { ascending: false })
    .limit(limit + excludeIds.size);

  if (currentVideo?.category) {
    fallbackQuery = fallbackQuery.eq('category', currentVideo.category);
  }

  const { data: fallbackRows } = await fallbackQuery;
  const items: VideoFeedItem[] = (fallbackRows ?? [])
    .filter((r) => !excludeIds.has(r.id))
    .slice(0, limit)
    .map((r) => {
      const ch = Array.isArray(r.channels) ? r.channels[0] : r.channels;
      return {
        id: r.id,
        title: r.title,
        category: r.category as VideoCategory,
        duration_seconds: r.duration_seconds,
        thumbnail_url: r.thumbnail_url,
        view_count: Number(r.view_count),
        published_at: r.published_at,
        channel: {
          id: ch.id,
          handle: ch.handle,
          name: ch.name,
          avatar_url: ch.avatar_url,
        },
      };
    });

  return res.status(200).json({ items, method: 'category_popularity_fallback' });
}
