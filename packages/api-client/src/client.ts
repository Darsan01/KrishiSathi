import type {
  AuthResponse,
  Diagnosis,
  Farm,
  Locale,
  Plot,
  Recommendation,
  SensorDashboard,
  SoilSample,
  SuitabilityAssessment,
  Task,
  User,
  WeatherResponse, WeatherForecast,
  NotificationItem,
  CommunityPost,
  Product,
  ExpertRequest,
  ActivityItem,
  SearchResultItem,
  AssistantAnswer,
  Lesson,
  CommunityComment,
  Order,
  AdminStats,
  AuditEntry,
  TwoFactorSetup,
  AnalyticsSummary,
  LearningProgress,
  AuthSession,
  DiseaseEntry,
  ManureCalculateInput,
  ManureCalculateResult,
  FarmAlertCheck,
  SeasonalCalendar,
  FinanceEntry,
  FinanceSummary,
  HarvestEntry,
  HarvestSummary,
  SoilImportResult,
  SearchType,
  Role,
  TaskRepeatResult,
  RestoreResult,
  DeviceCalibration,
  FarmMember,
  FarmMemberRole, SoilLabReport, SoilLabCompare, GisSummary, SatelliteStatus,
  SatelliteObservation, SatelliteTrend, DiseaseRisk, IrrigationRecord,
  IrrigationRecommendation, RelayStatus, YieldAnalytics,
  SuperAdminOverview, TrainingDataset, TrainingJob, RegisteredModel, ModelCard,
} from "@chiya/shared-types";

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  getToken?: () => string | null | undefined | Promise<string | null | undefined>;
}

export interface RegisterInput {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone?: string;
  district?: string;
  language: Locale;
}

type Json = Record<string, unknown>;

