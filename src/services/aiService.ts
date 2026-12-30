import { supabase } from '@/lib/supabase';

export interface ScreenResumeResult {
  application_id: string;
  processing_status: 'completed';
  match_percentage: number | null;
  model: string;
  prompt_injection_flagged?: boolean;
}

export async function invokeScreenResume(applicationId: string): Promise<ScreenResumeResult> {
  const { data, error } = await supabase.functions.invoke<{
    data: ScreenResumeResult | null;
    error: string | null;
  }>('screen-resume', {
    body: { application_id: applicationId },
  });

  if (error) {
    let statusCode = 0;
    let message = error.message;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      statusCode = context.status ?? 0;
      try {
        const body = await context.json();
        if (body?.error && typeof body.error === 'string') {
          message = body.error;
        }
      } catch {
        // Keep default message
      }
    }
    if (statusCode === 429) {
      throw new Error(
        message || 'Too many screening requests. Please wait a few minutes before retrying.',
      );
    }
    if (statusCode === 401) {
      throw new Error('Your session has expired. Please sign in again.');
    }
    throw new Error(message || 'AI resume screening failed. Please retry.');
  }

  if (data?.error || !data?.data) {
    throw new Error(data?.error ?? 'AI resume screening returned no result.');
  }

  return data.data;
}
