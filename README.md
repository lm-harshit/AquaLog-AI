# AquaLog AI

**AI-Powered Campus Water Body and Drainage Health Monitoring and Maintenance Platform**

BMS Institute of Technology and Management, Bengaluru · Computer Science and Engineering · Environmental Science BCSP508 · 2026–27

Archit Kumar, Lakshaya Garg, Harshit Raj and Arijit Chakraborty · Guide Dr. Bhavya G

A software-only GIS portal for a campus facilities team. Students pin drainage problems and submit evidence. Administrators assign and verify work. Maintenance staff record progress. All three roles have an authenticated map, asset records, notifications and the Aqua assistant. The application requires no sensors.

## Run on Windows 11

Use Node 24 LTS with npm, MongoDB Community Server or Docker Desktop, and Chrome for browser testing. The development machine used Node 22.16 with npm 10.9.2. Some dependency engines prefer Node 24. Run commands from the repository root. PowerShell may require npm.cmd when script execution is restricted.

```powershell
Set-Location C:\Projects\AquaLog
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
Get-Service MongoDB
npm.cmd run dev
```

For a fresh checkout only, install dependencies with `npm.cmd ci` first. A new empty demo environment can be initialized once with `npm.cmd run seed`. Existing installations can start directly without seeding. For a stopped local MongoDB service use Start-Service MongoDB from an elevated PowerShell session. Alternatively, instead of installing the Windows service, run the included Docker service before seeding.

```powershell
docker compose up -d mongo
```

Choose one MongoDB instance on port 27017. Docker stores data in a named volume. The application uses the local MongoDB server by default, generates a private development signing secret in .local, and keeps demo and live databases separate.

