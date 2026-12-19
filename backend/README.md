# AuraTech Backend

Django 6.1 + Django REST Framework API and AI support service for AuraTech Bangladesh.

## Commands

Run from `backend/`:

```powershell
uv sync --locked                   # Install exact lockfile dependencies into .venv
uv run python manage.py check      # Verify Django system checks
uv run python manage.py migrate    # Apply PostgreSQL migrations
uv run python manage.py test api   # Run API integration tests (in-memory SQLite by default)
uv run python manage.py runserver  # Start local API at http://127.0.0.1:8000
```

Set `USE_POSTGRES_FOR_TESTS=1` to run `manage.py test` against the configured PostgreSQL server instead of in-memory SQLite.

## Key Modules

- `core/settings.py` — Database, CORS/CSRF, dedicated `throttle` cache, DRF throttle scopes (`auth`, `ai`), and environment configuration.
- `api/views.py` — Catalog, orders (server-authoritative totals and stock locking), profile/avatar validation, fail-closed Google OAuth, admin operations, and AI endpoints.
- `api/serializers.py` — Validated serializers and request-aware media URL builder.
- `api/ai_services.py` — Multi-provider LLM router, catalog retrieval, and database-backed customer support guides.
- `api/tests.py` — Integration tests for orders, auth/profile/avatars, catalog/reviews/banners, and AI support seams.

See the root [README.md](../README.md) for full PostgreSQL and `.env` setup instructions.
