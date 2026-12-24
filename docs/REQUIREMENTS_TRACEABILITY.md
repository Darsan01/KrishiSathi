# Requirements traceability — master prompt → this delivery

Source: `MASTER_PROMPT.docx` (28,833 words; extracted text kept as
`MASTER_PROMPT.extracted.txt`). Every master section and phase is mapped to
one status:

- **Implemented** — code/config present in this repo for local running.
- **Partial** — working slice; named gaps remain.
- **Documented-only** — plan/outline/template; not executed.
- **Deferred** — intentionally not done, with reason.

User overrides (22 Dec 2026) beat the master prompt where they conflict:
local VS Code run + ZIP delivery, sensor simulator instead of physical
testing, **no App Store / Play Store / cloud publishing**.

## Master prompt sections 1–27

| § | Requirement | Status | Evidence / reason |
|---|---|---|---|
| 1 | Role, inspect existing project, preserve brand/workflows | Implemented | `legacy-prototype/` preserved; `docs/architecture/phase1-audit-and-migration.md` |
| 2 | Vision: Nepal tea farmers, 12 platform goals | Partial | Core goals in app; field validation deferred (Phase 10) |
| 3A | Web: Next.js App Router, TS, Tailwind, responsive desktop layout, PWA | Implemented / Partial PWA | `apps/web/`; PWA polish partial |
| 3B | Android: Expo, camera, push, secure storage, offline, location consent | Partial | `apps/mobile/`; Phase-2 parity screens (assistant/learning/community/marketplace/expert) implemented, mobile typecheck passed (parent-verified 23 Dec); Phase-3 learning progress + analytics parent-verified 23 Dec (backend 23 tests, i18n 458, live progress 20%); Phase-4 disease library + seasonal calendar parent-verified 23 Dec (backend 27 tests, i18n 529, live disease library/calendar); Phase-5 finance + harvest parent-verified 23 Dec (backend 33 tests, i18n 564, live finance/harvest/backup/headers); Phase-6 avatar + weather forecast parent-verified 23 Dec (backend 39 tests, i18n 568, live avatar/forecast-not-configured); Phase-7 task repeat + expert queue parent-verified 23 Dec (backend 44 tests, i18n 591, live repeat/ICS/calibration/queue); push + real-device validation not done (Expo Go local) |
| 3C | iOS: sizes, camera/library, Keychain, push, offline | Partial | Same Expo codebase; no iOS device/build test in this environment |
| 4 | FastAPI modular monolith, Postgres/PostGIS, SQLAlchemy/Alembic, MQTT, Redis, Celery, WS/SSE, S3 | Partial | FastAPI + SQLAlchemy implemented; Postgres/PostGIS/Redis/MQTT as Docker config (untested, no Docker here); Celery/S3/WS deferred for local scope |
| 5 | Normalised DB, UUIDs, indexes, UTC, history never overwritten, seed, backup | Partial | Models + seed; backup/restore documented, restore test is user's local step |
| 6 | IoT: sensors, ESP32 hardware, connectivity, secure MQTT, live dashboard | Partial | Firmware code + ingestion + dashboard + simulator; **no physical hardware tested** per override; cheap NPK/pH accuracy limits documented in `docs/iot/` |
| 7 | Soil & crop suitability, sourced thresholds, comparison, scoring, history | Implemented (tea) / Partial (other crops) | Tea profile source-cited; coffee limited; other crops "insufficient data" until verified — by design, no invented thresholds |
| 8 | AI leaf disease detection, real ML, confidence, expert workflow | Implemented / experimental | Trained MobileNetV3-Small + logistic head (5,867 images, 6 classes, split 4107/880/880, held-out test accuracy 0.958, macro F1 0.957; parent-verified live diagnosis brown_blight 0.985). Caveats: likely-augmented dataset may inflate accuracy, CC BY-NC 4.0 non-commercial, **no Nepal field validation**; screening only, expert confirmation for serious cases |
| 9 | Contextual AI assistant, RAG, citations, selected language | Implemented / experimental | Extractive local RAG over curated knowledge base with citations; parent-verified live soil-pH answer with citation and backend tests (18 passed) incl. dosage refusal / no-match honesty. English content; ne/hi answer localisation remains Partial |
| 10 | Real weather provider abstraction, risk alerts | Partial | Provider call exists behind `WEATHER_API_KEY` (OpenWeatherMap-compatible); returns not-configured without a key, no fake forecast; live-key verification is the user's local step (see RUN_IN_VSCODE.md) |
| 11 | Explainable recommendations with evidence/confidence | Partial | Rule-based recommendations from soil/telemetry; broader engine future work |
| 12 | Full i18n en/ne/hi, no hardcoded UI text, admin-managed, completeness checks | Implemented / Partial review | `packages/i18n/` + `npm run i18n:check`; native review of ne/hi agricultural wording outstanding |
| 13 | Offline-first, sync status, conflict handling, no silent loss | Partial | Mobile cache/queue design; needs real-device validation |
| 14 | Security/privacy: Argon2, RBAC, rate limits, OWASP, threat models | Partial | Controls implemented in slices; Phase-2 TOTP two-factor authentication implemented and covered by backend tests (18 passed, parent-verified); `docs/security/threat-model.md`; no independent penetration test |
| 15 | Six roles, resource-level authorisation | Implemented / Partial | Role model + ownership checks; full matrix test coverage partial |
| 16 | UI/UX: green identity, dashboards, accessibility | Partial | Design tokens + responsive layouts; WCAG audit not completed |
| 17 | Admin panel incl. translations, crop rules, audit | Implemented / Partial | Admin panel + stats + seeded local admin parent-verified live (admin stats returned); crop-rule editing remains Partial |
| 18 | Comprehensive testing + CI + real evidence | Partial | API tests, i18n check, web build, CI workflow; mobile/AI/IoT physical tests deferred; see test plan |
| 19 | Docker deployment, env templates, health, backup, CI/CD | Partial / Documented | Compose + Dockerfiles + docs; **not run here (no Docker)**; local run is primary |
| 20 | Analytics/reporting, PDF/CSV export, data gaps | Partial | Dashboard/analytics slices; Phase-3 analytics + CSV/PDF report export parent-verified 23 Dec (live summary, PDF `%PDF-1.4`, CSV); seasonal calendar parent-verified Phase 4 (backend 27 tests, i18n 529, live December calendar); finance/harvest records parent-verified Phase 5 (backend 33 tests, live balance/harvest) |
| 21 | Migration mapping per existing function | Implemented | Phase 1 audit/migration doc |
| 22 | Monorepo structure | Implemented | `apps/ services/ firmware/ packages/ infrastructure/ datasets/ docs/` |
| 23 | Execution rules: no fake IoT/AI/science, no hardcoded text/secrets, honest reporting | Implemented as policy | STATUS.md + this file; simulated/not-configured labelling in app |
| 24 | Phases 1–7 implementation order | Partial | See phase table below |
| 25 | 25 final deliverables | Partial | Local-scope equivalents delivered; store/cloud/physical items deferred per override |
| 26 | Acceptance criteria | Partial | Local criteria testable via RUN_IN_VSCODE; physical/AI/store criteria explicitly not met yet |
| 27 | Real product, validate with real data | Partial | Architecture + honesty guardrails; real-data validation is Phase 10 future work |

