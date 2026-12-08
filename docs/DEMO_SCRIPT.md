# 2-minute demo script

## Public demo for judges

Open the [sample lost-item recovery](https://hack2skill-sandy.vercel.app/demo) to see the real scorer rank fictional reports and the ownership checker evaluate a sample answer. The sample illustrates the handover without writing to the database. It needs no account or Gemini key.

## Full walkthrough with configured services

The recording script below assumes a local instance with Supabase and Gemini configured. For an automated run with Supabase and no Gemini key, follow [local setup](RUNNING_LOCALLY.md) and run `npm run test:e2e -- --manual`.

**Before judging:** follow [the local setup guide](RUNNING_LOCALLY.md) to configure the services, apply the migrations, and start the app. Prepare demo photos and run `npm run seed:demo` once. Open two tabs:
1. http://localhost:3000/report/found (open the public report form)
2. http://localhost:3000/matches

Keep the lost bag's claim code from `.demo-claim.local` ready to paste. For a live run, keep the found-bag photo (from `test-images`) ready to upload.

| Time | Do | Say |
|---|---|---|
| 0:00 | Landing page | "Campuses lose thousands of items; matching is manual. We built four AI agents that do it end to end." |
| 0:10 | Dashboard | "Real Supabase data: lost, found, possible matches, recovered." Point at the DEMO badges: "seeded through the real pipeline, labelled as demo." |
| 0:20 | Tab 1: **Report found item**. Upload the bag photo and click **Fill details from photo (AI)** | "The Vision Agent sends the photo to Gemini and gets validated JSON: category, colour, brand only if a logo is visible, features." Fields fill in; edit any you like. |
| 0:40 | Fill the location ("Library 2nd floor"), click **Submit found report**, then **View report and Agent activity** | "Saved to Supabase Storage and Postgres, then the orchestrator ran Vision, then Detective." Show the **AI Vision analysis** card (model name and confidence) and the **Agent activity** panel with real inputs, outputs and durations. |
| 1:00 | Tab 2: **AI matches**. Open the bag ↔ bag card | "The Detective Agent's score is deterministic: attribute-based visual compatibility 35, description 25, category 15, location 15, time 10. Missing data is skipped, not penalised. Gemini only writes the explanation." Point at the breakdown bars, the reasons and the "Not verified" notice. |
| 1:20 | On the match page, paste the claim code → **Unlock verification** | "Only the person who reported the loss has this code. The questions come from private details the finder never sees, and the answers stay on the server." |
| 1:30 | Answer, for example "blue Spider-Man sticker" and "library card, Ananya", then **Submit answers** | "Checked on the server with fuzzy matching, 3 attempts, lockout. Passed, so the Recovery Agent moved it to recovery in progress." |
| 1:45 | Tab 2: **Recovery progress** | Show the case awaiting handover. The configured end-to-end test confirms return through the protected staff API, checks that both items become recovered, and verifies the audit events. |
| 1:55 | Close | "Four real agents, one orchestrator, no fake AI output, and privacy by design with RLS on every table." |

## Fallback plan (Gemini or network down)

- The demo records were created earlier by real Gemini runs. Their saved analysis, match, questions and agent logs are real, and they are labelled **DEMO**. Walk through those instead of uploading.
- If a live upload's AI analysis fails, the app says so and keeps the report. Fill the fields manually and say "this is the manual-entry fallback". Never present it as AI output.
- When the primary model is overloaded, the server retries once and then tries `GEMINI_FALLBACK_MODEL`. The model that actually answered is shown on the analysis card and in Agent activity.
- To reset: `npm run seed:demo:clean`, then `npm run seed:demo`.

## Known limitations (say them if asked)

- Reports can be reopened using the report link. Ownership verification uses a private claim code, and staff-only API operations use the configured admin passcode.
- Notifications are in-app records only (no email/SMS provider).
- Visual matching compares AI-extracted attributes, not image embeddings.
