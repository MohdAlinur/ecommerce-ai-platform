# Consolidated EGM Goldfish Review Report

* **Target:** `docs/designs/full-project-remediation.md`
* **Reviewers:** `egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-implementation-readiness`, `egm-codebase-details`
* **Date:** 2026-12-18

## Priority Findings (Deduplicated Across All 5 Reviewers)

### 🔴 Blockers (Resolved in Revised Spec)

1. **Fail-open Google OAuth `aud` check & missing `email_verified` default (`egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-codebase-details`)**
   - `settings.GOOGLE_CLIENT_ID` defaults to `''`; skipping `aud` validation when blank allows any third-party Google ID token to sign in as any matching email (including superusers). Also `views.py:674` defaults missing `email_verified` to `'true'`, interpolates `token` unescaped, and calls `urlopen` with no timeout.
   - **Resolution:** Fail closed (`503`) when `GOOGLE_CLIENT_ID` is unset; default `email_verified` to `'false'`; verify `aud == settings.GOOGLE_CLIENT_ID` and `iss in ('accounts.google.com', 'https://accounts.google.com')`; URL-encode `token`; set `timeout=5`.

2. **Avatar upload stream corruption, Same-Origin Stored XSS via extension, and partial-commit bug (`egm-design`, `egm-codebase-details`, `egm-zoom-out`)**
   - `Image.open(avatar).verify()` exhausts the file stream (`seek(0)` required); `django.views.static.serve` infers `Content-Type` from filename extension (polyglot `evil.html` executes JS on the backend origin); `user_profile_view` calls `user.save()` before validating phone/avatar so 400 responses leave partial commits.
   - **Resolution:** Validate all profile fields (username, email, password, phone, avatar) before any `save()`; verify size `<= 5 MB`, Pillow format in `{'JPEG', 'PNG', 'WEBP', 'GIF'}`, pixel bounds `<= 4096×4096`, call `verify()`, `seek(0)`, and rename uploaded file to `f"{uuid.uuid4().hex}.{ext}"`.

3. **Broken DRF `ScopedRateThrottle` on `@api_view` FBVs & `cache.clear()` wiping rate-limit counters (`egm-design`, `egm-codebase-details`, `egm-comprehension`, `egm-zoom-out`)**
   - `@api_view` functions do not copy `throttle_scope` onto DRF's wrapper class, silently bypassing `ScopedRateThrottle`. Calling `cache.clear()` in `invalidate_ai_chat_caches()` wipes active rate-limit counters globally.
   - **Resolution:** Add a dedicated `CACHES['throttle']` alias in `settings.py`; define explicit `AuthRateThrottle` (`scope = 'auth'`, applied to `signup_view`, `login_view`, `google_login_view`) and `AIRateThrottle` (`scope = 'ai'`, applied to `analyze_product_ai_view`, `ai_customer_support_view`) bound to `caches['throttle']`.

4. **Cross-user Order IDOR via unverified `customer_email` matching (`egm-design`, `egm-codebase-details`)**
   - `OrderViewSet.get_queryset` (`views.py:239`) and `cancel_order_view` (`views.py:452`) match `Q(customer_email__iexact=request.user.email)` even when the order belongs to another `user` or `request.user.email == ''`.
   - **Resolution:** Restrict non-staff access to `Q(user=request.user)` plus `Q(user__isnull=True, customer_email__iexact=request.user.email)` only when `request.user.email` is non-empty.

5. **Missed write-on-read callers (`ai_services.py:833`, `views.py:500`) (`egm-codebase-details`, `egm-design`)**
   - `retrieve_compact_inventory_context()` (`ai_services.py:833`) calls `ensure_catalog_sanity_once()` on public `POST /api/chat/support/`, and `SupportKnowledgeBaseViewSet.get_queryset` (`views.py:500`) calls `ensure_default_support_kb()` on public `GET`.
   - **Resolution:** Remove `ensure_catalog_sanity_once()` from both `ProductViewSet.get_queryset` and `retrieve_compact_inventory_context()`, and remove `ensure_default_support_kb()` from `SupportKnowledgeBaseViewSet.get_queryset`.

