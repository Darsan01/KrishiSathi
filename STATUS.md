# KrishiSathi — honest status

Snapshot for the local ZIP delivery. Statuses use the master prompt's own
vocabulary. **Nothing below claims a test, deployment or publication that did
not happen.** Final verification commands and results belong in the delivery
report / [docs/testing/test-plan.md](docs/testing/test-plan.md); if a check
was not run in the build environment, it says so.

## User overrides applied (22 Dec 2026)

- **Local-only**: run on the user's device via VS Code / Expo Go. No App
  Store, Play Store, cloud hosting or domain deployment in this delivery.
- **No physical sensor testing**: ESP32 firmware is written; the sensor flow
  is exercised with a clearly-labelled simulator.
- **ZIP delivery**: user tests later in VS Code — see
  [RUN_IN_VSCODE.md](RUN_IN_VSCODE.md).

## Implemented (code present in this repository)

- Monorepo: Next.js web, Expo mobile, FastAPI API, ML service interface,
  ESP32 firmware, shared packages, legacy prototype preserved.
- Central i18n resources for English / Nepali / Hindi with a completeness
  check (`npm run i18n:check`); UI strings via translation keys.
- Backend modules for auth/RBAC, farms/plots, tasks, soil samples and
  suitability assessment, IoT devices/telemetry, diagnoses, community,
  marketplace, expert requests, notifications, translations, admin, audit.
- Soil suitability engine with source-cited tea thresholds, per-parameter
  scores, favourable/limiting/missing factors and confidence; unverified
  crops return "insufficient data" rather than invented scores.
- Sensor simulator path and dashboard freshness labelling
  (live / last known / offline / simulated).
- Docker Compose + Dockerfiles + CI workflow as configuration (see below).

## Partial / experimental

- **AI leaf diagnosis (experimental, implemented)**: trained
  MobileNetV3-Small + logistic head, 5,867 images / 6 classes, held-out
  test accuracy 0.958 (macro F1 0.957), live-verified brown_blight 0.985
  through API → ML service. Caveats: likely-augmented dataset may inflate
  accuracy, licence CC BY-NC 4.0 (non-commercial), no Nepal field
  validation — screening only, never a definitive diagnosis.
- **Weather**: provider abstraction returns "not configured" without an API
  key; no forecast is fabricated.
- **Agricultural assistant / RAG (experimental, implemented)**: extractive
  retrieval over a curated knowledge base with citations; live cited answer
  and dosage-refusal/no-match behaviour verified. Nepali answer live-
  verified in Phase 3 (23 Dec); Hindi answer text and native-speaker
  review remain Partial.
- **Offline sync**: local caching/queue design; conflict resolution needs
  device testing to validate.
- **Translations**: en/ne/hi key-complete, but Nepali/Hindi agricultural
  wording still needs native-speaker review.
- **Admin panel / marketplace / community / expert / learning** (Phase 2,
  parent-verified): admin panel + stats + seeded local admin, community
  comments/likes, marketplace orders (pending_payment), expert replies,
  5 learning lessons and TOTP 2FA implemented and verified (backend 18
  tests, live flow below). Payments are **not** connected. Phase-3
  (analytics/report export, learning progress, order workflow, Nepali
  assistant, sessions, verified crop profiles) is parent-verified —
  evidence below. Phase-4 (disease library, manure calculator, sensor
  alerts, seasonal calendar, admin roles, search filters, test
  notification) is parent-verified — evidence below. Phase-5 mobile
  finance + harvest screens are Partial until parent verifies them
  against the landed backend.

## Documented only (plans, not executed)

- Phase 7 production/cloud/store deployment → converted to
  [local deployment](docs/deployment/local-deployment.md); cloud/store steps
  documented as future manual work, **not done**.
- Phase 8 CN7000 dissertation → outline + evidence-pack structure only
  ([docs/dissertation/outline-and-evidence-pack.md](docs/dissertation/outline-and-evidence-pack.md)).
  Writing the dissertation is the student's own academic work.
- Phase 10 field pilot, Phase 11 business strategy, Phase 12 operations →
  plans/templates in `docs/pilot/`, `docs/business/`, `docs/operations/`.
  No farmers contacted, no pilot run, no revenue or adoption figures exist.

