import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { getVideoProvider } from '@/lib/video/providerRegistry';
import type { VideoRecord, VideoStatus } from '@/lib/types';

// CRITICAL: Disable Next.js JSON body parsing so we verify the exact raw bytes
export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_WEBHOOK_BYTES = 1024 * 1024; // 1 MB

async function readRawBody(req: NextApiRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_WEBHOOK_BYTES) {
      throw new Error('Webhook payload too large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

const STATUS_RANK: Record<VideoStatus, number> = {
  pending_upload: 0,
  processing: 1,
  ready: 2,
  failed: 2,
  removed: 3,
};

export function canTransitionStatus(current: VideoStatus, next: VideoStatus): boolean {
  if (current === 'removed') return false;
  if (current === next) return true;
  return STATUS_RANK[next] > STATUS_RANK[current];
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return res.status(413).json({ error: 'Payload too large' });
  }

  const signature = req.headers['webhook-signature'];
  const sigHeader = Array.isArray(signature) ? signature[0] : signature || '';

  const provider = getVideoProvider();
  if (!provider.verifyWebhook(rawBody, sigHeader)) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  let payload: {
    uid?: string;
    readyToStream?: boolean;
    duration?: number;
    thumbnail?: string;
    status?: { state?: string; errorReasonText?: string };
  };

  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  if (!payload.uid) {
    return res.status(400).json({ error: 'Missing asset uid' });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: video, error: selectErr } = await supabaseAdmin
    .from('videos')
    .select('*')
    .eq('provider_asset_id', payload.uid)
    .maybeSingle<VideoRecord>();

  if (selectErr) {
    console.error('[api/webhooks/video] DB select failed:', selectErr.message);
    return res.status(500).json({ error: 'Database error' });
  }
  if (!video) {
    // Return 200 to prevent endless retries for unknown/deleted assets
    return res.status(200).json({ ignored: true });
  }

  let nextStatus: VideoStatus = 'processing';
  if (payload.readyToStream || payload.status?.state === 'ready') {
    nextStatus = 'ready';
  } else if (payload.status?.state === 'error') {
    nextStatus = 'failed';
  }

  if (!canTransitionStatus(video.status, nextStatus)) {
    return res.status(200).json({ skipped: true, currentStatus: video.status });
  }

  const updates: Record<string, unknown> = { status: nextStatus };
  if (typeof payload.duration === 'number' && payload.duration >= 0) {
    updates.duration_seconds = Math.round(payload.duration);
  }
  if (!video.thumbnail_url && payload.thumbnail) {
    updates.thumbnail_url = payload.thumbnail;
  }
  if (nextStatus === 'ready' && video.visibility === 'public' && !video.published_at) {
    updates.published_at = new Date().toISOString();
  }

  const { error: updateErr } = await supabaseAdmin
    .from('videos')
    .update(updates)
    .eq('id', video.id);

  if (updateErr) {
    console.error('[api/webhooks/video] DB update failed:', updateErr.message);
    return res.status(500).json({ error: 'Failed to update video status' });
  }

  return res.status(200).json({ ok: true, videoId: video.id, status: nextStatus });
}
