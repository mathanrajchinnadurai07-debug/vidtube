import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth, verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAnon, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { uuidSchema } from '@/lib/security/schemas';
import { z } from 'zod';

const upsertCaptionSchema = z
  .object({
    language: z.enum(['en', 'ta', 'hi', 'es', 'fr']).default('en'),
    vtt_content: z.string().trim().min(6).max(200000),
    transcript_text: z.string().trim().min(1).max(200000),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }
  const videoId = parsedId.data;

  if (req.method === 'GET') {
    const verified = await verifyRequestToken(req, false);
    const supabase = verified ? getSupabaseForUser(verified.token) : getSupabaseAnon();
    const format = req.query.format === 'vtt' ? 'vtt' : 'json';
    const lang = typeof req.query.lang === 'string' ? req.query.lang : null;

    let query = supabase
      .from('video_captions')
      .select('id, language, source, vtt_content, transcript_text, updated_at')
      .eq('video_id', videoId);

    if (lang) query = query.eq('language', lang);

    const { data, error } = await query;
    if (error) {
      return res.status(500).json({ error: 'Failed to load captions' });
    }

    if (format === 'vtt') {
      const track = data?.[0];
      if (!track) return res.status(404).send('WEBVTT\n');
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      return res.status(200).send(track.vtt_content);
    }

    return res.status(200).json({ captions: data ?? [] });
  }

  // PUT /api/videos/[id]/captions — creator edits captions & transcript
  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const parsedBody = upsertCaptionSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid caption payload',
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  if (!parsedBody.data.vtt_content.startsWith('WEBVTT')) {
    return res.status(400).json({ error: 'vtt_content must start with WEBVTT header' });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data, error } = await supabaseUser
    .from('video_captions')
    .upsert(
      {
        video_id: videoId,
        language: parsedBody.data.language,
        source: 'creator',
        vtt_content: parsedBody.data.vtt_content,
        transcript_text: parsedBody.data.transcript_text,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'video_id,language' }
    )
    .select('id, language, source, vtt_content, transcript_text, updated_at')
    .single();

  if (error || !data) {
    return res.status(403).json({ error: error?.message || 'Not authorized to edit captions' });
  }

  return res.status(200).json({ caption: data });
}