6. **Product description Stored XSS + `AdminDashboard.tsx` HTML producer + `renderChatMarkdown` `javascript:` XSS (`egm-codebase-details`, `egm-design`, `egm-implementation-readiness`, `egm-zoom-out`)**
   - `AdminDashboard.tsx:353-355` writes `<b>`/`<ul><li>` into `product.description`; greedy regex stripping mangles `< 10ms` specs; `App.tsx:55` renders arbitrary `<a href={url}>` allowing `javascript:` URIs.
   - **Resolution:** Emit plain-text lines in `AdminDashboard.tsx`; convert legacy `<br>`, `</li>`, `</p>` breaks and strip only explicit formatting tags (`<b>`, `<ul>`, `<li>`, `<p>`) in `ProductDetail.tsx` rendered as React text with `whitespace-pre-line`; allowlist only `/`, `http://`, `https://` URLs in `renderChatMarkdown`.

### 🟡 Majors (Resolved in Revised Spec)

7. **`OrderViewSet.create` duplicate `product_id` oversell & invalid input 500s (`egm-design`, `egm-codebase-details`)** — Validate `items` schema, reject `bool`/`float`/`< 1` quantities, lock sorted `product_id` rows with `select_for_update()`, aggregate quantities per product before stock check, and decrement atomically.
8. **`OrderViewSet.partial_update` concurrent double stock-restore (`egm-design`)** — Lock the `Order` row with `select_for_update()` before reading `previous_status`.
9. **`user_profile_view` `password` alias bypass + `update_session_auth_hash` (`egm-design`, `egm-codebase-details`)** — Gate current-password check on unified `new_password = data.get('new_password') or data.get('password')` and call `update_session_auth_hash`.
10. **`ReviewSerializer` missing `1..5` rating bounds & writable `is_approved` (`egm-design`)** — Enforce `min_value=1, max_value=5` on `rating` and protect `is_approved` on non-staff creation.
11. **Backend absolute media URLs vs. client helper (`egm-zoom-out`, `egm-design`, `egm-codebase-details`)** — Unify `build_media_url(request, file_field)` in `serializers.py`, pass `context={'request': request}` in `cancel_order_view`, reuse `api.post('/auth/google/', ...)` in `App.tsx`, and keep `resolveMediaUrl` preserving `http(s):`/`blob:`/`data:` and production same-origin fallback.
12. **Nullable `StoreHighlights.average_store_rating` + `ai_services.py:1331` fabricated `4.6/5` (`egm-design`, `egm-codebase-details`)** — Update `frontend/src/types.ts` to `average_store_rating: number | null` and remove fabricated `4.6/5` fallback when `reviews` is empty.
13. **`CompareContext.tsx` mount wipe + Google GSI script deduplication + `ProductDetail.tsx` async cancellation (`egm-codebase-details`, `egm-implementation-readiness`)** — Use lazy `useState` initializer in `CompareContext`, deduplicate GSI script tag, and guard `ProductDetail` `useEffect` with `cancelled` flag.
14. **Production `settings.py` hardening & clean test DB switch (`egm-design`, `egm-zoom-out`, `egm-codebase-details`)** — Env-configurable CORS/CSRF origins, case-insensitive `DEBUG`, `len(sys.argv) > 1 and sys.argv[1] == 'test'` SQLite switch, and server-side `logger.exception(...)`.
15. **`BannerViewSet.get_queryset()` active filtering (`egm-comprehension`, `egm-design`, `egm-codebase-details`)** — Active banners for public callers, all banners for staff.
16. **Explicit verification commands & doc sync scope (`egm-implementation-readiness`, `egm-zoom-out`)** — Added concrete Verification Gate and exact README/PRODUCT doc sync list.

## Traceability Matrix

| Source Reviewer | Findings (B / M / N) | Status |
| :--- | :--- | :--- |
| `egm-zoom-out` | 1 / 5 / 2 | Incorporated into `docs/designs/full-project-remediation.md` |
| `egm-comprehension` | 2 / 5 / 4 | Incorporated into `docs/designs/full-project-remediation.md` |
| `egm-design` | 4 / 9 / 3 | Incorporated into `docs/designs/full-project-remediation.md` |
| `egm-implementation-readiness` | 3 / 1 / 1 | Incorporated into `docs/designs/full-project-remediation.md` |
| `egm-codebase-details` | 3 / 9 / 4 | Incorporated into `docs/designs/full-project-remediation.md` |
