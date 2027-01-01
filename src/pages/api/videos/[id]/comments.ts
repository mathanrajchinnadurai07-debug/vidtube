import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseAnon, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { createCommentSchema, uuidSchema } from '@/lib/security/schemas';
import { moderateContent } from '@/lib/ml/gemini';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }
  const videoId = parsedId.data;

  if (req.method === 'GET') {
    const sort = req.query.sort === 'top' ? 'top' : 'newest';
    const limitParam = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.floor(limitParam), 1), 100) : 30;

    // Read visible comments directly via anon RLS using denormalized safe author_name
    const supabaseAnon = getSupabaseAnon();
    let query = supabaseAnon
      .from('comments')
      .select('id, video_id, user_id, parent_id, body, like_count, created_at, author_name, author_avatar_url')
      .eq('video_id', videoId)
      .eq('status', 'visible')
      .limit(limit * 3);

    if (sort === 'top') {
      query = query.order('like_count', { ascending: false }).order('created_at', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    const { data, error } = await query;
    if (error) {
      return res.status(500).json({ error: 'Failed to load comments' });
    }

    const mapped = (data ?? []).map((row) => ({
      id: row.id,
      video_id: row.video_id,
      user_id: row.user_id,
      parent_id: row.parent_id,
      body: row.body,
      like_count: row.like_count,
      created_at: row.created_at,
      author: {
        display_name: row.author_name || 'Viewer',
        avatar_url: row.author_avatar_url ?? null,
      },
      replies: [] as unknown[],
    }));

    const byId = new Map(mapped.map((c) => [c.id, c]));
    const roots: typeof mapped = [];

    for (const c of mapped) {
      if (c.parent_id && byId.has(c.parent_id)) {
        byId.get(c.parent_id)!.replies.push(c);
      } else if (!c.parent_id) {
        roots.push(c);
      }
    }

    return res.status(200).json({ comments: roots.slice(0, limit) });
  }

  // POST /api/videos/[id]/comments
  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `comments:${ctx.user.id}`, 15, 60);
  if (!allowed) return;

  const parsedBody = createCommentSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid comment payload',
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: created, error } = await supabaseUser
    .from('comments')
    .insert({
      video_id: videoId,
      user_id: ctx.user.id,
      author_name: ctx.user.display_name,
      author_avatar_url: ctx.user.avatar_url,
      parent_id: parsedBody.data.parent_id ?? null,
      body: parsedBody.data.body,
    })
    .select('id, video_id, user_id, parent_id, body, like_count, created_at')
    .single();

  if (error || !created) {
    return res.status(400).json({ error: error?.message || 'Failed to post comment' });
  }

  // Run moderation scan — route uncertain/risky comments to human review queue (never auto-delete)
  const mod = await moderateContent({ commentBody: parsedBody.data.body });
  if (mod.action !== 'approve') {
    const supabaseAdmin = getSupabaseAdmin();
    await supabaseAdmin.from('moderation_items').insert({
      source: 'ai',
      target_type: 'comment',
      target_id: created.id,
      reason: mod.reason,
      details: { categories: mod.categories, fallback: mod.fallback, action: mod.action },
      risk_score: mod.riskScore,
      decision: 'pending',
    });
  }

  // Notify parent comment author if this is a reply to someone else
  if (parsedBody.data.parent_id) {
    const supabaseAdmin = getSupabaseAdmin();
    const { data: parent } = await supabaseAdmin
      .from('comments')
      .select('user_id')
      .eq('id', parsedBody.data.parent_id)
      .maybeSingle();

    if (parent && parent.user_id !== ctx.user.id) {
      await supabaseAdmin.from('notifications').insert({
        user_id: parent.user_id,
        type: 'comment_reply',
        actor_id: ctx.user.id,
        video_id: videoId,
        comment_id: created.id,
        payload: { preview: parsedBody.data.body.slice(0, 120) },
      });
    }
  }

  return res.status(201).json({
    comment: {
      ...created,
      author: {
        display_name: ctx.user.display_name,
        avatar_url: ctx.user.avatar_url,
      },
      replies: [],
    },
  });
}
