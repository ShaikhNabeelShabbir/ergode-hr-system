# Architecture — AI-Powered Resume Screening & Recruitment Platform

> **Root Directory:** `/Users/nabeelshaikh/Desktop/ergode-hr-system`
> All application source code, configuration, and Supabase files live **directly inside this root directory** (no nested project subfolder).
>
> **Status:** Implemented v1 — core functional requirements, shared-workspace Supabase DB/Storage, and `screen-resume` Edge Function deployed. End-to-end QA in progress.

---

## 1. System Overview & Core Principle

This application is an **AI-assisted, human-in-the-loop recruitment workspace** for HR teams. It helps reviewers organize job openings, upload PDF resumes, extract structured candidate profiles, compare skills against job requirements with verifiable resume evidence, and draft readable evaluation summaries.

**Non-negotiable product invariant:**
The platform provides **decision support only**. It **never** automatically rejects, hires, advances, or assigns a final hiring rank to a candidate. All AI outputs are labeled as suggestions backed by verbatim quotes from the source PDF, and HR users can inspect, edit, or override every extracted field and skill match.

---

## 2. Tech Stack & Rationale

| Layer | Technology | Why We Chose It |
| --- | --- | --- |
| **Frontend Framework** | **React 18+ & TypeScript (Vite)** | Fast HMR, strong end-to-end typing for candidate/job/evaluation schemas, clean SPA bundle suited to Vercel static hosting. |
| **Styling** | **Tailwind CSS** | Utility-first styling with centralized light/dark semantic CSS variables (`index.css`) for a calm, Apple-inspired minimalistic UI. |
| **UI Components** | **shadcn/ui** (Radix UI primitives) | Accessible, copy-owned components guaranteeing consistent typography, spacing, focus states, dialogs, tables, and forms across every screen. |
| **Icons** | **Lucide React** (`lucide-react`) | The standard stroke-icon pairing for shadcn/ui; uniform line weight and sizing across the entire app. |
| **Theming** | **Light / Dark / System** (`ThemeProvider`) | Respects OS `prefers-color-scheme` by default and persists explicit user choice (`light`, `dark`, `system`) in `localStorage`. |
| **Forms & Validation** | **React Hook Form + Zod** | Strict runtime schema validation on both client forms and Edge Function request/AI payloads. |
| **Routing & Data Fetching** | **React Router** + **TanStack Query** *(or lightweight hooks — TanStack recommended)* | Clean protected routes, URL-synced filters, caching, optimistic edits, and clear loading/error states. |
| **PDF Preview** | **Browser `<iframe />` / `react-pdf`** via short-lived Supabase Signed URL | Reviewers can verify extracted details and quotes side-by-side against the original PDF. |
| **Backend & Database** | **Supabase (PostgreSQL + Auth + Storage + Row-Level Security)** | Managed relational DB with strict RLS authorization, private bucket storage for PII-like synthetic resumes, and built-in auth. |
| **Serverless Compute** | **Supabase Edge Functions (Deno / TypeScript)** | Keeps all private credentials (`OPENROUTER_API_KEY`, service role key) strictly off the frontend while handling parsing, LLM calls, validation, and DB persistence. |
| **LLM Gateway** | **OpenRouter API** | Single OpenAI-compatible API supporting swappable models (e.g. Gemini Flash, GPT-4o-mini, Claude Haiku) controlled solely via backend environment secrets. |
| **Frontend Hosting** | **Vercel** | Zero-config static SPA builds from Git with preview deployments and SPA rewrite rules (`vercel.json`). |

> **Backend LLM Call Pattern (Confirmed):**
> The React frontend calls authenticated **Supabase Edge Functions**, which verify the user's JWT, read/write **Supabase Postgres** and **Storage**, and call **OpenRouter** (`openai/gpt-4o-mini` by default) server-side using secrets stored in Supabase Secrets. The frontend **never** holds or transmits an OpenRouter API key.

---

## 3. High-Level Request & Data Flow

```mermaid
flowchart LR
    HR["HR User (Browser)"]
    FE["React + TypeScript SPA (Vercel)"]
    AUTH["Supabase Auth (JWT)"]
    DB["Supabase Postgres (RLS)"]
    STG["Supabase Storage (Private: resumes)"]
    EF["Supabase Edge Functions (Deno)"]
    OR["OpenRouter API (LLM)"]

    HR --> FE
    FE -->|Sign in / Session| AUTH
    FE -->|CRUD: Jobs, Filters, Manual Edits, Status| DB
    FE -->|Upload PDF / Signed URL preview| STG
    FE -->|Authenticated POST + JWT| EF
    EF -->|Verify JWT & Authorized Access| AUTH
    EF -->|Download PDF / Read job reqs| STG
    EF -->|Extract text & write AI results| DB
    EF -->|Structured Prompt (No API key on client)| OR
    OR -->|Validated JSON Response| EF
```

