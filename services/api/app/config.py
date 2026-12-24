"""Environment-driven configuration. No production secrets are hardcoded.

If JWT_SECRET is unset (local development only) an ephemeral random secret is
generated per process, so tokens stop working after a restart. Production
deployments MUST set JWT_SECRET via the environment / a secrets manager.
"""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # services/api


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Settings:
    app_name: str = "Chiya Sathi API"
    environment: str = field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    # Local dev default: SQLite file. Production: postgresql+psycopg://... (PostGIS-ready).
    database_url: str = field(
        default_factory=lambda: os.getenv("DATABASE_URL", "sqlite:///./chiya_sathi.db")
    )
    jwt_secret: str = field(
        default_factory=lambda: os.getenv("JWT_SECRET") or secrets.token_urlsafe(48)
    )
    jwt_algorithm: str = field(default_factory=lambda: os.getenv("JWT_ALGORITHM", "HS256"))
    access_token_minutes: int = field(
        default_factory=lambda: int(os.getenv("ACCESS_TOKEN_MINUTES", "30"))
    )
    refresh_token_days: int = field(
        default_factory=lambda: int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
    )
    # True only when JWT_SECRET was actually supplied via the environment.
    jwt_secret_from_env: bool = field(
        default_factory=lambda: bool(os.getenv("JWT_SECRET")))
    trusted_hosts: list[str] = field(
        default_factory=lambda: [
            h.strip() for h in os.getenv("TRUSTED_HOSTS", "").split(",") if h.strip()
        ]
    )
    cors_origins: list[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in os.getenv(
                "CORS_ORIGINS",
                "http://localhost:3000,http://localhost:8081,http://127.0.0.1:3000",
            ).split(",")
            if o.strip()
        ]
    )
    # Weather provider abstraction: unset key => honest "not_configured" response.
    weather_api_key: str | None = field(
        default_factory=lambda: os.getenv("OPENWEATHER_API_KEY") or os.getenv("WEATHER_API_KEY") or None
    )
    # Copernicus Data Space credentials: unset => satellite feature reports
    # not_configured; observations can still be imported with provenance.
    copernicus_client_id: str | None = field(
        default_factory=lambda: os.getenv("COPERNICUS_CLIENT_ID") or None)
    copernicus_client_secret: str | None = field(
        default_factory=lambda: os.getenv("COPERNICUS_CLIENT_SECRET") or None)
    ml_service_url: str = field(default_factory=lambda: os.getenv("ML_SERVICE_URL", "http://127.0.0.1:8001"))
    weather_provider: str = field(default_factory=lambda: os.getenv("WEATHER_PROVIDER", "openweathermap"))
    upload_dir: Path = field(
        default_factory=lambda: Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
    )
    max_upload_bytes: int = field(
        default_factory=lambda: int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
    )
    # Bundled translations live in the shared i18n package; DB rows override them.
    i18n_dir: Path = field(
        default_factory=lambda: Path(
            os.getenv("I18N_DIR", str(BASE_DIR / ".." / ".." / "packages" / "i18n" / "src"))
        )
    )
    # Dev-only escape hatch so demo/admin accounts can be created via the API.
    # Never enable in production: privileged roles must be granted by an admin/seed.
    allow_privileged_registration: bool = field(
        default_factory=lambda: _env_bool("ALLOW_PRIVILEGED_REGISTRATION", False)
    )
    auth_rate_limit_per_minute: int = field(
        default_factory=lambda: int(os.getenv("AUTH_RATE_LIMIT_PER_MINUTE", "30"))
    )
    # Configurable operational threshold (NOT a scientific constant): used only to
    # flag "check irrigation" recommendations; verify against local guidance.
    soil_moisture_low_pct: float = field(
        default_factory=lambda: float(os.getenv("SOIL_MOISTURE_LOW_PCT", "25"))
    )


settings = Settings()


# Known placeholder / weak secrets that must never reach production.
WEAK_SECRETS = {
    "change-me", "changeme", "secret", "jwt-secret", "dev-secret",
    "test-secret-not-for-production-0123456789",
    "simulated-device-secret-local-only", "Demo1234!", "Admin1234!",
    "Role1234!", "Password123!",
}


def production_problems(cfg: Settings | None = None) -> list[str]:
    """Deployment blockers when ENVIRONMENT=production (empty = safe)."""
    cfg = cfg or settings
    if cfg.environment.strip().lower() != "production":
        return []
    problems = []
    if not cfg.jwt_secret_from_env:
        problems.append("JWT_SECRET is not set (ephemeral dev secret in use)")
    elif cfg.jwt_secret in WEAK_SECRETS or len(cfg.jwt_secret) < 32:
        problems.append("JWT_SECRET is a known/weak or too-short value (<32 chars)")
    if cfg.allow_privileged_registration:
        problems.append("ALLOW_PRIVILEGED_REGISTRATION must be false in production")
    if "*" in cfg.cors_origins:
        problems.append("CORS_ORIGINS must not contain '*' in production")
    if cfg.database_url.startswith("sqlite"):
        problems.append("DATABASE_URL is SQLite; use PostgreSQL in production")
    return problems
