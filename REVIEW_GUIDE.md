# KrishiSathi — Full Application Review Guide

This ZIP contains the complete application in ONE folder: `chiya-sathi/`.
Unzip it anywhere, open that single folder in VS Code, and review/run everything from there.

## Folder map
- `apps/web/` — Next.js web dashboard (all sections)
- `apps/mobile/` — Expo React Native app (Android/iOS via Expo Go)
- `services/api/` — FastAPI backend (auth, RBAC, farms, soil, IoT, finance, harvest, admin…)
- `services/ml-service/` — AI leaf model service + trained model `models/tea_leaf_model.pt` (6 MB)
- `packages/` — shared API client, types, i18n (605 keys × English/Nepali/Hindi)
- `firmware/` — ESP32 sensor code; `tools/sensor-simulator/` — simulated sensor flow
- `docs/` — architecture, traceability, dissertation evidence pack outline
- `legacy-prototype/` — your original prototype, preserved
- `START_CHIYA.bat` / `start-chiya.sh` — one-click start
- `STATUS.md` — honest completed / partial / deferred list with verification evidence
- `USER_MANUAL.md` — complete farmer/expert/admin guide for every section and role
- `docs/FINAL_ACCEPTANCE_CHECKLIST.md` — master-prompt acceptance evidence and external blockers
- `docs/security/SECURITY_CHECKLIST.md` — local controls and pre-deployment security actions

## Run it (Windows)
1. Double-click `START_CHIYA.bat` (first run installs backend + web packages automatically).
2. Browser opens http://localhost:3000
3. Login: `demo@chiyasathi.local` / `Demo1234!`  (farmer)
   Admin: `admin@chiyasathi.local` / `Admin1234!`
   All roles (local review only, change before deployment):
   manager@ / expert@ / agriadmin@ / iotadmin@chiyasathi.local, password `Role1234!`
4. AI model (optional, once): VS Code → Ctrl+Shift+P → Tasks: Run Task →
   `Chiya: 9 Setup AI Model` — after that START_CHIYA also starts the AI service,
   and Scan Leaf returns real predictions.
5. Mobile: VS Code task `Chiya: 5 Run Mobile (Expo Go QR)`, scan QR with Expo Go.

## Review checklist
Dashboard, My Farms, Scan Leaf (AI), Sensors (simulated, labelled), Soil &
Suitability (compare tea/cardamom/coffee/ginger/maize/rice/tomato/cabbage),
Tasks (repeat + calendar export), Weather, AI Assistant (cited answers),
Expert Support (queue/reply), Community (comments/likes/images),
Marketplace (cart/orders), Learning (progress), Analytics (CSV/PDF report),
Disease Library, Tools (manure calculator), Seasonal Calendar, Finance,
Harvest, Notifications, Settings (2FA, sessions, quiet hours, backup/restore),
Admin (stats/users/roles/audit/translations), language switch EN/नेपाली/हिन्दी.

## Verified (23 Dec 2026)
Backend 53 tests passed (incl. role matrix) · ML 4 tests · i18n 605 keys · web + mobile typecheck ·
web build · live flows (login, dashboard, simulator, soil compare, AI diagnosis
brown_blight 0.985, assistant, orders, finance, reports, alerts, calibration).
Model: 5,867 images, 6 classes, held-out accuracy 0.958 (augmented-dataset
leakage caveat, CC BY-NC, no Nepal field validation yet — see STATUS.md).

## Honest limits
No App Store/Play Store publishing, no physical sensor testing (simulator only,
labelled), weather needs your free OpenWeather key, payments not connected
(orders stay pending_payment), dissertation/pilot/business are outlines.