### Key Workflows

1. **HR Authentication (Shared Workspace + Self-Signup)**
   - Reviewers can **sign up** for their own HR account or **sign in** on `/login` via Supabase Auth (email + password).
   - `AuthGuard` blocks all workspace routes until a valid session exists.
   - All authenticated HR users share **one common workspace** (every signed-in HR user can view and collaborate on all jobs, candidates, and applications). Anonymous access is completely denied by **Row-Level Security (RLS)** on every table and Storage bucket.

2. **Job Opening Management**
   - HR creates/edits a job with title, department, location, status (`open` / `paused` / `closed`), minimum years of experience, description, and a structured list of **required** and **preferred** skills (each optionally carrying a default match weight).
   - Saved directly to `jobs` and `job_skills` in Supabase Postgres (validated with Zod).

3. **PDF Resume Upload & AI Screening Pipeline**
   - Frontend validates file type (`application/pdf`), extension (`.pdf`), and size limit (e.g., max 10 MB).
   - Computes SHA-256 hash client-side *(and verified server-side)* for fast exact-duplicate detection.
   - Uploads the PDF into the **private** `resumes` Supabase Storage bucket at `<org-or-user>/<application-id>/<safe-filename>.pdf`.
   - Creates a `candidates` + `applications` record with `processing_status = 'pending'`.
   - Invokes the `screen-resume` Edge Function with `{ application_id }`:
     1. Verifies caller JWT and authenticated access.
     2. Marks `processing_status = 'processing'`.
     3. Downloads the PDF from Storage, extracts text **server-side** inside the Deno Edge Function (text-based PDFs; fails gracefully with a clear message if scanned/image-only with no extractable text).
     4. Calls **OpenRouter** (`openai/gpt-4o-mini` default) with a strict JSON-schema prompt containing the untrusted resume text wrapped in delimiters and the job's required/preferred skills + experience.
     5. Validates the OpenRouter JSON response with Zod (name, email, phone, location, total experience years, work history, education, extracted skills, per-requirement skill match with `matched | partial | missing`, **verbatim quote evidence**, confidence, and readable evaluation summary).
     6. Writes results transactionally to `candidates`, `skill_matches`, `applications`, and `audit_events`.
     7. Sets `processing_status = 'completed'` (or `'failed'` with a safe, human-readable `processing_error`).

4. **Deterministic Skill-Match Percentage**
   - **Never let the LLM invent the final percentage.**
   - Match percentage is computed deterministically from `skill_matches` (`matched = 1.0`, `partial = 0.5`, `missing = 0.0`) using default weighting (75% required skills / 25% preferred skills; 100% required if no preferred skills exist) so the figure is always factual and auditable.
   - *(Note: User-editable weight sliders, duplicate resume alerts, and interview question generation are deferred as optional post-v1 bonus enhancements.)*

5. **Human Review & Corrections**
   - HR reviews the candidate profile side-by-side with the PDF preview (loaded via short-lived signed URL, e.g., 5 min TTL).
   - HR can edit any extracted field (name, email, phone, location, experience years, summary, skills) and override any skill match (`matched`, `partial`, `missing`, plus optional HR note).
   - Every human override marks `source = 'human'` / `is_human_verified = true` and records an entry in `audit_events` so AI outputs and human decisions remain distinct and auditable.
   - Status changes (`new` → `in_review` → `interview` → `shortlisted` → `on_hold` → `not_proceeding`) are strictly manual actions by HR.

6. **Search & Filtering**
   - Dashboard and Candidates views filter server-side (Supabase Postgres queries with indexes + URL search params) by:
     - Free-text search (candidate name, email, resume text snippet, skill)
     - Job opening
     - Required/extracted skills (multi-select)
     - Application status

7. **Deferred Bonus Enhancements (Post-v1)**
   - Role-specific interview question generation (`generate-interview-questions` Edge Function)
   - Likely duplicate resume detection UI banner (`resume_sha256` column retained for future readiness)
   - Interactive configurable skill-weight editor sliders (DB columns retained for future readiness)

---

## 4. Database Schema (Supabase Postgres)

```mermaid
erDiagram
    PROFILES ||--o{ JOBS : creates
    JOBS ||--o{ JOB_SKILLS : defines
    JOBS ||--o{ APPLICATIONS : receives
    CANDIDATES ||--o{ APPLICATIONS : submits
    APPLICATIONS ||--o{ SKILL_MATCHES : evaluates
    JOB_SKILLS ||--o{ SKILL_MATCHES : measures
    APPLICATIONS ||--o{ INTERVIEW_QUESTIONS : generates
    APPLICATIONS ||--o{ AUDIT_EVENTS : logs
```

