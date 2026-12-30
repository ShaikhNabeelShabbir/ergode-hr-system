# Ergode Talent — AI-Powered Resume Screening & Recruitment Platform

A human-in-the-loop recruitment workspace that helps HR teams manage job openings, upload PDF resumes securely, extract structured candidate details, compare skills against job requirements with verbatim resume evidence, and review readable evaluation summaries.

> **Decision Support Only:** This platform never automatically rejects, hires, or assigns final hiring rankings. Every AI output is clearly labeled as a suggestion backed by source quotes and can be edited or overridden by HR reviewers.

---

## Core Features Implemented (PRD Functional Requirements)

1. **HR Authentication & Dashboard:** Public self-signup & sign-in (`/login`) into a shared HR workspace with RLS protection, KPI overview, recent applications, and open roles snapshot.
2. **Job Opening Management:** Create, edit, search, and delete job openings with required & preferred skill tags, experience requirements, and status (`open` / `paused` / `closed`).
3. **Private PDF Resume Uploads:** Drag-and-drop PDF validation (`.pdf`, max 10 MB), SHA-256 fingerprinting, private Supabase Storage bucket (`resumes`), and preview via short-lived signed URLs.
4. **Structured Detail Extraction:** Server-side PDF text extraction (`unpdf`) inside the `screen-resume` Supabase Edge Function calling **OpenRouter** (`openai/gpt-4o-mini` default) with strict Zod output validation.
5. **Skill Comparison & Transparent Alignment %:** Shows `matched`, `partial`, and `missing` requirements with verbatim resume quotes and a deterministic weighted formula (never invented by the LLM).
6. **Candidate Profiles & Manual Status Tracking:** Full split-view review workspace (tabbed on mobile/tablet) with editable extracted fields (`Human Verified`), manual skill overrides (`Human Override`), manual status pipeline (`New` → `In Review` → `Interview` → `Shortlisted` → `On Hold` → `Not Proceeding`), private HR notes, and chronological audit timeline.
7. **Search & Filtering:** URL-synced search and filters by job opening, extracted/required skill, and application status.
8. **Evidence-Backed Evaluation Summary:** Readable, neutral candidate summary paired with exact supporting quotes from the resume PDF.

*Bonus Features Implemented:*
1. **Role-Specific Interview Questions** — `Interview Questions` tab on Candidate Detail generates 6–8 fair, job-relevant prompts (`technical`, `experience`, `gap_probe`, `behavioral`) via `POST /api/v1/applications/:id/interview-questions`.
2. **Likely Duplicate Resume Detection** — non-blocking `DuplicateAlert` banner & badge powered by exact SHA-256 hash + normalized email/name matching (`_shared/duplicates.ts`).
3. **Manual Review & Corrections** — inline edit of extracted candidate fields (`Human Verified`) & skill match overrides (`Human Override`) with immutable audit trail.
4. **Transparent Configurable Skills-Match %** — live `SkillWeightEditor` slider on Job Detail recalculating deterministic match percentages across all applicants.

*Additional Polish:* Shared-workspace HR attribution markers (`Created by` / `Uploaded by` with `"You"` indicator and tooltip details), inline job status switching (`Open` / `Paused` / `Closed`) without opening the edit dialog, Light / Dark / System theme toggle (persisted, zero flash on load), layout-matched skeleton loaders on every route, `React.lazy` code-splitting, and full responsiveness from `360px` mobile to desktop.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui (Radix UI), Lucide React, TanStack Query, Zod
- **Backend & Database:** Supabase (PostgreSQL + Auth + Private Storage + Row-Level Security)
- **Serverless AI Pipeline:** Supabase Edge Function (`screen-resume`, Deno) calling **OpenRouter** (`openai/gpt-4o-mini` default) — **zero API keys in the frontend bundle**
- **Hosting:** Vercel (`vercel.json` SPA rewrites)

---

## Architecture & Database Overview

```text
React + TS SPA (Vercel)
  ├── Supabase Auth (JWT) ────────────► Shared HR Workspace (RLS denies anon)
  ├── Supabase Postgres ──────────────► Jobs, Skills, Candidates, Applications, Matches, Audit
  ├── Supabase Storage (private) ─────► PDF Resumes (signed URL preview only)
  └── Supabase Edge Function ─────────► unpdf text extraction → OpenRouter → Zod → Postgres
```

