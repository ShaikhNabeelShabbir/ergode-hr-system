# Incremental Build Plan

> **Root Directory:** `/Users/nabeelshaikh/Desktop/ergode-hr-system`
> **Target Effort:** Aligned with the challenge's 4–6 hour core scope, structured into clean, testable vertical slices plus bonus features and submission polish.
>
> **Status:** v1 Core Implemented — Phases 0–7 completed and deployed to Supabase. Phase 9 (end-to-end QA & submission polish) in progress. Optional bonus features deferred post-v1.

---

## 1. Phase Overview

```mermaid
flowchart LR
    P0["P0: Decisions & Alignment"] --> P1["P1: Scaffold & Design Tokens"]
    P1 --> P2["P2: Supabase Schema & Auth"]
    P2 --> P3["P3: Jobs & Skill Weights"]
    P3 --> P4["P4: PDF Upload & Storage"]
    P4 --> P5["P5: Edge Function + OpenRouter"]
    P5 --> P6["P6: Candidate Review & Overrides"]
    P6 --> P7["P7: Search, Filter & Dashboard"]
    P7 --> P8["P8: Bonus Features"]
    P8 --> P9["P9: QA, Deploy & Submission"]
```

---

## 2. Detailed Phases

### Phase 0 — Confirm Requirements & Decisions *(Completed)*
- **Goal:** Lock architecture, design tokens, auth model, OpenRouter model, PDF extraction approach, and core-first scope before generating any source code.
- **Deliverables:** Approved `architecture.md`, `plan.md`, and `design.md`.
- **Exit Criteria:** Confirmed by user — ready for Phase 1.

---

### Phase 1 — Project Scaffold & Design System Foundation *(Completed)*
- **Goal:** Initialize React + TypeScript + Tailwind + shadcn/ui + Lucide icons directly in `ergode-hr-system/` with the Apple-minimalistic design tokens and app shell.
- **Deliverables:**
  - `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`, `vercel.json`, `.env.example`, `.gitignore`
  - `src/index.css` with centralized **Light & Dark** CSS custom properties from `design.md`
  - `src/hooks/useTheme.tsx` + `src/components/shared/ThemeToggle.tsx` (Light / Dark / System with `localStorage` persistence)
  - Core `src/components/ui/*` primitives configured via `components.json`
  - `src/components/layout/{AppShell,SidebarNav,PageHeader,AuthGuard}.tsx` (fixed left sidebar on desktop, mobile drawer sheet below `lg`)
  - `src/components/shared/{EmptyState,ErrorBanner,StatusBadge,MatchRing,AiNoticeBanner,ConfirmDialog}.tsx`
  - Placeholder routes in `src/App.tsx` so navigation is verifiable immediately
  - **Error Handling & Security UI:** React `ErrorBoundary`, non-rejecting prompt-injection warning banner, magic-byte PDF check, safe redirect sanitizer, and consistent success/warning/error toasts.
  - **Verification:** `npm run build` passes cleanly; `node --test tests/security.test.mjs` passes **8/8**; responsive shell matches `design.md` across mobile, tablet, and desktop in Light, Dark, and System modes.

---

### Phase 2 — Supabase Database, Storage, RLS & HR Auth (Sign In + Public Sign Up) *(Completed)*
- **Goal:** Stand up persistent backend schema, shared-workspace RLS policies, private resume bucket, and working HR authentication with self-signup so reviewers can create accounts.
- **Deliverables:**
  - `supabase/config.toml`
  - `supabase/migrations/0001_initial_schema.sql` (all tables, constraints, indexes, `updated_at` triggers)
  - `supabase/migrations/0002_rls_and_storage.sql` (shared-workspace RLS for `authenticated` users + private `resumes` bucket; deny all `anon` access)
  - `supabase/migrations/0003_auth_profile_trigger.sql`
  - `src/types/database.ts` & `src/types/domain.ts`
  - `src/lib/supabase.ts` & `src/hooks/useAuth.tsx`
  - `src/pages/LoginPage.tsx` (clean Sign In / Sign Up tabs + inline validation + safe errors + theme toggle)
