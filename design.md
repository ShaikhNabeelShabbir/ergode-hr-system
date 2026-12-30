# Design System — Apple-Inspired Minimalistic UI

> **Design Goal:** A calm, high-trust, precision workspace inspired by Apple's macOS / iPadOS productivity apps (Linear/Things/Apple Human Interface Guidelines sensibility). Every screen puts the **candidate evidence and human judgment first**—never flashy dashboards or noisy "AI hype" visuals.
>
> **Status:** Implemented v1 — Light / Dark / System theming, fixed compact left sidebar, and full responsiveness across every screen size.

---

## 1. Core Aesthetic Principles

1. **Clarity:** Crisp typography, generous whitespace, and clear visual hierarchy eliminate cognitive load during long resume reviews.
2. **Deference:** The interface stays quiet (cool neutral grays, subtle hairline dividers, restrained color) so resume content, evidence quotes, and HR decisions stand out.
3. **Depth through Subtlety:** Use gentle surface separation (canvas `#F5F5F7` → elevated card `#FFFFFF` → hairline border `1px`) and soft, low-opacity shadows instead of heavy borders or saturated gradients.
4. **Ethical Restraint (Decision-Support Only):** Never use alarmist red "REJECT" banners, green "HIRE" stamps, or leaderboard trophies. Language and color stay analytical, calm, and neutral.

---

## 2. Strict Component Consistency Policy

**Every screen must compose UI from one unified system—no ad-hoc styling drift.**

- **Single UI primitive layer:** Use **shadcn/ui** components inside `src/components/ui/` as the sole source of buttons, inputs, selects, dialogs, sheets, badges, tabs, sliders, tables, tooltips, alerts, and cards, paired with **Lucide React** (`lucide-react`) for icons.
- **Single icon library:** Use **`lucide-react`** exclusively (no mixing Heroicons, Feather, inline custom SVGs, or emojis in UI chrome). Standard sizes:
  - `14px` (`h-3.5 w-3.5`) — inside badges, inline metadata, tooltips
  - `16px` (`h-4 w-4`) — buttons, nav links, inputs, table actions *(default)*
  - `20px` (`h-5 w-5`) — empty-state anchors, card section headers
  - Stroke width: consistent `1.75` (never mix filled and outline styles unpredictably).
- **Single variant source:** Customize appearance strictly through component `variant` / `size` props (CVA) and semantic CSS tokens in `src/index.css`—never repeat raw hex colors or one-off border/shadow classes in page files.
- **Shared domain components:** Reuse `PageHeader`, `StatusBadge`, `MatchRing`, `EmptyState`, `ErrorBanner`, `AiNoticeBanner`, and `ConfirmDialog` everywhere those patterns appear.
- **Uniform interaction states:** Every clickable element uses identical focus rings (`ring-2 ring-ring/40 ring-offset-2`), disabled opacity (`opacity-50`), and subtle hover transitions (`duration-150 ease-out`).

---

## 3. Design Tokens

### 3.1 Color Palette (Light, Dark & System Modes)

Calibrated for calm readability and WCAG AA contrast (≥ 4.5:1 for body text) in **both light and dark appearances**. Defined as CSS custom properties in `src/index.css` under `:root` (Light) and `.dark` (Dark), synced with OS `prefers-color-scheme` when `System` is selected.

| Token | Light Hex | Dark Hex | Usage |
| --- | --- | --- | --- |
| `--background` | `#F5F5F7` | `#0B0B0D` | App canvas background |
| `--surface` / `--card` | `#FFFFFF` | `#161618` | Cards, tables, dialogs, split panes |
| `--surface-subtle` | `#FAFAFC` | `#111113` | Sidebar rail, table header, subtle hover tint |
| `--border` | `#E5E5EA` | `#2C2C2E` | Hairline dividers, card borders, input strokes |
| `--border-strong` | `#D1D1D6` | `#3A3A3C` | Active hover border |
| `--foreground` | `#1D1D1F` | `#F5F5F7` | Primary headings & body text |
| `--foreground-secondary` | `#6E6E73` | `#A1A1A6` | Subtitles, metadata, table labels |
| `--foreground-tertiary` | `#86868B` | `#6E6E73` | Placeholders, timestamps, helper copy |
| `--primary` | `#0071E3` | `#0A84FF` | Apple blue — **only** primary CTAs, active links, focus ring |
| `--primary-hover` | `#0062C4` | `#2997FF` | Primary button hover |
| `--primary-soft` | `#EDF4FC` | `#10243D` | Active nav pill, selected filter tint |

