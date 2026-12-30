import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1';
import { ResponseError } from './auth.ts';

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB hard server-side cap
export const MAX_PDF_PAGES = 20;
const MIN_EXTRACTABLE_CHARS = 40;
const MAX_RESUME_CHARS = 24000;

// PDF magic bytes: "%PDF-" (0x25 0x50 0x44 0x46 0x2D)
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

// Dangerous active PDF dictionary tokens that can execute scripts or launch apps
const DANGEROUS_PDF_TOKENS: { token: string; regex: RegExp }[] = [
  { token: '/JavaScript', regex: /\/JavaScript\b/ },
  { token: '/JS', regex: /\/JS[\s(<[]/ },
  { token: '/Launch', regex: /\/Launch\b/ },
  { token: '/OpenAction', regex: /\/OpenAction\b/ },
  { token: '/AA', regex: /\/AA[\s<</]/ },
  { token: '/EmbeddedFile', regex: /\/EmbeddedFile\b/ },
];

export interface PdfInspectionResult {
  valid: boolean;
  reason?: string;
  dangerousToken?: string;
}

/**
 * Validates raw PDF bytes before parsing: enforces size cap, verifies `%PDF-`
 * magic signature (defeats MIME/extension spoofing), and rejects active scripts.
 */
export function inspectPdfBytes(pdfBytes: Uint8Array): PdfInspectionResult {
  if (pdfBytes.byteLength === 0) {
    return { valid: false, reason: 'The uploaded PDF file is empty.' };
  }
  if (pdfBytes.byteLength > MAX_PDF_BYTES) {
    return { valid: false, reason: 'PDF exceeds the 10 MB maximum allowed file size.' };
  }
  if (pdfBytes.byteLength < PDF_MAGIC.length) {
    return { valid: false, reason: 'File is too small to be a valid PDF document.' };
  }
  for (let i = 0; i < PDF_MAGIC.length; i++) {
    if (pdfBytes[i] !== PDF_MAGIC[i]) {
      return {
        valid: false,
        reason: 'Invalid file signature. Only genuine PDF documents are accepted.',
      };
    }
  }

  // Scan PDF structure bytes (latin1 preserves raw ASCII PDF dictionary names)
  const rawAscii = new TextDecoder('latin1').decode(pdfBytes);
  for (const { token, regex } of DANGEROUS_PDF_TOKENS) {
    if (regex.test(rawAscii)) {
      return {
        valid: false,
        dangerousToken: token,
        reason:
          'This PDF contains unsupported active content (such as embedded scripts or auto-actions) and was blocked for security.',
      };
    }
  }

  return { valid: true };
}

/** Rejects unsafe storage paths (path traversal, null bytes, leading slash, non-PDF). */
export function isSafeResumeStoragePath(path: string): boolean {
  if (!path || typeof path !== 'string' || path.length > 512) return false;
  if (path.startsWith('/') || path.includes('..') || path.includes('\\') || path.includes('\0')) {
    return false;
  }
  return path.toLowerCase().endsWith('.pdf');
}

/**
 * Extracts selectable plain text from a verified PDF buffer inside Deno Edge Functions.
 * Enforces page limit and rejects encrypted, corrupted, or scanned/image-only PDFs.
 */
export async function extractPdfText(pdfBytes: Uint8Array): Promise<string> {
  const inspection = inspectPdfBytes(pdfBytes);
  if (!inspection.valid) {
    throw new ResponseError(inspection.reason ?? 'Invalid PDF document.', 422);
  }

  try {
    const pdf = await getDocumentProxy(pdfBytes);

    if (typeof pdf.numPages === 'number' && pdf.numPages > MAX_PDF_PAGES) {
      throw new ResponseError(
        `This PDF has ${pdf.numPages} pages. Please upload a concise resume (maximum ${MAX_PDF_PAGES} pages).`,
        422,
      );
    }

    const { text } = await extractText(pdf, { mergePages: true });
    const cleaned = (Array.isArray(text) ? text.join('\n\n') : String(text ?? ''))
      .replace(/\0/g, '')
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
    const msg = err instanceof Error ? err.message : '';
    if (/password|encrypt/i.test(msg)) {
      throw new ResponseError(
        'Encrypted or password-protected PDFs are not supported. Please upload an unlocked PDF.',
        422,
      );
    }
    throw new ResponseError(
      'Unable to parse this PDF file. Please verify it is a valid, unencrypted PDF document.',
      422,
    );
  }
}
