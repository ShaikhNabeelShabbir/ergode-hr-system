import { apiRequest } from '@/services/apiClient';
import type { InterviewQuestion } from '@/types/database';

/** Lists saved role-specific interview questions for an application. */
export async function listInterviewQuestions(applicationId: string): Promise<InterviewQuestion[]> {
  const env = await apiRequest<InterviewQuestion[]>(
    `/applications/${applicationId}/interview-questions`,
    { method: 'GET' },
  );
  return env.data ?? [];
}

/** Generates tailored interview questions via OpenRouter backend (with Idempotency-Key). */
export async function generateInterviewQuestions(
  applicationId: string,
): Promise<InterviewQuestion[]> {
  const env = await apiRequest<InterviewQuestion[]>(
    `/applications/${applicationId}/interview-questions`,
    {
      method: 'POST',
      body: {},
      idempotencyKey: `iq-${applicationId}-${crypto.randomUUID()}`,
    },
  );
  return env.data ?? [];
}

export async function deleteInterviewQuestion(
  applicationId: string,
  questionId: string,
): Promise<void> {
  await apiRequest<void>(
    `/applications/${applicationId}/interview-questions/${questionId}`,
    { method: 'DELETE' },
  );
}
