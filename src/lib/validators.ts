import { z } from 'zod';

export const MAX_RESUME_BYTES = 10 * 1024 * 1024; // 10 MB

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const signupSchema = z.object({
  full_name: z.string().trim().min(2, 'Please enter your full name.').max(100),
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const jobFormSchema = z.object({
  title: z.string().trim().min(2, 'Job title is required.').max(120),
  department: z.string().trim().max(80).default(''),
  location: z.string().trim().max(120).default(''),
  employment_type: z.enum(['full_time', 'part_time', 'contract', 'internship']).default('full_time'),
  min_experience_years: z.coerce
    .number()
    .min(0, 'Experience cannot be negative.')
    .max(50, 'Please enter a realistic value.'),
  description: z.string().trim().min(10, 'Please add a brief job description (min 10 characters).').max(5000),
  status: z.enum(['open', 'paused', 'closed']).default('open'),
  skills: z
    .array(
      z.object({
        skill_name: z.string().trim().min(1).max(80),
        priority: z.enum(['required', 'preferred']),
      }),
    )
    .min(1, 'Add at least one skill requirement to compare resumes against.')
    .max(50, 'Maximum 50 skills per job opening.'),
});

export const candidateEditSchema = z.object({
  full_name: z.string().trim().max(120),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.string().email().safeParse(v).success, 'Enter a valid email address.'),
  phone: z.string().trim().max(40),
  location: z.string().trim().max(120),
  years_experience: z.union([z.number().min(0).max(80), z.null()]),
  current_title: z.string().trim().max(120),
  education_summary: z.string().trim().max(500),
  extracted_skills: z.array(z.string().trim().min(1).max(80)).max(60),
});

export function validateResumeFile(file: File): string | null {
  const isPdfType = file.type === 'application/pdf';
  const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
  if (!isPdfType && !isPdfExt) {
    return 'Only PDF resumes are supported (.pdf).';
  }
  if (file.size === 0) {
    return 'The selected PDF file appears to be empty.';
  }
  if (file.size > MAX_RESUME_BYTES) {
    return 'File exceeds the 10 MB maximum upload size.';
  }
  return null;
}

/**
 * Verifies the actual PDF magic-byte signature (`%PDF-`) on the client for fast
 * feedback against spoofed extensions. Server-side inspection re-verifies authoritatively.
 */
export async function validateResumePdfSignature(file: File): Promise<string | null> {
  const basic = validateResumeFile(file);
  if (basic) return basic;
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const expected = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  if (header.length < 5 || !expected.every((b, idx) => header[idx] === b)) {
    return 'Invalid file signature. Only genuine PDF documents are accepted.';
  }
  return null;
}

/**
 * Sanitizes post-login redirect targets to defeat open-redirect attacks
 * (blocks `//evil.com`, `/\evil.com`, protocols, and control characters/tabs).
 */
export function sanitizeRedirectPath(rawPath: string | undefined): string {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const cleaned = rawPath.trim();
  if (
    !cleaned.startsWith('/') ||
    cleaned.startsWith('//') ||
    cleaned.startsWith('/\\') ||
    /[\u0000-\u001f\u007f\\]/.test(cleaned)
  ) {
    return '/';
  }
  return cleaned;
}
