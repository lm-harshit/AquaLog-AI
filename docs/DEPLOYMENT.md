# Deployment checklist

The repository contains configuration only. Provision resources after approval. Use Node 24 LTS. The live server refuses demo mode, short signing secrets and HTTP application URLs. Configure two HTTPS subdomains under the same registrable domain, for example app.example.edu and api.example.edu. This is necessary for SameSite=Lax cookies and same-site photo delivery. Do not rely on unrelated platform default domains.

## Database and media

Follow the [Atlas connection guide](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/). Create a least-privilege database account for aqualog_live, restrict network access to backend egress, percent-encode URI credentials and set MONGODB_URI on the API host. Test index creation and backups. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET from the approved account. The API stores [authenticated assets](https://cloudinary.com/documentation/control_access_to_media) and fetches them server-side. Local photo fallback is development only.

## Backend

Use render.yaml or configure a persistent Node web service with npm ci --include=dev followed by npm run build and npm start. Use the platform PORT and /health. Set NODE_ENV=production, DEMO_MODE=false, CLIENT_URL and APP_BASE_URL to the frontend origin without a trailing slash, JWT_SECRET to at least 32 random bytes and TRUST_PROXY to the verified proxy hop count. Configure SMTP_URL and MAIL_FROM for recovery. Set `AI_PROVIDER=groq`. Supply `GROQ_API_KEY` through the backend secret store. The Render blueprint marks this value with `sync: false`. Keep `GROQ_TEXT_MODEL=openai/gpt-oss-120b`, `GROQ_VISION_MODEL=qwen/qwen3.8-27b` and `GROQ_SPEECH_MODEL=whisper-large-v3-turbo` unless another combination has been verified. Gemini is optional with its own key and provider selection. Voice is Groq-only. After signing in, use Aqua’s availability button and verify synthetic requests. Monitor usage, provider retention terms and quotas. Disable proxy buffering for /api/ai/ask. Local caches, counters and limits are per process.

Run npm run admin from a trusted shell with matching database settings and temporary ADMIN_EMAIL and ADMIN_PASSWORD. Remove these two environment values afterward. The script refuses to create another initial admin. Use the Users page for subsequent changes.

Use a single instance and allow [WebSocket upgrades on Render](https://render.com/docs/websocket) and HTTP polling at /socket.io/. If using another reverse proxy, preserve Origin, Cookie and Upgrade headers. Verify browser requests and websocket handshakes after deployment. Plan a shared adapter and sticky sessions before scaling.

## Frontend

Import the repository root on [Vercel](https://vercel.com/docs/frameworks/frontend/vite) with vercel.json. Set VITE_API_URL to the HTTPS backend origin without a trailing slash. Never put credentials in VITE variables. Rebuild after changes. Verify a direct /assets/ID navigation, the manifest, service worker updates, cookie refresh, GPS, camera access, image downloads, QR destination and offline behavior. Use the same HTTPS frontend origin as the backend's CLIENT_URL.

## Launch review

Run npm run check locally with MongoDB and Chrome. Verify live vendor credentials using authorized nonsensitive test content. Replace the default approximate campus polygon and obtain survey consent. Review account provisioning, storage retention, data sharing, backups and recovery. Check [OSM tile usage](https://operations.osmfoundation.org/policies/tiles/) and [Open-Meteo licensing](https://open-meteo.com/en/terms) for intended deployment scale. Keep provider attribution visible. Monitor logs and /health and test role changes before opening registration.