## Phases 1–15

| Phase | Scope | Status | Notes |
|---|---|---|---|
| 1 | Audit & architecture | Implemented | `docs/architecture/` |
| 2 | Backend, DB, auth | Implemented / Partial | SQLite local default; Postgres via Docker config untested here |
| 3 | Web + Android + iOS frontend | Implemented / Partial | Expo Go local; no store builds, no real-device test evidence yet |
| 4 | Physical IoT hardware | Partial | Firmware + MQTT design + simulator; **hardware not purchased/tested** (override) |
| 5 | AI/ML + soil intelligence | Implemented / experimental | Soil engine implemented; RAG assistant + trained leaf model parent-verified (accuracy 0.958 held-out, caveats in §8); Nepal validation outstanding |
| 6 | Integration, security, QA, validation | Partial | Test plan/report template + CI; load/pen/pilot testing not executed; no fabricated results |
| 7 | Production/cloud/store release | **Deferred → local** | Converted to local deployment per override; cloud/store documented as future manual steps only |
| 8 | CN7000 dissertation | Documented-only | Outline + evidence pack; **dissertation writing is the student's academic work**; no results invented |
| 9 | Final audit & handover | Partial | STATUS + traceability + `docs/handover/`; final verification is run/recorded at packaging |
| 10 | Field pilot & farmer validation | Documented-only | Plan/protocols/templates; no contact, recruitment or field data |
| 11 | Business/product strategy | Documented-only | Plan with labelled assumptions; no revenue/adoption claims |
| 12 | Operations/maintenance/AI improvement | Documented-only | Maintenance/monitoring plan; nothing in production to operate |
| 13 | Scope freeze / MVP gates | Implemented as policy | MVP = local runnable core; gates recorded in STATUS.md |
| 14 | Settings/account/personalisation/UX module | Partial | Language/theme/profile + Phase-2 TOTP 2FA (test-verified); sessions, quiet hours, 2FA, backup/restore implemented and verified in later phases |
| 15 | Onboarding/UX additions in prompt tail | Partial | Onboarding/auth flows in apps; remaining UX items tracked as future work |

