# Drift Report (2026-12-18)

## README.md

- **Broken customer order cancellation (`cancel_order_view`)**: `README.md` documents customer order cancellation at `/api/orders/<id>/cancel/`, but `backend/api/views.py` (line 452) evaluates `Q(user=request.user) | Q(customer_email__iexact=user.email)` where `user` is undefined (`NameError` for all non-staff callers).
- **Disabled banners endpoint (`BannerViewSet`)**: `README.md` lists `/api/banners/` as an active route, but `backend/api/views.py` (line 477) hardcodes `queryset = Banner.objects.none()`, preventing any banner records from being listed or retrieved, and `Banner` is not registered in `backend/api/admin.py`.
- **Unregistered admin models**: `SupportKnowledgeBase` and `AIChatCacheEntry` in `backend/api/models.py` are not registered in `backend/api/admin.py`.
- **Undocumented and unused AI key**: `backend/core/settings.py` (line 21) reads `CEREBRAS_API_KEY`, which is missing from `README.md` and never referenced in `backend/api/ai_services.py`.
- **Unconfigured Google Sign-In placeholder**: `README.md` lists `/api/auth/google/`, but `frontend/src/App.tsx` (line 257) and `frontend/src/pages/AuthPage.tsx` (line 32) hardcode `'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com'` instead of reading an environment variable.
- **Inconsistent frontend API base URL handling**: `README.md` states the frontend does not read a `.env` API URL and always targets `http://127.0.0.1:8000/api`. `frontend/src/api.ts` (line 3) hardcodes `http://127.0.0.1:8000/api` and `frontend/src/pages/CustomerDashboard.tsx` (line 62) hardcodes `http://127.0.0.1:8000`, whereas `frontend/src/App.tsx` (line 261) reads `import.meta.env.VITE_API_BASE_URL` and line 1690 branches on `import.meta.env.DEV`.
- **Hardcoded media host in serializer**: `backend/api/serializers.py` (`OrderItemSerializer.get_product_image`, line 99) hardcodes `http://127.0.0.1:8000{obj.product.image.url}` instead of building the URL from `self.context.get('request')`.
- **Undocumented repository files and broken root workspace config**: The repository root contains undocumented `pyproject.toml` (which declares `[tool.uv.workspace] members = ["frontend"]` pointing at a Node/Vite package), `main.py`, `uv.lock`, `frontend/pyproject.toml`, `frontend/uv.lock`, and `backend/main.py`.
- **Redundant/deprecated backend dependencies**: `backend/pyproject.toml` lists both `google-genai` and deprecated `google-generativeai`, plus both `psycopg`/`psycopg-binary` and `psycopg2-binary`; `backend/api/ai_services.py` uses only `google.genai`.
- **Undocumented write-on-read catalog mutation**: `backend/api/views.py` (`ProductViewSet.get_queryset`, line 126) runs `ensure_catalog_sanity_once()` during public `GET /api/products/`, rewriting product categories/descriptions/specs, deleting empty categories, and clearing `AIChatCacheEntry` on read requests.
- **Contradictory payment copy in seeded support KB**: `README.md` states payments are not processed or verified by a payment gateway, while `backend/api/ai_services.py` (`DEFAULT_SUPPORT_GUIDES`, lines 233 and 254-255) still tells shoppers "256-Bit SSL encrypted checkout", "Instant verification for bKash and Nagad", and "Authorize & Pay".
- **Fabricated default store rating**: `backend/api/views.py` (`store_highlights_view`, line 565) returns `4.9` as `average_store_rating` when zero approved reviews exist.
- **Unused frontend dependencies**: `frontend/package.json` includes `html2canvas`, `jspdf`, and `motion`, none of which are mentioned in `README.md` or imported by any file in `frontend/src/`.
- **Documented lint check fails**: `README.md` documents `npm run lint` under maintenance commands, but `eslint .` fails with 46 errors and 2 warnings across `frontend/src/api.ts`, `frontend/src/context/*`, `frontend/src/App.tsx`, and `frontend/src/pages/*`.

## PRODUCT.md

- **Backend still fabricates `4.9` rating fallback**: `PRODUCT.md` forbids fabricated fallback store ratings when no approved reviews exist; the frontend hides it, but `backend/api/views.py` (line 565) still returns `4.9`.
- **Backend support guides violate payment honesty constraint**: `PRODUCT.md` forbids claiming live card/bKash/Nagad gateway processing or verification, but `backend/api/ai_services.py` (`DEFAULT_SUPPORT_GUIDES`, lines 233 and 254-255) still contains those claims.
- **Customer order cancellation fails for customers**: `PRODUCT.md` lists order cancellation under `/dashboard`, but `backend/api/views.py` (line 452) throws `NameError` for non-staff users due to `user.email`.
- **Google Sign-In is non-functional**: `PRODUCT.md` lists Google sign-in under `/auth`, but both auth entry points hardcode `'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com'`.

## DESIGN.md

- **Unused UI/export packages in `frontend/package.json`**: `motion`, `html2canvas`, and `jspdf` remain installed in `frontend/package.json` despite not being part of the documented design system or imported anywhere in `frontend/src/`.

## frontend/README.md

- **Boilerplate drift**: File contains only the unmodified Vite React+TypeScript starter template and does not document the AuraTech storefront, routes, design tokens, self-hosted fonts, or API client.

## backend/README.md

- **Missing documentation**: File is empty (0 bytes) and documents none of the Django apps, PostgreSQL configuration, AI providers, migrations, or management commands.
