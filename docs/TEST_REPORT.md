# Verification report

31 December 2026 · Local Windows environment · Node 22.16.0 · npm 10.9.2 · MongoDB Community Server · Chrome via Playwright

| Command | Observed result |
| --- | --- |
| npm.cmd run lint | Passed |
| npm.cmd run typecheck | Passed separately and as part of the build |
| npm.cmd test | 26 passed across three files including revoked-assignment and cross-role follow-ups |
| npm.cmd run build | Passed. Verified updated WAV upload limits and empty-assignment guidance in the compiled output, with 32 PWA precache entries. |
| npm.cmd run test:e2e | 10 passed in Chrome against the production build in 2.1 minutes. Six AI journeys and four application journeys. |
| npm.cmd run test:restart | Passed. Sessions and complaint histories survived process replacement. |

The final key scan found no copy of the configured Groq credential in the compiled bundles, source, tests or documentation. The Render YAML parsed successfully and declares three model variables plus an externally supplied key.

## Scope

The API tests exercise public registration, cookie authentication, logout, password recovery, role checks, asset writes, GeoJSON, version conflicts, invalid images, protected downloads, duplicate matching, idempotency, assignment, acceptance, invalid state transitions, evidence, administrative verification, feedback, notification isolation, reopening and archive restrictions. Other checks cover React controls, risk normalization, assistant scoping, image consent and provider fixtures.

The browser suite runs against the compiled production client and a dedicated MongoDB test database. Groq credentials are blank in automated tests. Core journeys include the following.

1. Map heatmap, asset search, detail page, record-grounded Aqua response, admin pages, board and calendar navigation.
2. Landing and dashboard rendering at 1440, 820 and 390 pixels. Screenshots were visually reviewed. Map tile delivery was checked after correcting the test-host CSP.
3. Separate student, administrator and staff sessions. A mobile-sized student view uploaded an image, selected a map position and submitted a blockage. The dashboard updated, the administrator assigned work, staff accepted it and attached proof, and the administrator verified. The student reviewed the notification and history after reload. The test checked asset health, QR rendering and CSV/PDF downloads.
4. Offline production service worker reload, local photo submission, queued state through a second offline reload, automatic synchronization and a manual retry with exactly one complaint stored.

Additional scenarios cover AI image retry and microphone input, before and after review, all five report controls, PDF and CSV downloads, assistant threads and clearing, risk display, staff task guidance, draft restoration, manual correction, photo replacement, mismatched bytes with identical file metadata and late responses. Browser AI controls use fixtures. API tests exercise MongoDB with mocked provider responses, including the full five-question follow-up scenario, account and thread isolation, grounding and invalid-response fallback. Tests never require existing campus records.

The screenshot suite writes to .local. Rebuild before rerunning Playwright. Test databases are isolated from the local demo. Earlier interrupted or failed browser runs may leave process-specific aqualog_e2e_ databases or orphaned local fixture images.

## Live Groq checks

The opt-in script `scripts/groq-smoke.ts` uses loopback MongoDB with an empty, uniquely named database for conversation, risk and report checks. The application demo and live databases are never selected. The script logs test outcomes and aggregate usage. Run only named cases to limit spend, for example `node --import tsx scripts/groq-smoke.ts risk`.

| Case | Observed result on synthetic input |
| --- | --- |
| conversation | Passed five successive Groq tool calls with authorized MongoDB reference resolution. The result retained the sample drain through condition, inspection, complaint and recommendation turns. |
| risk | Passed with validated slots and the original calculated score. No fallback was used. |
| report | Passed daily summary and synthetic complaint row checks. |
| semantic | A 429 stopped the first batch. The retry selected the correct obstruction and excluded a different fault. |
| english, extract | Passed English and Hinglish text extraction. The Hinglish sample produced the hostel location, description and blockage category. |
| speech | Passed English synthetic WAV recognition. The local fixture is excluded from version control and guarded by a content hash. |
| pair | The first response failed provider JSON validation. After requesting concise output, the labeled app icon and flipped icon did not receive approval. |

These are limited integration checks. They do not measure classification accuracy or establish that repair work is complete. No private photos, personal recordings or operational complaint records were sent to Groq. Realistic paired images and live Cloudinary retrieval still need verification.

## External and device checks

Use consented test material to evaluate drainage categories, comparable and mismatched work sites, noisy recordings, Hindi, Hinglish and Kannada transcription, microphone denial, mobile cameras, GPS, QR labels and installed PWA behavior. Check SMTP delivery, authenticated Cloudinary media, hosted HTTPS and Atlas separately. Optional Gemini access, load tests and recovery from partial multi-document writes remain outside these checks. No deployment or environmental impact claim is implied.
