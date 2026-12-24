# Phase 1 — Existing Project Audit & Migration Plan

Date: 2026-12-22. Source audited: `legacy-prototype/` (preserved copy of the uploaded
`chiya_sathi_ai_pro_frontend.zip`): `index.html`, `styles.css`, `app.js`,
`manifest.json`, `service-worker.js`, `README.txt`, 5 SVG assets.

## 1. What the prototype is

A clickable, mobile-first frontend/PWA prototype for smart tea farming, built with
plain HTML/CSS/JavaScript (no framework, no build step, no backend). It presents a
phone-shell layout on desktop (max ~440 px, notch/status bar) and full-screen under
520 px. Brand: green agricultural theme (`--primary:#238b43`, accent `#f1a83b`),
18 px radius, dark mode, bottom navigation + "More" sheet, modals and toasts.

### Screens (24)

Onboarding, auth (login/register/demo), home dashboard, leaf scan, diagnosis
result, treatment plan, my farms, farm detail/plots, smart sensors, weather & risk,
farm tasks, scan history, soil health check, organic manure guide/calculator,
disease library, AI assistant chat, expert support, farmer community, marketplace,
learning centre, farm analytics, notifications, profile, settings.

### What genuinely works in the prototype

- Screen navigation with a back stack; bottom nav hidden on onboarding/auth/scan/assistant.
- Add/search farms; add/complete/delete/filter tasks; search scan history, disease
  library and marketplace; demo cart count; community posting and likes;
  notifications mark-all-read.
- Leaf image upload preview; soil form scoring from pH/organic matter/drainage;
  manure planning estimate from area/plant age/organic level (labelled educational).
- Rule-based AI chat replies (yellow leaves, compost/manure, recent scan, rain).
- Canvas line charts for sensors/analytics (hard-coded series).
- LocalStorage persistence for language, theme, cart, farms, tasks, scan history.
- Basic PWA manifest + service-worker shell caching; online/offline banner; live clock.
- Demo data is Nepal-focused: farms in Dharan/Sunsari, Phidim/Panchthar, Ilam;
  diseases Brown Blight, Gray Blight, Red Leaf Spot, Algal Leaf Spot,
  Red Spider Mite, Healthy Leaf.

### What is simulated / hard-coded (must not be presented as real)

- **Auth**: any credentials "log in"; registration creates nothing; password reset
  is a modal. No hashing, tokens, roles or server.
- **AI diagnosis**: a timed progress animation that **always** lands on the same
  hard-coded Brown Blight result (93% confidence, medium severity, 28% affected
  area, high spread risk), regardless of the uploaded image.
- **Weather & fungal-risk score**: static values for Dharan, Sunsari.
- **Sensors**: static readings and chart series; pairing is a modal; no MQTT/device.
- **Expert support, marketplace payments, learning progress, analytics numbers,
  voice input, Nepali voice guidance**: UI only / demo counters.
- **i18n**: English/Nepali switch exists, but only the greeting strings
  (`namaste`, `greetingTime`) are actually translated; all other UI text is
  hard-coded English in HTML/JS.
- **Data**: LocalStorage only — no sync, no multi-user, no backup, no audit trail;
  demo data and "measurements" are indistinguishable.

### Technical limitations

No TypeScript, no component reuse, no API layer, no tests, no CI, no database,
no PostGIS, no object storage, no offline sync/conflict handling, no security
model (tokens would have nowhere safe to live), accessibility not audited.

## 2. Architecture decision

**Modular monolith first**, clear service boundaries, split later only if load
demands it:

