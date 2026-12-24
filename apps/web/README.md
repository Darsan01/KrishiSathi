# Chiya Sathi — Web app

Next.js (App Router) + React + TypeScript + Tailwind CSS dashboard.
Runs locally only; no app-store publishing involved.

## Run in VS Code

1. Open the repository root (`chiya-sathi/`) in VS Code.
2. Start the backend first (see `services/api` README) so it listens on
   `http://localhost:8000`.
3. In a terminal at the repository root:

   ```bash
   npm install
   npm run dev:web
   ```

   Or from this folder: `npm run dev`.
4. Open <http://localhost:3000> in your browser.
5. Register a farmer account, or use **Continue as demo farmer** to explore
   the interface without a backend (demo/offline banner is shown and no
   live farm data is invented).

## Configuration

Copy `.env.example` to `.env.local` if your backend runs elsewhere:

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000
```

The web app calls `${NEXT_PUBLIC_API_URL}/api/v1/...`.

## Checks

```bash
npm run i18n:check   # from repo root: en/ne/hi key completeness
npm run typecheck    # from repo root or this folder
npm run build        # production build, from this folder
```

## Notes

- Every user-facing string comes from `packages/i18n` (English, Nepali,
  Hindi) via translation keys; the language switch re-renders the whole UI
  and persists across sessions.
- Simulated sensor readings are always labelled. AI leaf diagnosis shows an
  honest "pending model" state until a validated model is connected, and
  weather shows "not configured" instead of invented forecasts.
- The auth token is kept in `sessionStorage` for local development only.
  Production must use httpOnly, Secure, SameSite cookies from the backend.
- Farms/tasks are cached on the device; tasks created offline are queued
  and can be synced when the backend is reachable again.
