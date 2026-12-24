# Dissertation Evidence Pack — Outline Only

This document maps Chiya Sathi artefacts to likely dissertation chapters so the
author can select and cite evidence. It is an outline and index only: it does
not write the dissertation, its analysis, or its conclusions. All claims below
must be re-checked by the author against the linked files before use, and
limitations must be reported alongside results.

## Chapter mapping

| Likely chapter | Evidence available in this repo | Source files |
|---|---|---|
| Introduction / problem context | Nepal tea regions (Ilam, Jhapa, Panchthar, Dhankuta), farmer workflows preserved from prototype, local-first scope decision | `legacy-prototype/`, `docs/REQUIREMENTS_TRACEABILITY.md`, `STATUS.md` |
| Literature / related work | Tea suitability thresholds and sources; leaf-disease dataset research; crop profiles with FAO EcoCrop citations | `docs/ai-research/`, `services/api/app/suitability.py`, `datasets/` |
| Requirements | 28,833-word master prompt decomposed into traceability rows with Implemented/Partial/Documented/Deferred status | `docs/REQUIREMENTS_TRACEABILITY.md` |
| System design / architecture | Monorepo: Next.js web, Expo mobile, FastAPI API, ML service, ESP32 firmware, MQTT/simulator; shared i18n + api-client packages | `docs/architecture/`, `README.md`, `apps/`, `services/`, `firmware/`, `packages/` |
| Implementation | Auth/RBAC/2FA/sessions, farms/plots/tasks, soil suitability engine, IoT telemetry + simulator, assistant RAG, community/marketplace/orders, finance/harvest, admin, notifications/alerts | `services/api/app/`, `apps/web/`, `apps/mobile/` |
| AI/ML method | MobileNetV3-Small frozen features + logistic-regression head; 5,867 images, 6 classes; stratified split 4,107/880/880 before any augmentation (none used) | `services/ml-service/`, `services/ml-service/reports/` |
| Evaluation — model | Held-out test accuracy 0.958, macro precision 0.957, recall 0.9575, macro F1 0.9571; per-class F1 and confusion matrix in report | `services/ml-service/reports/training_mobilenet_v3_small.json` |
| Evaluation — software | Backend pytest 33 passed (phase-5); ML pytest 4 passed; i18n 564 identical keys en/ne/hi; web+mobile typecheck; web build; live end-to-end flows per phase | `STATUS.md` phase verification sections |
| Security / ethics | Argon2id, JWT + session revocation, ownership/RBAC, audit log, security headers, no pesticide dosage, simulated-data labelling, screening-not-diagnosis positioning | `docs/security/`, `services/api/tests/` |
| Limitations | Augmented-dataset leakage may inflate accuracy; CC BY-NC licence; no Nepal field validation; no physical ESP32/sensor or real-phone testing; Docker/Postgres/MQTT runtime untested; weather needs user API key; translations need native-speaker review | `STATUS.md`, `docs/ai-research/` |
| Future work | Nepal field dataset + expert validation, physical IoT pilot, push notifications, offline conflict resolution, production deployment, field pilot and business validation (plans only) | `docs/pilot/`, `docs/business/`, `docs/operations/` |

## Verified numbers the author may cite (with caveats)

- Model: test accuracy 0.958 / macro F1 0.957 on 880 held-out images —
  always with the augmented-dataset leakage caveat and no-Nepal-validation note.
- Live diagnosis flow: brown_blight at 0.985 confidence through API → ML
  service (smoke evidence, not an evaluation result).
- Tests: backend 33, ML 4 (phase-5); i18n 564 keys × 3 languages.
- Suitability: transparent per-parameter scoring; profiles sourced
  (tea, coffee, cardamom, ginger, maize, rice, tomato, cabbage);
  generic vegetables remain `insufficient_data` by design.

## Evidence the author still needs to produce themselves

- Their own analysis, design rationale, and critical evaluation writing.
- Any user testing, field pilot, or stakeholder feedback (none conducted).
- Screenshots/diagrams selected and captioned by the author.
- Academic referencing in the university's required style.
