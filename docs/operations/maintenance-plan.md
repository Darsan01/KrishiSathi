# Operations & maintenance plan (Phase 12 — framework only)

Nothing is in production; this is the operating framework to activate if/when
Chiya Sathi is deployed beyond a local machine.

## Monitoring (when deployed)

Web/API availability and latency, DB health/connections/storage, MQTT
broker + device heartbeat/offline list, telemetry ingestion rate and
data-quality flags, AI availability/latency/version, notification delivery,
backup success. Alerts must never contain credentials or private farm data.

## Incidents

Record id, description, severity, component, detection time, owner, status,
resolution. Escalate critical (data loss, security, wrong agricultural
advice) immediately; post-incident note with prevention action.

## AI & knowledge lifecycle

Model registry (version, dataset, evaluation, limitations, approval,
rollback); no auto-retraining from unverified feedback; drift/low-confidence
monitoring. Agricultural references carry source/publisher/date/URL/review
date/crop/region/version; threshold changes are expert-approved, versioned
and audited — never silent.

## IoT maintenance

Calibration schedule (esp. pH probes), battery/enclosure/cable inspection,
firmware updates, maintenance history per device, anomaly review before
declaring a sensor inaccurate.

## Security & releases

Dependency/container scanning, auth/permission reviews, credential and
certificate rotation, patch procedure with staging tests. Semantic
versioning, release notes, migration checks, rollback plan, separate
dev/test/prod configuration. Database archival for telemetry with retention
policy; farmer records deleted only per approved policy. Support workflow in
en/ne/hi with categorised feedback; unverified feedback is not scientific
evidence.
