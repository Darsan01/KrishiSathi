# Contributing to KrishiSathi

1. Read STATUS.md and docs/REQUIREMENTS_TRACEABILITY.md first — statuses are honest: implemented, partial, documented-only, deferred.
2. Never present simulated sensor data, AI screening, or unpaid orders as real/verified.
3. No pesticide dosage generation. No invented agricultural thresholds — cite a source.
4. All user-facing text goes through i18n keys (en/ne/hi must stay equal: `npm run i18n:check`).
5. Run backend tests, ML tests, web/mobile typecheck and web build before a pull request.
6. Farmer data ownership and RBAC are security boundaries — add role-matrix tests for permission changes.
