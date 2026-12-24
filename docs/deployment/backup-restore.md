# Backup & restore

A backup is verified only after a successful restore. No restore test is
claimed in this delivery — run one locally and record it in your test report.

## Local SQLite (default)

Backup (API stopped):

```bash
cp services/api/chiya_sathi.db backups/chiya_sathi-$(date +%F).db
cp -r services/api/uploads backups/uploads-$(date +%F)
```

Restore: stop the API, copy the `.db` file back over
`services/api/chiya_sathi.db`, restore `uploads/`, restart, log in and check
farms/history. Keep backups outside the project folder; they contain
personal farm data — encrypt if shared.

## PostgreSQL (Docker option)

```bash
docker compose -f infrastructure/docker/docker-compose.yml exec db \
  pg_dump -U chiya chiya_sathi > backups/chiya_sathi-$(date +%F).sql

# Restore into a fresh database (test this on a throwaway DB first):
docker compose -f infrastructure/docker/docker-compose.yml exec -T db \
  psql -U chiya -d chiya_sathi < backups/chiya_sathi-YYYY-MM-DD.sql
```

## What to back up

Database, uploaded images/reports, `.env` values (separately, securely),
translation overrides and crop-rule changes (in DB), firmware `config.h`
(device credentials — treat as secrets). Suggested local rhythm: before any
schema change and weekly during active development; retention is the user's
decision. Record backup date, size and restore-test result each time.
