# Local deployment (Phase 7, converted by user override)

The master prompt's Phase 7 asked for cloud hosting, domains, HTTPS and
App Store / Play Store releases. **The user overrode this**: Chiya Sathi in
this delivery runs locally on their own device, delivered as a ZIP, tested
in VS Code. Nothing here was deployed to any cloud or store, and no such
claim is made anywhere in this repository.

## The supported deployment: local

Follow [../../RUN_IN_VSCODE.md](../../RUN_IN_VSCODE.md):

- API: uvicorn on `localhost:8000`, SQLite by default, seeded demo account.
- Web: Next.js dev server on `localhost:3000`.
- Mobile: Expo Go on the user's phone over LAN (API URL = laptop LAN IP).
- Sensors: simulator process; firmware code ready for future hardware.

## Optional: Docker services

`infrastructure/docker/docker-compose.yml` provides PostgreSQL/PostGIS,
Redis, Mosquitto, API, ML service and web with healthchecks and volumes.
It was **not executed in the build environment (no Docker available)** —
first run on the user's machine is a test. Copy `.env.example` values into a
local `.env` first and change every `change-me-local-only` placeholder.

## Future production path (documented, not done)

If the project later goes beyond local use, in order:

1. Managed PostgreSQL/PostGIS + object storage for uploads; Alembic
   migrations tested in staging before production.
2. HTTPS everywhere (reverse proxy + certificates), secure cookies,
   production CORS allow-list, secrets in a manager — never in the repo.
3. MQTT broker with TLS, per-device credentials and topic ACLs
   (`infrastructure/mqtt/`, `docs/iot/mqtt-topics.md`).
4. ML service only with a versioned, evaluated model; experimental label
   until then.
5. Android AAB / iOS TestFlight via EAS — requires the user's own Google
   Play and Apple Developer accounts, signing keys kept out of git, privacy
   policy and data-safety declarations.
6. Monitoring/alerts, backup schedule with restore tests
   ([backup-restore.md](backup-restore.md)), CI gates before release.

Costs, providers and store approval are deliberately not estimated here —
verify current pricing and policies at that time.
