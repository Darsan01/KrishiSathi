export type Locale = "en" | "ne" | "hi";
export type Role =
  | "farmer"
  | "farm_manager"
  | "agricultural_expert"
  | "agricultural_administrator"
  | "iot_administrator"
  | "platform_administrator"
  | "super_admin"
  // legacy aliases kept for older payloads
  | "expert" | "agri_admin" | "iot_admin" | "platform_admin";

export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string | null;
  district?: string | null;
  language: Locale;
  role: Role;
  is_active?: boolean;
  totp_enabled?: boolean;
  two_factor_enabled?: boolean;
  preferences?: Record<string, unknown>;
  avatar_url?: string | null;
  avatar_path?: string | null;
  created_at?: string;
}

export interface AuthSession {
  id: string;
  device?: string | null;
  user_agent?: string | null;
  ip_address?: string | null;
  created_at?: string;
  last_seen_at?: string | null;
  expires_at?: string | null;
  is_current?: boolean;
  current?: boolean;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
}

export interface Farm {
  id: string;
  owner_id?: string;
  name: string;
  location?: string | null;
  district?: string | null;
  area_ha?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  elevation_m?: number | null;
  created_at?: string;
}

export type FarmMemberRole = "farm_manager" | "viewer";
export interface FarmMember {
  id: string;
  farm_id?: string;
  user_id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  role: FarmMemberRole | string;
  created_at?: string;
  [key: string]: unknown;
}

export interface Plot {
  id: string;
  farm_id: string;
  name: string;
  area_ha?: number | null;
  crop?: string | null;
  planting_date?: string | null;
  created_at?: string;
}

export type TaskStatus = "pending" | "completed";
export interface Task {
  id: string;
  farm_id?: string | null;
  plot_id?: string | null;
  title: string;
  description?: string | null;
  due_date?: string | null;
  priority?: string;
  status: TaskStatus | string;
  created_at?: string;
}

export interface SoilSample {
  id: string;
  farm_id?: string | null;
  plot_id?: string | null;
  ph?: number | null;
  organic_matter_percent?: number | null;
  nitrogen?: number | null;
  phosphorus?: number | null;
  potassium?: number | null;
  ec?: number | null;
  texture?: string | null;
  drainage?: string | null;
  depth_cm?: number | null;
  elevation_m?: number | null;
  slope_degrees?: number | null;
  annual_rainfall_mm?: number | null;
  mean_temperature_c?: number | null;
  source?: string;
  sampled_at?: string;
  created_at?: string;
}

export type SuitabilityClassification =
  | "suitable"
  | "conditionally_suitable"
  | "unsuitable"
  | "insufficient_data";

export interface SuitabilityAssessment {
  id?: string;
  soil_sample_id?: string;
  crop: string;
  classification: SuitabilityClassification | string;
  score?: number | null;
  confidence?: number | string | null;
  favourable_factors?: string[];
  favorable_factors?: string[];
  limiting_factors?: string[];
  missing_information?: string[];
  recommendations?: string[];
  data_sources?: string[];
  assessed_at?: string;
}

export type Freshness = "live" | "last_known" | "stale" | "offline" | string;
export interface SensorReading {
  metric: string;
  value: number;
  unit: string;
  recorded_at: string;
  freshness: Freshness;
  is_simulated?: boolean;
}

export interface Device {
  id: string;
  farm_id?: string;
  plot_id?: string | null;
  name: string;
  status: string;
  last_seen_at?: string | null;
  is_simulated: boolean;
  readings: SensorReading[];
}

export interface SensorDashboard {
  farm_id?: string;
  devices: Device[];
}

export interface Diagnosis {
  id: string;
  plot_id?: string | null;
  status: string; // e.g. "pending_model" until a validated model is connected
  predicted_label?: string | null;
  confidence?: number | null;
  severity?: string | null;
  message_key?: string;
  image_url?: string | null;
  expert_verified?: boolean;
  verified_by?: string | null;
  created_at?: string;
}

