# KrishiSathi — Mobile App (Android & iOS)

React Native + Expo + Expo Router + TypeScript. This app is for **local
development and testing only** — it is not published to the App Store or
Play Store. You run it on your own phone with **Expo Go**, or in an
Android/iOS simulator, against the FastAPI backend running on your laptop.

All user-facing text comes from the shared translation package
(`@chiya/i18n`, English / Nepali / Hindi). Simulated sensor data is always
labelled as simulated, AI diagnosis shows an honest "experimental / pending
model" state until a validated model is connected, and weather shows
"not configured" instead of invented forecasts.

## Screens

- **Dashboard** — farm overview, quick tools, weather status, today's tasks,
  recommendations, notifications/activity (when the backend provides them),
  search, offline/sync status.
- **Farms** — list/search farms, add a farm (optional GPS coordinates,
  requested only when you tap the location button), add plots.
- **Scan Leaf** — camera or photo library, farm/plot selection, upload to
  the backend, honest pending-model result, scan history.
- **Sensors** — per-farm device dashboard with units, timestamps, freshness
  (live / last known / offline) and simulated-data labels. Polls every 30 s.
- **Soil & Suitability** — soil sample form, tea assessment and multi-crop
  comparison from the backend suitability engine.
- **Tasks** — list/add/complete tasks; tasks created offline are queued
  locally and clearly marked "waiting to sync".
- **Settings** — profile, language (en/ne/hi, persisted), dark mode,
  offline/sync status, logout.
- **Login / Register** — tokens stored in `expo-secure-store`
  (iOS Keychain / Android Keystore), never in plain storage.

Offline behaviour: farms and tasks are cached with AsyncStorage and shown
with an offline banner when the backend is unreachable; queued tasks sync
when you tap retry after reconnecting. Offline records are never silently
discarded and are never shown as server-confirmed.

## Run it locally (VS Code + Expo Go)

### 1. Start the backend on your laptop

From the repository root, follow `services/api/README.md`. Bind it to all
interfaces so your phone can reach it:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 2. Point the app at your laptop

Copy `.env.example` to `.env` in this folder and set your laptop's **LAN IP
address** (same Wi-Fi as your phone). Do **not** use `localhost` on a
physical phone — on the phone, `localhost` means the phone itself.

```bash
# apps/mobile/.env
EXPO_PUBLIC_API_URL=http://192.168.1.10:8000
```

Find your LAN IP: `ipconfig` (Windows), `ipconfig getifaddr en0` (macOS),
or `hostname -I` (Linux). Android emulator: `http://10.0.2.2:8000`.
iOS simulator: `http://localhost:8000`.

### 3. Install dependencies (from the repository root)

This is an npm-workspaces monorepo, so install once at the root:

```bash
cd chiya-sathi
npm install
```

### 4. Start Expo and open it on your phone

```bash
cd apps/mobile
npx expo start
```

Install **Expo Go** on your Android/iPhone, make sure the phone and laptop
are on the **same Wi-Fi network**, then scan the QR code shown in the
terminal (Android: Expo Go app; iOS: Camera app).

If the QR/LAN connection fails (strict router/firewall), try tunnel mode:

```bash
npx expo start --tunnel
```

Note: tunnel mode routes the JS bundle through Expo's servers, but the app
still calls your backend at `EXPO_PUBLIC_API_URL`, so the phone must still
be able to reach your laptop's LAN IP for API calls.

### 5. Typecheck

```bash
cd apps/mobile
npm run typecheck
```

## Permissions

Camera, photo library and location are requested **only when you tap** the
relevant button (take photo / choose photo / save farm coordinates), with
an explanation in `app.json`. Denying a permission shows an error message
and the rest of the app keeps working.

## Honest limitations

- Not tested on a physical device or emulator in the build environment —
  first real-device test is yours via Expo Go.
- Push notifications are not wired up (local-only scope; they need a
  development build and push credentials).
- AI diagnosis, live weather and physical sensors depend on backend
  services/hardware that may not be configured yet; the UI labels those
  states honestly instead of faking results.
- Nepali/Hindi translations should be reviewed by native speakers before
  any farmer-facing release.
