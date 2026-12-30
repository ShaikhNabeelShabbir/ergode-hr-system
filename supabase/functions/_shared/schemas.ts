import { z } from 'https://esm.sh/zod@3.24.2';

// Strict request schema — rejects unexpected fields
export const ScreenResumeRequestSchema = z
  .object({
    application_id: z.string().uuid('Invalid application ID'),
  })
  .strict();

// Bounded schemas guard against oversized/malformed LLM outputs (DoS mitigation)
export const WorkHistoryItemSchema = z.object({
  company: z.string().max(160).nullable().default(null),
  role: z.string().max(160).nullable().default(null),
  dates: z.string().max(80).nullable().default(null),
  highlights: z.array(z.string().max(400)).max(10).default([]),
});

export const SkillMatchItemSchema = z.object({
  skill_name: z.string().min(1).max(120),
  status: z.enum(['matched', 'partial', 'missing']),
  evidence_quote: z.string().max(500).nullable().default(null),
  reasoning: z.string().min(1).max(600),
});

export const SummaryEvidenceItemSchema = z.object({
  point: z.string().min(1).max(400),
  quote: z.string().max(500).nullable().default(null),
});

export const ResumeScreeningOutputSchema = z.object({
  candidate: z.object({
    full_name: z.string().max(160).nullable().default(null),
    email: z.string().max(254).nullable().default(null),
    phone: z.string().max(60).nullable().default(null),
    location: z.string().max(160).nullable().default(null),
    years_experience: z.number().min(0).max(80).nullable().default(null),
    current_title: z.string().max(160).nullable().default(null),
    education_summary: z.string().max(600).nullable().default(null),
    work_history: z.array(WorkHistoryItemSchema).max(20).default([]),
    extracted_skills: z.array(z.string().max(80)).max(60).default([]),
  }),
  skill_matches: z.array(SkillMatchItemSchema).max(50).default([]),
  evaluation_summary: z.string().min(1).max(2000),
  summary_evidence: z.array(SummaryEvidenceItemSchema).max(10).default([]),
});

export type ResumeScreeningOutput = z.infer<typeof ResumeScreeningOutputSchema>;