export interface Recommendation {
  id?: string;
  title?: string;
  message?: string;
  message_key?: string;
  why?: string;
  reason?: string;
  priority?: string;
  evidence?: string;
  next_step?: string;
  confidence?: number | string | null;
  created_at?: string;
}

export interface WeatherResponse {
  status: string; // "ok" | "not_configured" | ...
  message_key?: string;
  [key: string]: unknown;
}
export interface ForecastEntry {
  date?: string; datetime?: string; dt_txt?: string;
  temperature_c?: number; temperature?: number; temp_min_c?: number; temp_max_c?: number;
  condition?: string; description?: string; humidity_percent?: number; humidity?: number;
  rain_probability_percent?: number; rain_probability?: number; rainfall_mm?: number;
  [key: string]: unknown;
}
export interface WeatherForecast {
  status: string; message_key?: string; place?: string;
  forecast?: ForecastEntry[]; entries?: ForecastEntry[]; daily?: ForecastEntry[];
  [key: string]: unknown;
}

export interface NotificationItem {
  id: string;
  title?: string;
  message?: string;
  message_key?: string;
  category?: string;
  is_read?: boolean;
  read?: boolean;
  created_at?: string;
}
export interface CommunityPost {
  id: string;
  author_name?: string;
  title?: string;
  body?: string;
  content?: string;
  likes?: number;
  like_count?: number;
  liked?: boolean;
  liked_by_me?: boolean;
  comment_count?: number;
  image_url?: string | null; image_path?: string | null; author_id?: string;
  created_at?: string;
}
export interface CommunityComment {
  id: string;
  post_id?: string;
  author_name?: string;
  body?: string;
  content?: string;
  created_at?: string;
}
export interface Product {
  id: string;
  name: string;
  category?: string;
  price?: number | string;
  description?: string;
  stock?: number | null;
  unit?: string;
  seller_name?: string;
  seller_id?: string;
  owner_id?: string;
  image_url?: string | null; image_path?: string | null;
  created_at?: string;
}
export interface OrderItem {
  product_id: string;
  product_name?: string;
  quantity: number;
  unit_price?: number | string;
  price?: number | string;
}
export interface Order {
  id: string;
  buyer_id?: string;
  seller_id?: string;
  seller_ids?: string[];
  status?: string;
  payment_status?: string;
  total?: number | string;
  total_amount?: number | string;
  items?: OrderItem[];
  created_at?: string;
}
export interface ExpertRequest {
  id: string;
  farm_id?: string | null;
  topic?: string;
  description?: string;
  status?: string;
  reply?: string | null;
  expert_reply?: string | null;
  farmer_name?: string;
  assigned_to?: string | null;
  assigned_expert_id?: string | null;
  assignee_id?: string | null;
  assigned_expert_name?: string | null;
  created_at?: string;
  updated_at?: string;
}
export interface ActivityItem {
  id: string;
  type?: string;
  activity_type?: string;
  description?: string;
  farm_id?: string | null;
  plot_id?: string | null;
  created_at?: string;
}
export interface SearchResultItem {
  id: string;
  type?: string;
  title?: string;
  name?: string;
  description?: string;
  [key: string]: unknown;
}

export interface AssistantCitation {
  title?: string;
  source?: string;
  url?: string;
  snippet?: string;
  [key: string]: unknown;
}
export interface AssistantAnswer {
  status: string;
  answer?: string;
  message_key?: string;
  citations?: AssistantCitation[];
  confidence?: number | string | null;
}
export interface Lesson {
  id: string;
  title: string;
  summary?: string;
  description?: string;
  body?: string;
  content?: string;
  category?: string;
  locale?: string;
  duration_minutes?: number;
  created_at?: string;
}
export interface AdminStats {
  [key: string]: unknown;
}
export interface AuditEntry {
  id: string;
  action?: string;
  entity_type?: string;
  entity_id?: string;
  actor_id?: string;
  user_id?: string;
  summary?: string;
  details?: unknown;
  created_at?: string;
  [key: string]: unknown;
}
export interface TwoFactorSetup {
  secret?: string;
  otpauth_url?: string;
  provisioning_uri?: string;
  status?: string;
  message_key?: string;
}