- **Verification:**
  - Unauthenticated requests to any protected route redirect to `/login`.
  - Unauthenticated Postgres/Storage queries are denied by RLS.
  - Newly registered HR users land on the shared workspace Dashboard and see the same jobs/candidates as other HR users.

---

### Phase 3 — Job Openings Management (PRD #2) *(Completed)*
- **Goal:** Enable HR users to create, view, edit, and manage job openings with required/preferred skills, minimum experience, and configurable match weights.
- **Deliverables:**
  - `src/lib/validators.ts` (Zod schemas for jobs & skills)
  - `src/services/jobsService.ts` & `src/hooks/useJobs.ts`
  - `src/components/jobs/{JobCard,JobFormDialog}.tsx`
  - `src/pages/JobsPage.tsx` & `src/pages/JobDetailPage.tsx`
- **Verification:** HR can create a job with required & preferred skills, edit it, change status (`open` / `paused` / `closed`), and persist changes across page reload.

---

### Phase 4 — Private PDF Resume Upload & Duplicate Hashing (PRD #3 + Bonus prep) *(Completed)*
- **Goal:** Validate, hash, upload PDF resumes securely to private Supabase Storage, and link them to a job opening as a pending application.
- **Deliverables:**
  - `src/lib/fileHash.ts` (SHA-256 via Web Crypto API)
  - `src/services/resumesService.ts` & `src/services/applicationsService.ts`
  - `src/components/candidates/ResumeUploadDialog.tsx` (drag-and-drop, PDF/size validation, job picker, upload progress)
  - `src/components/review/PdfPreviewPane.tsx` (renders PDF via short-lived signed URL)
- **Verification:**
  - Uploading a non-PDF or oversized file shows a friendly validation error.
  - Uploading a valid PDF stores it in the private `resumes` bucket, inserts `candidates` + `applications` (`processing_status = 'pending'`), and previews it via signed URL.

---

### Phase 5 — Supabase Edge Function & OpenRouter AI Screening (PRD #4, #5, #8) *(Completed & Deployed)*
- **Goal:** Implement backend-only LLM extraction using **server-side PDF text extraction** and **OpenRouter (`openai/gpt-4o-mini` default)** — zero API keys in the frontend.
- **Deliverables:**
  - `supabase/functions/_shared/{cors,auth,openrouter,prompts,schemas,pdf,scoring}.ts`
  - `supabase/functions/screen-resume/index.ts`
  - `src/lib/scoring.ts` & `src/services/aiService.ts`
  - Wire upload dialog → `screen-resume` invocation + Retry button when `processing_status = 'failed'`
- **Verification:**
  - Real test with synthetic PDFs extracts name, contact info, experience, work history, and skills.
  - Every `matched` / `partial` skill includes a verbatim quote from the resume; missing requirements are explicitly listed.
  - Evaluation summary is concise, readable, factual, and free of automatic hire/reject language.
  - Client network tab confirms **no direct calls to OpenRouter** and **no API keys** in the bundle.

---

### Phase 6 — Candidate Profile, Evidence View & Human Overrides (PRD #6 + Acceptance Checklist) *(Completed)*
- **Goal:** Build the signature split-view candidate review workspace allowing HR to verify, correct, override, and track decisions manually.
- **Deliverables:**
  - `src/hooks/useCandidateDetail.ts`
  - `src/components/review/{ProfileSummaryCard,SkillMatchList,EvaluationSummary,StatusControl,AuditHistory}.tsx`
  - `src/pages/CandidateDetailPage.tsx` (split pane: structured profile/evidence on left, toggleable PDF preview on right)
  - Immediate recalculation of deterministic `match_percentage` when a skill match is overridden or weights change
  - Clear visual distinction between `AI-Suggested` and `Human-Verified` entries
