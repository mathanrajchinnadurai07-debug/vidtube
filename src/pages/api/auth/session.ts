import type { NextApiRequest, NextApiResponse } from 'next';
import { getFirebaseAdminAuth } from '@/lib/auth/firebaseAdmin';
import { verifyRequestToken } from '@/lib/auth/serverAuth';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import { enforceRateLimit, getClientIp } from '@/lib/security/rateLimit';
import { sessionSyncSchema } from '@/lib/security/schemas';
import type { Channel, UserProfile } from '@/lib/types';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const allowed = await enforceRateLimit(
    res,
    `auth:session:${getClientIp(req)}`,
    30,
    60
  );
  if (!allowed) return;

  const verified = await verifyRequestToken(req, true);
  if (!verified) {
    return res.status(401).json({ error: 'Invalid or expired auth token', code: 'UNAUTHORIZED' });
  }

  const parsed = sessionSyncSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid request payload',
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const { decoded } = verified;
  let claimUpdated = false;

  // Ensure Supabase Third-Party Auth receives the required `role: "authenticated"` claim
  if (decoded.role !== 'authenticated') {
    const adminAuth = getFirebaseAdminAuth();
    const existingRecord = await adminAuth.getUser(decoded.uid);
    const currentClaims = existingRecord.customClaims ?? {};
    if (currentClaims.role !== 'authenticated') {
      await adminAuth.setCustomUserClaims(decoded.uid, {
        ...currentClaims,
        role: 'authenticated',
      });
      claimUpdated = true;
    }
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: existingUser, error: selectErr } = await supabaseAdmin
    .from('users')
    .select('*')
    .eq('id', decoded.uid)
    .maybeSingle<UserProfile>();

  if (selectErr) {
    console.error('[api/auth/session] select error:', selectErr.message);
    return res.status(500).json({ error: 'Database error while loading profile' });
  }

  let user: UserProfile;

  if (!existingUser) {
    const fallbackName =
      parsed.data.display_name ||
      decoded.name ||
      decoded.email?.split('@')[0] ||
      decoded.phone_number ||
      'Viewer';

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('users')
      .insert({
        id: decoded.uid,
        email: decoded.email ?? null,
        phone: decoded.phone_number ?? null,
        display_name: fallbackName.slice(0, 80),
        avatar_url: parsed.data.avatar_url ?? decoded.picture ?? null,
        role: 'viewer',
        status: 'active',
      })
      .select('*')
      .single<UserProfile>();

    if (insertErr || !inserted) {
      console.error('[api/auth/session] insert error:', insertErr?.message);
      return res.status(500).json({ error: 'Failed to create user profile' });
    }
    user = inserted;
  } else {
    if (existingUser.status === 'banned') {
      return res.status(403).json({ error: 'This account has been banned.', code: 'ACCOUNT_BANNED' });
    }
    if (
      existingUser.status === 'suspended' &&
      (!existingUser.suspended_until || new Date(existingUser.suspended_until).getTime() > Date.now())
    ) {
      return res.status(403).json({
        error: 'This account is currently suspended.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    user = existingUser;
  }

  const { data: channel } = await supabaseAdmin
    .from('channels')
    .select('*')
    .eq('owner_id', user.id)
    .maybeSingle<Channel>();

  return res.status(200).json({
    user,
    channel: channel ?? null,
    claimUpdated,
  });
}
