import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { getFirebaseAdminAuth } from '@/lib/auth/firebaseAdmin';
import { requireAuth } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';

const userStatusSchema = z
  .object({
    status: z.enum(['active', 'suspended', 'banned']),
    suspended_until: z.string().datetime().nullable().optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const ctx = await requireAuth(req, res, { roles: ['admin'], checkRevoked: true });
  if (!ctx) return;

  const targetUserId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!targetUserId || targetUserId === ctx.user.id) {
    return res.status(400).json({ error: 'Invalid target user ID' });
  }

  const parsed = userStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid user status payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: updated, error } = await supabaseAdmin
    .from('users')
    .update({
      status: parsed.data.status,
      suspended_until: parsed.data.status === 'suspended' ? parsed.data.suspended_until ?? null : null,
    })
    .eq('id', targetUserId)
    .select('id, display_name, role, status, suspended_until')
    .maybeSingle();

  if (error || !updated) {
    return res.status(404).json({ error: error?.message || 'User not found' });
  }

  // Disable Firebase account + revoke refresh tokens immediately when banned/suspended
  if (process.env.FIREBASE_PRIVATE_KEY) {
    try {
      const fbAdmin = getFirebaseAdminAuth();
      await fbAdmin.updateUser(targetUserId, { disabled: parsed.data.status !== 'active' });
      if (parsed.data.status !== 'active') {
        await fbAdmin.revokeRefreshTokens(targetUserId);
      }
    } catch (err) {
      console.error('[admin/users/status] Firebase disable/revoke failed:', err);
    }
  }

  await supabaseAdmin.from('audit_logs').insert({
    actor_id: ctx.user.id,
    action: `user.status.${parsed.data.status}`,
    target_type: 'user',
    target_id: targetUserId,
    metadata: { reason: parsed.data.reason, suspended_until: parsed.data.suspended_until ?? null },
  });

  return res.status(200).json({ user: updated });
}
