# Lost & Found AI Detective

To get a local copy, run `git clone https://github.com/sandeepvarma09/Hack2skill.git`.

AI-powered lost-and-found platform for campuses. People report lost or found items with a photo; four specialised agents analyse the photo, find likely matches, verify ownership with private questions and coordinate the handover.

Hackathon prototype · Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres + Storage) · Google Gemini.

## Problem statement and acceptance checks

Campus lost-and-found records are often scattered across desks and chats. A description or photo can point to a likely match, but a match alone cannot establish ownership or confirm that an item was returned. The app gives students and staff a single workflow from report to handover.

| Outcome | What to verify | Implementation |
|---|---|---|
| Capture lost and found reports | Submit a photo and item details without an account. Save the report link for later. A lost report also issues a private claim code. | [Report API](src/app/api/reports/route.ts) · [Report form](src/components/reports/report-form.tsx) |
| Identify likely matches | Open AI matches to inspect the ranked candidates, score breakdown and available signals. A dissimilar item should rank below a near match or be excluded. | [Detective Agent](src/lib/agents/detective-agent.ts) · [Scoring tests](tests/scoring.test.mjs) |
| Verify ownership privately | Use the lost report’s claim code to open the questions. A wrong answer starts a cooldown, while a correct answer can advance the case. Incomplete evidence can go to staff review. | [Verification Agent](src/lib/agents/verification-agent.ts) · [Verification tests](tests/verification.test.mjs) |
| Coordinate and confirm return | The recovery timeline shows status changes. The configured end-to-end script checks staff review and confirms return through the protected staff API. | [Recovery Agent](src/lib/agents/recovery-agent.ts) · [Workflow rules](src/lib/agents/workflow.ts) |
| Explain how agents contributed | Inspect the Agent activity and AI analysis panels for the model or fallback used and the recorded outcome. Private answers and claim codes stay out of agent logs. | [Orchestrator](src/lib/agents/orchestrator.ts) · [Log sanitiser](src/lib/agents/sanitize.ts) |

For a manual walkthrough, follow the [two-minute demo](docs/DEMO_SCRIPT.md). For an automated live run, follow [local setup](docs/RUNNING_LOCALLY.md), then run `npm run test:e2e` with the configured test services and photos. The [end-to-end script](scripts/e2e.mjs) checks report creation, ranking, attempt cooldown, staff review, return, and data access boundaries. Run `npm run test:unit` without service credentials to verify scoring, workflow, answer checks, and log redaction.

## Evaluate without a Gemini key

Run `npm ci` and `npm run test:unit` to check deterministic matching, ownership answers, recovery transitions, and log redaction. The unit tests use no service credentials. The [CI workflow](.github/workflows/ci.yml) also checks lint, types, and the production build.

Without Gemini, reporters enter item details manually. Photos are saved with reports, matching uses the supplied fields, and ownership verification uses a question based on the reporter’s private details or routes the case to staff review. The manual path still uses Supabase for data and photos. For a configured test backend, `npm run test:e2e -- --manual` exercises guest reporting, matching, verification, and staff-confirmed recovery with synthetic photos and no Gemini key. See [local setup](docs/RUNNING_LOCALLY.md).

### Browser regression checks

[GitHub CI](.github/workflows/ci.yml) runs Chromium against the production build at a mobile viewport. It checks guest form validation and focus, photo selection and removal, preservation of typed details during photo suggestions, and focus on the saved-report confirmation. The successful submission and photo suggestion use controlled API responses. A separate test sends invalid and incomplete requests to the real report API. These checks run without Supabase or Gemini credentials.

## Judging evidence

