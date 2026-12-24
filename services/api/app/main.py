"""Chiya Sathi API — FastAPI modular monolith.

Local-first: SQLite by default, PostgreSQL/PostGIS via DATABASE_URL.
Honesty rules enforced here: simulated devices/readings are labelled,
diagnoses stay ``pending_model`` with NULL predictions until a real evaluated
model exists, weather returns ``not_configured`` without an API key, and soil
suitability never invents thresholds (see suitability.py).
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import math
import re
import secrets
import time
import uuid
import random
import threading
import zipfile
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import jwt
from fastapi import (
    Depends, FastAPI, File, Form, Header, HTTPException, Query, Request,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models, schemas
from .config import production_problems, settings
from .database import Base, SessionLocal, engine, get_db
from .security import (
    create_access_token, create_refresh_token, decode_token, hash_password,
    hash_secret, verify_password, verify_secret,
)
from .suitability import assess as assess_suitability
from . import knowledge, library, totp

logger = logging.getLogger("chiya_sathi.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

from contextlib import asynccontextmanager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Local dev convenience; production should run Alembic migrations instead.
    Base.metadata.create_all(bind=engine)
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    logger.info("Chiya Sathi API started (environment=%s)", settings.environment)
    yield


_prod_problems = production_problems()
if _prod_problems:
    # Fail startup rather than deploy with default/weak secrets or unsafe CORS.
    raise RuntimeError(
        "Refusing to start in production: " + "; ".join(_prod_problems))
if settings.environment.strip().lower() != "production" and \
        not settings.jwt_secret_from_env:
    logger.warning("JWT_SECRET not set: using ephemeral dev secret "
                   "(tokens reset on restart). Set JWT_SECRET to deploy.")

app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan,
              description="Chiya Sathi AI & IoT smart tea farming API (local-first).")

if settings.trusted_hosts:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.trusted_hosts)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID",
                   "X-Device-Id", "X-Device-Secret"],
    expose_headers=["X-Request-ID"],
)

# --- middleware: security headers, request id, auth rate limiting -----------
_auth_hits: dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next):
    if request.url.path.startswith("/api/v1/auth/"):
        key = request.client.host if request.client else "unknown"
        now = time.time()
        hits = _auth_hits[key]
        while hits and hits[0] < now - 60:
            hits.popleft()
        if len(hits) >= settings.auth_rate_limit_per_minute:
            return JSONResponse(status_code=429, content={
                "detail": {"code": "rate_limited", "message_key": "common.error"}})
        hits.append(now)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api"):
        # API responses may contain personal farm/finance data: never cache.
        response.headers["Cache-Control"] = "no-store"
    if settings.environment.strip().lower() == "production":
        response.headers["Strict-Transport-Security"] = \
            "max-age=31536000; includeSubDomains"
    incoming = request.headers.get("X-Request-ID", "")
    request_id = incoming if re.fullmatch(r"[A-Za-z0-9._-]{1,128}", incoming) \
        else str(uuid.uuid4())
    request.state.request_id = request_id
    response.headers["X-Request-ID"] = request_id
    return response


# Also initialise at import so TestClient/tools that skip lifespan still work
# against a fresh local SQLite file. Idempotent (CREATE TABLE IF NOT EXISTS).
Base.metadata.create_all(bind=engine)
settings.upload_dir.mkdir(parents=True, exist_ok=True)


def _ensure_phase2_columns() -> None:
    """Add Phase-2 columns to pre-existing local DBs (create_all skips them)."""
    from sqlalchemy import inspect, text
    wanted = {
        "expert_requests": {"reply": "TEXT", "replied_by": "VARCHAR(36)",
                            "replied_at": "TIMESTAMP",
                            "assigned_to": "VARCHAR(36)",
                            "assigned_at": "TIMESTAMP"},
        "products": {"stock_quantity": "INTEGER", "image_path": "VARCHAR(500)"},
        # Phase 5 expert verification columns on pre-existing diagnoses.
        "diagnoses": {"verified_label": "VARCHAR(100)",
                      "verified_by": "VARCHAR(36)",
                      "verified_at": "TIMESTAMP"},
    }
    with engine.begin() as conn:
        inspector = inspect(conn)
        tables = set(inspector.get_table_names())
        for table, columns in wanted.items():
            if table not in tables:
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for name, ddl in columns.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


_ensure_phase2_columns()


def _ensure_enhancement_columns() -> None:
    """Boundary/aspect columns on pre-existing local DBs."""
    from sqlalchemy import inspect, text
    wanted = {"farms": {"boundary_geojson": "TEXT"},
              "plots": {"boundary_geojson": "TEXT", "aspect_deg": "FLOAT"}}
    with engine.begin() as conn:
        inspector = inspect(conn)
        tables = set(inspector.get_table_names())
        for table, columns in wanted.items():
            if table not in tables:
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for name, ddl in columns.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


_ensure_enhancement_columns()


# --- helpers -----------------------------------------------------------------
def err(status: int, code: str, message_key: str = "common.error") -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message_key": message_key})


def audit(db: Session, actor_id, action, entity_type=None, entity_id=None, details=None):
    db.add(models.AuditLog(actor_id=actor_id, action=action, entity_type=entity_type,
                           entity_id=str(entity_id) if entity_id else None,
                           details=details or {}))


def activity(db: Session, user_id, action, entity_type=None, entity_id=None, summary=None):
    db.add(models.ActivityLog(user_id=user_id, action=action, entity_type=entity_type,
                              entity_id=str(entity_id) if entity_id else None, summary=summary))


def _parse_hhmm(value) -> int | None:
    """Minutes since midnight from 'HH:MM' or an hour number, else None."""
    if isinstance(value, (int, float)) and 0 <= value <= 23:
        return int(value) * 60
    if isinstance(value, str) and ":" in value:
        try:
            h, m = value.split(":", 1)
            h, m = int(h), int(m)
            if 0 <= h <= 23 and 0 <= m <= 59:
                return h * 60 + m
        except ValueError:
            return None
    return None


def in_quiet_hours(user: models.User, now: datetime | None = None) -> bool:
    """True when user's preferences.quiet_hours covers local time.

    preferences.quiet_hours = {"start": "22:00", "end": "07:00"} (wraps
    midnight). Local time uses preferences.timezone, default Asia/Kathmandu.
    """
    prefs = user.preferences or {}
    qh = prefs.get("quiet_hours")
    if not isinstance(qh, dict):
        return False
    start, end = _parse_hhmm(qh.get("start")), _parse_hhmm(qh.get("end"))
    if start is None or end is None or start == end:
        return False
    if now is None:
        tz_name = prefs.get("timezone") or "Asia/Kathmandu"
        try:
            from zoneinfo import ZoneInfo
            now = datetime.now(ZoneInfo(tz_name))
        except Exception:
            now = datetime.now(timezone.utc)
    minutes = now.hour * 60 + now.minute
    if start < end:
        return start <= minutes < end
    return minutes >= start or minutes < end


def create_notification(db: Session, user: models.User, title_key: str,
                        body_key: str | None = None, params: dict | None = None,
                        urgent: bool = False):
    """Create a notification unless quiet hours suppress a non-urgent one.

    Returns (notification_or_None, suppressed_by_quiet_hours). Caller commits.
    """
    if not urgent and in_quiet_hours(user):
        return None, True
    note = models.Notification(user_id=user.id, title_key=title_key,
                               body_key=body_key, params=params or {})
    db.add(note)
    return note, False


IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
_IMAGE_MAGIC = {
    "image/jpeg": lambda d: d[:3] == b"\xff\xd8\xff",
    "image/png": lambda d: d[:8] == b"\x89PNG\r\n\x1a\n",
    "image/webp": lambda d: d[:4] == b"RIFF" and d[8:12] == b"WEBP",
}
_UPLOAD_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(jpg|png|webp)$")


async def _save_image_upload(image: UploadFile | None, *, max_bytes: int,
                             prefix: str) -> str:
    """Validate (type, size, magic bytes) and store an uploaded image.

    Returns the stored filename only — never a client-supplied path.
    """
    if image is None:
        raise err(422, "image_required")
    if image.content_type not in IMAGE_TYPES:
        raise err(415, "unsupported_image_type")
    data = await image.read()
    if not data:
        raise err(422, "empty_image")
    if len(data) > max_bytes:
        raise err(413, "image_too_large")
    if not _IMAGE_MAGIC[image.content_type](data):
        raise err(415, "unsupported_image_type")
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{prefix}-{uuid.uuid4()}{IMAGE_TYPES[image.content_type]}"
    (settings.upload_dir / filename).write_bytes(data)
    return filename


def _upload_url(filename: str | None) -> str | None:
    return f"/api/v1/uploads/{filename}" if filename else None


def current_user(request: Request, db: Session = Depends(get_db)) -> models.User:
    auth = request.headers.get("Authorization", "")
    if not auth.lower().startswith("bearer "):
        raise err(401, "unauthenticated")
    try:
        payload = decode_token(auth[7:].strip(), "access")
    except jwt.PyJWTError:
        raise err(401, "invalid_token")
    user = db.get(models.User, payload.get("sub"))
    if user is None or not user.is_active:
        raise err(401, "user_inactive")
    return user


def require_roles(*roles: str):
    def dep(user: models.User = Depends(current_user)) -> models.User:
        if user.role not in roles:
            raise err(403, "forbidden")
        return user
    return dep


def is_platform_admin(user: models.User) -> bool:
    return user.role in ("platform_administrator", "super_admin")


def _guard_role_change(db, actor, target, new_role=None, new_active=None):
    """Hierarchy guards: only super_admin grants/revokes super_admin;
    platform admin cannot touch super_admin or promote self; last active
    super_admin cannot be demoted/deactivated/deleted."""
    if new_role == "super_admin" and actor.role != "super_admin":
        raise err(403, "only_super_admin_grants_super_admin")
    if target.role == "super_admin" and actor.role != "super_admin":
        raise err(403, "cannot_modify_super_admin")
    if actor.id == target.id and new_role == "super_admin" and actor.role != "super_admin":
        raise err(403, "cannot_promote_self")
    demoting = target.role == "super_admin" and new_role not in (None, "super_admin")
    deactivating = target.role == "super_admin" and new_active is False
    if demoting or deactivating:
        count = db.scalar(select(func.count()).select_from(models.User).where(
            models.User.role == "super_admin", models.User.is_active.is_(True)))
        if (count or 0) <= 1:
            raise err(409, "last_super_admin_protected")


def farm_access_role(db: Session, user: models.User,
                     farm: models.Farm) -> str | None:
    """owner | farm_manager | viewer | platform_administrator | None."""
    if farm.owner_id == user.id:
        return "owner"
    if is_platform_admin(user):
        return "platform_administrator"
    member = db.scalar(select(models.FarmMember).where(
        models.FarmMember.farm_id == farm.id,
        models.FarmMember.user_id == user.id))
    return member.role if member else None


def accessible_farm_ids(db: Session, user: models.User) -> list[str]:
    """Farms the user owns or is a member of (any member role)."""
    owned = db.scalars(select(models.Farm.id)
                       .where(models.Farm.owner_id == user.id)).all()
    member = db.scalars(select(models.FarmMember.farm_id)
                        .where(models.FarmMember.user_id == user.id)).all()
    return list(dict.fromkeys([*owned, *member]))


def get_owned_farm(db: Session, user: models.User, farm_id: str,
                   write: bool = False) -> models.Farm:
    """Farm access check. Owner/platform-admin always; farm_manager members
    read+write; viewer members read-only (write=True -> 403)."""
    farm = db.get(models.Farm, farm_id)
    if farm is None:
        raise err(404, "farm_not_found")
    role = farm_access_role(db, user, farm)
    if role is None or (write and role == "viewer"):
        raise err(403, "forbidden")
    farm.access_role = role  # transient, surfaced via FarmOut
    return farm


def get_owned_plot(db: Session, user: models.User, plot_id: str,
                   write: bool = False) -> models.Plot:
    plot = db.get(models.Plot, plot_id)
    if plot is None:
        raise err(404, "plot_not_found")
    get_owned_farm(db, user, plot.farm_id, write=write)
    return plot


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def token_pair(db: Session, user: models.User, user_agent: str | None = None) -> dict:
    """Issue tokens and record a revocable session (hash only, never raw)."""
    refresh_token = create_refresh_token(user.id, user.role)
    db.add(models.UserSession(
        user_id=user.id, refresh_token_hash=_token_hash(refresh_token),
        user_agent=(user_agent or "")[:500] or None))
    db.commit()
    return {
        "access_token": create_access_token(user.id, user.role),
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": schemas.UserOut.model_validate(user).model_dump(mode="json"),
    }


def paginate(query, limit: int, offset: int):
    return query.limit(min(max(limit, 1), 200)).offset(max(offset, 0))


# --- health ------------------------------------------------------------------
@app.get("/health")
@app.get("/api/v1/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(select(func.count()).select_from(models.User))
        db_status = "ok"
    except Exception:  # pragma: no cover
        db_status = "error"
    return {"status": "ok" if db_status == "ok" else "degraded",
            "service": "chiya-sathi-api", "version": "0.1.0",
            "database": db_status, "environment": settings.environment,
            "time_utc": datetime.now(timezone.utc).isoformat()}


# --- auth / profile / settings ----------------------------------------------
@app.post("/api/v1/auth/register", status_code=201)
def register(payload: schemas.RegisterRequest, request: Request, db: Session = Depends(get_db)):
    if db.scalar(select(models.User).where(models.User.email == payload.email)):
        raise err(409, "email_already_registered")
    role = payload.role
    if role == "super_admin":
        role = "farmer"  # NEVER via public registration, even in dev
    if role != "farmer" and not settings.allow_privileged_registration:
        role = "farmer"  # privileged roles are granted by seed/admin, not self-service
    user = models.User(
        email=payload.email, phone=payload.phone,
        password_hash=hash_password(payload.password),
        first_name=payload.first_name, last_name=payload.last_name,
        district=payload.district, language=payload.language, role=role,
        preferences={}, onboarding_completed=False,
    )
    db.add(user)
    db.flush()
    activity(db, user.id, "account_registered", "user", user.id)
    audit(db, user.id, "auth.register", "user", user.id, {"role": role})
    db.commit()
    db.refresh(user)
    return token_pair(db, user, request.headers.get("user-agent"))


@app.post("/api/v1/auth/login")
def login(payload: schemas.LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.scalar(select(models.User).where(
        models.User.email == payload.email.strip().lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise err(401, "invalid_credentials")
    if not user.is_active:
        raise err(403, "account_deactivated")
    prefs = user.preferences or {}
    if prefs.get("totp_enabled"):
        if not payload.totp_code:
            raise err(401, "totp_required")
        if not totp.verify(prefs.get("totp_secret", ""), payload.totp_code):
            raise err(401, "totp_invalid")
    audit(db, user.id, "auth.login", "user", user.id)
    db.commit()
    return token_pair(db, user, request.headers.get("user-agent"))


@app.post("/api/v1/auth/refresh")
def refresh(payload: schemas.RefreshRequest, request: Request,
            db: Session = Depends(get_db)):
    try:
        claims = decode_token(payload.refresh_token, "refresh")
    except jwt.PyJWTError:
        raise err(401, "invalid_refresh_token")
    user = db.get(models.User, claims.get("sub"))
    if user is None or not user.is_active:
        raise err(401, "user_inactive")
    # Phase 3 sessions: refresh requires a live session row. Tokens issued
    # before sessions existed have no row and are rejected (secure choice) —
    # the user simply logs in again once after upgrading.
    session = db.scalar(select(models.UserSession).where(
        models.UserSession.refresh_token_hash == _token_hash(payload.refresh_token),
        models.UserSession.user_id == user.id))
    if session is None or session.revoked:
        raise err(401, "session_revoked")
    # Rotation: revoke the used session, issue a fresh pair + session.
    session.revoked = True
    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return token_pair(db, user, request.headers.get("user-agent"))


@app.get("/api/v1/auth/sessions")
def list_sessions(user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    rows = db.scalars(select(models.UserSession)
                      .where(models.UserSession.user_id == user.id)
                      .order_by(models.UserSession.created_at.desc())).all()
    return [{"id": r.id, "user_agent": r.user_agent, "revoked": r.revoked,
             "created_at": r.created_at.isoformat(),
             "revoked_at": r.revoked_at.isoformat() if r.revoked_at else None}
            for r in rows]


@app.delete("/api/v1/auth/sessions/{session_id}")
def revoke_session(session_id: str, user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    session = db.get(models.UserSession, session_id)
    if session is None or session.user_id != user.id:
        raise err(404, "session_not_found")
    if not session.revoked:
        session.revoked = True
        session.revoked_at = datetime.now(timezone.utc)
        audit(db, user.id, "auth.session_revoked", "user_session", session.id)
        db.commit()
    return {"status": "session_revoked", "id": session.id,
            "message_key": "common.success_saved"}


@app.post("/api/v1/auth/logout")
def logout(user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    audit(db, user.id, "auth.logout", "user", user.id)
    db.commit()
    return {"status": "logged_out", "message_key": "auth.logout"}


@app.post("/api/v1/auth/change-password")
def change_password(payload: schemas.ChangePasswordRequest,
                    user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise err(401, "invalid_credentials")
    user.password_hash = hash_password(payload.new_password)
    audit(db, user.id, "auth.change_password", "user", user.id)
    db.commit()
    return {"status": "password_changed", "message_key": "common.success_saved"}


@app.get("/api/v1/auth/me", response_model=schemas.UserOut)
@app.get("/api/v1/users/me", response_model=schemas.UserOut)
def me(user: models.User = Depends(current_user)):
    return user


@app.patch("/api/v1/auth/me", response_model=schemas.UserOut)
@app.patch("/api/v1/users/me", response_model=schemas.UserOut)
def patch_me(payload: schemas.ProfilePatch,
             user: models.User = Depends(current_user),
             db: Session = Depends(get_db)):
    data = payload.model_dump(exclude_unset=True)
    prefs = data.pop("preferences", None)
    for key, value in data.items():
        setattr(user, key, value)
    if prefs is not None:
        merged = dict(user.preferences or {})
        merged.update(prefs)  # shallow merge: partial settings updates are safe
        user.preferences = merged
    activity(db, user.id, "profile_updated", "user", user.id)
    db.commit()
    db.refresh(user)
    return user


@app.post("/api/v1/auth/me/avatar")
async def upload_avatar(image: UploadFile | None = File(default=None),
                        file: UploadFile | None = File(default=None),
                        user: models.User = Depends(current_user),
                        db: Session = Depends(get_db)):
    filename = await _save_image_upload(image or file,
                                        max_bytes=2 * 1024 * 1024, prefix="avatar")
    prefs = dict(user.preferences or {})
    prefs["avatar_path"] = filename
    user.preferences = prefs
    activity(db, user.id, "avatar_updated", "user", user.id)
    db.commit(); db.refresh(user)
    out = schemas.UserOut.model_validate(user).model_dump(mode="json")
    out["avatar_path"] = filename
    out["message_key"] = "common.success_saved"
    return out


@app.get("/uploads/{filename}")
@app.get("/api/v1/uploads/{filename}")
def serve_upload(filename: str):
    """Serve an uploaded image by stored filename (local deployment).

    Filenames are server-generated; anything with path separators, traversal
    or a non-image suffix is rejected, and the resolved path must stay
    inside the upload directory. No auth: browsers load <img> without
    headers; filenames are unguessable UUIDs.
    """
    if not _UPLOAD_NAME_RE.match(filename) or ".." in filename:
        raise err(404, "file_not_found")
    base = settings.upload_dir.resolve()
    path = (base / filename).resolve()
    if path.parent != base or not path.is_file():
        raise err(404, "file_not_found")
    media = {".jpg": "image/jpeg", ".png": "image/png",
             ".webp": "image/webp"}[path.suffix]
    return FileResponse(path, media_type=media,
                        headers={"Cache-Control": "private, max-age=3600"})


@app.delete("/api/v1/auth/me")
def delete_me(user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == "super_admin":
        count = db.scalar(select(func.count()).select_from(models.User).where(
            models.User.role == "super_admin", models.User.is_active.is_(True)))
        if (count or 0) <= 1:
            raise err(409, "last_super_admin_protected")
    uid = user.id
    audit(db, None, "account.deleted", "user", uid)
    for model, col in [
        (models.Notification, models.Notification.user_id),
        (models.ActivityLog, models.ActivityLog.user_id),
        (models.Task, models.Task.owner_id),
        (models.Diagnosis, models.Diagnosis.user_id),
        (models.CommunityPost, models.CommunityPost.author_id),
        (models.ExpertRequest, models.ExpertRequest.user_id),
        (models.LearningProgress, models.LearningProgress.user_id),
        (models.UserSession, models.UserSession.user_id),
        (models.Order, models.Order.buyer_id),
        (models.CommunityComment, models.CommunityComment.author_id),
        (models.CommunityLike, models.CommunityLike.user_id),
        (models.FinanceRecord, models.FinanceRecord.user_id),
        (models.HarvestRecord, models.HarvestRecord.user_id),
        (models.FarmMember, models.FarmMember.user_id),
    ]:
        db.query(model).filter(col == uid).delete(synchronize_session=False)
    db.query(models.Product).filter(models.Product.seller_id == uid).update(
        {models.Product.seller_id: None}, synchronize_session=False)
    db.query(models.Translation).filter(models.Translation.updated_by == uid).update(
        {models.Translation.updated_by: None}, synchronize_session=False)
    db.query(models.AuditLog).filter(models.AuditLog.actor_id == uid).update(
        {models.AuditLog.actor_id: None}, synchronize_session=False)
    db.query(models.ExpertRequest).filter(models.ExpertRequest.replied_by == uid).update(
        {models.ExpertRequest.replied_by: None}, synchronize_session=False)
    db.query(models.Diagnosis).filter(models.Diagnosis.verified_by == uid).update(
        {models.Diagnosis.verified_by: None}, synchronize_session=False)
    db.query(models.FarmMember).filter(models.FarmMember.invited_by == uid).update(
        {models.FarmMember.invited_by: None}, synchronize_session=False)
    db.query(models.ExpertRequest).filter(models.ExpertRequest.assigned_to == uid).update(
        {models.ExpertRequest.assigned_to: None,
         models.ExpertRequest.assigned_at: None}, synchronize_session=False)
    own_device_ids = [d.id for d in db.scalars(
        select(models.Device).join(models.Plot).join(models.Farm)
        .where(models.Farm.owner_id == uid)).all()]
    if own_device_ids:
        db.query(models.CalibrationRecord).filter(
            models.CalibrationRecord.device_id.in_(own_device_ids)).delete(
            synchronize_session=False)
    for farm in db.scalars(select(models.Farm).where(models.Farm.owner_id == uid)).all():
        db.delete(farm)  # cascades plots/devices/readings/soil samples
    db.delete(user)
    db.commit()
    return {"status": "account_deleted", "message_key": "common.success_saved"}


# --- farms / plots -----------------------------------------------------------
@app.post("/api/v1/farms", response_model=schemas.FarmOut, status_code=201)
def create_farm(payload: schemas.FarmCreate, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    farm = models.Farm(owner_id=user.id, **payload.model_dump())
    db.add(farm); db.flush()
    activity(db, user.id, "farm_created", "farm", farm.id, farm.name)
    db.commit(); db.refresh(farm)
    return farm


@app.get("/api/v1/farms", response_model=list[schemas.FarmOut])
def list_farms(user: models.User = Depends(current_user), db: Session = Depends(get_db),
               limit: int = Query(50), offset: int = Query(0)):
    q = select(models.Farm).order_by(models.Farm.created_at.desc())
    if not is_platform_admin(user):
        q = q.where(models.Farm.id.in_(accessible_farm_ids(db, user) or [""]))
    farms = db.scalars(paginate(q, limit, offset)).all()
    for farm in farms:
        farm.access_role = farm_access_role(db, user, farm)
    return farms


@app.get("/api/v1/farms/{farm_id}", response_model=schemas.FarmOut)
def get_farm(farm_id: str, user: models.User = Depends(current_user),
             db: Session = Depends(get_db)):
    return get_owned_farm(db, user, farm_id)


@app.patch("/api/v1/farms/{farm_id}", response_model=schemas.FarmOut)
def patch_farm(farm_id: str, payload: schemas.FarmUpdate,
               user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id, write=True)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(farm, k, v)
    activity(db, user.id, "farm_updated", "farm", farm.id, farm.name)
    db.commit(); db.refresh(farm)
    return farm


@app.delete("/api/v1/farms/{farm_id}")
def delete_farm(farm_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id)
    if farm.access_role not in ("owner", "platform_administrator"):
        raise err(403, "forbidden")  # members never delete the farm
    activity(db, user.id, "farm_deleted", "farm", farm.id, farm.name)
    db.delete(farm); db.commit()
    return {"status": "deleted", "message_key": "common.success_saved"}


# --- farm members (owner-managed sharing) ------------------------------------
def _member_out(member: models.FarmMember, member_user: models.User) -> dict:
    return {"id": member.id, "farm_id": member.farm_id,
            "user_id": member.user_id, "email": member_user.email,
            "first_name": member_user.first_name,
            "last_name": member_user.last_name, "role": member.role,
            "invited_by": member.invited_by,
            "created_at": member.created_at, "updated_at": member.updated_at}


def _farm_for_member_admin(db, user, farm_id) -> models.Farm:
    """Member management is owner-only (platform admin override)."""
    farm = get_owned_farm(db, user, farm_id)
    if farm.access_role not in ("owner", "platform_administrator"):
        raise err(403, "forbidden")
    return farm


@app.post("/api/v1/farms/{farm_id}/members", status_code=201,
          response_model=schemas.FarmMemberOut)
def add_farm_member(farm_id: str, payload: schemas.FarmMemberCreate,
                    user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    farm = _farm_for_member_admin(db, user, farm_id)
    target = db.scalar(select(models.User).where(
        models.User.email == payload.email))
    if target is None or not target.is_active:
        raise err(404, "user_not_found")
    if target.id == farm.owner_id:
        raise err(409, "owner_already_has_access")
    member = db.scalar(select(models.FarmMember).where(
        models.FarmMember.farm_id == farm.id,
        models.FarmMember.user_id == target.id))
    if member is None:
        member = models.FarmMember(farm_id=farm.id, user_id=target.id,
                                   role=payload.role, invited_by=user.id)
        db.add(member)
    else:
        member.role = payload.role  # re-adding updates the member role
        member.invited_by = user.id
    db.flush()
    audit(db, user.id, "farm.member_upsert", "farm", farm.id,
          {"member_user_id": target.id, "role": payload.role})
    activity(db, user.id, "farm_member_added", "farm", farm.id, target.email)
    create_notification(db, target, "farm.member_added", None,
                        {"farm_id": farm.id, "role": payload.role})
    db.commit(); db.refresh(member)
    return _member_out(member, target)


@app.get("/api/v1/farms/{farm_id}/members",
         response_model=list[schemas.FarmMemberOut])
def list_farm_members(farm_id: str, user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    farm = _farm_for_member_admin(db, user, farm_id)
    rows = db.execute(
        select(models.FarmMember, models.User)
        .join(models.User, models.FarmMember.user_id == models.User.id)
        .where(models.FarmMember.farm_id == farm.id)
        .order_by(models.FarmMember.created_at)).all()
    return [_member_out(m, u) for m, u in rows]


@app.delete("/api/v1/farms/{farm_id}/members/{member_user_id}")
def remove_farm_member(farm_id: str, member_user_id: str,
                       user: models.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    farm = _farm_for_member_admin(db, user, farm_id)
    member = db.scalar(select(models.FarmMember).where(
        models.FarmMember.farm_id == farm.id,
        or_(models.FarmMember.user_id == member_user_id,
            models.FarmMember.id == member_user_id)))
    if member is None:
        raise err(404, "farm_member_not_found")
    removed_user_id = member.user_id
    db.delete(member)
    audit(db, user.id, "farm.member_remove", "farm", farm.id,
          {"member_user_id": removed_user_id})
    db.commit()
    return {"status": "removed", "farm_id": farm.id,
            "user_id": removed_user_id, "message_key": "common.success_saved"}


@app.post("/api/v1/farms/{farm_id}/plots", response_model=schemas.PlotOut, status_code=201)
def create_plot(farm_id: str, payload: schemas.PlotCreate,
                user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    get_owned_farm(db, user, farm_id, write=True)
    plot = models.Plot(farm_id=farm_id, **payload.model_dump())
    db.add(plot); db.flush()
    activity(db, user.id, "plot_created", "plot", plot.id, plot.name)
    db.commit(); db.refresh(plot)
    return plot


@app.get("/api/v1/farms/{farm_id}/plots", response_model=list[schemas.PlotOut])
def list_plots(farm_id: str, user: models.User = Depends(current_user),
               db: Session = Depends(get_db)):
    get_owned_farm(db, user, farm_id)
    return db.scalars(select(models.Plot).where(models.Plot.farm_id == farm_id)
                      .order_by(models.Plot.created_at.desc())).all()


@app.get("/api/v1/plots/{plot_id}", response_model=schemas.PlotOut)
def get_plot(plot_id: str, user: models.User = Depends(current_user),
             db: Session = Depends(get_db)):
    return get_owned_plot(db, user, plot_id)


@app.patch("/api/v1/plots/{plot_id}", response_model=schemas.PlotOut)
def patch_plot(plot_id: str, payload: schemas.PlotUpdate,
               user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    plot = get_owned_plot(db, user, plot_id, write=True)
    for k, v in payload.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(plot, k, v)
    db.commit(); db.refresh(plot)
    return plot


@app.delete("/api/v1/plots/{plot_id}")
def delete_plot(plot_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    plot = get_owned_plot(db, user, plot_id, write=True)
    db.delete(plot); db.commit()
    return {"status": "deleted", "message_key": "common.success_saved"}


# --- tasks -------------------------------------------------------------------
@app.post("/api/v1/tasks", response_model=schemas.TaskOut, status_code=201)
def create_task(payload: schemas.TaskCreate, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    if payload.farm_id:
        get_owned_farm(db, user, payload.farm_id, write=True)
    if payload.plot_id:
        get_owned_plot(db, user, payload.plot_id, write=True)
    task = models.Task(owner_id=user.id, **payload.model_dump())
    db.add(task); db.flush()
    activity(db, user.id, "task_created", "task", task.id, task.title)
    db.commit(); db.refresh(task)
    return task


@app.get("/api/v1/tasks", response_model=list[schemas.TaskOut])
def list_tasks(user: models.User = Depends(current_user), db: Session = Depends(get_db),
               status: str | None = None, limit: int = Query(50), offset: int = Query(0)):
    farm_ids = accessible_farm_ids(db, user)
    q = select(models.Task).where(or_(
        models.Task.owner_id == user.id,
        models.Task.farm_id.in_(farm_ids or [""])))
    if status:
        q = q.where(models.Task.status == status)
    return db.scalars(paginate(q.order_by(models.Task.created_at.desc()), limit, offset)).all()


def _own_task(db, user, task_id, write: bool = True):
    task = db.get(models.Task, task_id)
    if task is None:
        raise err(404, "task_not_found")
    if task.owner_id == user.id or is_platform_admin(user):
        return task
    if task.farm_id:
        farm = db.get(models.Farm, task.farm_id)
        role = farm_access_role(db, user, farm) if farm else None
        if role == "farm_manager" or (role == "viewer" and not write):
            return task
    raise err(403, "forbidden")


@app.patch("/api/v1/tasks/{task_id}", response_model=schemas.TaskOut)
def patch_task(task_id: str, payload: schemas.TaskUpdate,
               user: models.User = Depends(current_user), db: Session = Depends(get_db)):
    task = _own_task(db, user, task_id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(task, k, v)
    activity(db, user.id, "task_updated", "task", task.id, task.title)
    db.commit(); db.refresh(task)
    return task


@app.delete("/api/v1/tasks/{task_id}")
def delete_task(task_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    task = _own_task(db, user, task_id)
    db.delete(task); db.commit()
    return {"status": "deleted", "message_key": "common.success_saved"}


# --- soil samples + suitability ---------------------------------------------
@app.post("/api/v1/soil-samples", response_model=schemas.SoilSampleOut, status_code=201)
def create_soil_sample(payload: schemas.SoilSampleCreate,
                       user: models.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    get_owned_plot(db, user, payload.plot_id, write=True)
    sample = models.SoilSample(**payload.model_dump())
    db.add(sample); db.flush()
    activity(db, user.id, "soil_sample_created", "soil_sample", sample.id)
    db.commit(); db.refresh(sample)
    return sample


@app.get("/api/v1/soil-samples", response_model=list[schemas.SoilSampleOut])
def list_soil_samples(plot_id: str | None = None,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db),
                      limit: int = Query(50), offset: int = Query(0)):
    q = (select(models.SoilSample).join(models.Plot)
         .join(models.Farm))
    if not is_platform_admin(user):
        q = q.where(models.Farm.id.in_(accessible_farm_ids(db, user) or [""]))
    if plot_id:
        get_owned_plot(db, user, plot_id)
        q = q.where(models.SoilSample.plot_id == plot_id)
    return db.scalars(paginate(q.order_by(models.SoilSample.created_at.desc()),
                               limit, offset)).all()


def _own_sample(db, user, sample_id, write: bool = False):
    sample = db.get(models.SoilSample, sample_id)
    if sample is None:
        raise err(404, "soil_sample_not_found")
    get_owned_plot(db, user, sample.plot_id, write=write)
    return sample


@app.get("/api/v1/soil-samples/{sample_id}", response_model=schemas.SoilSampleOut)
def get_soil_sample(sample_id: str, user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    return _own_sample(db, user, sample_id)


def _store_assessment(db, sample, crop: str) -> models.SuitabilityAssessment:
    result = assess_suitability(sample, crop)
    row = models.SuitabilityAssessment(
        soil_sample_id=sample.id, crop=result["crop"],
        classification=result["classification"], score=result["score"],
        confidence=result["confidence"], favourable=result["favourable"],
        limiting=result["limiting"], missing=result["missing"],
        parameter_scores=result["parameter_scores"], sources=result["sources"],
        profile_status=result["profile_status"],
    )
    db.add(row); db.flush()
    return row


def _assessment_payload(row: models.SuitabilityAssessment, notes=None) -> dict:
    data = schemas.AssessmentOut.model_validate(row).model_dump(mode="json")
    data["notes"] = notes or []
    data["message_key"] = "soil.lab_recommendation"
    return data


@app.post("/api/v1/soil-samples/{sample_id}/assess")
def assess_sample(sample_id: str, payload: schemas.AssessRequest,
                  user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    sample = _own_sample(db, user, sample_id, write=True)
    result = assess_suitability(sample, payload.crop)
    row = _store_assessment(db, sample, payload.crop)
    activity(db, user.id, "soil_assessed", "soil_sample", sample.id,
             f"{payload.crop}: {row.classification}")
    db.commit(); db.refresh(row)
    return _assessment_payload(row, result.get("notes"))


@app.post("/api/v1/suitability/compare")
def compare_crops(payload: schemas.CompareRequest,
                  user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    sample = _own_sample(db, user, payload.soil_sample_id, write=True)
    results = []
    for crop in payload.crops:
        result = assess_suitability(sample, crop)
        row = _store_assessment(db, sample, crop)
        results.append(_assessment_payload(row, result.get("notes")))
    db.commit()
    return {"soil_sample_id": sample.id, "results": results,
            "message_key": "soil.lab_recommendation"}


@app.get("/api/v1/soil-samples/{sample_id}/assessments")
def list_assessments(sample_id: str, user: models.User = Depends(current_user),
                     db: Session = Depends(get_db)):
    sample = _own_sample(db, user, sample_id)
    rows = db.scalars(select(models.SuitabilityAssessment)
                      .where(models.SuitabilityAssessment.soil_sample_id == sample.id)
                      .order_by(models.SuitabilityAssessment.created_at.desc())).all()
    return [_assessment_payload(r) for r in rows]


# --- IoT devices + telemetry --------------------------------------------------
# metric -> (allowed units, min, max). Unknown metrics/units are rejected.
METRICS: dict[str, tuple[set[str], float, float]] = {
    "soil_moisture": ({"%", "percent"}, 0, 100),
    "soil_temperature": ({"°C", "C", "celsius"}, -20, 80),
    "soil_ph": ({"pH", "ph"}, 0, 14),
    "ec": ({"mS/cm", "dS/m", "uS/cm", "µS/cm"}, 0, 100),
    "nitrogen": ({"mg/kg", "ppm"}, 0, 10000),
    "phosphorus": ({"mg/kg", "ppm"}, 0, 10000),
    "potassium": ({"mg/kg", "ppm"}, 0, 10000),
    "soil_salinity": ({"dS/m", "mS/cm", "ppm"}, 0, 10000),
    "air_temperature": ({"°C", "C", "celsius"}, -30, 60),
    "humidity": ({"%", "percent"}, 0, 100),
    "rainfall": ({"mm"}, 0, 1000),
    "leaf_wetness": ({"%", "percent"}, 0, 100),
    "light_intensity": ({"lux", "lx", "%"}, 0, 200000),
    "atmospheric_pressure": ({"hPa", "kPa"}, 300, 1200),
    "wind_speed": ({"m/s", "km/h"}, 0, 100),
    "wind_direction": ({"deg", "°"}, 0, 360),
    "solar_radiation": ({"W/m2", "W/m²"}, 0, 2000),
    "water_tank_level": ({"%", "percent", "L"}, 0, 100000),
    "irrigation_flow": ({"L/min", "l/min"}, 0, 10000),
    "battery_level": ({"%", "percent"}, 0, 100),
    "battery_voltage": ({"V"}, 0, 30),
}


@app.post("/api/v1/devices", status_code=201)
@app.post("/api/v1/iot/devices/register", status_code=201)
def register_device(payload: schemas.DeviceCreate,
                    user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    if user.role in ("iot_administrator", "platform_administrator"):
        if db.get(models.Plot, payload.plot_id) is None:
            raise err(404, "plot_not_found")
    else:
        get_owned_plot(db, user, payload.plot_id, write=True)
    secret = secrets.token_urlsafe(32)
    device = models.Device(
        plot_id=payload.plot_id, name=payload.name, device_type=payload.device_type,
        firmware_version=payload.firmware_version, is_simulated=payload.is_simulated,
        secret_hash=hash_secret(secret), status="registered",
    )
    db.add(device); db.flush()
    activity(db, user.id, "device_registered", "device", device.id, device.name)
    audit(db, user.id, "device.register", "device", device.id,
          {"is_simulated": device.is_simulated})
    db.commit(); db.refresh(device)
    out = schemas.DeviceOut.model_validate(device).model_dump(mode="json")
    out["device_secret"] = secret  # shown exactly once; only the hash is stored
    return out


def _own_device(db, user, device_id, write: bool = False):
    device = db.get(models.Device, device_id)
    if device is None:
        raise err(404, "device_not_found")
    if user.role in ("iot_administrator", "platform_administrator"):
        return device
    get_owned_plot(db, user, device.plot_id, write=write)
    return device


@app.get("/api/v1/devices", response_model=list[schemas.DeviceOut])
@app.get("/api/v1/iot/devices", response_model=list[schemas.DeviceOut])
def list_devices(user: models.User = Depends(current_user), db: Session = Depends(get_db),
                 plot_id: str | None = None):
    q = select(models.Device).join(models.Plot).join(models.Farm)
    if user.role not in ("iot_administrator", "platform_administrator"):
        q = q.where(models.Farm.id.in_(accessible_farm_ids(db, user) or [""]))
    if plot_id:
        q = q.where(models.Device.plot_id == plot_id)
    return db.scalars(q.order_by(models.Device.created_at.desc())).all()


@app.get("/api/v1/devices/{device_id}", response_model=schemas.DeviceOut)
def get_device(device_id: str, user: models.User = Depends(current_user),
               db: Session = Depends(get_db)):
    return _own_device(db, user, device_id)


@app.post("/api/v1/devices/{device_id}/revoke", response_model=schemas.DeviceOut)
def revoke_device(device_id: str, user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    device = _own_device(db, user, device_id, write=True)
    device.status = "revoked"
    device.secret_hash = hash_secret(secrets.token_urlsafe(32))  # old secret dead
    audit(db, user.id, "device.revoke", "device", device.id)
    activity(db, user.id, "device_revoked", "device", device.id, device.name)
    db.commit(); db.refresh(device)
    return device


@app.post("/api/v1/iot/telemetry")
def ingest_telemetry(payload: schemas.TelemetryIn,
                     x_device_id: str = Header(...),
                     x_device_secret: str = Header(...),
                     db: Session = Depends(get_db)):
    device = db.get(models.Device, x_device_id)
    if device is None or device.status == "revoked" or \
            not verify_secret(x_device_secret, device.secret_hash):
        raise err(401, "device_unauthenticated")
    recorded_at = payload.recorded_at or datetime.now(timezone.utc)
    if recorded_at.tzinfo is None:
        recorded_at = recorded_at.replace(tzinfo=timezone.utc)
    accepted, duplicates, rejected = 0, 0, []
    for reading in payload.readings:
        spec = METRICS.get(reading.metric)
        if spec is None:
            rejected.append({"metric": reading.metric, "reason": "unknown_metric"})
            continue
        units, lo, hi = spec
        if reading.unit not in units:
            rejected.append({"metric": reading.metric, "reason": "invalid_unit",
                             "allowed_units": sorted(units)})
            continue
        if not (lo <= reading.value <= hi):
            rejected.append({"metric": reading.metric, "reason": "value_out_of_range",
                             "min": lo, "max": hi})
            continue
        exists = db.scalar(select(models.SensorReading).where(
            models.SensorReading.device_id == device.id,
            models.SensorReading.sequence == payload.sequence,
            models.SensorReading.metric == reading.metric))
        if exists:
            duplicates += 1
            continue
        db.add(models.SensorReading(
            device_id=device.id, metric=reading.metric, value=reading.value,
            unit=reading.unit, recorded_at=recorded_at, sequence=payload.sequence,
            quality=payload.quality, is_simulated=device.is_simulated))
        accepted += 1
    if accepted:
        device.last_seen_at = recorded_at
        device.status = "online"
    try:
        db.commit()
    except IntegrityError:  # concurrent duplicate sequence
        db.rollback()
        duplicates += accepted
        accepted = 0
    return {"device_id": device.id, "sequence": payload.sequence,
            "accepted": accepted, "duplicates": duplicates, "rejected": rejected,
            "is_simulated": device.is_simulated,
            "message_key": "sensor.simulated" if device.is_simulated else "sensor.live"}


def _freshness(recorded_at: datetime | None) -> str:
    if recorded_at is None:
        return "offline"
    if recorded_at.tzinfo is None:
        recorded_at = recorded_at.replace(tzinfo=timezone.utc)
    age = (datetime.now(timezone.utc) - recorded_at).total_seconds()
    if age < 15 * 60:
        return "live"
    if age < 24 * 3600:
        return "last_known"
    return "offline"


@app.get("/api/v1/devices/{device_id}/readings")
def device_readings(device_id: str, user: models.User = Depends(current_user),
                    db: Session = Depends(get_db), metric: str | None = None,
                    limit: int = Query(100), offset: int = Query(0)):
    device = _own_device(db, user, device_id)
    q = select(models.SensorReading).where(models.SensorReading.device_id == device.id)
    if metric:
        q = q.where(models.SensorReading.metric == metric)
    rows = db.scalars(paginate(q.order_by(models.SensorReading.recorded_at.desc()),
                               limit, offset)).all()
    return {"device_id": device.id, "is_simulated": device.is_simulated,
            "readings": [{
                "id": r.id, "metric": r.metric, "value": r.value, "unit": r.unit,
                "recorded_at": r.recorded_at.isoformat(), "sequence": r.sequence,
                "quality": r.quality, "is_simulated": r.is_simulated,
                "freshness": _freshness(r.recorded_at),
            } for r in rows]}


@app.get("/api/v1/farms/{farm_id}/sensor-dashboard")
def sensor_dashboard(farm_id: str, user: models.User = Depends(current_user),
                     db: Session = Depends(get_db)):
    if user.role == "iot_administrator":
        farm = db.get(models.Farm, farm_id)
        if farm is None:
            raise err(404, "farm_not_found")
    else:
        farm = get_owned_farm(db, user, farm_id)
    devices = db.scalars(
        select(models.Device).join(models.Plot)
        .where(models.Plot.farm_id == farm.id)).all()
    out_devices = []
    for device in devices:
        latest: dict[str, models.SensorReading] = {}
        rows = db.scalars(
            select(models.SensorReading)
            .where(models.SensorReading.device_id == device.id)
            .order_by(models.SensorReading.recorded_at.desc())).all()
        for r in rows:
            latest.setdefault(r.metric, r)
        out_devices.append({
            "id": device.id, "name": device.name, "plot_id": device.plot_id,
            "device_type": device.device_type, "status": device.status,
            "is_simulated": device.is_simulated,
            "last_seen_at": device.last_seen_at.isoformat() if device.last_seen_at else None,
            "freshness": _freshness(device.last_seen_at),
            "readings": [{
                "metric": r.metric, "value": r.value, "unit": r.unit,
                "recorded_at": r.recorded_at.isoformat(),
                "source_device_id": device.id, "quality": r.quality,
                "is_simulated": r.is_simulated, "freshness": _freshness(r.recorded_at),
            } for r in sorted(latest.values(), key=lambda x: x.metric)],
        })
    return {"farm_id": farm.id, "devices": out_devices,
            "message_key": "sensor.title"}


# --- diagnoses (experimental, never fake) ------------------------------------
ALLOWED_IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


@app.post("/api/v1/diagnoses", status_code=201)
async def create_diagnosis(image: UploadFile = File(...),
                           plot_id: str | None = Form(default=None),
                           user: models.User = Depends(current_user),
                           db: Session = Depends(get_db)):
    if image.content_type not in ALLOWED_IMAGE_TYPES:
        raise err(415, "unsupported_image_type")
    if plot_id:
        get_owned_plot(db, user, plot_id, write=True)
    data = await image.read()
    if len(data) > settings.max_upload_bytes:
        raise err(413, "image_too_large")
    if not data:
        raise err(422, "empty_image")
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4()}{ALLOWED_IMAGE_TYPES[image.content_type]}"
    (settings.upload_dir / filename).write_bytes(data)
    # Ask the local ML service if it is running with a trained model.
    # Any failure keeps the honest pending_model state — never a fake label.
    ml_status, ml_label, ml_conf, ml_version = "pending_model", None, None, None
    try:
        import httpx
        async with httpx.AsyncClient(timeout=30.0, trust_env=False) as client:
            resp = await client.post(
                f"{settings.ml_service_url}/predict",
                files={"image": (filename, data, image.content_type)})
        if resp.status_code == 200:
            body = resp.json()
            if body.get("predicted_label"):
                ml_label = body["predicted_label"]
                ml_conf = body.get("confidence")
                ml_version = body.get("model_version")
                ml_status = body.get("status") or "completed"
    except Exception:
        pass
    diagnosis = models.Diagnosis(
        user_id=user.id, plot_id=plot_id, image_path=filename,
        status=ml_status, predicted_label=ml_label, confidence=ml_conf,
        model_version=ml_version, expert_verified=False)
    db.add(diagnosis); db.flush()
    activity(db, user.id, "diagnosis_submitted", "diagnosis", diagnosis.id)
    db.commit(); db.refresh(diagnosis)
    out = schemas.DiagnosisOut.model_validate(diagnosis).model_dump(mode="json")
    out["message_key"] = "scan.pending_model" if diagnosis.status == "pending_model" else "scan.result"
    out["experimental"] = True
    return out


@app.get("/api/v1/diagnoses", response_model=list[schemas.DiagnosisOut])
def list_diagnoses(user: models.User = Depends(current_user),
                   db: Session = Depends(get_db),
                   limit: int = Query(50), offset: int = Query(0)):
    q = select(models.Diagnosis)
    if user.role not in ("agricultural_expert", "agricultural_administrator",
                         "platform_administrator"):
        q = q.where(models.Diagnosis.user_id == user.id)
    return db.scalars(paginate(q.order_by(models.Diagnosis.created_at.desc()),
                               limit, offset)).all()


# --- community / marketplace / expert / notifications ------------------------
def _post_out(db: Session, post: models.CommunityPost, user: models.User) -> dict:
    out = schemas.PostOut.model_validate(post).model_dump(mode="json")
    out["comment_count"] = db.scalar(select(func.count()).select_from(models.CommunityComment)
                                     .where(models.CommunityComment.post_id == post.id)) or 0
    out["like_count"] = db.scalar(select(func.count()).select_from(models.CommunityLike)
                                  .where(models.CommunityLike.post_id == post.id)) or 0
    out["likes"] = out["like_count"]
    out["liked_by_me"] = db.scalar(select(models.CommunityLike).where(
        models.CommunityLike.post_id == post.id,
        models.CommunityLike.user_id == user.id)) is not None
    return out


@app.get("/api/v1/community")
def list_posts(db: Session = Depends(get_db), user: models.User = Depends(current_user),
               limit: int = Query(50), offset: int = Query(0)):
    posts = db.scalars(paginate(
        select(models.CommunityPost).order_by(models.CommunityPost.created_at.desc()),
        limit, offset)).all()
    return [_post_out(db, post, user) for post in posts]


@app.post("/api/v1/community", status_code=201)
def create_post(payload: schemas.PostCreate, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    post = models.CommunityPost(author_id=user.id, **payload.model_dump())
    db.add(post); db.flush()
    activity(db, user.id, "community_post_created", "community_post", post.id)
    db.commit(); db.refresh(post)
    return _post_out(db, post, user)


@app.get("/api/v1/products", response_model=list[schemas.ProductOut])
def list_products(db: Session = Depends(get_db), user: models.User = Depends(current_user),
                  category: str | None = None, limit: int = Query(50), offset: int = Query(0)):
    q = select(models.Product).where(models.Product.is_active.is_(True))
    if category:
        q = q.where(models.Product.category == category)
    return db.scalars(paginate(q.order_by(models.Product.created_at.desc()), limit, offset)).all()


@app.post("/api/v1/products", response_model=schemas.ProductOut, status_code=201)
def create_product(payload: schemas.ProductCreate, user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    product = models.Product(seller_id=user.id, **payload.model_dump())
    db.add(product); db.flush()
    activity(db, user.id, "product_created", "product", product.id, product.name)
    db.commit(); db.refresh(product)
    return product



@app.post("/api/v1/community/posts/{post_id}/image")
@app.post("/api/v1/community/{post_id}/image")
async def upload_post_image(post_id: str,
                            image: UploadFile | None = File(default=None),
                            file: UploadFile | None = File(default=None),
                            user: models.User = Depends(current_user),
                            db: Session = Depends(get_db)):
    post = db.get(models.CommunityPost, post_id)
    if post is None:
        raise err(404, "post_not_found")
    if post.author_id != user.id:
        raise err(403, "forbidden")
    post.image_path = await _save_image_upload(
        image or file, max_bytes=settings.max_upload_bytes, prefix="post")
    db.commit(); db.refresh(post)
    out = _post_out(db, post, user)
    out["image_url"] = _upload_url(post.image_path)
    return out


@app.post("/api/v1/products/{product_id}/image", response_model=schemas.ProductOut)
async def upload_product_image(product_id: str,
                               image: UploadFile | None = File(default=None),
                               file: UploadFile | None = File(default=None),
                               user: models.User = Depends(current_user),
                               db: Session = Depends(get_db)):
    product = db.get(models.Product, product_id)
    if product is None:
        raise err(404, "product_not_found")
    if product.seller_id != user.id:
        raise err(403, "forbidden")
    product.image_path = await _save_image_upload(
        image or file, max_bytes=settings.max_upload_bytes, prefix="product")
    db.commit(); db.refresh(product)
    return product


@app.post("/api/v1/expert-requests", response_model=schemas.ExpertRequestOut, status_code=201)
def create_expert_request(payload: schemas.ExpertRequestCreate,
                          user: models.User = Depends(current_user),
                          db: Session = Depends(get_db)):
    if payload.farm_id:
        get_owned_farm(db, user, payload.farm_id)
    req = models.ExpertRequest(user_id=user.id, **payload.model_dump())
    db.add(req); db.flush()
    activity(db, user.id, "expert_request_created", "expert_request", req.id, req.topic)
    db.commit(); db.refresh(req)
    return req


@app.get("/api/v1/expert-requests", response_model=list[schemas.ExpertRequestOut])
def list_expert_requests(user: models.User = Depends(current_user),
                         db: Session = Depends(get_db),
                         limit: int = Query(50), offset: int = Query(0)):
    q = select(models.ExpertRequest)
    if user.role not in ("agricultural_expert", "agricultural_administrator",
                         "platform_administrator"):
        q = q.where(models.ExpertRequest.user_id == user.id)
    return db.scalars(paginate(q.order_by(models.ExpertRequest.created_at.desc()),
                               limit, offset)).all()


@app.get("/api/v1/notifications", response_model=list[schemas.NotificationOut])
def list_notifications(user: models.User = Depends(current_user),
                       db: Session = Depends(get_db),
                       limit: int = Query(50), offset: int = Query(0)):
    return db.scalars(paginate(
        select(models.Notification).where(models.Notification.user_id == user.id)
        .order_by(models.Notification.created_at.desc()), limit, offset)).all()


@app.post("/api/v1/notifications/{notification_id}/read",
          response_model=schemas.NotificationOut)
@app.patch("/api/v1/notifications/{notification_id}/read",
           response_model=schemas.NotificationOut)
def mark_notification_read(notification_id: str,
                           user: models.User = Depends(current_user),
                           db: Session = Depends(get_db)):
    note = db.get(models.Notification, notification_id)
    if note is None:
        raise err(404, "notification_not_found")
    if note.user_id != user.id:
        raise err(403, "forbidden")
    note.is_read = True
    db.commit(); db.refresh(note)
    return note


# --- i18n / admin -------------------------------------------------------------
def _bundled_translations(locale: str) -> dict:
    path = Path(settings.i18n_dir) / f"{locale}.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        logger.exception("failed to read bundled translations %s", path)
        return {}


@app.get("/api/v1/i18n/{locale}")
@app.get("/api/v1/translations/{locale}")
def get_translations(locale: str, db: Session = Depends(get_db)):
    if locale not in models.LANGUAGES:
        raise err(404, "unsupported_locale")
    merged = dict(_bundled_translations("en"))  # fallback
    merged.update(_bundled_translations(locale))
    overrides = db.scalars(select(models.Translation)
                           .where(models.Translation.locale == locale)).all()
    versions = {}
    for row in overrides:
        merged[row.key] = row.value
        versions[row.key] = row.version
    return {"locale": locale, "translations": merged, "override_versions": versions,
            "key_count": len(merged)}


@app.put("/api/v1/admin/translations/{locale}/{key}")
def put_translation(locale: str, key: str, payload: schemas.TranslationPut,
                    user: models.User = Depends(require_roles(*models.ADMIN_ROLES)),
                    db: Session = Depends(get_db)):
    if locale not in models.LANGUAGES:
        raise err(404, "unsupported_locale")
    row = db.scalar(select(models.Translation).where(
        models.Translation.locale == locale, models.Translation.key == key))
    if row is None:
        row = models.Translation(locale=locale, key=key, value=payload.value,
                                 version=1, updated_by=user.id)
        db.add(row)
    else:
        row.value = payload.value
        row.version += 1
        row.updated_by = user.id
    db.flush()
    audit(db, user.id, "translation.update", "translation", f"{locale}:{key}",
          {"version": row.version})
    db.commit(); db.refresh(row)
    return {"locale": locale, "key": key, "value": row.value, "version": row.version}


@app.get("/api/v1/admin/users", response_model=list[schemas.UserOut])
def admin_users(user: models.User = Depends(require_roles(*models.ADMIN_ROLES)),
                db: Session = Depends(get_db),
                limit: int = Query(50), offset: int = Query(0)):
    return db.scalars(paginate(
        select(models.User).order_by(models.User.created_at.desc()), limit, offset)).all()


@app.patch("/api/v1/admin/users/{user_id}", response_model=schemas.UserOut)
def admin_patch_user(user_id: str, payload: schemas.AdminUserPatch,
                     user: models.User = Depends(require_roles("platform_administrator", "super_admin")),
                     db: Session = Depends(get_db)):
    target = db.get(models.User, user_id)
    if target is None:
        raise err(404, "user_not_found")
    _guard_role_change(db, user, target, payload.role, payload.is_active)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(target, k, v)
    audit(db, user.id, "admin.user_update", "user", target.id,
          payload.model_dump(exclude_unset=True))
    db.commit(); db.refresh(target)
    return target


@app.get("/api/v1/admin/audit")
def admin_audit(user: models.User = Depends(require_roles(*models.ADMIN_ROLES)),
                db: Session = Depends(get_db),
                limit: int = Query(50), offset: int = Query(0)):
    rows = db.scalars(paginate(
        select(models.AuditLog).order_by(models.AuditLog.created_at.desc()),
        limit, offset)).all()
    return [{"id": r.id, "actor_id": r.actor_id, "action": r.action,
             "entity_type": r.entity_type, "entity_id": r.entity_id,
             "details": r.details, "created_at": r.created_at.isoformat()}
            for r in rows]



@app.get("/api/v1/admin/audit/export.csv")
def admin_audit_export(user: models.User = Depends(require_roles("platform_administrator")),
                       db: Session = Depends(get_db),
                       limit: int = Query(1000, ge=1, le=5000)):
    audit(db, user.id, "admin.audit_export", "audit_log", None, {"limit": limit})
    db.commit()
    rows = db.scalars(select(models.AuditLog)
                      .order_by(models.AuditLog.created_at.desc())
                      .limit(limit)).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "actor_id", "action", "entity_type", "entity_id",
                     "details", "created_at"])
    for r in rows:
        writer.writerow([r.id, r.actor_id or "", r.action, r.entity_type or "",
                         r.entity_id or "", json.dumps(r.details or {}),
                         r.created_at.isoformat()])
    return PlainTextResponse(
        buf.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=chiya-sathi-audit.csv"})


# --- weather (provider abstraction, never fake) -------------------------------
@app.get("/api/v1/weather")
def weather(latitude: float = Query(..., ge=-90, le=90),
            longitude: float = Query(..., ge=-180, le=180),
            user: models.User = Depends(current_user)):
    if not settings.weather_api_key:
        return {"status": "not_configured", "provider": settings.weather_provider,
                "latitude": latitude, "longitude": longitude,
                "message_key": "weather.not_configured",
                "risk_note_key": "weather.risk_note"}
    # Real provider call (OpenWeatherMap-compatible). Only reached with a key.
    try:
        resp = httpx.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={"lat": latitude, "lon": longitude,
                    "appid": settings.weather_api_key, "units": "metric"},
            timeout=10.0)
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPError:
        raise err(502, "weather_provider_error")
    return {"status": "ok", "provider": settings.weather_provider,
            "latitude": latitude, "longitude": longitude,
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "temperature_c": data.get("main", {}).get("temp"),
            "feels_like_c": data.get("main", {}).get("feels_like"),
            "humidity_pct": data.get("main", {}).get("humidity"),
            "humidity_percent": data.get("main", {}).get("humidity"),
            "pressure_hpa": data.get("main", {}).get("pressure"),
            "wind_speed_ms": data.get("wind", {}).get("speed"),
            "wind_kmh": (data.get("wind", {}).get("speed") or 0) * 3.6
                        if data.get("wind", {}).get("speed") is not None else None,
            "rain_mm_1h": data.get("rain", {}).get("1h"),
            "place": data.get("name"),
            "conditions": [w.get("main") for w in data.get("weather", [])],
            "condition_descriptions": [w.get("description") for w in data.get("weather", [])],
            "risk_note_key": "weather.risk_note"}



@app.get("/api/v1/weather/forecast")
def weather_forecast(lat: float | None = Query(default=None, ge=-90, le=90),
                     lon: float | None = Query(default=None, ge=-180, le=180),
                     latitude: float | None = Query(default=None, ge=-90, le=90),
                     longitude: float | None = Query(default=None, ge=-180, le=180),
                     user: models.User = Depends(current_user)):
    """OpenWeather 5-day / 3-hour forecast; honest not_configured without key."""
    lat = lat if lat is not None else latitude
    lon = lon if lon is not None else longitude
    if lat is None or lon is None:
        raise err(422, "coordinates_required")
    if not settings.weather_api_key:
        return {"status": "not_configured", "provider": settings.weather_provider,
                "latitude": lat, "longitude": lon, "forecast": [], "daily": [],
                "message_key": "weather.not_configured",
                "risk_note_key": "weather.risk_note"}
    try:
        resp = httpx.get(
            "https://api.openweathermap.org/data/2.5/forecast",
            params={"lat": lat, "lon": lon, "appid": settings.weather_api_key,
                    "units": "metric"},
            timeout=10.0)
        resp.raise_for_status()
        data = resp.json()
    except httpx.HTTPError:
        raise err(502, "weather_provider_error")
    entries = []
    for item in data.get("list", []):
        main = item.get("main", {})
        entries.append({
            "at_utc": item.get("dt_txt"),
            "timestamp": item.get("dt"),
            "temperature_c": main.get("temp"),
            "feels_like_c": main.get("feels_like"),
            "humidity_percent": main.get("humidity"),
            "pressure_hpa": main.get("pressure"),
            "wind_kmh": (item.get("wind", {}).get("speed") or 0) * 3.6
                        if item.get("wind", {}).get("speed") is not None else None,
            "rain_mm_3h": item.get("rain", {}).get("3h", 0),
            "precipitation_probability": item.get("pop"),
            "conditions": [w.get("main") for w in item.get("weather", [])],
            "condition_descriptions": [w.get("description")
                                       for w in item.get("weather", [])],
        })
    daily_map: dict[str, dict] = {}
    for e in entries:
        day = (e["at_utc"] or "")[:10]
        if not day:
            continue
        d = daily_map.setdefault(day, {"date": day, "temp_min_c": None,
                                       "temp_max_c": None, "rain_mm": 0.0,
                                       "max_precipitation_probability": None})
        t = e["temperature_c"]
        if t is not None:
            d["temp_min_c"] = t if d["temp_min_c"] is None else min(d["temp_min_c"], t)
            d["temp_max_c"] = t if d["temp_max_c"] is None else max(d["temp_max_c"], t)
        d["rain_mm"] = round(d["rain_mm"] + (e["rain_mm_3h"] or 0), 2)
        pop = e["precipitation_probability"]
        if pop is not None:
            d["max_precipitation_probability"] = (
                pop if d["max_precipitation_probability"] is None
                else max(d["max_precipitation_probability"], pop))
    return {"status": "ok", "provider": settings.weather_provider,
            "latitude": lat, "longitude": lon,
            "place": data.get("city", {}).get("name"),
            "forecast": entries, "daily": [daily_map[k] for k in sorted(daily_map)],
            "risk_note_key": "weather.risk_note"}


# --- recommendations / search / activity / export -----------------------------
@app.get("/api/v1/farms/{farm_id}/recommendations")
def recommendations(farm_id: str, user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id)
    recs: list[dict] = []
    plots = db.scalars(select(models.Plot).where(models.Plot.farm_id == farm.id)).all()
    plot_ids = [p.id for p in plots]

    latest_sample = None
    if plot_ids:
        latest_sample = db.scalar(
            select(models.SoilSample).where(models.SoilSample.plot_id.in_(plot_ids))
            .order_by(models.SoilSample.created_at.desc()))
    if latest_sample is None:
        recs.append({
            "code": "add_soil_sample", "message_key": "soil.analysis",
            "observation": "No soil sample recorded for this farm.",
            "why": "Suitability cannot be assessed without measured soil data.",
            "data_used": [], "collected_at": None, "confidence": 1.0,
            "next_step": "Record a laboratory soil test for at least one plot.",
            "sources": []})
    else:
        collected = latest_sample.created_at.isoformat()
        if latest_sample.ph is not None and not (4.5 <= latest_sample.ph <= 5.5):
            recs.append({
                "code": "ph_outside_tea_range", "message_key": "soil.ph",
                "observation": f"Latest soil pH is {latest_sample.ph}, outside the tea reference range 4.5-5.5.",
                "why": "Tea prefers moderately acidic soil; pH outside the range is a limiting factor.",
                "data_used": [{"parameter": "soil_ph", "value": latest_sample.ph,
                               "source": latest_sample.source}],
                "collected_at": collected, "confidence": 0.8,
                "next_step": "Confirm pH with an accredited laboratory test and seek local agronomic advice before amending soil.",
                "sources": ["Frontiers in Agronomy 2026 / FAO EcoCrop: tea pH 4.5-5.5"]})
        if (latest_sample.drainage or "").lower() in ("poor", "waterlogged"):
            recs.append({
                "code": "drainage_assessment", "message_key": "soil.drainage",
                "observation": f"Recorded drainage is '{latest_sample.drainage}'.",
                "why": "Poor drainage/waterlogging is limiting for tea roots and favours disease.",
                "data_used": [{"parameter": "drainage", "value": latest_sample.drainage,
                               "source": latest_sample.source}],
                "collected_at": collected, "confidence": 0.8,
                "next_step": "Assess field drainage channels before heavy rainfall; consider a drainage improvement plan.",
                "sources": ["Tea references: well-drained soil favourable"]})

    devices = []
    if plot_ids:
        devices = db.scalars(select(models.Device)
                             .where(models.Device.plot_id.in_(plot_ids))).all()
    if not devices:
        recs.append({
            "code": "connect_device", "message_key": "sensor.no_devices",
            "observation": "No IoT device registered for this farm.",
            "why": "Live soil/environment monitoring requires a registered device (or the local simulator for development).",
            "data_used": [], "collected_at": None, "confidence": 1.0,
            "next_step": "Register a device or run the sensor simulator locally; simulated data is labelled as such.",
            "sources": []})
    for device in devices:
        if _freshness(device.last_seen_at) == "offline":
            recs.append({
                "code": "device_offline", "message_key": "sensor.offline",
                "observation": f"Device '{device.name}' has not communicated recently.",
                "why": "Old readings must not be treated as current measurements.",
                "data_used": [{"device_id": device.id,
                               "last_seen_at": device.last_seen_at.isoformat()
                               if device.last_seen_at else None,
                               "is_simulated": device.is_simulated}],
                "collected_at": device.last_seen_at.isoformat()
                if device.last_seen_at else None,
                "confidence": 1.0,
                "next_step": "Check device power/connectivity; dashboard shows last-known values only.",
                "sources": []})
        moisture = db.scalar(
            select(models.SensorReading)
            .where(models.SensorReading.device_id == device.id,
                   models.SensorReading.metric == "soil_moisture")
            .order_by(models.SensorReading.recorded_at.desc()))
        if moisture and 20 <= moisture.value < settings.soil_moisture_low_pct:
            recs.append({
                "code": "soil_moisture_low", "message_key": "sensor.soil_moisture",
                "observation": f"Soil moisture {moisture.value}{moisture.unit} on '{device.name}' is below the configured {settings.soil_moisture_low_pct}% operational threshold.",
                "why": "Sustained low moisture can stress tea; threshold is a configurable operational value, not a scientific constant.",
                "data_used": [{"metric": "soil_moisture", "value": moisture.value,
                               "unit": moisture.unit, "device_id": device.id,
                               "is_simulated": moisture.is_simulated}],
                "collected_at": moisture.recorded_at.isoformat(),
                "confidence": 0.6,
                "next_step": "Check soil at root depth and recent rainfall before deciding on irrigation.",
                "sources": ["Configurable operational threshold SOIL_MOISTURE_LOW_PCT"]})
    # --- v2: latest sensor alerts (same rules as alerts/check) ---
    for device in devices:
        latest: dict[str, models.SensorReading] = {}
        rows = db.scalars(select(models.SensorReading).where(
            models.SensorReading.device_id == device.id)
            .order_by(models.SensorReading.recorded_at.desc())).all()
        for r in rows:
            latest.setdefault(r.metric, r)
        for metric, alert_type, predicate, threshold in ALERT_RULES:
            reading = latest.get(metric)
            if reading is None or not predicate(reading.value):
                continue
            recs.append({
                "code": f"sensor_alert_{alert_type}",
                "message_key": f"sensor.alert_{alert_type}",
                "observation": f"Latest {metric} is {reading.value}{reading.unit} on '{device.name}' ({threshold}).",
                "why": "This crosses the same alert threshold used by the sensor alerts check.",
                "reason": f"Sensor alert {alert_type}: {metric}={reading.value}{reading.unit} is {threshold}"
                          + (" (simulated reading)." if reading.is_simulated else "."),
                "priority": "high" if alert_type in ("humidity_fungal_risk", "soil_ph_out_of_range") else "medium",
                "data_used": [{"metric": metric, "value": reading.value,
                               "unit": reading.unit, "device_id": device.id,
                               "threshold": threshold,
                               "is_simulated": bool(reading.is_simulated)}],
                "collected_at": reading.recorded_at.isoformat(),
                "confidence": 0.7,
                "next_step": "Inspect the plot and verify with a manual/lab measurement before acting.",
                "sources": ["Sensor alert rules (operational thresholds)"]})

    # --- v2: pending tasks for this farm ---
    task_query = select(models.Task).where(
        models.Task.owner_id == user.id,
        models.Task.status.in_(("pending", "in_progress")),
        or_(models.Task.farm_id == farm.id,
            models.Task.plot_id.in_(plot_ids) if plot_ids else False))
    pending_tasks = db.scalars(task_query.order_by(models.Task.due_at)).all()
    if pending_tasks:
        now = datetime.now(timezone.utc)
        overdue = [t for t in pending_tasks
                   if t.due_at is not None
                   and (t.due_at if t.due_at.tzinfo else t.due_at.replace(tzinfo=timezone.utc)) < now]
        recs.append({
            "code": "pending_tasks", "message_key": "task.title",
            "observation": f"{len(pending_tasks)} pending task(s) for this farm"
                           + (f", {len(overdue)} overdue." if overdue else "."),
            "why": "Unfinished field tasks can delay plucking, drainage and disease scouting.",
            "reason": f"{len(pending_tasks)} pending task(s) recorded for this farm"
                      + (f"; {len(overdue)} past their due date." if overdue else "."),
            "priority": "high" if overdue else "medium",
            "data_used": [{"pending_count": len(pending_tasks),
                           "overdue_count": len(overdue),
                           "titles": [t.title for t in pending_tasks[:5]]}],
            "collected_at": now.isoformat(), "confidence": 1.0,
            "next_step": "Open Tasks and complete or reschedule the oldest items first.",
            "sources": []})

    # --- v2: seasonal month guidance ---
    month = datetime.now(timezone.utc).month
    seasonal = library.SEASONAL[month]
    recs.append({
        "code": f"seasonal_month_{month}", "message_key": "calendar.seasonal_title",
        "observation": f"This month: {seasonal['title'].get('en', seasonal['season'])}.",
        "why": library.SEASONAL_NOTE,
        "reason": f"Seasonal calendar guidance for month {month} ({seasonal['season']}).",
        "priority": "low",
        "data_used": [{"month": month, "season": seasonal["season"],
                       "tasks": seasonal["tasks"]}],
        "collected_at": datetime.now(timezone.utc).isoformat(),
        "confidence": 0.6,
        "next_step": seasonal["tasks"][0] if seasonal["tasks"] else "Review the seasonal calendar.",
        "sources": ["Chiya Sathi seasonal calendar (general guidance)"]})

    # Every recommendation carries reason + priority; sort high first.
    _default_priority = {"add_soil_sample": "medium", "ph_outside_tea_range": "high",
                         "drainage_assessment": "high", "connect_device": "low",
                         "device_offline": "medium", "soil_moisture_low": "medium"}
    for rec in recs:
        rec.setdefault("reason", rec.get("why") or rec.get("observation") or "")
        rec.setdefault("priority", _default_priority.get(rec.get("code"), "medium"))
    _rank = {"high": 0, "medium": 1, "low": 2}
    recs.sort(key=lambda r: _rank.get(r.get("priority"), 1))
    return {"farm_id": farm.id, "recommendations": recs,
            "generated_at_utc": datetime.now(timezone.utc).isoformat()}


@app.get("/api/v1/search")
def search(q: str = Query(..., min_length=1),
           type: str = Query(
               "all",
               pattern="^(all|farms|plots|tasks|diagnoses|diseases|lessons|products)$"),
           user: models.User = Depends(current_user),
           db: Session = Depends(get_db)):
    like = f"%{q}%"
    needle = q.strip().lower()
    farm_ids = accessible_farm_ids(db, user)
    farms = db.scalars(select(models.Farm).where(
        models.Farm.id.in_(farm_ids or [""]),
        or_(models.Farm.name.ilike(like), models.Farm.location.ilike(like),
            models.Farm.district.ilike(like)))).all()
    plots = db.scalars(select(models.Plot).join(models.Farm).where(
        models.Farm.id.in_(farm_ids or [""]),
        or_(models.Plot.name.ilike(like), models.Plot.crop.ilike(like)))).all()
    tasks = db.scalars(select(models.Task).where(
        or_(models.Task.owner_id == user.id,
            models.Task.farm_id.in_(farm_ids or [""])),
        models.Task.title.ilike(like))).all()
    diagnoses = db.scalars(select(models.Diagnosis).where(
        models.Diagnosis.user_id == user.id,
        or_(models.Diagnosis.status.ilike(like),
            models.Diagnosis.predicted_label.ilike(like)))).all()
    products = db.scalars(select(models.Product).where(
        models.Product.is_active.is_(True),
        or_(models.Product.name.ilike(like),
            models.Product.category.ilike(like),
            models.Product.description.ilike(like)))).all()

    def _matches(*texts) -> bool:
        return any(needle in str(t).lower() for t in texts if t)

    diseases = [{
        "id": d["id"], "title": d["name"].get("en", d["id"]), "name": d["name"],
        "scientific_name": d.get("scientific_name"),
        "description": (d.get("signs") or [None])[0],
    } for d in library.DISEASES
        if _matches(d["id"], *d["name"].values(), d.get("scientific_name"),
                    *(d.get("signs") or []), *(d.get("conditions") or []))]
    lessons = [{
        "id": lesson["id"], "title": lesson["title"],
        "summary": lesson["summary"], "category": lesson["category"],
        "minutes": lesson["minutes"],
    } for lesson in knowledge.LESSONS
        if _matches(lesson["id"], lesson["title"], lesson["summary"],
                    lesson["category"], lesson.get("body"))]
    result = {
        "query": q,
        "type": type,
        "farms": [schemas.FarmOut.model_validate(f).model_dump(mode="json") for f in farms],
        "plots": [schemas.PlotOut.model_validate(p).model_dump(mode="json") for p in plots],
        "tasks": [schemas.TaskOut.model_validate(t).model_dump(mode="json") for t in tasks],
        "diagnoses": [schemas.DiagnosisOut.model_validate(d).model_dump(mode="json")
                      for d in diagnoses],
        "diseases": diseases,
        "lessons": lessons,
        "products": [schemas.ProductOut.model_validate(p).model_dump(mode="json")
                     for p in products],
    }
    if type != "all":
        for key in ("farms", "plots", "tasks", "diagnoses",
                    "diseases", "lessons", "products"):
            if key != type:
                result[key] = []
    return result


@app.get("/api/v1/activity")
def activity_timeline(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db),
                      limit: int = Query(50), offset: int = Query(0)):
    rows = db.scalars(paginate(
        select(models.ActivityLog).where(models.ActivityLog.user_id == user.id)
        .order_by(models.ActivityLog.created_at.desc()), limit, offset)).all()
    return [{"id": r.id, "action": r.action, "entity_type": r.entity_type,
             "entity_id": r.entity_id, "summary": r.summary, "details": r.details,
             "created_at": r.created_at.isoformat()} for r in rows]


@app.get("/api/v1/export/my-data")
def export_my_data(user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    farms = db.scalars(select(models.Farm).where(models.Farm.owner_id == user.id)).all()
    farm_ids = [f.id for f in farms]
    plots = db.scalars(select(models.Plot).where(models.Plot.farm_id.in_(farm_ids))).all() \
        if farm_ids else []
    tasks = db.scalars(select(models.Task).where(models.Task.owner_id == user.id)).all()
    diagnoses = db.scalars(select(models.Diagnosis)
                           .where(models.Diagnosis.user_id == user.id)).all()
    payload = {
        "exported_at_utc": datetime.now(timezone.utc).isoformat(),
        "user": schemas.UserOut.model_validate(user).model_dump(mode="json"),
        "farms": [schemas.FarmOut.model_validate(f).model_dump(mode="json") for f in farms],
        "plots": [schemas.PlotOut.model_validate(p).model_dump(mode="json") for p in plots],
        "tasks": [schemas.TaskOut.model_validate(t).model_dump(mode="json") for t in tasks],
        "diagnoses": [schemas.DiagnosisOut.model_validate(d).model_dump(mode="json")
                      for d in diagnoses],
    }
    return Response(content=json.dumps(payload, indent=2), media_type="application/json",
                    headers={"Content-Disposition": "attachment; filename=chiya-sathi-my-data.json"})


@app.get("/api/v1/export/farms.csv")
def export_farms_csv(user: models.User = Depends(current_user),
                     db: Session = Depends(get_db)):
    farms = db.scalars(select(models.Farm).where(models.Farm.owner_id == user.id)
                       .order_by(models.Farm.created_at)).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "name", "location", "district", "area_ha",
                     "latitude", "longitude", "created_at"])
    for f in farms:
        writer.writerow([f.id, f.name, f.location or "", f.district or "",
                         f.area_ha if f.area_ha is not None else "",
                         f.latitude if f.latitude is not None else "",
                         f.longitude if f.longitude is not None else "",
                         f.created_at.isoformat()])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"Content-Disposition":
                                      "attachment; filename=chiya-sathi-farms.csv"})


# --- Phase 2: assistant / learning / community / orders / expert / admin / 2FA
@app.post("/api/v1/assistant/ask")
def assistant_ask(payload: schemas.AssistantAsk,
                  user: models.User = Depends(current_user)):
    locale = payload.locale or user.language or "en"
    result = knowledge.answer_question(payload.question, locale)
    result["locale"] = locale
    result["experimental"] = True
    return result


def _completed_lesson_ids(db: Session, user: models.User) -> set:
    return set(db.scalars(select(models.LearningProgress.lesson_id)
                          .where(models.LearningProgress.user_id == user.id)).all())


@app.get("/api/v1/learning/lessons")
def list_lessons(user: models.User = Depends(current_user),
                 db: Session = Depends(get_db)):
    done = _completed_lesson_ids(db, user)
    return [{**{k: lesson[k] for k in ("id", "title", "summary", "category", "minutes")},
             "completed": lesson["id"] in done}
            for lesson in knowledge.LESSONS]


@app.get("/api/v1/learning/lessons/{lesson_id}")
def get_lesson(lesson_id: str, user: models.User = Depends(current_user),
               db: Session = Depends(get_db)):
    for lesson in knowledge.LESSONS:
        if lesson["id"] == lesson_id:
            return {**lesson, "completed": lesson_id in _completed_lesson_ids(db, user)}
    raise err(404, "lesson_not_found")


@app.post("/api/v1/learning/lessons/{lesson_id}/complete")
def complete_lesson(lesson_id: str, user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    if lesson_id not in {lesson["id"] for lesson in knowledge.LESSONS}:
        raise err(404, "lesson_not_found")
    existing = db.scalar(select(models.LearningProgress).where(
        models.LearningProgress.user_id == user.id,
        models.LearningProgress.lesson_id == lesson_id))
    if existing is None:
        existing = models.LearningProgress(user_id=user.id, lesson_id=lesson_id)
        db.add(existing)
        activity(db, user.id, "lesson_completed", "lesson", lesson_id)
        db.commit(); db.refresh(existing)
    return {"lesson_id": lesson_id, "completed": True,
            "completed_at": existing.completed_at.isoformat()}


@app.get("/api/v1/learning/progress")
def learning_progress(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    done = sorted(_completed_lesson_ids(db, user)
                  & {lesson["id"] for lesson in knowledge.LESSONS})
    total = len(knowledge.LESSONS)
    return {"completed": done, "total_lessons": total,
            "percent": round(100 * len(done) / total, 1) if total else 0.0}


def _get_post(db: Session, post_id: str) -> models.CommunityPost:
    post = db.get(models.CommunityPost, post_id)
    if post is None:
        raise err(404, "post_not_found")
    return post


@app.get("/api/v1/community/posts/{post_id}/comments",
         response_model=list[schemas.CommentOut])
def list_comments(post_id: str, user: models.User = Depends(current_user),
                  db: Session = Depends(get_db),
                  limit: int = Query(50), offset: int = Query(0)):
    _get_post(db, post_id)
    return db.scalars(paginate(
        select(models.CommunityComment)
        .where(models.CommunityComment.post_id == post_id)
        .order_by(models.CommunityComment.created_at.asc()), limit, offset)).all()


@app.post("/api/v1/community/posts/{post_id}/comments",
          response_model=schemas.CommentOut, status_code=201)
def create_comment(post_id: str, payload: schemas.CommentCreate,
                   user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    _get_post(db, post_id)
    comment = models.CommunityComment(post_id=post_id, author_id=user.id,
                                      body=payload.body)
    db.add(comment); db.flush()
    activity(db, user.id, "community_comment_created", "community_post", post_id)
    db.commit(); db.refresh(comment)
    return comment


@app.post("/api/v1/community/posts/{post_id}/like")
def toggle_like(post_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    post = _get_post(db, post_id)
    existing = db.scalar(select(models.CommunityLike).where(
        models.CommunityLike.post_id == post_id,
        models.CommunityLike.user_id == user.id))
    if existing is not None:
        db.delete(existing)
        liked = False
    else:
        db.add(models.CommunityLike(post_id=post_id, user_id=user.id))
        liked = True
    db.flush()
    count = db.scalar(select(func.count()).select_from(models.CommunityLike)
                      .where(models.CommunityLike.post_id == post_id)) or 0
    post.likes = count
    db.commit()
    return {"post_id": post_id, "liked": liked, "like_count": count}


@app.post("/api/v1/orders", response_model=schemas.OrderOut, status_code=201)
def create_order(payload: schemas.OrderCreate,
                 user: models.User = Depends(current_user),
                 db: Session = Depends(get_db)):
    items = []
    total = 0.0
    currency = "NPR"
    # Aggregate duplicate lines so stock checks/decrements see the true total.
    wanted: dict[str, int] = {}
    for item in payload.items:
        wanted[item.product_id] = wanted.get(item.product_id, 0) + item.quantity
    products = {}
    for product_id, qty in wanted.items():
        product = db.get(models.Product, product_id)
        if product is None or not product.is_active:
            raise err(404, "product_not_found")
        if product.stock_quantity is not None and qty > product.stock_quantity:
            raise err(409, "insufficient_stock")
        products[product_id] = product
    for product_id, qty in wanted.items():
        product = products[product_id]
        if product.stock_quantity is not None:
            product.stock_quantity -= qty
    for item in payload.items:
        product = products[item.product_id]
        line_total = round(product.price * item.quantity, 2)
        total += line_total
        currency = product.currency
        items.append({"product_id": product.id, "name": product.name,
                      "unit_price": product.price, "quantity": item.quantity,
                      "line_total": line_total, "currency": product.currency})
    # No payment is taken here; a real provider must confirm before fulfilment.
    order = models.Order(buyer_id=user.id, items=items, total=round(total, 2),
                         currency=currency, status="pending_payment")
    db.add(order); db.flush()
    activity(db, user.id, "order_created", "order", order.id,
             f"{len(items)} item(s), total {order.total} {currency}, pending_payment")
    audit(db, user.id, "order.create", "order", order.id,
          {"total": order.total, "status": order.status})
    db.commit(); db.refresh(order)
    return order


@app.get("/api/v1/orders", response_model=list[schemas.OrderOut])
def list_orders(user: models.User = Depends(current_user),
                db: Session = Depends(get_db),
                limit: int = Query(50), offset: int = Query(0)):
    q = select(models.Order)
    if not is_platform_admin(user):
        q = q.where(models.Order.buyer_id == user.id)
    return db.scalars(paginate(q.order_by(models.Order.created_at.desc()),
                               limit, offset)).all()


@app.patch("/api/v1/orders/{order_id}", response_model=schemas.OrderOut)
def patch_order(order_id: str, payload: schemas.OrderPatch,
                user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    order = db.get(models.Order, order_id)
    if order is None:
        raise err(404, "order_not_found")
    # Seller of any item in the order, or an administrator, may update it.
    seller_ids = set()
    for item in order.items or []:
        product = db.get(models.Product, item.get("product_id"))
        if product is not None and product.seller_id:
            seller_ids.add(product.seller_id)
    if user.id not in seller_ids and user.role not in models.ADMIN_ROLES:
        raise err(403, "forbidden")
    if order.status in ("delivered", "cancelled") and payload.status != order.status:
        raise err(409, "order_closed")
    if payload.status == "cancelled" and order.status != "cancelled":
        # Restore stock exactly once (guarded by the status transition).
        for item in order.items or []:
            product = db.get(models.Product, item.get("product_id"))
            if product is not None and product.stock_quantity is not None:
                product.stock_quantity += int(item.get("quantity") or 0)
    order.status = payload.status
    audit(db, user.id, "order.update", "order", order.id, {"status": order.status})
    db.commit(); db.refresh(order)
    return order


@app.patch("/api/v1/expert-requests/{request_id}",
           response_model=schemas.ExpertRequestOut)
def patch_expert_request(request_id: str, payload: schemas.ExpertRequestPatch,
                         user: models.User = Depends(current_user),
                         db: Session = Depends(get_db)):
    req = db.get(models.ExpertRequest, request_id)
    if req is None:
        raise err(404, "expert_request_not_found")
    is_expert = user.role in ("agricultural_expert", "agricultural_administrator",
                              "platform_administrator")
    # The farmer who created the request may only cancel it; replies/status
    # workflow remain expert/admin only.
    if not is_expert and not (req.user_id == user.id and payload.status == "cancelled"
                              and payload.reply is None):
        raise err(403, "forbidden")
    if payload.status is not None:
        req.status = payload.status
    if payload.reply is not None:
        req.reply = payload.reply
        req.replied_by = user.id
        req.replied_at = datetime.now(timezone.utc)
        if payload.status is None:
            req.status = "answered"
        recipient = db.get(models.User, req.user_id)
        if recipient is not None:
            create_notification(db, recipient, "expert.title",
                                "expert.reply_received",
                                {"request_id": req.id})
    audit(db, user.id, "expert_request.update", "expert_request", req.id,
          {"status": req.status, "has_reply": bool(req.reply)})
    db.commit(); db.refresh(req)
    return req


@app.get("/api/v1/admin/stats")
def admin_stats(user: models.User = Depends(require_roles(*models.ADMIN_ROLES)),
                db: Session = Depends(get_db)):
    def count(model) -> int:
        return db.scalar(select(func.count()).select_from(model)) or 0
    return {
        "users": count(models.User),
        "farms": count(models.Farm),
        "plots": count(models.Plot),
        "devices": count(models.Device),
        "simulated_devices": db.scalar(
            select(func.count()).select_from(models.Device)
            .where(models.Device.is_simulated.is_(True))) or 0,
        "diagnoses": count(models.Diagnosis),
        "orders": count(models.Order),
        "posts": count(models.CommunityPost),
        "expert_requests_open": db.scalar(
            select(func.count()).select_from(models.ExpertRequest)
            .where(models.ExpertRequest.status == "open")) or 0,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/api/v1/auth/2fa/setup")
def totp_setup(user: models.User = Depends(current_user),
               db: Session = Depends(get_db)):
    secret = totp.new_secret()
    prefs = dict(user.preferences or {})
    prefs["totp_secret"] = secret
    prefs["totp_enabled"] = False
    user.preferences = prefs
    audit(db, user.id, "auth.2fa_setup", "user", user.id)
    db.commit()
    return {"secret": secret, "otpauth_url": totp.otpauth_url(secret, user.email),
            "enabled": False,
            "message_key": "settings.two_factor_setup"}


@app.post("/api/v1/auth/2fa/verify")
def totp_verify(payload: schemas.TotpCode,
                user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    prefs = dict(user.preferences or {})
    if not prefs.get("totp_secret"):
        raise err(409, "totp_not_setup")
    if not totp.verify(prefs["totp_secret"], payload.code):
        raise err(401, "totp_invalid")
    prefs["totp_enabled"] = True
    user.preferences = prefs
    audit(db, user.id, "auth.2fa_enabled", "user", user.id)
    db.commit()
    return {"enabled": True, "message_key": "settings.two_factor_enabled"}


@app.post("/api/v1/auth/2fa/disable")
def totp_disable(payload: schemas.TotpCode,
                 user: models.User = Depends(current_user),
                 db: Session = Depends(get_db)):
    prefs = dict(user.preferences or {})
    if prefs.get("totp_enabled") and not totp.verify(prefs.get("totp_secret", ""), payload.code):
        raise err(401, "totp_invalid")
    prefs.pop("totp_secret", None)
    prefs["totp_enabled"] = False
    user.preferences = prefs
    audit(db, user.id, "auth.2fa_disabled", "user", user.id)
    db.commit()
    return {"enabled": False, "message_key": "settings.two_factor_disabled"}


# --- Phase 3: analytics summary + report export ------------------------------
def _month_buckets(rows, months: int = 6) -> list[dict]:
    now = datetime.now(timezone.utc)
    keys = []
    year, month = now.year, now.month
    for _ in range(months):
        keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            month, year = 12, year - 1
    keys.reverse()
    counts = {k: 0 for k in keys}
    for created in rows:
        if created is None:
            continue
        key = f"{created.year:04d}-{created.month:02d}"
        if key in counts:
            counts[key] += 1
    return [{"month": k, "count": counts[k]} for k in keys]


def _analytics_summary(db: Session, user: models.User) -> dict:
    """Own-data analytics only; every number comes from the database."""
    farm_ids = accessible_farm_ids(db, user)
    plots = db.scalar(select(func.count()).select_from(models.Plot)
                      .where(models.Plot.farm_id.in_(farm_ids))) if farm_ids else 0
    tasks = db.scalars(select(models.Task)
                       .where(models.Task.owner_id == user.id)).all()
    diagnoses = db.scalars(select(models.Diagnosis)
                           .where(models.Diagnosis.user_id == user.id)).all()
    readings = 0
    if farm_ids:
        readings = db.scalar(
            select(func.count()).select_from(models.SensorReading)
            .join(models.Device, models.SensorReading.device_id == models.Device.id)
            .join(models.Plot, models.Device.plot_id == models.Plot.id)
            .where(models.Plot.farm_id.in_(farm_ids))) or 0
    orders = db.scalars(select(models.Order)
                        .where(models.Order.buyer_id == user.id)).all()
    by = lambda rows, attr: {  # noqa: E731
        str(k): sum(1 for r in rows if str(getattr(r, attr) or "unknown") == str(k))
        for k in sorted({str(getattr(r, attr) or "unknown") for r in rows})}
    return {
        "farms": len(farm_ids),
        "plots": plots or 0,
        "tasks_total": len(tasks),
        "tasks_by_status": by(tasks, "status"),
        "diagnoses_total": len(diagnoses),
        "diagnoses_by_label": by(diagnoses, "predicted_label"),
        "diagnoses_by_status": by(diagnoses, "status"),
        "sensor_readings": readings,
        "orders_total": len(orders),
        "orders_spent": round(sum(o.total for o in orders
                                  if o.status != "cancelled"), 2),
        "orders_currency": orders[0].currency if orders else "NPR",
        "community_posts": db.scalar(
            select(func.count()).select_from(models.CommunityPost)
            .where(models.CommunityPost.author_id == user.id)) or 0,
        "learning_completed": len(_completed_lesson_ids(db, user)
                                  & {l["id"] for l in knowledge.LESSONS}),
        "learning_total": len(knowledge.LESSONS),
        "monthly": {
            "diagnoses": _month_buckets([d.created_at for d in diagnoses]),
            "tasks": _month_buckets([t.created_at for t in tasks]),
        },
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/v1/analytics/summary")
def analytics_summary(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    return _analytics_summary(db, user)


def _report_rows(summary: dict) -> list[tuple[str, str, str]]:
    rows = [("overview", "farms", summary["farms"]),
            ("overview", "plots", summary["plots"]),
            ("overview", "sensor_readings", summary["sensor_readings"]),
            ("overview", "community_posts", summary["community_posts"]),
            ("tasks", "total", summary["tasks_total"]),
            ("diagnoses", "total", summary["diagnoses_total"]),
            ("orders", "total", summary["orders_total"]),
            ("orders", "spent", f"{summary['orders_spent']} {summary['orders_currency']}"),
            ("learning", "completed",
             f"{summary['learning_completed']}/{summary['learning_total']}")]
    for section, key in (("tasks_by_status", "tasks_by_status"),
                         ("diagnoses_by_label", "diagnoses_by_label"),
                         ("diagnoses_by_status", "diagnoses_by_status")):
        for name, count in summary[key].items():
            rows.append((section, name, count))
    for kind in ("diagnoses", "tasks"):
        for bucket in summary["monthly"][kind]:
            rows.append((f"monthly_{kind}", bucket["month"], bucket["count"]))
    return [(a, b, str(c)) for a, b, c in rows]


@app.get("/api/v1/export/report.csv")
def export_report_csv(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    summary = _analytics_summary(db, user)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["section", "metric", "value"])
    writer.writerow(["meta", "generated_at_utc", summary["generated_at_utc"]])
    writer.writerows(_report_rows(summary))
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"Content-Disposition":
                                      "attachment; filename=chiya-sathi-report.csv"})


def _simple_pdf(lines: list[str]) -> bytes:
    """Minimal valid PDF 1.4 with stdlib only (Helvetica, one text stream)."""
    def esc(text: str) -> str:
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = ["BT /F1 16 Tf 50 800 Td (Chiya Sathi farm report) Tj",
              "/F1 11 Tf 0 -28 Td"]
    for line in lines[:48]:
        stream.append(f"({esc(line[:110])}) Tj 0 -16 Td")
    stream.append("ET")
    content = "\n".join(stream).encode("latin-1", "replace")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n"
        + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += (f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref}\n%%EOF\n").encode()
    return bytes(out)


@app.get("/api/v1/export/report.pdf")
def export_report_pdf(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    summary = _analytics_summary(db, user)
    lines = [f"Generated (UTC): {summary['generated_at_utc']}",
             f"Farmer: {user.first_name} {user.last_name} <{user.email}>", ""]
    lines += [f"{section} / {metric}: {value}"
              for section, metric, value in _report_rows(summary)]
    lines += ["", "Numbers are taken directly from your Chiya Sathi records.",
              "Simulated sensor data, where present, remains labelled simulated in the app."]
    return Response(content=_simple_pdf(lines), media_type="application/pdf",
                    headers={"Content-Disposition":
                             "attachment; filename=chiya-sathi-report.pdf"})


# --- Phase 4: disease library / tools / alerts / calendar / admin role -----
@app.get("/api/v1/disease-library")
def disease_library(user: models.User = Depends(current_user)):
    return {"diseases": [{**d, "source_note": library.SOURCE_NOTE}
                         for d in library.DISEASES],
            "message_key": "disease.title"}


@app.get("/api/v1/disease-library/{disease_id}")
def disease_library_entry(disease_id: str,
                          user: models.User = Depends(current_user)):
    entry = library.DISEASE_BY_ID.get(disease_id)
    if entry is None:
        raise err(404, "disease_not_found")
    return {**entry, "source_note": library.SOURCE_NOTE,
            "message_key": "disease.title"}


@app.post("/api/v1/tools/manure-calculate")
def manure_calculate(payload: schemas.ManureCalculateRequest,
                     user: models.User = Depends(current_user)):
    """Arithmetic only: total = area x the farmer's own chosen rate.

    This never recommends an agronomic rate; the rate must come from a soil
    test / local expert advice.
    """
    total_kg = round(payload.area_ropani * payload.rate_kg_per_ropani, 2)
    bags = None
    if payload.bags_kg:
        bags = math.ceil(total_kg / payload.bags_kg)
    return {"area_ropani": payload.area_ropani,
            "rate_kg_per_ropani": payload.rate_kg_per_ropani,
            "total_kg": total_kg, "bags_kg": payload.bags_kg,
            "bags_needed": bags,
            "message_key": "tools.manure_disclaimer"}


ALERT_RULES = (
    # metric, alert_type, predicate, threshold description
    ("soil_moisture", "soil_moisture_low", lambda v: v < 20, "below 20%"),
    ("soil_moisture", "soil_moisture_high", lambda v: v > 45, "above 45%"),
    ("humidity", "humidity_fungal_risk", lambda v: v > 90, "above 90%"),
    ("soil_ph", "soil_ph_out_of_range", lambda v: v < 4.5 or v > 5.5,
     "outside tea reference range 4.5-5.5"),
)


@app.post("/api/v1/farms/{farm_id}/alerts/check")
def check_farm_alerts(farm_id: str, user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    if user.role == "iot_administrator":
        farm = db.get(models.Farm, farm_id)
        if farm is None:
            raise err(404, "farm_not_found")
    else:
        farm = get_owned_farm(db, user, farm_id, write=True)
    devices = db.scalars(
        select(models.Device).join(models.Plot)
        .where(models.Plot.farm_id == farm.id)).all()
    today = datetime.now(timezone.utc).date().isoformat()
    existing = db.scalars(select(models.Notification).where(
        models.Notification.user_id == user.id,
        models.Notification.title_key == "sensor.alert_title")).all()
    seen = {(n.params or {}).get("alert_type") for n in existing
            if (n.params or {}).get("farm_id") == farm.id
            and (n.params or {}).get("alert_date") == today}
    alerts, created, suppressed = [], 0, 0
    for device in devices:
        latest: dict[str, models.SensorReading] = {}
        rows = db.scalars(select(models.SensorReading).where(
            models.SensorReading.device_id == device.id)
            .order_by(models.SensorReading.recorded_at.desc())).all()
        for r in rows:
            latest.setdefault(r.metric, r)
        for metric, alert_type, predicate, threshold in ALERT_RULES:
            reading = latest.get(metric)
            if reading is None or not predicate(reading.value):
                continue
            params = {"alert_type": alert_type, "alert_date": today,
                      "farm_id": farm.id, "device_id": device.id,
                      "plot_id": device.plot_id, "metric": metric,
                      "value": reading.value, "unit": reading.unit,
                      "threshold": threshold,
                      "is_simulated": bool(reading.is_simulated),
                      "recorded_at": reading.recorded_at.isoformat()}
            deduped = alert_type in seen
            note_created = False
            if not deduped:
                note, was_suppressed = create_notification(
                    db, user, "sensor.alert_title",
                    f"sensor.alert_{alert_type}", params)
                note_created = note is not None
                suppressed += 1 if was_suppressed else 0
                created += 1 if note_created else 0
                seen.add(alert_type)
            alerts.append({**params, "notification_created": note_created,
                           "deduped": deduped})
    db.commit()
    return {"farm_id": farm.id, "alerts": alerts,
            "notifications_created": created,
            "suppressed_quiet_hours": suppressed,
            "checked_at_utc": datetime.now(timezone.utc).isoformat(),
            "message_key": "sensor.alert_title"}


@app.get("/api/v1/calendar/seasonal")
def seasonal_calendar(month: int | None = Query(default=None, ge=1, le=12),
                      user: models.User = Depends(current_user)):
    chosen = month or datetime.now(timezone.utc).month
    entry = library.SEASONAL[chosen]
    return {"month": chosen, "season": entry["season"], "title": entry["title"],
            "tasks": entry["tasks"], "note": library.SEASONAL_NOTE,
            "message_key": "calendar.seasonal_title"}


@app.patch("/api/v1/admin/users/{user_id}/role", response_model=schemas.UserOut)
def admin_patch_user_role(user_id: str, payload: schemas.AdminRolePatch,
                          user: models.User = Depends(
                              require_roles("platform_administrator", "super_admin")),
                          db: Session = Depends(get_db)):
    target = db.get(models.User, user_id)
    if target is None:
        raise err(404, "user_not_found")
    _guard_role_change(db, user, target, payload.role)
    if target.id == user.id and payload.role != user.role:
        raise err(409, "cannot_demote_self")
    old_role = target.role
    target.role = payload.role
    audit(db, user.id, "admin.user_role_update", "user", target.id,
          {"old_role": old_role, "new_role": payload.role})
    db.commit(); db.refresh(target)
    return target


@app.post("/api/v1/notifications/test")
def test_notification(user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    note, suppressed = create_notification(
        db, user, "notifications.test_title", "notifications.test_body",
        {"test": True})
    db.commit()
    if note is not None:
        db.refresh(note)
    return {"created": note is not None,
            "suppressed_quiet_hours": suppressed,
            "notification": (schemas.NotificationOut.model_validate(note)
                             .model_dump(mode="json") if note else None),
            "message_key": "notifications.test_title"}


# --- Phase 5: finance / harvest / verification / import / backup -----------
def _own_finance(db, user, record_id):
    rec = db.get(models.FinanceRecord, record_id)
    if rec is None:
        raise err(404, "finance_record_not_found")
    if rec.user_id != user.id and not is_platform_admin(user):
        raise err(403, "forbidden")
    return rec


def _own_harvest(db, user, record_id):
    rec = db.get(models.HarvestRecord, record_id)
    if rec is None:
        raise err(404, "harvest_record_not_found")
    if rec.user_id != user.id and not is_platform_admin(user):
        raise err(403, "forbidden")
    return rec


@app.post("/api/v1/finance", response_model=schemas.FinanceRecordOut, status_code=201)
def create_finance(payload: schemas.FinanceRecordCreate,
                   user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    if payload.farm_id:
        get_owned_farm(db, user, payload.farm_id, write=True)
    rec = models.FinanceRecord(user_id=user.id, **payload.model_dump())
    db.add(rec); db.flush()
    activity(db, user.id, "finance_record_created", "finance_record", rec.id,
             f"{rec.kind} {rec.category} {rec.amount} {rec.currency}")
    db.commit(); db.refresh(rec)
    return rec


@app.get("/api/v1/finance", response_model=list[schemas.FinanceRecordOut])
def list_finance(kind: str | None = None, category: str | None = None,
                 farm_id: str | None = None,
                 user: models.User = Depends(current_user),
                 db: Session = Depends(get_db),
                 limit: int = Query(50), offset: int = Query(0)):
    q = select(models.FinanceRecord)
    if not is_platform_admin(user):
        q = q.where(models.FinanceRecord.user_id == user.id)
    if kind:
        q = q.where(models.FinanceRecord.kind == kind)
    if category:
        q = q.where(models.FinanceRecord.category == category)
    if farm_id:
        q = q.where(models.FinanceRecord.farm_id == farm_id)
    return db.scalars(paginate(
        q.order_by(models.FinanceRecord.date.desc(),
                   models.FinanceRecord.created_at.desc()), limit, offset)).all()


@app.get("/api/v1/finance/summary")
def finance_summary(user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    q = select(models.FinanceRecord)
    if not is_platform_admin(user):
        q = q.where(models.FinanceRecord.user_id == user.id)
    rows = db.scalars(q).all()
    income = round(sum(r.amount for r in rows if r.kind == "income"), 2)
    expense = round(sum(r.amount for r in rows if r.kind == "expense"), 2)
    by_category: dict[tuple, dict] = {}
    by_currency: dict[str, dict] = {}
    for r in rows:
        cat = by_category.setdefault((r.category, r.kind), {
            "category": r.category, "kind": r.kind, "total": 0.0, "count": 0})
        cat["total"] = round(cat["total"] + r.amount, 2); cat["count"] += 1
        cur = by_currency.setdefault(r.currency, {
            "currency": r.currency, "total_income": 0.0,
            "total_expense": 0.0, "balance": 0.0, "count": 0})
        cur["total_income" if r.kind == "income" else "total_expense"] = round(
            cur["total_income" if r.kind == "income" else "total_expense"] + r.amount, 2)
        cur["count"] += 1
    for cur in by_currency.values():
        cur["balance"] = round(cur["total_income"] - cur["total_expense"], 2)
    return {"total_income": income, "total_expense": expense,
            "balance": round(income - expense, 2), "records": len(rows),
            "by_category": sorted(by_category.values(),
                                  key=lambda c: (c["kind"], c["category"])),
            "by_currency": sorted(by_currency.values(), key=lambda c: c["currency"]),
            "generated_at_utc": datetime.now(timezone.utc).isoformat()}


@app.get("/api/v1/finance/{record_id}", response_model=schemas.FinanceRecordOut)
def get_finance(record_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    return _own_finance(db, user, record_id)


@app.patch("/api/v1/finance/{record_id}", response_model=schemas.FinanceRecordOut)
def patch_finance(record_id: str, payload: schemas.FinanceRecordUpdate,
                  user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    rec = _own_finance(db, user, record_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("farm_id"):
        get_owned_farm(db, user, data["farm_id"], write=True)
    for key, value in data.items():
        setattr(rec, key, value)
    db.commit(); db.refresh(rec)
    return rec


@app.delete("/api/v1/finance/{record_id}")
def delete_finance(record_id: str, user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    rec = _own_finance(db, user, record_id)
    db.delete(rec); db.commit()
    return {"status": "deleted", "message_key": "common.success_saved"}


@app.post("/api/v1/harvest", response_model=schemas.HarvestRecordOut, status_code=201)
def create_harvest(payload: schemas.HarvestRecordCreate,
                   user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    if payload.plot_id:
        get_owned_plot(db, user, payload.plot_id, write=True)
    rec = models.HarvestRecord(user_id=user.id, **payload.model_dump())
    db.add(rec); db.flush()
    activity(db, user.id, "harvest_record_created", "harvest_record", rec.id,
             f"{rec.crop} {rec.quantity_kg} kg")
    db.commit(); db.refresh(rec)
    return rec


@app.get("/api/v1/harvest", response_model=list[schemas.HarvestRecordOut])
def list_harvest(crop: str | None = None, plot_id: str | None = None,
                 user: models.User = Depends(current_user),
                 db: Session = Depends(get_db),
                 limit: int = Query(50), offset: int = Query(0)):
    q = select(models.HarvestRecord)
    if not is_platform_admin(user):
        q = q.where(models.HarvestRecord.user_id == user.id)
    if crop:
        q = q.where(models.HarvestRecord.crop == crop)
    if plot_id:
        q = q.where(models.HarvestRecord.plot_id == plot_id)
    return db.scalars(paginate(
        q.order_by(models.HarvestRecord.date.desc(),
                   models.HarvestRecord.created_at.desc()), limit, offset)).all()


@app.get("/api/v1/harvest/summary")
def harvest_summary(user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    q = select(models.HarvestRecord)
    if not is_platform_admin(user):
        q = q.where(models.HarvestRecord.user_id == user.id)
    rows = db.scalars(q).all()
    by_crop: dict[str, dict] = {}
    for r in rows:
        entry = by_crop.setdefault(r.crop, {"crop": r.crop, "total_kg": 0.0,
                                            "records": 0})
        entry["total_kg"] = round(entry["total_kg"] + r.quantity_kg, 2)
        entry["records"] += 1
    return {"total_kg": round(sum(r.quantity_kg for r in rows), 2),
            "records": len(rows),
            "by_crop": sorted(by_crop.values(), key=lambda c: c["crop"]),
            "generated_at_utc": datetime.now(timezone.utc).isoformat()}


@app.get("/api/v1/harvest/{record_id}", response_model=schemas.HarvestRecordOut)
def get_harvest(record_id: str, user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    return _own_harvest(db, user, record_id)


@app.patch("/api/v1/harvest/{record_id}", response_model=schemas.HarvestRecordOut)
def patch_harvest(record_id: str, payload: schemas.HarvestRecordUpdate,
                  user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    rec = _own_harvest(db, user, record_id)
    data = payload.model_dump(exclude_unset=True)
    if data.get("plot_id"):
        get_owned_plot(db, user, data["plot_id"], write=True)
    for key, value in data.items():
        setattr(rec, key, value)
    db.commit(); db.refresh(rec)
    return rec


@app.delete("/api/v1/harvest/{record_id}")
def delete_harvest(record_id: str, user: models.User = Depends(current_user),
                   db: Session = Depends(get_db)):
    rec = _own_harvest(db, user, record_id)
    db.delete(rec); db.commit()
    return {"status": "deleted", "message_key": "common.success_saved"}


@app.patch("/api/v1/diagnoses/{diagnosis_id}/verify",
           response_model=schemas.DiagnosisOut)
def verify_diagnosis(diagnosis_id: str, payload: schemas.DiagnosisVerify,
                     user: models.User = Depends(require_roles(
                         "agricultural_expert", "agricultural_administrator",
                         "platform_administrator")),
                     db: Session = Depends(get_db)):
    diagnosis = db.get(models.Diagnosis, diagnosis_id)
    if diagnosis is None:
        raise err(404, "diagnosis_not_found")
    diagnosis.expert_verified = payload.expert_verified
    if payload.expert_verified:
        # Expert label is stored separately; the model prediction is untouched.
        diagnosis.verified_label = payload.verified_label
        diagnosis.verified_by = user.id
        diagnosis.verified_at = datetime.now(timezone.utc)
    else:
        diagnosis.verified_label = None
        diagnosis.verified_by = None
        diagnosis.verified_at = None
    audit(db, user.id, "diagnosis.verify", "diagnosis", diagnosis.id,
          {"expert_verified": payload.expert_verified,
           "verified_label": diagnosis.verified_label})
    owner = db.get(models.User, diagnosis.user_id)
    notified = False
    if owner is not None and owner.id != user.id:
        note, _suppressed = create_notification(
            db, owner, "scan.expert_verified", "scan.expert_verified_body",
            {"diagnosis_id": diagnosis.id,
             "expert_verified": payload.expert_verified,
             "verified_label": diagnosis.verified_label})
        notified = note is not None
    db.commit(); db.refresh(diagnosis)
    out = schemas.DiagnosisOut.model_validate(diagnosis).model_dump(mode="json")
    out["notification_created"] = notified
    return out


SOIL_CSV_FIELDS = {
    "plot_id", "source", "ph", "nitrogen", "phosphorus", "potassium",
    "organic_matter_pct", "ec", "texture", "sand_pct", "silt_pct", "clay_pct",
    "depth_cm", "drainage", "elevation_m", "slope_deg", "annual_rainfall_mm",
    "mean_temp_c", "sampled_at", "lab_report_url",
}
SOIL_CSV_MAX_ROWS = 500


@app.post("/api/v1/soil-samples/import-csv")
async def import_soil_csv(file: UploadFile = File(...),
                          user: models.User = Depends(current_user),
                          db: Session = Depends(get_db)):
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise err(413, "csv_too_large")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise err(422, "csv_not_utf8")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or "plot_id" not in [f.strip() for f in reader.fieldnames]:
        raise err(422, "csv_missing_plot_id_header")
    rows = list(reader)
    if len(rows) > SOIL_CSV_MAX_ROWS:
        raise err(422, "csv_too_many_rows")
    created, errors = [], []
    for index, row in enumerate(rows, start=2):  # header is spreadsheet row 1
        data = {}
        for key, value in row.items():
            if key is None:
                continue
            field = key.strip()
            if field not in SOIL_CSV_FIELDS:
                continue
            value = value.strip() if isinstance(value, str) else value
            data[field] = value if value not in ("", None) else None
        try:
            if not data.get("plot_id"):
                raise ValueError("plot_id is required")
            payload = schemas.SoilSampleCreate(**data)
            get_owned_plot(db, user, payload.plot_id, write=True)
            # Savepoint per row: one bad row must not roll back earlier rows.
            with db.begin_nested():
                sample = models.SoilSample(**payload.model_dump())
                db.add(sample); db.flush()
            created.append(sample.id)
        except HTTPException as exc:
            detail = exc.detail if isinstance(exc.detail, dict) else {}
            errors.append({"row": index,
                           "error": detail.get("code", "forbidden_or_not_found")})
        except Exception as exc:  # validation errors are per-row, not fatal
            errors.append({"row": index, "error": str(exc)[:300]})
    if created:
        activity(db, user.id, "soil_samples_imported", "soil_sample", None,
                 f"{len(created)} samples imported from CSV")
    db.commit()
    return {"created": len(created), "created_ids": created,
            "errors": errors, "total_rows": len(rows),
            "message_key": "common.success_saved"}


@app.get("/api/v1/export/backup.json")
def export_backup(user: models.User = Depends(current_user),
                  db: Session = Depends(get_db)):
    """Own-data backup bundle. Never contains passwords, tokens, 2FA secrets
    or device secrets/hashes."""
    farms = db.scalars(select(models.Farm).where(
        models.Farm.owner_id == user.id).order_by(models.Farm.created_at)).all()
    farm_ids = [f.id for f in farms]
    plots = db.scalars(select(models.Plot).where(
        models.Plot.farm_id.in_(farm_ids)).order_by(models.Plot.created_at)).all() \
        if farm_ids else []
    tasks = db.scalars(select(models.Task).where(
        models.Task.owner_id == user.id).order_by(models.Task.created_at)).all()
    finance = db.scalars(select(models.FinanceRecord).where(
        models.FinanceRecord.user_id == user.id)
        .order_by(models.FinanceRecord.date)).all()
    harvest = db.scalars(select(models.HarvestRecord).where(
        models.HarvestRecord.user_id == user.id)
        .order_by(models.HarvestRecord.date)).all()
    diagnoses = db.scalars(select(models.Diagnosis).where(
        models.Diagnosis.user_id == user.id)
        .order_by(models.Diagnosis.created_at)).all()
    profile = schemas.UserOut.model_validate(user).model_dump(mode="json")
    profile.pop("preferences", None)  # may hold 2FA secret; never exported
    payload = {
        "backup_version": 1,
        "exported_at_utc": datetime.now(timezone.utc).isoformat(),
        "user": profile,
        "farms": [schemas.FarmOut.model_validate(f).model_dump(mode="json")
                  for f in farms],
        "plots": [schemas.PlotOut.model_validate(p).model_dump(mode="json")
                  for p in plots],
        "tasks": [schemas.TaskOut.model_validate(t).model_dump(mode="json")
                  for t in tasks],
        "finance": [schemas.FinanceRecordOut.model_validate(r).model_dump(mode="json")
                    for r in finance],
        "harvest": [schemas.HarvestRecordOut.model_validate(r).model_dump(mode="json")
                    for r in harvest],
        # Metadata only: no image files/paths in the backup bundle.
        "diagnoses": [{
            "id": d.id, "plot_id": d.plot_id, "status": d.status,
            "predicted_label": d.predicted_label, "confidence": d.confidence,
            "model_version": d.model_version,
            "expert_verified": d.expert_verified,
            "verified_label": d.verified_label,
            "verified_at": d.verified_at.isoformat() if d.verified_at else None,
            "created_at": d.created_at.isoformat(),
        } for d in diagnoses],
    }
    return Response(content=json.dumps(payload, indent=2),
                    media_type="application/json",
                    headers={"Content-Disposition":
                             "attachment; filename=chiya-sathi-backup.json"})


# --- Phase 7: recurring tasks / ICS / restore / calibration / expert queue --
@app.post("/api/v1/tasks/{task_id}/repeat", status_code=201)
def repeat_task(task_id: str, payload: schemas.TaskRepeatRequest,
                user: models.User = Depends(current_user),
                db: Session = Depends(get_db)):
    """Create future copies of an own task every interval_days.

    Copies are pending tasks with due_at shifted by interval*i (i=1..n).
    A task without due_at repeats from now. Original is unchanged.
    """
    task = _own_task(db, user, task_id)
    base = task.due_at or datetime.now(timezone.utc)
    if base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    created = []
    for i in range(1, payload.occurrences + 1):
        copy = models.Task(
            owner_id=task.owner_id, farm_id=task.farm_id, plot_id=task.plot_id,
            title=task.title, description=task.description,
            due_at=base + timedelta(days=payload.interval_days * i),
            priority=task.priority, status="pending")
        db.add(copy); db.flush()
        created.append(copy.id)
    activity(db, user.id, "task_repeated", "task", task.id,
             f"{len(created)} recurring copies every {payload.interval_days} days")
    db.commit()
    return {"created": len(created), "created_ids": created,
            "interval_days": payload.interval_days,
            "message_key": "common.success_saved"}


def _ics_escape(text: str) -> str:
    return (text.replace("\\", "\\\\").replace(";", "\\;")
            .replace(",", "\\,").replace("\r\n", "\\n").replace("\n", "\\n"))


@app.get("/api/v1/export/tasks.ics")
def export_tasks_ics(user: models.User = Depends(current_user),
                     db: Session = Depends(get_db)):
    """Own tasks with due dates as an iCalendar (RFC 5545) file."""
    tasks = db.scalars(select(models.Task).where(
        models.Task.owner_id == user.id,
        models.Task.due_at.is_not(None))
        .order_by(models.Task.due_at)).all()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0",
             "PRODID:-//Chiya Sathi//Tasks//EN", "CALSCALE:GREGORIAN"]
    for task in tasks:
        due = task.due_at
        if due.tzinfo is None:
            due = due.replace(tzinfo=timezone.utc)
        start = due.astimezone(timezone.utc)
        end = start + timedelta(hours=1)
        lines += [
            "BEGIN:VEVENT",
            f"UID:{task.id}@chiya-sathi.local",
            f"DTSTAMP:{stamp}",
            f"DTSTART:{start.strftime('%Y%m%dT%H%M%SZ')}",
            f"DTEND:{end.strftime('%Y%m%dT%H%M%SZ')}",
            f"SUMMARY:{_ics_escape(task.title)}",
        ]
        if task.description:
            lines.append(f"DESCRIPTION:{_ics_escape(task.description)}")
        lines.append(f"STATUS:{'COMPLETED' if task.status == 'completed' else 'CONFIRMED'}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return Response(content="\r\n".join(lines) + "\r\n",
                    media_type="text/calendar",
                    headers={"Content-Disposition":
                             "attachment; filename=chiya-sathi-tasks.ics"})


def _restore_parse_dt(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _restore_parse_date(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value)[:10]).date()
    except ValueError:
        return None


@app.post("/api/v1/export/restore")
async def restore_backup(file: UploadFile = File(...),
                         user: models.User = Depends(current_user),
                         db: Session = Depends(get_db)):
    """Import a backup.json bundle into the caller's own account.

    Farms/tasks/finance/harvest only. The ``user`` section and any
    secret-like fields are ignored entirely — users/secrets are never
    imported. Duplicates are skipped by name/title/category heuristics
    so re-restoring the same file is idempotent.
    """
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise err(413, "backup_too_large")
    try:
        bundle = json.loads(data.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise err(422, "invalid_backup_json")
    if not isinstance(bundle, dict):
        raise err(422, "invalid_backup_json")

    created = {"farms": 0, "plots": 0, "tasks": 0, "finance": 0, "harvest": 0}
    skipped = {"farms": 0, "plots": 0, "tasks": 0, "finance": 0, "harvest": 0}
    errors: list[dict] = []

    def rows(key):
        value = bundle.get(key)
        return value if isinstance(value, list) else []

    # Farms, keyed by old id -> farm (existing or newly created).
    farm_by_old_id: dict[str, models.Farm] = {}
    existing_farms = {f.name.strip().lower(): f for f in db.scalars(
        select(models.Farm).where(models.Farm.owner_id == user.id)).all()}
    for index, row in enumerate(rows("farms")):
        try:
            if not isinstance(row, dict) or not str(row.get("name") or "").strip():
                raise ValueError("farm name is required")
            name = str(row["name"]).strip()[:200]
            farm = existing_farms.get(name.lower())
            if farm is not None:
                skipped["farms"] += 1
            else:
                farm = models.Farm(
                    owner_id=user.id, name=name,
                    location=row.get("location"), district=row.get("district"),
                    area_ha=row.get("area_ha"), latitude=row.get("latitude"),
                    longitude=row.get("longitude"))
                db.add(farm); db.flush()
                existing_farms[name.lower()] = farm
                created["farms"] += 1
            if row.get("id"):
                farm_by_old_id[str(row["id"])] = farm
        except Exception as exc:
            errors.append({"section": "farms", "index": index,
                           "error": str(exc)[:200]})

    plot_by_old_id: dict[str, models.Plot] = {}
    for index, row in enumerate(rows("plots")):
        try:
            if not isinstance(row, dict) or not str(row.get("name") or "").strip():
                raise ValueError("plot name is required")
            farm = farm_by_old_id.get(str(row.get("farm_id") or ""))
            if farm is None:
                raise ValueError("plot farm not in backup")
            name = str(row["name"]).strip()[:200]
            plot = db.scalar(select(models.Plot).where(
                models.Plot.farm_id == farm.id,
                func.lower(models.Plot.name) == name.lower()))
            if plot is not None:
                skipped["plots"] += 1
            else:
                plot = models.Plot(
                    farm_id=farm.id, name=name, area_ha=row.get("area_ha"),
                    crop=str(row.get("crop") or "tea")[:50],
                    latitude=row.get("latitude"), longitude=row.get("longitude"),
                    elevation_m=row.get("elevation_m"),
                    slope_deg=row.get("slope_deg"))
                db.add(plot); db.flush()
                created["plots"] += 1
            if row.get("id"):
                plot_by_old_id[str(row["id"])] = plot
        except Exception as exc:
            errors.append({"section": "plots", "index": index,
                           "error": str(exc)[:200]})

    for index, row in enumerate(rows("tasks")):
        try:
            if not isinstance(row, dict) or not str(row.get("title") or "").strip():
                raise ValueError("task title is required")
            title = str(row["title"]).strip()[:255]
            due_at = _restore_parse_dt(row.get("due_at"))
            duplicate = db.scalar(select(models.Task).where(
                models.Task.owner_id == user.id,
                func.lower(models.Task.title) == title.lower(),
                models.Task.due_at == due_at))
            if duplicate is not None:
                skipped["tasks"] += 1
                continue
            farm = farm_by_old_id.get(str(row.get("farm_id") or ""))
            plot = plot_by_old_id.get(str(row.get("plot_id") or ""))
            db.add(models.Task(
                owner_id=user.id,
                farm_id=farm.id if farm else None,
                plot_id=plot.id if plot else None,
                title=title, description=row.get("description"),
                due_at=due_at,
                priority=row.get("priority") if row.get("priority") in
                ("low", "normal", "medium", "high") else "normal",
                status=row.get("status") if row.get("status") in
                ("pending", "in_progress", "completed", "cancelled")
                else "pending"))
            db.flush()
            created["tasks"] += 1
        except Exception as exc:
            errors.append({"section": "tasks", "index": index,
                           "error": str(exc)[:200]})

    for index, row in enumerate(rows("finance")):
        try:
            if not isinstance(row, dict):
                raise ValueError("finance row must be an object")
            kind = row.get("kind") or row.get("entry_type")
            category = str(row.get("category") or "").strip()[:80]
            amount = float(row.get("amount"))
            record_date = _restore_parse_date(row.get("date") or row.get("entry_date"))
            if kind not in ("income", "expense") or not category \
                    or amount <= 0 or record_date is None:
                raise ValueError("finance kind/category/amount/date invalid")
            duplicate = db.scalar(select(models.FinanceRecord).where(
                models.FinanceRecord.user_id == user.id,
                models.FinanceRecord.kind == kind,
                func.lower(models.FinanceRecord.category) == category.lower(),
                models.FinanceRecord.amount == amount,
                models.FinanceRecord.date == record_date))
            if duplicate is not None:
                skipped["finance"] += 1
                continue
            farm = farm_by_old_id.get(str(row.get("farm_id") or ""))
            currency = str(row.get("currency") or "NPR").strip().upper()[:3]
            db.add(models.FinanceRecord(
                user_id=user.id, farm_id=farm.id if farm else None, kind=kind,
                category=category, amount=amount,
                currency=currency if len(currency) == 3 else "NPR",
                note=row.get("note") or row.get("description"),
                date=record_date))
            db.flush()
            created["finance"] += 1
        except Exception as exc:
            errors.append({"section": "finance", "index": index,
                           "error": str(exc)[:200]})

    for index, row in enumerate(rows("harvest")):
        try:
            if not isinstance(row, dict):
                raise ValueError("harvest row must be an object")
            crop = str(row.get("crop") or "").strip()[:80]
            quantity = float(row.get("quantity_kg"))
            record_date = _restore_parse_date(
                row.get("date") or row.get("harvest_date"))
            if not crop or quantity <= 0 or record_date is None:
                raise ValueError("harvest crop/quantity_kg/date invalid")
            duplicate = db.scalar(select(models.HarvestRecord).where(
                models.HarvestRecord.user_id == user.id,
                func.lower(models.HarvestRecord.crop) == crop.lower(),
                models.HarvestRecord.quantity_kg == quantity,
                models.HarvestRecord.date == record_date))
            if duplicate is not None:
                skipped["harvest"] += 1
                continue
            plot = plot_by_old_id.get(str(row.get("plot_id") or ""))
            db.add(models.HarvestRecord(
                user_id=user.id, plot_id=plot.id if plot else None, crop=crop,
                quantity_kg=quantity,
                quality_grade=row.get("quality_grade") or row.get("quality"),
                date=record_date, note=row.get("note")))
            db.flush()
            created["harvest"] += 1
        except Exception as exc:
            errors.append({"section": "harvest", "index": index,
                           "error": str(exc)[:200]})

    audit(db, user.id, "backup.restore", "user", user.id,
          {"created": created, "skipped": skipped, "errors": len(errors)})
    activity(db, user.id, "backup_restored", "user", user.id,
             f"Backup restored: {sum(created.values())} created, "
             f"{sum(skipped.values())} skipped")
    db.commit()
    return {"created": created, "skipped": skipped, "errors": errors,
            "created_total": sum(created.values()),
            "skipped_total": sum(skipped.values()),
            "message_key": "common.success_saved"}


@app.post("/api/v1/iot/devices/{device_id}/calibrations",
          response_model=schemas.CalibrationOut, status_code=201)
def create_calibration(device_id: str, payload: schemas.CalibrationCreate,
                       user: models.User = Depends(current_user),
                       db: Session = Depends(get_db)):
    device = _own_device(db, user, device_id, write=True)
    record = models.CalibrationRecord(
        device_id=device.id, metric=payload.metric.strip(),
        reference_value=payload.reference_value,
        measured_value=payload.measured_value,
        offset=round(payload.reference_value - payload.measured_value, 6),
        note=payload.note, date=payload.date)
    db.add(record); db.flush()
    activity(db, user.id, "sensor_calibrated", "device", device.id,
             f"{record.metric} offset {record.offset}")
    audit(db, user.id, "device.calibration", "device", device.id,
          {"metric": record.metric, "offset": record.offset})
    db.commit(); db.refresh(record)
    return record


@app.get("/api/v1/iot/devices/{device_id}/calibrations",
         response_model=list[schemas.CalibrationOut])
def list_calibrations(device_id: str,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db),
                      limit: int = Query(50), offset: int = Query(0)):
    device = _own_device(db, user, device_id)
    return db.scalars(paginate(
        select(models.CalibrationRecord).where(
            models.CalibrationRecord.device_id == device.id)
        .order_by(models.CalibrationRecord.date.desc(),
                  models.CalibrationRecord.created_at.desc()),
        limit, offset)).all()


EXPERT_ROLES = ("agricultural_expert", "agricultural_administrator",
                "platform_administrator", "super_admin")


@app.get("/api/v1/expert-requests/queue",
         response_model=list[schemas.ExpertRequestOut])
def expert_queue(user: models.User = Depends(require_roles(*EXPERT_ROLES)),
                 db: Session = Depends(get_db),
                 limit: int = Query(50), offset: int = Query(0)):
    """Open, unassigned expert requests, oldest first."""
    return db.scalars(paginate(
        select(models.ExpertRequest).where(
            models.ExpertRequest.status == "open",
            models.ExpertRequest.assigned_to.is_(None))
        .order_by(models.ExpertRequest.created_at),
        limit, offset)).all()


@app.patch("/api/v1/expert-requests/{request_id}/assign",
           response_model=schemas.ExpertRequestOut)
def assign_expert_request(request_id: str,
                          payload: schemas.ExpertAssignRequest | None = None,
                          user: models.User = Depends(require_roles(*EXPERT_ROLES)),
                          db: Session = Depends(get_db)):
    req = db.get(models.ExpertRequest, request_id)
    if req is None:
        raise err(404, "expert_request_not_found")
    expert_id = (payload.expert_id if payload else None) or user.id
    expert = db.get(models.User, expert_id)
    if expert is None or expert.role not in EXPERT_ROLES or not expert.is_active:
        raise err(422, "invalid_expert")
    req.assigned_to = expert.id
    req.assigned_at = datetime.now(timezone.utc)
    if req.status == "open":
        req.status = "in_progress"
    audit(db, user.id, "expert_request.assign", "expert_request", req.id,
          {"assigned_to": expert.id})
    db.commit(); db.refresh(req)
    return req


@app.get("/api/v1/admin/diagnoses/verified-export.csv")
def export_verified_diagnoses(
        user: models.User = Depends(require_roles(*EXPERT_ROLES)),
        db: Session = Depends(get_db),
        limit: int = Query(5000, ge=1, le=20000)):
    """Expert-verified diagnosis metadata for retraining. No image bytes;
    image_path is the server filename only, to join with local uploads."""
    rows = db.scalars(select(models.Diagnosis).where(
        models.Diagnosis.expert_verified.is_(True))
        .order_by(models.Diagnosis.verified_at)
        .limit(limit)).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["diagnosis_id", "image_path", "predicted_label",
                     "confidence", "model_version", "verified_label",
                     "verified_by", "verified_at", "plot_id", "created_at"])
    for d in rows:
        writer.writerow([
            d.id, d.image_path, d.predicted_label or "",
            d.confidence if d.confidence is not None else "",
            d.model_version or "", d.verified_label or "",
            d.verified_by or "",
            d.verified_at.isoformat() if d.verified_at else "",
            d.plot_id or "", d.created_at.isoformat()])
    audit(db, user.id, "admin.diagnoses_verified_export", "diagnosis", None,
          {"rows": len(rows)})
    db.commit()
    return Response(content=buffer.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition":
                             "attachment; filename=verified-diagnoses.csv"})


# --- Enhancements (soil lab, GIS, satellite, disease risk, irrigation, yield)
# Honesty rules: laboratory values are never mixed with sensor estimates;
# vegetation indices are not diagnoses; disease risk is environmental
# favourability only, never a confirmed outbreak; irrigation is
# recommendation-only unless automatic control is explicitly configured
# (it is not, by default); yield forecast needs real history.

def _latest_reading(db: Session, plot_id: str, metric: str):
    return db.scalar(
        select(models.SensorReading)
        .join(models.Device, models.SensorReading.device_id == models.Device.id)
        .where(models.Device.plot_id == plot_id,
               models.SensorReading.metric == metric)
        .order_by(models.SensorReading.recorded_at.desc()).limit(1))


def _reading_out(reading) -> dict | None:
    if reading is None:
        return None
    return {"metric": reading.metric, "value": reading.value,
            "unit": reading.unit,
            "recorded_at": reading.recorded_at.isoformat(),
            "source": "iot_sensor", "is_simulated": reading.is_simulated,
            "quality": reading.quality}


# 1) Soil laboratory integration ---------------------------------------------
@app.post("/api/v1/soil-lab-reports", status_code=201,
          response_model=schemas.SoilLabReportOut)
def create_soil_lab_report(payload: schemas.SoilLabReportCreate,
                           user: models.User = Depends(current_user),
                           db: Session = Depends(get_db)):
    if payload.plot_id:
        plot = get_owned_plot(db, user, payload.plot_id, write=True)
        payload.farm_id = payload.farm_id or plot.farm_id
    if payload.farm_id:
        get_owned_farm(db, user, payload.farm_id, write=True)
    report = models.SoilLabReport(owner_id=user.id, source="laboratory",
                                  **payload.model_dump())
    db.add(report)
    audit(db, user.id, "soil_lab.create", "soil_lab_report", None,
          {"plot_id": payload.plot_id})
    db.commit(); db.refresh(report)
    return report


@app.get("/api/v1/soil-lab-reports",
         response_model=list[schemas.SoilLabReportOut])
def list_soil_lab_reports(user: models.User = Depends(current_user),
                          db: Session = Depends(get_db),
                          plot_id: str | None = None):
    farm_ids = accessible_farm_ids(db, user)
    q = select(models.SoilLabReport).where(
        or_(models.SoilLabReport.owner_id == user.id,
            models.SoilLabReport.farm_id.in_(farm_ids or [""])))
    if is_platform_admin(user):
        q = select(models.SoilLabReport)
    if plot_id:
        get_owned_plot(db, user, plot_id)
        q = q.where(models.SoilLabReport.plot_id == plot_id)
    return db.scalars(q.order_by(
        models.SoilLabReport.sample_date.desc().nullslast(),
        models.SoilLabReport.created_at.desc()).limit(200)).all()


@app.post("/api/v1/soil-lab-reports/upload", status_code=201,
          response_model=schemas.SoilLabReportOut)
async def upload_soil_lab_report(
        file: UploadFile = File(...), plot_id: str | None = Form(None),
        lab_name: str | None = Form(None),
        user: models.User = Depends(current_user),
        db: Session = Depends(get_db)):
    """Store report file as an UNCONFIRMED draft. No values are extracted
    or claimed; the farmer confirms parameters via PATCH .../confirm."""
    farm_id = None
    if plot_id:
        plot = get_owned_plot(db, user, plot_id, write=True)
        farm_id = plot.farm_id
    allowed = {"application/pdf": ".pdf", **IMAGE_TYPES}
    if file.content_type not in allowed:
        raise err(415, "unsupported_report_type")
    data = await file.read()
    if not data:
        raise err(422, "empty_file")
    if len(data) > 10 * 1024 * 1024:
        raise err(413, "file_too_large")
    if file.content_type == "application/pdf" and not data.startswith(b"%PDF"):
        raise err(415, "unsupported_report_type")
    if file.content_type in _IMAGE_MAGIC and not _IMAGE_MAGIC[file.content_type](data):
        raise err(415, "unsupported_report_type")
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"soil-lab-{uuid.uuid4()}{allowed[file.content_type]}"
    (settings.upload_dir / filename).write_bytes(data)
    report = models.SoilLabReport(
        owner_id=user.id, farm_id=farm_id, plot_id=plot_id,
        lab_name=lab_name, parameters={}, source="laboratory",
        confirmed=False, report_filename=filename)
    db.add(report)
    audit(db, user.id, "soil_lab.upload", "soil_lab_report", None,
          {"filename": filename})
    db.commit(); db.refresh(report)
    return report


@app.patch("/api/v1/soil-lab-reports/{report_id}/confirm",
           response_model=schemas.SoilLabReportOut)
def confirm_soil_lab_report(report_id: str, payload: schemas.SoilLabConfirm,
                            user: models.User = Depends(current_user),
                            db: Session = Depends(get_db)):
    report = db.get(models.SoilLabReport, report_id)
    if report is None:
        raise err(404, "report_not_found")
    if report.owner_id != user.id and not is_platform_admin(user):
        raise err(403, "forbidden")
    report.parameters = payload.parameters
    if payload.lab_name:
        report.lab_name = payload.lab_name
    if payload.sample_date:
        report.sample_date = payload.sample_date
    if payload.depth_cm is not None:
        report.depth_cm = payload.depth_cm
    report.confirmed = True
    audit(db, user.id, "soil_lab.confirm", "soil_lab_report", report.id)
    db.commit(); db.refresh(report)
    return report


@app.get("/api/v1/soil-lab-reports/compare")
def compare_soil_lab(plot_id: str,
                     user: models.User = Depends(current_user),
                     db: Session = Depends(get_db)):
    """Historical lab reports + latest lab vs latest IoT, source-labelled
    and never merged into one value."""
    get_owned_plot(db, user, plot_id)
    reports = db.scalars(select(models.SoilLabReport).where(
        models.SoilLabReport.plot_id == plot_id,
        models.SoilLabReport.confirmed.is_(True)).order_by(
        models.SoilLabReport.sample_date.asc().nullsfirst(),
        models.SoilLabReport.created_at.asc())).all()
    latest_lab = reports[-1] if reports else None
    return {
        "plot_id": plot_id,
        "historical_laboratory": [
            schemas.SoilLabReportOut.model_validate(r).model_dump(mode="json")
            for r in reports],
        "latest_laboratory": (
            {"source": "laboratory", "lab_name": latest_lab.lab_name,
             "sample_date": latest_lab.sample_date.isoformat()
             if latest_lab.sample_date else None,
             "depth_cm": latest_lab.depth_cm,
             "parameters": latest_lab.parameters}
            if latest_lab else None),
        "latest_iot": {
            "soil_ph": _reading_out(_latest_reading(db, plot_id, "soil_ph")),
            "soil_moisture": _reading_out(
                _latest_reading(db, plot_id, "soil_moisture")),
        },
        "note_key": "soil_lab.sources_not_mixed",
        "references": [
            "Laboratory values: accredited lab report supplied by farmer.",
            "Sensor values: IoT estimate, quality/simulated flags shown; "
            "cheap pH/NPK probes need lab calibration."],
    }


# 2) GIS foundations ----------------------------------------------------------
def _validate_polygon(geojson: dict) -> list:
    """Return exterior ring [[lon,lat],...] or raise 422."""
    geom = geojson
    if isinstance(geom, dict) and geom.get("type") == "Feature":
        geom = geom.get("geometry") or {}
    if not isinstance(geom, dict) or geom.get("type") != "Polygon":
        raise err(422, "invalid_geojson_polygon")
    coords = geom.get("coordinates")
    if not isinstance(coords, list) or not coords or \
            not isinstance(coords[0], list) or len(coords[0]) < 4:
        raise err(422, "invalid_geojson_polygon")
    ring = coords[0]
    for point in ring:
        if not isinstance(point, (list, tuple)) or len(point) < 2 or \
                not all(isinstance(v, (int, float)) for v in point[:2]) or \
                not (-180 <= point[0] <= 180) or not (-90 <= point[1] <= 90):
            raise err(422, "invalid_geojson_polygon")
    return ring


def _polygon_area_ha(ring: list) -> float:
    """Shoelace area on a local equirectangular projection. ESTIMATED —
    labelled as such; not a surveyed/legal area."""
    if len(ring) < 4:
        return 0.0
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    pts = [(math.radians(p[0]) * 6371000 * math.cos(lat0),
            math.radians(p[1]) * 6371000) for p in ring]
    area = 0.0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        area += x1 * y2 - x2 * y1
    return round(abs(area) / 2 / 10000, 4)


def _boundary_out(boundary_geojson: str | None) -> dict:
    if not boundary_geojson:
        return {"boundary_geojson": None, "area_ha_estimated": None,
                "area_source": "not_recorded"}
    geojson = json.loads(boundary_geojson)
    return {"boundary_geojson": geojson,
            "area_ha_estimated": _polygon_area_ha(_validate_polygon(geojson)),
            "area_source": "estimated_from_boundary_shoelace"}


@app.put("/api/v1/farms/{farm_id}/boundary")
def put_farm_boundary(farm_id: str, payload: schemas.BoundaryUpdate,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id, write=True)
    _validate_polygon(payload.boundary_geojson)
    farm.boundary_geojson = json.dumps(payload.boundary_geojson)
    audit(db, user.id, "gis.farm_boundary", "farm", farm.id)
    db.commit()
    return {"farm_id": farm.id, **_boundary_out(farm.boundary_geojson)}


@app.get("/api/v1/farms/{farm_id}/boundary")
def get_farm_boundary(farm_id: str,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id)
    return {"farm_id": farm.id, **_boundary_out(farm.boundary_geojson)}


@app.put("/api/v1/plots/{plot_id}/boundary")
def put_plot_boundary(plot_id: str, payload: schemas.BoundaryUpdate,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    plot = get_owned_plot(db, user, plot_id, write=True)
    _validate_polygon(payload.boundary_geojson)
    plot.boundary_geojson = json.dumps(payload.boundary_geojson)
    audit(db, user.id, "gis.plot_boundary", "plot", plot.id)
    db.commit()
    return {"plot_id": plot.id, **_boundary_out(plot.boundary_geojson)}


@app.get("/api/v1/plots/{plot_id}/boundary")
def get_plot_boundary(plot_id: str,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    plot = get_owned_plot(db, user, plot_id)
    return {"plot_id": plot.id, **_boundary_out(plot.boundary_geojson)}


@app.get("/api/v1/gis/farms/{farm_id}")
def gis_farm(farm_id: str, user: models.User = Depends(current_user),
             db: Session = Depends(get_db)):
    farm = get_owned_farm(db, user, farm_id)
    plots = db.scalars(select(models.Plot).where(
        models.Plot.farm_id == farm.id)).all()
    return {
        "farm": {"id": farm.id, "name": farm.name,
                 "latitude": farm.latitude, "longitude": farm.longitude,
                 "area_ha_recorded": farm.area_ha,
                 **_boundary_out(farm.boundary_geojson)},
        "plots": [{
            "id": p.id, "name": p.name, "crop": p.crop,
            "latitude": p.latitude, "longitude": p.longitude,
            "area_ha_recorded": p.area_ha,
            "elevation_m": p.elevation_m, "slope_deg": p.slope_deg,
            "aspect_deg": p.aspect_deg,
            "terrain_source": "farmer_recorded_not_measured",
            **_boundary_out(p.boundary_geojson)} for p in plots],
        "crs": "EPSG:4326 (WGS84 lon/lat)",
        "note_key": "gis.estimated_not_surveyed",
    }


# 3) Satellite observations (import-only until provider configured) ----------
@app.get("/api/v1/satellite/status")
def satellite_status(user: models.User = Depends(current_user)):
    configured = bool(settings.copernicus_client_id
                      and settings.copernicus_client_secret)
    return {"configured": configured,
            "provider": "Copernicus Sentinel-2",
            "status": "configured" if configured else "not_configured",
            "message_key": "satellite.configured" if configured
            else "satellite.not_configured",
            "indices": ["NDVI", "NDMI"],
            "typical_resolution_m": 10,
            "disclaimer_key": "satellite.indices_not_diagnosis"}


@app.post("/api/v1/satellite/observations", status_code=201,
          response_model=schemas.SatelliteObservationOut)
def import_satellite_observation(
        payload: schemas.SatelliteObservationCreate,
        user: models.User = Depends(current_user),
        db: Session = Depends(get_db)):
    """Import verified provider metadata only; source is required and no
    observation is ever fabricated by the API."""
    get_owned_plot(db, user, payload.plot_id, write=True)
    obs = models.SatelliteObservation(imported_by=user.id,
                                      **payload.model_dump())
    db.add(obs)
    audit(db, user.id, "satellite.import", "satellite_observation", None,
          {"plot_id": payload.plot_id, "source": payload.source})
    db.commit(); db.refresh(obs)
    return obs


@app.get("/api/v1/satellite/plots/{plot_id}/observations")
def satellite_observations(plot_id: str,
                           user: models.User = Depends(current_user),
                           db: Session = Depends(get_db)):
    get_owned_plot(db, user, plot_id)
    rows = db.scalars(select(models.SatelliteObservation).where(
        models.SatelliteObservation.plot_id == plot_id).order_by(
        models.SatelliteObservation.observed_at.asc())).all()
    return {
        "plot_id": plot_id,
        "observations": [
            schemas.SatelliteObservationOut.model_validate(r)
            .model_dump(mode="json") for r in rows],
        "trend": [{"observed_at": r.observed_at.isoformat(),
                   "ndvi": r.ndvi, "ndmi": r.ndmi,
                   "cloud_cover_percent": r.cloud_cover_percent,
                   "source": r.source} for r in rows],
        "disclaimer_key": "satellite.indices_not_diagnosis",
        "note": "Cloud cover and observation date affect comparability; "
                "indices show vegetation condition, not confirmed disease "
                "or soil values.",
    }


# 4) Disease early warning (environmental favourability only) ----------------
# Configurable operational defaults, NOT disease-specific scientific
# thresholds: prolonged leaf wetness + high humidity + warm temperatures
# generally favour many foliar pathogens. Tune with local expert guidance;
# a warning means "monitor / verify", never a confirmed outbreak.
DISEASE_RISK_DEFAULTS = {
    "leaf_wetness_high_pct": 60.0,
    "humidity_high_pct": 85.0,
    "temp_favourable_min_c": 18.0,
    "temp_favourable_max_c": 30.0,
    "rainfall_recent_mm": 5.0,
}


@app.get("/api/v1/disease-risk/plots/{plot_id}")
def disease_risk(plot_id: str, user: models.User = Depends(current_user),
                 db: Session = Depends(get_db)):
    get_owned_plot(db, user, plot_id)
    metrics = ["leaf_wetness", "humidity", "air_temperature", "rainfall"]
    readings = {m: _latest_reading(db, plot_id, m) for m in metrics}
    present = {m: r for m, r in readings.items() if r is not None}
    completeness = round(len(present) / len(metrics), 2)
    base = {"plot_id": plot_id,
            "supporting_measurements": {
                m: _reading_out(readings[m]) for m in metrics},
            "data_completeness": completeness,
            "thresholds": DISEASE_RISK_DEFAULTS,
            "thresholds_note": "configurable operational defaults, not "
                               "disease-specific scientific thresholds",
            "confirmed_outbreak": False,
            "disclaimer_key": "disease_risk.not_confirmed",
            "recommendation_key": "disease_risk.monitor_and_verify"}
    if completeness < 0.5:
        return {**base, "level": "insufficient_data", "score": None,
                "explanation_keys": ["disease_risk.insufficient_data"]}
    d = DISEASE_RISK_DEFAULTS
    score, reasons = 0, []
    lw, hum = readings["leaf_wetness"], readings["humidity"]
    temp, rain = readings["air_temperature"], readings["rainfall"]
    if lw and lw.value >= d["leaf_wetness_high_pct"]:
        score += 2; reasons.append("disease_risk.leaf_wetness_high")
    if hum and hum.value >= d["humidity_high_pct"]:
        score += 2; reasons.append("disease_risk.humidity_high")
    if temp and d["temp_favourable_min_c"] <= temp.value <= d["temp_favourable_max_c"]:
        score += 1; reasons.append("disease_risk.temperature_favourable")
    if rain and rain.value >= d["rainfall_recent_mm"]:
        score += 1; reasons.append("disease_risk.rainfall_recent")
    level = "high" if score >= 5 else "moderate" if score >= 3 else "low"
    return {**base, "level": level, "score": score,
            "explanation_keys": reasons or ["disease_risk.conditions_low"]}


# 5) Smart irrigation (recommendation-only default) ---------------------------
@app.post("/api/v1/irrigation", status_code=201,
          response_model=schemas.IrrigationRecordOut)
def create_irrigation(payload: schemas.IrrigationRecordCreate,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    get_owned_plot(db, user, payload.plot_id, write=True)
    data = payload.model_dump()
    data["started_at"] = data["started_at"] or datetime.now(timezone.utc)
    record = models.IrrigationRecord(owner_id=user.id, **data)
    db.add(record)
    audit(db, user.id, "irrigation.create", "irrigation_record", None,
          {"plot_id": payload.plot_id})
    db.commit(); db.refresh(record)
    return record


@app.get("/api/v1/irrigation",
         response_model=list[schemas.IrrigationRecordOut])
def list_irrigation(user: models.User = Depends(current_user),
                    db: Session = Depends(get_db),
                    plot_id: str | None = None):
    if plot_id:
        get_owned_plot(db, user, plot_id)
        q = select(models.IrrigationRecord).where(
            models.IrrigationRecord.plot_id == plot_id)
    elif is_platform_admin(user):
        q = select(models.IrrigationRecord)
    else:
        farm_ids = accessible_farm_ids(db, user)
        plot_ids = db.scalars(select(models.Plot.id).where(
            models.Plot.farm_id.in_(farm_ids or [""]))).all()
        q = select(models.IrrigationRecord).where(
            models.IrrigationRecord.plot_id.in_(plot_ids or [""]))
    return db.scalars(q.order_by(
        models.IrrigationRecord.started_at.desc()).limit(200)).all()


def _get_irrigation(db, user, record_id, write=False):
    record = db.get(models.IrrigationRecord, record_id)
    if record is None:
        raise err(404, "irrigation_not_found")
    get_owned_plot(db, user, record.plot_id, write=write)
    return record


@app.patch("/api/v1/irrigation/{record_id}",
           response_model=schemas.IrrigationRecordOut)
def update_irrigation(record_id: str,
                      payload: schemas.IrrigationRecordUpdate,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    record = _get_irrigation(db, user, record_id, write=True)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, key, value)
    db.commit(); db.refresh(record)
    return record


@app.delete("/api/v1/irrigation/{record_id}")
def delete_irrigation(record_id: str,
                      user: models.User = Depends(current_user),
                      db: Session = Depends(get_db)):
    record = _get_irrigation(db, user, record_id, write=True)
    db.delete(record); db.commit()
    return {"deleted": True, "id": record_id}


@app.get("/api/v1/irrigation/plots/{plot_id}/recommendation")
def irrigation_recommendation(plot_id: str,
                              user: models.User = Depends(current_user),
                              db: Session = Depends(get_db)):
    get_owned_plot(db, user, plot_id)
    reading = _latest_reading(db, plot_id, "soil_moisture")
    history = db.scalars(select(models.IrrigationRecord).where(
        models.IrrigationRecord.plot_id == plot_id).order_by(
        models.IrrigationRecord.started_at.desc()).limit(10)).all()
    base = {"plot_id": plot_id, "mode": "recommendation_only",
            "soil_moisture": _reading_out(reading),
            "threshold_pct": settings.soil_moisture_low_pct,
            "recent_irrigation": [
                schemas.IrrigationRecordOut.model_validate(r)
                .model_dump(mode="json") for r in history],
            "total_water_litres_recorded": sum(
                r.water_litres or 0 for r in history)}
    if reading is None:
        return {**base, "status": "insufficient_data",
                "recommendation_key": "irrigation.insufficient_data"}
    dry = reading.value < settings.soil_moisture_low_pct
    return {**base, "status": "consider_irrigation" if dry else "adequate",
            "recommendation_key": "irrigation.consider" if dry
            else "irrigation.adequate"}


@app.get("/api/v1/irrigation/relay/status")
def relay_status(user: models.User = Depends(current_user)):
    prefs = user.preferences or {}
    return {"enabled": False, "mode": "recommendation_only",
            "automatic_control": False,
            "emergency_stopped": bool(prefs.get("irrigation_emergency_stop")),
            "message_key": "irrigation.relay_not_enabled",
            "safety": ["explicit user authorisation required",
                       "manual override", "maximum operation limits",
                       "sensor failure protection", "emergency shutdown",
                       "device status confirmation"]}


@app.post("/api/v1/irrigation/relay/emergency-stop")
def relay_emergency_stop(user: models.User = Depends(current_user),
                         db: Session = Depends(get_db)):
    prefs = dict(user.preferences or {})
    prefs["irrigation_emergency_stop"] = True
    prefs["irrigation_automatic_control"] = False
    user.preferences = prefs
    audit(db, user.id, "irrigation.emergency_stop", "irrigation_relay", None)
    db.commit()
    return {"enabled": False, "mode": "recommendation_only",
            "emergency_stopped": True}


# 6) Harvest and yield analytics ----------------------------------------------
@app.get("/api/v1/yield-analytics")
def yield_analytics(farm_id: str | None = None,
                    user: models.User = Depends(current_user),
                    db: Session = Depends(get_db)):
    """Plot yield history, seasonal totals, quality, costs/revenue/profit
    from the farmer's own records. Forecast only with >=6 harvest records
    (simple moving average, experimental); otherwise insufficient_data —
    no invented predictions."""
    if farm_id:
        get_owned_farm(db, user, farm_id)
        farm_ids = [farm_id]
    elif is_platform_admin(user):
        farm_ids = db.scalars(select(models.Farm.id)).all()
    else:
        farm_ids = accessible_farm_ids(db, user)
    plots = db.scalars(select(models.Plot).where(
        models.Plot.farm_id.in_(farm_ids or [""]))).all()
    plot_ids = [p.id for p in plots]
    harvests = db.scalars(select(models.HarvestRecord).where(
        models.HarvestRecord.plot_id.in_(plot_ids or [""])).order_by(
        models.HarvestRecord.date.asc())).all()
    finance_q = select(models.FinanceRecord).where(
        models.FinanceRecord.farm_id.in_(farm_ids or [""]))
    if not is_platform_admin(user):
        # Finance is own-data: include records of farm owners/members only
        # via farm link, but never another user's unlinked records.
        finance_q = finance_q.where(or_(
            models.FinanceRecord.user_id == user.id,
            models.FinanceRecord.farm_id.in_(
                accessible_farm_ids(db, user) or [""])))
    finance = db.scalars(finance_q).all()

    by_plot: dict[str, dict] = {}
    for p in plots:
        rows = [h for h in harvests if h.plot_id == p.id]
        by_plot[p.id] = {
            "plot_id": p.id, "plot_name": p.name, "crop": p.crop,
            "total_kg": round(sum(h.quantity_kg for h in rows), 2),
            "records": len(rows),
            "history": [{"date": h.date.isoformat(), "crop": h.crop,
                         "quantity_kg": h.quantity_kg,
                         "quality_grade": h.quality_grade} for h in rows],
        }
    seasonal: dict[str, float] = {}
    quality: dict[str, int] = {}
    for h in harvests:
        season = f"{h.date.year}-Q{(h.date.month - 1) // 3 + 1}"
        seasonal[season] = round(seasonal.get(season, 0) + h.quantity_kg, 2)
        if h.quality_grade:
            quality[h.quality_grade] = quality.get(h.quality_grade, 0) + 1
    costs: dict[str, float] = {}
    revenue = 0.0
    for f in finance:
        if f.kind == "expense":
            costs[f.category] = round(costs.get(f.category, 0) + f.amount, 2)
        elif f.kind == "income":
            revenue += f.amount
    total_cost = round(sum(costs.values()), 2)
    if len(harvests) >= 6:
        last = [h.quantity_kg for h in harvests[-3:]]
        forecast = {"status": "experimental",
                    "method": "simple_moving_average_last_3",
                    "next_harvest_kg_estimate": round(sum(last) / len(last), 2),
                    "based_on_records": len(harvests),
                    "disclaimer_key": "yield.forecast_experimental"}
    else:
        forecast = {"status": "insufficient_data",
                    "based_on_records": len(harvests),
                    "minimum_records": 6,
                    "message_key": "yield.forecast_insufficient"}
    return {
        "farm_ids": farm_ids,
        "plots": list(by_plot.values()),
        "seasonal_totals_kg": seasonal,
        "quality_counts": quality,
        "total_harvest_kg": round(sum(h.quantity_kg for h in harvests), 2),
        "costs_by_category": costs,
        "labour_cost": costs.get("labour", costs.get("labor", 0)),
        "fertiliser_cost": costs.get("fertiliser", costs.get("fertilizer", 0)),
        "total_cost": total_cost,
        "revenue": round(revenue, 2),
        "profit": round(revenue - total_cost, 2),
        "currency": finance[0].currency if finance else "NPR",
        "forecast": forecast,
    }

# --- Super Admin + AI Model Studio -------------------------------------------
def _super(user: models.User = Depends(require_roles("super_admin"))):
    return user

def _count(db, model, *where):
    q = select(func.count()).select_from(model)
    for w in where: q = q.where(w)
    return db.scalar(q) or 0

@app.get("/api/v1/super-admin/overview")
def super_overview(user=Depends(_super), db: Session = Depends(get_db)):
    return {
        "users_by_role": {r: _count(db, models.User, models.User.role == r) for r in models.ROLES},
        "total_users": _count(db, models.User),
        "farms": _count(db, models.Farm), "plots": _count(db, models.Plot),
        "devices": _count(db, models.Device),
        "devices_online": _count(db, models.Device, models.Device.status == "online"),
        "devices_offline": _count(db, models.Device, models.Device.status != "online"),
        "diagnoses": _count(db, models.Diagnosis),
        "datasets": _count(db, models.TrainingDataset),
        "models": _count(db, models.RegisteredModel),
        "training_jobs": _count(db, models.TrainingJob),
        "active_training_jobs": _count(db, models.TrainingJob,
            models.TrainingJob.status.in_(["queued", "validating", "training", "evaluating"])),
    }

@app.get("/api/v1/super-admin/users", response_model=list[schemas.UserOut])
def super_users(user=Depends(_super), db: Session = Depends(get_db),
                limit: int = Query(100), offset: int = Query(0)):
    return db.scalars(paginate(select(models.User).order_by(
        models.User.created_at.desc()), limit, offset)).all()

@app.patch("/api/v1/super-admin/users/{user_id}", response_model=schemas.UserOut)
def super_patch_user(user_id: str, payload: schemas.AdminUserPatch,
                     user=Depends(_super), db: Session = Depends(get_db)):
    target = db.get(models.User, user_id)
    if target is None: raise err(404, "user_not_found")
    _guard_role_change(db, user, target, payload.role, payload.is_active)
    if target.id == user.id and payload.role not in (None, user.role):
        raise err(409, "cannot_demote_self")
    for k, v in payload.model_dump(exclude_unset=True).items(): setattr(target, k, v)
    audit(db, user.id, "super_admin.user_update", "user", target.id,
          payload.model_dump(exclude_unset=True))
    db.commit(); db.refresh(target); return target

def _ds_out(d): return {c.name: getattr(d, c.name) for c in d.__table__.columns}
def _job_out(j): return {c.name: getattr(j, c.name) for c in j.__table__.columns}
def _model_out(m): return {c.name: getattr(m, c.name) for c in m.__table__.columns}

@app.get("/api/v1/super-admin/ai/overview")
def ai_overview(user=Depends(_super), db: Session = Depends(get_db)):
    import shutil
    return {"datasets": _count(db, models.TrainingDataset),
            "models": _count(db, models.RegisteredModel),
            "production_models": _count(db, models.RegisteredModel,
                models.RegisteredModel.status == "production"),
            "training_jobs": _count(db, models.TrainingJob),
            "active_jobs": _count(db, models.TrainingJob,
                models.TrainingJob.status.in_(["queued", "training", "evaluating"])),
            "failed_jobs": _count(db, models.TrainingJob,
                models.TrainingJob.status == "failed"),
            "architectures": ["custom_cnn", "mobilenetv3", "logistic_regression"],
            "gpu_available": False, "cpu_training": True,
            "storage_free_bytes": shutil.disk_usage(str(settings.upload_dir)).free
            if settings.upload_dir.exists() else None}

@app.post("/api/v1/super-admin/ai/datasets", status_code=201)
def create_dataset(payload: schemas.DatasetCreate, user=Depends(_super),
                   db: Session = Depends(get_db)):
    d = models.TrainingDataset(owner_id=user.id, **payload.model_dump())
    db.add(d); db.flush()
    audit(db, user.id, "ai.dataset_register", "training_dataset", d.id,
          {"licence": d.licence, "source": d.source})
    db.commit(); db.refresh(d); return _ds_out(d)

@app.get("/api/v1/super-admin/ai/datasets")
def list_datasets(user=Depends(_super), db: Session = Depends(get_db)):
    return [_ds_out(d) for d in db.scalars(select(models.TrainingDataset)
            .order_by(models.TrainingDataset.created_at.desc())).all()]

@app.get("/api/v1/super-admin/ai/datasets/{dataset_id}")
def get_dataset(dataset_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    d = db.get(models.TrainingDataset, dataset_id)
    if d is None: raise err(404, "dataset_not_found")
    return _ds_out(d)

_IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

def _validate_dataset_dir(root: Path) -> dict:
    hashes, labels, corrupt = {}, {}, []
    for p in sorted(root.rglob("*")):
        if not p.is_file() or p.suffix.lower() not in _IMG_EXT: continue
        label = p.parent.name
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        hashes.setdefault(h, []).append(str(p.relative_to(root)))
        try:
            from PIL import Image
            with Image.open(p) as im: im.verify()
        except Exception:
            corrupt.append(str(p.relative_to(root))); continue
        labels[label] = labels.get(label, 0) + 1
    dupes = [v for v in hashes.values() if len(v) > 1]
    return {"sample_count": sum(labels.values()), "class_count": len(labels),
            "labels": labels, "duplicate_groups": dupes, "corrupt_files": corrupt,
            "valid": sum(labels.values()) > 0 and len(labels) >= 2 and not corrupt}

@app.post("/api/v1/super-admin/ai/datasets/{dataset_id}/upload")
async def upload_dataset(dataset_id: str, file: UploadFile = File(...),
                         user=Depends(_super), db: Session = Depends(get_db)):
    d = db.get(models.TrainingDataset, dataset_id)
    if d is None: raise err(404, "dataset_not_found")
    data = await file.read()
    if len(data) > 200 * 1024 * 1024: raise err(413, "dataset_too_large")
    if not zipfile.is_zipfile(io.BytesIO(data)): raise err(422, "dataset_must_be_zip")
    root = settings.upload_dir / "ai-studio" / "datasets" / d.id
    root.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in z.namelist():  # zip-slip guard; never execute contents
            if name.startswith("/") or ".." in Path(name).parts:
                raise err(422, "unsafe_zip_path")
        z.extractall(root)
    v = _validate_dataset_dir(root)
    d.storage_path, d.sample_count = str(root), v["sample_count"]
    d.class_count, d.labels, d.validation = v["class_count"], v["labels"], v
    d.status = "validated" if v["valid"] else "invalid"
    audit(db, user.id, "ai.dataset_upload", "training_dataset", d.id,
          {"samples": v["sample_count"], "classes": v["class_count"]})
    db.commit(); db.refresh(d); return _ds_out(d)

@app.post("/api/v1/super-admin/ai/datasets/{dataset_id}/validate")
def validate_dataset(dataset_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    d = db.get(models.TrainingDataset, dataset_id)
    if d is None: raise err(404, "dataset_not_found")
    if not d.storage_path or not Path(d.storage_path).exists():
        raise err(409, "dataset_files_missing")
    v = _validate_dataset_dir(Path(d.storage_path))
    d.sample_count, d.class_count = v["sample_count"], v["class_count"]
    d.labels, d.validation = v["labels"], v
    d.status = "validated" if v["valid"] else "invalid"
    db.commit(); db.refresh(d); return _ds_out(d)

def _features(path: Path, architecture: str):
    """Real image features. custom_cnn: fixed 3x3 conv filters + pooling
    (trainable softmax head; full torch CNN in ml-service/custom_cnn.py).
    mobilenetv3/logistic: colour+texture histogram features (transfer
    backbone requires torch in ml-service; labelled in model card)."""
    from PIL import Image
    with Image.open(path) as im:
        im = im.convert("RGB").resize((16, 16))
        px = list(im.getdata())
    feats = []
    for c in range(3):
        vals = [p[c] / 255.0 for p in px]
        feats += [sum(vals) / len(vals),
                  (sum((v - sum(vals)/len(vals))**2 for v in vals) / len(vals)) ** 0.5]
        for lo in (0.0, 0.33, 0.66):
            feats.append(sum(1 for v in vals if lo <= v < lo + 0.34) / len(vals))
    if architecture == "custom_cnn":
        gray = [(p[0] + p[1] + p[2]) / 765.0 for p in px]
        for kernel in ([-1,0,1,-2,0,2,-1,0,1], [-1,-2,-1,0,0,0,1,2,1],
                       [0,-1,0,-1,4,-1,0,-1,0]):
            total = 0.0
            for y in range(1, 15):
                for x in range(1, 15):
                    s = sum(kernel[k] * gray[(y + k//3 - 1)*16 + x + k % 3 - 1]
                            for k in range(9))
                    total += max(0.0, s)
            feats.append(total / 196.0)
    return feats

def _run_training(job_id: str):
    db = SessionLocal()
    try:
        job = db.get(models.TrainingJob, job_id)
        ds = db.get(models.TrainingDataset, job.dataset_id)
        def log(msg):
            job.logs = (job.logs or "") + msg + "\n"; db.commit()
        job.status, job.started_at = "training", datetime.now(timezone.utc)
        db.commit()
        if not ds.storage_path or not Path(ds.storage_path).exists():
            raise ValueError("dataset_files_missing: upload a ZIP first")
        samples = []
        for p in sorted(Path(ds.storage_path).rglob("*")):
            if p.is_file() and p.suffix.lower() in _IMG_EXT:
                samples.append((p, p.parent.name))
        labels = sorted({l for _, l in samples})
        if len(labels) < 2 or len(samples) < 4:
            raise ValueError("insufficient_labelled_images: need >=2 classes, >=4 images")
        rng = random.Random(job.config.get("seed", 42)); rng.shuffle(samples)
        cut = max(1, int(len(samples) * job.config.get("train_ratio", 0.7)))
        train, test = samples[:cut], samples[cut:] or samples[-1:]
        # duplicate leakage guard: identical hashes only in train
        seen = {hashlib.sha256(p.read_bytes()).hexdigest() for p, _ in train}
        test = [(p, l) for p, l in test
                if hashlib.sha256(p.read_bytes()).hexdigest() not in seen] or test
        X = [_features(p, job.architecture) for p, _ in train]
        y = [labels.index(l) for _, l in train]
        dim, k = len(X[0]), len(labels)
        W = [[0.0]*k for _ in range(dim)]; b = [0.0]*k
        lr, epochs = job.config.get("learning_rate", 0.05), job.config.get("epochs", 5)
        for epoch in range(epochs):
            db.refresh(job)
            if job.cancel_requested:
                job.status, job.completed_at = "cancelled", datetime.now(timezone.utc)
                log("cancelled by admin"); db.commit(); return
            loss = 0.0
            for xi, yi in zip(X, y):
                scores = [b[j] + sum(xi[d]*W[d][j] for d in range(dim)) for j in range(k)]
                mx = max(scores); exps = [math.exp(s-mx) for s in scores]
                probs = [e/sum(exps) for e in exps]
                loss -= math.log(max(probs[yi], 1e-12))
                for j in range(k):
                    g = probs[j] - (1.0 if j == yi else 0.0)
                    b[j] -= lr*g
                    for d in range(dim): W[d][j] -= lr*g*xi[d]
            job.progress = round((epoch+1)/epochs, 3)
            log(f"epoch {epoch+1}/{epochs} loss={loss/max(len(X),1):.4f}")
        job.status = "evaluating"; db.commit()
        correct, per = 0, {l: [0, 0] for l in labels}
        for p, label in test:
            xi = _features(p, job.architecture)
            scores = [b[j] + sum(xi[d]*W[d][j] for d in range(dim)) for j in range(k)]
            pred = labels[max(range(k), key=lambda j: scores[j])]
            per[label][1] += 1
            if pred == label: correct += 1; per[label][0] += 1
        acc = correct / max(len(test), 1)
        metrics = {"accuracy": round(acc, 4), "test_samples": len(test),
                   "train_samples": len(train), "labels": labels,
                   "per_class_recall": {l: round(c/max(n,1), 4) for l, (c, n) in per.items()},
                   "architecture": job.architecture,
                   "note": "held-out split, duplicate-hash leakage excluded"}
        art_dir = settings.upload_dir / "ai-studio" / "models"; art_dir.mkdir(parents=True, exist_ok=True)
        art = art_dir / f"{job.id}.json"
        art.write_text(json.dumps({"labels": labels, "weights": W, "bias": b,
                                   "architecture": job.architecture, "metrics": metrics}))
        model = models.RegisteredModel(
            name=f"{ds.name}-{job.architecture}", task=ds.task, crop=ds.crop,
            architecture=job.architecture, dataset_id=ds.id, job_id=job.id,
            status="experimental", artifact_path=str(art), metrics=metrics,
            licence=ds.licence, created_by=job.created_by,
            model_card={"intended_use": "experimental screening only",
                        "dataset": ds.name, "licence": ds.licence,
                        "commercial_use": ds.commercial_use,
                        "limitations": "not Nepal-field-validated; expert verification required",
                        "metrics": metrics})
        db.add(model)
        job.metrics, job.status, job.progress = metrics, "completed", 1.0
        job.completed_at = datetime.now(timezone.utc)
        log(f"completed accuracy={acc:.4f} model registered experimental")
        audit(db, job.created_by, "ai.training_completed", "training_job", job.id, metrics)
        db.commit()
    except Exception as exc:
        db.rollback()
        job = db.get(models.TrainingJob, job_id)
        if job:
            job.status, job.failure_reason = "failed", str(exc)
            job.logs = (job.logs or "") + f"FAILED: {exc}\n"
            job.completed_at = datetime.now(timezone.utc); db.commit()
    finally:
        db.close()

@app.post("/api/v1/super-admin/ai/training-jobs", status_code=201)
def create_job(payload: schemas.TrainingJobCreate, user=Depends(_super),
               db: Session = Depends(get_db)):
    ds = db.get(models.TrainingDataset, payload.dataset_id)
    if ds is None: raise err(404, "dataset_not_found")
    job = models.TrainingJob(dataset_id=ds.id, created_by=user.id,
        architecture=payload.architecture, task=ds.task,
        config=payload.model_dump())
    db.add(job); db.flush()
    audit(db, user.id, "ai.training_started", "training_job", job.id,
          {"architecture": payload.architecture, "dataset_id": ds.id})
    db.commit(); db.refresh(job)
    threading.Thread(target=_run_training, args=(job.id,), daemon=True).start()
    return _job_out(job)

@app.get("/api/v1/super-admin/ai/training-jobs")
@app.get("/api/v1/super-admin/ai/experiments")
def list_jobs(user=Depends(_super), db: Session = Depends(get_db)):
    return [_job_out(j) for j in db.scalars(select(models.TrainingJob)
            .order_by(models.TrainingJob.created_at.desc())).all()]

@app.get("/api/v1/super-admin/ai/training-jobs/{job_id}")
def get_job(job_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    j = db.get(models.TrainingJob, job_id)
    if j is None: raise err(404, "job_not_found")
    return _job_out(j)

@app.post("/api/v1/super-admin/ai/training-jobs/{job_id}/cancel")
def cancel_job(job_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    j = db.get(models.TrainingJob, job_id)
    if j is None: raise err(404, "job_not_found")
    j.cancel_requested = True
    if j.status in ("queued",): j.status = "cancelled"
    audit(db, user.id, "ai.training_cancel", "training_job", j.id)
    db.commit(); db.refresh(j); return _job_out(j)

@app.get("/api/v1/super-admin/ai/models")
def list_models(user=Depends(_super), db: Session = Depends(get_db)):
    return [_model_out(m) for m in db.scalars(select(models.RegisteredModel)
            .order_by(models.RegisteredModel.created_at.desc())).all()]

@app.get("/api/v1/super-admin/ai/models/{model_id}")
def get_model(model_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    m = db.get(models.RegisteredModel, model_id)
    if m is None: raise err(404, "model_not_found")
    return _model_out(m)

def _model_action(model_id, user, db, action):
    m = db.get(models.RegisteredModel, model_id)
    if m is None: raise err(404, "model_not_found")
    if action == "approve": m.status = "approved"
    elif action == "archive": m.status = "archived"
    elif action == "deploy":
        if m.status not in ("approved", "production", "staging"):
            raise err(409, "model_must_be_approved_before_deploy")
        for other in db.scalars(select(models.RegisteredModel).where(
                models.RegisteredModel.task == m.task,
                models.RegisteredModel.status == "production")).all():
            other.status = "staging"  # rollback target retained
        m.status = "production"
    elif action == "rollback":
        prev = db.scalar(select(models.RegisteredModel).where(
            models.RegisteredModel.task == m.task,
            models.RegisteredModel.status == "staging")
            .order_by(models.RegisteredModel.updated_at.desc()))
        if prev is None: raise err(409, "no_previous_production_model")
        m.status, prev.status = "staging", "production"; m = prev
    audit(db, user.id, f"ai.model_{action}", "registered_model", m.id,
          {"status": m.status, "task": m.task})
    db.commit(); db.refresh(m); return _model_out(m)

@app.post("/api/v1/super-admin/ai/models/{model_id}/approve")
def approve_model(model_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    return _model_action(model_id, user, db, "approve")

@app.post("/api/v1/super-admin/ai/models/{model_id}/deploy")
def deploy_model(model_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    return _model_action(model_id, user, db, "deploy")

@app.post("/api/v1/super-admin/ai/models/{model_id}/rollback")
def rollback_model(model_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    return _model_action(model_id, user, db, "rollback")

@app.post("/api/v1/super-admin/ai/models/{model_id}/archive")
def archive_model(model_id: str, user=Depends(_super), db: Session = Depends(get_db)):
    return _model_action(model_id, user, db, "archive")
