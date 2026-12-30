import { supabase } from '@/lib/supabase';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/$/, '') ?? '';
const SUPABASE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  '';

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
  error?: {
    code: string;
    details: unknown[];
  };
  meta: {
    timestamp: string;
    requestId: string;
    version: string;
  };
}

/**
 * Typed HTTP client for the versioned `/functions/v1/api/v1/...` REST API.
 * Attaches caller JWT, optional `Idempotency-Key`, and parses standardized envelopes.
 */
export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  },
): Promise<ApiEnvelope<T>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const headers: Record<string, string> = {
    apikey: SUPABASE_KEY,
    'Content-Type': 'application/json',
  };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  if (options?.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const normalized = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${SUPABASE_URL}/functions/v1/api/v1${normalized}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return {
      success: true,
      message: 'No content',
      data: undefined as T,
      meta: { timestamp: new Date().toISOString(), requestId: response.headers.get('X-Request-Id') ?? '', version: 'v1' },
    };
  }

  const json = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok || !json?.success) {
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      throw new Error(
        json?.message ||
          `Rate limit exceeded. Please retry${retryAfter ? ` in ${retryAfter}s` : ' shortly'}.`,
      );
    }
    if (response.status === 401) {
      throw new Error('Your session has expired. Please sign in again.');
    }
    throw new Error(json?.message || `API request failed (HTTP ${response.status}).`);
  }

  return json;
}
