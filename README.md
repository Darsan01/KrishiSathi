# KrishiSathi — AI & IoT Smart Tea Farming Ecosystem

A cross-platform smart-farming platform for tea farmers in Nepal (Ilam, Jhapa,
Panchthar, Dhankuta and surrounding regions), developed from the original
**Chiya Sathi AI Pro** clickable prototype (preserved in `legacy-prototype/`).

**This delivery runs locally** — web in your browser, mobile via Expo Go,
backend and sensor simulator on your own machine. No App Store / Play Store
publishing, no cloud account, no physical sensor required. Start here:
**[RUN_IN_VSCODE.md](RUN_IN_VSCODE.md)**.

Demo login after seeding: `demo@chiyasathi.local` / `Demo1234!`; Phase-2
admin seed: `admin@chiyasathi.local` / `Admin1234!` (both local only;
trust the seed output if it prints different credentials).

## Advanced enhancements (Partial, experimental)

Satellite/GIS, soil laboratory, disease early-warning, smart irrigation,
yield analytics and farm GIS foundations are documented in
[docs/ADVANCED_ENHANCEMENTS.md](docs/ADVANCED_ENHANCEMENTS.md) with research
sources and safety limits. Satellite/DEM providers stay `not_configured`
until you add your own Copernicus credentials; disease output is
environmental risk only and irrigation is recommendation-only.

## What it does

- Farmer accounts with roles (farmer, farm manager, agricultural expert,
  agricultural administrator, IoT administrator, platform administrator)
- Multiple farms and plots, farming tasks and records
- Soil samples with a transparent, source-cited tea suitability assessment and
  multi-crop comparison ("insufficient data" is an honest answer, not a guess)
- IoT device registry + telemetry ingestion with live / last-known / offline /
  **simulated** labelling, units and timestamps on every reading
- Tea-leaf image upload for AI screening — trained MobileNetV3 model
  (6 classes, held-out accuracy 0.958; likely-augmented dataset caveat,
  CC BY-NC, no Nepal validation yet — screening only, see STATUS.md)
- Weather and recommendation interfaces that say "not configured" instead of
  fabricating data (live weather needs your own `WEATHER_API_KEY`)
- Phase-2 additions (parent-verified 23 Dec 2026): RAG assistant with
  citations, learning lessons, community comments/likes, marketplace
  orders, expert replies, admin panel + stats, TOTP two-factor
  authentication, mobile parity screens — evidence in
  [STATUS.md](STATUS.md); payments and live weather still need your own
  provider/key
- Phase-3 additions (parent-verified 23 Dec 2026): analytics + CSV/PDF
  report export, learning progress, order workflow, Nepali assistant
  answers, login sessions, verified cardamom/ginger/maize/rice crop
  profiles — backend 23 tests, i18n 458 keys, evidence in STATUS.md
- Phase-4 additions (parent-verified 23 Dec 2026): disease library,
  manure calculator, sensor alerts, seasonal calendar, admin role
  management, search filters, test notification — backend 27 tests,
  i18n 529 keys, evidence in STATUS.md
- Phase-5 additions (parent-verified 23 Dec 2026): finance + harvest
  records, expert scan verification, soil CSV import, tomato/cabbage
  profiles, backup export, security headers, WCAG AA contrast —
  backend 33 tests, i18n 564 keys, evidence in STATUS.md
- Phase-6 additions (parent-verified 23 Dec 2026): avatar/image uploads,
  wider search, recommendations v2, weather forecast (key-gated), audit
  CSV export, offline task queue, dissertation evidence-pack outline —
  backend 39 tests, i18n 568 keys, load smoke 20/20, evidence in STATUS.md
- Phase-7 additions (parent-verified 23 Dec 2026): recurring tasks,
  ICS calendar export, backup restore, sensor calibration, expert queue
  assignment, verified-diagnosis export — backend 44 tests, i18n 591 keys,
  live repeat/ICS/calibration/queue, evidence in STATUS.md