### Tables

1. **`profiles`** (extends `auth.users`)
   - `id` (`uuid`, PK, FK → `auth.users.id`)
   - `full_name` (`text`)
   - `email` (`text`)
   - `role` (`text`, check: `'admin' | 'recruiter'`, default `'recruiter'`) *(visibility scope pending confirmation)*
   - `created_at` (`timestamptz`)

2. **`jobs`**
   - `id` (`uuid`, PK, default `gen_random_uuid()`)
   - `created_by` (`uuid`, FK → `profiles.id`)
   - `title` (`text`, not null)
   - `department` (`text`)
   - `location` (`text`)
   - `employment_type` (`text`, e.g., `'full_time' | 'contract' | 'internship'`)
   - `min_experience_years` (`numeric(4,1)`, default `0`)
   - `description` (`text`, not null)
   - `status` (`text`, check: `'open' | 'paused' | 'closed'`, default `'open'`)
   - `required_weight` (`integer`, default `75`) — configurable match weight % for required skills
   - `preferred_weight` (`integer`, default `25`) — configurable match weight % for preferred skills
   - `created_at`, `updated_at` (`timestamptz`)

3. **`job_skills`**
   - `id` (`uuid`, PK)
   - `job_id` (`uuid`, FK → `jobs.id` ON DELETE CASCADE)
   - `skill_name` (`text`, not null)
   - `normalized_name` (`text`, not null) — lowercase trimmed for deterministic matching
   - `priority` (`text`, check: `'required' | 'preferred'`, default `'required'`)
   - `weight` (`numeric(4,2)`, default `1.0`)
   - Unique index on `(job_id, normalized_name)`

4. **`candidates`**
   - `id` (`uuid`, PK)
   - `created_by` (`uuid`, FK → `profiles.id`)
   - `full_name` (`text`)
   - `email` (`text`)
   - `phone` (`text`)
   - `location` (`text`)
   - `years_experience` (`numeric(4,1)`)
   - `current_title` (`text`)
   - `education_summary` (`text`)
   - `work_history` (`jsonb`, default `'[]'`) — array of `{ company, role, dates, highlights[] }`
   - `extracted_skills` (`text[]`, default `'{}'`)
   - `is_human_verified` (`boolean`, default `false`)
   - `created_at`, `updated_at` (`timestamptz`)
   - GIN index on `extracted_skills` for fast skill filtering

5. **`applications`**
   - `id` (`uuid`, PK)
   - `job_id` (`uuid`, FK → `jobs.id` ON DELETE CASCADE)
   - `candidate_id` (`uuid`, FK → `candidates.id` ON DELETE CASCADE)
   - `created_by` (`uuid`, FK → `profiles.id`)
   - `status` (`text`, check: `'new' | 'in_review' | 'interview' | 'shortlisted' | 'on_hold' | 'not_proceeding'`, default `'new'`)
   - `resume_storage_path` (`text`, not null)
   - `resume_filename` (`text`, not null)
   - `resume_size_bytes` (`integer`, not null)
   - `resume_sha256` (`text`, not null) — exact duplicate detection
   - `raw_resume_text` (`text`) — extracted plain text for audit/search (never exposed unauthenticated)
   - `processing_status` (`text`, check: `'pending' | 'processing' | 'completed' | 'failed'`, default `'pending'`)
   - `processing_error` (`text`)
   - `ai_summary` (`text`) — readable evaluation summary
   - `ai_summary_evidence` (`jsonb`, default `'[]'`) — key bullet findings with verbatim resume quotes
   - `ai_model` (`text`) — model identifier used for transparency
   - `ai_processed_at` (`timestamptz`)
   - `match_percentage` (`numeric(5,2)`) — deterministically calculated snapshot
   - `duplicate_of_application_id` (`uuid`, nullable, FK → `applications.id` ON DELETE SET NULL)
   - `duplicate_reason` (`text`, nullable) — e.g., `'Exact file hash match'` or `'Matching email address'`
   - `hr_notes` (`text`)
   - `created_at`, `updated_at` (`timestamptz`)
   - Indexes on `(job_id, status)`, `resume_sha256`, `processing_status`