| Layer | Choice | Why |
|---|---|---|
| Web | Next.js App Router + React + TypeScript + Tailwind, PWA | Desktop dashboard layout (not stretched mobile), SSR/SEO where useful, shared types with mobile |
| Mobile | React Native + Expo + Expo Router + TypeScript | One codebase for Android/iOS, native camera, push, SecureStore (Keychain/Keystore), offline SQLite |
| API | Python FastAPI modular monolith, Pydantic, SQLAlchemy, Alembic | Async, typed contracts, one deployable, modules per domain (auth, farms, soil, IoT, AI, weather, tasks, notifications, expert, community/marketplace, analytics, admin, i18n, audit) |
| Database | PostgreSQL + PostGIS | Relational integrity + farm/plot geometry, soil/GIS queries |
| Cache/queue | Redis (+ Celery or async worker where needed) | Caching, background jobs (image inference, notifications, report export) |
| IoT | MQTT (Eclipse Mosquitto dev / EMQX option), TLS, per-device credentials | ESP32-friendly, QoS 1, LWT, topic ACLs — see `docs/iot/mqtt-topics.md` |
| Object storage | S3-compatible | Leaf/farm photos, lab reports, exports; never store blobs in Postgres |
| ML | Separate `services/ml-service` (FastAPI) | Model lifecycle independent of API; returns `model_not_configured` until a real evaluated model exists — never a fake prediction |
| i18n | Central keys in `packages/i18n` (en/ne/hi), backend-managed content | No hard-coded user-facing strings in components (master prompt §12) |
| Live updates | WebSockets/SSE from API | Sensor dashboard freshness without polling |

Cross-cutting: UUID primary keys, UTC timestamps, API versioning (`/api/v1`),
pagination, structured logging, audit logs, secrets only via environment/secret
manager, demo/simulated data always labelled and stored separately from real
measurements.

## 3. Screen-by-screen migration mapping

Routes are indicative (`/…` web; same names in Expo Router for mobile).

| Legacy screen | New web/mobile route | Backend module | DB model(s) | API endpoint(s) | Test |
|---|---|---|---|---|---|
| Onboarding | `/onboarding` | i18n/content | Translation | `GET /api/v1/i18n/{locale}` | E2E: first-run flow, locale switch |
| Auth | `/auth/login`, `/auth/register` | Auth | User, Role, RefreshToken | `POST /api/v1/auth/register|login|refresh|logout` | API auth + permission tests; mobile secure-storage test |
| Home | `/dashboard` | Farms, Weather, Tasks, Notifications | Farm, Task, Notification | `GET /api/v1/farms`, `GET /api/v1/weather/current`, `GET /api/v1/tasks?due=today` | E2E dashboard renders real account data; empty state |
| Leaf scan | `/scan` | AI diagnosis | LeafDiagnosis, AIPrediction, ModelVersion | `POST /api/v1/diagnoses` (multipart) | Upload validation; low-confidence + model-not-configured states |
| Diagnosis result | `/scan/[id]` | AI diagnosis | LeafDiagnosis, Disease | `GET /api/v1/diagnoses/{id}` | Result shows confidence, limitations, expert-verify CTA |
| Treatment plan | `/scan/[id]/treatment` | Knowledge/recommendations | Disease, Treatment, Recommendation | `GET /api/v1/diseases/{id}/treatments` | No pesticide dosage without verified source (content test) |
| My farms | `/farms` | Farms | Farm | `GET/POST /api/v1/farms` | CRUD + ownership isolation test |
| Farm detail/plots | `/farms/[id]`, `/farms/[id]/plots/[plotId]` | Farms/plots | Farm, Plot (PostGIS boundary) | `GET/POST /api/v1/farms/{id}/plots` | Geometry validation; multi-plot test |
| Smart sensors | `/iot`, `/iot/devices/[id]` | IoT devices/telemetry | IoTDevice, Sensor, SensorReading | `GET /api/v1/devices`, `GET /api/v1/iot/sensor-dashboard`, `GET /api/v1/devices/{id}/readings` | MQTT ingestion, dedup, offline-device state |
| Weather & risk | `/weather` | Weather | WeatherRecord | `GET /api/v1/weather/current|forecast` | Provider abstraction mock; forecast vs observed labelling |
| Farm tasks | `/tasks` | Tasks | Task | `GET/POST/PATCH/DELETE /api/v1/tasks` | Offline create → sync, conflict test |
| Scan history | `/scan/history` | AI diagnosis | LeafDiagnosis | `GET /api/v1/diagnoses` | History never overwritten; pagination |
| Soil health check | `/soil`, `/soil/samples/[id]` | Soil/suitability | SoilSample, SoilAnalysis, SuitabilityAssessment | `POST /api/v1/soil-samples`, `POST /api/v1/soil-samples/{id}/assess`, `POST /api/v1/suitability/compare` | Scoring unit tests vs sourced thresholds; insufficient-data case |
| Manure guide/calculator | `/soil/manure` | Knowledge/recommendations | Recommendation, Translation | `GET /api/v1/knowledge/manure` | Educational-estimate labelling test |
| Disease library | `/library/diseases` | Knowledge | Disease, Pest | `GET /api/v1/diseases` | Search/filter; sourced content check |
| AI assistant | `/assistant` | Assistant (RAG) | KnowledgeDocument, ChatSession | `POST /api/v1/assistant/chat` | Answers cite sources; refuses to invent sensor data |
| Expert support | `/expert` | Expert consultation | ExpertConsultation | `POST/GET /api/v1/expert/consultations` | Expert sees only shared data (permission test) |
| Community | `/community` | Community | CommunityPost | `GET/POST /api/v1/community/posts` | Moderation + rate-limit test |
| Marketplace | `/marketplace` | Marketplace | ProductListing, Order | `GET /api/v1/marketplace/products`, `POST /api/v1/marketplace/orders` | Order flow; payments only via real provider |
| Learning centre | `/learn` | Learning/i18n | Lesson, LessonProgress | `GET /api/v1/learning/lessons` | Progress persistence; offline download |
| Analytics | `/analytics` | Analytics | SensorReading, LeafDiagnosis, HarvestRecord | `GET /api/v1/analytics/farms/{id}` | Trend queries; data-gap display; CSV/PDF export |
| Notifications | `/notifications` | Notifications | Notification | `GET/PATCH /api/v1/notifications` | Push delivery (device), mark-read sync |
| Profile | `/profile` | Users | User, FarmerProfile | `GET/PATCH /api/v1/users/me` | Profile update; account deletion flow |
| Settings | `/settings` | Users/i18n | UserPreference, Translation | `PATCH /api/v1/users/me/preferences` | Language/theme persistence across devices |
| (new) Admin | `/admin/*` (web) | Admin | all + AuditLog, CropProfile, Translation | `/api/v1/admin/*` | Role-gated access; agronomic-rule version history |

