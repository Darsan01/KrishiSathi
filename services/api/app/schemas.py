"""Pydantic request/response schemas (validation at the API boundary)."""
from __future__ import annotations

from datetime import date as date_type, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Role = Literal[
    "farmer", "farm_manager", "agricultural_expert",
    "agricultural_administrator", "iot_administrator", "platform_administrator", "super_admin",
]
Language = Literal["en", "ne", "hi"]


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Auth / users -----------------------------------------------------------
class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    phone: str | None = None
    district: str | None = None
    language: Language = "en"
    # Ignored unless ALLOW_PRIVILEGED_REGISTRATION=true (dev only).
    role: Role = "farmer"

    @field_validator("email")
    @classmethod
    def _email_shape(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("invalid email address")
        return v


class LoginRequest(BaseModel):
    email: str
    totp_code: str | None = None
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class UserOut(ORMModel):
    id: str
    email: str
    phone: str | None
    first_name: str
    last_name: str
    district: str | None
    role: str
    language: str
    is_active: bool
    preferences: dict = {}
    onboarding_completed: bool = False
    avatar_url: str | None = None
    permissions: list[str] = []
    created_at: datetime

    @model_validator(mode="before")
    @classmethod
    def _avatar_from_preferences(cls, data):
        prefs = data.get("preferences") if isinstance(data, dict) else getattr(data, "preferences", None)
        path = (prefs or {}).get("avatar_path") if isinstance(prefs, dict) else None
        role = data.get("role") if isinstance(data, dict) else getattr(data, "role", "farmer")
        perms = _permissions_for(role or "farmer")
        if isinstance(data, dict) and not data.get("permissions"):
            data = {**data, "permissions": perms}
        if path:
            url = f"/api/v1/uploads/{path}"
            if isinstance(data, dict):
                return {**data, "avatar_url": data.get("avatar_url") or url}
            # ORM object: build dict so avatar_url can be injected.
            return {name: getattr(data, name, None) for name in cls.model_fields} | {"avatar_url": url, "permissions": perms}
        if not isinstance(data, dict):
            return {name: getattr(data, name, None) for name in cls.model_fields} | {"permissions": perms}
        return data


def _permissions_for(role: str) -> list[str]:
    base = ["farms:own", "profile:own"]
    extra = {
        "farm_manager": ["farms:assigned"],
        "agricultural_expert": ["expert:queue", "diagnosis:verify"],
        "agricultural_administrator": ["expert:queue", "diagnosis:verify", "admin:read", "knowledge:manage"],
        "iot_administrator": ["iot:manage"],
        "platform_administrator": ["admin:read", "admin:users", "expert:queue", "iot:manage"],
        "super_admin": ["admin:read", "admin:users", "expert:queue", "iot:manage",
                        "super_admin:all", "ai_studio:manage", "models:deploy"],
    }
    return base + extra.get(role, [])


class LanguagePatch(BaseModel):
    language: Language


class ProfilePatch(BaseModel):
    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    phone: str | None = None
    district: str | None = None
    language: Language | None = None
    preferences: dict | None = None
    onboarding_completed: bool | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AdminUserPatch(BaseModel):
    role: Role | None = None
    is_active: bool | None = None


# --- Farms / plots / tasks --------------------------------------------------
class FarmCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    location: str | None = None
    district: str | None = None
    area_ha: float | None = Field(default=None, ge=0)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class FarmUpdate(BaseModel):
    name: str | None = None
    location: str | None = None
    district: str | None = None
    area_ha: float | None = Field(default=None, ge=0)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class FarmOut(ORMModel):
    id: str
    owner_id: str
    # Caller's access to this farm: owner|farm_manager|viewer|platform_administrator
    access_role: str | None = None
    name: str
    location: str | None
    district: str | None
    area_ha: float | None
    latitude: float | None
    longitude: float | None
    created_at: datetime
    updated_at: datetime


class FarmMemberCreate(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    role: Literal["farm_manager", "viewer"] = "viewer"

    @field_validator("email")
    @classmethod
    def _email_shape(cls, v: str) -> str:
        return v.strip().lower()


class FarmMemberOut(BaseModel):
    id: str
    farm_id: str
    user_id: str
    email: str
    first_name: str
    last_name: str
    role: str
    invited_by: str | None = None
    created_at: datetime
    updated_at: datetime


class PlotCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    area_ha: float | None = Field(default=None, ge=0)
    crop: str = "tea"
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    elevation_m: float | None = None
    slope_deg: float | None = Field(default=None, ge=0, le=90)


class PlotUpdate(PlotCreate):
    name: str | None = None  # type: ignore[assignment]


class PlotOut(ORMModel):
    id: str
    farm_id: str
    name: str
    area_ha: float | None
    crop: str
    latitude: float | None
    longitude: float | None
    elevation_m: float | None
    slope_deg: float | None
    created_at: datetime
    updated_at: datetime


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str | None = None
    farm_id: str | None = None
    plot_id: str | None = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "medium", "high"] = "normal"
    status: Literal["pending", "in_progress", "completed", "cancelled"] = "pending"


class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "medium", "high"] | None = None
    status: Literal["pending", "in_progress", "completed", "cancelled"] | None = None


