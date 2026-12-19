# Option B Deployment & Post-Deploy Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prepare AuraTech Bangladesh for zero-cost, high-reliability deployment on **Vercel (Frontend Edge CDN + `/api` proxy) + Northflank/Koyeb (Docker Django) + Supabase/Neon Singapore (PostgreSQL) + Upstash (Serverless Redis) + UptimeRobot (Keep-warm)** while slashing initial frontend bundle size and adding server compression/caching.

**Architecture:** Frontend deploys on Vercel (`frontend/vercel.json`) with route-level `React.lazy` code splitting, vendor chunking, font preloading, lazy/priority images, immutable `/assets/*` and `/fonts/*` caching, and same-origin `/api/*` + `/media/*` proxying to the backend (avoiding cross-site Safari/iOS cookie blocks). Backend deploys as a non-root Docker container (`backend/Dockerfile`) running Gunicorn + WhiteNoise + `GZipMiddleware`, reading `DATABASE_URL`, `REDIS_URL`, optional S3 storage vars, and exposing an unthrottled `/api/health/` probe for PaaS health checks and UptimeRobot.

**Tech Stack:** Django 6.1, DRF, Gunicorn, WhiteNoise, `dj-database-url`, `django-redis`, `redis`, `django-storages[s3]`, `boto3`, `sentry-sdk[django]`, React 19, Vite 8, Tailwind CSS v4, Docker, Vercel.

**Spec:** User-selected Option B stack from `ripienaar/free-for-dev` analysis in conversation.

## Global Constraints
- Keep `backend/` tests (`uv run python manage.py test api`) passing 100% with SQLite `:memory:` and `LocMemCache` when `DATABASE_URL` / `REDIS_URL` are unset.
- Never hardcode secrets or overwrite `backend/.env`; ship `.env.example` templates only.
- Keep `frontend/` lint at 0 errors / 0 warnings, `npm test` 100% green, and `npm run build` clean with the initial entry JS chunk well under 500 kB.
- Preserve existing `aura_catalog_healed_v16` cache key and separate `throttle` cache namespace from `default` cache clears.

## Review Focus
1. Clearing `caches['default']` must NOT clear `caches['throttle']` when both point at Upstash `REDIS_URL` (use distinct `KEY_PREFIX` values).
2. Transient Upstash Redis outage must NOT return HTTP 500 on catalog or chat requests (`IGNORE_EXCEPTIONS: True` + short socket timeout).
3. `DATABASE_URL` SSL requirement on Neon/Supabase must not break local `localhost` Postgres or SQLite test runs.
4. `React.lazy` named exports (`AdminDashboard`, `ProductDetail`, `CustomerDashboard`, `AuthPage`, `CarePage`) must resolve cleanly with `<Suspense>` and never break navigation or TypeScript builds.
5. `vercel.json` must preserve SPA client-side routes (`/product/*`, `/care/*`, `/dashboard`, `/admin`, `/auth`) while applying immutable caching only to hashed `/assets/*` and `/fonts/*` (never `index.html`).

---

### Task 1: Backend Production Dependencies, Health Endpoint, Caching & Settings
- [ ] Add failing backend tests in `backend/api/tests.py` for `GET /api/health/` (200 ok, 503 degraded DB, unthrottled) and `Cache-Control` headers on `/api/store-highlights/` and `/api/care/pages/`.
- [ ] Run `uv run python manage.py test api` and confirm RED.
- [ ] Add production packages (`gunicorn`, `whitenoise`, `dj-database-url`, `django-redis`, `redis`, `django-storages[s3]`, `boto3`, `sentry-sdk[django]`) via `uv add`.
- [ ] Update `backend/core/settings.py` (`DATABASE_URL`, `REDIS_URL`, `GZipMiddleware`, `WhiteNoiseMiddleware`, `SECURE_PROXY_SSL_HEADER`, optional S3 storage & Sentry).
- [ ] Add `health_check_view` in `backend/api/views.py` + route in `backend/api/urls.py` + `Cache-Control` headers on read-only catalog endpoints.
- [ ] Create `backend/Dockerfile`, `backend/.dockerignore`, `backend/entrypoint.sh`, `backend/.env.example`.
- [ ] Run `uv run python manage.py check` and `uv run python manage.py test api` -> GREEN.

### Task 2: Frontend Route Splitting, Vendor Chunking, Image/Font Speed & Vercel Config
- [ ] Add failing frontend test `frontend/tests/deployConfig.test.ts` checking `vercel.json` schema/headers/rewrites, `index.html` font preload + meta description, and lazy route loading in `App.tsx`.
- [ ] Run `npm test` and confirm RED.
- [ ] Convert non-landing routes in `frontend/src/App.tsx` to `React.lazy` + `<Suspense>`.
- [ ] Configure `frontend/vite.config.ts` (`import.meta.dirname` + vendor chunking) so the initial entry JS chunk drops well below 500 kB.
- [ ] Preload `archivo-latin.woff2` + add meta description & `theme-color` in `frontend/index.html`; add `decoding="async"` on `ProductCard.tsx` and `fetchPriority="high"` on the hero image in `StorePage.tsx`.
- [ ] Create `frontend/vercel.json` and `frontend/.env.example`.
- [ ] Run `npm test`, `npm run lint`, and `npm run build` -> GREEN + verify chunk sizes.

### Task 3: Option B Deployment Runbook & Final Verification
- [ ] Write `docs/DEPLOY_OPTION_B.md` with exact step-by-step setup for Supabase/Neon Singapore, Upstash Redis, Northflank/Koyeb Docker deploy, Vercel deploy + `/api` proxy URL, and UptimeRobot 5-minute `/api/health/` monitor.
- [ ] Run full backend (`manage.py check` + `manage.py test api`) and frontend (`npm test` + `npm run lint` + `npm run build`) verification.
