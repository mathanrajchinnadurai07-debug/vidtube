import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAdmin } from '@/lib/db/supabaseServer';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
}

export function getClientIp(req: NextApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export async function enforceRateLimit(
  res: NextApiResponse,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('check_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (error || !Array.isArray(data) || data.length === 0) {
    // Fail open only with explicit error log so an outage doesn't hard-brick reads,
    // while keeping errors visible in logs.
    console.error('[rateLimit] RPC error:', error?.message);
    return true;
  }

  const row = data[0] as { allowed: boolean; remaining: number; reset_at: string };
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(row.remaining));
  res.setHeader('X-RateLimit-Reset', row.reset_at);

  if (!row.allowed) {
    res.status(429).json({
      error: 'Too many requests. Please try again shortly.',
      code: 'RATE_LIMITED',
      resetAt: row.reset_at,
    });
    return false;
  }
  return true;
}