class TaskOut(ORMModel):
    id: str
    owner_id: str
    farm_id: str | None
    plot_id: str | None
    title: str
    description: str | None
    due_at: datetime | None
    priority: str
    status: str
    created_at: datetime
    updated_at: datetime


# --- Soil / suitability -----------------------------------------------------
class SoilSampleCreate(BaseModel):
    plot_id: str
    source: Literal["laboratory", "sensor", "farmer_input"] = "farmer_input"
    ph: float | None = Field(default=None, ge=0, le=14)
    nitrogen: float | None = Field(default=None, ge=0)
    phosphorus: float | None = Field(default=None, ge=0)
    potassium: float | None = Field(default=None, ge=0)
    organic_matter_pct: float | None = Field(default=None, ge=0, le=100)
    ec: float | None = Field(default=None, ge=0)
    texture: str | None = None
    sand_pct: float | None = Field(default=None, ge=0, le=100)
    silt_pct: float | None = Field(default=None, ge=0, le=100)
    clay_pct: float | None = Field(default=None, ge=0, le=100)
    depth_cm: float | None = Field(default=None, ge=0)
    drainage: str | None = None
    elevation_m: float | None = None
    slope_deg: float | None = Field(default=None, ge=0, le=90)
    annual_rainfall_mm: float | None = Field(default=None, ge=0)
    mean_temp_c: float | None = None
    sampled_at: datetime | None = None
    lab_report_url: str | None = None


class SoilSampleOut(ORMModel):
    id: str
    plot_id: str
    source: str
    ph: float | None
    nitrogen: float | None
    phosphorus: float | None
    potassium: float | None
    organic_matter_pct: float | None
    ec: float | None
    texture: str | None
    sand_pct: float | None
    silt_pct: float | None
    clay_pct: float | None
    depth_cm: float | None
    drainage: str | None
    elevation_m: float | None
    slope_deg: float | None
    annual_rainfall_mm: float | None
    mean_temp_c: float | None
    sampled_at: datetime | None
    lab_report_url: str | None
    created_at: datetime
    updated_at: datetime


class AssessRequest(BaseModel):
    crop: str = "tea"


class CompareRequest(BaseModel):
    soil_sample_id: str
    crops: list[str] = Field(min_length=1, max_length=12)


class AssessmentOut(ORMModel):
    id: str
    soil_sample_id: str
    crop: str
    classification: str
    score: float | None
    confidence: float
    favourable: list
    limiting: list
    missing: list
    parameter_scores: dict
    sources: list
    profile_status: str
    created_at: datetime


# --- IoT devices / telemetry ------------------------------------------------
class DeviceCreate(BaseModel):
    plot_id: str
    name: str = Field(min_length=1, max_length=200)
    device_type: str = "esp32"
    firmware_version: str | None = None
    # Development/simulated devices must be declared; data is labelled as such.
    is_simulated: bool = False


class DeviceOut(ORMModel):
    id: str
    plot_id: str
    name: str
    device_type: str
    status: str
    last_seen_at: datetime | None
    firmware_version: str | None
    is_simulated: bool
    created_at: datetime
    updated_at: datetime


class DeviceRegisteredOut(DeviceOut):
    # Returned exactly once at registration; only its hash is stored.
    device_secret: str


class ReadingIn(BaseModel):
    metric: str
    value: float
    unit: str


class TelemetryIn(BaseModel):
    sequence: int = Field(ge=0)
    recorded_at: datetime | None = None
    quality: Literal["good", "suspect", "calibration_due"] = "good"
    readings: list[ReadingIn] = Field(min_length=1, max_length=64)


# --- Diagnoses / community / marketplace / expert / notifications -----------
class DiagnosisOut(ORMModel):
    id: str
    user_id: str
    plot_id: str | None
    image_path: str
    status: str
    predicted_label: str | None
    confidence: float | None
    model_version: str | None
    expert_verified: bool
    verified_label: str | None = None
    verified_by: str | None = None
    verified_at: datetime | None = None
    notification_created: bool | None = None
    created_at: datetime
    updated_at: datetime


class PostCreate(BaseModel):
    title: str | None = None
    body: str = Field(min_length=1, max_length=5000)


