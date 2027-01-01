import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'GET, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const supabaseAdmin = getSupabaseAdmin();

  if (req.method === 'GET') {
    const { data, error } = await supabaseAdmin
      .from('comments')
      .select(
        'id, body, like_count, status, created_at, video_id, videos!inner(id, title, owner_id), users!inner(display_name)'
      )
      .eq('videos.owner_id', ctx.user.id)
      .eq('status', 'visible')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return res.status(500).json({ error: 'Failed to load studio comments' });
    }

    return res.status(200).json({
      comments: (data ?? []).map((r) => {
        const v = Array.isArray(r.videos) ? r.videos[0] : r.videos;
        const u = Array.isArray(r.users) ? r.users[0] : r.users;
        return {
          id: r.id,
          body: r.body,
          like_count: r.like_count,
          created_at: r.created_at,
          video: { id: v.id, title: v.title },
          authorName: u.display_name,
        };
      }),
    });
  }

  // DELETE /api/studio/comments?commentId=<uuid> — creator moderates comment on their own video
  const rawCommentId = typeof req.query.commentId === 'string' ? req.query.commentId : '';
  const parsedId = uuidSchema.safeParse(rawCommentId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid commentId' });
  }

  const { data: comment } = await supabaseAdmin
    .from('comments')
    .select('id, videos!inner(owner_id)')
    .eq('id', parsedId.data)
    .maybeSingle();

  const vid = comment ? (Array.isArray(comment.videos) ? comment.videos[0] : comment.videos) : null;
  if (!comment || vid?.owner_id !== ctx.user.id) {
    return res.status(403).json({ error: 'Not authorized to remove this comment' });
  }

  const { error: updErr } = await supabaseAdmin
    .from('comments')
    .update({ status: 'removed' })
    .eq('id', parsedId.data);

  if (updErr) {
    return res.status(500).json({ error: updErr.message });
  }
  return res.status(200).json({ removed: true });
}
