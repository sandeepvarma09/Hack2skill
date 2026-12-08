# Running locally (Windows PowerShell)

Use Node.js 24 with npm and Git. The CI workflow uses Node.js 24 for lint, type checking, unit tests and the production build.

```powershell
git clone https://github.com/sandeepvarma09/Hack2skill.git
cd Hack2skill
npm ci
Copy-Item .env.local.example .env.local
```

1. Fill `.env.local` (see [ENVIRONMENT.md](ENVIRONMENT.md)) and run the migrations (see [SUPABASE_SETUP.md](SUPABASE_SETUP.md)).
2. Start the dev server and open http://localhost:3000

```powershell
npm run dev
```

3. For optional demo data, create `test-images` next to the `Hack2skill` folder. Add photos with filenames containing `bag` (ideally two shots of the same bag), `wallet` and `bottle`. With the dev server running, open a second terminal in the repository root and run the seed command.

```powershell
npm run seed:demo
```

The lost bag's claim code is printed once and saved to `.demo-claim.local` (git-ignored). Remove the demo records with `npm run seed:demo:clean` (it deletes only `is_demo = true` rows).

## Checks

```powershell
npm run lint
npx next typegen
npx tsc --noEmit
npm run test:unit
npm run build
npm run test:e2e   # needs the dev server, configured services, current migrations and 2+ photos in ../test-images
```

## Test the manual reporting path

Configure Supabase and a local `ADMIN_PASSCODE`, run the migrations, and start the app with `GEMINI_API_KEY` unset. Run `npm run test:e2e -- --manual` in a second terminal. The script supplies synthetic photos, checks manual reporting and private ownership verification, exercises the protected recovery API, and cleans up its test reports.

## Production mode locally

```powershell
npm run build
npm start
```
