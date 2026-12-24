# Changelog

## Advanced enhancements (24 Dec 2026, Partial)
- Research-backed design for Sentinel-2 NDVI/NDMI, soil laboratory records, tea disease environmental risk, smart irrigation, yield analytics and farm GIS: docs/ADVANCED_ENHANCEMENTS.md. Providers not configured; no live satellite/hardware validation claimed.

## Final build (23 Dec 2026)
- Farm members sharing (manager/viewer), seeded users for all six roles, role-matrix tests (backend 53 tests).
- Role-based web/mobile navigation, mobile notification centre and location permission, per-user onboarding.
- Production deployment package: Docker Compose (PostGIS/Redis/Mosquitto/ML/API/web/Caddy), DEPLOYMENT.md, backup/restore, CI.
- User manual, final acceptance and security checklists. i18n 605 keys en/ne/hi.

## Audit + repair stage (24 Dec 2026)
- Codebase/mobile-auth/role/super-admin/AI-training/API audits; mobile root-cause, role matrix, super-admin bootstrap and AI Model Studio architecture docs. Implementation Partial until parent verifies.
