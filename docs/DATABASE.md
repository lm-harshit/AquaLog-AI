# Persistence

The selected database name overrides the path in MONGODB_URI. Development demo uses aqualog_demo. Live mode uses aqualog_live. Test processes have separate databases. The schema definitions and indexes are in backend/models.ts. IDs crossing collection boundaries are strings. Asset codes remain immutable and archives preserve history.

```mermaid
erDiagram
  USER ||--o{ SESSION : authenticates
  USER ||--o{ COMPLAINT : reports
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ CHATSESSION : asks
  USER ||--o{ PHOTO : uploads
  ASSET o|--o{ COMPLAINT : concerns
  ASSET ||--o{ INSPECTION : receives
  ASSET ||--o{ VERIFICATIONRECORD : checks
  ASSET ||--o| RISKASSESSMENT : scores
  COMPLAINT ||--o{ EVENT : embeds
  COMPLAINT ||--o| WORKORDER : embeds
  COMPLAINT o|--o| AIANALYSIS : reviews
  COMPLAINT ||--o{ AICOMPARISON : compares
  USER ||--o{ AIREPORT : generates
```

A complaint embeds the current maintenance assignment, deadline, acceptance, response and verification times plus a chronological array of events, internal notes and public comments. This keeps each status change and its event in a single document update. Optimistic filters compare previous status and updatedAt. Inspections use asset version checks. Additional notification, inspection and audit writes use separate operations so failures between writes require reconciliation.

GeoJSON stores Point coordinates in longitude, latitude order. Both locations have 2dsphere indexes. Codes and submission keys have unique indexes. Geospatial matching applies a metre radius, 30-day cutoff and active state, followed by category, asset equality or configurable word-set overlap. A match does not block filing. Sessions carry a TTL index and are also checked for expiry on access. Times are ISO UTC strings and calendar cutoffs use India time.

System settings, the evaluation baseline and weather by center use unique keys. Assessment snapshots are refreshed periodically. The API computes current condition and score on read. Back up MongoDB and protected photos together.
Analysis records store the model, time, owner, suggestion, evidence fingerprint and human corrections. Comparison records reference both photos and preserve the advisory result. AI reports store a summary and source rows. Chat records identify the owner, role and thread. Draft photo hashes and field sources stay in browser storage. The voice route processes audio in memory. No raw speech collection is created.

