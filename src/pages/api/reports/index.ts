import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseForUser } from '@/lib/db/supabaseServer';
import { enforceRateLimit } from '@/lib/security/rateLimit';

const reportSchema = z
  .object({
    source: z.enum(['user_report', 'copyright']).default('user_report'),
    target_type: z.enum(['video', 'comment', 'channel']),
    target_id: z.string().uuid(),
    reason: z.string().trim().min(3).max(200),
    details: z.record(z.unknown()).optional(),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res);
  if (!ctx) return;

  const allowed = await enforceRateLimit(res, `reports:${ctx.user.id}`, 10, 3600);
  if (!allowed) return;

  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid report payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const supabaseUser = getSupabaseForUser(ctx.token);
  const { data, error } = await supabaseUser
    .from('moderation_items')
    .insert({
      source: parsed.data.source,
      reporter_id: ctx.user.id,
      target_type: parsed.data.target_type,
      target_id: parsed.data.target_id,
      reason: parsed.data.reason,
      details: parsed.data.details ?? {},
      decision: 'pending',
    })
    .select('id, source, target_type, target_id, reason, decision, created_at')
    .single();

  if (error || !data) {
    return res.status(400).json({ error: error?.message || 'Failed to submit report' });
  }

  return res.status(201).json({ report: data });
}