- [Application](http://localhost:5173) and [demo login](http://localhost:5173/login)
- [API health](http://localhost:4000/health) and [public aggregate response](http://localhost:4000/api/public)
- Frontend requests use Vite's /api and /socket.io proxies locally. Use localhost consistently. Stop both development processes with Ctrl+C.

## Demo credentials

| Role | Email | Password |
| --- | --- | --- |
| Student | student@aqualog.test | AquaDemo!26 |
| Maintenance | staff@aqualog.test | AquaDemo!26 |
| Administrator | admin@aqualog.test | AquaDemo!26 |

Select a demo role and click Log in. The idempotent seed provisions 10 students, 5 maintenance accounts and 1 admin, 32 assets, 72 complaints, 232 inspections spanning more than 90 days, notifications and risk snapshots. Additional addresses use staff1 through staff4 and student1 through student9 at the same domain. All campus assets, events and statistics are fictional. The illustrative map is original artwork. The [OSM-derived campus reference](https://mapcarta.com/W133125316) and [institutional newsletter](https://bmsit.ac.in/pdfs/news-letter/August-2026.pdf#page=13) inform the starting center near 13.1339 N, 77.56802 E. Replace the approximate boundary and sample locations with field-verified records before operational use.

## Groq features

AquaLog uses the backend Groq SDK for image suggestions, evidence comparison, voice intake, semantic duplicate review, task guidance, risk explanations, reports and 16 read-only Aqua tools. Each status change still requires an authorized user. Follow the [feature guide](docs/AI_FEATURES.md) or [five-minute demonstration](docs/DEMO_SCRIPT.md). See [test results](docs/TEST_REPORT.md) for the boundary between synthetic live checks and browser fixtures.

## Configuration

Copy .env.example once and edit the root .env. Restart the server after edits. Never commit .env, credentials, generated secrets or uploads.

| Settings | Purpose |
| --- | --- |
| NODE_ENV, PORT, TRUST_PROXY | Process mode, API port and trusted proxy hops |
| MONGODB_URI | Local URI or Atlas connection string. The API explicitly selects aqualog_demo or aqualog_live |
| DEMO_MODE | true for local sample accounts, false for live operation. Production refuses demo mode |
| JWT_SECRET | Production signing key, at least 32 characters. Use a cryptographically random value |
| CLIENT_URL, APP_BASE_URL | Exact frontend origin for browser access and canonical URL for QR labels, without trailing slash |
| VITE_API_URL | Optional frontend API origin. Leave empty locally |
| AI_PROVIDER, GROQ_API_KEY | Default `groq`. Put the secret only in the root .env or backend secret store |
| GROQ_TEXT_MODEL | `openai/gpt-oss-120b` for tool calls, reports, explanations, matching and field extraction |
| GROQ_VISION_MODEL | `qwen/qwen3.8-27b` for images and pairs |
| GROQ_SPEECH_MODEL | `whisper-large-v3-turbo` for voice |
| GEMINI_API_KEY, GEMINI_MODEL | Optional alternative with AI_PROVIDER=gemini. Voice requires Groq |
| CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET | Authenticated photos. Development falls back to local files |
| WEATHER_API_URL | Open-Meteo forecast endpoint. Cache timestamp shown on weather page |
| SMTP_URL, MAIL_FROM | Password recovery mail. Localhost development has a local reset preview without SMTP |
| ADMIN_EMAIL, ADMIN_PASSWORD | Temporary live admin bootstrap values. Remove after use |

For [MongoDB Atlas](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/), restrict network access and use a database account authorized for the selected database. Use Aqua’s availability button to verify configured Groq models. For [Cloudinary](https://cloudinary.com/documentation/upload_images), obtain the cloud name and API pair and allow authenticated delivery. Use only authorized content. Local photography, manual reporting, rule-based risk and record search work without AI credentials. Production requires Cloudinary for uploads and SMTP for usable email recovery.

For a clean live inventory set DEMO_MODE=false and set ADMIN_EMAIL and ADMIN_PASSWORD for the initial bootstrap. Run npm.cmd run admin once, remove the bootstrap values and restart. Administrator and maintenance roles are never granted through public registration.

## Verification

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
npm.cmd run test:restart
```

The browser suite uses the latest production build on port 5180 and local MongoDB. Run the build first. Set PW_CHANNEL=msedge to use installed Edge. The restart check uses a disposable database on local MongoDB, port 5195 and the compiled server. npm.cmd run check runs lint, Vitest, build including type checks, and Playwright.

### Try the installable build locally

Stop npm run dev first. Build with npm.cmd run build. In two PowerShell tabs at the project root, start npm.cmd run server in the first tab and the following command in the second.

```powershell
npx.cmd --no-install vite preview --config frontend/vite.config.ts
```

Open http://localhost:5173, sign in, wait for the worker to install, then reload once before switching offline. Use the Offline queue page to verify recovery. Unregister the preview worker in Chrome DevTools under Application before returning to Vite development on the same port.

## Technology and structure

| Directory | Contents |
| --- | --- |
| frontend | React, Vite, TypeScript, Tailwind, Radix/Slot button composition, Lucide, Motion, Router, TanStack Query, React Hook Form, Leaflet, Recharts, Dexie and installable PWA |
| backend | Express, Mongoose, JWT cookies, bcrypt, role policies, Socket.IO, Sharp, Multer, Zod, Pino, weather, AI and storage services |
| shared | Domain types, validation, transition rules and metric formulas |
| scripts | Demo seed, admin bootstrap, production browser test server and restart check |
| tests | Vitest, React Testing Library, Supertest and Playwright |
| docs | Architecture, API contract, data model, manuals, algorithms, deployment and evaluation |
| frontend/dist and dist/backend | Generated static client and compiled API |

## Guides

Start with the [five-minute demo](docs/DEMO_SCRIPT.md). Read the [student](docs/USER_MANUAL.md), [maintenance](docs/MAINTENANCE_MANUAL.md) and [admin](docs/ADMIN_MANUAL.md) manuals. See [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [API](docs/API.md), [AI](docs/AI_FEATURES.md), [risk](docs/RISK_ALGORITHM.md), [evaluation](docs/PROJECT_EVALUATION.md), [test report](docs/TEST_REPORT.md) and [future work](docs/FUTURE_ENHANCEMENTS.md).

Deploy using [the deployment checklist](docs/DEPLOYMENT.md), vercel.json and render.yaml. Use related HTTPS subdomains for cookies, a persistent backend with WebSockets and a restricted Atlas account. No external deployment is required for the demonstration.

## Troubleshooting

- If the API exits during connection, check MongoDB, the URI, Atlas access list and database permissions. Visit /health directly.
- If the dashboard is empty, verify DEMO_MODE, MongoDB selection, authentication and assigned work. Preserve existing data.
- If login or refresh fails after changing ports, check CLIENT_URL and clear stale localhost cookies. Reopen the configured frontend URL.
- If offline reload does not work, use a production build on HTTPS or localhost, sign in online and wait for service worker installation. The Vite development server does not register the production worker.
- Camera and location need permission. Enter a label code or adjust a point manually if unavailable. Map tiles require internet. The asset list remains usable without tiles.
- When provider calls fail, inspect configuration and service limits. Weather uses a timestamped cache and AI suggestions remain optional.
