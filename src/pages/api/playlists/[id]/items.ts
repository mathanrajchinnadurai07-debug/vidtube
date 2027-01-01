import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth, verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAnon, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { addPlaylistItemSchema, uuidSchema } from '@/lib/security/schemas';
import type { VideoCategory, VideoFeedItem } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid playlist ID' });
  }
  const playlistId = parsedId.data;

  if (req.method === 'GET') {
    const verified = await verifyRequestToken(req, false);
    const supabase = verified ? getSupabaseForUser(verified.token) : getSupabaseAnon();

    const { data, error } = await supabase
      .from('playlist_items')
      .select(
        'position, added_at, videos!inner(id, title, category, duration_seconds, thumbnail_url, view_count, published_at, channels!inner(id, handle, name, avatar_url))'
      )
      .eq('playlist_id', playlistId)
      .order('position', { ascending: true })
      .order('added_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to load playlist items' });
    }

    const items: VideoFeedItem[] = (data ?? []).map((row) => {
      const v = Array.isArray(row.videos) ? row.videos[0] : row.videos;
      const ch = Array.isArray(v.channels) ? v.channels[0] : v.channels;
      return {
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
      };
    });

    return res.status(200).json({ items });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);

  if (req.method === 'POST') {
    const parsed = addPlaylistItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid video_id' });
    }

    const { error } = await supabase.from('playlist_items').upsert(
      {
        playlist_id: playlistId,
        video_id: parsed.data.video_id,
      },
      { onConflict: 'playlist_id,video_id' }
    );

    if (error) {
      return res.status(403).json({ error: error.message });
    }
    return res.status(201).json({ ok: true });
  }

  // DELETE /api/playlists/[id]/items?videoId=<uuid>
  const rawVideoId = typeof req.query.videoId === 'string' ? req.query.videoId : '';
  const parsedVid = uuidSchema.safeParse(rawVideoId);
  if (!parsedVid.success) {
    return res.status(400).json({ error: 'Invalid videoId query parameter' });
  }

  const { error } = await supabase
    .from('playlist_items')
    .delete()
    .eq('playlist_id', playlistId)
    .eq('video_id', parsedVid.data);

  if (error) {
    return res.status(403).json({ error: error.message });
  }
  return res.status(200).json({ removed: true });
}
