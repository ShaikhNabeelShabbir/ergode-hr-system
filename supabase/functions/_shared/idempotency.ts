import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

export type IdempotencyClaimResult =
  | { state: 'claimed' | 'disabled' }
  | { state: 'replayed'; status: number; body: unknown }
  | { state: 'in_progress' | 'hash_mismatch' };

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function extractIdempotencyKey(req: Request): string | null {
  const raw = req.headers.get('Idempotency-Key')?.trim() ?? req.headers.get('idempotency-key')?.trim();
  if (!raw) return null;
  if (!/^[A-Za-z0-9\-_:.]{8,128}$/.test(raw)) {
    throw new Error('INVALID_IDEMPOTENCY_KEY');
  }
  return raw;
}

/**
 * Concurrency-safe atomic claim using `public.claim_idempotency_key()`.
 * Prevents duplicate creation or double AI screening under concurrent retries.
 */
export async function claimIdempotencyKey(
  adminClient: SupabaseClient,
  actorId: string,
  operation: string,
  key: string,
  payloadString: string,
): Promise<IdempotencyClaimResult> {
  const requestHash = await sha256Hex(payloadString);
  const { data, error } = await adminClient.rpc('claim_idempotency_key', {
    p_actor_id: actorId,
    p_operation: operation,
    p_key: key,
    p_request_hash: requestHash,
    p_ttl_seconds: 86400,
  });

  if (error) {
    // Gracefully note if 0005 migration hasn't been executed yet
    console.warn('claim_idempotency_key RPC unavailable (run 0005_api_idempotency.sql):', error.message);
    return { state: 'disabled' };
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return { state: 'disabled' };
  if (row.state === 'replayed') {
    return {
      state: 'replayed',
      status: Number(row.response_status ?? 200),
      body: row.response_body,
    };
  }
  if (row.state === 'hash_mismatch') return { state: 'hash_mismatch' };
  if (row.state === 'in_progress') return { state: 'in_progress' };
  return { state: 'claimed' };
}

export async function finalizeIdempotencyKey(
  adminClient: SupabaseClient,
  actorId: string,
  operation: string,
  key: string,
  outcome: 'completed' | 'failed',
  responseStatus: number,
  responseBody: unknown,
): Promise<void> {
  const { error } = await adminClient.rpc('complete_idempotency_key', {
    p_actor_id: actorId,
    p_operation: operation,
    p_key: key,
    p_status: outcome,
    p_response_status: responseStatus,
    p_response_body: responseBody,
  });
  if (error) {
    console.warn('complete_idempotency_key failed:', error.message);
  }
}