- **Verification:**
  - Editing extracted name/email/experience/skills persists and logs an `audit_events` row.
  - Overriding a skill from `missing` → `matched` updates `source = 'human'` and recalculates match percentage cleanly.
  - Changing application status is strictly manual and never triggered by AI score.

---

### Phase 7 — Dashboard, Search & Filtering (PRD #1, #7) *(Completed)*
- **Goal:** Make candidate triage fast and calm across multiple jobs, skills, and statuses.
- **Deliverables:**
  - `src/components/candidates/{CandidateFilters,CandidateTable}.tsx`
  - `src/pages/CandidatesPage.tsx` (URL-synced search, job, skill multi-select, status filters)
  - `src/pages/DashboardPage.tsx` (concise KPI cards, open jobs snapshot, recent applications, quick "Upload Resume" action, human-review reminder)
- **Verification:**
  - Filtering by job, skill, status, and keyword returns accurate persisted results and survives refresh via query params.
  - Empty filter state shows a clear reset action.

---

### Phase 8 — Bonus Features *(Implemented)*
- **Delivered all 4 PRD Bonus Features:**
  1. **Role-Specific Interview Questions:** `0006_bonus_interview_questions.sql`, `GET|POST|DELETE /v1/applications/:id/interview-questions`, `interviewService.ts`, `useInterviewQuestions.ts`, and `InterviewQuestions.tsx` (rate-limited, `Idempotency-Key` safe, neutral fair prompts).
  2. **Likely Duplicate Resume Detection:** `_shared/duplicates.ts` (SHA-256 hash + normalized email + normalized full name) wired into `screeningService.ts`, plus non-blocking `DuplicateAlert.tsx` banner & `CandidateTable` amber badge.
  3. **Manual Corrections:** Already live in core Phase 6 (`Human Verified` + `Human Override`).
  4. **Transparent Configurable Skills-Match %:** `SkillWeightEditor.tsx` on `JobDetailPage.tsx` with live Required/Preferred slider (`updateJobWeights()` recalculating all applicants deterministically) + `PATCH /v1/jobs/:id` weight validation (`sum === 100`).

---

### Phase 9 — Synthetic Seed Data, Security Hardening, QA & Deployment *(Completed)*
- **Completed:**
  - `sample-data/resumes/alex-rivera-frontend.pdf` (synthetic text-based resume, zero real PII)
  - Security hardening migration `0004_security_hardening.sql` applied live in Supabase (role-lock trigger, immutable `audit_events`, `security_events`, distributed `rate_limits` + `check_rate_limit()` RPC, PDF extension enforcement, `prompt_injection_flagged` columns)
  - Backend AI/PDF hardening (`promptInjection.ts`, magic-byte `%PDF-` + active-token + page-limit checks, `.strict()` bounded Zod schemas, strict CORS allowlist, 4 KB body cap, concurrency lock `409`, jittered backoff retry)
  - Frontend hardening (`ErrorBoundary.tsx`, CSP + security headers in `vercel.json`, client magic-byte check, `sanitizeRedirectPath()`, prompt-injection review banner, consistent auth/action/error toasts)
  - Automated security test suite (`tests/security.test.mjs`, **8/8 PASS**) + live adversarial prompt-injection PDF verification (`prompt_injection_flagged=true`, `match=0%`, zero leaks)
  - Shared-workspace HR attribution (`AttributionBadge`: `Created by` / `Uploaded by`) and inline job status switcher (`JobStatusSelect`: `Open` / `Paused` / `Closed`)
  - Versioned `/api/v1` REST API Edge Function (`supabase/functions/api/`) with OpenAPI 3.1 spec (`openapi.yaml`), standardized envelopes, pagination, allowlisted sorting, multi-layer rate limiting (`RateLimit-*` / `Retry-After`), and atomic `Idempotency-Key` support (`0005_api_idempotency.sql`)
  - Live deployment verified on `https://ergode-hr-system.vercel.app`
