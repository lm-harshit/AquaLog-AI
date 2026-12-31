# HTTP and event contract

Paths below are relative to /api except GET /health. Send JSON and X-Aqua header 1 on mutations. Browser calls include credentials. Origin must equal CLIENT_URL. Failure bodies use { "error": "message" }. Typical statuses are 400 for input, 401 for expired sessions, 403 for denied operations, 404 for inaccessible records, 409 for conflicts, 429 for throttling and 503 for unavailable providers.

| Method and route | Access and body |
| --- | --- |
| GET /health | Public database readiness, outside /api |
| GET /public | Public preview of registered assets and aggregate counts |
| POST /auth/register | name, email, password. Always creates a student |
| POST /auth/login | email, password |
| POST /auth/logout, /auth/refresh | Refresh cookie |
| POST /auth/forgot, /auth/reset | email or token and password |
| POST /auth/profile | name, alerts, optional current and password |
| POST /auth/users | Admin creates name, email, password, role |
| PATCH /auth/users/:id | Admin changes role and disabled |
| GET /data | Authenticated role-filtered snapshot and integration status |
| PUT /assets/:code | Admin supplies assetInput, version on edits |
| PATCH /assets/:code | Admin supplies archived boolean |
| POST /inspections | Admin or responsible staff, inspection schema with version and key |
| POST /photos | Authenticated multipart photo, 6 MiB maximum, JPEG/PNG/WebP |
| GET /photos/:key | Authorized JPEG stream |
| POST /duplicates | Student/admin report fields. Optional `semantic: true` compares redacted descriptions. `X-Aqua-Matching: local` indicates failure of external matching. |
| POST /issues | Student or admin, report schema with UUID key. Optional support code |
| PATCH /issues/:code | Permitted status, staff, priority, deadline, accept, category, note, action, internal, before or after |
| PATCH /notifications/:id | Mark own record read or use all |
| PUT /settings | Admin, settings schema including weights and boundary |
| POST /checks | Admin, asset code and reference coordinate pair |
| PUT /baseline | Admin, known, median hours and tolerance metres |
| GET /ai/status | Signed in. Add `?verify=1` to check model availability. Admin responses include model names and in-process usage counters. |
| POST /ai/analyze | Student/admin, one to three owned photo UUIDs in photos, consent true, optional refresh. Returns id, model, at and result. |
| POST /ai/compare | Admin, pending verification code, before and after UUIDs, consent true and optional refresh. Advisory only. |
| GET /ai/compare/:code | Admin, last ten comparisons for that complaint. |
| POST /ai/voice | Student/admin multipart WAV file audio, consent true, language auto/en/hi/kn. Returns transcript, optional fields, matches and possible warning. |
| POST /ai/ask | Signed in, question of 2–400 characters and optional thread UUID or default. Read as an incremental text/plain stream. |
| DELETE /ai/ask | Signed in. Supply ?thread=UUID or ?thread=default for one conversation. Omitting the filter clears the caller’s history. |
| POST /ai/risk | Signed in, active asset code, optional refresh. Returns sections, model and fallback flag. |
| POST /ai/guidance | Admin or assigned staff, complaint code, photo consent boolean, optional refresh. |
| POST /ai/reports | Admin, title from shared/intelligence.ts reportNames and optional refresh. Returns summary, table, model and timestamp. |
| GET /ai/reports | Admin, most recent 30 saved reports. |
| POST /ai/summary | Admin, ids array of 1–5000 complaint codes. Returns ordered, server-computed statements. |

Use `analysisId` on POST /issues to link a reviewed result. The owner, relevance and ordered re-encoded photo fingerprint must match. Changed evidence returns 409. All AI routes require a session. The shared AI budget is 18 requests per user per minute for inference, provider status and duplicate checks. Cache hits also use this budget. Cancellation closes the client request. A midstream failure closes the stream so the user can retry.

See shared/domain.ts for exact field schemas, allowed enums and defaults. Examples are exercised in tests/api.test.ts. Reports and QR labels are rendered locally from authorized data. The authenticated Socket.IO channel emits changed without record contents to affected users. Clients refetch the authorized snapshot.

```mermaid
stateDiagram-v2
  [*] --> Submitted
  Submitted --> UnderReview
  Submitted --> Assigned
  Submitted --> Rejected
  Submitted --> Duplicate
  UnderReview --> Assigned
  UnderReview --> Duplicate
  UnderReview --> Rejected
  Assigned --> InProgress
  Assigned --> Rejected
  InProgress --> PendingVerification
  PendingVerification --> InProgress
  PendingVerification --> Assigned
  PendingVerification --> Resolved
  Resolved --> Closed
  Resolved --> Reopened
  Closed --> Reopened
  Rejected --> Reopened
  Duplicate --> Reopened
  Reopened --> UnderReview
  Reopened --> Assigned
  Reopened --> Rejected
```
