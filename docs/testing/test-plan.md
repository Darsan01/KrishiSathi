# Test plan (Phase 6, local scope)

Principle: **PASS only for tests actually executed**, with command + output
recorded in a copy of [test-report-template.md](test-report-template.md).
Simulated-data tests are labelled as such and never reported as physical
validation. No load, penetration, pilot or usability results exist yet —
none are claimed.

## Automated checks (run these; CI runs the same)

| ID | Area | Command | Covers |
|---|---|---|---|
| T-API | Backend | `cd services/api && python -m pytest -q` | Register/login/me, farm/plot/task CRUD, ownership isolation (user B cannot read user A's farm), soil assessment (favourable → suitable/conditional; sparse → insufficient data), crop comparison, device register + telemetry ingest + dedup + dashboard freshness/simulated flag, diagnosis upload → pending model with null prediction, i18n endpoint, admin-only translation guard, weather not-configured |
| T-I18N | Translations | `npm run i18n:check` | en/ne/hi identical key sets |
| T-WEB | Web | `npm run typecheck && npm run build:web` | TypeScript + production build |
| T-CI | Pipeline | `.github/workflows/ci.yml` | Same three jobs on push/PR |

## Manual local acceptance (user, via RUN_IN_VSCODE.md)

| ID | Journey | Expected |
|---|---|---|
| M-01 | Seed + login as demo user on web | Dashboard loads, demo farm visible |
| M-02 | Create farm + plot, add/complete task | Persist after page reload (backend-stored) |
| M-03 | Run sensor simulator, open sensor dashboard | Readings update, labelled **simulated**, with units/timestamps |
| M-04 | Stop simulator, wait | Device shows last-known/offline, not "live" |
| M-05 | Submit soil sample, assess tea, compare crops | Classification + favourable/limiting/missing + confidence; unverified crops say insufficient data |
| M-06 | Upload leaf photo | Saved as pending/experimental; **no invented disease label** |
| M-07 | Switch language en → ne → hi | All visible strings change; preference persists |
| M-08 | Expo Go on phone (LAN IP) | Login + same farm data as web |
| M-09 | Weather screen without API key | Honest "not configured", no fake forecast |

## Security checks (design + targeted tests)

OWASP ASVS / API Top 10 mapping in
[../security/threat-model.md](../security/threat-model.md). Verify: IDOR by
changing farm IDs, role guards on admin routes, upload type/size rejection,
auth rate limiting, no secrets in repo (`grep` for keys/passwords outside
`.env.example` placeholders), tokens not in localStorage. This is internal
testing — **not** an independent penetration test.

## Explicitly NOT tested in this delivery

Physical ESP32/sensors, MQTT broker runtime, Docker stack runtime,
PostgreSQL/PostGIS runtime, trained AI model metrics, load/performance,
real Android/iOS devices, offline conflict resolution on device, farmer
usability, field pilot. Each needs hardware/accounts/participants listed in
[../../STATUS.md](../../STATUS.md).