#### Semantic Status Tokens (Soft, Muted, Non-Judgmental)

| Meaning | Light (Bg / Text / Border) | Dark (Bg / Text / Border) | Usage |
| --- | --- | --- | --- |
| **Matched Skill / Verified** | `#ECFDF3` / `#166534` / `#BBF7D0` | `#0F291E` / `#4ADE80` / `#1F4D36` | Matched skills, `Human-Verified`, `Shortlisted` |
| **Partial / Needs Review** | `#FFFBEB` / `#92400E` / `#FDE68A` | `#2E230C` / `#FBBF24` / `#523E14` | Partial skills, `In Review`, `On Hold` |
| **Missing Skill / Attention** | `#FEF2F2` / `#991B1B` / `#FECACA` | `#2F1416` / `#F87171` / `#572427` | Missing requirement, errors *(never auto-reject)* |
| **AI Suggested / Info** | `#F2F4F7` / `#344054` / `#D0D5DD` | `#1F2227` / `#CBD5E1` / `#32363E` | `AI-Suggested` tag, `New` status, neutral hints |
| **Interview Stage** | `#EEF2FF` / `#3730A3` / `#C7D2FE` | `#1B1F3A` / `#A5B4FC` / `#313766` | `Interview` status pill |

> **Theme Switcher (`ThemeToggle`):** Placed cleanly in the sidebar footer (and subtly on `/login`) as a compact 3-way segmented control: **Light** (`Sun`), **Dark** (`Moon`), and **System** (`Monitor`). Defaults to `system` and persists in `localStorage`. An inline pre-paint script in `index.html` prevents flash of wrong theme on reload.

---

### 3.2 Typography

- **Font Stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", sans-serif` (loads native SF Pro on macOS/iOS and crisp Inter fallback everywhere else).
- **Monospace (optional metadata only):** `ui-monospace, "SF Mono", "JetBrains Mono", monospace` for SHA-256 prefix or skill weight formulas.
- **Numerals:** Apply `tabular-nums` to all KPIs, experience years, match percentages, and table metrics so columns align precisely.

| Role | Size / Line-Height | Weight | Tracking |
| --- | --- | --- | --- |
| Page Title | `24px / 30px` (`text-2xl`) | `600` (semibold) | `-0.02em` |
| Section Heading | `16px / 22px` (`text-base`) | `600` (semibold) | `-0.01em` |
| Card Title | `14px / 20px` (`text-sm`) | `600` (semibold) | `-0.005em` |
| Body Copy | `14px / 22px` (`text-sm`) | `400` (regular) | `0` |
| Secondary / Table Cell | `13px / 18px` (`text-[13px]`) | `400`–`500` | `0` |
| Caption / Badge / Meta | `12px / 16px` (`text-xs`) | `500` (medium) | `0.01em` |
| KPI Figure | `28px / 32px` (`text-[28px]`) | `600` (semibold) | `-0.025em` |

---

### 3.3 Spacing, Radii & Elevation

- **Spacing Grid:** Strict `4px` base (`p-4`, `p-5`, `p-6`, `gap-3`, `gap-4`, `gap-6`).
  - Card internal padding: `20px` (`p-5`) or `24px` (`p-6`).
  - Section vertical rhythm: `24px` (`space-y-6`).
  - Maximum content container width: `1280px` (`max-w-7xl mx-auto`) on list/dashboard views; full fluid width on the candidate split-review screen.
- **Border Radius:**
  - Buttons, inputs, selects: `10px` (`rounded-[10px]`)
  - Cards, tables, alerts: `16px` (`rounded-2xl`)
  - Dialogs, sheets: `20px` (`rounded-[20px]`)
  - Pills / badges: `9999px` (`rounded-full`)
