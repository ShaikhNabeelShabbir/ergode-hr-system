import { ResponseError } from './auth.ts';

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-4o-mini';
const REQUEST_TIMEOUT_MS = 45000;

export interface OpenRouterCallResult {
  content: string;
  model: string;
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

// Calls OpenRouter using backend-only secrets (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`).
// Includes strict JSON response formatting, request timeout, and 1 retry for transient 429/5xx.
export async function callOpenRouterJson(
  systemPrompt: string,
  userPrompt: string,
): Promise<OpenRouterCallResult> {
  const apiKey = Deno.env.get('OPENROUTER_API_KEY');
  if (!apiKey) {
    throw new ResponseError(
      'AI screening is not configured yet (OPENROUTER_API_KEY secret is missing in Supabase Edge Functions).',
      503,
    );
  }

  const model = Deno.env.get('OPENROUTER_MODEL') || DEFAULT_MODEL;
  const siteUrl = Deno.env.get('OPENROUTER_SITE_URL') || 'https://localhost';
  const appName = Deno.env.get('OPENROUTER_APP_NAME') || 'Ergode Talent HR Platform';

  const payload = JSON.stringify({
    model,
    temperature: 0.1,
    max_tokens: 2200,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });

  let lastError: Error | null = null;

  // Region: Retry loop (initial attempt + 1 retry on timeout, network blip, 429, or 5xx)
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(OPENROUTER_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': siteUrl,
          'X-Title': appName,
        },
        body: payload,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.status === 429 || response.status >= 500) {
        lastError = new ResponseError(
          'AI service is temporarily busy. Please try again in a moment.',
          502,
        );
        if (attempt === 0) {
          // Exponential backoff with small jitter before single retry
          const backoffMs = 600 + Math.floor(Math.random() * 400);
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        console.error('OpenRouter non-OK response:', response.status, text.slice(0, 300));
        throw new ResponseError(
          'AI screening request failed. Please check the backend OpenRouter configuration and retry.',
          502,
        );
      }

      const data = await response.json();
      const rawContent = data?.choices?.[0]?.message?.content;
      if (typeof rawContent !== 'string' || !rawContent.trim()) {
        throw new ResponseError('AI returned an empty response. Please retry analysis.', 502);
      }

      return {
        content: stripMarkdownFences(rawContent),
        model: typeof data?.model === 'string' ? data.model : model,
      };
    } catch (err) {
      clearTimeout(timeoutId);
      if (err instanceof ResponseError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = new ResponseError('AI screening timed out. Please retry.', 504);
      } else {
        console.error('OpenRouter fetch error:', err instanceof Error ? err.message : String(err));
        lastError = new ResponseError('Network error while contacting AI screening service.', 502);
      }
      if (attempt === 0) continue;
    }
  }

  throw lastError ?? new ResponseError('AI screening failed.', 502);
}
