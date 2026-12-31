# AquaLog AI

Phase two local implementation is complete. All local regression suites passed on 31 December 2026. Groq is the default provider.

## Implemented
- React/Vite frontend, Express API and persistent MongoDB demo and live modes.
- Auth, three roles, asset registry, GIS layers, QR labels and inspections.
- Issue intake, duplicate support, evidence, work orders, verification, history and notifications.
- Groq with optional Gemini, 16 scoped Aqua tools, consented photo and voice intake, semantic matching, comparisons, advisory guidance, weighted risk explanations and reports.
- Installable PWA, user-scoped IndexedDB drafts and foreground synchronization.
- Documentation, deployment templates and local tests.

## Verification
Lint, strict TypeScript, production build, 26 Vitest tests, 10 Chrome scenarios and the compiled API restart check passed. Eight opt-in synthetic Groq scenarios passed across the initial and targeted retry runs. See [the test report](docs/TEST_REPORT.md) for automated and synthetic live evidence.

## Remaining external checks
- Verify authenticated Cloudinary, configure SMTP and provision the chosen production MongoDB host before external deployment. Gemini is optional.
- Verify HTTPS origins, installed mobile behavior, real cameras, matched maintenance evidence, multilingual speech, GPS and printed labels on campus devices.
- Supply a surveyed boundary, asset verification samples and an independent baseline before evaluating impact.

## Known limits
Single-server scheduling and in-process rate limits. Scoped snapshot filtering in the browser. Separate database writes for some audit and notification operations. Local jobs synchronize when the app is open and connected. No live external deployment has been made.

## Phase two recovery · 31 December 2026
- 1. Backed up 81 files in `.local/source-backup-20261231-221040.zip`. Refreshed production build and checked the WAV validator and empty staff guidance message.
- 2. Added field ownership, cancellation guards, content-bound draft reviews and server evidence checks. Added photo replacement, manual correction, draft and delayed-response browser tests.
- 3. Added six-turn, role-scoped tool context, authorized reference resolution and incremental responses during lookup. Added the five-turn critical drain scenario and cross-user, new-thread and clearing checks.
- 4. Added weighted contributor breakdowns, validated Groq explanations with server-inserted facts and a local fallback. The risk calculation is unchanged.
- 5. Added seven task-specific response and equipment profiles with mandatory escalation and qualified-personnel guidance. Added regression coverage for each category and invalid risk output.
- 6. Refined AI history, retry, cancellation, microphone and mobile states. Type checks, lint and 25 Vitest tests passed before the last UI adjustments.
- 7. Live Groq five-turn routing, risk generation and daily report passed on synthetic data. Provider throttled semantic verification.
- 7 continued. All nine browser scenarios passed. Live semantic, English, Hinglish and Whisper checks passed after cooldown. The first logo comparison failed provider JSON validation. Tightened the comparison prompt for a focused retry.
- 7 complete. Focused live comparison retry passed with the compact JSON prompt. All eight synthetic scenarios passed. The pair tested rejection of unrelated images only.
- 8. Updated setup and deployment templates, feature documentation, HTTP contracts, architecture, role guides, persistence notes and the five-minute demonstration. The verification table is in docs/TEST_REPORT.md.

- 9. All 26 Vitest tests passed, including the revoked-assignment scenario. TypeScript flagged the new browser test's nullable link. Replaced the unchecked attribute with a validated URL and started a clean verification run.

- 9 complete. Final build, restart, lint, TypeScript, 26 Vitest tests and all 10 Playwright scenarios passed. The extra browser scenario changed a photo without changing file metadata. The old review was discarded.
- 10. All 18 audited areas have local implementation and test evidence. Real-world model quality, devices and production integrations still require field validation. Start with `npm.cmd run dev` from the project root with local MongoDB running. Use [the five-minute walkthrough](docs/DEMO_SCRIPT.md). No external deployment was performed.

## Changed files compared with the source backup

- Backend in `backend/` — `ai.ts`, `assistant.ts`, `provider.ts`, `evidence.ts`, `insights.ts`, `risk.ts`, `work.ts`.
- Frontend in `frontend/src/` — `Report.tsx`, `core.tsx`, `AI.tsx`, `Voice.tsx`, `Tools.tsx`, `Assets.tsx`, `ai.css`.
- Shared and live checks — `shared/intelligence.ts`, `scripts/groq-smoke.ts`.
- Regression coverage in `tests/` — `ai.spec.ts`, `api.test.ts`, `groq.test.ts`.
- Configuration and overview — `.env.example`, `render.yaml`, `README.md`, `PROJECT_STATUS.md`.
- Guides in `docs/` — `AI_FEATURES.md`, `API.md`, `ARCHITECTURE.md`, `DATABASE.md`, `DEMO_SCRIPT.md`, `DEPLOYMENT.md`, `TEST_REPORT.md`, `USER_MANUAL.md`, `MAINTENANCE_MANUAL.md`, `ADMIN_MANUAL.md`.

The production build regenerates `dist/` and `frontend/dist/`. The working .env and dependency manifests were preserved.

