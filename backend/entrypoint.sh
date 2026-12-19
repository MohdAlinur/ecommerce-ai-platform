#!/usr/bin/env sh
set -eu

# Collect static assets (WhiteNoise compressed manifest) and run pending migrations
uv run --no-dev python manage.py collectstatic --noinput
uv run --no-dev python manage.py migrate --noinput

exec uv run --no-dev gunicorn core.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --threads "${GUNICORN_THREADS:-4}" \
  --timeout "${GUNICORN_TIMEOUT:-60}" \
  --keep-alive 5 \
  --access-logfile - \
  --error-logfile -
