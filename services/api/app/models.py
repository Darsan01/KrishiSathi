"""Database models. UUID string PKs, UTC timestamps, historical records are
append-only (soil assessments, diagnoses, sensor readings are never overwritten).
Demonstration/simulated data is flagged (Device.is_simulated,
SensorReading.is_simulated) and never mixed silently with real measurements."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import (
    JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base

ROLES = (
    "farmer",
    "farm_manager",
    "agricultural_expert",
    "agricultural_administrator",
    "iot_administrator",
    "platform_administrator",
    "super_admin",
)
ADMIN_ROLES = ("agricultural_administrator", "platform_administrator", "super_admin")
ROLE_HIERARCHY = {r:i for i,r in enumerate(ROLES)}  # super_admin highest
LANGUAGES = ("en", "ne", "hi")


def new_uuid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class User(Base, TimestampMixin):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), nullable=False)
    district: Mapped[str | None] = mapped_column(String(100), nullable=True)
    role: Mapped[str] = mapped_column(String(40), default="farmer", index=True, nullable=False)
    language: Mapped[str] = mapped_column(String(5), default="en", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Settings module: theme, units, timezone, notification/privacy/farm
    # preferences etc. Persisted server-side so they sync across web/mobile.
    preferences: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    farms = relationship("Farm", back_populates="owner", cascade="all, delete-orphan")
    farm_memberships = relationship(
        "FarmMember", back_populates="user",
        foreign_keys="FarmMember.user_id", cascade="all, delete-orphan")


class Farm(Base, TimestampMixin):
    __tablename__ = "farms"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    district: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    area_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    # GeoJSON Polygon text (WGS84 lon/lat), farmer-drawn/imported boundary.
    boundary_geojson: Mapped[str | None] = mapped_column(Text, nullable=True)

    owner = relationship("User", back_populates="farms")
    plots = relationship("Plot", back_populates="farm", cascade="all, delete-orphan")
    members = relationship("FarmMember", back_populates="farm",
                           cascade="all, delete-orphan")


class Plot(Base, TimestampMixin):
    __tablename__ = "plots"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    area_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    crop: Mapped[str] = mapped_column(String(50), default="tea", nullable=False)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    elevation_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    slope_deg: Mapped[float | None] = mapped_column(Float, nullable=True)
    aspect_deg: Mapped[float | None] = mapped_column(Float, nullable=True)
    boundary_geojson: Mapped[str | None] = mapped_column(Text, nullable=True)

    farm = relationship("Farm", back_populates="plots")
    devices = relationship("Device", back_populates="plot", cascade="all, delete-orphan")
    soil_samples = relationship("SoilSample", back_populates="plot", cascade="all, delete-orphan")


class Task(Base, TimestampMixin):
    __tablename__ = "tasks"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    farm_id: Mapped[str | None] = mapped_column(ForeignKey("farms.id"), nullable=True)
    plot_id: Mapped[str | None] = mapped_column(ForeignKey("plots.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    priority: Mapped[str] = mapped_column(String(20), default="normal", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True, nullable=False)


class SoilSample(Base, TimestampMixin):
    __tablename__ = "soil_samples"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    plot_id: Mapped[str] = mapped_column(ForeignKey("plots.id"), index=True, nullable=False)
    # laboratory | sensor | farmer_input — provenance is always recorded.
    source: Mapped[str] = mapped_column(String(30), default="farmer_input", nullable=False)
    ph: Mapped[float | None] = mapped_column(Float, nullable=True)
    nitrogen: Mapped[float | None] = mapped_column(Float, nullable=True)
    phosphorus: Mapped[float | None] = mapped_column(Float, nullable=True)
    potassium: Mapped[float | None] = mapped_column(Float, nullable=True)
    organic_matter_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    ec: Mapped[float | None] = mapped_column(Float, nullable=True)
    texture: Mapped[str | None] = mapped_column(String(60), nullable=True)
    sand_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    silt_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    clay_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    depth_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    drainage: Mapped[str | None] = mapped_column(String(30), nullable=True)
    elevation_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    slope_deg: Mapped[float | None] = mapped_column(Float, nullable=True)
    annual_rainfall_mm: Mapped[float | None] = mapped_column(Float, nullable=True)
    mean_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    sampled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    lab_report_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    plot = relationship("Plot", back_populates="soil_samples")
    assessments = relationship(
        "SuitabilityAssessment", back_populates="soil_sample", cascade="all, delete-orphan"
    )


class SuitabilityAssessment(Base):
    """Append-only: a new assessment is a new row; history is never overwritten."""
    __tablename__ = "suitability_assessments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    soil_sample_id: Mapped[str] = mapped_column(
        ForeignKey("soil_samples.id"), index=True, nullable=False
    )
    crop: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    classification: Mapped[str] = mapped_column(String(40), nullable=False)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    favourable: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    limiting: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    missing: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    parameter_scores: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    sources: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    profile_status: Mapped[str] = mapped_column(String(40), default="verified", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    soil_sample = relationship("SoilSample", back_populates="assessments")


class Device(Base, TimestampMixin):
    __tablename__ = "devices"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    plot_id: Mapped[str] = mapped_column(ForeignKey("plots.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    device_type: Mapped[str] = mapped_column(String(60), default="esp32", nullable=False)
    # Only the Argon2id hash of the one-time device secret is stored.
    secret_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="registered", index=True, nullable=False)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    firmware_version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    plot = relationship("Plot", back_populates="devices")
    readings = relationship("SensorReading", back_populates="device", cascade="all, delete-orphan")


class SensorReading(Base):
    __tablename__ = "sensor_readings"
    __table_args__ = (
        UniqueConstraint("device_id", "sequence", "metric", name="uq_reading_device_seq_metric"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True, nullable=False)
    metric: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)
    quality: Mapped[str] = mapped_column(String(20), default="good", nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    device = relationship("Device", back_populates="readings")


class CalibrationRecord(Base, TimestampMixin):
    """Manual sensor calibration against a reference instrument.

    offset = reference_value - measured_value (add offset to future raw
    readings of this metric). Records are append-only history.
    """
    __tablename__ = "calibration_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True, nullable=False)
    metric: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    reference_value: Mapped[float] = mapped_column(Float, nullable=False)
    measured_value: Mapped[float] = mapped_column(Float, nullable=False)
    offset: Mapped[float] = mapped_column(Float, nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    date: Mapped[date] = mapped_column(Date, index=True, nullable=False)


class Diagnosis(Base, TimestampMixin):
    """Leaf image screening record. predicted_label/confidence stay NULL until a
    genuinely trained + evaluated model is connected (status pending_model).
    No fake predictions are ever written here."""
    __tablename__ = "diagnoses"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    plot_id: Mapped[str | None] = mapped_column(ForeignKey("plots.id"), nullable=True)
    image_path: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="pending_model", index=True, nullable=False)
    predicted_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    model_version: Mapped[str | None] = mapped_column(String(100), nullable=True)
    expert_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Phase 5 expert verification: expert's own label, kept separate from the
    # model prediction so the original screening result is never overwritten.
    verified_label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    verified_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FinanceRecord(Base, TimestampMixin):
    """Farmer-entered income/expense record (own data only)."""
    __tablename__ = "finance_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    farm_id: Mapped[str | None] = mapped_column(ForeignKey("farms.id"), index=True, nullable=True)
    kind: Mapped[str] = mapped_column(String(10), index=True, nullable=False)  # income|expense
    category: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="NPR", nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    date: Mapped[date] = mapped_column(Date, index=True, nullable=False)


class HarvestRecord(Base, TimestampMixin):
    """Farmer-entered harvest record (own data only)."""
    __tablename__ = "harvest_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    plot_id: Mapped[str | None] = mapped_column(ForeignKey("plots.id"), index=True, nullable=True)
    crop: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    quantity_kg: Mapped[float] = mapped_column(Float, nullable=False)
    quality_grade: Mapped[str | None] = mapped_column(String(40), nullable=True)
    date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)


class CommunityPost(Base, TimestampMixin):
    __tablename__ = "community_posts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    author_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    likes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class Product(Base, TimestampMixin):
    __tablename__ = "products"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    seller_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(60), default="general", nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="NPR", nullable=False)
    unit: Mapped[str | None] = mapped_column(String(30), nullable=True)
    stock_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ExpertRequest(Base, TimestampMixin):
    __tablename__ = "expert_requests"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    farm_id: Mapped[str | None] = mapped_column(ForeignKey("farms.id"), nullable=True)
    topic: Mapped[str] = mapped_column(String(100), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="open", index=True, nullable=False)
    reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    replied_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Phase 7 expert queue assignment.
    assigned_to: Mapped[str | None] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CommunityComment(Base, TimestampMixin):
    __tablename__ = "community_comments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    post_id: Mapped[str] = mapped_column(ForeignKey("community_posts.id"), index=True, nullable=False)
    author_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)


class CommunityLike(Base):
    __tablename__ = "community_likes"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_like_post_user"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    post_id: Mapped[str] = mapped_column(ForeignKey("community_posts.id"), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Order(Base, TimestampMixin):
    """Marketplace order. Payment is NOT processed here: status stays
    pending_payment until a real payment provider is connected."""
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    items: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    total: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="NPR", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="pending_payment", index=True, nullable=False)


class LearningProgress(Base):
    __tablename__ = "learning_progress"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_learning_user_lesson"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    lesson_id: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class UserSession(Base):
    """Refresh-token session. Only the SHA-256 hash of the refresh token is
    stored, never the token itself. Revoking a row blocks refresh."""
    __tablename__ = "user_sessions"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    refresh_token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_agent: Mapped[str | None] = mapped_column(String(500), nullable=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    title_key: Mapped[str] = mapped_column(String(150), nullable=False)
    body_key: Mapped[str | None] = mapped_column(String(150), nullable=True)
    params: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Translation(Base, TimestampMixin):
    """DB overrides for bundled i18n JSON. Versioned; changes are audit-logged."""
    __tablename__ = "translations"
    __table_args__ = (UniqueConstraint("locale", "key", name="uq_translation_locale_key"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    locale: Mapped[str] = mapped_column(String(5), index=True, nullable=False)
    key: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    updated_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    actor_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    action: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    entity_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ActivityLog(Base):
    """Farmer-facing timeline of their own actions (append-only)."""
    __tablename__ = "activity_logs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    entity_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    summary: Mapped[str | None] = mapped_column(String(500), nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


FARM_MEMBER_ROLES = ("farm_manager", "viewer")


class FarmMember(Base, TimestampMixin):
    """Shared access to a farm granted by its owner.

    role=farm_manager: read/write farm, plots, tasks, soil and sensors.
    role=viewer: read-only. Membership never grants ownership: deleting the
    farm and managing members stay owner-only (platform admin override).
    """
    __tablename__ = "farm_members"
    __table_args__ = (UniqueConstraint("farm_id", "user_id",
                                       name="uq_farm_member_farm_user"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    farm_id: Mapped[str] = mapped_column(ForeignKey("farms.id"), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(30), default="viewer", index=True, nullable=False)
    invited_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    farm = relationship("Farm", back_populates="members")
    user = relationship("User", back_populates="farm_memberships",
                        foreign_keys=[user_id])


class SoilLabReport(Base, TimestampMixin):
    """Laboratory soil report. source is always 'laboratory' and values are
    NEVER mixed with sensor-estimated readings; comparisons label each side.
    Uploaded reports start confirmed=False (extraction is not claimed);
    the farmer confirms/corrects parameters before they are used."""
    __tablename__ = "soil_lab_reports"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    farm_id: Mapped[str | None] = mapped_column(ForeignKey("farms.id"), index=True, nullable=True)
    plot_id: Mapped[str | None] = mapped_column(ForeignKey("plots.id"), index=True, nullable=True)
    lab_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    sample_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)
    depth_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    parameters: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    source: Mapped[str] = mapped_column(String(30), default="laboratory", nullable=False)
    confirmed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    report_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class SatelliteObservation(Base, TimestampMixin):
    """Imported verified satellite metadata (e.g. Copernicus Sentinel-2).
    NDVI/NDMI are vegetation indices, NOT disease or soil diagnoses.
    Rows are only created from provider/imported metadata with a source;
    the API never fabricates observations."""
    __tablename__ = "satellite_observations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    plot_id: Mapped[str] = mapped_column(ForeignKey("plots.id"), index=True, nullable=False)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    source: Mapped[str] = mapped_column(String(200), nullable=False)
    scene_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ndvi: Mapped[float | None] = mapped_column(Float, nullable=True)
    ndmi: Mapped[float | None] = mapped_column(Float, nullable=True)
    cloud_cover_percent: Mapped[float | None] = mapped_column(Float, nullable=True)
    resolution_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    imported_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class IrrigationRecord(Base, TimestampMixin):
    """Farmer-recorded irrigation event. Recommendation-only by default;
    automatic relay control is not enabled by this record."""
    __tablename__ = "irrigation_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    plot_id: Mapped[str] = mapped_column(ForeignKey("plots.id"), index=True, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    duration_minutes: Mapped[float | None] = mapped_column(Float, nullable=True)
    water_litres: Mapped[float | None] = mapped_column(Float, nullable=True)
    method: Mapped[str | None] = mapped_column(String(60), nullable=True)
    source: Mapped[str] = mapped_column(String(30), default="manual", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class TrainingDataset(Base, TimestampMixin):
    __tablename__ = "training_datasets"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    task: Mapped[str] = mapped_column(String(80), default="tea_leaf_disease", index=True, nullable=False)
    crop: Mapped[str | None] = mapped_column(String(80), nullable=True)
    version: Mapped[str] = mapped_column(String(40), default="1.0", nullable=False)
    source: Mapped[str] = mapped_column(String(500), nullable=False)
    licence: Mapped[str] = mapped_column(String(200), nullable=False)
    commercial_use: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    storage_path: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="registered", index=True, nullable=False)
    sample_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    class_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    labels: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    validation: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

class TrainingJob(Base, TimestampMixin):
    __tablename__ = "training_jobs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    dataset_id: Mapped[str] = mapped_column(ForeignKey("training_datasets.id"), index=True, nullable=False)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False)
    architecture: Mapped[str] = mapped_column(String(60), nullable=False)
    task: Mapped[str] = mapped_column(String(80), default="tea_leaf_disease", nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="queued", index=True, nullable=False)
    progress: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    config: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    logs: Mapped[str] = mapped_column(Text, default="", nullable=False)
    failure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    cancel_requested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

class RegisteredModel(Base, TimestampMixin):
    __tablename__ = "registered_models"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    task: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    crop: Mapped[str | None] = mapped_column(String(80), nullable=True)
    architecture: Mapped[str] = mapped_column(String(60), nullable=False)
    version: Mapped[str] = mapped_column(String(40), default="0.1.0", nullable=False)
    dataset_id: Mapped[str | None] = mapped_column(ForeignKey("training_datasets.id"), nullable=True)
    job_id: Mapped[str | None] = mapped_column(ForeignKey("training_jobs.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="experimental", index=True, nullable=False)
    artifact_path: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    model_card: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    licence: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
