# Lost & Found AI Detective

To get a local copy, run `git clone https://github.com/sandeepvarma09/Hack2skill.git`.

AI-powered lost-and-found platform for campuses. People report lost or found items with a photo; four specialised agents analyse the photo, find likely matches, verify ownership with private questions and coordinate the handover.

Hackathon prototype · Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (Postgres + Storage) · Google Gemini.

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

## Folder structure

```
supabase/migrations/   001_init · 002_match_details · 003_verification_recovery · 004_agent_runs_demo · 005_rate_limits
scripts/               e2e.mjs · seed-demo.mjs · seed-demo-clean.mjs · migrate.mjs · env.mjs
tests/                 scoring.test.mjs · verification.test.mjs
src/
  app/
    page.tsx                         landing page
    (app)/                           pages inside the sidebar shell
      dashboard/ report/lost/ report/found/ reports/[id]/ matches/ matches/[id]/ admin/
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
    supabase/     server + browser clients
  types/
```

## Known limitations (honest)

- Users sign in with **Google** (Supabase Auth); reports are linked to the account and listed on the profile page. Ownership claims still use a one-time **claim code**, and staff use a shared **ADMIN_PASSCODE**; both are hackathon-grade.
- Notifications are stored in-app only (`notifications` table); no email/SMS provider is configured.
- "Visual" matching is **attribute-based visual compatibility** from the Vision Agent's extracted attributes, not image embeddings.
- Gemini availability affects the Vision step; when it fails, the report is still saved, the failure is shown, and fields can be entered manually.

## How Google Gemini is used

Gemini is called only from server code (`GEMINI_API_KEY` never reaches the browser), through the official `@google/genai` SDK. Every call uses **structured JSON output** (`responseMimeType: application/json` + a JSON schema generated from zod), and the reply is validated with zod before it is used.

| Where | What Gemini does | Input | Validated output |
|---|---|---|---|
| Vision Agent (`src/lib/agents/vision-agent.ts`) | Image understanding of the uploaded photo | Photo (inline image) + strict "describe only what is visible" instruction | category, object_type, colour[], brand ("Unknown" unless a logo is readable), shape, material, distinguishing features, observations, confidence |
| Verification Agent (`src/lib/agents/verification-agent.ts`) | Writes 3–5 ownership questions | Owner's private notes + public info marked "do not ask about this" | question, expected answer, accepted variants (answers stored server-only) |
| Detective Agent (`src/lib/agents/detective-agent.ts`) | Writes a short hedged explanation for the top match | The deterministic score breakdown and reasons | Plain text (the score itself never comes from the LLM) |

Reliability: each call has its own time limit; when the primary model (`gemini-4-hydrogen` by default) is overloaded or slow, the server falls back once to `GEMINI_FALLBACK_MODEL` (`gemini-3.5-flash-lite` by default). The model that actually answered is stored and shown in the UI ("Analysed by Google Gemini · model") and in the Agent activity log. If Gemini fails entirely, the report is still saved, the failure is shown, and the user can enter details manually; no AI output is ever faked.