class PostOut(ORMModel):
    id: str
    author_id: str
    title: str | None
    body: str
    image_path: str | None
    likes: int
    comment_count: int = 0
    like_count: int = 0
    liked_by_me: bool = False
    created_at: datetime
    updated_at: datetime


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: str = "general"
    description: str | None = None
    price: float = Field(ge=0)
    currency: str = "NPR"
    unit: str | None = None
    stock_quantity: int | None = Field(default=None, ge=0)


class ProductOut(ORMModel):
    id: str
    seller_id: str | None
    name: str
    category: str
    description: str | None
    price: float
    currency: str
    unit: str | None
    stock_quantity: int | None = None
    image_path: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ExpertRequestCreate(BaseModel):
    topic: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=5000)
    farm_id: str | None = None


class ExpertRequestOut(ORMModel):
    id: str
    user_id: str
    farm_id: str | None
    topic: str
    message: str
    image_path: str | None
    status: str
    reply: str | None = None
    replied_by: str | None = None
    replied_at: datetime | None = None
    assigned_to: str | None = None
    assigned_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class NotificationOut(ORMModel):
    id: str
    user_id: str
    title_key: str
    body_key: str | None
    params: dict
    is_read: bool
    created_at: datetime


class TranslationPut(BaseModel):
    value: str = Field(min_length=1, max_length=5000)


# --- Phase 2: assistant / community / orders / expert / 2FA ------------------
class AssistantAsk(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    locale: Language | None = None


class CommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class CommentOut(ORMModel):
    id: str
    post_id: str
    author_id: str
    body: str
    created_at: datetime
    updated_at: datetime


class OrderItemIn(BaseModel):
    product_id: str
    quantity: int = Field(ge=1, le=1000)


class OrderCreate(BaseModel):
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)


class OrderOut(ORMModel):
    id: str
    buyer_id: str
    items: list
    total: float
    currency: str
    status: str
    created_at: datetime
    updated_at: datetime


class ExpertRequestPatch(BaseModel):
    status: Literal["open", "in_progress", "answered", "closed", "cancelled"] | None = None
    reply: str | None = Field(default=None, max_length=5000)


class TotpCode(BaseModel):
    code: str = Field(min_length=6, max_length=8)


class OrderPatch(BaseModel):
    status: Literal["pending_payment", "confirmed", "shipped", "delivered", "cancelled"]


# --- Phase 4: tools / admin role ---------------------------------------------
class ManureCalculateRequest(BaseModel):
    area_ropani: float = Field(gt=0, le=100000)
    rate_kg_per_ropani: float = Field(gt=0, le=100000)
    bags_kg: float | None = Field(default=None, gt=0, le=10000)


class AdminRolePatch(BaseModel):
    role: Role


# --- Phase 5: finance / harvest / diagnosis verification ---------------------
class FinanceRecordCreate(BaseModel):
    farm_id: str | None = None
    kind: Literal["income", "expense"]
    category: str = Field(min_length=1, max_length=80)
    amount: float = Field(gt=0)
    currency: str = Field(default="NPR", min_length=3, max_length=3)
    note: str | None = Field(default=None, max_length=2000)
    date: date_type = Field(default_factory=date_type.today)

    @field_validator("currency")
    @classmethod
    def _currency_upper(cls, v: str) -> str:
        return v.strip().upper()


