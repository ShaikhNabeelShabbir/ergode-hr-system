import { z } from 'https://esm.sh/zod@3.24.2';

export const ScreenResumeRequestSchema = z.object({
  application_id: z.string().uuid('Invalid application ID'),
});

export const WorkHistoryItemSchema = z.object({
  company: z.string().nullable().default(null),
  role: z.string().nullable().default(null),
  dates: z.string().nullable().default(null),
  highlights: z.array(z.string()).default([]),
});

export const SkillMatchItemSchema = z.object({
  skill_name: z.string().min(1),
  status: z.enum(['matched', 'partial', 'missing']),
  evidence_quote: z.string().nullable().default(null),
  reasoning: z.string().min(1),
});

export const SummaryEvidenceItemSchema = z.object({
  point: z.string().min(1),
  quote: z.string().nullable().default(null),
});

export const ResumeScreeningOutputSchema = z.object({
  candidate: z.object({
    full_name: z.string().nullable().default(null),
    email: z.string().nullable().default(null),
    phone: z.string().nullable().default(null),
    location: z.string().nullable().default(null),
    years_experience: z.number().min(0).max(80).nullable().default(null),
    current_title: z.string().nullable().default(null),
    education_summary: z.string().nullable().default(null),
    work_history: z.array(WorkHistoryItemSchema).default([]),
    extracted_skills: z.array(z.string()).default([]),
  }),
  skill_matches: z.array(SkillMatchItemSchema).default([]),
  evaluation_summary: z.string().min(1),
  summary_evidence: z.array(SummaryEvidenceItemSchema).default([]),
});

export type ResumeScreeningOutput = z.infer<typeof ResumeScreeningOutputSchema>;