- Final guides: [USER_MANUAL.md](USER_MANUAL.md),
  [REVIEW_GUIDE.md](REVIEW_GUIDE.md),
  [docs/FINAL_ACCEPTANCE_CHECKLIST.md](docs/FINAL_ACCEPTANCE_CHECKLIST.md),
  [docs/security/SECURITY_CHECKLIST.md](docs/security/SECURITY_CHECKLIST.md)
- Full internationalisation: English, Nepali, Hindi — every user-facing
  string comes from central translation keys, never hardcoded
- Offline-aware mobile experience with visible sync status

## Architecture

```text
 ESP32 firmware (code) ──MQTT/TLS──┐
 Sensor simulator ──────HTTP/MQTT──┤
                                   ▼
                          ┌─────────────────┐      ┌──────────────────┐
  Web (Next.js) ─────────▶│  FastAPI API    │─────▶│ PostgreSQL/PostGIS│
  Mobile (Expo RN) ──────▶│  modular        │      │ (SQLite locally)  │
                          │  monolith       │      └──────────────────┘
                          │                 │      ┌──────────────────┐
                          │  auth · farms   │─────▶│ Redis (optional)  │
                          │  soil · IoT     │      │ Mosquitto MQTT    │
                          │  diagnoses      │      │ ML service        │
                          └─────────────────┘      └──────────────────┘
```

One backend, one set of business rules, three clients. See
[docs/architecture/system-architecture.md](docs/architecture/system-architecture.md).

## Repository structure

```text
apps/web/            Next.js + React + TypeScript + Tailwind (desktop-first dashboard)
apps/mobile/         React Native + Expo Router (Android + iOS, Expo Go locally)
services/api/        FastAPI backend (auth, farms, soil, IoT, diagnoses, i18n, admin)
services/ml-service/ AI inference interface (experimental; no fake predictions)
firmware/esp32/      ESP32 sensor-node firmware (code; hardware not tested)
tools/               Sensor simulator and developer utilities
packages/i18n/       en / ne / hi translation resources + completeness check
packages/            shared-types, api-client, design-tokens, shared-validation
infrastructure/      Docker Compose, database init, MQTT config (optional locally)
datasets/            Dataset documentation and crop profiles (no images committed)
docs/                Architecture, API, database, security, testing, deployment,
                     dissertation evidence pack, pilot/business/operations plans
legacy-prototype/    Original Chiya Sathi AI Pro HTML/CSS/JS prototype, untouched
```

## Quickstart

Full steps, prerequisites and troubleshooting: **[RUN_IN_VSCODE.md](RUN_IN_VSCODE.md)**.

```bash
# Backend  → http://localhost:8000  (docs at /docs)
cd services/api && python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && python -m app.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Web      → http://localhost:3000   (new terminal, repo root)
npm install && npm run dev:web

# Mobile   → Expo Go QR code        (new terminal)
cd apps/mobile && npx expo start
```

## Honesty rules this project follows

- Simulated sensor data is always labelled simulated; old readings are never
  shown as current.
- AI diagnosis is screening, not a definitive diagnosis; low confidence and
  unconfigured models say so. No generated pesticide dosages.
- Soil suitability cites its agricultural sources, shows missing data and
  confidence, and recommends laboratory confirmation.
- Nepali/Hindi translations need native-speaker review before safety-critical
  agricultural use.
- Nothing is claimed tested, deployed or published unless it actually was.
  See **[STATUS.md](STATUS.md)** and
  [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md).

## Tests

```bash
cd services/api && python -m pytest -q   # backend
npm run i18n:check                       # en/ne/hi key completeness
npm run typecheck && npm run build:web   # web
```

CI runs the same checks: [.github/workflows/ci.yml](.github/workflows/ci.yml).
Test strategy and report template: [docs/testing/test-plan.md](docs/testing/test-plan.md).
