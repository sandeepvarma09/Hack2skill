# Supabase setup

1. Create a project at https://supabase.com/dashboard → **New project** (any name/region).
2. Copy the Project URL, the anon/publishable key and the service_role key into `.env.local` (see [ENVIRONMENT.md](ENVIRONMENT.md)).
3. Open **SQL Editor → New query** and run each file in order, one at a time (each is safe to re-run):
   1. `supabase/migrations/001_init.sql`: `items`, `item_private_details`, `matches`, RLS, `item-images` bucket
   2. `supabase/migrations/002_match_details.sql`: score breakdown, reasons, confidence, explanation source
   3. `supabase/migrations/003_verification_recovery.sql`: workflow status, claim code hash, questions, secrets, attempts, recovery events, notifications
   4. `supabase/migrations/004_agent_runs_demo.sql`: `agent_runs` activity log, `items.is_demo` / `demo_key`
   5. `supabase/migrations/005_rate_limits.sql`: shared rate limiter (`rate_limits` + `hit_rate_limit()`, service role only)
   6. `supabase/migrations/006_active_match_candidates.sql`: partial index for active reports by type and report time

   Or run them all at once with `npm run db:migrate` after adding `SUPABASE_ACCESS_TOKEN` (or `SUPABASE_DB_URL`) to `.env`.
4. Check **Storage**: bucket `item-images` exists, is public, has a 5 MB limit and allows jpeg/png/webp.
5. Restart `npm run dev`.

## Security model

| Table | anon / authenticated (browser key) | Server (service role) |
|---|---|---|
| `items` | read only | read/write |
| `item_private_details`, `rate_limits`, `matches`, `verification_questions`, `verification_secrets`, `verification_attempts`, `recovery_events`, `notifications`, `agent_runs` | **no access** (RLS on, no policies) | read/write |
| Storage `item-images` | public read of photos, **no upload** | upload/delete |

Expected answers live only in `verification_secrets`; claim codes are stored only as SHA-256 hashes.

## Verify RLS

With the dev server running and all keys filled:

```powershell
npm run test:e2e
```

The script checks, using only the anon key, that the private tables are unreadable and that items cannot be inserted or updated. It also checks that the bucket rejects uploads. It deletes its own test records afterwards.