- **Elevation (Whisper-soft shadows):**
  - Default card: `border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]`
  - Hoverable card: `shadow-[0_4px_16px_rgba(0,0,0,0.05)]`
  - Modal / Popover: `shadow-[0_20px_48px_rgba(0,0,0,0.12)]`
  - Sticky header / filter bar: subtle translucent frosted surface (`bg-background/80 backdrop-blur-md border-b border-border/80`) — used sparingly.

---

### 3.4 Motion & Transitions

- Calm, tactile motion only — zero bouncy animations or decorative shimmer loops:
  - Hover/focus/state transitions: `150ms cubic-bezier(0.25, 0.1, 0.25, 1)`
  - Dialog/Sheet open & close: subtle opacity + `scale-[0.98] -> 1` or slide (`200ms`)
  - Processing state: gentle pulse on progress indicator + skeleton placeholders
  - Respect `prefers-reduced-motion: reduce` globally.

---

## 4. Layout & Navigation Architecture

```text
┌──────────────┬──────────────────────────────────────────────────────┐
│  Sidebar     │  PageHeader: Title + Subtitle        [Primary CTA]   │
│  (232px)     ├──────────────────────────────────────────────────────┤
│              │                                                      │
│  Brand mark  │  Content area (canvas #F5F5F7, generous padding)     │
│              │                                                      │
│  Overview    │  ┌────────────────────────────────────────────────┐  │
│  Jobs        │  │  White card(s) with 1px #E5E5EA border         │  │
│  Candidates  │  └────────────────────────────────────────────────┘  │
│              │                                                      │
│              │                                                      │
│  ──────────  │                                                      │
│  HR Profile  │                                                      │
│  Sign out    │                                                      │
└──────────────┴──────────────────────────────────────────────────────┘
```

- **Desktop (`≥ 1024px`):** Fixed `244px` subtle sidebar (`#FAFAFC` light / `#111113` dark with `1px` right hairline) + fluid main pane. Gives the Light / Dark / System `ThemeToggle` generous breathing room with zero crowding.
- **Tablet / Mobile (`< 1024px`):** Collapsible sidebar inside a `Sheet` drawer; split-view candidate screen stacks into tabs (`Review` / `Resume PDF`).
- **One primary CTA per view:** e.g., `New Job` on Jobs, `Upload Resume` on Dashboard & Candidates, `Save Changes` / `Generate Questions` inside contextual drawers.

---

## 5. Screen-by-Screen Design Specs

### 5.1 Login & Registration Screen (`/login`)
- Centered single card (`max-w-[400px]`, `rounded-[20px]`) on the theme canvas with a subtle top-right `ThemeToggle`.
- Minimal geometric brand mark, product name, concise subtitle ("Human-reviewed recruitment workspace").
- Clean segmented tabs: **Sign In** / **Create Account** (public self-signup enabled so reviewers can register and join the shared HR workspace).
- Email + Password (+ Full Name on sign up) inputs, single primary button, inline validation/error banner.
- Subtle footnote: "Shared HR workspace · Synthetic demo data only."

### 5.2 Dashboard (`/`)
- Compact `PageHeader` with greeting + single `Upload Resume` button.
- Quiet top-strip `AiNoticeBanner`: *"Decision support only — AI highlights evidence; HR makes every hiring decision."*
- 4 crisp KPI cards (`Open Jobs`, `Total Applications`, `Pending Review`, `Human Verified`) with tabular numbers — no distracting charts unless helpful later.
- 2-column balanced layout:
  - Left (wider): **Recent Applications** clean table (candidate name, target job, status pill, transparent match %, review link).
  - Right (narrower): **Open Jobs** concise cards with applicant counts and quick link to view applicants.

### 5.3 Jobs Page (`/jobs`) & Job Detail (`/jobs/:id`)
- Grid/list of minimal `JobCard` components: Title, Department · Location, Status pill, required/preferred skill counts, total applicants.
- **`JobFormDialog`**: Clean modal to add/edit title, department, location, min experience, description, and interactive skill chips (split clearly into **Required Skills** vs. **Preferred Skills**).
- **Job Detail**: Shows job summary, expandable **`SkillWeightEditor`** (clean sliders showing live formula, e.g., *Required 75% · Preferred 25%*), and filtered candidate table for that job + `Upload Resume` CTA pre-selecting that job.

