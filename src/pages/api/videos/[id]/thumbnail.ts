import type { NextApiRequest, NextApiResponse } from 'next';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin, getSupabaseForUser } from '@/lib/db/supabaseServer';
import { thumbnailUploadSchema, uuidSchema } from '@/lib/security/schemas';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const parsedId = uuidSchema.safeParse(rawId);
  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid video ID' });
  }
  const videoId = parsedId.data;

  const parsedBody = thumbnailUploadSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid thumbnail upload request',
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data: video } = await supabaseUser
    .from('videos')
    .select('id, owner_id')
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id)
    .maybeSingle();

  if (!video) {
    return res.status(403).json({ error: 'Video not found or not owned by you' });
  }

  const ext = MIME_TO_EXT[parsedBody.data.mime_type];
  const objectPath = `${ctx.user.id}/${videoId}.${ext}`;

  const supabaseAdmin = getSupabaseAdmin();
  const { data: signed, error: signErr } = await supabaseAdmin.storage
    .from('thumbnails')
    .createSignedUploadUrl(objectPath, { upsert: true });

  if (signErr || !signed) {
    return res.status(500).json({ error: signErr?.message || 'Failed to create upload URL' });
  }

  const { data: publicUrlData } = supabaseAdmin.storage
    .from('thumbnails')
    .getPublicUrl(objectPath);

  // Persist the canonical Supabase Storage thumbnail URL on the video row
  await supabaseUser
    .from('videos')
    .update({ thumbnail_url: publicUrlData.publicUrl })
    .eq('id', videoId)
    .eq('owner_id', ctx.user.id);

  return res.status(200).json({
    uploadUrl: signed.signedUrl,
    token: signed.token,
    path: signed.path,
    publicUrl: publicUrlData.publicUrl,
  });
}
