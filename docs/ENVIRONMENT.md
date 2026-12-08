# Environment variables

Put values in `.env.local` (or `.env`) in the project root. Both are git-ignored. `.env.local` overrides `.env`; an **empty** `NAME=` line in `.env.local` also overrides `.env`, so delete or comment out placeholders you don't use. Restart `npm run dev` after any change.

| Variable | Required | Exposed to browser? | Where to get it |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes (safe) | Supabase dashboard → Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) | yes | yes (safe, RLS-limited) | Project Settings → API Keys → anon / publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | **no, server only** | Project Settings → API Keys → service_role / secret key |
| `GEMINI_API_KEY` | yes for AI | **no, server only** | https://aistudio.google.com/apikey → Create API key |
| `GEMINI_MODEL` | no | no | Override the model id. Default is `DEFAULT_GEMINI_MODEL` in `src/lib/env.ts` |
| `GEMINI_FALLBACK_MODEL` | no | no | Model tried when the primary returns 429/5xx (default in `src/lib/env.ts`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for setup only | **no** | Google Cloud Console → Credentials → OAuth client (Web). Used once by `npm run auth:configure` to enable Google sign-in in Supabase; the app itself never reads them. Redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback` |
| `SUPABASE_ACCESS_TOKEN` | for setup only | **no** | https://supabase.com/dashboard/account/tokens. Used by `npm run db:migrate` and `npm run auth:configure` |
| `ADMIN_PASSCODE` | yes for admin | **no, server only** | Choose any value of at least 8 characters; staff log in with it at `/admin` |

Rules followed in the code:

- Server-only values are read only in server modules (`src/lib/env.ts`, `src/lib/supabase/server.ts`, `src/lib/auth/*`). These functions throw if run in a browser.
- Every value is validated with zod. If Supabase values are missing, pages show "Supabase is not configured yet" and APIs return 503 instead of crashing.
- Never paste keys into chat, source files or `.env.local.example`.