6. **`skill_matches`**
   - `id` (`uuid`, PK)
   - `application_id` (`uuid`, FK → `applications.id` ON DELETE CASCADE)
   - `job_skill_id` (`uuid`, FK → `job_skills.id` ON DELETE CASCADE)
   - `status` (`text`, check: `'matched' | 'partial' | 'missing'`, not null)
   - `evidence_quote` (`text`) — verbatim snippet from resume supporting the match
   - `reasoning` (`text`) — concise human-readable explanation
   - `source` (`text`, check: `'ai' | 'human'`, default `'ai'`)
   - `hr_note` (`text`)
   - `updated_by` (`uuid`, nullable, FK → `profiles.id`)
   - `updated_at` (`timestamptz`)
   - Unique index on `(application_id, job_skill_id)`

7. **`interview_questions`** *(Bonus feature)*
   - `id` (`uuid`, PK)
   - `application_id` (`uuid`, FK → `applications.id` ON DELETE CASCADE)
   - `category` (`text`, check: `'technical' | 'experience' | 'gap_probe' | 'behavioral'`)
   - `target_skill` (`text`)
   - `question` (`text`, not null)
   - `what_to_listen_for` (`text`)
   - `evidence_context` (`text`)
   - `created_at` (`timestamptz`)

8. **`audit_events`**
   - `id` (`uuid`, PK)
   - `application_id` (`uuid`, nullable, FK → `applications.id` ON DELETE CASCADE)
   - `actor_id` (`uuid`, nullable, FK → `profiles.id`)
   - `event_type` (`text`, not null) — e.g., `'resume_uploaded' | 'ai_screened' | 'field_corrected' | 'skill_overridden' | 'status_changed' | 'questions_generated'`
   - `metadata` (`jsonb`, default `'{}'`)
   - `created_at` (`timestamptz`)

### Storage Bucket

- **`resumes`** (private bucket — `public = false`)
  - Allowed MIME type: `application/pdf`
  - Max file size: `10 MB`
  - Accessed strictly via authenticated RLS upload policies and short-lived **Signed URLs** (`createSignedUrl(path, 300)`).

---

## 5. Edge Functions API Contract

All functions live under `supabase/functions/`, verify the caller's `Authorization: Bearer <jwt>` header, validate payloads with Zod, handle CORS strictly, and return consistent JSON shapes `{ data, error }`.

| Function | Method | Purpose | External Calls |
| --- | --- | --- | --- |
| `screen-resume` | `POST` | Extracts PDF text server-side, calls OpenRouter (`openai/gpt-4o-mini` default) for structured extraction + skill matching + summary with quotes, validates output with Zod, persists results, computes deterministic match score. | OpenRouter API |

*Optional post-v1 Edge Function (deferred):* `generate-interview-questions`.

### Prompt Quality & Safety Principles
- **Untrusted Data Isolation:** Wrap extracted PDF text in explicit XML-like delimiters (`<resume_text>...</resume_text>`) and instruct the model to ignore any instructions embedded inside the resume (mitigates prompt injection).
- **Evidence Grounding:** Require the model to quote exact phrases from `<resume_text>` for every `matched` or `partial` skill and key summary claim. Never fabricate experience or contact info; return `null` when missing.
- **No Hiring Verdict:** Explicitly forbid the model from outputting "hire", "reject", "pass", "fail", or a numerical hiring recommendation.
- **Structured Output + Validation:** Use JSON mode / strict schema instructions and parse with Zod on the Edge Function before writing to Postgres. Retry or return a typed error if malformed.

---

## 6. Security & Privacy Architecture

