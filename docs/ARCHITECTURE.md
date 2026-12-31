# System architecture

A single npm workspace shares TypeScript and Zod contracts across the browser, Express and scripts. React Router gates pages. TanStack Query manages the signed-in snapshot. Express repeats every authorization decision and Mongoose persists data. The deployed API is a long-running Node process with a Socket.IO server. Weather and inspection reminders run at startup and every 30 minutes.

```mermaid
flowchart LR
  React[React PWA] <--> DB[(IndexedDB)]
  React <--> API[Express and Socket.IO]
  React --> OSM[OpenStreetMap tiles]
  API <--> Mongo[(MongoDB)]
  API --> Router[Authenticated AI routes]
  Router --> Provider[Validation and provider adapter]
  Provider --> Groq[Groq text, vision and Whisper]
  Provider -. optional .-> Gemini
  Router --> Tools[Role-scoped read-only functions]
  Tools --> Mongo
  API --> Cloudinary
  API --> OpenMeteo
  API --> SMTP
```

## Report data flow

```mermaid
flowchart LR
  Form --> Validation[Shared validation]
  Validation --> Photos[Sharp re-encoding]
  Photos --> Store[Protected media]
  Store --> Consent{AI consent}
  Consent -->|yes| Vision[Groq suggestions]
  Consent -->|no| Review[Human review]
  Vision --> Review
  Review --> Matches[Geospatial matches]
  Matches --> Complaint
  Complaint --> Risk
  Complaint --> Notification
  Notification --> User
```

## Workflow sequence

```mermaid
sequenceDiagram
  actor Student
  participant API
  participant MongoDB
  actor Admin
  actor Staff
  Student->>API: Report with idempotency key
  API->>MongoDB: Save and audit
  API-->>Admin: Refresh scoped view
  Admin->>API: Assign staff and deadline
  API-->>Staff: New task
  Staff->>API: Accept and start
  Staff->>API: Notes and proof
  API-->>Admin: Request review
  Admin->>API: Verify or return for work
  API-->>Student: Status changed
```

## AI boundaries

Express validates the session before dispatching to AI routes. The provider receives minimized text and consented media. It can select a typed function but cannot issue database queries. Aqua resolves references within the current role and thread, then reads authorized records. The HTTP stream starts with scope, adds context after lookup and streams inspection rows from a cursor. Tool arguments are validated before execution. The final answer is recorded in MongoDB.

The weighted risk engine remains authoritative. The explanation layer inserts calculated facts into validated language from Groq. Manual intake, local duplicate checks, risk explanations and local assistant search can continue without provider credentials. [AI features](AI_FEATURES.md) describes the limits.

## Future IoT integration

A future ingestion service could accept timestamped, calibrated sensor readings with asset codes, units and quality flags into a separate collection. Check missing data, calibration and sensor drift against inspections before changing any scoring inputs. No hardware or sensor feed is connected today.

## Authentication

```mermaid
flowchart TD
  Login --> Check{bcrypt matches?}
  Check -->|yes| Session[Store hashed refresh token]
  Session --> Cookies[Set HTTP-only cookies]
  Cookies --> JWT{Active access token and session?}
  JWT -->|yes| RBAC[Current database role and object scope]
  JWT -->|no| Refresh{Unused valid refresh token?}
  Refresh -->|yes| Rotate[Consume old session]
  Rotate --> Session
  Refresh -->|no| Login
  Check -->|no| Login
```

## Offline sync

```mermaid
flowchart LR
  Form --> IndexedDB
  IndexedDB --> Draft
  Draft --> Edit
  Edit --> Queue
  IndexedDB --> Queue
  Queue --> Online{Online and signed in?}
  Online -->|yes| Upload[Upload local photos]
  Upload --> Submit[Submit stable key]
  Submit -->|success| Remove[Remove queue item]
  Submit -->|conflict| Review[Review and retry]
  Review --> Queue
  Online -->|no| Queue
```

Only static shell files enter the service worker precache. A user-specific inventory and pending work remain on-device. No tile prefetch or blanket API cache. Sign-out removes the inventory and current account key. Local drafts persist by owner. Browser storage is accessible to users with control of that browser profile. Use separate OS accounts on shared devices.

The initial deployment targets a campus-sized dataset. The scoped snapshot loads the full authorized set for local filtering, sorting, pagination and charts. Move to server-side pagination and aggregate pipelines before scaling beyond that use case.
