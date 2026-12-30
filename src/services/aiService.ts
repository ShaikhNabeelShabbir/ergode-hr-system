import { supabase } from '@/lib/supabase';

export interface ScreenResumeResult {
  application_id: string;
  processing_status: 'completed';
  match_percentage: number | null;
  model: string;
}

export async function invokeScreenResume(applicationId: string): Promise<ScreenResumeResult> {
  const { data, error } = await supabase.functions.invoke<{
    data: ScreenResumeResult | null;
    error: string | null;
  }>('screen-resume', {
    body: { application_id: applicationId },
  });

  if (error) {
    // Extract friendly error message from Edge Function JSON body when available
    let message = error.message;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = await context.json();
        if (body?.error && typeof body.error === 'string') {
          message = body.error;
        }
      } catch {
        // Keep default message
      }
    }
    throw new Error(message || 'AI resume screening failed. Please retry.');
  }

  if (data?.error || !data?.data) {
    throw new Error(data?.error ?? 'AI resume screening returned no result.');
  }

  return data.data;
}