## Phase-2 verification (23 Dec 2026, parent integration)

- [x] Assistant RAG answers with citations verified (live cited answer;
      ne/hi answer text still Partial)
- [x] Learning lessons verified (5 lessons live; progress = Phase 3)
- [x] Community comments/likes verified (live like + comment)
- [x] Marketplace orders verified end-to-end (500 NPR pending_payment;
      payments not claimed)
- [x] Expert replies verified (backend tests, expert-only + notification)
- [x] Admin panel + stats + seeded admin verified (live admin stats)
- [ ] Live weather verified with a real `WEATHER_API_KEY` — still open
- [x] 2FA TOTP verified (backend tests: enrol, login challenge, disable)
- [x] Mobile parity screens typecheck-verified — Expo Go real-phone check
      by user still open
- [x] Trained leaf model verified (CC BY-NC licence, split 4107/880/880,
      held-out accuracy 0.958 with augmented-dataset caveat, live 0.985)

## Phase-3 verification (23 Dec 2026, parent integration)

- [x] Backend pytest **23 passed**; i18n **458 keys** en/ne/hi;
      web+mobile typecheck and web build passed
- [x] Analytics summary live; lesson complete → progress 20% persisted
- [x] Nepali assistant answer with citation live
- [x] Sessions list live; PDF report (`%PDF-1.4`) and CSV report live
- [x] Crop compare live: tea/cardamom suitable with sourced profiles
      (ginger/maize/rice verified FAO EcoCrop; vegetables still
      `insufficient_data`)
- Note: pre-Phase-3 refresh tokens are rejected; users log in once again.

## Phase-4 verification (23 Dec 2026, parent integration)

- [x] Backend pytest **27 passed**; i18n **529 keys** en/ne/hi;
      web+mobile typecheck and web build passed
- [x] Live 6-disease library; manure 4 ropani × 250 kg = 1000 kg /
      20 bags; alerts check (none on healthy demo readings)
- [x] Live December seasonal calendar; search type filter; test
      notification

## Phase-5 mobile finance/harvest

- [x] Parent-verified with phase-5 integration (backend 33 tests, live
      finance balance and harvest summary; web client field mapping checked)

## Deferred / blocked on external things

| Item | Blocked on |
|---|---|
| Physical ESP32 + sensor validation, calibration | Hardware purchase + farm access |
| Nepal field validation of leaf model | Trained model delivered (0.958 held-out, CC BY-NC, augmented-dataset caveat); Nepal field photos + expert labels needed before field claims |
| Live weather | User's own `WEATHER_API_KEY` (see RUN_IN_VSCODE.md); code path exists, live call unverified here |
| PostgreSQL/PostGIS + Redis + Mosquitto runtime test | Docker not available in build environment; config provided, SQLite is the tested local default |
| Real Android/iOS device testing | User's phone via Expo Go (RUN_IN_VSCODE.md §6) |
| Store/cloud publishing | Explicitly out of scope per user override |
| Farmer usability / pilot results | Ethics approval, participants, farm permission |
| Dissertation text, poster, viva answers | Student authorship (outline/evidence structure provided) |

## How to verify this status yourself

```bash
cd services/api && python -m pytest -q
npm run i18n:check
npm run typecheck && npm run build:web
```

Then run the app locally ([RUN_IN_VSCODE.md](RUN_IN_VSCODE.md)), log in as
`demo@chiyasathi.local` / `Demo1234!`, run the sensor simulator, and check
the dashboard labels simulated data as simulated.

## Integration verification actually run (22 Dec 2026, build environment)