### Database Tables (`supabase/migrations/0001_initial_schema.sql`)
- **`profiles`** — extends `auth.users` (auto-populated by signup trigger `0003`)
- **`jobs`** — role metadata, status, min experience, default match weights (`75%` required / `25%` preferred)
- **`job_skills`** — normalized required & preferred skills per job
- **`candidates`** — extracted contact details, experience, education, work history, skills, and `is_human_verified` flag
- **`applications`** — links candidate + job + private PDF storage path + SHA-256 hash + AI summary/evidence + deterministic `match_percentage` + manual `status`
- **`skill_matches`** — per-requirement match (`matched` / `partial` / `missing`), verbatim `evidence_quote`, reasoning, `source` (`ai` / `human`), and optional `hr_note`
- **`audit_events`** — immutable timeline of uploads, AI runs, profile corrections, skill overrides, and status changes

For the exact folder/file map and security model, see [`architecture.md`](./architecture.md).

---

## Prerequisites

- **Node.js** 18+ and npm
- **Supabase** project (cloud or local via Supabase CLI)
- **OpenRouter API Key** (stored strictly as a Supabase Edge Function secret)

---

## Setup & Run Instructions

### 1. Local Frontend Setup

```bash
npm install
```

Add your **public** Supabase credentials to `.env` (gitignored; template in `.env.example`):

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-publishable-or-anon-key>
```

*(Note: `VITE_SUPABASE_ANON_KEY` is also supported as a fallback alias.)*

Run locally:

```bash
npm run dev
```

*(For challenge reviewers: in Supabase Dashboard → **Authentication → Providers → Email**, disable **Confirm email** so new HR accounts can sign up and immediately access the shared workspace.)*

### 2. Database & Private Storage Bucket

Execute **[`supabase/setup_all.sql`](./supabase/setup_all.sql)** in the Supabase SQL Editor (or run `supabase db push --linked` with your DB password). It applies:
1. `0001_initial_schema.sql` — tables, constraints, indexes, `updated_at` triggers
2. `0002_rls_and_storage.sql` — shared-workspace RLS policies + private `resumes` bucket (PDF only, max 10 MB)
3. `0003_auth_profile_trigger.sql` — auto-creates `profiles` row on signup
4. `0004_security_hardening.sql` — role-lock trigger on `profiles`, immutable actor-bound `audit_events`, admin-only `security_events`, distributed `rate_limits` + `check_rate_limit()` RPC, `.pdf` storage extension guard, and `prompt_injection_*` columns
5. `0005_api_idempotency.sql` — atomic `idempotency_keys` table + `claim_idempotency_key` / `complete_idempotency_key` RPCs + pagination/sorting indexes
6. `0006_bonus_interview_questions.sql` — `interview_questions` table & shared-workspace RLS for Bonus Feature #1

### 3. Deploy Edge Function & Secrets

```bash
supabase link --project-ref <your-project-ref>
supabase secrets set OPENROUTER_API_KEY=<your-openrouter-api-key>
supabase secrets set OPENROUTER_MODEL=openai/gpt-4o-mini
supabase secrets set "OPENROUTER_APP_NAME=Ergode Talent HR Platform"
supabase functions deploy screen-resume
```

### 4. Deploy Frontend to Vercel

1. Push the repository to GitHub (`.env` is gitignored).
2. Import the repository into Vercel.
3. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Project Settings.
4. Deploy (`vercel.json` handles SPA client-side routing).

---

## Verification & Synthetic Test Data

- **Synthetic resume included:** `sample-data/resumes/alex-rivera-frontend.pdf` (100% fictional candidate data).
- **Build verification:** `npm run build` (`tsc -b && vite build`) passes cleanly in **1.88s** with **0 errors and 0 warnings**.
- **Automated security tests:** `node --test tests/security.test.mjs` passes **8/8** (PDF magic bytes, active PDF token blocking, path traversal, open-redirect bypasses, all 4 prompt-injection attack patterns, clean-resume check, delimiter escaping, quote grounding).
- **Live E2E & security verification:** Verified against Supabase (`yvwewcvinbqdevixyhzk`) and `https://ergode-hr-system.vercel.app`: anonymous RLS blocking, profile role-lock trigger, immutable `audit_events`, revoked `check_rate_limit()` RPC, hidden `rate_limits`/`security_events`, strict CORS (`403` on untrusted origin), spoofed HTML-as-PDF (`422`), oversized/SQLi/extra-field (`413`/`400`), live `screen-resume` Edge Function (`unpdf` + OpenRouter `openai/gpt-4o-mini`), live adversarial prompt-injection PDF (`prompt_injection_flagged=true`, `match_percentage=0%`, zero leaked prompt/keys/other candidate), deterministic scoring (`87.5%` → `93.8%` on manual override), and private signed PDF URL (`HTTP 200`).
- **Secret audit:** Verified zero backend keys (`OPENROUTER_API_KEY`, service role keys) exist in `src/`, `dist/`, `tests/`, or docs.
- **Security hardening:** `vercel.json` sets `Content-Security-Policy` (blocking direct browser calls to `openrouter.ai`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `X-XSS-Protection`; `screen-resume` Edge Function restricts CORS strictly to `https://ergode-hr-system.vercel.app` and local dev (`http://localhost:5173`).

---

## Submission Checklist

- [x] Functional backend/DB/storage with RLS & Edge Function (`screen-resume` deployed & active)
- [x] Complete `README.md`, `architecture.md`, `design.md`, and `plan.md`
- [x] Synthetic data only (`sample-data/resumes/alex-rivera-frontend.pdf`)
- [x] Zero private secrets in frontend code or repository
- [x] Production TypeScript & Vite build verified (`0` errors)
- [x] Live Vercel URL: https://ergode-hr-system.vercel.app
- [x] Git repository URL: https://github.com/ShaikhNabeelShabbir/ergode-hr-system
- [x] Screenshots / screen-recording: [`./screenshots/`](./screenshots/) & [Google Drive Folder (Screenshots + Recording)](https://drive.google.com/drive/folders/1dkcx9S_veQw7HQpi2PzkB8cfIISX0N1U?usp=sharing)

---

## Screenshots & Demo Recording

**Full Screenshots & Screen Recording Folder:** [Google Drive Link](https://drive.google.com/drive/folders/1dkcx9S_veQw7HQpi2PzkB8cfIISX0N1U?usp=sharing)

| Overview Dashboard | Jobs Directory (Inline Status + Creator Attribution) |
| --- | --- |
| ![Overview Dashboard](./screenshots/01-overview-dashboard.png) | ![Jobs Directory](./screenshots/02-jobs-directory.png) |

| Candidates Directory (Search, Filters & Uploader Attribution) | Job Detail (Skills & Empty State) |
| --- | --- |
| ![Candidates Directory](./screenshots/03-candidates-directory.png) | ![Job Detail](./screenshots/04-job-detail-inline-status.png) |

| Candidate Review — Prompt-Injection Defense Banner | Candidate Review — Evidence Quotes & Signed PDF Preview |
| --- | --- |
| ![Prompt Injection Defense Banner](./screenshots/05-candidate-review-prompt-injection-flag.png) | ![Evidence Quotes and PDF Preview](./screenshots/06-candidate-review-evidence-and-pdf.png) |

---

## Documentation

- [`architecture.md`](./architecture.md) — system flow, DB schema, Edge Function contract, security model, and exact folder-by-folder map
- [`openapi.yaml`](./openapi.yaml) — OpenAPI 3.1 specification for the versioned `/api/v1` REST API
- [`design.md`](./design.md) — Apple-inspired Light/Dark/System design tokens, component consistency policy, and responsive specs
- [`plan.md`](./plan.md) — incremental build phases, PRD traceability matrix, test matrix, and submission checklist

---

## AI Tools Used

- **Antigravity (Gemini):** PRD analysis, architecture/design/plan authoring, React + TypeScript + shadcn/ui UI implementation, Supabase SQL migrations, `screen-resume` Edge Function authoring, build verification, and live backend E2E integration testing.
- **OpenRouter (`openai/gpt-4o-mini`):** Runtime backend resume extraction, skill-to-requirement matching with verbatim resume evidence quotes, and neutral evaluation summaries (never called directly from the frontend).

---

## Known Limitations & Assumptions

- **Text-based PDFs only:** Server-side extraction via `unpdf` does not perform OCR on scanned/image-only PDFs; those fail gracefully with a clear message so HR can enter details manually.
- **Shared workspace:** All authenticated HR users share one workspace pool of jobs and candidates.
- **Automated Chrome UI test environment:** The local `chrome_devtools` MCP server couldn't launch due to `npx` not being on the MCP host's default `PATH` (Node/`npx` is at `/opt/homebrew/bin/npx`). Live backend E2E testing and HTTP/build verification passed cleanly; visual UI walkthrough should be done in your browser before capturing submission screenshots.
- **Bonus features complete:** All 4 optional PRD bonus features (interview questions, duplicate detection, manual corrections, and configurable skill weights) are implemented. *(Run `0006_bonus_interview_questions.sql` in Supabase SQL Editor to persist generated interview questions.)*
