# Final acceptance checklist — master prompt to evidence

Date of recorded evidence: 23 Dec 2026. “Accepted locally” means the feature
is present and evidenced in the local single-folder delivery. It does not mean
physical hardware, store publication, farmer pilot, commercial operation or
independent security certification has occurred.

## Acceptance summary

| Master-prompt criterion | Result | Evidence |
|---|---|---|
| Preserve prototype, brand and workflows | Accepted locally | `legacy-prototype/`; green Chiya Sathi web/mobile interfaces |
| Web application | Accepted locally | Next.js app; typecheck and production build passed |
| Android/iOS application codebase | Accepted locally / device check external | Expo app; mobile typecheck passed; physical-device test still required |
| Backend, database, auth and six roles | Accepted locally | FastAPI/SQLite local default; backend 44 tests; RBAC/ownership tests; seeded farmer/admin |
| Farms, plots, tasks and records | Accepted locally | CRUD, repeat tasks, ICS export, finance and harvest records |
| Soil and crop suitability | Accepted locally with sourced limits | Tea/coffee/cardamom/ginger/maize/rice/tomato/cabbage profiles; generic vegetables honestly `insufficient_data`; lab confirmation guidance |
| IoT ingestion and dashboard | Accepted locally for simulator | Device registry, telemetry, freshness/simulated labels, alerts, calibration; physical ESP32 not tested |
| ESP32 firmware | Code delivered / hardware external | Firmware in repo; compile/flash/field validation not evidenced here |
| AI leaf screening | Accepted experimentally | MobileNetV3 model, 5,867 images, 6 classes, held-out accuracy 0.958/F1 0.957, live brown_blight 0.985; leakage, CC BY-NC and no-Nepal-validation caveats |
| Expert workflow | Accepted locally | Queue, assign, reply/status, diagnosis verification, verified CSV export |
| AI assistant/RAG | Accepted experimentally | Extractive cited answers, dosage refusal, Nepali live answer; Hindi/native review remains |
| Weather | Code accepted / live key external | Provider integration and forecast; honest not-configured state; no live-key call evidenced |
| Recommendations | Accepted locally | Sensor/season/task recommendations with priority and reason |
| English/Nepali/Hindi i18n | Accepted locally / native review external | 591 identical keys en/ne/hi; completeness check passed |
| Offline behaviour | Partial | Web task queue, mobile cache/queue design; real-device/conflict validation external |
| Security controls | Accepted locally / pen test external | Argon2id, JWT sessions, TOTP, RBAC, audit, headers, upload checks; no independent penetration test |
| Admin panel | Accepted locally | Stats, users/roles, audit/export, translations, verified-diagnosis export |
| Community/marketplace/learning | Accepted locally | Comments/likes/images, cart/orders/status/stock, lessons/progress; payments not connected |
| Analytics/reports | Accepted locally | Summary, CSV/PDF reports, backup JSON and restore |
| Accessibility | Partial | Skip link, focus, labels, target size and WCAG AA contrast checks; full independent audit external |
| Testing/CI evidence | Accepted locally | Backend 44, ML 4, i18n 591, web/mobile typecheck, web build, load smoke 20/20 |
| Docker/Postgres/MQTT deployment config | Config delivered / runtime external | Compose/config/docs present; Docker stack not run in build environment |
| Local deployment package | Accepted locally | Single `chiya-sathi` folder, one-click start, VS Code tasks, review/user manuals |
| App Store/Play Store/cloud release | External / deferred by override | No store or cloud publication performed |
| Field pilot and farmer validation | External | Plan/templates only; no recruitment, consent, field data or results |
| Dissertation | External student work | Evidence-pack outline only; no dissertation text generated |
| Business/operations launch | External | Plans with assumptions only; no revenue/adoption/operations claim |

## Role acceptance checks

| Role | Acceptance evidence | Remaining check |
|---|---|---|
| Farmer | Demo login and live farm/task/soil/scan/order/finance flows | Review on user's machine/phone |
| Farm manager | Role exists with backend authorisation model | Confirm exact assignment workflow with owner/admin during review |
| Agricultural expert | Queue/reply/verify covered by backend tests and live queue endpoint | Promote a second local account and review end-to-end |
| Agricultural administrator | Role and expert/admin functions present | Review least-privilege assignment before deployment |
| IoT administrator | Device/calibration authorisation present | Physical device and MQTT broker validation external |
| Platform administrator | Seeded admin, stats, role change, audit/export verified | Change seeded credentials before shared use |

## Final evidence numbers

- Backend: **44 tests passed**.
- ML service: **4 tests passed**.
- i18n: **591 identical keys** in English, Nepali and Hindi.
- Web: typecheck and production build passed.
- Mobile: typecheck passed; physical-device test not evidenced.
- Load smoke: **20/20 HTTP 200** in the recorded local smoke run; this is not
  a capacity or production load-test claim.
- Live phase-7 checks: task repeat created 3 weekly copies, ICS export had
  5 events, calibration offset `-0.35` computed, expert queue responded.

## Sign-off boundary

The local application is ready for the user's review and local deployment
testing. It is **not** signed off as a public production service until the
external items above—especially credentials/secrets, TLS, production database,
penetration test, device/hardware validation, Nepal model validation, live
weather/payment providers, privacy review and farmer pilot—are completed.
