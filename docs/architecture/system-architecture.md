# System architecture

Local-first delivery of the master-prompt architecture. The production
topology (cloud, stores, physical devices) is documented as future work in
[../deployment/local-deployment.md](../deployment/local-deployment.md) and
[../../STATUS.md](../../STATUS.md) — it is not what this ZIP runs.

## Components

| Component | Technology | Local address | Notes |
|---|---|---|---|
| Web app | Next.js App Router, React, TypeScript, Tailwind | http://localhost:3000 | Desktop sidebar dashboard, responsive |
| Mobile app | React Native, Expo Router, TypeScript | Expo Go QR | Android + iOS from one codebase; SecureStore tokens; offline cache/queue |
| API | FastAPI modular monolith, Pydantic, SQLAlchemy | http://localhost:8000 (`/docs`, `/health`) | Argon2id + JWT, RBAC, ownership checks, audit log |
| Database | SQLite locally; PostgreSQL + PostGIS via Docker config | file / :5432 | UUID PKs, UTC timestamps, history rows never overwritten |
| MQTT | Mosquitto (Docker config) | :1883 local | TLS + per-device ACLs required before any real deployment |
| Redis | Optional cache/queue | :6379 | Not required for local run |
| ML service | FastAPI interface | :8001 | Experimental; `model_not_configured` until a validated model exists |
| Firmware | ESP32 Arduino sketch | — | Code only; no hardware tested in this delivery |
| Simulator | Python tool in `tools/` | — | Labelled simulated telemetry through the real ingestion path |
| Shared packages | i18n (en/ne/hi), types, API client, design tokens, validation | — | One translation source for web + mobile |

## Data flows

```text
Farmer (web/mobile) ──HTTPS/HTTP local──▶ FastAPI ──▶ DB (farms, plots, tasks,
                                              │        soil, diagnoses, audit)
Simulator ──telemetry──▶ ingestion ──validate/dedup──▶ sensor_readings
ESP32 (future) ──MQTT/TLS──▶ Mosquitto ──▶ ingestion ──▶ same tables
Leaf photo ──▶ API upload validation ──▶ ML service ──▶ prediction OR
               explicit not-configured/experimental status (never invented)
Soil sample ──▶ suitability engine (sourced rules) ──▶ classification +
               favourable/limiting/missing + confidence (history kept)
```

## Key decisions

- **Modular monolith first**: clear module boundaries (auth, farms, soil,
  IoT, diagnoses, i18n, admin) without microservice overhead; ML inference is
  the one separate service because its runtime differs.
- **Honesty in the data model**: readings carry `is_simulated`, unit,
  timestamp, device and quality; diagnoses carry model version and nullable
  prediction; assessments keep sources and are append-only.
- **i18n by construction**: UI strings only via keys in `packages/i18n`;
  backend can override translations for admin-managed content.
- **Local = production shape, smaller**: same API/contracts locally with
  SQLite; swapping `DATABASE_URL` to PostgreSQL/PostGIS is the documented
  path, not a rewrite.

See also: [phase1-audit-and-migration.md](phase1-audit-and-migration.md),
[../security/threat-model.md](../security/threat-model.md),
[../database/schema.md](../database/schema.md).