### 5.4 Resume Upload Dialog (`ResumeUploadDialog`)
- Triggered from Dashboard, Jobs, or Candidates.
- Select target Job opening → spacious dashed dropzone (`PDF only · Max 10 MB`).
- Shows uploaded filename, file size, client-side validation errors, and clean step progress:
  1. `Uploading securely…`
  2. `Extracting resume text…`
  3. `Matching skills & gathering evidence…`
  4. `Ready for human review` (auto-offers button to open the candidate profile).
- On error (e.g., scanned PDF or API failure), displays a calm inline error with a `Retry` button.

### 5.5 Candidates Directory (`/candidates`)
- Single clean filter bar card (`CandidateFilters`): Search input, Job select, Skill multi-select popover, Status select, and a subtle `Clear filters` link when active.
- Minimal hairline `CandidateTable` (zero zebra stripes, generous row height `56px`, subtle row hover):
  - Candidate (Name + email/current title)
  - Job Opening
  - Key Skill Alignment (compact inline counts: e.g., `5 matched · 1 partial · 2 missing`)
  - Match % (`MatchRing` miniature + tooltip showing exact weighted formula)
  - Verification (`AI-Suggested` vs. `Human-Verified` micro-pill)
  - Status (`StatusBadge`)
  - Flags (tiny amber duplicate indicator icon with tooltip if flagged)

### 5.6 Candidate Review Workspace (`/candidates/:id`) — *Signature Screen*
- **Split-view layout on desktop** (resizable or clean `55% / 45%` grid):
  - **Left Pane (Review & Evidence)** with compact header: Candidate Name, Target Job, `MatchRing` with formula tooltip, manual **`StatusControl`** dropdown, and `AiNoticeBanner`.
    - Non-blocking **`DuplicateAlert`** banner if hash/email/name matches another application (links directly to that record).
    - Segmented **`Tabs`**:
      1. **`Overview`:**
         - **Readable Evaluation Summary** card with key bullet highlights; each bullet carries an expandable/italicized verbatim quote from the resume.
         - **Candidate Profile** card (name, email, phone, location, years of experience, education, extracted skills, work history) with inline **Edit** mode so HR can correct any extracted field. Saving flips verification state to `Human-Verified`.
      2. **`Skills Match`:**
         - Grouped cleanly: **Matched**, **Partial**, **Missing** (with required/preferred tag).
         - Each row shows: skill name, verbatim quote inside a delicate left-bordered quote block, AI reasoning, source tag (`AI` vs. `Human`), and a quiet **Override** control (`Matched` / `Partial` / `Missing` + optional HR note).
         - Live formula bar at top: shows exact calculation so the percentage is 100% transparent.
      3. **`Interview Questions`:** *(Bonus)*
         - One-click `Generate Questions` (or `Regenerate`).
         - Clean cards grouped by `Technical`, `Experience`, `Gap Probe`, `Behavioral` with a subtle *"What to listen for"* helper note.
      4. **`Notes & History`:**
         - Private HR notes textarea (auto-save or explicit save) + compact chronological `AuditHistory` showing uploads, AI runs, field corrections, skill overrides, and status changes.
  - **Right Pane (Original Resume PDF):**
    - Embedded **`PdfPreviewPane`** via short-lived signed URL with toolbar (Filename, `Open in new tab`, collapse/expand toggle).
    - Lets HR verify every AI quote directly against the source document in seconds.

---

## 6. Component Inventory (Consistent Reuse Map)

| Category | Components |
| --- | --- |
| **shadcn/ui Base (`src/components/ui/`)** | `Button`, `Badge`, `Card`, `Dialog`, `Sheet`, `Input`, `Textarea`, `Label`, `Select`, `Slider`, `Tabs`, `Table`, `Tooltip`, `Skeleton`, `Separator`, `Alert`, `Sonner` |
| **Layout (`src/components/layout/`)** | `AppShell`, `SidebarNav`, `PageHeader`, `AuthGuard` |
| **Shared (`src/components/shared/`)** | `EmptyState`, `ErrorBanner`, `ErrorBoundary`, `StatusBadge`, `AttributionBadge`, `MatchRing`, `AiNoticeBanner`, `ThemeToggle`, `PageSkeletons`, `ConfirmDialog` |
| **Domain (`src/components/{jobs,candidates,review}/`)** | `JobCard`, `JobFormDialog`, `JobStatusSelect`, `SkillWeightEditor`, `ResumeUploadDialog`, `CandidateFilters`, `CandidateTable`, `ProfileSummaryCard`, `SkillMatchList`, `EvaluationSummary`, `DuplicateAlert`, `InterviewQuestions`, `PdfPreviewPane`, `StatusControl`, `AuditHistory` |

