import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { createPlaylistSchema } from '@/lib/security/schemas';
import type { PlaylistRecord } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabase = getSupabaseForUser(ctx.token);

  if (req.method === 'GET') {
    const ensureWatchLater = req.query.ensureWatchLater === 'true';

    let { data: playlists, error } = await supabase
      .from('playlists')
      .select('*')
      .eq('owner_id', ctx.user.id)
      .order('is_watch_later', { ascending: false })
      .order('updated_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: 'Failed to load playlists' });
    }

    const list = (playlists ?? []) as PlaylistRecord[];
    if (ensureWatchLater && !list.some((p) => p.is_watch_later)) {
      const { data: created } = await supabase
        .from('playlists')
        .insert({
          owner_id: ctx.user.id,
          title: 'Watch Later',
          description: 'Saved videos to watch later',
          visibility: 'private',
          is_watch_later: true,
        })
        .select('*')
        .single<PlaylistRecord>();
      if (created) {
        list.unshift(created);
      }
    }

    return res.status(200).json({ playlists: list });
  }

  // POST /api/playlists
  const parsed = createPlaylistSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid playlist payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const { data: created, error } = await supabase
    .from('playlists')
    .insert({
      owner_id: ctx.user.id,
      title: parsed.data.title,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
      is_watch_later: Boolean(parsed.data.is_watch_later),
    })
    .select('*')
    .single<PlaylistRecord>();

  if (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Watch Later playlist already exists.' });
    }
    return res.status(400).json({ error: error.message });
  }

  return res.status(201).json({ playlist: created });
}
