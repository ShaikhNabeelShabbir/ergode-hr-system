import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetUnixSeconds: number;
  headers: Record<string, string>;
}

/**
 * Distributed DB-backed rate limiter backed by atomic `public.check_rate_limit()` RPC.
 * Returns standard `RateLimit-*` and `Retry-After` headers.
 */
export async function enforceRateLimit(
  adminClient: SupabaseClient,
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const fallbackReset = Math.floor(Date.now() / 1000) + windowSeconds;
  const { data, error } = await adminClient.rpc('check_rate_limit', {
    p_bucket_key: bucketKey,
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds,
  });

  if (error) {
    console.warn('check_rate_limit RPC unavailable:', error.message);
    return {
      allowed: true,
      limit: maxRequests,
      remaining: maxRequests,
      resetUnixSeconds: fallbackReset,
      headers: {
        'RateLimit-Limit': String(maxRequests),
        'RateLimit-Remaining': String(maxRequests),
        'RateLimit-Reset': String(fallbackReset),
      },
    };
  }

  const row = Array.isArray(data) ? data[0] : null;
  const allowed = row ? Boolean(row.allowed) : true;
  const remaining = row ? Math.max(0, Number(row.remaining ?? 0)) : maxRequests;
  const resetUnixSeconds = row?.reset_at
    ? Math.floor(new Date(row.reset_at).getTime() / 1000)
    : fallbackReset;
  const retryAfter = Math.max(1, resetUnixSeconds - Math.floor(Date.now() / 1000));

  const headers: Record<string, string> = {
    'RateLimit-Limit': String(maxRequests),
    'RateLimit-Remaining': String(remaining),
    'RateLimit-Reset': String(resetUnixSeconds),
  };
  if (!allowed) {
    headers['Retry-After'] = String(retryAfter);
  }

  return { allowed, limit: maxRequests, remaining, resetUnixSeconds, headers };
}

export function extractTrustedClientIp(req: Request): string {
  // Prefer Cloudflare/Supabase edge-injected header over generic spoofable header
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim().slice(0, 64);
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim().slice(0, 64);
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 64);
  return 'unknown';
}