class FinanceRecordUpdate(BaseModel):
    farm_id: str | None = None
    kind: Literal["income", "expense"] | None = None
    category: str | None = Field(default=None, min_length=1, max_length=80)
    amount: float | None = Field(default=None, gt=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    note: str | None = Field(default=None, max_length=2000)
    date: date_type | None = None

    @field_validator("currency")
    @classmethod
    def _currency_upper(cls, v: str | None) -> str | None:
        return v.strip().upper() if v else v


class FinanceRecordOut(ORMModel):
    id: str
    user_id: str
    farm_id: str | None
    kind: str
    category: str
    amount: float
    currency: str
    note: str | None
    date: date_type
    created_at: datetime
    updated_at: datetime


class HarvestRecordCreate(BaseModel):
    plot_id: str | None = None
    crop: str = Field(min_length=1, max_length=80)
    quantity_kg: float = Field(gt=0)
    quality_grade: str | None = Field(default=None, max_length=40)
    date: date_type = Field(default_factory=date_type.today)
    note: str | None = Field(default=None, max_length=2000)


class HarvestRecordUpdate(BaseModel):
    plot_id: str | None = None
    crop: str | None = Field(default=None, min_length=1, max_length=80)
    quantity_kg: float | None = Field(default=None, gt=0)
    quality_grade: str | None = Field(default=None, max_length=40)
    date: date_type | None = None
    note: str | None = Field(default=None, max_length=2000)


class HarvestRecordOut(ORMModel):
    id: str
    user_id: str
    plot_id: str | None
    crop: str
    quantity_kg: float
    quality_grade: str | None
    date: date_type
    note: str | None
    created_at: datetime
    updated_at: datetime


class DiagnosisVerify(BaseModel):
    expert_verified: bool
    verified_label: str | None = Field(default=None, max_length=100)


# --- Phase 7 -----------------------------------------------------------------
class TaskRepeatRequest(BaseModel):
    interval_days: int = Field(ge=1, le=365)
    occurrences: int = Field(ge=1, le=52)


class CalibrationCreate(BaseModel):
    metric: str = Field(min_length=1, max_length=50)
    reference_value: float
    measured_value: float
    note: str | None = Field(default=None, max_length=2000)
    date: date_type = Field(default_factory=date_type.today)


class CalibrationOut(ORMModel):
    id: str
    device_id: str
    metric: str
    reference_value: float
    measured_value: float
    offset: float
    note: str | None
    date: date_type
    created_at: datetime
    updated_at: datetime


class ExpertAssignRequest(BaseModel):
    expert_id: str | None = None


# --- Enhancements: soil lab / GIS / satellite / irrigation ------------------
class SoilLabReportCreate(BaseModel):
    farm_id: str | None = None
    plot_id: str | None = None
    lab_name: str | None = Field(default=None, max_length=200)
    sample_date: date_type | None = None
    depth_cm: float | None = Field(default=None, ge=0, le=500)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    parameters: dict = Field(default_factory=dict)
    confirmed: bool = True  # manual entry = farmer-confirmed values
    notes: str | None = Field(default=None, max_length=2000)


class SoilLabConfirm(BaseModel):
    parameters: dict = Field(default_factory=dict)
    lab_name: str | None = Field(default=None, max_length=200)
    sample_date: date_type | None = None
    depth_cm: float | None = Field(default=None, ge=0, le=500)


class SoilLabReportOut(ORMModel):
    id: str
    owner_id: str
    farm_id: str | None
    plot_id: str | None
    lab_name: str | None
    sample_date: date_type | None
    depth_cm: float | None
    latitude: float | None
    longitude: float | None
    parameters: dict
    source: str
    confirmed: bool
    report_filename: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


class BoundaryUpdate(BaseModel):
    boundary_geojson: dict  # GeoJSON Polygon or Feature wrapping one


class SatelliteObservationCreate(BaseModel):
    plot_id: str
    observed_at: datetime
    source: str = Field(min_length=1, max_length=200)
    scene_id: str | None = Field(default=None, max_length=200)
    ndvi: float | None = Field(default=None, ge=-1, le=1)
    ndmi: float | None = Field(default=None, ge=-1, le=1)
    cloud_cover_percent: float | None = Field(default=None, ge=0, le=100)
    resolution_m: float | None = Field(default=None, gt=0, le=10000)


class SatelliteObservationOut(ORMModel):
    id: str
    plot_id: str
    observed_at: datetime
    source: str
    scene_id: str | None
    ndvi: float | None
    ndmi: float | None
    cloud_cover_percent: float | None
    resolution_m: float | None
    created_at: datetime
    updated_at: datetime


class IrrigationRecordCreate(BaseModel):
    plot_id: str
    started_at: datetime | None = None
    duration_minutes: float | None = Field(default=None, ge=0, le=10080)
    water_litres: float | None = Field(default=None, ge=0)
    method: str | None = Field(default=None, max_length=60)
    source: Literal["manual", "scheduled"] = "manual"
    notes: str | None = Field(default=None, max_length=2000)


class IrrigationRecordUpdate(BaseModel):
    started_at: datetime | None = None
    duration_minutes: float | None = Field(default=None, ge=0, le=10080)
    water_litres: float | None = Field(default=None, ge=0)
    method: str | None = Field(default=None, max_length=60)
    notes: str | None = Field(default=None, max_length=2000)


class IrrigationRecordOut(ORMModel):
    id: str
    owner_id: str
    plot_id: str
    started_at: datetime
    duration_minutes: float | None
    water_litres: float | None
    method: str | None
    source: str
    notes: str | None
    created_at: datetime
    updated_at: datetime


# --- Super Admin / AI Studio -------------------------------------------------
class DatasetCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    task: str = "tea_leaf_disease"
    crop: str | None = "tea"
    version: str = "1.0"
    source: str = Field(min_length=1, max_length=500)
    licence: str = Field(min_length=1, max_length=200)
    commercial_use: bool = False

class TrainingJobCreate(BaseModel):
    dataset_id: str
    architecture: Literal["custom_cnn", "mobilenetv3", "logistic_regression"] = "custom_cnn"
    epochs: int = Field(default=5, ge=1, le=200)
    seed: int = 42
    train_ratio: float = Field(default=0.7, gt=0.1, lt=0.95)
    learning_rate: float = Field(default=0.05, gt=0, le=1)
