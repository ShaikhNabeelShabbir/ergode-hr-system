import { apiRequest } from '@/services/apiClient';

export interface ScreenResumeResult {
  application_id: string;
  processing_status: 'completed';
  match_percentage: number | null;
  model: string;
  prompt_injection_flagged?: boolean;
}

/**
 * Triggers AI resume screening via the versioned REST endpoint
 * `POST /api/v1/applications/:id/screenings` with an `Idempotency-Key` header
 * to prevent duplicate AI execution on retries or double-clicks.
 */
export async function invokeScreenResume(
  applicationId: string,
  idempotencyKey?: string,
): Promise<ScreenResumeResult> {
  const key = idempotencyKey ?? `screen-${applicationId}-${crypto.randomUUID()}`;
  const envelope = await apiRequest<ScreenResumeResult>(
    `/applications/${applicationId}/screenings`,
    {
      method: 'POST',
      body: {},
      idempotencyKey: key,
    },
  );
  return envelope.data;
}