- Backend API tests: `pytest -q` in services/api — **10 passed**.
- ML service tests: `pytest -q` in services/ml-service (with Pillow installed) — **4 passed**.
- i18n completeness: **347 identical keys** across en/ne/hi.
- Web: `tsc --noEmit` passed; `next build` passed (route `/` 29.9 kB, First Load JS 117 kB).
- Mobile: `tsc --noEmit` passed after fixing one SectionTitle children-type error found by this check. Not run on a physical phone/emulator.
- Live local flow: seeded SQLite demo, started uvicorn, ran sensor simulator `--once` — payload accepted, dashboard returned 8 simulated readings labelled simulated + live freshness; tea soil assessment returned suitable for a favourable lab sample; weather returned not_configured (no fake forecast).
- Not tested then: Docker/Postgres/PostGIS/Redis/Mosquitto runtime, ESP32 compile/flash, physical sensors, real phone. (Trained model since delivered — see Phase-2 verification below.)
- Bugfix 23 Dec 2026: dashboard crash `recommendations.map is not a function` after login — backend returns `{farm_id, recommendations:[...]}` but api-client typed it as a bare array. Fixed by normalising wrapped responses in packages/api-client (recommendations, compareCrops, search, activity, getTranslations) plus Array.isArray guards in web/mobile. Web+mobile typecheck and web build re-verified.

## Phase-2 integration verification (23 Dec 2026)
- Backend pytest 18 passed; ML pytest 4 passed; i18n 421 keys en/ne/hi; web+mobile typecheck passed; web build passed.
- Live flow: assistant answered soil pH with citation; 5 lessons; community like+comment; marketplace order total 500 NPR pending_payment; admin stats; diagnosis upload through API -> ML service returned brown_blight 0.985 completed.
- Trained model: MobileNetV3-Small features + logistic head, 5,867 images 6 classes, stratified split 4107/880/880, held-out test accuracy 0.958 macro F1 0.957. Caveat: dataset likely augmented, near-duplicate leakage may inflate accuracy; no Nepal field validation; licence CC BY-NC 4.0 non-commercial. Model file 6.0 MB included; dataset downloads excluded from ZIP. Run VS Code task "Chiya: 9 Setup AI Model" once, then START_CHIYA starts ML service automatically.

## Phase-3 integration verification (23 Dec 2026)
- Backend pytest 23 passed; i18n 458 keys; web+mobile typecheck; web build passed.
- Live: analytics summary, lesson complete -> progress 20%, Nepali assistant answer with citation, sessions list, PDF report (%PDF-1.4), CSV report, crop compare tea/cardamom suitable with sourced profiles (ginger/maize/rice verified FAO EcoCrop, vegetables still insufficient_data).
- Note: pre-phase-3 refresh tokens are rejected; users log in once again.

## Phase-4 integration verification (23 Dec 2026)
- Backend pytest 27 passed; i18n 529 keys; web+mobile typecheck; web build passed.
- Live: 6-disease library, manure 4 ropani x 250 kg = 1000 kg / 20 bags, alerts check (none on healthy demo readings), December seasonal calendar, search type filter, test notification. Manure UI aligned to ropani/rate/bag arithmetic with disclaimer; search type mapped singular->plural in client.

## Phase-5 integration verification (23 Dec 2026)
- Backend pytest 33 passed; i18n 564 keys; web+mobile typecheck; web build passed; WCAG AA contrast fixes.
- Live: finance income 15000/expense 4000/balance 11000, harvest 120.5 kg tea, backup.json keys with Cache-Control no-store + X-Frame-Options DENY. Finance/harvest date defaults to today; web client maps entry_type/description/entry_date and quality/harvest_date to backend fields.

## Phase-6 additions (23 Dec 2026, parent-verified below)
- Mobile: profile avatar from `preferences.avatar_url` (initials fallback) on dashboard + settings; hidden `/weather` forecast screen (current + forecast, honest not-configured state); mobile typecheck passed. Not device tested.
- Docs: phase-5 marked parent-verified (backend 33, i18n 564, live finance/harvest/backup/headers); `docs/DISSERTATION_EVIDENCE_PACK.md` outline added (mapping only, no dissertation writing).

## Phase-6 integration verification (23 Dec 2026)
- Backend pytest 39 passed; i18n 568 keys; web+mobile typecheck; web build passed. Load smoke 20/20 HTTP 200.
- Live: recommendations pending_tasks(medium)+seasonal(low) with reasons, search blight -> 2 diseases + 1 lesson, forecast honest not_configured without key, audit CSV export, avatar upload.