| Criterion | Code and verification |
| --- | --- |
| Code quality | The [orchestrator](src/lib/agents/orchestrator.ts) coordinates agents. The [scorer](src/lib/matching/scoring.ts) and [ownership answer checks](src/lib/verification/answers.ts) are deterministic and unit-tested. CI checks lint, types, and the production build. |
| Security | The server keeps ownership notes and expected answers private. [Verification tests](tests/verification.test.mjs) check public field exclusions and sensitive log redaction. |
| Efficiency | Intake reuses persisted data, matching normalizes the incoming report once, and the [active candidate index](supabase/migrations/006_active_match_candidates.sql) supports the database filter. See [Performance checks](#performance-checks) for the fixture sizes and timings. |
| Testing | [GitHub CI](.github/workflows/ci.yml) runs unit tests and [Chromium checks](tests/report-browser.test.mjs) covering guest reporting, validation, photos, and API error responses. |
| Accessibility | The [report form](src/components/reports/report-form.tsx) connects each error or hint to its control. The Chromium suite checks skip navigation, mobile drawer focus and Escape, and scans six public routes for accessibility and horizontal overflow at 320 px. |
| Problem alignment | Open the [live sample case](https://hack2skill-sandy.vercel.app/demo) to see ranked matching and an answer check on fictional data, or follow the [two-minute walkthrough](docs/DEMO_SCRIPT.md) for the full workflow. |

## Architecture

```mermaid
flowchart LR
  UI[Next.js pages] -->|POST /api/reports| API[Route handlers<br/>zod validation, auth checks]
  API --> ORCH[Orchestrator<br/>src/lib/agents/orchestrator.ts]
  ORCH --> V[Vision Agent<br/>Gemini image → JSON]
  ORCH --> D[Detective Agent<br/>deterministic weighted score]
  ORCH --> VER[Verification Agent<br/>questions from private notes]
  ORCH --> R[Recovery Agent<br/>state machine + notifications]
  V --> GEM[(Gemini API)]
  D -.explanation text only.-> GEM
  VER -.question writing.-> GEM
  ORCH --> LOG[(agent_runs log)]
  API --> DB[(Supabase Postgres<br/>RLS on every table)]
  API --> ST[(Supabase Storage<br/>item-images)]
```

| Agent | File | What it really does |
|---|---|---|
| Vision | `src/lib/agents/vision-agent.ts` | Sends the photo to Gemini with a strict JSON schema; output validated with zod and saved to `items.ai_analysis`. |
| Detective | `src/lib/agents/detective-agent.ts`, `src/lib/matching/scoring.ts` | Scores lost/found pairs deterministically (visual attributes 35, description 25, category 15, location 15, time 10). Missing signals are excluded, not counted as mismatches. Gemini only writes the explanation text. |
| Verification | `src/lib/agents/verification-agent.ts` | Generates ownership questions from the owner's private notes, rejects questions answerable from public info, checks answers on the server (fuzzy matching, 3 attempts, lockout). |
| Recovery | `src/lib/agents/recovery-agent.ts`, `src/lib/agents/workflow.ts` | Owns every workflow transition (`potential_match → verification_pending → verification_passed / manual_review → recovery_in_progress → recovered / rejected`), updates items, logs events, stores in-app notifications. |
| Orchestrator | `src/lib/agents/orchestrator.ts` | Sequences the agents, isolates failures, writes a sanitised `agent_runs` row per invocation (shown in the Agent activity panels). |

## Quick start (Windows PowerShell)

```powershell
npm install
Copy-Item .env.local.example .env.local   # then fill the values, see docs/ENVIRONMENT.md
npm run dev                               # http://localhost:3000
```

Run the SQL migrations first: see [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve production |
| `npm run lint` | ESLint |
| `npm run test:unit` | Scoring, verification, workflow and sanitiser unit tests (no keys needed) |
| `npm run db:migrate` / `npm run db:verify` | Apply / verify migrations (needs `SUPABASE_ACCESS_TOKEN` or `SUPABASE_DB_URL`) |
| `npm run test:e2e` | Full real workflow against the running server; cleans up its records |
| `npm run seed:demo` / `npm run seed:demo:clean` | Create / delete the 4 DEMO records through the real pipeline |

## Docs

- [Environment variables](docs/ENVIRONMENT.md)
- [Supabase setup](docs/SUPABASE_SETUP.md)
- [Running locally](docs/RUNNING_LOCALLY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [2-minute demo script](docs/DEMO_SCRIPT.md)

## Performance checks

- Matching reuses the new report’s normalized fields across all candidates and counts text overlaps without sorting them unless they are shown as explanations. On a local fixture with 200 candidates, median time for 130 rankings dropped from 862 ms to 437 ms across five runs. The scores, reasons, and ranking order matched the earlier implementation on the comparison fixtures.
- The dashboard loads five recent matches and requests the pending total without fetching those rows. The Detective Agent loads only the columns it needs to reuse saved explanations.
- Intake reuses the submitted report and the match rows returned by the upsert. A strong match can reach verification without three follow-up reads. The [candidate index](supabase/migrations/006_active_match_candidates.sql) supports the active-report date filter.
- Answer verification uses one edit-distance buffer and skips comparisons that cannot reach the required similarity. In a local benchmark of 200 checks on a long mismatched answer, median time dropped from 167 ms to 7 ms across five runs. A separate comparison preserved edit distances and verification outcomes across 144 fixture pairs.
- Recovery advances both reports in one guarded database update. A stale update cannot move a returned or closed report back into verification.

## Folder structure

```
supabase/migrations/   001_init · 002_match_details · 003_verification_recovery · 004_agent_runs_demo · 005_rate_limits · 006_active_match_candidates
scripts/               e2e.mjs · seed-demo.mjs · seed-demo-clean.mjs · migrate.mjs · env.mjs
tests/                 scoring.test.mjs · verification.test.mjs
src/
  app/
    page.tsx                         landing page
    (app)/                           pages inside the sidebar shell
      dashboard/ report/lost/ report/found/ reports/[id]/ matches/ matches/[id]/
      layout.tsx loading.tsx error.tsx
    api/
      reports/ (+ [id], [id]/status, [id]/analyze, [id]/match, [id]/matches, [id]/agent-activity)
      matches/ (+ [id]/verification, [id]/verification/answers, [id]/verification/generate,
                  [id]/activity, [id]/agent-activity)
      admin/ (session, review-queue, matches/[id]/review, matches/[id]/recovered)
      vision/analyze/
  components/  ui/ layout/ reports/ matches/ dashboard/ agents/ admin/
  lib/
    agents/       orchestrator, vision, detective, verification, recovery, workflow, sanitize, schemas
    matching/     scoring.ts (pure, deterministic)
    verification/ answers.ts (pure answer checking)
    db/           data layer (server only, service role)
    auth/         admin passcode session, claim codes
    supabase/     data clients
  types/
```

## Known limitations (honest)

- Public reporting is account-free. Save the report link for later. Ownership verification uses a private **claim code** displayed once when the lost report is created. Staff-only API operations require **ADMIN_PASSCODE**.
- Notifications are stored in-app only (`notifications` table); no email/SMS provider is configured.
- "Visual" matching is **attribute-based visual compatibility** from the Vision Agent's extracted attributes, not image embeddings.
- Gemini availability affects the Vision step; when it fails, the report is still saved, the failure is shown, and fields can be entered manually.

## How Google Gemini is used

Gemini runs on the server through the `@google/genai` SDK. Vision and Verification request structured JSON and validate it with Zod. Detective requests a short plain-text explanation of a score the application has already calculated. The API key stays on the server.

| Where | What Gemini does | Input | Validated output |
|---|---|---|---|
| Vision Agent (`src/lib/agents/vision-agent.ts`) | Image understanding of the uploaded photo | Photo (inline image) + strict "describe only what is visible" instruction | category, object_type, colour[], brand ("Unknown" unless a logo is readable), shape, material, distinguishing features, observations, confidence |
| Verification Agent (`src/lib/agents/verification-agent.ts`) | Writes 3–5 ownership questions | Owner's private notes + public info marked "do not ask about this" | question, expected answer, accepted variants (answers stored server-only) |
| Detective Agent (`src/lib/agents/detective-agent.ts`) | Writes a short hedged explanation for the top match | The deterministic score breakdown and reasons | Plain text (the score itself never comes from the LLM) |

Reliability: each call has its own time limit; when the primary model (`gemini-4-hydrogen` by default) is overloaded or slow, the server falls back once to `GEMINI_FALLBACK_MODEL` (`gemini-3.5-flash-lite` by default). The model that actually answered is stored and shown in the UI ("Analysed by Google Gemini · model") and in the Agent activity log. If Gemini fails entirely, the report is still saved, the failure is shown, and the user can enter details manually; no AI output is ever faked.