export interface AnalyticsSummary {
  [key: string]: unknown;
  total_farms?: number; farms?: number; plots?: number;
  diagnoses?: number; total_diagnoses?: number;
  tasks_total?: number; tasks_completed?: number; tasks_pending?: number;
  sensor_readings?: number; devices?: number; orders?: number;
  soil_samples?: number; expert_requests?: number;
  generated_at_utc?: string;
}
export interface LearningProgress {
  completed_lesson_ids: string[];
  completed_count?: number;
  total_count?: number;
  percent?: number;
}

/* ---- Phase 4: disease library, manure tool, alerts, seasonal calendar ---- */
export interface DiseaseEntry {
  id: string;
  name?: string;
  title?: string;
  scientific_name?: string | null;
  pathogen?: string | null;
  category?: string | null;
  severity?: string | null;
  summary?: string | null;
  description?: string | null;
  symptoms?: string | string[] | null;
  causes?: string | string[] | null;
  conditions?: string | string[] | null;
  management?: string | string[] | null;
  treatment?: string | string[] | null;
  prevention?: string | string[] | null;
  affected_crops?: string[] | null;
  image_url?: string | null;
  sources?: string[] | null;
  message_key?: string;
  [key: string]: unknown;
}

export interface ManureCalculateInput {
  area_ha: number;
  crop: string;
  manure_type: string;
  soil_ph?: number;
  organic_matter_percent?: number;
}
export interface ManureCalculateResult {
  status?: string;
  message_key?: string;
  crop?: string;
  manure_type?: string;
  area_ha?: number;
  recommended_kg?: number;
  recommended_tonnes?: number;
  rate_kg_per_ha?: number;
  rate_tonnes_per_ha?: number;
  nitrogen_kg?: number;
  phosphorus_kg?: number;
  potassium_kg?: number;
  recommendations?: string[];
  notes?: string[];
  warnings?: string[];
  sources?: string[];
  [key: string]: unknown;
}

export interface FarmAlert {
  id?: string;
  type?: string;
  category?: string;
  severity?: string;
  title?: string;
  message?: string;
  message_key?: string;
  metric?: string;
  value?: number | string;
  threshold?: number | string;
  created_at?: string;
  [key: string]: unknown;
}
export interface FarmAlertCheck {
  farm_id?: string;
  status?: string;
  message_key?: string;
  alerts: FarmAlert[];
  created_count?: number;
  checked_at?: string;
  [key: string]: unknown;
}

export interface SeasonalEntry {
  id?: string;
  month?: number;
  title?: string;
  activity?: string;
  name?: string;
  description?: string;
  crop?: string;
  category?: string;
  timing?: string;
  notes?: string;
  [key: string]: unknown;
}
export interface SeasonalCalendar {
  month: number;
  entries: SeasonalEntry[];
  message_key?: string;
  [key: string]: unknown;
}

export type SearchType = "all" | "farm" | "plot" | "task" | "diagnosis";

// Phase 5: finance, harvest, soil import
export interface FinanceEntry {
  id: string;
  farm_id?: string | null;
  entry_type?: string; // "income" | "expense"
  type?: string;
  category?: string;
  amount: number;
  currency?: string;
  description?: string | null;
  note?: string | null;
  entry_date?: string | null;
  date?: string | null;
  created_at?: string;
  [key: string]: unknown;
}
export interface FinanceSummary {
  total_income?: number;
  total_expense?: number;
  total_expenses?: number;
  balance?: number;
  currency?: string;
  by_category?: Record<string, number> | { category: string; total: number }[];
  [key: string]: unknown;
}
export interface HarvestEntry {
  id: string;
  farm_id?: string | null;
  plot_id?: string | null;
  crop: string;
  quantity_kg?: number;
  kg?: number;
  quality?: string | null;
  harvest_date?: string | null;
  date?: string | null;
  note?: string | null;
  created_at?: string;
  [key: string]: unknown;
}
export interface HarvestSummary {
  total_kg?: number;
  by_crop?: Record<string, number> | { crop: string; total_kg?: number; kg?: number }[];
  [key: string]: unknown;
}
export interface SoilImportResult {
  imported?: number;
  created?: number;
  failed?: number;
  errors?: (string | { row?: number; message?: string; error?: string })[];
  message_key?: string;
  [key: string]: unknown;
}

