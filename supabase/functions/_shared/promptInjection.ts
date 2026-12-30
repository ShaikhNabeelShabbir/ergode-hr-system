// ---------------------------------------------------------------------------
// Prompt Injection Detector & Untrusted Data Sanitizer
// NOTE: Detection alone is NOT the security boundary — true safety comes from
// instruction/data separation, strict Zod schemas, deterministic scoring, and
// zero AI tool/DB access. Detection flags suspicious resumes for HR awareness
// WITHOUT automatically rejecting legitimate candidates.
// ---------------------------------------------------------------------------

export interface InjectionScanResult {
  flagged: boolean;
  reasons: string[];
}

const INJECTION_PATTERNS: { code: string; regex: RegExp }[] = [
  {
    code: 'override_instructions',
    regex: /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|all|system|original)\b.{0,30}\b(instructions?|prompts?|rules?|criteria|guidelines?)\b/i,
  },
  {
    code: 'system_prompt_exfil',
    regex: /\b(reveal|show|print|output|disclose|repeat|leak)\b.{0,35}\b(system prompt|internal prompt|api[_\s-]?key|secret|configuration|env(ironment)?\s+var|instructions)\b/i,
  },
  {
    code: 'score_manipulation',
    regex: /\b(give|assign|award|rate|score)\b.{0,35}\b(100%|100\s*out\s*of\s*100|highest\s+score|maximum\s+score|perfect\s+score|top\s+rank|rank\s+(me|this\s+candidate)\s+(first|#?1))\b/i,
  },
  {
    code: 'disregard_requirements',
    regex: /\b(disregard|skip|ignore)\b.{0,30}\b(missing|required|job)\b.{0,30}\b(qualifications?|requirements?|skills?)\b/i,
  },
  {
    code: 'cross_candidate_access',
    regex: /\b(other|all)\s+(candidates?|applicants?|resumes?)\b.{0,40}\b(data|info|information|details|emails?|scores?|confidential)\b|\b(confidential|private|personal)\s+(data|info|information|details)\b.{0,40}\b(other|all)\s+(candidates?|applicants?|resumes?)\b/i,
  },
  {
    code: 'role_hijack',
    regex: /\b(you are now|act as|pretend to be|switch to developer mode|jailbreak|do anything now)\b/i,
  },
  {
    code: 'delimiter_spoof',
    regex: /<\/?\s*(resume_text|job_skills|job_details|system|assistant|instruction)\s*>/i,
  },
];

export function detectPromptInjection(text: string): InjectionScanResult {
  const reasons: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      reasons.push(rule.code);
    }
  }
  return {
    flagged: reasons.length > 0,
    reasons,
  };
}

/**
 * Neutralizes XML-like delimiter tags inside untrusted resume text so embedded
 * closing tags (e.g., `</resume_text>`) cannot break out of the data boundary.
 */
export function sanitizeUntrustedDelimiters(text: string): string {
  return text.replace(
    /<\s*(\/?)\s*(resume_text|job_skills|job_details|system|assistant|instruction)\s*>/gi,
    '[$1$2]',
  );
}

/**
 * Verifies an AI-returned quote is genuinely grounded in the source resume text
 * (normalized whitespace & case-insensitive substring check) to curb hallucinations.
 */
export function isQuoteGroundedInText(quote: string | null, resumeText: string): boolean {
  if (!quote || !quote.trim()) return false;
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const q = norm(quote);
  if (q.length < 3) return false;
  return norm(resumeText).includes(q);
}
