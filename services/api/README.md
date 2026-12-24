# Chiya Sathi API (FastAPI backend)

Local-first backend for the Chiya Sathi smart tea farming ecosystem.
SQLite by default so it runs in VS Code with no extra services;
PostgreSQL/PostGIS is supported via `DATABASE_URL` (not yet verified in the
build environment — no Docker was available; see Limitations).

## Run locally (VS Code / terminal)

```bash
cd services/api
python3.12 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m app.seed               # optional demo account (local only)
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Then open:

- Health: http://127.0.0.1:8000/health
- OpenAPI docs: http://127.0.0.1:8000/docs

Demo account (seeded, local only): `demo@chiyasathi.local` / `Demo1234!`
Local admin (seeded, local only): `admin@chiyasathi.local` / `Admin1234!`
One local review user per remaining role (seeded, local only, password
`Role1234!`): `manager@chiyasathi.local` (farm_manager, member of the demo
farm), `expert@chiyasathi.local` (agricultural_expert),
`agriadmin@chiyasathi.local` (agricultural_administrator),
`iotadmin@chiyasathi.local` (iot_administrator).
**Change or remove all seeded accounts before any real deployment.**
The seed also creates a farm, plot, tasks and a **simulated** device
(secret `simulated-device-secret-local-only`, `is_simulated=true`).

## Tests

```bash
pip install -r requirements-dev.txt
pytest -q
```

Tests use a temporary SQLite database and never touch dev/production data.

## Migrations (Alembic)

```bash
alembic upgrade head     # uses DATABASE_URL if set, else alembic.ini
alembic downgrade base
```

For local SQLite the app also creates tables on startup for convenience.
For PostgreSQL: `DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/chiya_sathi alembic upgrade head`
(the initial migration enables PostGIS when running on PostgreSQL).

## Configuration (environment variables)

See `.env.example`. Key variables: `DATABASE_URL`, `JWT_SECRET` (required
beyond local dev), `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS`,
`CORS_ORIGINS`, `OPENWEATHER_API_KEY` (or `WEATHER_API_KEY`; empty = weather honestly returns
`status: not_configured`), `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`,
`ALLOW_PRIVILEGED_REGISTRATION` (dev only, default false),
`AUTH_RATE_LIMIT_PER_MINUTE`, `SOIL_MOISTURE_LOW_PCT` (configurable
operational threshold, not a scientific constant), `TRUSTED_HOSTS`
(optional comma-separated Host allowlist).

Production hardening: with `ENVIRONMENT=production` the API **refuses to
start** if `JWT_SECRET` is unset/known-weak/<32 chars, `CORS_ORIGINS`
contains `*`, `DATABASE_URL` is SQLite, or privileged registration is on.
Responses carry a sanitised `X-Request-ID` (echoed or generated) and, in
production, `Strict-Transport-Security`.

## API summary (`/api/v1`)

- Auth: `POST auth/register|login|refresh|logout|change-password`,
  `GET/PATCH/DELETE auth/me` (profile, language, preferences JSON,
  onboarding; account deletion)
- Farms/plots/tasks: full CRUD with ownership checks (platform admin override)
- Farm members: owner-only `POST/GET/DELETE farms/{id}/members {email, role}`
  (`farm_manager` read/write farm/plots/tasks/soil/sensors, `viewer`
  read-only; deleting the farm and managing members stay owner-only);
  member farms appear in `GET farms` with `access_role`
- Soil: `POST/GET soil-samples`, `POST soil-samples/{id}/assess {crop}`,
  `POST suitability/compare`, `GET soil-samples/{id}/assessments`
  (append-only history, sourced thresholds, `insufficient_data` honesty)
- IoT: `POST devices` (one-time secret, hash stored), `GET devices`,
  `POST devices/{id}/revoke`, `POST iot/telemetry`
  (`X-Device-Id` + `X-Device-Secret`, metric/unit/range validation,
  sequence deduplication), `GET devices/{id}/readings`,
  `GET farms/{id}/sensor-dashboard` (freshness live/last_known/offline,
  `is_simulated` labelling)
- Diagnoses: `POST diagnoses` (jpg/png/webp ≤10MB) → `pending_model`,
  `predicted_label: null` — no fake AI; `GET diagnoses`
- Community posts + comments + like toggle (counts in post list), products,
  orders (`POST/GET orders`, status `pending_payment` — no payment taken),
  expert-requests (expert/admin `PATCH` reply + notification), notifications
- Assistant: `POST assistant/ask` extractive local knowledge with citations
  (no LLM, no pesticide dosage, honest `insufficient_knowledge`)
- Learning: `GET learning/lessons` (with `completed` flag),
  `GET learning/lessons/{id}`, `POST learning/lessons/{id}/complete`,
  `GET learning/progress`
- Analytics/reports: `GET analytics/summary` (own data, monthly buckets),
  `GET export/report.csv`, `GET export/report.pdf` (stdlib-generated PDF)
- Sessions: login/register/refresh create a revocable session (SHA-256 hash
  stored only); `GET auth/sessions`, `DELETE auth/sessions/{id}`; refresh
  rotates and rejects revoked/unknown sessions (pre-Phase-3 tokens must
  log in once again)
- Orders workflow: stock decremented on create, seller/admin
  `PATCH orders/{id}` (pending_payment/confirmed/shipped/delivered/cancelled),
  cancel restores stock once
- Assistant answers translated for locale `ne`/`hi` (citations unchanged)
- 2FA TOTP: `POST auth/2fa/setup|verify|disable`; login accepts `totp_code`
- i18n: `GET i18n/{en|ne|hi}` (bundled JSON + DB overrides),
  `PUT admin/translations/{locale}/{key}` (admin roles, versioned, audited)
- Admin: `GET admin/stats|users|audit` (agricultural + platform
  administrators; agricultural admin is expert + admin-lite read),
  `PATCH admin/users/{id}`, `PATCH admin/users/{id}/role`,
  `GET admin/audit/export.csv` (platform administrator only)
- Weather: `GET weather?latitude&longitude` (provider abstraction;
  `not_configured` without a key — never invented data)
- `GET farms/{id}/recommendations` (explainable: observation, why, data,
  confidence, next step, sources), `GET search?q=`, `GET activity`,
  `GET export/my-data`, `GET export/farms.csv`
- Finance/harvest: `POST/GET/PATCH/DELETE finance` + `GET finance/summary`
  (income/expense/balance/by category/by currency), `POST/GET/PATCH/DELETE
  harvest` + `GET harvest/summary` (total kg by crop); own records only
- Diagnosis verification: expert/admin `PATCH diagnoses/{id}/verify
  {expert_verified, verified_label?}` (expert label stored separately from
  model prediction, audited, owner notified)
- Soil CSV import: `POST soil-samples/import-csv` (multipart, header
  `plot_id,...`, max 500 rows, per-row created/errors, own plots only)
- Backup: `GET export/backup.json` (own farms/plots/tasks/finance/harvest/
  diagnosis metadata; never passwords/tokens/device secrets)
- Images (Phase 6): `POST auth/me/avatar` (jpg/png/webp, max 2 MB,
  magic-byte checked; stored filename in `preferences.avatar_path`,
  `avatar_url` on user responses), owner-only
  `POST community/posts/{id}/image` and `POST products/{id}/image`;
  `GET /api/v1/uploads/{filename}` (also `/uploads/{filename}`) serves
  server-generated filenames only — traversal/non-image names 404
- Admin audit export: `GET admin/audit/export.csv` (platform admin)
- Search widened: `GET search?q=&type=all|farms|plots|tasks|diagnoses|`
  `diseases|lessons|products` (disease library, lessons, marketplace)
- Weather forecast: `GET weather/forecast?lat&lon` (OpenWeather 5-day/3-hour
  + daily summary; `not_configured` without a key)
- Recommendations v2: sensor-alert, pending/overdue-task and seasonal-month
  recommendations added; every item has `reason` + `priority`, high first
- Phase 7: `POST tasks/{id}/repeat {interval_days, occurrences<=52}`
  (future pending copies), `GET export/tasks.ics` (iCalendar, own dated
  tasks), `POST export/restore` (multipart backup.json, max 5 MB;
  farms/plots/tasks/finance/harvest, duplicates skipped, user/secrets
  never imported), `POST/GET iot/devices/{id}/calibrations` (owner only,
  offset = reference - measured), `GET expert-requests/queue` +
  `PATCH expert-requests/{id}/assign` (expert/admin, self by default),
  `GET admin/diagnoses/verified-export.csv` (expert/admin, metadata only)
- Load smoke: `python scripts/load_smoke.py --requests 20` against a running
  local API (concurrent health + login, JSON summary)
- Security headers on every response (`X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`) plus
  `Cache-Control: no-store` on `/api/*`

Roles: `farmer`, `farm_manager`, `agricultural_expert`,
`agricultural_administrator`, `iot_administrator`, `platform_administrator`.
Passwords and device secrets are Argon2id-hashed; JWT access (30 min) +
refresh (7 days, rotation on use).

## Limitations (honest status)

- Verified on **SQLite locally only**. PostgreSQL/PostGIS, Redis, MQTT
  broker and Docker were **not** run in the build environment (no Docker);
  telemetry ingestion is HTTP here and MQTT-compatible in payload shape.
- No physical ESP32/sensor tested. Simulated devices/readings are always
  labelled `is_simulated`.
- No trained AI model: diagnoses remain `pending_model` with null prediction.
- Weather needs `OPENWEATHER_API_KEY`/`WEATHER_API_KEY`; without it the API says so.
- Assistant is extractive local knowledge only (no LLM); orders never take payment.
- Access tokens remain stateless until expiry; refresh tokens are
  session-backed and revocable (Phase 3).
- Soil thresholds are sourced for tea/coffee plus cardamom (Nepal large
  cardamom literature), ginger/maize/rice/tomato/cabbage (FAO EcoCrop data
  sheets, cited in `app/suitability.py`); generic "vegetables" still returns
  `insufficient_data` (no single defensible threshold across species).
