"""Explicit local-development seed. Run:  python -m app.seed

Creates ONE clearly-labelled demo farmer with a farm, plot, tasks and a
SIMULATED device (is_simulated=True), plus one local user per role
(farm_manager member of the demo farm, agricultural_expert,
agricultural_administrator, iot_administrator, platform_administrator)
so every role can be reviewed locally. Local-only credentials, documented
in README. Idempotent: re-running does not duplicate accounts.
Never run against production data; change/remove these accounts to deploy.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from . import models
from .database import Base, SessionLocal, engine
from .security import hash_password, hash_secret

DEMO_EMAIL = "demo@chiyasathi.local"
DEMO_PASSWORD = "Demo1234!"  # local development only
SIMULATED_DEVICE_SECRET = "simulated-device-secret-local-only"
ADMIN_EMAIL = "admin@chiyasathi.local"
ADMIN_PASSWORD = "Admin1234!"  # local-only seed credential, documented in README
ROLE_PASSWORD = "Role1234!"  # local-only, for the per-role review accounts
# email -> (role, first_name). Demo farmer + platform admin keep their
# existing passwords above; these four share ROLE_PASSWORD (local only).
SUPER_EMAIL = "superadmin@chiyasathi.local"
SUPER_PASSWORD = "Super1234!"  # LOCAL REVIEW ONLY; production uses bootstrap_super_admin
ROLE_USERS = {
    "manager@chiyasathi.local": ("farm_manager", "Manager"),
    "expert@chiyasathi.local": ("agricultural_expert", "Expert"),
    "agriadmin@chiyasathi.local": ("agricultural_administrator", "Agri Admin"),
    "iotadmin@chiyasathi.local": ("iot_administrator", "IoT Admin"),
}


def _demo_soil_and_readings(db, plot, device) -> None:
    """Clearly-labelled simulated demo data so the dashboard is alive on first login."""
    now = datetime.now(timezone.utc)
    if db.scalar(select(models.SoilSample).where(models.SoilSample.plot_id == plot.id)) is None:
        db.add(models.SoilSample(
            plot_id=plot.id, source="laboratory", ph=4.9, organic_matter_pct=3.2,
            nitrogen=0.18, phosphorus=12.0, potassium=140.0, ec=0.42,
            texture="clay loam", depth_cm=120, drainage="good",
            elevation_m=1200, slope_deg=8, annual_rainfall_mm=1800,
            mean_temp_c=20.0, sampled_at=now))
    latest = db.scalar(select(models.SensorReading)
                       .where(models.SensorReading.device_id == device.id)
                       .order_by(models.SensorReading.recorded_at.desc()))
    latest_at = latest.recorded_at if latest else None
    if latest_at is not None and latest_at.tzinfo is None:
        latest_at = latest_at.replace(tzinfo=timezone.utc)
    if latest_at is None or (now - latest_at).total_seconds() > 15 * 60:
        seq = int(now.timestamp())
        readings = [
            ("soil_moisture", 34.8, "%"), ("soil_temperature", 21.9, "C"),
            ("soil_ph", 4.91, "pH"), ("ec", 0.42, "mS/cm"),
            ("air_temperature", 24.0, "C"), ("humidity", 74.0, "%"),
            ("rainfall", 0.0, "mm"), ("leaf_wetness", 34.7, "%"),
        ]
        db.add_all([models.SensorReading(
            device_id=device.id, metric=m, value=v, unit=u, recorded_at=now,
            sequence=seq, quality="simulated", is_simulated=True)
            for m, v, u in readings])
        device.last_seen_at = now
        device.status = "online"


def _ensure_demo_data(db, user) -> None:
    farm = db.scalar(select(models.Farm).where(models.Farm.owner_id == user.id))
    if farm is None:
        return
    plot = db.scalar(select(models.Plot).where(models.Plot.farm_id == farm.id))
    if plot is None:
        return
    device = db.scalar(select(models.Device).where(models.Device.plot_id == plot.id))
    if device is None:
        return
    _demo_soil_and_readings(db, plot, device)
    db.commit()


def _ensure_admin(db) -> None:
    """Idempotent local-only platform admin (existing DBs too)."""
    admin = db.scalar(select(models.User).where(models.User.email == ADMIN_EMAIL))
    if admin is None:
        db.add(models.User(
            email=ADMIN_EMAIL, password_hash=hash_password(ADMIN_PASSWORD),
            first_name="Admin", last_name="Chiya Sathi", district="Ilam",
            role="platform_administrator", language="en", is_active=True,
            preferences={"demo_account": True}, onboarding_completed=True))
        db.commit()
        print(f"Seeded local admin: {ADMIN_EMAIL} / {ADMIN_PASSWORD} (local only)")


def _ensure_super_admin(db) -> None:
    """Local-only demo super admin, separate from production bootstrap."""
    if db.scalar(select(models.User).where(models.User.email == SUPER_EMAIL)) is None:
        db.add(models.User(email=SUPER_EMAIL, password_hash=hash_password(SUPER_PASSWORD),
            first_name="Super", last_name="Admin", district="Ilam", role="super_admin",
            language="en", is_active=True, preferences={"demo_account": True},
            onboarding_completed=True)); db.commit()
        print(f"Seeded local super_admin: {SUPER_EMAIL} / {SUPER_PASSWORD} (local only)")


def _ensure_role_users(db) -> dict:
    """Idempotent: one local review user per non-demo role."""
    users = {}
    for email, (role, first_name) in ROLE_USERS.items():
        user = db.scalar(select(models.User).where(models.User.email == email))
        if user is None:
            user = models.User(
                email=email, password_hash=hash_password(ROLE_PASSWORD),
                first_name=first_name, last_name="Chiya Sathi", district="Ilam",
                role=role, language="en", is_active=True,
                preferences={"demo_account": True}, onboarding_completed=True)
            db.add(user); db.flush()
            print(f"Seeded local {role}: {email} / {ROLE_PASSWORD} (local only)")
        users[email] = user
    db.commit()
    return users


def _ensure_manager_membership(db, demo_user, manager) -> None:
    """manager@ is a farm_manager member of the demo farm (idempotent)."""
    farm = db.scalar(select(models.Farm).where(models.Farm.owner_id == demo_user.id))
    if farm is None or manager is None:
        return
    member = db.scalar(select(models.FarmMember).where(
        models.FarmMember.farm_id == farm.id,
        models.FarmMember.user_id == manager.id))
    if member is None:
        db.add(models.FarmMember(farm_id=farm.id, user_id=manager.id,
                                 role="farm_manager", invited_by=demo_user.id))
        db.commit()
        print(f"Seeded farm_manager membership: {manager.email} -> {farm.name}")


def seed() -> dict:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        user = db.scalar(select(models.User).where(models.User.email == DEMO_EMAIL))
        _ensure_admin(db)
        _ensure_super_admin(db)
        role_users = _ensure_role_users(db)
        if user is not None:
            _ensure_demo_data(db, user)
            _ensure_manager_membership(
                db, user, role_users.get("manager@chiyasathi.local"))
            print(f"Demo user already exists: {DEMO_EMAIL} (demo soil/sensor data refreshed)")
            return {"created": False, "email": DEMO_EMAIL}
        user = models.User(
            email=DEMO_EMAIL, phone="+977-9800000000",
            password_hash=hash_password(DEMO_PASSWORD),
            first_name="Demo", last_name="Farmer", district="Ilam",
            role="farmer", language="en", is_active=True,
            preferences={"theme": "system", "units": "metric",
                         "timezone": "Asia/Kathmandu", "demo_account": True},
            onboarding_completed=True,
        )
        db.add(user); db.flush()
        farm = models.Farm(owner_id=user.id, name="Demo Ilam Tea Farm (simulated)",
                           location="Ilam, Koshi Province", district="Ilam",
                           area_ha=2.5, latitude=26.9086, longitude=87.9264)
        db.add(farm); db.flush()
        plot = models.Plot(farm_id=farm.id, name="Plot A", area_ha=1.2, crop="tea",
                           latitude=26.9086, longitude=87.9264,
                           elevation_m=1200, slope_deg=8)
        db.add(plot); db.flush()
        now = datetime.now(timezone.utc)
        db.add_all([
            models.Task(owner_id=user.id, farm_id=farm.id, plot_id=plot.id,
                        title="Inspect Plot A leaves (demo)", priority="high",
                        status="pending", due_at=now + timedelta(days=1)),
            models.Task(owner_id=user.id, farm_id=farm.id, plot_id=plot.id,
                        title="Record soil sample (demo)", priority="normal",
                        status="pending", due_at=now + timedelta(days=3)),
        ])
        device = models.Device(
            plot_id=plot.id, name="Simulated ESP32 Node (development)",
            device_type="esp32_simulator", firmware_version="simulator-0.1.0",
            is_simulated=True, status="registered",
            secret_hash=hash_secret(SIMULATED_DEVICE_SECRET))
        db.add(device); db.flush()
        _demo_soil_and_readings(db, plot, device)
        db.add(models.ActivityLog(user_id=user.id, action="demo_seed_created",
                                  entity_type="user", entity_id=user.id,
                                  summary="Local demo account seeded"))
        db.commit()
        _ensure_manager_membership(
            db, user, role_users.get("manager@chiyasathi.local"))
        print("Seeded local demo account")
        print(f"  email:    {DEMO_EMAIL}")
        print(f"  password: {DEMO_PASSWORD}  (local only)")
        print(f"  farm_id:  {farm.id}")
        print(f"  plot_id:  {plot.id}")
        print(f"  simulated device_id: {device.id}")
        print(f"  simulated device secret: {SIMULATED_DEVICE_SECRET}")
        return {"created": True, "email": DEMO_EMAIL, "farm_id": farm.id,
                "plot_id": plot.id, "device_id": device.id}
    finally:
        db.close()


if __name__ == "__main__":
    seed()
