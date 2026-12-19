# Full-Project Remediation & Hardening Plan — AuraTech Bangladesh

* **Date:** 2026-12-18
* **Revision:** Post-`/egm-review` (all Goldfish Blockers & Majors resolved)
* **Inputs:** `2026-12-18_DRIFT_REPORT.md`, `consolidated_review_report.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`

## Overview

AuraTech Bangladesh has a Django 6.1 + DRF backend and an upgraded React 19 + TypeScript frontend. Drift detection and EGM Goldfish review identified live runtime crashes, critical security vulnerabilities (client-tamperable shipping totals, cross-user order IDOR, password-change verification bypass, fail-open Google OAuth, same-origin XSS via avatar extensions, stored XSS in descriptions and chat markdown, global `cache.clear()` wiping rate limits), write-on-read catalog/KB mutations, zero backend test coverage, a corrupted `backend/.venv`, and 46 ESLint errors.

### Goals

- Fix live runtime bugs (`cancel_order_view` `NameError`, `BannerViewSet` empty queryset, `CompareContext` mount localStorage wipe, duplicate Google GSI script loading, hardcoded `127.0.0.1` media URLs).
- Remediate all Critical and High security defects surfaced by `/egm-review` and `/security-review`.
- Align backend responses and seeded AI support guides with `PRODUCT.md` (no fabricated ratings, no false payment gateway/SSL claims).
- Add vertical-slice, behavior-driven API tests in `backend/api/tests.py` covering confirmed public seams.
- Achieve zero errors on `manage.py check`, `manage.py test`, `npm run lint`, and `npm run build`, and sync documentation (`README.md`, `PRODUCT.md`, `frontend/README.md`, `backend/README.md`).

### Non-Goals

- Integrating a live payment gateway (Stripe, SSLCommerz, live bKash/Nagad verification).
- Altering PostgreSQL model schemas or creating new migrations.
- Splitting `frontend/src/App.tsx` or adding new third-party dependencies.
- Removing unused optional dependencies from lockfiles (deferred to a separate cleanup task).

## Technical Plan

### 1. Backend Security, Orders & Authorization (`backend/api/views.py`, `backend/core/settings.py`)

- **Order ownership & cancellation (`OrderViewSet.get_queryset`, `cancel_order_view`, `OrderViewSet.partial_update`):**
  - Restrict non-staff order visibility and cancellation to `Q(user=request.user)` plus `Q(user__isnull=True, customer_email__iexact=request.user.email)` **only when `request.user.email` is non-empty** (eliminating both the `user.email` `NameError` and cross-user email-hijack IDOR).
  - Pass `context={'request': request}` to `OrderSerializer(order, context={'request': request})` in `cancel_order_view`.
  - Lock the `Order` row with `Order.objects.select_for_update().get(pk=self.kwargs['pk'])` in `OrderViewSet.partial_update` to prevent concurrent double stock restoration.
- **Server-authoritative checkout & inventory integrity (`OrderViewSet.create`):**
  - Validate `items` is a non-empty list of dicts; validate `product_id` is a valid integer (reject `bool`/missing/non-int with `400`); validate `quantity` is an integer `>= 1` (reject `bool`, `float`, `<= 0` with `400`).
  - Aggregate total requested quantity per `product_id`, lock products in sorted `id` order with `select_for_update()`, verify `product.stock >= total_qty`, and decrement stock once per product atomically.
  - Ignore client-supplied `shipping_fee`; compute `Decimal('0.00')` when `subtotal >= Decimal('5000.00')` else `Decimal('120.00')`.
