import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

export interface DuplicateCheckResult {
  duplicateOfApplicationId: string | null;
  reason: string | null;
}

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

function normalizeName(name: string | null | undefined): string {
  return (name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Non-blocking duplicate resume detector.
 * Checks (in priority order):
 *   1. Exact SHA-256 PDF file hash match
 *   2. Normalized candidate email address match
 *   3. Exact normalized full name match (when length >= 5)
 * Never auto-rejects or deletes records — flags for human review only.
 */
export async function detectLikelyDuplicate(
  adminClient: SupabaseClient,
  params: {
    applicationId: string;
    resumeSha256: string;
    email: string | null;
    fullName: string | null;
  },
): Promise<DuplicateCheckResult> {
  // 1. Exact SHA-256 PDF fingerprint match
  const { data: hashHit } = await adminClient
    .from('applications')
    .select('id')
    .eq('resume_sha256', params.resumeSha256)
    .neq('id', params.applicationId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (hashHit?.id) {
    return {
      duplicateOfApplicationId: hashHit.id,
      reason: 'Exact PDF file match (identical SHA-256 fingerprint)',
    };
  }

  // 2. Normalized email match across existing applications
  const normEmail = normalizeEmail(params.email);
  if (normEmail && normEmail.includes('@')) {
    const { data: emailHits } = await adminClient
      .from('applications')
      .select('id, candidates!inner(email)')
      .neq('id', params.applicationId)
      .ilike('candidates.email', normEmail)
      .order('created_at', { ascending: true })
      .limit(1);

    if (emailHits && emailHits.length > 0) {
      return {
        duplicateOfApplicationId: emailHits[0].id,
        reason: `Matching email address (${normEmail})`,
      };
    }
  }

  // 3. Normalized full name match (when sufficiently specific)
  const normName = normalizeName(params.fullName);
  if (normName.length >= 5 && normName.includes(' ')) {
    const { data: nameHits } = await adminClient
      .from('applications')
      .select('id, candidates!inner(full_name)')
      .neq('id', params.applicationId)
      .ilike('candidates.full_name', normName)
      .order('created_at', { ascending: true })
      .limit(1);

    if (nameHits && nameHits.length > 0) {
      return {
        duplicateOfApplicationId: nameHits[0].id,
        reason: `Matching candidate name (${params.fullName?.trim()})`,
      };
    }
  }

  return { duplicateOfApplicationId: null, reason: null };
}
