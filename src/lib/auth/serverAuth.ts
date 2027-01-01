import type { NextApiRequest, NextApiResponse } from 'next';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getFirebaseAdminAuth } from '@/lib/auth/firebaseAdmin';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';
import type { UserProfile, UserRole } from '@/lib/types';

export interface AuthenticatedContext {
  token: string;
  decoded: DecodedIdToken;
  user: UserProfile;
}

export interface RequireAuthOptions {
  /** Force revocation check with Firebase Auth for sensitive mutations */
  checkRevoked?: boolean;
  /** Restrict endpoint to specific roles */
  roles?: UserRole[];
  /** Allow calling before user profile row exists (only for /api/auth/session) */
  allowUnprovisioned?: boolean;
}

export function extractBearerToken(req: NextApiRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export async function verifyRequestToken(
  req: NextApiRequest,
  checkRevoked = false
): Promise<{ token: string; decoded: DecodedIdToken } | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token, checkRevoked);
    return { token, decoded };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: NextApiRequest,
  res: NextApiResponse,
  options: RequireAuthOptions = {}
): Promise<AuthenticatedContext | null> {
  const verified = await verifyRequestToken(req, options.checkRevoked ?? false);
  if (!verified) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return null;
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: user, error } = await supabaseAdmin
    .from('users')
    .select('*')
    .eq('id', verified.decoded.uid)
    .maybeSingle<UserProfile>();

  if (error) {
    console.error('[requireAuth] DB lookup failed:', error.message);
    res.status(500).json({ error: 'Failed to verify user account', code: 'AUTH_DB_ERROR' });
    return null;
  }

  if (!user) {
    if (options.allowUnprovisioned) {
      return {
        token: verified.token,
        decoded: verified.decoded,
        user: null as unknown as UserProfile,
      };
    }
    res.status(401).json({ error: 'Account profile not initialized', code: 'PROFILE_MISSING' });
    return null;
  }

  if (user.status === 'banned') {
    res.status(403).json({ error: 'This account has been banned.', code: 'ACCOUNT_BANNED' });
    return null;
  }

  if (user.status === 'suspended') {
    const stillSuspended =
      !user.suspended_until || new Date(user.suspended_until).getTime() > Date.now();
    if (stillSuspended) {
      res.status(403).json({
        error: 'This account is currently suspended.',
        code: 'ACCOUNT_SUSPENDED',
      });
      return null;
    }
  }

  if (options.roles && !options.roles.includes(user.role)) {
    res.status(403).json({ error: 'Insufficient permissions', code: 'FORBIDDEN' });
    return null;
  }

  return { token: verified.token, decoded: verified.decoded, user };
}