- **Remaining:**
  - Capture screenshots / short screen-recording and add Git repo URL to `README.md` for final submission

---

## 3. PRD Requirement → Phase Traceability

| PRD Item | Phase |
| --- | --- |
| **FR1:** HR login and dashboard | P2, P7 |
| **FR2:** Create & manage job openings with required skills and experience | P3 |
| **FR3:** Allow PDF resume uploads | P4 |
| **FR4:** Extract candidate details (name, contact, experience, skills) | P5 |
| **FR5:** Compare extracted skills; show matched & missing skills | P5, P6 |
| **FR6:** Display candidate profiles & application status | P6, P7 |
| **FR7:** Search & filtering by job, skills, and status | P7 |
| **FR8:** Readable evaluation summary with evidence from resume | P5, P6 |
| **Bonus 1:** Role-specific interview questions | P8 |
| **Bonus 2:** Detect likely duplicate resumes | P4, P5, P8 |
| **Bonus 3:** Correct extracted info & matching results | P6 |
| **Bonus 4:** Transparent, configurable skills-match percentage | P3, P5, P6, P8 |
| **Check:** Authorized-only access to candidate data | P2, P4, P5 |
| **Check:** Decision support only (no auto-reject / auto-rank) | All phases |

---

## 4. Test Matrix (Run Before Submission)

| Journey / Edge Case | Expected Result |
| --- | --- |
| Unauthenticated visit to `/`, `/jobs`, `/candidates` | Redirected to `/login`; API returns unauthorized. |
| Create job with required & preferred skills | Job appears immediately and persists after reload. |
| Upload valid text-based PDF | Stored privately, extracted accurately, quotes match PDF text, match % matches formula. |
| Upload duplicate PDF (same file or same email) | Non-blocking duplicate warning links to existing application. |
| Upload non-PDF or >10 MB file | Rejected cleanly before upload with inline message. |
| Upload image-only / blank PDF | Fails gracefully with helpful error; no crash or hang. |
| OpenRouter timeout / bad key simulation | Status marked `failed`; Retry button re-runs screening cleanly. |
| Edit extracted candidate field & override a skill | Persists across reload, flips badge to `Human-Verified`, logs audit event, updates match %. |
| Change skill weight sliders | Match % recalculates transparently with updated breakdown tooltip. |
| Filter by job + skill + status + search | Accurate results; clearing filters restores full list. |
| Generate interview questions | Produces grounded questions targeting matched skills & gaps; persists on reload. |
| Bundle secret audit | `grep` / DevTools confirms zero OpenRouter or service role keys in `dist/`. |

---

## 5. Submission Checklist (From PRD)

- [ ] Live application URL (Vercel) — or verified local run instructions
- [ ] Git repository URL with clean source code (no secrets committed)
- [ ] `README.md` with prerequisites, setup, env vars, database setup, and run instructions
- [ ] Screenshots or short screen-recording demonstrating main workflows
- [ ] List of AI tools used and brief description of how they were used
- [ ] Architecture overview & database schema (`architecture.md` + summary in README)
- [ ] Known limitations, incomplete features, and assumptions clearly documented
- [ ] Synthetic data only verified across seed files and screenshots
- [ ] Main user journeys tested end-to-end

---

## 6. Confirmed Scope Decisions

All decisions are finalized (see `architecture.md` Section 10):
- **Core v1 first:** Phases 1–7 + Phase 9 (QA, deployment, README & submission package).
- **Stack:** Vite + React + TypeScript + Tailwind CSS + React Router + shadcn/ui + Lucide React.
- **Theme & Responsiveness:** Light / Dark / System theme support + responsive left sidebar across all screen sizes.
- **Backend & LLM:** Supabase Postgres/Auth/Storage (shared workspace, self-signup enabled) + Edge Functions with server-side PDF extraction calling OpenRouter (`openai/gpt-4o-mini` default).
- **Bonus features:** Deferred to post-v1 (manual review/correction remains in core Phase 6).
