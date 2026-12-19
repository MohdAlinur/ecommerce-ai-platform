# AuraTech Frontend

React 19 + TypeScript + Vite 8 + Tailwind CSS v4 storefront and admin console for AuraTech Bangladesh.

## Commands

Run from `frontend/`:

```powershell
npm ci          # Install exact lockfile dependencies
npm run dev     # Start Vite dev server at http://127.0.0.1:3001
npm test        # Run pure helper unit tests via Node built-in test runner
npm run lint    # Run ESLint across TypeScript/React sources
npm run build   # Type-check (tsc -b) and build production bundle
```

## Optional Environment Variables

Create `frontend/.env.local` if overriding defaults:

- `VITE_API_BASE_URL` — Backend API base URL (defaults to `http://127.0.0.1:8000/api` in dev, `/api` in production builds).
- `VITE_GOOGLE_CLIENT_ID` — Google Identity Services client ID. When unset, Google Sign-In UI and script loading are disabled.

See the root [README.md](../README.md) and [DESIGN.md](../DESIGN.md) for full setup and design system details.