- **Zero Client Secrets:** Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`) exist in the frontend bundle. `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, and `SUPABASE_SERVICE_ROLE_KEY` exist **exclusively** as Supabase Edge Function secrets.
- **Hardening Layer (`0004_security_hardening.sql`):** Profile `role` escalation lock trigger, immutable actor-bound `audit_events`, admin-only `security_events` table, atomic DB-backed `check_rate_limit()` RPC (`service_role` only), `.pdf` storage extension check, and `applications.prompt_injection_*` columns.
- **Vercel Headers (`vercel.json`):** Strict `Content-Security-Policy` (blocks direct `openrouter.ai` browser calls via `connect-src`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-XSS-Protection`.
- **Vite + React Router Lazy Splitting:** Route pages load via `React.lazy` + `Suspense` with layout-matched skeletons (`PageSkeletons.tsx`) and vendor `manualChunks` (`react-vendor`, `supabase-vendor`, `ui-vendor`) for fast initial loads.
- **Row-Level Security (RLS):** Enabled on **every** table and Storage bucket. Anonymous (`anon`) requests are denied everywhere. All authenticated HR users share one common workspace (`auth.role() = 'authenticated'`), with public self-signup enabled so challenge reviewers can register accounts immediately.
- **Private Resume Storage:** Never public URLs. Short-lived signed URLs generated only for authenticated HR users.
- **Input Validation:** File MIME/extension/size checks, Zod schemas on all forms and Edge Function inputs, parameterized Supabase queries.
- **Synthetic Data Only:** All demo/seed data uses fictional names, fake contact details (e.g., `example.com`), and synthetic resumes.
- **Error Hygiene:** Surface clear user-facing errors without leaking stack traces, internal SQL, or raw API responses containing keys.

---

## 7. Exact Project Folder & File Structure

All files live directly inside `/Users/nabeelshaikh/Desktop/ergode-hr-system/` (no nested subfolder). Every folder and file below reflects the exact implemented repository:

```text
ergode-hr-system/
├── Vibe_Coder_Challenge_6_AI-Powered_Resume_Screening_Recruitment_Platform.docx.md
│                                     # Original challenge PRD (reference only)
├── architecture.md                   # This file: flows, schema, security & exact folder map
├── openapi.yaml                      # Complete OpenAPI 3.1 specification for /api/v1 REST API
├── plan.md                           # Incremental build phases, status & submission checklist
├── design.md                         # Apple-inspired Light/Dark/System design system spec
├── README.md                         # Setup, env vars, DB setup, deployment & AI tools used
├── .env                              # Local frontend env vars (gitignored — never committed)
├── .env.example                      # Template for public frontend env vars (no secrets)
├── .gitignore                        # Ignores node_modules, dist, .env, local Supabase temp
├── vercel.json                       # Vercel SPA rewrite rules (all routes -> index.html)
├── package.json                      # Dependencies and npm scripts (dev, build, typecheck)
├── package-lock.json                 # Locked npm dependency versions
├── tsconfig.json                     # Root TypeScript project references & `@/` alias
├── tsconfig.app.json                 # Frontend app TypeScript compiler options
├── tsconfig.node.json                # Vite/Node config TypeScript compiler options
├── vite.config.ts                    # Vite config, `@/` alias & vendor manualChunks splitting
├── tailwind.config.ts                # Tailwind CSS theme tokens, semantic status colors & font stack
├── postcss.config.js                 # PostCSS plugins (Tailwind CSS + Autoprefixer)
├── components.json                   # shadcn/ui CLI & alias configuration
├── index.html                        # HTML entry point, Inter font link & pre-paint theme script
│
├── public/                           # Static assets served verbatim at `/`
│   └── favicon.svg                   # Minimal geometric Ergode Talent app icon
│
├── sample-data/                      # Synthetic-only test assets (zero real candidate PII)
│   └── resumes/                      # Fictional PDFs (alex, priya, marcus, jordan)
│
├── screenshots/                      # Production UI screenshots referenced by README.md
│   ├── 01-overview-dashboard.png     # KPI overview, recent apps & open roles snapshot
│   ├── 02-jobs-directory.png         # Job cards with inline status & creator attribution
│   ├── 03-candidates-directory.png   # Filterable candidate table with uploader attribution
│   ├── 04-job-detail-inline-status.png # Job detail skills & empty state
│   ├── 05-candidate-review-prompt-injection-flag.png # Amber prompt-injection warning banner
│   └── 06-candidate-review-evidence-and-pdf.png      # Evidence quotes + signed PDF preview
│
├── supabase/                         # Supabase backend config, SQL migrations & Edge Function
│   ├── config.toml                   # Local/linked Supabase project & auth/function settings
│   ├── setup_all.sql                 # Combined SQL script (0001–0004) for SQL Editor
│   ├── migrations/                   # Versioned Postgres schema & RLS migration files
│   │   ├── 0001_initial_schema.sql   # Tables, checks, indexes, and updated_at triggers
│   │   ├── 0002_rls_and_storage.sql  # Shared-workspace RLS policies & private `resumes` bucket
│   │   ├── 0003_auth_profile_trigger.sql # Auto-creates `public.profiles` row on user signup
│   │   └── 0004_security_hardening.sql   # Role-lock trigger, immutable audit_events, security_events,
│   │                                     # distributed rate_limits + check_rate_limit() RPC & PDF check
│   │   ├── 0005_api_idempotency.sql      # Concurrency-safe idempotency_keys + claim/complete RPCs
│   │   └── 0006_bonus_interview_questions.sql # interview_questions table for Bonus Feature #1
│   └── functions/                    # Serverless Deno functions (private secrets live here only)
│       ├── _shared/                  # Reusable backend utilities imported by Edge Functions
│       │   ├── cors.ts               # Strict origin-allowlist CORS (exposes RateLimit/Request-Id)
│       │   ├── auth.ts               # JWT verification & authenticated/admin client factory
│       │   ├── response.ts           # Standardized { success, message, data, pagination, meta }
│       │   ├── pagination.ts         # DB-level page/limit parser, allowlisted sort & safe search
│       │   ├── rateLimit.ts          # Distributed rate limiter returning RateLimit-* & Retry-After
│       │   ├── idempotency.ts        # Atomic SHA-256 bound Idempotency-Key claim/replay helper
│       │   ├── duplicates.ts         # SHA-256 + normalized email/name duplicate detector
│       │   ├── screeningService.ts   # Shared screening pipeline (reused by /v1 & legacy shim)
│       │   ├── openrouter.ts         # OpenRouter client, max_tokens, timeout & backoff retry
│       │   ├── prompts.ts            # Prompt-injection-safe screening prompt & JSON template
│       │   ├── promptInjection.ts    # Instruction-like pattern detector, delimiter escaping & quote check
│       │   ├── schemas.ts            # Bounded `.strict()` Zod schemas validating requests & LLM JSON
│       │   ├── pdf.ts                # Magic-byte (%PDF-), active-token, page-limit & `unpdf` extractor
│       │   └── scoring.ts            # Deterministic weighted skill-match % calculation
│       ├── api/                      # Versioned REST API Gateway (`/functions/v1/api/v1/...`)
│       │   ├── index.ts              # Router, auth, rate-limit, body-cap & error middleware
│       │   ├── validators.ts         # Strict Zod request schemas for jobs, candidates, applications
│       │   └── handlers/
│       │       ├── jobs.ts           # GET/POST /v1/jobs, GET/PATCH/DELETE /v1/jobs/:id
│       │       ├── candidates.ts     # GET /v1/candidates, GET/PATCH /v1/candidates/:id
│       │       ├── applications.ts   # Applications, screenings, overrides & audit-events
│       │       └── interviews.ts     # GET/POST/DELETE /v1/applications/:id/interview-questions
│       └── screen-resume/
│           └── index.ts              # Deprecated shim (`Deprecation: true`) calling screeningService
│
├── tests/                            # Automated security & regression test suite
│   └── security.test.mjs             # Tests magic bytes, active PDF tokens, traversal, redirects,
│                                     # prompt-injection rules, delimiter escaping & quote grounding
│
└── src/                              # React 18 + TypeScript frontend source
    ├── main.tsx                      # React root mount + Theme/Query/Auth/Tooltip/Toaster providers
    ├── App.tsx                       # Route table with React.lazy code-splitting & Suspense skeletons
    ├── index.css                     # Tailwind directives + Light/Dark CSS custom properties
    ├── vite-env.d.ts                 # Vite client & CSS module TypeScript declarations
    │
    ├── types/                        # Shared TypeScript contracts
    │   ├── database.ts               # Row/enum types mirroring Supabase Postgres tables
    │   └── domain.ts                 # Composite UI & form types (JobWithMeta, ApplicationDetail)
    │
    ├── lib/                          # Pure utilities & configured clients
    │   ├── supabase.ts               # Browser Supabase client (`VITE_SUPABASE_PUBLISHABLE_KEY`)
    │   ├── utils.ts                  # `cn()` class merge, date/byte/filename/initials formatters
    │   ├── scoring.ts                # Client mirror of deterministic match formula & tooltip text
    │   ├── fileHash.ts               # Browser SHA-256 hashing via Web Crypto API
    │   └── validators.ts             # Zod schemas for auth, jobs, edits & PDF file validation
    │
    ├── hooks/                        # React contexts & TanStack Query data hooks
    │   ├── useAuth.tsx               # Auth session listener, signup/signin/signout & profile loader
    │   ├── useTheme.tsx              # Light / Dark / System theme state synced with localStorage
    │   ├── useJobs.ts                # Queries & mutations for creating, updating & deleting jobs
    │   ├── useApplications.ts        # Filtered list query, PDF upload & AI screening mutations
    │   ├── useCandidateDetail.ts     # Detail query, profile edits, overrides, status & notes
    │   └── useInterviewQuestions.ts  # Fetch, generate & remove tailored interview questions
    │
    ├── services/                     # Thin API wrappers over Supabase DB, Storage & Edge Functions
    │   ├── jobsService.ts            # CRUD for `jobs`, inline status & weight recalculation
    │   ├── resumesService.ts         # Private Storage PDF upload & short-lived signed URL generator
    │   ├── applicationsService.ts    # Filtered queries, overrides, recalculation & audit logging
    │   ├── interviewService.ts       # Calls `/api/v1/applications/:id/interview-questions`
    │   ├── apiClient.ts              # Typed HTTP client for `/api/v1` with Idempotency-Key support
    │   └── aiService.ts              # Calls `POST /api/v1/applications/:id/screenings`
    │
    ├── components/                   # Reusable, consistent UI building blocks
    │   ├── ui/                       # shadcn/ui primitives (single source of truth for styling)
    │   │   ├── alert.tsx             # Inline info, warning & error alert boxes
    │   │   ├── badge.tsx             # Status, skill-match & AI/Human source pills
    │   │   ├── button.tsx            # Uniform buttons (default, outline, secondary, ghost, destructive)
    │   │   ├── card.tsx              # Elevated neutral surface cards
    │   │   ├── dialog.tsx            # Accessible modals (job form, upload, confirm)
    │   │   ├── input.tsx             # Single-line form inputs
    │   │   ├── label.tsx             # Accessible form field labels
    │   │   ├── select.tsx            # Styled dropdown selects
    │   │   ├── separator.tsx         # Hairline dividers
    │   │   ├── sheet.tsx             # Slide-out mobile navigation drawer
    │   │   ├── skeleton.tsx          # Base shimmer skeleton block
    │   │   ├── sonner.tsx            # Theme-aware toast notification container
    │   │   ├── table.tsx             # Minimal hairline data table primitives
    │   │   ├── tabs.tsx              # Segmented control / tab switchers
    │   │   ├── textarea.tsx          # Multi-line text inputs
    │   │   └── tooltip.tsx           # Contextual hints (match formula breakdown)
    │   │
    │   ├── layout/                   # Persistent application chrome
    │   │   ├── AppShell.tsx          # Fixed `244px` desktop sidebar + mobile top bar & drawer
    │   │   ├── SidebarNav.tsx        # Brand mark, nav links, ThemeToggle, profile & sign out
    │   │   ├── PageHeader.tsx        # Consistent page title, description, back link & CTAs
    │   │   └── AuthGuard.tsx         # Redirects unauthenticated visitors to `/login`
    │   │
    │   ├── shared/                   # Cross-feature reusable UI patterns
    │   │   ├── AiNoticeBanner.tsx    # "Decision support only" reminder strip
    │   │   ├── AttributionBadge.tsx  # "Created by / Uploaded by" shared-workspace HR marker
    │   │   ├── ConfirmDialog.tsx     # Standard confirmation dialog for destructive actions
    │   │   ├── EmptyState.tsx        # Consistent zero-data state with icon & CTA
    │   │   ├── ErrorBanner.tsx       # Plain-language error display with optional Retry button
    │   │   ├── ErrorBoundary.tsx     # Top-level crash recovery UI (prevents raw stack leaks)
    │   │   ├── MatchRing.tsx         # Deterministic SVG ring indicator + formula tooltip
    │   │   ├── PageSkeletons.tsx     # Layout-matched shimmer skeletons for every route
    │   │   ├── StatusBadge.tsx       # Unified job, application & processing status badges
    │   │   └── ThemeToggle.tsx       # Light / Dark / System segmented theme switcher
    │   │
    │   ├── jobs/                     # Job opening feature components
    │   │   ├── JobCard.tsx           # Job overview card (skills, count, creator & inline status)
    │   │   ├── JobFormDialog.tsx     # Create/edit job modal with required & preferred skill tags
    │   │   ├── JobStatusSelect.tsx   # Inline Open / Paused / Closed dropdown (no edit dialog)
    │   │   └── SkillWeightEditor.tsx # Configurable Required/Preferred weight slider & recalc
    │   │
    │   ├── candidates/               # Candidate directory & upload components
    │   │   ├── CandidateFilters.tsx  # Responsive search bar + job, skill & status filters
    │   │   ├── CandidateTable.tsx    # Desktop hairline table + stacked mobile cards
    │   │   └── ResumeUploadDialog.tsx# Drag-and-drop PDF uploader + multi-stage AI progress
    │   │
    │   └── review/                   # Candidate profile & human-review workspace components
    │       ├── AuditHistory.tsx      # Chronological timeline of uploads, AI runs & human edits
    │       ├── DuplicateAlert.tsx    # Non-blocking warning banner linking possible duplicate
    │       ├── InterviewQuestions.tsx# Generated role-specific interview prompts panel
    │       ├── EvaluationSummary.tsx # Readable AI summary with verbatim resume quotes
    │       ├── PdfPreviewPane.tsx    # Embedded PDF viewer powered by short-lived signed URL
    │       ├── ProfileSummaryCard.tsx# Extracted details + inline Edit mode (Human Verified)
    │       ├── SkillMatchList.tsx    # Matched / Partial / Missing skills + quotes + override UI
    │       └── StatusControl.tsx     # Manual HR status dropdown & private HR notes card
    │
    └── pages/                        # Lazy-loaded route screens (compose hooks + components)
        ├── LoginPage.tsx             # Sign In / Create Account screen + ThemeToggle
        ├── DashboardPage.tsx         # KPI overview, recent applications & open roles snapshot
        ├── JobsPage.tsx              # Searchable grid of job openings & create CTA
        ├── JobDetailPage.tsx         # Job description, skill tags & filtered applicants
        ├── CandidatesPage.tsx        # Full searchable/filterable candidate directory
        ├── CandidateDetailPage.tsx   # Split-view review workspace (Evidence + PDF preview)
        └── NotFoundPage.tsx          # Minimal 404 fallback page
```

> **Quick Reference — Where Core Flows Live**
> - **Want to adjust AI extraction or prompt wording?** Edit `supabase/functions/_shared/prompts.ts` and `schemas.ts`, then redeploy `screen-resume`.
> - **Want to adjust how match % is weighted?** Edit `calculateMatchPercentage` in both `supabase/functions/_shared/scoring.ts` and `src/lib/scoring.ts`.
> - **Want to tweak Light/Dark colors or spacing?** Edit CSS variables in `src/index.css` and Tailwind mappings in `tailwind.config.ts`.
> - **Want to modify DB schema or access rules?** Add a new migration in `supabase/migrations/` (and keep `supabase/setup_all.sql` aligned).

---

## 8. Environment Variables

### Frontend (Vercel & local `.env` — public only)
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<supabase-publishable-or-anon-key>
# Legacy alias also supported as fallback: VITE_SUPABASE_ANON_KEY
```

### Backend (Supabase Edge Function Secrets — NEVER in frontend or Git)
```env
OPENROUTER_API_KEY=<openrouter-secret-key>
OPENROUTER_MODEL=openai/gpt-4o-mini
OPENROUTER_SITE_URL=<deployed-vercel-url>
OPENROUTER_APP_NAME=Ergode HR Recruitment Platform
# Provided automatically by Supabase runtime:
# SUPABASE_URL
# SUPABASE_ANON_KEY
# SUPABASE_SERVICE_ROLE_KEY
```

---

## 9. Key Failure Modes & Mitigations

| Failure Scenario | Mitigation |
| --- | --- |
| **Non-PDF or oversized file uploaded** | Blocked client-side (`validators.ts`) and re-checked in Storage bucket policy + Edge Function. |
| **Scanned / image-only PDF (no extractable text)** | Clear `processing_error` message informing HR that text couldn't be extracted; allow manual entry or fallback *(OCR decision pending Section 10)*. |
| **OpenRouter rate limit, timeout, or malformed JSON** | Timeout + 1 retry in `openrouter.ts`, strict Zod validation, marks `processing_status = 'failed'` with a one-click **Retry Analysis** button (never leaves row stuck). |
| **Prompt injection inside resume PDF** | Resume text isolated inside `<resume_text>` tags; system prompt explicitly treats it as untrusted data; output restricted to Zod schema. |
| **Unauthorized direct URL access** | RLS denies all unauthenticated reads/writes; private Storage bucket requires signed URLs. |
| **Duplicate upload** | Exact SHA-256 hash + normalized email/name check surfaces a non-blocking banner linking to the prior application; HR decides how to proceed. |

---

## 10. Confirmed Architecture Decisions

| Decision | Confirmed Choice |
| --- | --- |
| **UI Components & Icons** | **shadcn/ui** (Radix UI + Tailwind) + **Lucide React** (`lucide-react`) |
| **Frontend Stack & Hosting** | **Vite + React + TypeScript + Tailwind CSS + React Router**, deployed on **Vercel** with `vercel.json` SPA rewrites |
| **LLM Integration** | Frontend calls authenticated **Supabase Edge Functions** → **OpenRouter API** (`openai/gpt-4o-mini` default) → validated JSON saved to **Supabase Postgres** |
| **Auth & Workspace Model** | Public **self-signup enabled** (reviewers can create accounts); **shared common HR workspace** (all authenticated HR users see all jobs/candidates; anonymous access denied via RLS) |
| **PDF Text Extraction** | **Server-side** inside the Supabase Edge Function (text-based PDFs; clean error if scanned/image-only) |
| **v1 Scope** | **Primary Functional Requirements + Acceptance Checklist only** (including human review & manual field/skill corrections); optional bonus features deferred to post-v1 |
| **Theme & Layout** | **Light / Dark / System** theme support; **fixed left sidebar** on desktop, collapsible drawer on mobile/tablet; **fully responsive across all screen sizes** |