export class ApiClient {
  private baseUrl: string;
  private getToken?: ApiClientOptions["getToken"];

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.getToken = options.getToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = this.getToken ? await this.getToken() : null;
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    const headers: Record<string, string> = {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/v1${path}`, { ...init, headers });
    } catch (err) {
      throw new ApiError(0, err instanceof Error ? err.message : "network_error");
    }
    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
    if (!response.ok) {
      const detail =
        body && typeof body === "object" && "detail" in body
          ? String((body as Json).detail)
          : `http_${response.status}`;
      throw new ApiError(response.status, detail, body);
    }
    return body as T;
  }

  private post<T>(path: string, data?: unknown) {
    return this.request<T>(path, { method: "POST", body: data === undefined ? undefined : JSON.stringify(data) });
  }
  private patch<T>(path: string, data: unknown) {
    return this.request<T>(path, { method: "PATCH", body: JSON.stringify(data) });
  }
  private del<T>(path: string) {
    return this.request<T>(path, { method: "DELETE" });
  }
  private put<T>(path: string, data: unknown) {
    return this.request<T>(path, { method: "PUT", body: JSON.stringify(data) });
  }
  /** Backend list endpoints may return a bare array or a wrapped object. */
  private async list<T>(path: string, keys: string[] = []): Promise<T[]> {
    const data = await this.request<unknown>(path);
    if (Array.isArray(data)) return data as T[];
    if (data && typeof data === "object") {
      const obj = data as Record<string, unknown>;
      for (const key of [...keys, "items", "results", "data"]) {
        if (Array.isArray(obj[key])) return obj[key] as T[];
      }
    }
    return [];
  }
  /** Generic escape hatch for contract endpoints without a typed wrapper yet. */
  raw<T>(path: string, init?: RequestInit) { return this.request<T>(path, init); }
  /** Authenticated binary download (CSV/PDF reports). */
  async downloadBlob(path: string): Promise<Blob> {
    const token = this.getToken ? await this.getToken() : null;
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/v1${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch (err) {
      throw new ApiError(0, err instanceof Error ? err.message : "network_error");
    }
    if (!response.ok) throw new ApiError(response.status, `http_${response.status}`);
    return response.blob();
  }

  // Auth
  register(input: RegisterInput) { return this.post<AuthResponse>("/auth/register", input); }
  login(email: string, password: string, totpCode?: string) {
    return this.post<AuthResponse>("/auth/login",
      { email, password, ...(totpCode ? { totp_code: totpCode } : {}) });
  }
  changePassword(currentPassword: string, newPassword: string) {
    return this.post<{ status: string; message_key?: string }>("/auth/change-password",
      { current_password: currentPassword, new_password: newPassword });
  }
  setup2fa() { return this.post<TwoFactorSetup>("/auth/2fa/setup", {}); }
  verify2fa(code: string) {
    return this.post<{ status: string; message_key?: string }>("/auth/2fa/verify", { code });
  }
  disable2fa(code: string) {
    return this.post<{ status: string; message_key?: string }>("/auth/2fa/disable", { code });
  }
  me() { return this.request<User>("/auth/me"); }
  /** Resolve an uploaded-file path/URL returned by the backend to a display URL. */
  uploadUrl(path?: string | null): string | null {
    if (!path) return null;
    if (/^https?:\/\//.test(path) || path.startsWith("blob:") || path.startsWith("data:")) return path;
    const clean = path.replace(/^\/+/, "").replace(/^api\/v1\//, "");
    return clean.startsWith("uploads/")
      ? `${this.baseUrl}/${clean}` : `${this.baseUrl}/uploads/${clean}`;
  }
  private uploadImage<T>(path: string, file: File) {
    const form = new FormData();
    form.append("image", file);
    form.append("file", file);
    return this.request<T>(path, { method: "POST", body: form });
  }
  uploadAvatar(file: File) { return this.uploadImage<User>("/auth/me/avatar", file); }
  uploadPostImage(postId: string, file: File) {
    return this.uploadImage<CommunityPost>(`/community/posts/${postId}/image`, file);
  }
  uploadProductImage(productId: string, file: File) {
    return this.uploadImage<Product>(`/products/${productId}/image`, file);
  }
  updateMe(data: Partial<Pick<User, "first_name" | "last_name" | "phone" | "district" | "language" | "preferences">>) {
    return this.patch<User>("/auth/me", data);
  }

  // Farms & plots
  listFarms() { return this.request<Farm[]>("/farms"); }
  createFarm(data: Partial<Farm>) { return this.post<Farm>("/farms", data); }
  async listFarmMembers(farmId: string): Promise<FarmMember[]> {
    const data = await this.request<FarmMember[] | { members?: FarmMember[]; items?: FarmMember[] }>(
      `/farms/${encodeURIComponent(farmId)}/members`);
    return Array.isArray(data) ? data : data.members ?? data.items ?? [];
  }
  addFarmMember(farmId: string, email: string, role: FarmMemberRole) {
    return this.post<FarmMember>(`/farms/${encodeURIComponent(farmId)}/members`, { email, role });
  }
  removeFarmMember(farmId: string, memberId: string) {
    return this.del<unknown>(
      `/farms/${encodeURIComponent(farmId)}/members/${encodeURIComponent(memberId)}`);
  }
  listPlots(farmId: string) { return this.request<Plot[]>(`/farms/${farmId}/plots`); }
  createPlot(farmId: string, data: Partial<Plot>) { return this.post<Plot>(`/farms/${farmId}/plots`, data); }

  // Tasks
  listTasks() { return this.request<Task[]>("/tasks"); }
  createTask(data: Partial<Task>) { return this.post<Task>("/tasks", data); }
  updateTask(id: string, data: Partial<Task>) { return this.patch<Task>(`/tasks/${id}`, data); }
  async repeatTask(id: string, intervalDays: number, occurrences: number): Promise<TaskRepeatResult> {
    const data = await this.post<TaskRepeatResult | Task[]>(`/tasks/${id}/repeat`,
      { interval_days: intervalDays, occurrences });
    if (Array.isArray(data)) return { tasks: data, created_count: data.length };
    const tasks = data.tasks ?? (Array.isArray(data.created) ? data.created : undefined);
    return { ...data, tasks,
      created_count: data.created_count ?? data.count
        ?? (typeof data.created === "number" ? data.created : tasks?.length) };
  }
  downloadTasksIcs() { return this.downloadBlob("/export/tasks.ics"); }

  // Soil & suitability
  createSoilSample(data: Partial<SoilSample>) { return this.post<SoilSample>("/soil-samples", data); }
  assessSoil(sampleId: string, crop: string) {
    return this.post<SuitabilityAssessment>(`/soil-samples/${sampleId}/assess`, { crop });
  }
  async compareCrops(soilSampleId: string, crops: string[]): Promise<SuitabilityAssessment[]> {
    // Backend wraps results: { soil_sample_id, results: [...] }
    const data = await this.post<SuitabilityAssessment[] | { results?: SuitabilityAssessment[] }>(
      "/suitability/compare", { soil_sample_id: soilSampleId, crops });
    return Array.isArray(data) ? data : data.results ?? [];
  }

  // IoT
  sensorDashboard(farmId: string) {
    return this.request<SensorDashboard>(`/farms/${farmId}/sensor-dashboard`);
  }
  listCalibrations(deviceId: string) {
    return this.list<DeviceCalibration>(
      `/iot/devices/${encodeURIComponent(deviceId)}/calibrations`, ["calibrations"]);
  }
  createCalibration(deviceId: string, data: {
    metric: string; offset?: number; scale?: number; note?: string;
  }) {
    // Backend stores reference/measured and computes offset = reference - measured.
    return this.post<DeviceCalibration>(
      `/iot/devices/${encodeURIComponent(deviceId)}/calibrations`, {
        metric: data.metric,
        reference_value: data.offset ?? 0,
        measured_value: 0,
        note: [data.note, data.scale !== undefined ? `scale=${data.scale}` : ""]
          .filter(Boolean).join(" ") || undefined,
      });
  }

  // Diagnoses (multipart: image file/blob + optional plot_id)
  createDiagnosis(image: Blob, plotId?: string) {
    const form = new FormData();
    form.append("image", image);
    if (plotId) form.append("plot_id", plotId);
    return this.request<Diagnosis>("/diagnoses", { method: "POST", body: form });
  }
  createDiagnosisForm(form: FormData) {
    return this.request<Diagnosis>("/diagnoses", { method: "POST", body: form });
  }
  listDiagnoses() { return this.request<Diagnosis[]>("/diagnoses"); }

  // i18n / weather / recommendations
  async getTranslations(locale: Locale): Promise<Record<string, string>> {
    // Backend wraps translations: { locale, translations: {...} }
    const data = await this.request<{ translations?: Record<string, string> } & Record<string, unknown>>(
      `/i18n/${locale}`);
    return data.translations ?? (data as Record<string, string>);
  }
  weather(latitude: number, longitude: number) {
    return this.request<WeatherResponse>(`/weather?latitude=${latitude}&longitude=${longitude}`);
  }
  async weatherForecast(latitude: number, longitude: number): Promise<WeatherForecast> {
    const data = await this.request<WeatherForecast>(
      `/weather/forecast?latitude=${latitude}&longitude=${longitude}`);
    const raw = data.forecast ?? data.entries ?? data.daily ?? [];
    return { ...data, forecast: Array.isArray(raw) ? raw : [] };
  }
  async recommendations(farmId: string): Promise<Recommendation[]> {
    // Backend wraps recommendations: { farm_id, recommendations: [...] }
    const data = await this.request<Recommendation[] | { recommendations?: Recommendation[] }>(
      `/farms/${farmId}/recommendations`);
    return Array.isArray(data) ? data : data.recommendations ?? [];
  }
  // Account / farms / tasks management
  deleteAccount() { return this.del<unknown>("/auth/me"); }
  updateFarm(id: string, data: Partial<Farm>) { return this.patch<Farm>(`/farms/${id}`, data); }
  deleteFarm(id: string) { return this.del<unknown>(`/farms/${id}`); }
  deleteTask(id: string) { return this.del<unknown>(`/tasks/${id}`); }
  listSoilSamples() { return this.request<SoilSample[]>("/soil-samples"); }

  // Search, activity, export
  async search(query: string, type: SearchType = "all"): Promise<SearchResultItem[]> {
    // Backend groups results: { query, farms: [], plots: [], tasks: [], diagnoses: [] }
    // Optional type filter is sent as ?type= (omitted for "all").
    type Grouped = Record<string, Array<Record<string, unknown>>>;
    const backendType = ({farm:"farms",plot:"plots",task:"tasks",diagnosis:"diagnoses"} as Record<string,string>)[type] ?? type;
    const typeParam = type && type !== "all" ? `&type=${encodeURIComponent(backendType)}` : "";
    const data = await this.request<SearchResultItem[] | Grouped>(
      `/search?q=${encodeURIComponent(query)}${typeParam}`);
    if (Array.isArray(data)) return data;
    const groups: [string, string][] = [
      ["farms", "farm"], ["plots", "plot"], ["tasks", "task"], ["diagnoses", "diagnosis"],
      ["diseases", "disease"], ["products", "product"], ["lessons", "lesson"],
      ["posts", "post"], ["results", type !== "all" ? type : "result"],
    ];
    return groups.flatMap(([key, type]) =>
      (data[key] ?? []).map((item) => ({
        ...item,
        id: String(item.id),
        title: String(item.name ?? item.title ?? item.predicted_label ?? item.body ?? item.description ?? item.status ?? type),
        type: typeof item.type === "string" ? item.type : type,
        description: typeof item.location === "string" ? item.location : undefined,
      })));
  }
  async activity(): Promise<ActivityItem[]> {
    // Backend fields are action/summary; UI expects type/description.
    const rows = await this.request<Array<Record<string, unknown>>>("/activity");
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      ...row,
      id: String(row.id),
      type: typeof row.action === "string" ? row.action : undefined,
      description: typeof row.summary === "string" ? row.summary : undefined,
      created_at: typeof row.created_at === "string" ? row.created_at : undefined,
    }));
  }
  exportMyData() { return this.request<Record<string, unknown>>("/export/my-data"); }

  // Notifications
  listNotifications() { return this.request<NotificationItem[]>("/notifications"); }
  markNotificationRead(id: string) {
    return this.patch<NotificationItem>(`/notifications/${id}`, { is_read: true });
  }

  // Community, marketplace, expert support
  listCommunityPosts() { return this.request<CommunityPost[]>("/community"); }
  createCommunityPost(data: Partial<CommunityPost>) {
    return this.post<CommunityPost>("/community", data);
  }
  listProducts() { return this.request<Product[]>("/products"); }
  createProduct(data: Partial<Product>) { return this.post<Product>("/products", data); }
  listExpertRequests() { return this.request<ExpertRequest[]>("/expert-requests"); }
  createExpertRequest(data: Partial<ExpertRequest>) {
    return this.post<ExpertRequest>("/expert-requests", data);
  }
  updateExpertRequest(id: string, data: { status?: string; reply?: string }) {
    return this.patch<ExpertRequest>(`/expert-requests/${id}`, data);
  }
  expertQueue() {
    return this.list<ExpertRequest>("/expert-requests/queue", ["queue", "requests"]);
  }
  assignExpertRequest(id: string, assigneeId?: string) {
    return this.patch<ExpertRequest>(`/expert-requests/${id}/assign`,
      assigneeId ? { expert_id: assigneeId, assigned_expert_id: assigneeId } : {});
  }

  // Community comments & likes
  listComments(postId: string) {
    return this.list<CommunityComment>(`/community/posts/${postId}/comments`, ["comments"]);
  }
  createComment(postId: string, body: string) {
    return this.post<CommunityComment>(`/community/posts/${postId}/comments`, { body });
  }
  likePost(postId: string) {
    return this.post<{ liked: boolean; like_count: number }>(
      `/community/posts/${postId}/like`, {});
  }

  // Marketplace orders (payment pending until a provider is connected)
  createOrder(items: { product_id: string; quantity: number }[]) {
    return this.post<Order>("/orders", { items });
  }
  listOrders() { return this.list<Order>("/orders", ["orders"]); }

  // AI assistant (cited answers; backend reports not-configured honestly)
  async askAssistant(question: string, locale: Locale): Promise<AssistantAnswer> {
    const data = await this.post<AssistantAnswer>("/assistant/ask", { question, locale });
    const citations = (data.citations ?? []).map((c) =>
      typeof c === "string" ? { title: c } : c);
    return { ...data, citations };
  }

  // Learning
  listLessons() { return this.list<Lesson>("/learning/lessons", ["lessons"]); }
  getLesson(id: string) { return this.request<Lesson>(`/learning/lessons/${id}`); }

  // Analytics & reports
  analyticsSummary() { return this.request<AnalyticsSummary>("/analytics/summary"); }
  downloadReport(format: "csv" | "pdf") {
    return this.downloadBlob(`/export/report.${format}`);
  }

  // Learning progress
  completeLesson(id: string) {
    return this.post<Record<string, unknown>>(`/learning/lessons/${id}/complete`, {});
  }
  async learningProgress(): Promise<LearningProgress> {
    const data = await this.request<Record<string, unknown>>("/learning/progress");
    const ids = data.completed_lesson_ids ?? data.completed_ids ?? data.completed ?? [];
    return {
      completed_lesson_ids: Array.isArray(ids) ? ids.map(String) : [],
      completed_count: typeof data.completed_count === "number" ? data.completed_count : undefined,
      total_count: typeof data.total_count === "number" ? data.total_count : undefined,
      percent: typeof data.percent === "number" ? data.percent
        : typeof data.progress_percent === "number" ? data.progress_percent : undefined,
    };
  }

  // Order status (seller/admin)
  updateOrderStatus(id: string, status: string) {
    return this.patch<Order>(`/orders/${id}`, { status });
  }

  // Sessions
  listSessions() { return this.list<AuthSession>("/auth/sessions", ["sessions"]); }
  revokeSession(id: string) { return this.del<unknown>(`/auth/sessions/${id}`); }

  // Disease library
  listDiseases() {
    return this.list<DiseaseEntry>("/disease-library", ["diseases", "library", "entries"]);
  }
  getDisease(id: string) {
    return this.request<DiseaseEntry>(`/disease-library/${encodeURIComponent(id)}`);
  }

  // Manure calculator (estimate only; backend states its assumptions)
  async calculateManure(input: ManureCalculateInput) {
    // UI fields: area_ha=area in ropani, crop=rate kg/ropani, manure_type=bag kg.
    const data = await this.post<Record<string, unknown>>("/tools/manure-calculate", {
      area_ropani: input.area_ha,
      rate_kg_per_ropani: Number(input.crop),
      bags_kg: Number(input.manure_type) || undefined,
    });
    return { ...data, recommended_kg: data.total_kg,
      recommended_tonnes: typeof data.total_kg === "number" ? data.total_kg / 1000 : undefined,
    } as ManureCalculateResult;
  }

  // Farm sensor alerts
  async checkFarmAlerts(farmId: string): Promise<FarmAlertCheck> {
    const data = await this.post<Record<string, unknown>>(`/farms/${farmId}/alerts/check`, {});
    const raw = data.alerts ?? data.items ?? data.results ?? data.created ?? [];
    return {
      ...data,
      farm_id: typeof data.farm_id === "string" ? data.farm_id : farmId,
      alerts: Array.isArray(raw) ? (raw as FarmAlertCheck["alerts"]) : [],
      created_count: typeof data.created_count === "number" ? data.created_count
        : typeof data.count === "number" ? data.count : undefined,
    };
  }

  // Seasonal calendar
  async seasonalCalendar(month: number): Promise<SeasonalCalendar> {
    const data = await this.request<Record<string, unknown> | unknown[]>(
      `/calendar/seasonal?month=${month}`);
    if (Array.isArray(data)) return { month, entries: data as SeasonalCalendar["entries"] };
    const raw = data.entries ?? data.items ?? data.activities ?? data.results ?? [];
    return {
      ...data,
      month: typeof data.month === "number" ? data.month : month,
      entries: Array.isArray(raw) ? (raw as SeasonalCalendar["entries"]) : [],
    };
  }

  // Test notification (creates an in-app notification for the current user)
  testNotification() {
    return this.post<Record<string, unknown>>("/notifications/test", {});
  }

  // Finance
  async listFinance() {
    const rows = await this.list<Record<string, unknown>>("/finance", ["entries", "finance"]);
    return rows.map((r) => ({ ...r, entry_type: r.kind ?? r.entry_type,
      description: r.note ?? r.description, entry_date: r.date ?? r.entry_date })) as FinanceEntry[];
  }
  createFinance(data: Partial<FinanceEntry>) {
    const d = data as Record<string, unknown>;
    return this.post<FinanceEntry>("/finance", { kind: d.entry_type ?? d.kind,
      category: d.category, amount: d.amount, currency: d.currency ?? "NPR",
      note: d.description ?? d.note, date: d.entry_date ?? d.date, farm_id: d.farm_id });
  }
  deleteFinance(id: string) { return this.del<unknown>(`/finance/${id}`); }
  financeSummary() { return this.request<FinanceSummary>("/finance/summary"); }

  // Harvest
  async listHarvest() {
    const rows = await this.list<Record<string, unknown>>("/harvest", ["entries", "harvest", "harvests"]);
    return rows.map((r) => ({ ...r, harvest_date: r.date ?? r.harvest_date,
      quality: r.quality_grade ?? r.quality })) as HarvestEntry[];
  }
  createHarvest(data: Partial<HarvestEntry>) {
    const d = data as Record<string, unknown>;
    return this.post<HarvestEntry>("/harvest", { crop: d.crop, quantity_kg: d.quantity_kg,
      quality_grade: d.quality ?? d.quality_grade, date: d.harvest_date ?? d.date,
      plot_id: d.plot_id, note: d.note });
  }
  deleteHarvest(id: string) { return this.del<unknown>(`/harvest/${id}`); }
  harvestSummary() { return this.request<HarvestSummary>("/harvest/summary"); }

  // Expert verification of a scan
  verifyDiagnosis(id: string) {
    return this.patch<Diagnosis>(`/diagnoses/${id}/verify`, { expert_verified: true });
  }

  // Soil CSV import (multipart)
  importSoilCsv(file: File) {
    const form = new FormData();
    form.append("file", file);
    return this.request<SoilImportResult>("/soil-samples/import-csv", { method: "POST", body: form });
  }

  // Full account backup download / restore
  downloadBackup() { return this.downloadBlob("/export/backup.json"); }
  restoreBackup(file: File) {
    const form = new FormData();
    form.append("file", file);
    form.append("backup", file);
    return this.request<RestoreResult>("/export/restore", { method: "POST", body: form });
  }

  // Advanced agricultural intelligence
  listSoilLabReports(plotId?: string) {
    return this.list<SoilLabReport>(`/soil-lab-reports${plotId ? `?plot_id=${plotId}` : ""}`,
      ["reports", "items", "results"]);
  }
  createSoilLabReport(data: Record<string, unknown>) {
    return this.post<SoilLabReport>("/soil-lab-reports", data);
  }
  deleteSoilLabReport(id: string) { return this.del<unknown>(`/soil-lab-reports/${id}`); }
  soilLabCompare(plotId: string) {
    return this.request<SoilLabCompare>(`/soil-lab-reports/compare?plot_id=${plotId}`);
  }
  uploadSoilLabReport(file: File, plotId?: string) {
    const form = new FormData(); form.append("file", file);
    if (plotId) form.append("plot_id", plotId);
    return this.request<SoilLabReport>("/soil-lab-reports/upload", { method: "POST", body: form });
  }
  saveFarmBoundary(farmId: string, geojson: unknown) {
    return this.post<GisSummary>(`/farms/${farmId}/boundary`, { geojson, boundary: geojson });
  }
  savePlotBoundary(plotId: string, geojson: unknown) {
    return this.post<GisSummary>(`/plots/${plotId}/boundary`, { geojson, boundary: geojson });
  }
  gisFarm(farmId: string) { return this.request<GisSummary>(`/gis/farms/${farmId}`); }
  satelliteStatus() { return this.request<SatelliteStatus>("/satellite/status"); }
  listSatelliteObservations(plotId?: string) {
    return this.list<SatelliteObservation>(
      `/satellite/observations${plotId ? `?plot_id=${plotId}` : ""}`,
      ["observations", "items", "results"]);
  }
  satelliteTrend(plotId: string) {
    return this.request<SatelliteTrend>(`/satellite/trend?plot_id=${plotId}`);
  }
  importSatelliteObservation(data: Record<string, unknown>) {
    return this.post<SatelliteObservation>("/satellite/observations/import", data);
  }
  diseaseRisk(plotId: string) {
    return this.request<DiseaseRisk>(`/disease-risk/plots/${plotId}`);
  }
  listIrrigationRecords(plotId?: string) {
    return this.list<IrrigationRecord>(
      `/irrigation/records${plotId ? `?plot_id=${plotId}` : ""}`,
      ["records", "items", "results"]);
  }
  createIrrigationRecord(data: Record<string, unknown>) {
    return this.post<IrrigationRecord>("/irrigation/records", data);
  }
  irrigationRecommendation(plotId: string) {
    return this.request<IrrigationRecommendation>(`/irrigation/recommendation?plot_id=${plotId}`);
  }
  relayStatus(plotId?: string) {
    return this.request<RelayStatus>(`/irrigation/relay/status${plotId ? `?plot_id=${plotId}` : ""}`);
  }
  relayEmergencyStop(plotId?: string) {
    return this.post<RelayStatus>("/irrigation/relay/emergency-stop", { plot_id: plotId });
  }
  yieldAnalytics(farmId?: string) {
    return this.request<YieldAnalytics>(`/yield-analytics${farmId ? `?farm_id=${farmId}` : ""}`);
  }

  // Super Admin (backend enforces super_admin; platform admin is denied)
  superAdminOverview() { return this.request<SuperAdminOverview>("/super-admin/overview"); }
  superAdminUsers() { return this.list<User>("/super-admin/users", ["users", "items", "results"]); }
  superAdminUpdateUserRole(userId: string, role: Role) {
    return this.patch<User>(`/super-admin/users/${userId}/role`, { role });
  }
  superAdminSetUserActive(userId: string, isActive: boolean) {
    return this.patch<User>(`/super-admin/users/${userId}`, { is_active: isActive, active: isActive });
  }
  superAdminAiOverview() {
    return this.request<Record<string, unknown>>("/super-admin/ai/overview");
  }
  listTrainingDatasets() {
    return this.list<TrainingDataset>("/super-admin/ai/datasets", ["datasets", "items", "results"]);
  }
  createTrainingDataset(data: Record<string, unknown>) {
    return this.post<TrainingDataset>("/super-admin/ai/datasets", data);
  }
  uploadTrainingDataset(file: File, data: Record<string, string> = {}) {
    const form = new FormData(); form.append("file", file);
    Object.entries(data).forEach(([k, v]) => { if (v) form.append(k, v); });
    return this.request<TrainingDataset>("/super-admin/ai/datasets/upload", { method: "POST", body: form });
  }
  validateTrainingDataset(id: string) {
    return this.post<Record<string, unknown>>(`/super-admin/ai/datasets/${id}/validate`, {});
  }
  listTrainingJobs() {
    return this.list<TrainingJob>("/super-admin/ai/training-jobs", ["jobs", "training_jobs", "items", "results"]);
  }
  createTrainingJob(data: Record<string, unknown>) {
    return this.post<TrainingJob>("/super-admin/ai/training-jobs", data);
  }
  getTrainingJob(id: string) {
    return this.request<TrainingJob>(`/super-admin/ai/training-jobs/${id}`);
  }
  cancelTrainingJob(id: string) {
    return this.post<TrainingJob>(`/super-admin/ai/training-jobs/${id}/cancel`, {});
  }
  retryTrainingJob(id: string) {
    return this.post<TrainingJob>(`/super-admin/ai/training-jobs/${id}/retry`, {});
  }
  listRegisteredModels() {
    return this.list<RegisteredModel>("/super-admin/ai/models", ["models", "items", "results"]);
  }
  getRegisteredModel(id: string) {
    return this.request<RegisteredModel>(`/super-admin/ai/models/${id}`);
  }
  approveModel(id: string) {
    return this.post<RegisteredModel>(`/super-admin/ai/models/${id}/approve`, {});
  }
  rejectModel(id: string) {
    return this.post<RegisteredModel>(`/super-admin/ai/models/${id}/reject`, {});
  }
  deployModel(id: string, environment = "staging") {
    return this.post<RegisteredModel>(`/super-admin/ai/models/${id}/deploy`, { environment, target: environment });
  }
  rollbackModel(id: string) {
    return this.post<RegisteredModel>(`/super-admin/ai/models/${id}/rollback`, {});
  }
  archiveModel(id: string) {
    return this.post<RegisteredModel>(`/super-admin/ai/models/${id}/archive`, {});
  }
  modelCard(id: string) {
    return this.request<ModelCard>(`/super-admin/ai/models/${id}/model-card`);
  }

  // Admin
  adminStats() { return this.request<AdminStats>("/admin/stats"); }
  adminUsers() { return this.list<User>("/admin/users", ["users"]); }
  adminAudit() { return this.list<AuditEntry>("/admin/audit", ["audit", "entries", "logs"]); }
  downloadAuditCsv() { return this.downloadBlob("/admin/audit/export.csv"); }
  downloadVerifiedDiagnosesCsv() {
    return this.downloadBlob("/admin/diagnoses/verified-export.csv");
  }
  updateUserRole(userId: string, role: Role) {
    return this.patch<User>(`/admin/users/${userId}/role`, { role });
  }
  setTranslation(locale: Locale, key: string, value: string) {
    return this.put<{ locale: string; key: string; value: string; version?: number }>(
      `/admin/translations/${locale}/${encodeURIComponent(key)}`, { value });
  }
}

export function createApiClient(options: ApiClientOptions) {
  return new ApiClient(options);
}