Nothing useful is deleted: every legacy screen maps to a route above. Simulated
behaviour is replaced in stages (auth → farms/tasks → soil → IoT → AI), keeping a
runnable app at each stage and labelling demo mode until real integrations land.

## 4. Phase plan & acceptance criteria

| Phase | Scope | Acceptance criteria (evidence required) |
|---|---|---|
| 1 Audit | This document | Audit + mapping reviewed; legacy preserved untouched |
| 2 Foundation | Monorepo, Next.js, Expo, FastAPI, Postgres/PostGIS, Redis, Mosquitto, auth, shared contracts | All apps start; register/login works end-to-end; migrations run; CI green |
| 3 Main app | Migrated screens, farms/plots, tasks/records, soil, i18n en/ne/hi, admin | Farmer CRUD own data only; no hard-coded UI strings (i18n check); admin role-gated |
| 4 IoT | ESP32 firmware, MQTT ingestion, device registry, history, live dashboard, offline buffer | **Physical device** telemetry reaches API via MQTT with units/timestamps; disconnect shows offline; duplicates deduped. *Not claimable until hardware is tested* |
| 5 AI | Dataset, training/eval, soil suitability, RAG assistant, recommendations | Held-out metrics published (accuracy/P/R/F1/confusion matrix); low-confidence path; sourced thresholds. *Not claimable until a model is trained/evaluated* |
| 6 Integration | Real telemetry + inference, offline sync, security, usability | Offline records sync without silent loss; access-control tests pass; usability findings logged |
| 7 Production | Deployment, backups, security checks, demo accounts, guides | Restore-from-backup rehearsed; deployment verified on a clean host; store submission via owner's accounts |

Honesty rule (master prompt §23): a phase is only "done" with executed evidence —
test output, a running deployment, a physical device log, or evaluated metrics.
See `STATUS.md` for the current completed/partial/pending list.