- **Profile, password & avatar hardening (`user_profile_view`):**
  - Validate ALL fields (username uniqueness, email uniqueness, password strength + current password, phone uniqueness, avatar size/image integrity) **before** calling `user.save()` or `profile.save()` so 400 errors never leave partial commits.
  - Compute `new_password = data.get('new_password') or data.get('password')`. Whenever `new_password` is non-empty and `user.has_usable_password()` is `True`, require `current_password` and verify `user.check_password(current_password)` (returning `400` if missing or invalid). Call `update_session_auth_hash(request, user)` instead of `login()` after password change.
  - Validate `avatar` uploads: size `<= 5 MB`; open with Pillow, verify `img.format in {'JPEG', 'PNG', 'WEBP', 'GIF'}`, check `img.width <= 4096 and img.height <= 4096`, call `img.verify()`, then call `avatar.seek(0)` and rename `avatar.name = f"{uuid.uuid4().hex}.{SAFE_EXT[fmt]}"` to block same-origin Stored XSS via `.html`/`.svg` filenames.
- **Fail-closed Google OAuth (`google_login_view`):**
  - If `not settings.GOOGLE_CLIENT_ID`, return `503 Service Unavailable` (`{"error": "Google sign-in is not configured."}`).
  - Encode token via `urllib.parse.urlencode({'id_token': token})` and pass `timeout=5` to `urlopen`.
  - Default `email_verified` to `'false'`; require `email_verified is True`, `google_data.get('aud') == settings.GOOGLE_CLIENT_ID`, and `google_data.get('iss') in ('accounts.google.com', 'https://accounts.google.com')`.
  - Log unexpected errors with `logger.exception(...)` and return generic error payloads (same for `admin_bulk_import_csv_view` and `admin_bulk_delete_products_view`).
- **Eliminate write-on-read mutations (`ProductViewSet`, `SupportKnowledgeBaseViewSet`, `ai_services.py`):**
  - Remove `ensure_catalog_sanity_once()` from `ProductViewSet.get_queryset` (`views.py:126`) and `retrieve_compact_inventory_context` (`ai_services.py:833`).
  - Remove `ensure_default_support_kb()` from `SupportKnowledgeBaseViewSet.get_queryset` (`views.py:500`). Seeding and catalog healing run only via explicit write/admin paths (`admin_bulk_import_csv_view`, `sync_db.py`).
- **Dedicated throttle cache & explicit throttle classes (`settings.py`, `views.py`):**
  - Configure `CACHES` with `'default'` (AI/app cache) and `'throttle'` (rate-limit cache) so `invalidate_ai_chat_caches()` calling `cache.clear()` never wipes rate-limit counters.
  - Define `AuthRateThrottle` (`scope = 'auth'`, `30/minute`, `cache = caches['throttle']`) applied via `@throttle_classes([AuthRateThrottle])` on `signup_view`, `login_view`, `google_login_view`, and `AIRateThrottle` (`scope = 'ai'`, `60/hour`, `cache = caches['throttle']`) applied via `@throttle_classes([AIRateThrottle])` on `analyze_product_ai_view` and `ai_customer_support_view`.
- **Honest metrics, banners, reviews & admin (`views.py`, `serializers.py`, `admin.py`, `ai_services.py`):**
  - `store_highlights_view`: return `round(float(avg_rating), 1) if avg_rating is not None else None` (never `4.9`).
  - `ai_services.py`: in `analyze_product_reviews_ai` fallback, do not fabricate `4.6/5` (`92/100`) when `reviews` is empty — return `sentiment_score: None`, `sentiment_label: "Unrated"`, and factual "No store reviews yet" summary.
  - `ai_services.py`: update `DEFAULT_SUPPORT_GUIDES` to remove "256-Bit SSL encrypted checkout", "Instant verification for bKash and Nagad", "Authorize & Pay", unconditional Google Sign-In claims, and stale dashboard labels.
  - `BannerViewSet`: override `get_queryset()` to return `Banner.objects.all().order_by('-created_at')` for staff and `Banner.objects.filter(is_active=True).order_by('-created_at')` for non-staff.
  - `ReviewSerializer`: add `min_value=1, max_value=5` on `rating` and mark `is_approved` read-only on non-staff creation (`ReviewViewSet.perform_create` forces `is_approved=True` as default while ignoring client-supplied overrides on create, or marks `is_approved` read-only on `ReviewSerializer` unless staff updates it).
  - `serializers.py`: add one shared `build_media_url(request, file_field)` helper used by `ProductSerializer`, `OrderItemSerializer`, `UserSerializer.get_avatar_url`, and `BannerSerializer` (returning `request.build_absolute_uri(file_field.url)` when `request` exists, else `file_field.url` — zero hardcoded `127.0.0.1`).
  - `admin.py`: register `Banner`, `SupportKnowledgeBase`, and `AIChatCacheEntry`.
  - `settings.py`: remove unused `CEREBRAS_API_KEY`; add `GOOGLE_CLIENT_ID`; case-insensitive `DEBUG`; env-configurable `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` with localhost defaults; `SESSION_COOKIE_SECURE` / `CSRF_COOKIE_SECURE` when `not DEBUG and not TESTING`; SQLite in-memory test DB when `len(sys.argv) > 1 and sys.argv[1] == 'test'` unless `USE_POSTGRES_FOR_TESTS=1`.

