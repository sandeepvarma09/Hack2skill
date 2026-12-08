# Deployment (Vercel)

1. Push the repository to GitHub. `.env`, `.env.local` and `.demo-claim.local` are git-ignored; check with `git status` that none of them is staged.
2. On https://vercel.com → **Add New → Project** → import the repository. The framework is detected as Next.js; keep the default build command (`next build`).
3. In **Settings → Environment Variables**, add every variable from [ENVIRONMENT.md](ENVIRONMENT.md):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `ADMIN_PASSCODE` (server only; never prefix with `NEXT_PUBLIC_`)
   - optional `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`
4. Deploy. The Supabase project and migrations are shared with local development, so nothing else is needed on the database side.

## Time limits

Creating a report runs Vision, Detective and Verification in one request, which can take several Gemini calls. Report creation exports `maxDuration = 90` and the other Gemini routes `60` (seconds). Each Gemini attempt has its own time limit, and a slow or overloaded primary model falls back to `GEMINI_FALLBACK_MODEL`. If your Vercel plan allows a lower maximum, the platform caps it; when that happens the report is still saved before the AI steps, and the UI offers "Re-analyse".

## Notes

- `ADMIN_PASSCODE` protects `/admin` and all staff APIs. Use a strong value in production.
- Admin cookies are `httpOnly`, `sameSite=strict` and `secure` in production.
- Images are served from the public Supabase bucket; `next.config.ts` allows `*.supabase.co` for `next/image`.
