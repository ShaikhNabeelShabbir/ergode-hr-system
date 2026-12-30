// ---------------------------------------------------------------------------
// Strict CORS Configuration (Production + Local Dev Allowlist)
// Never uses wildcard `*` in production. Allows `ergode-hr-system.vercel.app`,
// local Vite dev origins, and any extra comma-separated `ALLOWED_ORIGINS` secret.
// ---------------------------------------------------------------------------

const DEFAULT_ALLOWED_ORIGINS = [
  'https://ergode-hr-system.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const siteUrl = Deno.env.get('OPENROUTER_SITE_URL')?.trim();
  if (siteUrl && /^https?:\/\//.test(siteUrl)) {
    allowed.add(siteUrl.replace(/\/$/, ''));
  }
  const extra = Deno.env.get('ALLOWED_ORIGINS');
  if (extra) {
    for (const origin of extra.split(',')) {
      const cleaned = origin.trim().replace(/\/$/, '');
      if (cleaned) allowed.add(cleaned);
    }
  }
  return allowed;
}

export function getCorsHeaders(req?: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, idempotency-key, x-request-id',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Expose-Headers':
      'x-request-id, idempotency-replayed, retry-after, ratelimit-limit, ratelimit-remaining, ratelimit-reset',
    Vary: 'Origin',
  };

  const origin = req?.headers.get('Origin')?.replace(/\/$/, '');
  if (origin && getAllowedOrigins().has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

export function jsonResponse(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      'Content-Type': 'application/json',
    },
  });
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    const origin = req.headers.get('Origin')?.replace(/\/$/, '');
    const headers = getCorsHeaders(req);
    if (origin && !headers['Access-Control-Allow-Origin']) {
      return new Response('Origin not allowed', { status: 403, headers: { Vary: 'Origin' } });
    }
    return new Response('ok', { headers });
  }
  return null;
}
