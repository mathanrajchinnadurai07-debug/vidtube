import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';
import { uuidSchema } from '@/lib/security/schemas';
import { generateAutoCaptions } from '@/lib/ml/gemini';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `ml:captions:${ctx.user.id}`, 10, 3600);
  if (!allowed) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: video } = await supabaseUser
    .from('videos')
    .select('id, owner_id, title, description, language, duration_seconds')
    .eq('id', parsedId.data)
    .eq('owner_id', ctx.user.id)
    .maybeSingle();

  if (!video) {
    return res.status(403).json({ error: 'Video not found or not owned by you' });
  }

  const result = await generateAutoCaptions({
    title: video.title,
    description: video.description,
    language: video.language,
    durationSeconds: video.duration_seconds,
  });

  const { data: saved, error } = await supabaseUser
    .from('video_captions')
    .upsert(
      {
        video_id: video.id,
        language: video.language === 'ta' ? 'ta' : 'en',
        source: 'auto',
        vtt_content: result.vttContent,
        transcript_text: result.transcriptText,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'video_id,language' }
    )
    .select('id, language, source, vtt_content, transcript_text, updated_at')
    .single();

  if (error || !saved) {
    return res.status(500).json({ error: error?.message || 'Failed to save captions' });
  }

  return res.status(200).json({ caption: saved, fallback: result.fallback });
}