export interface TaskRepeatResult {
  created?: Task[] | number;
  tasks?: Task[];
  count?: number;
  created_count?: number;
  message_key?: string;
  [key: string]: unknown;
}
export interface RestoreResult {
  restored?: number | Record<string, number>;
  created?: number | Record<string, number>;
  counts?: Record<string, number>;
  skipped?: number;
  errors?: (string | { message?: string; error?: string })[];
  message_key?: string;
  [key: string]: unknown;
}
export interface DeviceCalibration {
  id: string;
  device_id?: string;
  metric: string;
  offset?: number | null;
  scale?: number | null;
  reference_value?: number | null;
  measured_value?: number | null;
  note?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

/* Advanced agricultural intelligence (all payloads defensive: backend may add fields) */
export interface SoilLabReport {
  id: string; plot_id?: string | null; farm_id?: string | null;
  laboratory_name?: string | null; lab_name?: string | null;
  sampled_at?: string | null; sampling_date?: string | null; sample_date?: string | null;
  depth_cm?: number | null; sampling_depth_cm?: number | null;
  latitude?: number | null; longitude?: number | null;
  ph?: number | null; organic_matter_percent?: number | null;
  nitrogen?: number | null; phosphorus?: number | null; potassium?: number | null;
  ec?: number | null; source?: string | null; measurement_source?: string | null;
  parameters?: Record<string, unknown> | null; notes?: string | null;
  created_at?: string; [key: string]: unknown;
}
export interface SoilLabCompare {
  plot_id?: string; laboratory?: SoilLabReport[] | Record<string, unknown>;
  sensor?: Record<string, unknown> | null; comparisons?: Record<string, unknown>[];
  message_key?: string; [key: string]: unknown;
}
export interface GisSummary {
  farm_id?: string; area_ha?: number | null; boundary?: unknown;
  plots?: Record<string, unknown>[]; elevation_m?: number | null;
  slope_percent?: number | null; aspect?: string | number | null;
  source?: string | null; resolution?: string | null; message_key?: string;
  [key: string]: unknown;
}
export interface SatelliteStatus {
  status?: string; configured?: boolean; provider?: string | null;
  message_key?: string; [key: string]: unknown;
}
export interface SatelliteObservation {
  id: string; plot_id?: string | null; observed_at?: string | null;
  observation_date?: string | null; ndvi?: number | null; ndmi?: number | null;
  cloud_cover_percent?: number | null; cloud_coverage?: number | null;
  source?: string | null; [key: string]: unknown;
}
export interface SatelliteTrend {
  plot_id?: string; observations?: SatelliteObservation[];
  points?: SatelliteObservation[]; trend?: string | null;
  message_key?: string; [key: string]: unknown;
}
export interface DiseaseRisk {
  plot_id?: string; risk_level?: string | null; level?: string | null;
  completeness?: number | null; data_completeness?: number | null;
  explanation?: string | null; explanation_key?: string | null;
  factors?: Record<string, unknown>[] | string[]; conditions?: Record<string, unknown>;
  recommendation?: string | null; recommendation_key?: string | null;
  message_key?: string; [key: string]: unknown;
}
export interface IrrigationRecord {
  id: string; plot_id?: string | null; farm_id?: string | null;
  started_at?: string | null; date?: string | null; duration_minutes?: number | null;
  water_litres?: number | null; water_volume_litres?: number | null;
  method?: string | null; notes?: string | null; created_at?: string;
  [key: string]: unknown;
}
export interface IrrigationRecommendation {
  plot_id?: string; recommendation?: string | null; message_key?: string;
  soil_moisture?: number | null; mode?: string | null; [key: string]: unknown;
}
export interface RelayStatus {
  status?: string | null; state?: string | null; enabled?: boolean;
  mode?: string | null; message_key?: string; [key: string]: unknown;
}
export interface YieldAnalytics {
  farm_id?: string; total_kg?: number | null; total_revenue?: number | null;
  revenue?: number | null; total_cost?: number | null; costs?: number | null;
  profit?: number | null; profitability?: number | null;
  forecast_status?: string | null; forecast?: unknown; message_key?: string;
  by_plot?: Record<string, unknown>[]; by_season?: Record<string, unknown>[];
  [key: string]: unknown;
}

/* Super Admin + AI Model Studio (defensive payloads) */
export interface SuperAdminOverview {
  total_users?: number; users?: number; active_farmers?: number; farmers?: number;
  farm_managers?: number; agricultural_experts?: number; experts?: number;
  agricultural_administrators?: number; iot_administrators?: number;
  platform_administrators?: number; super_admins?: number;
  active_farms?: number; farms?: number; plots?: number; registered_plots?: number;
  devices?: number; registered_devices?: number; online_devices?: number; offline_devices?: number;
  diagnoses?: number; ai_diagnoses?: number; datasets?: number; models?: number;
  training_jobs?: number; active_training_jobs?: number; knowledge_documents?: number;
  health?: Record<string, unknown>; system_health?: Record<string, unknown> | string;
  recent_security_events?: Record<string, unknown>[]; recent_activity?: Record<string, unknown>[];
  counts?: Record<string, number>; by_role?: Record<string, number>;
  [key: string]: unknown;
}
export interface TrainingDataset {
  id: string; name?: string; description?: string | null; domain?: string | null;
  crop?: string | null; task_type?: string | null; version?: string | number | null;
  source?: string | null; source_url?: string | null; doi?: string | null;
  licence?: string | null; license?: string | null; commercial_use?: boolean | null;
  sample_count?: number | null; num_samples?: number | null; class_count?: number | null;
  num_classes?: number | null; labels?: string[] | Record<string, unknown> | null;
  format?: string | null; annotation_status?: string | null; quality?: string | null;
  validation_status?: string | null; status?: string | null; owner?: string | null;
  created_at?: string; validation?: Record<string, unknown> | null;
  [key: string]: unknown;
}
export interface TrainingJob {
  id: string; dataset_id?: string | null; dataset_version?: string | number | null;
  task_type?: string | null; architecture?: string | null; status?: string | null;
  progress?: number | null; current_epoch?: number | null; epochs?: number | null;
  loss?: number | null; training_loss?: number | null;
  metrics?: Record<string, unknown> | null; validation_metrics?: Record<string, unknown> | null;
  hardware?: string | null; worker_status?: string | null; logs?: string | string[] | null;
  failure_reason?: string | null; error?: string | null;
  started_at?: string | null; completed_at?: string | null; created_at?: string;
  config?: Record<string, unknown> | null; [key: string]: unknown;
}
export interface RegisteredModel {
  id: string; name?: string; task_type?: string | null; task?: string | null;
  crop?: string | null; architecture?: string | null; version?: string | number | null;
  dataset_id?: string | null; experiment_id?: string | null; status?: string | null;
  approval_status?: string | null; deployment_status?: string | null;
  licence?: string | null; license?: string | null; metrics?: Record<string, unknown> | null;
  evaluation?: Record<string, unknown> | null; model_card?: Record<string, unknown> | string | null;
  limitations?: string | string[] | null; created_at?: string; [key: string]: unknown;
}
export interface ModelCard {
  model_id?: string; name?: string; intended_use?: string; supported_classes?: string[];
  dataset?: unknown; licence?: string; license?: string; methodology?: string;
  training_methodology?: string; evaluation_methodology?: string;
  metrics?: Record<string, unknown>; geographic_coverage?: string;
  biases?: string | string[]; limitations?: string | string[];
  deployment_status?: string; [key: string]: unknown;
}
