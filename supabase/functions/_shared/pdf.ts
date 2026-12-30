import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1';
import { ResponseError } from './auth.ts';

const MIN_EXTRACTABLE_CHARS = 40;
const MAX_RESUME_CHARS = 24000;

/**
 * Extracts selectable plain text from a PDF buffer inside Deno Edge Functions.
 * Scanned/image-only or blank PDFs (fewer than 40 readable chars) fail gracefully
 * with HTTP 422 so HR can upload a text-based PDF or enter details manually.
 */
export async function extractPdfText(pdfBytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(pdfBytes);
    const { text } = await extractText(pdf, { mergePages: true });
    const cleaned = (Array.isArray(text) ? text.join('\n\n') : String(text ?? ''))
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length < MIN_EXTRACTABLE_CHARS) {
      throw new ResponseError(
        'Could not extract readable text from this PDF. It may be scanned, image-only, or blank. Please upload a text-based PDF or enter candidate details manually.',
        422,
      );
    }

    return cleaned.length > MAX_RESUME_CHARS ? cleaned.slice(0, MAX_RESUME_CHARS) : cleaned;
  } catch (err) {
    if (err instanceof ResponseError) throw err;
    throw new ResponseError(
      'Unable to parse this PDF file. Please verify it is a valid, unencrypted PDF document.',
      422,
    );
  }
}