## Phase-7 additions (23 Dec 2026, parent-verified below)
- Mobile: task repeat action and expert queue for expert/admin roles.
  Mobile typecheck passed. Not device tested.

## Phase-7 integration verification (23 Dec 2026)
- Backend pytest 44 passed; i18n 591 keys; web+mobile typecheck; web build passed.
- Live: task repeat created 3 weekly copies, ICS export 5 events, calibration offset -0.35 computed, expert queue endpoint OK. Web calibration offset/scale adapted to backend reference/measured.

## Final documentation and acceptance boundary (23 Dec 2026)
- User manual: [USER_MANUAL.md](USER_MANUAL.md) — farmer, farm manager,
  expert, agricultural/IoT/platform administrator guides, all major sections,
  local logins, safety and troubleshooting.
- Final acceptance: [docs/FINAL_ACCEPTANCE_CHECKLIST.md](docs/FINAL_ACCEPTANCE_CHECKLIST.md).
- Security: [docs/security/SECURITY_CHECKLIST.md](docs/security/SECURITY_CHECKLIST.md).
- Local application is ready for user review/local deployment testing.
  Public production sign-off remains blocked on external items: physical
  hardware, store/cloud publishing, live weather key, Nepal model validation,
  independent penetration test, production TLS/database/secrets/monitoring,
  real-device testing, payments, farmer pilot, dissertation and business launch.

## FINAL integration verification (23 Dec 2026)
- Backend pytest 53 passed (incl. 9 role-matrix tests); ML 4 passed; i18n 605 keys en/ne/hi; web+mobile typecheck; web build passed.
- Live login every role: farmer/manager farms=1 admin 403 queue 403; expert queue 200; agri-admin stats+queue 200; iot-admin restricted; platform admin all 200.
- Deployment package: infrastructure/docker/docker-compose.prod.yml (PostGIS/Redis/Mosquitto/ML/API/web/Caddy), DEPLOYMENT.md, .env.production.example, backup/restore scripts, CI. Docker not executed here (unavailable); YAML validated, first-boot smoke checks in guide.
- Production startup refuses weak JWT/SQLite/wildcard CORS/privileged registration.

## Advanced enhancements (24 Dec 2026, Partial until parent verifies)
- Research/architecture/safety/provider guide: docs/ADVANCED_ENHANCEMENTS.md
  (Sentinel-2 NDVI/NDMI bands+resolution+cloud masking, soil lab vs sensor
  separation, blister-blight environmental risk literature, FAO-56
  irrigation basis, Copernicus DEM GLO-30 limits, yield analytics rules).
- Satellite/DEM providers are optional and `not_configured` without the
  user's own Copernicus credentials; no live imagery verified.
- Disease output is environmental risk only, never a confirmed outbreak;
  irrigation is recommendation-only, no relay/pump tested; no yield
  forecast without sufficient verified history.

## Advanced enhancements verification (24 Dec 2026, parent integration)
- Backend pytest 59 passed; i18n 649 keys; web+mobile typecheck; web build passed.
- Live: satellite status not_configured (Copernicus Sentinel-2), soil lab create 201 + compare 200, GIS farm 200, disease risk low with completeness, irrigation recommendation 200 + relay recommendation_only disabled, yield forecast insufficient_data.
- Satellite fetching, relay automatic control, DEM/slope derivation remain not-configured/not-implemented by design until credentials/hardware/local validation.

## Audit/repair stage (24 Dec 2026, Partial until parent verifies)
- Audit docs in docs/audit/ from actual source: mobile localhost root cause, shared mobile role nav, no super_admin before, ML training-platform gaps. Baseline ac23ce5/26cd3c1, 59 backend tests, 649 i18n keys.
- External limits: physical phone test, GPU availability, owned/licensed datasets, Nepal validation.

## Audit/repair/super-admin/AI-studio verification (24 Dec 2026, parent)
- Backend 64 tests; i18n 756 keys; web+mobile typecheck; web build.
- Live: super_admin login + permissions, super-admin overview 200, AI overview 200, public registration forced farmer even when requesting super_admin.
- Mobile physical-phone, GPU, annotation UI, tabular/time-series trainers remain external/next-pass; training pipeline proven by fixture test.
