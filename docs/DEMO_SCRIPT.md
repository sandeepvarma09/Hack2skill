# 2-minute demo script

**Before judging:** follow [the local setup guide](RUNNING_LOCALLY.md) to configure the services, apply the migrations, and start the app. Prepare demo photos and run `npm run seed:demo` once. Open three tabs:
1. http://localhost:3000/report/found (leave Google signed out to demonstrate guest reporting)
2. http://localhost:3000/matches
3. http://localhost:3000/admin (already logged in with `ADMIN_PASSCODE`)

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
| 1:45 | Tab 3: **Admin** → **Mark as returned** | "Staff confirm the physical handover. Both items become recovered, competing matches close, every step is logged, and in-app notifications are recorded." Show the **Recovery activity** and **Agent activity** sections. |
| 1:55 | Close | "Four real agents, one orchestrator, no fake AI output, and privacy by design with RLS on every table." |

## Fallback plan (Gemini or network down)

- The demo records were created earlier by real Gemini runs. Their saved analysis, match, questions and agent logs are real, and they are labelled **DEMO**. Walk through those instead of uploading.
- If a live upload's AI analysis fails, the app says so and keeps the report. Fill the fields manually and say "this is the manual-entry fallback". Never present it as AI output.
- When the primary model is overloaded, the server retries once and then tries `GEMINI_FALLBACK_MODEL`. The model that actually answered is shown on the analysis card and in Agent activity.
- To reset: `npm run seed:demo:clean`, then `npm run seed:demo`.

## Known limitations (say them if asked)

- Guest reports can be reopened using the report link. Optional Google sign-in links new reports to the reporter’s profile. Ownership verification uses a claim code, and staff access uses the configured admin passcode.
- Notifications are in-app records only (no email/SMS provider).
- Visual matching compares AI-extracted attributes, not image embeddings.
