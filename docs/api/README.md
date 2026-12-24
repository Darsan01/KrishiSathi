# API summary

Base: `http://localhost:8000`, prefix `/api/v1`. Interactive OpenAPI docs at
`/docs`, health at `/health`. Auth: `Authorization: Bearer <access_token>`
(JWT; refresh via `/auth/refresh`). Errors use a consistent JSON shape with
an i18n `message_key` where user-facing. This summary is a map — the live
`/docs` page generated from the code is authoritative.

| Area | Endpoints (summary) |
|---|---|
| Health | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`, `PATCH /auth/me/language` |
| Farms & plots | `GET/POST /farms`, `GET/PATCH/DELETE /farms/{id}`, `GET/POST /farms/{id}/plots`, plot update/delete |
| Tasks | `GET/POST /tasks`, `PATCH/DELETE /tasks/{id}` |
| Soil | `POST/GET /soil-samples`, `GET /soil-samples/{id}`, `POST /soil-samples/{id}/assess {crop}`, `POST /suitability/compare {soil_sample_id, crops[]}` |
| IoT devices | `POST /devices` (returns one-time device secret), `GET /devices`, revoke device |
| Telemetry | `POST /iot/telemetry` (device id + secret headers; validated, deduplicated by sequence), `GET /devices/{id}/readings`, `GET /farms/{id}/sensor-dashboard` (latest per metric + unit/timestamp/freshness/simulated flag) |
| Diagnoses | `POST /diagnoses` (multipart image, type/size validated), `GET /diagnoses` — status `pending_model`/experimental until a validated model exists; prediction nullable, never invented |
| Community / marketplace / expert | `GET/POST /community/posts`, `GET/POST /products`, `POST/GET /expert-requests` |
| Notifications | `GET /notifications`, mark-read |
| i18n | `GET /i18n/{locale}` (en/ne/hi, DB overrides merged), `PUT /admin/translations/{locale}/{key}` (admin, versioned, audited) |
| Weather | `GET /weather?latitude&longitude` → `not_configured` without a provider key; no fabricated forecast |
| Recommendations | `GET /farms/{id}/recommendations` (observation, why, data used, confidence, next step, sources) |
| Admin | `GET /admin/users`, `GET /admin/audit` (platform admin only) |

Rules enforced server-side: ownership/resource-level authorisation on every
record, role checks for admin routes, input validation via Pydantic,
pagination on lists, rate limiting on auth, secrets only via environment.
