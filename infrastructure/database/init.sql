-- Chiya Sathi PostgreSQL initialisation (Docker first-boot only).
-- The default local run uses SQLite and does not need this file.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
