# Handover report (Phase 9, local delivery)

## What was delivered

A local-runnable Chiya Sathi monorepo (web, mobile, API, ML interface,
firmware code, simulator, shared i18n/packages, Docker/CI configuration,
documentation), developed from the preserved Chiya Sathi AI Pro prototype,
packaged as a ZIP for the user to test in VS Code. Start:
[../../RUN_IN_VSCODE.md](../../RUN_IN_VSCODE.md). Honest status:
[../../STATUS.md](../../STATUS.md). Requirement-by-requirement map:
[../REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md).

## Verified vs not verified

Verified means executed with recorded output in the delivery/test report:
backend tests, i18n completeness, web typecheck/build are the automated
gates. **Not verified here:** Docker/Postgres/Redis/MQTT runtime, physical
ESP32/sensors, trained AI model, live weather, real mobile devices, cloud/
store deployment, field pilot, usability with farmers. Simulated data is
labelled simulated everywhere it appears.

## Reproducibility checklist

- [ ] Unzip, open folder in VS Code
- [ ] Backend venv → install → seed → uvicorn :8000 → `/health` OK
- [ ] `npm install` → web :3000 → demo login works
- [ ] Simulator running → dashboard shows labelled simulated readings
- [ ] Expo Go with LAN IP → same account/data on phone
- [ ] `pytest`, `i18n:check`, typecheck/build recorded in a test report

## Remaining work, in priority order

1. User local verification + bug list from real use.
2. Nepali/Hindi native review of agricultural strings.
3. Dataset download/licence check → train + evaluate leaf model → only then
   enable predictions with metrics and model versioning.
4. Weather API key → live provider behind the existing abstraction.
5. Physical ESP32 build → calibration → MQTT/TLS → field validation
   (ethics/permission first for research use).
6. Docker/Postgres runtime verification; backup restore test.
7. Dissertation writing by the student from the evidence pack.
8. Only if desired later: cloud deployment and store releases with the
   user's own accounts (documented in deployment docs).

## Demo sequence (local, labelled)

Login → farm/plot → simulator dashboard (simulated) → soil sample + tea
suitability + crop comparison → leaf upload (experimental status) →
recommendations → language switch en/ne/hi → tasks → admin/translations.
Fallback: screenshots/recording, clearly labelled, if live demo fails.
