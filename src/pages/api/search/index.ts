import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAnon } from '@/lib/db/supabaseServer';
import { generateTextEmbedding } from '@/lib/ml/gemini';
import { enforceRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { VIDEO_CATEGORIES } from '@/lib/security/schemas';
import type { VideoCategory, VideoFeedItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const allowed = await enforceRateLimit(res, `search:${getClientIp(req)}`, 60, 60);
    if (!allowed) return;
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  if (!q) {
    return res.status(200).json({ items: [], query: '', modeUsed: 'fts', nextOffset: null });
  }

  const mode = req.query.mode === 'fts' ? 'fts' : 'hybrid';
  const rawCategory = typeof req.query.category === 'string' ? req.query.category : '';
  const category = (VIDEO_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as VideoCategory)
    : null;

  const limitParam = Number(req.query.limit ?? 24);
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 48) : 24;
  const offsetParam = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetParam) ? Math.max(Math.floor(offsetParam), 0) : 0;

  const supabase = getSupabaseAnon();

  // Attempt Hybrid (Semantic + FTS via RRF) when requested on page 1
  if (mode === 'hybrid' && offset === 0) {
    const queryEmbedding = await generateTextEmbedding(q);
    if (queryEmbedding) {
      const { data: hybridRows, error: hybridErr } = await supabase.rpc('search_videos_hybrid', {
        p_query: q,
        p_query_embedding: `[${queryEmbedding.join(',')}]`,
        p_category: category,
        p_limit: limit,
      });

      if (!hybridErr && Array.isArray(hybridRows) && hybridRows.length > 0) {
        const items: VideoFeedItem[] = hybridRows.map((r) => ({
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
        res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=60');
        return res.status(200).json({ items, query: q, modeUsed: 'hybrid', nextOffset: null });
      }
    }
  }

  // Fallback to Full-Text Search (always works even if Gemini API is down or unconfigured)
  const { data, error } = await supabase.rpc('search_videos_fts', {
    p_query: q,
    p_category: category,
    p_limit: limit + 1,
    p_offset: offset,
  });

  if (error) {
    console.error('[api/search] FTS RPC error:', error.message);
    return res.status(500).json({ error: 'Search failed. Please try again.' });
  }

  const rows = (data ?? []) as Array<{
    id: string;
    channel_id: string;
    title: string;
    category: VideoCategory;
    duration_seconds: number | null;
    thumbnail_url: string | null;
    view_count: number;
    published_at: string | null;
    channel_handle: string;
    channel_name: string;
    channel_avatar_url: string | null;
  }>;

  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;

  const items: VideoFeedItem[] = slice.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category,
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

  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=60');
  return res.status(200).json({
    items,
    query: q,
    modeUsed: mode === 'hybrid' ? 'fts_fallback' : 'fts',
    nextOffset: hasMore ? offset + limit : null,
  });
}
