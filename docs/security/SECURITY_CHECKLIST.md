# Security checklist — local delivery and before shared deployment

This checklist separates controls evidenced in the local build from actions
that remain external or deployment-specific. It is not a penetration-test
report and must not be presented as one.

## Evidenced in the local application

- [x] Password hashing with Argon2id; seeded demo/admin accounts are local-only.
- [x] JWT access/refresh flow with revocable server-side sessions; refresh
      rotation and rejection of revoked/unknown refresh sessions.
- [x] Optional TOTP two-factor authentication with login challenge.
- [x] Six-role RBAC plus resource ownership checks for farmer data, expert
      actions, admin actions, orders, devices and calibration records.
- [x] Administrator self-demotion protection and audit records for sensitive
      actions, including role changes and exports.
- [x] Device secrets stored hashed; telemetry requires device identity/secret;
      simulated devices/readings are labelled.
- [x] Upload type/size checks for diagnosis/avatar/community/product images;
      upload serving rejects path traversal and non-image suffixes.
- [x] Security headers on API responses, including `Cache-Control: no-store`
      for API data and `X-Frame-Options: DENY`; tested in backend suite.
- [x] Backup export excludes passwords, tokens, device secrets and TOTP
      material; restore ignores user/secret fields.
- [x] Rate limiting and quiet-hours-aware notifications are implemented.
- [x] No fake weather, AI prediction, payment or sensor result is generated
      when the corresponding service/hardware is unavailable.

## Required before any shared/public deployment

- [ ] Remove or change `demo@chiyasathi.local` and
      `admin@chiyasathi.local`; do not reuse their local passwords.
- [ ] Generate unique production secrets through the deployment secret manager;
      never commit `.env`, API keys, TOTP secrets or device secrets.
- [ ] Serve web/API/ML/MQTT only over TLS with valid certificates; set secure
      cookie/token transport appropriate to the final architecture.
- [ ] Encrypt TOTP secrets at rest (local build stores them in preferences
      JSON) and define account-recovery procedures.
- [ ] Move from local SQLite to managed PostgreSQL/PostGIS, test migrations,
      backups, restore, retention and disaster recovery on the target stack.
- [ ] Configure Redis/MQTT/Celery/object storage only if used; authenticate
      and authorise every service, rotate credentials and test failure modes.
- [ ] Restrict CORS to real origins, review trusted hosts/proxy headers, and
      set production rate limits based on load testing.
- [ ] Add centralised logging/monitoring/alerting without logging passwords,
      tokens, device secrets or unnecessary precise-location/finance data.
- [ ] Complete privacy review: lawful basis/consent, farmer data ownership,
      export/deletion, retention, precise-location handling and data sharing.
- [ ] Commission an independent penetration test and remediate findings;
      retest authentication, RBAC, uploads, exports, IoT ingestion and admin.
- [ ] Test on target Android/iOS devices, browsers, low-bandwidth/offline
      conditions and assistive technologies.
- [ ] Validate ESP32 hardware, MQTT authentication/TLS, sensor calibration,
      electrical safety, enclosure/weatherproofing and field maintenance.
- [ ] Validate the leaf model on Nepal field images with expert labels;
      review CC BY-NC licence before any commercial use.
- [ ] Connect a real payment provider only with contracts, reconciliation,
      refunds, fraud controls and legal/tax review; local orders are unpaid.
- [ ] Obtain native-speaker review of Nepali/Hindi agricultural and safety
      wording.
- [ ] Define incident response, vulnerability disclosure, support, uptime and
      rollback procedures before inviting real farmers.

## External blockers not completed here

Physical hardware validation, app-store release, live weather-key call,
Nepal field validation, independent penetration testing, farmer pilot,
dissertation authorship, business launch and production operations remain
external/manual work. See
[../REQUIREMENTS_TRACEABILITY.md](../REQUIREMENTS_TRACEABILITY.md) and
[../../STATUS.md](../../STATUS.md).