### 2. Frontend Security, Config & Lint Cleanliness

- **Safe product descriptions & chat links (`ProductDetail.tsx`, `AdminDashboard.tsx`, `App.tsx`):**
  - Update `AdminDashboard.tsx` (`whats_in_box` concatenation) to append plain-text bullet lines (`\n\nWhat is in the box:\n- ...`) instead of `<b>`/`<ul><li>`, and relabel the field `"Description"`.
  - In `ProductDetail.tsx`, remove `dangerouslySetInnerHTML` and normalize legacy `<br>`/`</li>`/`</p>` breaks and explicit formatting tags (`<b>`, `</b>`, `<ul>`, `</ul>`, `<li>`, `<p>`) into clean plain text rendered via React children with `whitespace-pre-line` (preserving `< 10ms` spec operators and rendering any `<script>`/`<img onerror=...>` payload inert).
  - In `App.tsx` (`renderChatMarkdown`), validate external link URLs to allow only `/`, `http://`, and `https://` schemes (rendering disallowed schemes such as `javascript:` as plain text).
- **API/media config & Google Sign-In guard (`api.ts`, `types.ts`, `App.tsx`, `AuthPage.tsx`, `CustomerDashboard.tsx`):**
  - Export `API_BASE_URL` (preserving `import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '/api'` fallback when `VITE_API_BASE_URL` is unset) and `resolveMediaUrl(url?: string | null): string` (passing through `http(s):`, `blob:`, `data:` unchanged, resolving relative `/media/...` against API origin).
  - Reuse `api.post('/auth/google/', ...)` in `App.tsx` `AuthModal` (sending CSRF headers).
  - Guard Google Sign-In in `App.tsx` and `AuthPage.tsx` with `const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''`; omit script loading and Google divider/button when unset or placeholder; deduplicate `<script>` loading using an existing DOM check.
  - Update `StoreHighlights.average_store_rating` in `frontend/src/types.ts` to `number | null`.
  - Require `current_password` input validation in `CustomerDashboard.tsx` when `new_password` is non-empty.
- **Fix `CompareContext.tsx` & ESLint 0-error baseline:**
  - Use a lazy `useState` initializer in `CompareContext.tsx` so `localStorage['aura_compare']` is not overwritten on mount.
  - Fix all 46 ESLint errors and 2 warnings across `api.ts`, `context/*.tsx`, `App.tsx`, and `pages/*.tsx` (proper TypeScript types, `axios.isAxiosError` helper, `useCallback`/cancellation guard in `ProductDetail.tsx`, clean `AuthPage.tsx` effect deps, valid context hook exports).

## Detailed Implementation Plan