### Standard Icon Mapping (`lucide-react`)

| Concept | Icon |
| --- | --- |
| Overview / Dashboard | `LayoutGrid` |
| Jobs | `Briefcase` |
| Candidates | `Users` |
| Upload Resume | `Upload` |
| PDF File | `FileText` |
| Search | `Search` |
| Filters | `SlidersHorizontal` |
| AI Suggestion / Summary | `Sparkles` |
| Matched / Verified | `CheckCircle2` |
| Partial / Needs Review | `AlertCircle` |
| Missing Requirement | `MinusCircle` |
| Duplicate Warning | `Copy` |
| Edit / Override | `Pencil` |
| Interview Questions | `MessageSquareText` |
| Audit History | `History` |
| Sign Out | `LogOut` |

---

## 7. Accessibility & Quality States

- **Keyboard Navigation:** Every dialog, dropdown, tab, slider, and override control is Radix-powered and keyboard navigable with visible focus rings.
- **Contrast:** All text tokens meet WCAG AA (`≥ 4.5:1`); status pills never rely on color alone (always paired with text + icon).
- **Loading States:** Use calm `Skeleton` blocks matching the final layout geometry — avoid jarring full-page spinners.
- **Empty States:** Every list view has a purposeful `EmptyState` with 1–2 lines of guidance and a single CTA.
- **Error States:** Inline, actionable, plain-language copy (`ErrorBanner` with optional `Retry`), never raw JSON dumps.

---

## 8. Decision-Support Copywriting Guidelines

| Avoid (Automated Decision Tone) | Prefer (Human-Review Tone) |
| --- | --- |
| "Reject Candidate" / "Auto-Disqualified" | "Not Proceeding" *(manual HR status)* |
| "Best Candidate" / "Rank #1" | "82% Skill Alignment (4/5 required)" |
| "AI Score: 42% (Fail)" | "42% Skill Alignment · 3 required skills not found in resume" |
| "Candidate lacks leadership" | "No explicit evidence of leadership found — consider probing in interview" |
| "AI Verdict: Hire" | "AI-Suggested Summary · Verify against original PDF" |

---

## 9. Responsive Behavior (Mandatory on Every Screen)

Every page, dialog, table, filter bar, and split-view workspace must remain clean, legible, and touch-friendly from `375px` mobile up to ultra-wide desktop monitors—zero horizontal page overflow, zero clipped text, and comfortable `44px` tap targets on mobile.

| Breakpoint | Behavior |
| --- | --- |
| **`≥ 1280px` (Desktop)** | Fixed `244px` sidebar, 4-col KPIs, full 55/45 split-view on Candidate Detail, full data tables |
| **`1024px–1279px` (Laptop)** | Fixed `244px` sidebar, 2-col or 4-col KPIs, 55/45 split-view |
| **`768px–1023px` (Tablet)** | Compact top bar + slide-out sidebar drawer (`Sheet`), 2-col KPIs, 2-col job cards, Candidate Detail toggles cleanly between `Review` & `PDF` tabs |
| **`< 768px` (Mobile)** | Top bar + drawer nav, stacked `1-col` KPIs/forms/filters, Candidate & Recent tables adapt to crisp stacked cards (or clean horizontally scrollable wrapper where tabular alignment is best), dialogs fit viewport with scroll |

---

## 10. Confirmed Design Decisions

- **Component library & icons:** **shadcn/ui** components + **Lucide React** icons everywhere.
- **Theme:** **Light / Dark / System** mode with instant persistence and no flash on load.
- **Navigation:** Fixed compact **left sidebar** (`244px`) on desktop, collapsible `Sheet` drawer on tablet/mobile.
- **Responsiveness:** Required on **every screen and modal** across mobile, tablet, laptop, and desktop.
