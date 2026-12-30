// ---------------------------------------------------------------------------
// Strict Request Validation Schemas for `/api/v1` REST API Endpoints
// Uses `.strict()` and explicit bounds to reject unexpected fields and
// oversized payloads before reaching database or service layers.
// ---------------------------------------------------------------------------
import { z } from 'https://esm.sh/zod@3.24.2';

export const UuidSchema = z.string().uuid('Must be a valid UUID');

export const JobCreateSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    department: z.string().trim().max(80).nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    employment_type: z
      .enum(['full_time', 'part_time', 'contract', 'internship'])
      .default('full_time'),
    min_experience_years: z.number().min(0).max(50).default(0),
    description: z.string().trim().min(10).max(5000),
    status: z.enum(['open', 'paused', 'closed']).default('open'),
    skills: z
      .array(
        z
          .object({
            skill_name: z.string().trim().min(1).max(80),
            priority: z.enum(['required', 'preferred']).default('required'),
            weight: z.number().positive().max(10).default(1),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();

export const JobPatchSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    department: z.string().trim().max(80).nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    employment_type: z.enum(['full_time', 'part_time', 'contract', 'internship']).optional(),
    min_experience_years: z.number().min(0).max(50).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    status: z.enum(['open', 'paused', 'closed']).optional(),
    required_weight: z.number().int().min(0).max(100).optional(),
    preferred_weight: z.number().int().min(0).max(100).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided.')
  .refine(
    (v) =>
      v.required_weight === undefined ||
      v.preferred_weight === undefined ||
      v.required_weight + v.preferred_weight === 100,
    'required_weight and preferred_weight must sum to 100.',
  );

export const CandidatePatchSchema = z
  .object({
    full_name: z.string().trim().max(160).nullable().optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    phone: z.string().trim().max(60).nullable().optional(),
    location: z.string().trim().max(160).nullable().optional(),
    years_experience: z.number().min(0).max(80).nullable().optional(),
    current_title: z.string().trim().max(160).nullable().optional(),
    education_summary: z.string().trim().max(600).nullable().optional(),
    extracted_skills: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided.');

export const ApplicationPatchSchema = z
  .object({
    status: z
      .enum(['new', 'in_review', 'interview', 'shortlisted', 'on_hold', 'not_proceeding'])
      .optional(),
    hr_notes: z.string().max(4000).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'At least one field must be provided.');

export const SkillMatchPatchSchema = z
  .object({
    status: z.enum(['matched', 'partial', 'missing']),
    hr_note: z.string().max(1000).nullable().optional(),
  })
  .strict();