## Phase-2 additions (23 Dec 2026, parent-verified)

Parent integration verification recorded in STATUS.md: backend pytest
**18 passed**, ML pytest **4 passed**, i18n **421 keys** en/ne/hi,
web+mobile typecheck and web build passed, live flow exercised
(assistant citation, 5 lessons, community like+comment, marketplace
order 500 NPR pending_payment, admin stats, diagnosis brown_blight
0.985 through API → ML service).

| Feature | Status | Evidence / remaining gap |
|---|---|---|
| Assistant RAG with citations | Implemented / experimental | Live cited soil-pH answer; dosage refusal + no-match honesty in tests; Nepali answer live-verified Phase 3, Hindi/native review Partial |
| Learning lessons | Implemented | 5 lessons live; progress persistence parent-verified Phase 3 (complete → 20%) |
| Community comments + likes | Implemented | Live like + comment; moderation tooling Partial |
| Marketplace orders | Implemented / Partial | Live order total 500 NPR, status pending_payment; **payments not connected**, no stock decrement claim |
| Expert replies | Implemented | Backend tests (expert-only PATCH, farmer notification); owner-cancel allowed |
| Admin panel + stats + seeded admin | Implemented | Live admin stats; seeded `admin@chiyasathi.local` local-only |
| Weather provider key | Partial | Provider code + mocked mapping tested; **live key call not verified** (needs user's key); not-configured path verified, no fake forecast |
| 2FA (TOTP) | Implemented | Backend tests: setup → verify → login challenge → disable; secret stored in preferences JSON (local scope, encrypt before real deployment) |
| Mobile parity screens | Implemented / Partial | Assistant/learning/community/marketplace/expert screens; typecheck passed; **real-phone Expo Go check by user outstanding** |
| Trained leaf model | Implemented / experimental | 5,867 images, 6 classes, split 4107/880/880, held-out accuracy 0.958 / macro F1 0.957, live brown_blight 0.985. Caveats: likely-augmented dataset (leakage may inflate accuracy), CC BY-NC 4.0, no Nepal validation, blister blight not in classes |

## Phase-3 additions (23 Dec 2026, parent-verified)

Parent integration evidence: backend pytest **23 passed**, i18n **458
keys** en/ne/hi, web+mobile typecheck + web build passed; live analytics
summary, lesson complete → progress 20%, Nepali assistant answer with
citation, sessions list, PDF report (`%PDF-1.4`), CSV report, crop
compare tea/cardamom suitable with sourced profiles (ginger/maize/rice
verified FAO EcoCrop, vegetables still `insufficient_data`).

| Feature | Status | Evidence / remaining gap |
|---|---|---|
| Learning progress | Implemented | Live complete → progress 20% persisted |
| Analytics summary + report export | Implemented | Live summary; PDF/CSV downloads verified |
| Order workflow | Implemented / Partial | Backend tests (23 passed); payments still not connected |
| Assistant Nepali answers | Implemented / Partial | Live Nepali cited answer; Hindi/native review Partial |
| Sessions | Implemented | Live sessions list; pre-Phase-3 refresh tokens rejected, log in once again |
| Verified crop profiles | Implemented / Partial | Cardamom/ginger/maize/rice sourced; vegetables `insufficient_data` |

## Phase-4 additions (23 Dec 2026, parent-verified)

Parent integration evidence: backend pytest **27 passed**, i18n **529
keys** en/ne/hi, web+mobile typecheck + web build passed; live
6-disease library, manure 4 ropani × 250 kg = 1000 kg / 20 bags, sensor
alerts check (none on healthy demo readings), December seasonal
calendar, search type filter, test notification.

| Feature | Status | Evidence / remaining gap |
|---|---|---|
| Disease library | Implemented | Live 6-disease library; mobile hidden route + dashboard link (search, detail, severity, sources); screening guidance only, no pesticide dosage |
| Manure calculator | Implemented | Live 4 ropani × 250 kg = 1000 kg / 20 bags; arithmetic on farmer-supplied rate with soil-test disclaimer |
| Sensor alerts | Implemented | Live alerts check; deduped notifications respecting quiet hours; simulated readings labelled |
| Seasonal calendar | Implemented | Live December calendar; mobile month view with current-month highlight; local-verification note retained |
| Admin role management | Implemented | Backend tests (27 passed); self-demotion protection + audit |
| Search type filter | Implemented | Live filtered search (farms) |
| Test notification | Implemented | Live test notification created |

## Phase-5 additions (23 Dec 2026, parent-verified)

| Feature | Status | Evidence |
|---|---|---|
| Finance records | Implemented | Backend 33 tests; live income 15000/expense 4000/balance 11000; mobile + web screens |
| Harvest records | Implemented | Live 120.5 kg tea harvest summary; mobile + web screens |
| Expert scan verification | Implemented | Backend tests; verified label kept separate from model prediction |
| Soil CSV import | Implemented | Backend tests; per-row errors, 500-row cap |
| Tomato + cabbage profiles | Implemented | FAO EcoCrop sourced thresholds |
| Backup export + security headers | Implemented | Live backup.json; Cache-Control no-store, X-Frame-Options DENY |
| Accessibility contrast | Implemented | WCAG AA ratios recorded by web agent |

## Phase-6 additions (23 Dec 2026, parent-verified)

Backend 39 tests passed; i18n 568 keys; web+mobile typecheck; web build
passed; load smoke 20/20 HTTP 200. Live: recommendations
pending_tasks (medium) + seasonal (low) with reasons, search "blight"
-> 2 diseases + 1 lesson, forecast honest not_configured without key,
audit CSV export, avatar upload.

| Feature | Status | Evidence |
|---|---|---|
| Profile avatar + image uploads | Implemented | Live avatar upload; dashboard/settings display with initials fallback |
| Weather forecast | Implemented (key-gated) | Honest not_configured without key; live-key call still unverified |
| Wider search + recommendations v2 | Implemented | Live blight search; prioritised recommendations with reasons |
| Admin audit CSV + offline queue (web) | Implemented | Live audit export; web offline task queue |
| Dissertation evidence pack | Documented | `docs/DISSERTATION_EVIDENCE_PACK.md` outline only, no dissertation writing |

## Phase-7 additions (23 Dec 2026, parent-verified)

Parent integration evidence: backend pytest **44 passed**, i18n **591
keys** en/ne/hi, web+mobile typecheck + web build passed; live task
repeat created 3 weekly copies, ICS export contained 5 events,
calibration offset `-0.35` computed, expert queue endpoint responded.

| Feature | Status | Evidence / remaining gap |
|---|---|---|
| Recurring tasks + ICS export | Implemented | Live 3 weekly copies; ICS 5 events; web/mobile repeat controls |
| Backup restore | Implemented | Backend tests; duplicate skipping; user/secret fields ignored |
| Sensor calibration records | Implemented | Live offset `-0.35`; owner-only backend tests |
| Expert queue + assignment | Implemented | Live queue endpoint; assign/reply/status and mobile expert view |
| Verified-diagnosis CSV export | Implemented | Expert/admin only; metadata only, no image bytes |

## Final local acceptance and external blockers

See [FINAL_ACCEPTANCE_CHECKLIST.md](FINAL_ACCEPTANCE_CHECKLIST.md) for the
master-prompt criterion-by-criterion sign-off boundary and
[security/SECURITY_CHECKLIST.md](security/SECURITY_CHECKLIST.md) for
deployment security actions. Implemented locally does not mean externally
validated. The following remain external-blocked or manual: physical
ESP32/sensor and MQTT field validation; App Store/Play Store/cloud
publishing; live weather call with the user's provider key; Nepal field
validation and commercial licence review for the leaf model; independent
penetration test; production database/TLS/secrets/monitoring; real-device
testing; payment provider; farmer pilot/usability results; dissertation
authorship; business launch and production operations.

## Explicit non-claims

- No physical sensor, ESP32, MQTT broker, Docker stack, farmer pilot,
  usability study, independent penetration test, production load test,
  cloud deployment or store publication was completed in this delivery.
  A small local load smoke run (20/20 HTTP 200) is not a production load test. Live weather is only
  claimed once a real-key call is verified; the trained model is claimed
  only with the §8 caveats (augmented-dataset leakage risk, CC BY-NC,
  no Nepal validation).
- No dissertation text, pilot results or business figures were
  generated. Templates contain blanks, not invented data. Model metrics
  above are from the recorded held-out evaluation, not invented.