1. **[Modify] `backend/core/settings.py`** — Add `import sys`, `GOOGLE_CLIENT_ID`, `CACHES` (`default` + `throttle`), `auth`/`ai` throttle rates, case-insensitive `DEBUG`, env-configurable CORS/CSRF origins, production secure cookies (disabled during tests), SQLite test DB switch, and remove unused `CEREBRAS_API_KEY`.
2. **[Modify] `backend/api/serializers.py`** — Add `build_media_url(request, file_field)` for `ProductSerializer`, `OrderItemSerializer`, `UserSerializer`, `BannerSerializer`; add `min_value=1, max_value=5` to `ReviewSerializer.rating` and `is_approved` to `read_only_fields` on create.
3. **[Modify] `backend/api/views.py`** — Apply `AuthRateThrottle` & `AIRateThrottle`; fix `cancel_order_view` + `OrderViewSet` ownership IDOR, request context, and `partial_update` row lock; enforce server-authoritative `shipping_fee`, strict item/quantity validation, and aggregated stock lock in `OrderViewSet.create`; validate all `user_profile_view` fields before save with unified `current_password` check, `update_session_auth_hash`, and Pillow + UUID-renamed avatar validation; fail-closed `google_login_view` with `aud`/`iss`/URL-encoding/timeout; remove write-on-read calls from `ProductViewSet` and `SupportKnowledgeBaseViewSet`; fix `BannerViewSet.get_queryset()`; return `None` in `store_highlights_view` when 0 reviews; add `logger.exception` and generic 400/500 messages.
4. **[Modify] `backend/api/admin.py`** — Register `Banner`, `SupportKnowledgeBase`, and `AIChatCacheEntry`.
5. **[Modify] `backend/api/ai_services.py`** — Remove `ensure_catalog_sanity_once()` from `retrieve_compact_inventory_context`; remove fabricated `4.6/5` empty-review fallback; align `DEFAULT_SUPPORT_GUIDES` with `PRODUCT.md`.
6. **[Modify] `backend/api/tests.py`** — Add vertical-slice `APITestCase` tests across all confirmed seams (with temp `MEDIA_ROOT` and `caches['throttle'].clear()` isolation).
7. **[Modify] `frontend/src/types.ts` & `frontend/src/api.ts`** — Make `StoreHighlights.average_store_rating` `number | null`; export `API_BASE_URL`, `resolveMediaUrl`, and `getApiErrorMessage`; remove `any` types in `api.ts`.
8. **[Modify] `frontend/src/pages/ProductDetail.tsx` & `frontend/src/pages/AdminDashboard.tsx`** — Replace `dangerouslySetInnerHTML` with safe plain-text/legacy-tag normalizer + `whitespace-pre-line`; emit plain text for `whats_in_box` in `AdminDashboard`; fix `useEffect` cancellation & `any` types.
9. **[Modify] `frontend/src/App.tsx`, `frontend/src/pages/AuthPage.tsx`, `frontend/src/pages/CustomerDashboard.tsx`, `frontend/src/pages/StorePage.tsx`, `frontend/src/context/*.tsx`, `frontend/eslint.config.js` (if needed for hook exports)** — Allowlist URL schemes in `renderChatMarkdown`; guard & deduplicate Google Sign-In; reuse `api.post` in `AuthModal`; fix `CompareContext` mount wipe; require `current_password` client-side when `new_password` is entered; resolve all ESLint errors/warnings.
10. **[Modify] `README.md`, `PRODUCT.md`, `frontend/README.md`, `backend/README.md`** — Document new env vars (`VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_ID`, `USE_POSTGRES_FOR_TESTS`), repair commands, throttle scopes, and remove boilerplate/empty READMEs.

## Verification Gate

- Backend: `uv sync --locked` (in `backend/`), `uv run python manage.py check`, `uv run python manage.py test` — all tests pass with 0 errors.
- Frontend: `npm run lint` (0 errors, 0 warnings), `npm run build` (`tsc -b && vite build` clean).
- Security checks: XSS payloads inert in product descriptions and chat markdown; `shipping_fee: -5000` ignored; non-staff cannot view/cancel another user's order; password change without `current_password` returns `400`; `evil.html` avatar upload renamed or rejected; unconfigured Google Sign-In returns `503` and hides button; auth/AI rate limits survive `invalidate_ai_chat_caches()`.
