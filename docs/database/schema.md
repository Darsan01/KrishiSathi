# Database schema

SQLite file locally (`services/api/chiya_sathi.db` by default);
PostgreSQL + PostGIS when `DATABASE_URL` points there (Docker config in
`infrastructure/docker/`). SQLAlchemy models in `services/api/app/models.py`
are authoritative; this page is the map.

## Conventions

- UUID string primary keys; timestamps stored in UTC.
- Foreign keys + constraints; indexes on owner/farm/plot/device foreign keys
  and time-series lookups.
- Historical rows are append-only: sensor readings, soil samples,
  suitability assessments, diagnoses and audit logs are never overwritten by
  newer results.
- Measurements store value + unit + recorded-at + source device + quality +
  `is_simulated`. Demonstration data is never mixed silently with real data.
- Secrets stored hashed only (Argon2id passwords, hashed device secrets).

## Entities

| Entity | Purpose / key relations |
|---|---|
| `users` | Account, role (6 roles), language en/ne/hi, district, active flag |
| `farms` | Owner → user; name, location/district, area_ha, lat/lng (PostGIS geometry in Postgres) |
| `plots` | Farm → plots; crop, area, elevation, slope, lat/lng |
| `tasks` | Owner, optional farm/plot; title, due, priority, status |
| `soil_samples` | Plot; source (lab/sensor/farmer), pH, N/P/K, organic matter, EC, texture, sand/silt/clay, depth, drainage, elevation, slope, rainfall, temperature, lab report ref |
| `suitability_assessments` | Sample + crop; classification, score, confidence, favourable/limiting/missing JSON, per-parameter scores, sources JSON |
| `devices` | Plot; type, secret hash, status, last_seen, firmware, `is_simulated` |
| `sensor_readings` | Device + metric + value + unit + recorded_at + sequence (unique per device/metric for dedup) + quality |
| `diagnoses` | User, optional plot, image path, status, nullable label/confidence/model version, expert-verified flag |
| `community_posts`, `products`, `expert_requests`, `notifications` | Community, marketplace, expert support, notifications |
| `translations` | Locale + key + value + version + updated_by (admin overrides) |
| `audit_logs` | Actor, action, target, timestamp — admin and rule changes |

## Backup

Local: copy the SQLite file + `services/api/uploads/` while the API is
stopped. PostgreSQL: `pg_dump` procedure in
[../deployment/backup-restore.md](../deployment/backup-restore.md). A backup
counts as verified only after a successful restore test — record yours in
the test report; none is claimed here.
