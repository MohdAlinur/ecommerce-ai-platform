# Deploying AuraTech Bangladesh — Option B Free-Tier Stack

Zero-cost, high-reliability production architecture built exclusively from permanent free-tier providers listed in [`ripienaar/free-for-dev`](https://github.com/ripienaar/free-for-dev):

| Layer | Provider | Free Tier & Why |
|---|---|---|
| **Frontend + Edge CDN** | **Vercel** | Global CDN (Mumbai/Singapore PoPs near Bangladesh), automatic SSL, immutable `/assets/*` & `/fonts/*` caching, same-origin `/api/*` proxy rewrites. |
| **Backend (Django 6.1)** | **Northflank** or **Koyeb** | Dockerized `backend/Dockerfile` running Gunicorn + WhiteNoise + `GZipMiddleware`. Northflank free tier does not force-sleep containers. |
| **PostgreSQL Database** | **Supabase** or **Neon** (Singapore) | Low-latency Asia-Pacific Postgres via `DATABASE_URL` with SSL & `conn_max_age=600`. |
| **Redis Cache & Rate Limits** | **Upstash** (Singapore) | 500K commands/mo serverless TLS Redis (`REDIS_URL`) keeping AI review/chat caches and rate limits shared across Gunicorn workers. |
| **Media Storage (Optional)** | **Supabase Storage S3** / **Tigris** / **Neon S3** | Persistent S3-compatible bucket for uploaded avatars/product images (`S3_BUCKET_NAME`). |
| **Keep-Warm & Monitoring** | **UptimeRobot** (+ optional **Sentry**) | Free 5-minute HTTP check on `/api/health/` keeps backend + database warm and alerts on downtime. |

---

## Step 1: Provision PostgreSQL (Supabase or Neon — Singapore Region)

1. Create a free project in **Supabase** (`https://supabase.com`) or **Neon** (`https://neon.com`) and choose the **Singapore (`ap-southeast-1`)** region for lowest latency to Bangladesh.
2. Copy the PostgreSQL connection string (`DATABASE_URL`, e.g. `postgresql://postgres:<password>@<host>:5432/postgres?sslmode=require`).
3. *(Optional, for persistent uploads)* In Supabase Storage (or Tigris), create a public bucket (e.g. `auratech-media`) and generate S3 access keys for `S3_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.

---

## Step 2: Provision Serverless Redis (Upstash)

1. Create a free Redis database at `https://upstash.com` in the **Singapore (`ap-southeast-1`)** region.
2. Copy the TLS Redis URL (`REDIS_URL` starting with `rediss://default:...`).
   - `backend/core/settings.py` automatically isolates `default` (`auratech:default`) and `throttle` (`auratech:throttle`) key prefixes and enables `IGNORE_EXCEPTIONS=True` so a transient Redis hiccup never causes HTTP 500s.

---

## Step 3: Deploy the Django Backend (Northflank or Koyeb)

1. Push this repository to GitHub (`git push origin master`).
2. Create a new Web Service connected to your GitHub repo:
   - **Root / Build Context Directory:** `backend`
   - **Build Method:** Dockerfile (`backend/Dockerfile`)
   - **Port:** `8000`
   - **Health Check Path:** `/api/health/`
3. Set Environment Variables (from `backend/.env.example`):
   - `DEBUG=False`
   - `DJANGO_SECRET_KEY=<generate with: python -c "import secrets; print(secrets.token_urlsafe(50))">`
   - `DATABASE_URL=<from Step 1>`
   - `REDIS_URL=<from Step 2>`
   - `ALLOWED_HOSTS=<your-backend-host>,<your-vercel-host>`
   - `CORS_ALLOWED_ORIGINS=https://<your-vercel-host>`
   - `CSRF_TRUSTED_ORIGINS=https://<your-vercel-host>,https://<your-backend-host>`
   - `DRF_NUM_PROXIES=1`
   - Add your free AI keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, etc.) and optional `SENTRY_DSN` / S3 vars.
4. On container boot, `backend/entrypoint.sh` automatically runs `collectstatic --noinput`, `migrate --noinput`, and starts Gunicorn (`2 workers × 4 threads`).
5. Verify backend health:
   ```bash
   curl -i https://<your-backend-host>/api/health/
   # Expect HTTP 200: {"status":"ok","database":"ok","cache":"redis"}
   ```

---

## Step 4: Deploy the React Frontend (Vercel — Same-Origin Proxy)

1. Before deploying to Vercel, add your live backend host as the first two rewrites in `frontend/vercel.json` (above the `/(.*)` SPA fallback) so `/api/*` and `/media/*` stay **same-origin** (zero CORS preflight overhead, Safari/iOS `SameSite=Lax` auth cookies work cleanly):
   ```json
   "rewrites": [
     { "source": "/api/:path*", "destination": "https://<your-backend-host>/api/:path*" },
     { "source": "/media/:path*", "destination": "https://<your-backend-host>/media/:path*" },
     { "source": "/(.*)", "destination": "/index.html" }
   ]
   ```
2. Import your GitHub repository in **Vercel** (`https://vercel.com`):
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite
   - **Environment Variables:** leave `VITE_API_BASE_URL` unset (defaults to `/api` through the same-origin proxy above), and optionally set `VITE_GOOGLE_CLIENT_ID`.
3. Update `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` on Northflank/Koyeb with your final `https://<your-app>.vercel.app` domain.

---

## Step 5: Keep Warm & Monitor (UptimeRobot)

1. Create a free **UptimeRobot** monitor (`https://uptimerobot.com`):
   - **Type:** HTTP(s)
   - **URL:** `https://<your-backend-host>/api/health/`
   - **Interval:** Every **5 minutes**
2. This verifies both the Django server and PostgreSQL (`SELECT 1`), prevents free-tier DB inactivity pauses, and emails you immediately on any outage.

---

## Post-Deploy Verification Checklist

- [ ] `https://<your-app>.vercel.app/` loads with dark/light toggle working and `Archivo` font preloaded.
- [ ] `https://<your-app>.vercel.app/api/health/` returns `{"status":"ok","database":"ok","cache":"redis"}`.
- [ ] `https://<your-app>.vercel.app/care/warranty` and `/product/...` reload cleanly on hard refresh (SPA rewrite active).
- [ ] Sign-in, cart checkout, and `/api/care/track-order/` succeed on mobile Safari/Chrome (same-origin cookies active).
- [ ] Response headers on `/assets/*.js` and `/fonts/*.woff2` show `Cache-Control: public, max-age=31536000, immutable`, and `/api/products/` shows `Content-Encoding: gzip`.
