"use client";

/**
 * Chiya Sathi web dashboard (local-first development build).
 * - All user-facing strings come from @chiya/i18n via t(); no hardcoded UI text.
 * - Auth token is kept in sessionStorage for local development only.
 *   In production this must move to httpOnly, Secure, SameSite cookies issued
 *   by the backend; never store tokens in localStorage.
 * - Simulated sensor data is always labelled; no fake AI/weather results.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createTranslator, isLocale, locales, type Locale } from "@chiya/i18n";
import { ApiClient, ApiError } from "@chiya/api-client";
import type {
  ActivityItem, CommunityPost, Device, Diagnosis, ExpertRequest, Farm,
  NotificationItem, Plot, Product, Recommendation, SearchResultItem,
  SuitabilityAssessment, Task, User, WeatherResponse, WeatherForecast,
  AssistantAnswer, Lesson, CommunityComment, Order, AdminStats, AuditEntry,
  AnalyticsSummary, LearningProgress, AuthSession,
  DiseaseEntry, ManureCalculateResult, FarmAlertCheck, SeasonalCalendar,
  FinanceEntry, FinanceSummary, HarvestEntry, HarvestSummary, SoilImportResult,
  SearchType, Role, DeviceCalibration, FarmMember, FarmMemberRole,
} from "@chiya/shared-types";
import { AdvancedSection } from "./advanced";
import { SuperAdminSection } from "./super-admin";
import {
  validateEmail, validatePassword, validatePh, validateRequired,
} from "@chiya/shared-validation";

type Section =
  | "dashboard" | "farms" | "scan" | "sensors" | "soil" | "tasks" | "weather"
  | "expert" | "community" | "marketplace" | "learning" | "analytics"
  | "notifications" | "activity" | "search" | "assistant" | "settings" | "admin"
  | "diseases" | "calendar" | "tools" | "finance" | "harvest" | "advanced" | "superadmin";

interface Prefs {
  theme: "system" | "light" | "dark";
  fontScale: string;
  reducedMotion: boolean;
  highContrast: boolean;
  units: string;
  timezone: string;
  defaultFarmId: string;
  notifySoil: boolean;
  notifyWeather: boolean;
  notifyTasks: boolean;
  notifyExpert: boolean;
  dataSharing: boolean;
  expertAccess: boolean;
}
const defaultPrefs: Prefs = {
  theme: "system", fontScale: "1", reducedMotion: false, highContrast: false,
  units: "metric", timezone: "Asia/Kathmandu", defaultFarmId: "",
  notifySoil: true, notifyWeather: true, notifyTasks: true, notifyExpert: true,
  dataSharing: false, expertAccess: false,
};
interface PendingTask { localId: string; title: string; priority: string; due_date?: string; farm_id?: string }

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const CROPS = ["tea", "cardamom", "coffee", "ginger", "maize", "rice", "vegetables"];
const METRIC_KEYS: Record<string, string> = {
  soil_moisture: "sensor.soil_moisture", soil_temperature: "sensor.soil_temperature",
  soil_ph: "sensor.soil_ph", ph: "sensor.soil_ph", ec: "sensor.ec",
  nitrogen: "sensor.nitrogen", phosphorus: "sensor.phosphorus", potassium: "sensor.potassium",
  air_temperature: "sensor.air_temperature", temperature: "sensor.air_temperature",
  humidity: "sensor.humidity", rainfall: "sensor.rainfall", leaf_wetness: "sensor.leaf_wetness",
  battery: "sensor.battery", light: "sensor.light", light_intensity: "sensor.light",
  pressure: "sensor.pressure", wind_speed: "sensor.wind_speed",
  salinity: "sensor.salinity", water_tank: "sensor.water_tank",
};
const NAV: { id: Section; key: string; icon: string }[] = [
  { id: "dashboard", key: "nav.dashboard", icon: "⌂" },
  { id: "farms", key: "nav.farms", icon: "🗺" },
  { id: "scan", key: "nav.scan", icon: "📷" },
  { id: "sensors", key: "nav.sensors", icon: "📡" },
  { id: "soil", key: "nav.soil", icon: "🧪" },
  { id: "tasks", key: "nav.tasks", icon: "📅" },
  { id: "weather", key: "nav.weather", icon: "🌦" },
  { id: "assistant", key: "nav.assistant", icon: "✨" },
  { id: "expert", key: "nav.expert", icon: "👩‍🌾" },
  { id: "community", key: "nav.community", icon: "👥" },
  { id: "marketplace", key: "nav.marketplace", icon: "🛒" },
  { id: "learning", key: "nav.learning", icon: "📚" },
  { id: "diseases", key: "nav.diseases", icon: "🦠" },
  { id: "calendar", key: "nav.calendar", icon: "🗓" },
  { id: "tools", key: "nav.tools", icon: "🧮" },
  { id: "finance", key: "nav.finance", icon: "💰" },
  { id: "harvest", key: "nav.harvest", icon: "🌾" },
  { id: "analytics", key: "nav.analytics", icon: "📊" },
  { id: "advanced", key: "nav.advanced", icon: "🛰" },
  { id: "notifications", key: "nav.notifications", icon: "🔔" },
  { id: "activity", key: "nav.activity", icon: "🕘" },
  { id: "settings", key: "nav.settings", icon: "⚙" },
  { id: "admin", key: "nav.admin", icon: "🛡" },
  { id: "superadmin", key: "nav.super_admin", icon: "👑" },
];
const ADMIN_ROLES = ["platform_administrator", "agricultural_administrator", "platform_admin", "agri_admin"];
const EXPERT_ROLES = ["agricultural_expert", "expert", ...ADMIN_ROLES];
const ALL_SECTIONS = NAV.map((n) => n.id).filter((x) => x !== "superadmin");
const SUPER_ADMIN_SECTIONS: Section[] = [...ALL_SECTIONS, "superadmin"];
const ROLE_SECTIONS: Record<string, Section[]> = {
  super_admin: SUPER_ADMIN_SECTIONS,
  farmer: ALL_SECTIONS.filter((x) => x !== "admin"),
  farm_manager: ALL_SECTIONS.filter((x) => x !== "admin"),
  agricultural_expert: ["dashboard", "farms", "scan", "soil", "weather", "assistant",
    "expert", "community", "learning", "diseases", "calendar", "advanced", "notifications",
    "activity", "settings"],
  expert: ["dashboard", "farms", "scan", "soil", "weather", "assistant",
    "expert", "community", "learning", "diseases", "calendar", "advanced", "notifications",
    "activity", "settings"],
  iot_administrator: ["dashboard", "farms", "sensors", "weather", "analytics", "advanced",
    "notifications", "activity", "settings"],
  iot_admin: ["dashboard", "farms", "sensors", "weather", "analytics", "advanced",
    "notifications", "activity", "settings"],
  agricultural_administrator: ALL_SECTIONS,
  agri_admin: ALL_SECTIONS,
  platform_administrator: ALL_SECTIONS,
  platform_admin: ALL_SECTIONS,
};
const ROLE_DASHBOARD: Record<string, { title: string; text: string; actions: Section[] }> = {
  farmer: { title: "dashboard.role_farmer_title", text: "dashboard.role_farmer_text",
    actions: ["farms", "scan", "sensors", "soil", "tasks", "weather", "advanced", "expert"] },
  farm_manager: { title: "dashboard.role_farm_manager_title", text: "dashboard.role_farm_manager_text",
    actions: ["farms", "tasks", "calendar", "sensors", "advanced", "harvest", "finance", "analytics"] },
  agricultural_expert: { title: "dashboard.role_expert_title", text: "dashboard.role_expert_text",
    actions: ["expert", "scan", "soil", "diseases", "advanced", "assistant", "learning"] },
  expert: { title: "dashboard.role_expert_title", text: "dashboard.role_expert_text",
    actions: ["expert", "scan", "soil", "diseases", "advanced", "assistant", "learning"] },
  agricultural_administrator: { title: "dashboard.role_agri_admin_title", text: "dashboard.role_agri_admin_text",
    actions: ["diseases", "soil", "calendar", "learning", "advanced", "admin", "assistant"] },
  agri_admin: { title: "dashboard.role_agri_admin_title", text: "dashboard.role_agri_admin_text",
    actions: ["diseases", "soil", "calendar", "learning", "advanced", "admin", "assistant"] },
  iot_administrator: { title: "dashboard.role_iot_admin_title", text: "dashboard.role_iot_admin_text",
    actions: ["sensors", "farms", "advanced", "analytics", "weather", "notifications"] },
  iot_admin: { title: "dashboard.role_iot_admin_title", text: "dashboard.role_iot_admin_text",
    actions: ["sensors", "farms", "advanced", "analytics", "weather", "notifications"] },
  platform_administrator: { title: "dashboard.role_platform_admin_title", text: "dashboard.role_platform_admin_text",
    actions: ["admin", "community", "marketplace", "analytics", "notifications", "activity"] },
  platform_admin: { title: "dashboard.role_platform_admin_title", text: "dashboard.role_platform_admin_text",
    actions: ["admin", "community", "marketplace", "analytics", "notifications", "activity"] },
  super_admin: { title: "dashboard.role_super_admin_title", text: "dashboard.role_super_admin_text",
    actions: ["superadmin", "admin", "analytics", "advanced", "activity", "settings"] },
};
const TOUR_KEYS = [
  "onboarding.welcome_text", "onboarding.farms_text", "onboarding.scan_text",
  "onboarding.sensors_text", "onboarding.soil_text",
];

function readJson<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; }
  catch { return fallback; }
}
function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
const numOrUndef = (v: string) => (v.trim() === "" ? undefined : Number(v));

export default function Home() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const [locale, setLocale] = useState<Locale>("en");
  const t = useMemo(() => createTranslator(locale), [locale]);
  const [section, setSection] = useState<Section>("dashboard");
  const [user, setUser] = useState<User | null>(null);
  const [demo, setDemo] = useState(false);
  const [apiDown, setApiDown] = useState(false);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<Prefs>(defaultPrefs);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<null | { textKey: string; run: () => void }>(null);
  const [lastSynced, setLastSynced] = useState<string>("");

  const [farms, setFarms] = useState<Farm[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [expertRequests, setExpertRequests] = useState<ExpertRequest[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState("");
  const [alertCheck, setAlertCheck] = useState<FarmAlertCheck | null>(null);
  const [alertBusy, setAlertBusy] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const tokenRef = useRef<string | null>(null);
  const api = useMemo(
    () => new ApiClient({ baseUrl: API_URL, getToken: () => tokenRef.current }),
    [],
  );
  const entered = Boolean(user) || demo;

  const fmtDate = useCallback((value?: string | null) => {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    const tag = locale === "ne" ? "ne-NP" : locale === "hi" ? "hi-IN" : "en-GB";
    return new Intl.DateTimeFormat(tag, {
      dateStyle: "medium", timeStyle: "short", timeZone: prefs.timezone,
    }).format(d);
  }, [locale, prefs.timezone]);
  const fmtNum = useCallback((value: number) => {
    const tag = locale === "ne" ? "ne-NP" : locale === "hi" ? "hi-IN" : "en-GB";
    return new Intl.NumberFormat(tag).format(value);
  }, [locale]);

  /* ---------- preferences / theme / language ---------- */
  useEffect(() => {
    const savedLocale = localStorage.getItem("chiya-language");
    if (isLocale(savedLocale)) setLocale(savedLocale);
    setPrefs({ ...defaultPrefs, ...readJson<Partial<Prefs>>("chiya-prefs", {}) });
    setPendingTasks(readJson<PendingTask[]>("chiya-pending-tasks", []));
    setLastSynced(localStorage.getItem("chiya-last-synced") ?? "");
    setNotifPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    tokenRef.current = sessionStorage.getItem("chiya-token");
    if (tokenRef.current) {
      api.me().then((me) => { setUser(me); if (isLocale(me.language)) setLocale(me.language); })
        .catch(() => { tokenRef.current = null; sessionStorage.removeItem("chiya-token"); });
    }
  }, [api]);

  useEffect(() => {
    document.documentElement.lang = locale;
    localStorage.setItem("chiya-language", locale);
  }, [locale]);

  useEffect(() => {
    localStorage.setItem("chiya-prefs", JSON.stringify(prefs));
    const dark = prefs.theme === "dark" ||
      (prefs.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.classList.toggle("reduced-motion", prefs.reducedMotion);
    document.documentElement.classList.toggle("high-contrast", prefs.highContrast);
    document.documentElement.style.setProperty("--font-scale", prefs.fontScale);
  }, [prefs]);

  const changeLocale = (next: Locale) => {
    setLocale(next);
    if (tokenRef.current) api.updateMe({ language: next }).catch(() => undefined);
  };

  /* ---------- data loading ---------- */
  const loadAll = useCallback(async () => {
    if (!tokenRef.current) {
      setFarms(readJson<Farm[]>("chiya-cache-farms", []));
      setTasks(readJson<Task[]>("chiya-cache-tasks", []));
      setCached(true);
      return;
    }
    setLoading(true);
    const results = await Promise.allSettled([
      api.listFarms(), api.listTasks(), api.listDiagnoses(), api.listNotifications(),
      api.activity(), api.listCommunityPosts(), api.listProducts(), api.listExpertRequests(),
    ]);
    const [f, tk, dg, nt, ac, cm, pr, ex] = results;
    if (f.status === "fulfilled") {
      setFarms(f.value); setApiDown(false); setCached(false);
      localStorage.setItem("chiya-cache-farms", JSON.stringify(f.value));
      const now = new Date().toISOString();
      setLastSynced(now); localStorage.setItem("chiya-last-synced", now);
      setSelectedFarmId((prev) => prev || prefs.defaultFarmId || f.value[0]?.id || "");
    } else {
      setApiDown(true);
      setFarms(readJson<Farm[]>("chiya-cache-farms", []));
      setCached(true);
    }
    if (tk.status === "fulfilled") {
      setTasks(tk.value);
      localStorage.setItem("chiya-cache-tasks", JSON.stringify(tk.value));
    } else setTasks(readJson<Task[]>("chiya-cache-tasks", []));
    if (dg.status === "fulfilled") setDiagnoses(dg.value);
    if (nt.status === "fulfilled") setNotifications(nt.value);
    if (ac.status === "fulfilled") setActivity(ac.value);
    if (cm.status === "fulfilled") setPosts(cm.value);
    if (pr.status === "fulfilled") setProducts(pr.value);
    if (ex.status === "fulfilled") setExpertRequests(ex.value);
    setLoading(false);
  }, [api, prefs.defaultFarmId]);

  useEffect(() => { if (entered) void loadAll(); }, [entered, loadAll]);

  useEffect(() => {
    if (!selectedFarmId || !tokenRef.current) { setPlots([]); setDevices([]); setRecommendations([]); return; }
    api.listPlots(selectedFarmId).then(setPlots).catch(() => setPlots([]));
    api.sensorDashboard(selectedFarmId).then((d) => setDevices(d.devices ?? [])).catch(() => setDevices([]));
    api.recommendations(selectedFarmId).then((r) => setRecommendations(Array.isArray(r) ? r : [])).catch(() => setRecommendations([]));
  }, [api, selectedFarmId, section]);

  const tourKey = (u?: User | null) =>
    `chiya-tour-done-${u?.id ?? u?.email ?? "demo"}`;
  const maybeTour = (u?: User | null) => {
    if (!localStorage.getItem(tourKey(u))) setTourStep(0);
  };
  const fail = (err: unknown) => {
    setError(err instanceof ApiError && err.status === 0 ? t("common.api_unreachable") : t("common.error"));
  };
  const queueTask = (task: PendingTask) => {
    const next = [...pendingTasks, task];
    setPendingTasks(next);
    localStorage.setItem("chiya-pending-tasks", JSON.stringify(next));
    setMessage(t("common.local_only"));
  };
  const syncPending = async () => {
    if (!tokenRef.current) { setError(t("common.api_unreachable")); return; }
    const remaining: PendingTask[] = [];
    for (const task of pendingTasks) {
      try {
        await api.createTask({ title: task.title, priority: task.priority, due_date: task.due_date, farm_id: task.farm_id });
      } catch { remaining.push(task); }
    }
    setPendingTasks(remaining);
    localStorage.setItem("chiya-pending-tasks", JSON.stringify(remaining));
    setMessage(t("common.success_saved"));
    void loadAll();
  };

  /* ---------- auth ---------- */
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authForm, setAuthForm] = useState({ email: "", password: "", first_name: "", last_name: "", phone: "", district: "", totp_code: "" });
  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setMessage("");
    const emailError = validateEmail(authForm.email);
    const passwordError = validatePassword(authForm.password);
    if (emailError || passwordError) { setError(t(emailError ?? passwordError ?? "common.error")); return; }
    if (authMode === "register" && (validateRequired(authForm.first_name) || validateRequired(authForm.last_name))) {
      setError(t("common.required")); return;
    }
    setLoading(true);
    try {
      const res = authMode === "login"
        ? await api.login(authForm.email, authForm.password, authForm.totp_code.trim() || undefined)
        : await api.register({ email: authForm.email, password: authForm.password,
            first_name: authForm.first_name, last_name: authForm.last_name,
            phone: authForm.phone, district: authForm.district, language: locale });
      tokenRef.current = res.access_token;
      sessionStorage.setItem("chiya-token", res.access_token);
      setUser(res.user); setDemo(false); setApiDown(false);
      if (isLocale(res.user.language)) setLocale(res.user.language);
      maybeTour(res.user);
    } catch (err) { fail(err); } finally { setLoading(false); }
  };
  const logout = () => {
    tokenRef.current = null; sessionStorage.removeItem("chiya-token");
    setUser(null); setDemo(false); setSection("dashboard");
  };
  const languageSelect = (
    <div>
      <label htmlFor="language-select">{t("settings.language")}</label>
      <select id="language-select" className="input" value={locale}
        onChange={(e) => changeLocale(e.target.value as Locale)}>
        {locales.map((l) => (
          <option key={l} value={l}>{l === "en" ? "English" : l === "ne" ? "नेपाली" : "हिन्दी"}</option>
        ))}
      </select>
    </div>
  );

  if (!mounted) return <main className="mx-auto flex min-h-screen max-w-6xl items-center justify-center p-6"><p className="text-2xl font-extrabold">🌱 {t("app.name")}</p></main>;
  if (!entered) {
    return (
      <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-8 p-6 lg:flex-row lg:items-center">
        <section className="flex-1">
          <p className="text-5xl" aria-hidden="true">🌱</p>
          <h1 className="mt-3 text-4xl font-extrabold">{t("app.name")}</h1>
          <p className="muted mt-2 max-w-xl text-lg">{t("app.tagline")}</p>
          <p className="mt-4 max-w-xl">{t("onboarding.welcome_text")}</p>
          <div className="mt-6 max-w-xs">{languageSelect}</div>
        </section>
        <section className="card w-full max-w-md" aria-label={t("auth.welcome")}>
          <h2 className="text-2xl font-bold">{t("auth.welcome")}</h2>
          <div className="mt-4 flex gap-2" role="tablist" aria-label={t("auth.welcome")}>
            <button type="button" role="tab" aria-selected={authMode === "login"}
              className={authMode === "login" ? "btn" : "btn btn-soft"}
              onClick={() => setAuthMode("login")}>{t("auth.login")}</button>
            <button type="button" role="tab" aria-selected={authMode === "register"}
              className={authMode === "register" ? "btn" : "btn btn-soft"}
              onClick={() => setAuthMode("register")}>{t("auth.register")}</button>
          </div>
          <form className="mt-5" onSubmit={submitAuth} noValidate>
            {authMode === "register" && (<>
              <div className="field"><label htmlFor="first-name">{t("auth.first_name")}</label>
                <input id="first-name" className="input" autoComplete="given-name" required
                  value={authForm.first_name} onChange={(e) => setAuthForm({ ...authForm, first_name: e.target.value })} /></div>
              <div className="field"><label htmlFor="last-name">{t("auth.last_name")}</label>
                <input id="last-name" className="input" autoComplete="family-name" required
                  value={authForm.last_name} onChange={(e) => setAuthForm({ ...authForm, last_name: e.target.value })} /></div>
              <div className="field"><label htmlFor="phone">{t("auth.phone")}</label>
                <input id="phone" className="input" type="tel" autoComplete="tel"
                  value={authForm.phone} onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })} /></div>
              <div className="field"><label htmlFor="district">{t("auth.district")}</label>
                <input id="district" className="input"
                  value={authForm.district} onChange={(e) => setAuthForm({ ...authForm, district: e.target.value })} /></div>
            </>)}
            <div className="field"><label htmlFor="email">{t("auth.email")}</label>
              <input id="email" className="input" type="email" autoComplete="email" required
                value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} /></div>
            <div className="field"><label htmlFor="password">{t("auth.password")}</label>
              <input id="password" className="input" type="password" required
                autoComplete={authMode === "login" ? "current-password" : "new-password"}
                value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} /></div>
            {authMode === "login" && (
              <div className="field"><label htmlFor="totp">{t("auth.totp")}</label>
                <input id="totp" className="input" inputMode="numeric" autoComplete="one-time-code"
                  maxLength={6} value={authForm.totp_code}
                  onChange={(e) => setAuthForm({ ...authForm, totp_code: e.target.value })} />
                <p className="muted mt-1 text-sm">{t("auth.totp_hint")}</p></div>
            )}
            {error && <p className="error-text" role="alert">{error}</p>}
            <button type="submit" className="btn w-full" disabled={loading}>
              {loading ? t("common.loading") : authMode === "login" ? t("auth.login") : t("auth.register")}
            </button>
          </form>
          <p className="muted mt-4 text-sm">
            {authMode === "login" ? t("auth.no_account") : t("auth.have_account")}{" "}
            <button type="button" className="underline" onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}>
              {authMode === "login" ? t("auth.register") : t("auth.login")}
            </button>
          </p>
          <hr className="my-5" />
          <button type="button" className="btn btn-soft w-full"
            onClick={() => { setDemo(true); maybeTour(); }}>{t("auth.demo")}</button>
          <p className="muted mt-2 text-sm">{t("auth.demo_note")}</p>
        </section>
      </main>
    );
  }

  /* ---------- shared bits ---------- */
  const selectedFarm = farms.find((f) => f.id === selectedFarmId);
  const isAdmin = Boolean(user && (ADMIN_ROLES.includes(user.role) || user.role === "super_admin"));
  const allowedSections = user
    ? ROLE_SECTIONS[user.role] ?? ALL_SECTIONS.filter((x) => x !== "admin")
    : ALL_SECTIONS.filter((x) => x !== "admin");
  const visibleNav = NAV.filter((item) => allowedSections.includes(item.id));
  const farmSelect = (id: string) => (
    <div className="field">
      <label htmlFor={id}>{t("farm.select_farm")}</label>
      <select id={id} className="input" value={selectedFarmId}
        onChange={(e) => setSelectedFarmId(e.target.value)}>
        <option value="">{t("common.select")}</option>
        {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </div>
  );
  const freshnessPill = (freshness: string, simulated?: boolean) => (
    <span className="flex flex-wrap gap-1">
      <span className={`pill ${freshness === "live" ? "" : freshness === "offline" ? "pill-danger" : "pill-warn"}`}>
        {freshness === "live" ? t("sensor.live")
          : freshness === "offline" ? t("sensor.offline")
          : freshness === "stale" ? t("sensor.stale") : t("sensor.last_known")}
      </span>
      {simulated && <span className="pill pill-warn">{t("sensor.simulated")}</span>}
    </span>
  );
  const classificationLabel = (c: string) =>
    c === "suitable" ? t("soil.suitable")
    : c === "conditionally_suitable" ? t("soil.conditionally_suitable")
    : c === "unsuitable" ? t("soil.unsuitable") : t("soil.insufficient_data");

  const renderDashboard = () => (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-extrabold">
          {t("dashboard.welcome")}{user ? `, ${user.first_name}` : ""} 👋
        </h2>
        <p className="muted">{t("app.tagline")}</p>
        {user && ROLE_DASHBOARD[user.role] && (
          <div className="card mt-4">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-bold">{t(ROLE_DASHBOARD[user.role].title)}</span>
              <span className="pill">{t(`role.${user.role}`)}</span>
            </p>
            <p className="muted mt-1">{t(ROLE_DASHBOARD[user.role].text)}</p>
          </div>)}
      </div>
      {farms.length === 0 && <div className="card"><p>{t("dashboard.no_data")}</p></div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["dashboard.active_farms", farms.length],
          ["dashboard.total_scans", diagnoses.length],
          ["task.pending", tasks.filter((x) => x.status !== "completed").length + pendingTasks.length],
          ["notifications.unread", notifications.filter((n) => !(n.is_read ?? n.read)).length],
        ].map(([key, value]) => (
          <div key={String(key)} className="card">
            <p className="muted text-sm">{t(String(key))}</p>
            <p className="mt-1 text-3xl font-extrabold">{fmtNum(Number(value))}</p>
          </div>
        ))}
      </div>
      <section className="card" aria-label={t("dashboard.quick_tools")}>
        <h3 className="text-xl font-bold">{t("dashboard.quick_tools")}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {((user && ROLE_DASHBOARD[user.role]?.actions)
            ?? ["farms", "scan", "sensors", "soil", "tasks", "weather", "diseases", "calendar", "tools"] as Section[])
            .filter((s) => allowedSections.includes(s)).map((s) => (
            <button key={s} type="button" className="btn btn-soft" onClick={() => setSection(s)}>
              {t(NAV.find((n) => n.id === s)?.key ?? "nav.dashboard")}
            </button>
          ))}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-label={t("recommendation.title")}>
          <h3 className="text-xl font-bold">{t("recommendation.title")}</h3>
          {recommendations.length === 0
            ? <p className="muted mt-2">{t("dashboard.recommendations_empty")}</p>
            : <ul className="mt-2 space-y-3">{recommendations.map((r, i) => (
                <li key={r.id ?? i}>
                  <p className="font-semibold">{r.message_key ? t(r.message_key) : r.title ?? r.message}
                    {r.priority && <>{" "}<span className={`pill ${r.priority === "high" ? "pill-danger" : r.priority === "medium" ? "pill-warn" : ""}`}>{t(`task.priority_${r.priority}`)}</span></>}
                  </p>
                  {(r.reason ?? r.why) && <p className="muted text-sm">{t("recommendation.reason")}: {r.reason ?? r.why}</p>}
                  {r.next_step && <p className="text-sm">{t("recommendation.next_step")}: {r.next_step}</p>}
                </li>))}</ul>}
        </section>
        <section className="card" aria-label={t("dashboard.today_tasks")}>
          <h3 className="text-xl font-bold">{t("dashboard.today_tasks")}</h3>
          {tasks.filter((x) => x.status !== "completed").length === 0
            ? <p className="muted mt-2">{t("task.empty")}</p>
            : <ul className="mt-2 space-y-2">{tasks.filter((x) => x.status !== "completed").slice(0, 5)
                .map((x) => <li key={x.id}>{x.title}</li>)}</ul>}
          <h3 className="mt-5 text-xl font-bold">{t("dashboard.sensor_status")}</h3>
          {devices.length === 0
            ? <p className="muted mt-2">{t("sensor.no_devices")}</p>
            : <ul className="mt-2 space-y-2">{devices.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{d.name}</span>
                  {freshnessPill(d.status, d.is_simulated)}
                  <span className="muted text-sm">{t("sensor.last_seen")}: {fmtDate(d.last_seen_at)}</span>
                </li>))}</ul>}
        </section>
      </div>
      <section className="card" aria-label={t("dashboard.activity_preview")}>
        <h3 className="text-xl font-bold">{t("dashboard.activity_preview")}</h3>
        {activity.length === 0 ? <p className="muted mt-2">{t("activity.empty")}</p>
          : <ul className="mt-2 space-y-2">{activity.slice(0, 5).map((a) => (
              <li key={a.id}><span className="font-semibold">{a.type ?? a.activity_type}</span>{" "}
                {a.description} <span className="muted text-sm">{fmtDate(a.created_at)}</span></li>))}</ul>}
      </section>
    </div>
  );

  const renderFarms = () => <FarmsSection t={t} api={api} farms={farms} plots={plots}
    selectedFarmId={selectedFarmId} setSelectedFarmId={setSelectedFarmId}
    reload={loadAll} setError={setError} setMessage={setMessage} fail={fail}
    setConfirmAction={setConfirmAction} fmtNum={fmtNum} demo={demo} user={user} />;

  const renderScan = () => <ScanSection t={t} api={api} farms={farms} plots={plots}
    selectedFarmId={selectedFarmId} setSelectedFarmId={setSelectedFarmId}
    diagnoses={diagnoses} reload={loadAll} setError={setError} fail={fail} fmtDate={fmtDate}
    canVerify={Boolean(user && (EXPERT_ROLES.includes(user.role) || user.role === "super_admin"))} />;

  const renderSensors = () => (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("sensor.title")}</h2>
      <div className="card max-w-md">{farmSelect("sensor-farm")}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-soft" onClick={() => void loadAll()}>{t("common.refresh")}</button>
          <button type="button" className="btn" disabled={!selectedFarmId || alertBusy}
            onClick={async () => {
              setAlertBusy(true); setError("");
              try {
                const result = await api.checkFarmAlerts(selectedFarmId);
                setAlertCheck(result);
                void loadAll();
              } catch (err) { fail(err); } finally { setAlertBusy(false); }
            }}>
            {alertBusy ? t("common.loading") : t("sensor.check_alerts")}
          </button>
        </div>
        {alertCheck && (
          <div className="mt-4" role="status" aria-label={t("sensor.alerts_result")}>
            <h3 className="font-bold">{t("sensor.alerts_result")}</h3>
            {alertCheck.created_count != null && (
              <p className="muted mt-1 text-sm">
                {t("sensor.alerts_created", { count: fmtNum(alertCheck.created_count) })}
              </p>
            )}
            {alertCheck.alerts.length === 0
              ? <p className="muted mt-2">{t("sensor.no_alerts")}</p>
              : <ul className="mt-2 space-y-2">{alertCheck.alerts.map((a, i) => (
                  <li key={a.id ?? i} className="border-l-4 pl-3" style={{ borderColor: "var(--primary)" }}>
                    <span className="pill pill-warn">{a.severity ?? a.type ?? a.category ?? t("sensor.check_alerts")}</span>{" "}
                    <span className="font-semibold">
                      {a.message_key ? t(a.message_key) : a.title ?? a.message ?? a.metric}
                    </span>
                    {a.title && a.message && <p className="muted text-sm">{a.message}</p>}
                    {a.value != null && (
                      <p className="muted text-sm">
                        {a.metric}: {String(a.value)}
                        {a.threshold != null ? ` / ${String(a.threshold)}` : ""}
                      </p>
                    )}
                  </li>))}</ul>}
          </div>
        )}
      </div>
      {devices.length === 0
        ? <div className="card"><p>{t("sensor.no_devices")}</p></div>
        : devices.map((device) => (
          <section key={device.id} className="card" aria-label={device.name}>
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-xl font-bold">{device.name}</h3>
              {freshnessPill(device.status, device.is_simulated)}
              <span className="muted text-sm">{t("sensor.last_seen")}: {fmtDate(device.last_seen_at)}</span>
            </div>
            {device.is_simulated && <p className="banner mt-3">{t("sensor.simulated_note")}</p>}
            {device.readings.length === 0 ? <p className="muted mt-3">{t("common.empty")}</p> : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {device.readings.map((r, i) => (
                  <div key={`${r.metric}-${i}`} className="rounded-2xl border p-4" style={{ borderColor: "var(--line)" }}>
                    <p className="muted text-sm">{t(METRIC_KEYS[r.metric] ?? r.metric)}</p>
                    <p className="text-2xl font-extrabold">{fmtNum(r.value)} <span className="text-base">{r.unit}</span></p>
                    <p className="muted text-sm">{fmtDate(r.recorded_at)}</p>
                    <div className="mt-2">{freshnessPill(r.freshness, r.is_simulated ?? device.is_simulated)}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      {devices.length > 0 && (
        <CalibrationSection t={t} api={api} devices={devices}
          setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />
      )}
    </div>
  );

  const renderSoil = () => <SoilSection t={t} api={api} farms={farms} plots={plots}
    selectedFarmId={selectedFarmId} setSelectedFarmId={setSelectedFarmId}
    setError={setError} fail={fail} classificationLabel={classificationLabel} fmtNum={fmtNum} />;

  const renderTasks = () => <TasksSection t={t} api={api} farms={farms} tasks={tasks}
    pendingTasks={pendingTasks} setPendingTasks={setPendingTasks} queueTask={queueTask}
    syncPending={syncPending} reload={loadAll} setError={setError} setMessage={setMessage}
    fail={fail} fmtDate={fmtDate} hasToken={Boolean(tokenRef.current)} />;

  const renderWeather = () => <WeatherSection t={t} api={api} farm={selectedFarm}
    setError={setError} fail={fail} fmtNum={fmtNum} />;

  const renderSection = () => {
    if (!allowedSections.includes(section) && section !== "search") return renderDashboard();
    switch (section) {
      case "dashboard": return renderDashboard();
      case "farms": return renderFarms();
      case "scan": return renderScan();
      case "sensors": return renderSensors();
      case "soil": return renderSoil();
      case "tasks": return renderTasks();
      case "weather": return renderWeather();
      case "expert": return <ExpertSection t={t} api={api} farms={farms} requests={expertRequests}
        canReply={Boolean(user && EXPERT_ROLES.includes(user.role))} userId={user?.id}
        reload={loadAll} setError={setError} setMessage={setMessage} fail={fail} fmtDate={fmtDate} />;
      case "community": return <CommunitySection t={t} api={api} posts={posts} reload={loadAll}
        setError={setError} fail={fail} fmtDate={fmtDate} />;
      case "marketplace": return <MarketplaceSection t={t} api={api} user={user} products={products} reload={loadAll}
        setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />;
      case "diseases": return <DiseaseLibrarySection t={t} api={api} setError={setError} fail={fail} />;
      case "calendar": return <SeasonalCalendarSection t={t} api={api} locale={locale} setError={setError} fail={fail} />;
      case "finance": return <FinanceSection t={t} api={api} farms={farms} setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />;
      case "harvest": return <HarvestSection t={t} api={api} farms={farms} plots={plots} setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />;
      case "tools": return <ManureToolSection t={t} api={api} setError={setError} fail={fail} fmtNum={fmtNum} />;
      case "learning": return <LearningSection t={t} api={api} setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} />;
      case "analytics": return <AnalyticsSection t={t} api={api} farms={farms} tasks={tasks}
        diagnoses={diagnoses} fmtNum={fmtNum} setError={setError} fail={fail} />;
      case "advanced": return <AdvancedSection t={t} api={api} farms={farms} plots={plots}
        selectedFarmId={selectedFarmId} setSelectedFarmId={setSelectedFarmId}
        setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />;
      case "notifications": return (
        <div className="space-y-6"><h2 className="text-3xl font-extrabold">{t("notifications.title")}</h2>
          <div className="card flex flex-wrap items-center gap-3">
            <button type="button" className="btn" onClick={async () => {
              setError("");
              try {
                let perm = typeof Notification === "undefined" ? "unsupported" : Notification.permission;
                if (perm === "default" && typeof Notification !== "undefined") {
                  perm = await Notification.requestPermission();
                }
                setNotifPerm(perm);
                await api.testNotification();
                if (perm === "granted" && typeof Notification !== "undefined") {
                  new Notification(t("notifications.test_title"), { body: t("notifications.test_body") });
                }
                setMessage(t("notifications.test_sent"));
                void loadAll();
              } catch (err) { fail(err); }
            }}>{t("notifications.test")}</button>
            <p className="muted text-sm">
              {t("notifications.browser_permission")}:{" "}
              <span className="pill">
                {notifPerm === "granted" ? t("notifications.permission_granted")
                  : notifPerm === "denied" ? t("notifications.permission_denied")
                  : notifPerm === "unsupported" ? t("notifications.permission_unsupported")
                  : t("notifications.permission_default")}
              </span>
            </p>
          </div>
          {notifications.length === 0 ? <div className="card"><p>{t("notifications.empty")}</p></div>
          : <ul className="space-y-3">{notifications.map((n) => (
              <li key={n.id} className="card flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <p className="font-semibold">{n.message_key ? t(n.message_key) : n.title ?? n.message}</p>
                  {n.title && n.message && <p className="muted">{n.message}</p>}
                  <p className="muted text-sm">{fmtDate(n.created_at)}</p>
                </div>
                {!(n.is_read ?? n.read) && (<>
                  <span className="pill pill-warn">{t("notifications.unread")}</span>
                  <button type="button" className="btn btn-soft" onClick={async () => {
                    try { await api.markNotificationRead(n.id); void loadAll(); } catch (err) { fail(err); }
                  }}>{t("notifications.mark_read")}</button></>)}
              </li>))}</ul>}
        </div>
      );
      case "activity": return <ActivitySection t={t} activity={activity} fmtDate={fmtDate} />;
      case "search": return <SearchSection t={t} api={api} setError={setError} fail={fail} />;
      case "assistant": return <AssistantSection t={t} api={api} locale={locale} setError={setError} fail={fail} />;
      case "superadmin": return user?.role === "super_admin"
        ? <SuperAdminSection t={t} api={api} currentUser={user}
            setError={setError} setMessage={setMessage} fail={fail}
            fmtNum={fmtNum} fmtDate={fmtDate} setConfirmAction={setConfirmAction} />
        : renderDashboard();
      case "admin": return isAdmin
        ? <AdminSection t={t} api={api} setError={setError} setMessage={setMessage} fail={fail} fmtNum={fmtNum} fmtDate={fmtDate} />
        : renderDashboard();
      case "settings": return <SettingsSection t={t} api={api} user={user} setUser={setUser}
        prefs={prefs} setPrefs={setPrefs} locale={locale} changeLocale={changeLocale}
        farms={farms} pendingCount={pendingTasks.length} lastSynced={lastSynced} fmtDate={fmtDate}
        setError={setError} setMessage={setMessage} fail={fail} logout={logout}
        setConfirmAction={setConfirmAction} restartTour={() => setTourStep(0)} demo={demo} />;
      default: return renderDashboard();
    }
  };

  return (
    <div className="flex min-h-screen">
      <a href="#main-content" className="skip-link">{t("common.skip_to_content")}</a>
      <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col gap-1 overflow-y-auto p-5 lg:flex"
        style={{ background: "var(--surface)", borderRight: "1px solid var(--line)" }}
        aria-label={t("common.menu")}>
        <div className="mb-5 flex items-center gap-3">
          <span className="text-4xl" aria-hidden="true">🌱</span>
          <div><p className="text-xl font-extrabold">{t("app.name")}</p>
            <p className="muted text-sm">{t("app.tagline")}</p></div>
        </div>
        <nav className="flex flex-col gap-1">
          {visibleNav.map((item) => (
            <button key={item.id} type="button" className="nav-btn" aria-label={t(item.key)}
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => { setSection(item.id); setError(""); setMessage(""); }}>
              <span aria-hidden="true">{item.icon}</span>{t(item.key)}
              {item.id === "notifications" &&
                notifications.some((n) => !(n.is_read ?? n.read)) &&
                <span className="pill pill-warn">{fmtNum(notifications.filter((n) => !(n.is_read ?? n.read)).length)}</span>}
            </button>
          ))}
        </nav>
        <div className="mt-auto pt-5">
          {user && (
            <div className="mb-2 flex items-center gap-2">
              {api.uploadUrl(user.avatar_url ?? user.avatar_path) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={api.uploadUrl(user.avatar_url ?? user.avatar_path) ?? ""} alt=""
                  className="h-10 w-10 rounded-full object-cover" />
              )}
              <p className="muted text-sm">{t("auth.signed_in_as", { name: `${user.first_name} ${user.last_name}` })}</p>
            </div>
          )}
          <button type="button" className="btn btn-soft w-full" onClick={logout}>{t("auth.logout")}</button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex flex-wrap items-end gap-3 p-4"
          style={{ background: "var(--surface)", borderBottom: "1px solid var(--line)" }}>
          <div className="lg:hidden">
            <p className="text-xl font-extrabold">🌱 {t("app.name")}</p>
          </div>
          <form className="flex min-w-52 flex-1 items-end gap-2" role="search"
            onSubmit={(e) => { e.preventDefault(); setSection("search"); }}>
            <div className="flex-1">
              <label htmlFor="global-search">{t("nav.search")}</label>
              <input id="global-search" className="input" type="search"
                placeholder={t("search.placeholder")}
                onFocus={() => setSection("search")} />
            </div>
            <button type="submit" className="btn">{t("common.search")}</button>
          </form>
          <div className="w-40">{languageSelect}</div>
          <button type="button" className="btn btn-soft" aria-label={t("settings.dark_mode")}
            onClick={() => setPrefs({ ...prefs, theme: prefs.theme === "dark" ? "light" : "dark" })}>
            {prefs.theme === "dark" ? "☀" : "🌙"}
          </button>
          <button type="button" className="btn btn-soft lg:hidden" onClick={logout}>{t("auth.logout")}</button>
        </header>

        <nav className="flex gap-1 overflow-x-auto p-2 lg:hidden" aria-label={t("common.menu")}>
          {visibleNav.map((item) => (
            <button key={item.id} type="button" className="nav-btn" aria-label={t(item.key)} style={{ width: "auto", whiteSpace: "nowrap" }}
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => setSection(item.id)}>
              <span aria-hidden="true">{item.icon}</span>{t(item.key)}
            </button>
          ))}
        </nav>

        <main id="main-content" className="mx-auto max-w-7xl p-4 sm:p-6" tabIndex={-1}>
          {(demo || apiDown) && <div className="banner" role="status">{t("common.demo_banner")}</div>}
          {!demo && cached && !apiDown && <div className="banner" role="status">{t("common.cached_data")}</div>}
          {pendingTasks.length > 0 && (
            <div className="banner flex flex-wrap items-center gap-3" role="status">
              <span>{t("common.pending_sync", { count: pendingTasks.length })}</span>
              <button type="button" className="btn btn-soft" onClick={() => void syncPending()}>{t("common.sync_now")}</button>
            </div>
          )}
          {loading && <p className="muted mb-4" role="status">{t("common.loading")}</p>}
          {message && <p className="mb-4 font-semibold" role="status">{message}</p>}
          {error && <p className="error-text mb-4" role="alert">{error}</p>}
          {renderSection()}
        </main>
      </div>

      {tourStep !== null && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,.55)" }}>
          <div className="card w-full max-w-md" role="dialog" aria-modal="true" aria-label={t("onboarding.title")}>
            <p className="text-4xl" aria-hidden="true">🌱</p>
            <h2 className="mt-2 text-2xl font-extrabold">{t("onboarding.title")}</h2>
            <p className="mt-3">{t(TOUR_KEYS[tourStep])}</p>
            <p className="muted mt-3 text-sm">{fmtNum(tourStep + 1)} / {fmtNum(TOUR_KEYS.length)}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {tourStep > 0 && <button type="button" className="btn btn-soft"
                onClick={() => setTourStep(tourStep - 1)}>{t("common.back")}</button>}
              <button type="button" className="btn btn-soft" onClick={() => {
                localStorage.setItem(tourKey(user), "1"); setTourStep(null);
              }}>{t("common.skip")}</button>
              <button type="button" className="btn" autoFocus onClick={() => {
                if (tourStep >= TOUR_KEYS.length - 1) {
                  localStorage.setItem(tourKey(user), "1"); setTourStep(null);
                } else setTourStep(tourStep + 1);
              }}>{tourStep >= TOUR_KEYS.length - 1 ? t("onboarding.get_started") : t("common.next")}</button>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,.55)" }}>
          <div className="card w-full max-w-md" role="alertdialog" aria-modal="true" aria-label={t("common.confirm")}>
            <p className="font-semibold">{t(confirmAction.textKey)}</p>
            <div className="mt-5 flex gap-2">
              <button type="button" className="btn btn-soft" onClick={() => setConfirmAction(null)}>{t("common.cancel")}</button>
              <button type="button" className="btn btn-danger" autoFocus
                onClick={() => { const run = confirmAction.run; setConfirmAction(null); run(); }}>
                {t("common.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================= sub-sections ================= */
type T = ReturnType<typeof createTranslator>;
type Fail = (err: unknown) => void;

function CalibrationSection(props: {
  t: T; api: ApiClient; devices: Device[];
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [deviceId, setDeviceId] = useState(props.devices[0]?.id ?? "");
  const [rows, setRows] = useState<DeviceCalibration[] | null>(null);
  const [form, setForm] = useState({ metric: "soil_moisture", offset: "0", scale: "1", note: "" });
  const [busy, setBusy] = useState(false);
  const device = props.devices.find((d) => d.id === deviceId) ?? props.devices[0];
  const metrics = Array.from(new Set([
    ...(device?.readings.map((r) => r.metric) ?? []),
    "soil_moisture", "soil_temperature", "soil_ph", "ec", "air_temperature", "humidity",
  ]));
  const load = useCallback(() => {
    if (!device) { setRows([]); return; }
    api.listCalibrations(device.id).then(setRows).catch(() => setRows([]));
  }, [api, device]);
  useEffect(() => { load(); }, [load]);
  if (!device) return null;
  return (
    <section className="card" aria-label={t("sensor.calibrations")}>
      <h3 className="text-xl font-bold">{t("sensor.calibration")} — {t("sensor.calibrations")}</h3>
      <form className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        const offset = Number(form.offset); const scale = Number(form.scale);
        if (!Number.isFinite(offset) || !Number.isFinite(scale) || scale === 0) {
          props.setError(t("common.invalid_number")); return;
        }
        setBusy(true);
        try {
          await api.createCalibration(device.id, {
            metric: form.metric, offset, scale,
            ...(form.note.trim() ? { note: form.note.trim() } : {}),
          });
          props.setMessage(t("common.success_saved"));
          setForm({ ...form, note: "" }); load();
        } catch (err) { props.fail(err); } finally { setBusy(false); }
      }}>
        <div className="field"><label htmlFor="cal-device">{t("sensor.calibration_device")}</label>
          <select id="cal-device" className="input" value={device.id}
            onChange={(e) => setDeviceId(e.target.value)}>
            {props.devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="cal-metric">{t("sensor.calibration_metric")}</label>
          <select id="cal-metric" className="input" value={form.metric}
            onChange={(e) => setForm({ ...form, metric: e.target.value })}>
            {metrics.map((m) => (
              <option key={m} value={m}>{t(METRIC_KEYS[m] ?? m)}</option>))}
          </select></div>
        <div className="field"><label htmlFor="cal-offset">{t("sensor.calibration_offset")}</label>
          <input id="cal-offset" className="input" type="number" step="any" required
            value={form.offset} onChange={(e) => setForm({ ...form, offset: e.target.value })} /></div>
        <div className="field"><label htmlFor="cal-scale">{t("sensor.calibration_scale")}</label>
          <input id="cal-scale" className="input" type="number" step="any" required
            value={form.scale} onChange={(e) => setForm({ ...form, scale: e.target.value })} /></div>
        <div className="field"><label htmlFor="cal-note">{t("sensor.calibration_note")}</label>
          <input id="cal-note" className="input" value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
        <div className="flex items-end pb-4">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? t("common.loading") : t("sensor.calibration_add")}
          </button>
        </div>
      </form>
      {rows === null ? <p className="muted mt-2">{t("common.loading")}</p>
        : rows.length === 0 ? <p className="muted mt-2">{t("sensor.calibration_empty")}</p>
        : <ul className="mt-3 space-y-2">{rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3">
              <span className="pill">{t(METRIC_KEYS[c.metric] ?? c.metric)}</span>
              <span className="font-semibold">
                {t("sensor.calibration_offset")}: {c.offset != null ? props.fmtNum(c.offset) : "—"}
                {" · "}{t("sensor.calibration_scale")}: {c.scale != null ? props.fmtNum(c.scale) : "—"}
              </span>
              {c.note && <span className="muted">{c.note}</span>}
              <span className="muted text-sm">{props.fmtDate(c.created_at)}</span>
            </li>))}</ul>}
    </section>
  );
}

function FarmsSection(props: {
  t: T; api: ApiClient; farms: Farm[]; plots: Plot[]; selectedFarmId: string;
  setSelectedFarmId: (id: string) => void; reload: () => Promise<void>;
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  setConfirmAction: (a: null | { textKey: string; run: () => void }) => void;
  fmtNum: (n: number) => string; demo: boolean; user?: User | null;
}) {
  const { t, api } = props;
  const [members, setMembers] = useState<FarmMember[] | null>(null);
  const [memberForm, setMemberForm] = useState({ email: "", role: "viewer" as FarmMemberRole });
  const [memberBusy, setMemberBusy] = useState(false);
  const loadMembers = useCallback(async () => {
    if (!props.selectedFarmId) { setMembers(null); return; }
    try { setMembers(await api.listFarmMembers(props.selectedFarmId)); }
    catch { setMembers([]); }
  }, [api, props.selectedFarmId]);
  useEffect(() => { void loadMembers(); }, [loadMembers]);
  const [farmForm, setFarmForm] = useState({ name: "", location: "", district: "", area_ha: "", latitude: "", longitude: "" });
  const [plotForm, setPlotForm] = useState({ name: "", area_ha: "", crop: "tea", planting_date: "" });
  const [query, setQuery] = useState("");
  const visible = props.farms.filter((f) =>
    `${f.name} ${f.location ?? ""} ${f.district ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("nav.farms")}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card" onSubmit={async (e) => {
          e.preventDefault(); props.setError("");
          if (validateRequired(farmForm.name)) { props.setError(t("common.required")); return; }
          try {
            const farm = await api.createFarm({
              name: farmForm.name, location: farmForm.location || undefined,
              district: farmForm.district || undefined, area_ha: numOrUndef(farmForm.area_ha),
              latitude: numOrUndef(farmForm.latitude), longitude: numOrUndef(farmForm.longitude),
            });
            props.setSelectedFarmId(farm.id);
            setFarmForm({ name: "", location: "", district: "", area_ha: "", latitude: "", longitude: "" });
            props.setMessage(t("common.success_saved")); void props.reload();
          } catch (err) { props.fail(err); }
        }}>
          <h3 className="text-xl font-bold">{t("farm.add_new")}</h3>
          <div className="field mt-3"><label htmlFor="farm-name">{t("farm.name")}</label>
            <input id="farm-name" className="input" required value={farmForm.name}
              onChange={(e) => setFarmForm({ ...farmForm, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="farm-location">{t("farm.location")}</label>
            <input id="farm-location" className="input" value={farmForm.location}
              onChange={(e) => setFarmForm({ ...farmForm, location: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="field"><label htmlFor="farm-district">{t("farm.district")}</label>
              <input id="farm-district" className="input" value={farmForm.district}
                onChange={(e) => setFarmForm({ ...farmForm, district: e.target.value })} /></div>
            <div className="field"><label htmlFor="farm-area">{t("farm.area_ha")}</label>
              <input id="farm-area" className="input" type="number" min="0" step="0.1" value={farmForm.area_ha}
                onChange={(e) => setFarmForm({ ...farmForm, area_ha: e.target.value })} /></div>
            <div className="field"><label htmlFor="farm-lat">{t("farm.latitude")}</label>
              <input id="farm-lat" className="input" type="number" step="any" value={farmForm.latitude}
                onChange={(e) => setFarmForm({ ...farmForm, latitude: e.target.value })} /></div>
            <div className="field"><label htmlFor="farm-lon">{t("farm.longitude")}</label>
              <input id="farm-lon" className="input" type="number" step="any" value={farmForm.longitude}
                onChange={(e) => setFarmForm({ ...farmForm, longitude: e.target.value })} /></div>
          </div>
          <button type="submit" className="btn">{t("common.add")}</button>
        </form>

        <div className="card">
          <div className="field"><label htmlFor="farm-search">{t("farm.search")}</label>
            <input id="farm-search" className="input" type="search" value={query}
              onChange={(e) => setQuery(e.target.value)} /></div>
          {visible.length === 0 ? <p className="muted">{t("farm.empty")}</p> : (
            <ul className="space-y-3">{visible.map((farm) => (
              <li key={farm.id} className="rounded-2xl border p-4" style={{ borderColor: "var(--line)" }}>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="text-left font-bold underline"
                    onClick={() => props.setSelectedFarmId(farm.id)}>{farm.name}</button>
                  {props.selectedFarmId === farm.id && <span className="pill">{t("common.view")}</span>}
                  <span className="flex-1" />
                  <button type="button" className="btn btn-soft" onClick={() => props.setConfirmAction({
                    textKey: "farm.delete_confirm",
                    run: () => { api.deleteFarm(farm.id).then(() => void props.reload()).catch(props.fail); },
                  })}>{t("common.delete")}</button>
                </div>
                <p className="muted text-sm">
                  {[farm.location, farm.district].filter(Boolean).join(", ")}
                  {farm.area_ha != null ? ` · ${props.fmtNum(farm.area_ha)} ha` : ""}
                </p>
              </li>))}</ul>
          )}
        </div>
      </div>

      <section className="card" aria-label={t("farm.members")}>
        <h3 className="text-xl font-bold">👥 {t("farm.members")}</h3>
        <p className="muted mt-1 text-sm">{t("farm.members_note")}</p>
        {!props.selectedFarmId ? <p className="muted mt-3">{t("farm.select_farm_members")}</p> : (<>
          {members === null ? <p className="muted mt-3">{t("common.loading")}</p>
            : members.length === 0 ? <p className="muted mt-3">{t("farm.no_members")}</p>
            : <ul className="mt-3 space-y-2">{members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-2xl border p-3"
                  style={{ borderColor: "var(--line)" }}>
                  <span className="font-semibold">
                    {m.name ?? ([m.first_name, m.last_name].filter(Boolean).join(" ") || m.email || m.user_id)}
                  </span>
                  {m.email && <span className="muted text-sm">{m.email}</span>}
                  <span className="pill">{t(`role.${m.role}`)}</span>
                  <span className="flex-1" />
                  <button type="button" className="btn btn-soft"
                    aria-label={`${t("farm.remove_member")} ${m.email ?? m.id}`}
                    onClick={() => props.setConfirmAction({
                      textKey: "farm.remove_member_confirm",
                      run: () => {
                        api.removeFarmMember(props.selectedFarmId, m.id)
                          .then(() => { props.setMessage(t("common.success_saved")); void loadMembers(); })
                          .catch(props.fail);
                      },
                    })}>{t("farm.remove_member")}</button>
                </li>))}</ul>}
          <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={async (e) => {
            e.preventDefault(); props.setError("");
            if (validateEmail(memberForm.email)) { props.setError(t("common.error")); return; }
            setMemberBusy(true);
            try {
              await api.addFarmMember(props.selectedFarmId, memberForm.email.trim(), memberForm.role);
              setMemberForm({ email: "", role: "viewer" });
              props.setMessage(t("common.success_saved")); void loadMembers();
            } catch (err) { props.fail(err); } finally { setMemberBusy(false); }
          }}>
            <div className="field"><label htmlFor="member-email">{t("farm.member_email")}</label>
              <input id="member-email" className="input" type="email" required value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} /></div>
            <div className="field"><label htmlFor="member-role">{t("farm.member_role")}</label>
              <select id="member-role" className="input" value={memberForm.role}
                onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value as FarmMemberRole })}>
                <option value="farm_manager">{t("role.farm_manager")}</option>
                <option value="viewer">{t("role.viewer")}</option>
              </select></div>
            <div className="flex items-end pb-4">
              <button type="submit" className="btn" disabled={memberBusy}>
                {memberBusy ? t("common.loading") : t("farm.invite_member")}
              </button>
            </div>
          </form>
        </>)}
      </section>

      {props.selectedFarmId && (
        <section className="card" aria-label={t("farm.plots")}>
          <h3 className="text-xl font-bold">{t("farm.plots")}</h3>
          {props.plots.length === 0 ? <p className="muted mt-2">{t("farm.no_plots")}</p> : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">{props.plots.map((plot) => (
              <li key={plot.id} className="rounded-2xl border p-4" style={{ borderColor: "var(--line)" }}>
                <p className="font-bold">{plot.name}</p>
                <p className="muted text-sm">
                  {plot.crop ? t(`crop.${plot.crop}`) : ""}
                  {plot.area_ha != null ? ` · ${props.fmtNum(plot.area_ha)} ha` : ""}
                  {plot.planting_date ? ` · ${plot.planting_date}` : ""}
                </p>
              </li>))}</ul>
          )}
          <form className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={async (e) => {
            e.preventDefault(); props.setError("");
            if (validateRequired(plotForm.name)) { props.setError(t("common.required")); return; }
            try {
              await api.createPlot(props.selectedFarmId, {
                name: plotForm.name, area_ha: numOrUndef(plotForm.area_ha),
                crop: plotForm.crop, planting_date: plotForm.planting_date || undefined,
              });
              setPlotForm({ name: "", area_ha: "", crop: "tea", planting_date: "" });
              props.setMessage(t("common.success_saved")); void props.reload();
            } catch (err) { props.fail(err); }
          }}>
            <div className="field"><label htmlFor="plot-name">{t("farm.plot_name")}</label>
              <input id="plot-name" className="input" required value={plotForm.name}
                onChange={(e) => setPlotForm({ ...plotForm, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="plot-area">{t("farm.area_ha")}</label>
              <input id="plot-area" className="input" type="number" min="0" step="0.1" value={plotForm.area_ha}
                onChange={(e) => setPlotForm({ ...plotForm, area_ha: e.target.value })} /></div>
            <div className="field"><label htmlFor="plot-crop">{t("farm.crop")}</label>
              <select id="plot-crop" className="input" value={plotForm.crop}
                onChange={(e) => setPlotForm({ ...plotForm, crop: e.target.value })}>
                {CROPS.map((c) => <option key={c} value={c}>{t(`crop.${c}`)}</option>)}
              </select></div>
            <div className="field"><label htmlFor="plot-date">{t("farm.planting_date")}</label>
              <input id="plot-date" className="input" type="date" value={plotForm.planting_date}
                onChange={(e) => setPlotForm({ ...plotForm, planting_date: e.target.value })} /></div>
            <div className="flex items-end pb-4">
              <button type="submit" className="btn">{t("farm.add_plot")}</button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}

function ScanSection(props: {
  t: T; api: ApiClient; farms: Farm[]; plots: Plot[]; selectedFarmId: string;
  setSelectedFarmId: (id: string) => void; diagnoses: Diagnosis[];
  reload: () => Promise<void>; setError: (s: string) => void; fail: Fail;
  fmtDate: (v?: string | null) => string; canVerify?: boolean;
}) {
  const { t, api } = props;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [plotId, setPlotId] = useState("");
  const [result, setResult] = useState<Diagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("scan.title")}</h2>
      <div className="banner" role="note">{t("scan.experimental")}</div>
      <form className="card max-w-2xl" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (!file) { props.setError(t("scan.select_image_first")); return; }
        setBusy(true);
        try {
          const diagnosis = await api.createDiagnosis(file, plotId || undefined);
          setResult(diagnosis); void props.reload();
        } catch (err) { props.fail(err); } finally { setBusy(false); }
      }}>
        <div className="field"><label htmlFor="scan-farm">{t("farm.select_farm")}</label>
          <select id="scan-farm" className="input" value={props.selectedFarmId}
            onChange={(e) => props.setSelectedFarmId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="scan-plot">{t("farm.select_plot")}</label>
          <select id="scan-plot" className="input" value={plotId} onChange={(e) => setPlotId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {props.plots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="leaf-photo">{t("scan.upload")}</label>
          <input id="leaf-photo" className="input" type="file" accept="image/*" capture="environment"
            onChange={(e) => {
              const chosen = e.target.files?.[0] ?? null;
              setFile(chosen);
              setPreview(chosen ? URL.createObjectURL(chosen) : "");
            }} /></div>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt={t("scan.preview_alt")} className="mb-4 max-h-72 rounded-2xl object-contain" />
        )}
        <button type="submit" className="btn" disabled={busy}>
          {busy ? t("common.loading") : t("scan.start")}
        </button>
        {result && (
          <div className="mt-5 rounded-2xl border p-4" style={{ borderColor: "var(--line)" }} role="status">
            <h3 className="font-bold">{t("scan.result")}</h3>
            {result.predicted_label
              ? <p className="mt-1">{result.predicted_label}
                  {result.confidence != null ? ` · ${t("scan.confidence")}: ${result.confidence}` : ""}</p>
              : <p className="mt-1">{t(result.message_key ?? "scan.pending_model")}</p>}
            <p className="muted mt-1 text-sm">{t("common.status")}: {result.status}</p>
          </div>
        )}
      </form>
      <section className="card" aria-label={t("scan.history")}>
        <h3 className="text-xl font-bold">{t("scan.history")}</h3>
        {props.diagnoses.length === 0 ? <p className="muted mt-2">{t("scan.no_history")}</p> : (
          <ul className="mt-3 space-y-2">{props.diagnoses.map((d) => (
            <li key={d.id} className="flex flex-wrap gap-2">
              <span className="font-semibold">{d.predicted_label ?? t(d.message_key ?? "scan.pending_model")}</span>
              <span className="pill">{d.status}</span>
              {d.expert_verified && <span className="pill">✓ {t("scan.verified")}</span>}
              <span className="muted text-sm">{props.fmtDate(d.created_at)}</span>
              {props.canVerify && !d.expert_verified && (
                <button type="button" className="btn btn-soft"
                  aria-label={`${t("scan.verify")}: ${d.predicted_label ?? d.status}`}
                  onClick={async () => {
                    props.setError("");
                    try { await api.verifyDiagnosis(d.id); void props.reload(); }
                    catch (err) { props.fail(err); }
                  }}>{t("scan.verify")}</button>
              )}
            </li>))}</ul>
        )}
      </section>
    </div>
  );
}

function SoilSection(props: {
  t: T; api: ApiClient; farms: Farm[]; plots: Plot[]; selectedFarmId: string;
  setSelectedFarmId: (id: string) => void; setError: (s: string) => void; fail: Fail;
  classificationLabel: (c: string) => string; fmtNum: (n: number) => string;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({
    ph: "", organic: "", nitrogen: "", phosphorus: "", potassium: "", ec: "",
    sand: "", silt: "", clay: "", texture: "loam", drainage: "good", depth: "",
    elevation: "", slope: "", rainfall: "", temperature: "", source: "laboratory", plot_id: "",
  });
  const [crops, setCrops] = useState<string[]>(["tea", "coffee", "cardamom"]);
  const [results, setResults] = useState<SuitabilityAssessment[]>([]);
  const [busy, setBusy] = useState(false);
  const field = (id: string, labelKey: string, key: keyof typeof form, step = "any") => (
    <div className="field"><label htmlFor={id}>{t(labelKey)}</label>
      <input id={id} className="input" type="number" step={step} value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></div>
  );
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("soil.analysis")}</h2>
      <p className="banner">{t("soil.lab_recommendation")}</p>
      <form className="card" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        const phError = form.ph ? validatePh(form.ph) : null;
        if (phError) { props.setError(t(phError)); return; }
        setBusy(true);
        try {
          const sample = await api.createSoilSample({
            farm_id: props.selectedFarmId || undefined,
            plot_id: form.plot_id || undefined,
            ph: numOrUndef(form.ph), organic_matter_percent: numOrUndef(form.organic),
            nitrogen: numOrUndef(form.nitrogen), phosphorus: numOrUndef(form.phosphorus),
            potassium: numOrUndef(form.potassium), ec: numOrUndef(form.ec),
            texture: form.texture, drainage: form.drainage,
            depth_cm: numOrUndef(form.depth), elevation_m: numOrUndef(form.elevation),
            slope_degrees: numOrUndef(form.slope),
            annual_rainfall_mm: numOrUndef(form.rainfall),
            mean_temperature_c: numOrUndef(form.temperature),
            source: form.source,
          } as never);
          const compared = await api.compareCrops(sample.id, crops.length ? crops : ["tea"]);
          setResults(Array.isArray(compared) ? compared : [compared]);
        } catch (err) { props.fail(err); } finally { setBusy(false); }
      }}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="field"><label htmlFor="soil-farm">{t("farm.select_farm")}</label>
            <select id="soil-farm" className="input" value={props.selectedFarmId}
              onChange={(e) => props.setSelectedFarmId(e.target.value)}>
              <option value="">{t("common.select")}</option>
              {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></div>
          <div className="field"><label htmlFor="soil-plot">{t("farm.select_plot")}</label>
            <select id="soil-plot" className="input" value={form.plot_id}
              onChange={(e) => setForm({ ...form, plot_id: e.target.value })}>
              <option value="">{t("common.select")}</option>
              {props.plots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <div className="field"><label htmlFor="soil-source">{t("soil.source")}</label>
            <select id="soil-source" className="input" value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="laboratory">{t("soil.source_lab")}</option>
              <option value="sensor">{t("soil.source_sensor")}</option>
              <option value="farmer_input">{t("soil.source_farmer")}</option>
            </select></div>
          {field("soil-ph", "soil.ph", "ph", "0.1")}
          {field("soil-organic", "soil.organic_matter", "organic", "0.1")}
          {field("soil-n", "soil.nitrogen", "nitrogen")}
          {field("soil-p", "soil.phosphorus", "phosphorus")}
          {field("soil-k", "soil.potassium", "potassium")}
          {field("soil-ec", "soil.ec", "ec")}
          {field("soil-sand", "soil.sand", "sand")}
          {field("soil-silt", "soil.silt", "silt")}
          {field("soil-clay", "soil.clay", "clay")}
          <div className="field"><label htmlFor="soil-texture">{t("soil.texture")}</label>
            <select id="soil-texture" className="input" value={form.texture}
              onChange={(e) => setForm({ ...form, texture: e.target.value })}>
              {["loam", "clay_loam", "sandy_loam", "clay", "sand"].map((x) => (
                <option key={x} value={x}>{t(`soil.texture_${x}`)}</option>))}
            </select></div>
          <div className="field"><label htmlFor="soil-drainage">{t("soil.drainage")}</label>
            <select id="soil-drainage" className="input" value={form.drainage}
              onChange={(e) => setForm({ ...form, drainage: e.target.value })}>
              {["good", "moderate", "poor"].map((x) => (
                <option key={x} value={x}>{t(`soil.drainage_${x}`)}</option>))}
            </select></div>
          {field("soil-depth", "soil.depth", "depth")}
          {field("soil-elevation", "soil.elevation", "elevation")}
          {field("soil-slope", "soil.slope", "slope")}
          {field("soil-rainfall", "soil.rainfall", "rainfall")}
          {field("soil-temp", "soil.temperature", "temperature", "0.1")}
        </div>
        <fieldset className="mt-2">
          <legend className="font-semibold">{t("soil.select_crops")}</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {CROPS.map((crop) => (
              <label key={crop} className="flex items-center gap-2 font-normal">
                <input type="checkbox" checked={crops.includes(crop)}
                  onChange={(e) => setCrops(e.target.checked
                    ? [...crops, crop] : crops.filter((c) => c !== crop))} />
                {t(`crop.${crop}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="btn mt-4" disabled={busy}>
          {busy ? t("common.loading") : t("soil.compare_crops")}
        </button>
      </form>

      <SoilImportCard t={t} api={api} setError={props.setError} fail={props.fail} />
      {results.length > 0 && (
        <section aria-label={t("soil.results")} className="space-y-4">
          <h3 className="text-2xl font-bold">{t("soil.results")}</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {results.map((r, i) => (
              <article key={r.id ?? i} className="card">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xl font-bold">{t(`crop.${r.crop}`)}</h4>
                  <span className="pill">{props.classificationLabel(String(r.classification))}</span>
                  {r.score != null && <span className="muted">{t("soil.score")}: {props.fmtNum(r.score)}</span>}
                  {r.confidence != null && <span className="muted">{t("soil.confidence")}: {String(r.confidence)}</span>}
                </div>
                {([["soil.favourable", r.favourable_factors ?? r.favorable_factors],
                   ["soil.limiting", r.limiting_factors],
                   ["soil.missing", r.missing_information],
                   ["soil.recommendations", r.recommendations],
                   ["soil.sources", r.data_sources]] as [string, string[] | undefined][])
                  .filter(([, items]) => items && items.length > 0)
                  .map(([key, items]) => (
                    <div key={key} className="mt-3">
                      <p className="font-semibold">{t(key)}</p>
                      <ul className="muted list-disc pl-5">{items!.map((item, j) => <li key={j}>{item}</li>)}</ul>
                    </div>
                  ))}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TasksSection(props: {
  t: T; api: ApiClient; farms: Farm[]; tasks: Task[]; pendingTasks: PendingTask[];
  setPendingTasks: (tasks: PendingTask[]) => void; queueTask: (task: PendingTask) => void;
  syncPending: () => Promise<void>; reload: () => Promise<void>;
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  fmtDate: (v?: string | null) => string; hasToken: boolean;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({ title: "", priority: "medium", due_date: "", farm_id: "" });
  const [filter, setFilter] = useState("all");
  const [repeatId, setRepeatId] = useState("");
  const [repeat, setRepeat] = useState({ interval_days: "7", occurrences: "4" });
  const [repeatBusy, setRepeatBusy] = useState(false);
  const visible = props.tasks.filter((x) =>
    filter === "all" ? true : filter === "completed" ? x.status === "completed" : x.status !== "completed");
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("nav.tasks")}</h2>
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (validateRequired(form.title)) { props.setError(t("common.required")); return; }
        const payload = { title: form.title, priority: form.priority,
          due_date: form.due_date || undefined, farm_id: form.farm_id || undefined };
        if (!props.hasToken) {
          props.queueTask({ localId: `local-${Date.now()}`, ...payload });
        } else {
          try {
            await api.createTask(payload);
            props.setMessage(t("common.success_saved")); void props.reload();
          } catch (err) {
            if (err instanceof ApiError && err.status === 0) {
              props.queueTask({ localId: `local-${Date.now()}`, ...payload });
            } else props.fail(err);
          }
        }
        setForm({ title: "", priority: "medium", due_date: "", farm_id: "" });
      }}>
        <div className="field"><label htmlFor="task-title">{t("task.title")}</label>
          <input id="task-title" className="input" required value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div className="field"><label htmlFor="task-farm">{t("task.farm")}</label>
          <select id="task-farm" className="input" value={form.farm_id}
            onChange={(e) => setForm({ ...form, farm_id: e.target.value })}>
            <option value="">{t("common.select")}</option>
            {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="task-due">{t("task.due")}</label>
          <input id="task-due" className="input" type="date" value={form.due_date}
            onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
        <div className="field"><label htmlFor="task-priority">{t("task.priority")}</label>
          <select id="task-priority" className="input" value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            {["high", "medium", "low"].map((p) => (
              <option key={p} value={p}>{t(`task.priority_${p}`)}</option>))}
          </select></div>
        <div className="flex items-end pb-4"><button type="submit" className="btn">{t("task.add")}</button></div>
      </form>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("task.filter")}>
        {[["all", "common.all"], ["pending", "task.pending"], ["completed", "task.completed"]].map(([value, key]) => (
          <button key={value} type="button" className={filter === value ? "btn" : "btn btn-soft"}
            aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(key)}</button>
        ))}
        {props.pendingTasks.length > 0 && (
          <button type="button" className="btn btn-soft" onClick={() => void props.syncPending()}>
            {t("common.sync_now")} ({props.pendingTasks.length})
          </button>
        )}
        <button type="button" className="btn btn-soft" onClick={async () => {
          props.setError("");
          try {
            const blob = await api.downloadTasksIcs();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = "chiya-sathi-tasks.ics"; a.click();
            URL.revokeObjectURL(url);
          } catch (err) { props.fail(err); }
        }}>{t("task.download_ics")}</button>
      </div>

      <div className="card">
        {visible.length === 0 && props.pendingTasks.length === 0
          ? <p className="muted">{t("task.empty")}</p>
          : <ul className="space-y-3">
              {props.pendingTasks.map((task) => (
                <li key={task.localId} className="flex flex-wrap items-center gap-3">
                  <span className="flex-1 font-semibold">{task.title}</span>
                  <span className="pill pill-warn">{t("common.local_only")}</span>
                  <button type="button" className="btn btn-soft" onClick={() => {
                    const next = props.pendingTasks.filter((x) => x.localId !== task.localId);
                    props.setPendingTasks(next);
                    localStorage.setItem("chiya-pending-tasks", JSON.stringify(next));
                  }}>{t("common.delete")}</button>
                </li>
              ))}
              {visible.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center gap-3">
                  <span className={`flex-1 font-semibold ${task.status === "completed" ? "line-through" : ""}`}>
                    {task.title}
                  </span>
                  {task.priority && <span className="pill">{t(`task.priority_${task.priority}`)}</span>}
                  {task.due_date && <span className="muted text-sm">{props.fmtDate(task.due_date)}</span>}
                  <button type="button" className="btn btn-soft" onClick={async () => {
                    try {
                      await api.updateTask(task.id, {
                        status: task.status === "completed" ? "pending" : "completed",
                      });
                      void props.reload();
                    } catch (err) { props.fail(err); }
                  }}>{task.status === "completed" ? t("task.reopen") : t("task.mark_complete")}</button>
                  <button type="button" className="btn btn-soft" aria-expanded={repeatId === task.id}
                    onClick={() => setRepeatId(repeatId === task.id ? "" : task.id)}>
                    {t("task.repeat")}
                  </button>
                  <button type="button" className="btn btn-soft" onClick={async () => {
                    try { await api.deleteTask(task.id); void props.reload(); }
                    catch (err) { props.fail(err); }
                  }}>{t("common.delete")}</button>
                  {repeatId === task.id && (
                    <form className="flex w-full flex-wrap items-end gap-2" onSubmit={async (e) => {
                      e.preventDefault(); props.setError("");
                      const interval = Number(repeat.interval_days);
                      const occurrences = Number(repeat.occurrences);
                      if (!Number.isInteger(interval) || interval < 1
                          || !Number.isInteger(occurrences) || occurrences < 1) {
                        props.setError(t("common.invalid_number")); return;
                      }
                      setRepeatBusy(true);
                      try {
                        const result = await api.repeatTask(task.id, interval, occurrences);
                        props.setMessage(result.message_key ? t(result.message_key)
                          : t("task.repeat_created", { count: result.created_count ?? occurrences }));
                        setRepeatId(""); void props.reload();
                      } catch (err) { props.fail(err); } finally { setRepeatBusy(false); }
                    }}>
                      <div className="field">
                        <label htmlFor={`repeat-interval-${task.id}`}>{t("task.repeat_interval_days")}</label>
                        <input id={`repeat-interval-${task.id}`} className="input" type="number"
                          min="1" step="1" required value={repeat.interval_days}
                          onChange={(e) => setRepeat({ ...repeat, interval_days: e.target.value })} />
                      </div>
                      <div className="field">
                        <label htmlFor={`repeat-occ-${task.id}`}>{t("task.repeat_occurrences")}</label>
                        <input id={`repeat-occ-${task.id}`} className="input" type="number"
                          min="1" step="1" required value={repeat.occurrences}
                          onChange={(e) => setRepeat({ ...repeat, occurrences: e.target.value })} />
                      </div>
                      <div className="pb-4">
                        <button type="submit" className="btn" disabled={repeatBusy}>
                          {repeatBusy ? t("common.loading") : t("task.repeat")}
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
            </ul>}
      </div>
    </div>
  );
}

function WeatherSection(props: {
  t: T; api: ApiClient; farm?: Farm; setError: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string;
}) {
  const { t, api } = props;
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [result, setResult] = useState<WeatherResponse | null>(null);
  const [forecast, setForecast] = useState<WeatherForecast | null>(null);
  const latitude = lat || (props.farm?.latitude != null ? String(props.farm.latitude) : "");
  const longitude = lon || (props.farm?.longitude != null ? String(props.farm.longitude) : "");
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("weather.title")}</h2>
      <p className="banner">{t("weather.risk_note")}</p>
      <form className="card grid max-w-2xl gap-3 sm:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (!latitude || !longitude) { props.setError(t("common.required")); return; }
        try {
          setResult(await api.weather(Number(latitude), Number(longitude)));
          setForecast(await api.weatherForecast(Number(latitude), Number(longitude))
            .catch(() => null));
        } catch (err) { props.fail(err); }
      }}>
        <div className="field"><label htmlFor="weather-lat">{t("weather.latitude")}</label>
          <input id="weather-lat" className="input" type="number" step="any" value={latitude}
            onChange={(e) => setLat(e.target.value)} /></div>
        <div className="field"><label htmlFor="weather-lon">{t("weather.longitude")}</label>
          <input id="weather-lon" className="input" type="number" step="any" value={longitude}
            onChange={(e) => setLon(e.target.value)} /></div>
        <div className="flex items-end pb-4"><button type="submit" className="btn">{t("weather.check")}</button></div>
      </form>
      {result && (
        <div className="card max-w-2xl" role="status">
          {result.status === "not_configured"
            ? <p>{t(result.message_key ?? "weather.not_configured")}</p>
            : <dl className="grid gap-3 sm:grid-cols-2">
                {weatherRows(result).map(([key, value]) => (
                  <div key={key}><dt className="muted">{t(key)}</dt>
                    <dd className="text-2xl font-extrabold">{props.fmtNum(value)}</dd></div>
                ))}
              </dl>}
        </div>
      )}
      {forecast && forecast.status !== "not_configured" && (forecast.forecast?.length ?? 0) > 0 && (
        <section className="card max-w-2xl" aria-label={t("weather.forecast")}>
          <h3 className="text-xl font-bold">{t("weather.forecast")}</h3>
          <ul className="mt-3 space-y-2">
            {forecast.forecast?.map((entry, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{entry.date ?? entry.datetime ?? entry.dt_txt}</span>
                {(entry.temperature_c ?? entry.temperature) != null && (
                  <span>{props.fmtNum(Number(entry.temperature_c ?? entry.temperature))} °C</span>
                )}
                {entry.temp_min_c != null && entry.temp_max_c != null && (
                  <span className="muted text-sm">{props.fmtNum(entry.temp_min_c)}–{props.fmtNum(entry.temp_max_c)} °C</span>
                )}
                {(entry.condition ?? entry.description) && (
                  <span className="pill">{entry.condition ?? entry.description}</span>
                )}
                {(entry.rain_probability_percent ?? entry.rain_probability) != null && (
                  <span className="muted text-sm">{t("weather.rain_probability")}: {props.fmtNum(Number(entry.rain_probability_percent ?? entry.rain_probability))}%</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function weatherRows(result: WeatherResponse): [string, number][] {
  const candidates: [string, unknown][] = [
    ["weather.temperature", result.temperature_c ?? result.temperature],
    ["weather.humidity", result.humidity_percent ?? result.humidity],
    ["weather.wind", result.wind_kmh ?? result.wind_speed],
    ["weather.rain_probability", result.rain_probability_percent ?? result.rain_probability],
  ];
  return candidates.filter(([, v]) => typeof v === "number") as [string, number][];
}

function ExpertSection(props: {
  t: T; api: ApiClient; farms: Farm[]; requests: ExpertRequest[]; canReply: boolean;
  userId?: string;
  reload: () => Promise<void>; setError: (s: string) => void;
  setMessage: (s: string) => void; fail: Fail; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({ farm_id: "", topic: "", description: "" });
  const [drafts, setDrafts] = useState<Record<string, { status: string; reply: string }>>({});
  const [queue, setQueue] = useState<ExpertRequest[] | null>(null);
  const [assignBusy, setAssignBusy] = useState("");
  const loadQueue = useCallback(() => {
    if (!props.canReply) { setQueue([]); return; }
    api.expertQueue().then(setQueue).catch(() => setQueue([]));
  }, [api, props.canReply]);
  useEffect(() => { loadQueue(); }, [loadQueue]);
  const statusLabel = (status?: string) =>
    status === "in_progress" ? t("expert.status_in_progress")
    : status === "answered" ? t("expert.status_answered")
    : status === "closed" ? t("expert.status_closed") : t("expert.status_open");
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("expert.title")}</h2>
      <form className="card max-w-2xl" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (validateRequired(form.description)) { props.setError(t("common.required")); return; }
        try {
          await api.createExpertRequest({ farm_id: form.farm_id || undefined,
            topic: form.topic || undefined, description: form.description });
          setForm({ farm_id: "", topic: "", description: "" });
          props.setMessage(t("expert.submitted")); void props.reload();
        } catch (err) { props.fail(err); }
      }}>
        <div className="field"><label htmlFor="expert-farm">{t("farm.select_farm")}</label>
          <select id="expert-farm" className="input" value={form.farm_id}
            onChange={(e) => setForm({ ...form, farm_id: e.target.value })}>
            <option value="">{t("common.select")}</option>
            {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="expert-topic">{t("expert.topic")}</label>
          <input id="expert-topic" className="input" value={form.topic}
            onChange={(e) => setForm({ ...form, topic: e.target.value })} /></div>
        <div className="field"><label htmlFor="expert-desc">{t("expert.describe")}</label>
          <textarea id="expert-desc" className="input" rows={4} required value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <button type="submit" className="btn">{t("expert.request")}</button>
      </form>
      {props.canReply && (
        <section className="card" aria-label={t("expert.queue")}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xl font-bold">{t("expert.queue")}</h3>
            <button type="button" className="btn btn-soft" onClick={loadQueue}>{t("common.refresh")}</button>
          </div>
          {queue === null ? <p className="muted mt-2">{t("common.loading")}</p>
            : queue.length === 0 ? <p className="muted mt-2">{t("expert.queue_empty")}</p>
            : <ul className="mt-3 space-y-3">{queue.map((r) => {
                const assignee = r.assigned_expert_name
                  ?? r.assigned_to ?? r.assigned_expert_id ?? r.assignee_id;
                const mine = Boolean(props.userId && assignee === props.userId);
                return (
                <li key={r.id} className="flex flex-wrap items-center gap-3">
                  <div className="flex-1">
                    <p className="font-semibold">{r.topic ?? r.description}</p>
                    {r.topic && r.description && <p className="muted text-sm">{r.description}</p>}
                    <p className="muted mt-1 text-sm">
                      <span className="pill">{statusLabel(r.status)}</span>{" "}
                      {r.farmer_name ? `${r.farmer_name} · ` : ""}{props.fmtDate(r.created_at)}
                      {assignee ? ` · ${t("expert.assigned_to")}: ${mine ? t("expert.assigned") : assignee}` : ""}
                    </p>
                  </div>
                  <button type="button" className="btn" disabled={assignBusy === r.id || mine}
                    onClick={async () => {
                      setAssignBusy(r.id); props.setError("");
                      try {
                        await api.assignExpertRequest(r.id, props.userId);
                        props.setMessage(t("expert.assigned"));
                        loadQueue(); void props.reload();
                      } catch (err) { props.fail(err); } finally { setAssignBusy(""); }
                    }}>
                    {assignBusy === r.id ? t("common.loading") : t("expert.assign_to_me")}
                  </button>
                </li>); })}</ul>}
        </section>
      )}
      <section className="card" aria-label={t("expert.my_requests")}>
        <h3 className="text-xl font-bold">{t("expert.my_requests")}</h3>
        {props.requests.length === 0 ? <p className="muted mt-2">{t("expert.empty")}</p> : (
          <ul className="mt-3 space-y-4">{props.requests.map((r) => {
            const draft = drafts[r.id] ?? { status: r.status ?? "open", reply: r.reply ?? r.expert_reply ?? "" };
            return (
            <li key={r.id} className="rounded-2xl border p-4" style={{ borderColor: "var(--line)" }}>
              <p className="font-semibold">{r.topic ?? r.description}</p>
              {r.topic && r.description && <p className="mt-1">{r.description}</p>}
              <p className="muted mt-1 text-sm">
                <span className="pill">{statusLabel(r.status)}</span>{" "}
                {r.farmer_name ? `${r.farmer_name} · ` : ""}{props.fmtDate(r.created_at)}
              </p>
              {(r.reply ?? r.expert_reply) && (
                <div className="mt-3 rounded-2xl p-3" style={{ background: "var(--surface)" }}>
                  <p className="font-semibold">{t("expert.reply")}</p>
                  <p className="mt-1">{r.reply ?? r.expert_reply}</p>
                </div>
              )}
              {props.canReply && (
                <form className="mt-3" onSubmit={async (e) => {
                  e.preventDefault(); props.setError("");
                  try {
                    await api.updateExpertRequest(r.id, { status: draft.status, reply: draft.reply });
                    props.setMessage(t("common.success_saved")); void props.reload();
                  } catch (err) { props.fail(err); }
                }}>
                  <div className="field"><label htmlFor={`expert-status-${r.id}`}>{t("common.status")}</label>
                    <select id={`expert-status-${r.id}`} className="input" value={draft.status}
                      onChange={(e) => setDrafts({ ...drafts, [r.id]: { ...draft, status: e.target.value } })}>
                      {["open", "in_progress", "answered", "closed"].map((st) => (
                        <option key={st} value={st}>{statusLabel(st)}</option>))}
                    </select></div>
                  <div className="field"><label htmlFor={`expert-reply-${r.id}`}>{t("expert.reply")}</label>
                    <textarea id={`expert-reply-${r.id}`} className="input" rows={3}
                      placeholder={t("expert.reply_placeholder")} value={draft.reply}
                      onChange={(e) => setDrafts({ ...drafts, [r.id]: { ...draft, reply: e.target.value } })} /></div>
                  <button type="submit" className="btn">{t("expert.save_reply")}</button>
                </form>
              )}
            </li>); })}</ul>
        )}
      </section>
    </div>
  );
}

function CommunitySection(props: {
  t: T; api: ApiClient; posts: CommunityPost[]; reload: () => Promise<void>;
  setError: (s: string) => void; fail: Fail; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({ title: "", body: "" });
  const [likes, setLikes] = useState<Record<string, { liked: boolean; count: number }>>({});
  const [openComments, setOpenComments] = useState<Record<string, CommunityComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [postImage, setPostImage] = useState<File | null>(null);
  const toggleComments = async (postId: string) => {
    if (openComments[postId]) {
      const next = { ...openComments }; delete next[postId]; setOpenComments(next); return;
    }
    try { setOpenComments({ ...openComments, [postId]: await api.listComments(postId) }); }
    catch (err) { props.fail(err); }
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("community.title")}</h2>
      <form className="card max-w-2xl" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (validateRequired(form.body)) { props.setError(t("common.required")); return; }
        try {
          const created = await api.createCommunityPost({ title: form.title || undefined, body: form.body });
          if (postImage) await api.uploadPostImage(created.id, postImage);
          setForm({ title: "", body: "" }); setPostImage(null); void props.reload();
        } catch (err) { props.fail(err); }
      }}>
        <h3 className="text-xl font-bold">{t("community.new_post")}</h3>
        <div className="field mt-3"><label htmlFor="post-title">{t("common.title_label")}</label>
          <input id="post-title" className="input" value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div className="field"><label htmlFor="post-body">{t("community.body")}</label>
          <textarea id="post-body" className="input" rows={3} required value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
        <div className="field"><label htmlFor="post-image">{t("common.add_image")}</label>
          <input id="post-image" className="input" type="file" accept="image/*"
            onChange={(e) => setPostImage(e.target.files?.[0] ?? null)} /></div>
        <button type="submit" className="btn">{t("community.post")}</button>
      </form>
      {props.posts.length === 0 ? <div className="card"><p className="muted">{t("community.empty")}</p></div> : (
        <ul className="grid gap-4 lg:grid-cols-2">{props.posts.map((post) => {
          const like = likes[post.id] ?? {
            liked: Boolean(post.liked ?? post.liked_by_me),
            count: post.like_count ?? post.likes ?? 0,
          };
          const comments = openComments[post.id];
          return (
          <li key={post.id} className="card">
            {post.title && <p className="font-bold">{post.title}</p>}
            <p className="mt-1">{post.body ?? post.content}</p>
            {api.uploadUrl(post.image_url ?? post.image_path) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={api.uploadUrl(post.image_url ?? post.image_path) ?? ""} alt={post.title ?? ""}
                className="mt-3 max-h-72 w-full rounded-2xl object-cover" />
            )}
            <p className="muted mt-2 text-sm">{post.author_name} · {props.fmtDate(post.created_at)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={like.liked ? "btn" : "btn btn-soft"}
                aria-pressed={like.liked} onClick={async () => {
                  try {
                    const res = await api.likePost(post.id);
                    setLikes({ ...likes, [post.id]: { liked: res.liked, count: res.like_count } });
                  } catch (err) { props.fail(err); }
                }}>{like.liked ? "❤" : "🤍"} {like.liked ? t("community.liked") : t("community.like")} ({like.count})</button>
              <button type="button" className="btn btn-soft" aria-expanded={Boolean(comments)}
                onClick={() => void toggleComments(post.id)}>
                {t("community.comments")}{post.comment_count != null ? ` (${post.comment_count})` : ""}
              </button>
              <label className="btn btn-soft" htmlFor={`post-img-${post.id}`}>{t("common.add_image")}</label>
              <input id={`post-img-${post.id}`} type="file" accept="image/*" className="sr-only"
                aria-label={t("common.add_image")}
                onChange={async (e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  try { await api.uploadPostImage(post.id, file); void props.reload(); }
                  catch (err) { props.fail(err); }
                }} />
            </div>
            {comments && (
              <div className="mt-4">
                {comments.length === 0
                  ? <p className="muted text-sm">{t("community.no_comments")}</p>
                  : <ul className="space-y-3">{comments.map((c) => (
                      <li key={c.id} className="rounded-2xl border p-3" style={{ borderColor: "var(--line)" }}>
                        <p>{c.body ?? c.content}</p>
                        <p className="muted mt-1 text-sm">{c.author_name} · {props.fmtDate(c.created_at)}</p>
                      </li>))}</ul>}
                <form className="mt-3 flex items-end gap-2" onSubmit={async (e) => {
                  e.preventDefault();
                  const body = (commentDrafts[post.id] ?? "").trim();
                  if (!body) return;
                  try {
                    const created = await api.createComment(post.id, body);
                    setOpenComments({ ...openComments, [post.id]: [...comments, created] });
                    setCommentDrafts({ ...commentDrafts, [post.id]: "" });
                  } catch (err) { props.fail(err); }
                }}>
                  <div className="flex-1">
                    <label htmlFor={`comment-${post.id}`}>{t("community.comments")}</label>
                    <input id={`comment-${post.id}`} className="input"
                      placeholder={t("community.comment_placeholder")}
                      value={commentDrafts[post.id] ?? ""}
                      onChange={(e) => setCommentDrafts({ ...commentDrafts, [post.id]: e.target.value })} />
                  </div>
                  <button type="submit" className="btn">{t("community.comment_post")}</button>
                </form>
              </div>
            )}
          </li>); })}</ul>
      )}
    </div>
  );
}

function MarketplaceSection(props: {
  t: T; api: ApiClient; user: User | null; products: Product[]; reload: () => Promise<void>;
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({ name: "", category: "", price: "", description: "" });
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<Record<string, number>>(
    () => readJson<Record<string, number>>("chiya-cart", {}));
  const [orders, setOrders] = useState<Order[]>([]);
  const [placing, setPlacing] = useState(false);
  const [productImage, setProductImage] = useState<File | null>(null);
  useEffect(() => { localStorage.setItem("chiya-cart", JSON.stringify(cart)); }, [cart]);
  useEffect(() => { api.listOrders().then(setOrders).catch(() => setOrders([])); }, [api]);
  const cartItems = Object.entries(cart)
    .map(([id, quantity]) => ({ product: props.products.find((x) => x.id === id), quantity }))
    .filter((x): x is { product: Product; quantity: number } => Boolean(x.product) && x.quantity > 0);
  const cartTotal = cartItems.reduce(
    (sum, x) => sum + Number(x.product.price ?? 0) * x.quantity, 0);
  const visible = props.products.filter((p) =>
    `${p.name} ${p.category ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("marketplace.title")}</h2>
      <p className="banner">{t("marketplace.payment_note")}</p>
      <div className="field max-w-md"><label htmlFor="product-search">{t("common.search")}</label>
        <input id="product-search" className="input" type="search" value={query}
          onChange={(e) => setQuery(e.target.value)} /></div>
      {visible.length === 0 ? <div className="card"><p className="muted">{t("marketplace.empty")}</p></div> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map((product) => (
          <li key={product.id} className="card">
            {api.uploadUrl(product.image_url ?? product.image_path) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={api.uploadUrl(product.image_url ?? product.image_path) ?? ""} alt={product.name}
                className="mb-3 h-44 w-full rounded-2xl object-cover" />
            )}
            <p className="font-bold">{product.name}</p>
            {product.category && <p className="muted text-sm">{product.category}</p>}
            {product.description && <p className="mt-1">{product.description}</p>}
            {product.price != null && (
              <p className="mt-2 font-extrabold">{t("marketplace.price")}: {props.fmtNum(Number(product.price))}</p>
            )}
            <button type="button" className="btn mt-3" onClick={() =>
              setCart({ ...cart, [product.id]: (cart[product.id] ?? 0) + 1 })}>
              🛒 {t("marketplace.add_to_cart")}{cart[product.id] ? ` (${cart[product.id]})` : ""}
            </button>
            {(props.user && (ADMIN_ROLES.includes(props.user.role)
              || product.seller_id === props.user.id || product.owner_id === props.user.id)) && (<>
              <label className="btn btn-soft ml-2" htmlFor={`product-img-${product.id}`}>{t("common.add_image")}</label>
              <input id={`product-img-${product.id}`} type="file" accept="image/*" className="sr-only"
                aria-label={t("common.add_image")}
                onChange={async (e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  try { await api.uploadProductImage(product.id, file); void props.reload(); }
                  catch (err) { props.fail(err); }
                }} />
            </>)}
          </li>))}</ul>
      )}
      <section className="card max-w-2xl" aria-label={t("marketplace.cart")}>
        <h3 className="text-xl font-bold">{t("marketplace.cart")}</h3>
        {cartItems.length === 0 ? <p className="muted mt-2">{t("marketplace.cart_empty")}</p> : (
          <>
            <ul className="mt-3 space-y-3">{cartItems.map(({ product, quantity }) => (
              <li key={product.id} className="flex flex-wrap items-center gap-3">
                <span className="flex-1 font-semibold">{product.name}</span>
                <label className="flex items-center gap-2">{t("marketplace.quantity")}
                  <input className="input" style={{ width: "5rem" }} type="number" min="1"
                    aria-label={`${t("marketplace.quantity")} ${product.name}`} value={quantity}
                    onChange={(e) => setCart({ ...cart,
                      [product.id]: Math.max(1, Number(e.target.value) || 1) })} />
                </label>
                <span className="font-bold">{props.fmtNum(Number(product.price ?? 0) * quantity)}</span>
                <button type="button" className="btn btn-soft" onClick={() => {
                  const next = { ...cart }; delete next[product.id]; setCart(next);
                }}>{t("marketplace.remove")}</button>
              </li>))}</ul>
            <p className="mt-4 text-lg font-extrabold">
              {t("marketplace.total")}: {props.fmtNum(cartTotal)}
            </p>
            <p className="banner mt-3">{t("marketplace.pending_payment")}</p>
            <button type="button" className="btn mt-3" disabled={placing} onClick={async () => {
              setPlacing(true); props.setError("");
              try {
                await api.createOrder(cartItems.map((x) => ({
                  product_id: x.product.id, quantity: x.quantity })));
                setCart({});
                props.setMessage(t("marketplace.order_placed"));
                setOrders(await api.listOrders().catch(() => orders));
              } catch (err) { props.fail(err); } finally { setPlacing(false); }
            }}>{placing ? t("common.loading") : t("marketplace.place_order")}</button>
          </>
        )}
      </section>
      <section className="card max-w-2xl" aria-label={t("marketplace.my_orders")}>
        <h3 className="text-xl font-bold">{t("marketplace.my_orders")}</h3>
        {orders.length === 0 ? <p className="muted mt-2">{t("marketplace.no_orders")}</p> : (
          <ul className="mt-3 space-y-3">{orders.map((order) => (
            <li key={order.id} className="rounded-2xl border p-4" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill">{t(`marketplace.status_${order.status ?? "pending_payment"}`)}</span>
                {order.payment_status && <span className="pill pill-warn">{order.payment_status}</span>}
                <span className="muted text-sm">{props.fmtDate(order.created_at)}</span>
                <span className="flex-1" />
                {(order.total ?? order.total_amount) != null && (
                  <span className="font-extrabold">
                    {t("marketplace.total")}: {props.fmtNum(Number(order.total ?? order.total_amount))}
                  </span>
                )}
              </div>
              {order.items && order.items.length > 0 && (
                <ul className="muted mt-2 list-disc pl-5">{order.items.map((item, i) => (
                  <li key={i}>{item.product_name ?? item.product_id} × {item.quantity}</li>))}</ul>
              )}
              {(props.user && (ADMIN_ROLES.includes(props.user.role)
                || order.seller_id === props.user.id
                || (order.seller_ids ?? []).includes(props.user.id))) && (
                <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => {
                  e.preventDefault(); props.setError("");
                  const status = String(new FormData(e.currentTarget).get("status") ?? "");
                  try {
                    const updated = await api.updateOrderStatus(order.id, status);
                    setOrders(orders.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
                    props.setMessage(t("common.success_saved"));
                  } catch (err) { props.fail(err); }
                }}>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    {t("marketplace.order_status")}
                    <select name="status" className="input" defaultValue={order.status ?? "pending_payment"}
                      aria-label={t("marketplace.order_status")}>
                      {["pending_payment", "confirmed", "processing", "shipped", "delivered", "cancelled"].map((st) => (
                        <option key={st} value={st}>{t(`marketplace.status_${st}`)}</option>))}
                    </select>
                  </label>
                  <button type="submit" className="btn btn-soft">{t("marketplace.update_status")}</button>
                </form>
              )}
            </li>))}</ul>
        )}
      </section>
      <form className="card max-w-2xl" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        if (validateRequired(form.name)) { props.setError(t("common.required")); return; }
        try {
          const created = await api.createProduct({ name: form.name, category: form.category || undefined,
            price: numOrUndef(form.price), description: form.description || undefined });
          if (productImage) await api.uploadProductImage(created.id, productImage);
          setForm({ name: "", category: "", price: "", description: "" });
          setProductImage(null); void props.reload();
        } catch (err) { props.fail(err); }
      }}>
        <h3 className="text-xl font-bold">{t("marketplace.add_product")}</h3>
        <div className="field mt-3"><label htmlFor="product-name">{t("marketplace.product_name")}</label>
          <input id="product-name" className="input" required value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field"><label htmlFor="product-category">{t("marketplace.category")}</label>
            <input id="product-category" className="input" value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
          <div className="field"><label htmlFor="product-price">{t("marketplace.price")}</label>
            <input id="product-price" className="input" type="number" min="0" step="any" value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
        </div>
        <div className="field"><label htmlFor="product-desc">{t("common.description")}</label>
          <textarea id="product-desc" className="input" rows={2} value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div className="field"><label htmlFor="product-image">{t("common.add_image")}</label>
          <input id="product-image" className="input" type="file" accept="image/*"
            onChange={(e) => setProductImage(e.target.files?.[0] ?? null)} /></div>
        <button type="submit" className="btn">{t("common.add")}</button>
      </form>
    </div>
  );
}

function AnalyticsSection(props: {
  t: T; api: ApiClient; farms: Farm[]; tasks: Task[]; diagnoses: Diagnosis[];
  fmtNum: (n: number) => string; setError: (s: string) => void; fail: Fail;
}) {
  const { t, api } = props;
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [downloading, setDownloading] = useState("");
  useEffect(() => {
    api.analyticsSummary().then(setSummary).catch(() => setSummary({}));
  }, [api]);
  const LABELS: Record<string, string> = {
    total_farms: "analytics.total_farms", farms: "analytics.total_farms",
    plots: "analytics.plots", total_plots: "analytics.plots",
    diagnoses: "analytics.diagnoses", total_diagnoses: "analytics.diagnoses",
    tasks_total: "analytics.tasks_total", total_tasks: "analytics.tasks_total",
    tasks_completed: "analytics.tasks_completed",
    tasks_pending: "analytics.tasks_pending", pending_tasks: "analytics.tasks_pending",
    sensor_readings: "analytics.sensor_readings", total_sensor_readings: "analytics.sensor_readings",
    devices: "analytics.devices", total_devices: "analytics.devices",
    orders: "analytics.orders", total_orders: "analytics.orders",
    soil_samples: "analytics.soil_samples", total_soil_samples: "analytics.soil_samples",
    expert_requests: "analytics.expert_requests",
  };
  const fromSummary = Object.entries(summary ?? {})
    .filter(([k, v]) => typeof v === "number" && LABELS[k])
    .map(([k, v]) => [LABELS[k], v as number] as [string, number]);
  const seen = new Set<string>();
  const rows = (fromSummary.length > 0 ? fromSummary : [
    ["analytics.total_farms", props.farms.length],
    ["analytics.diagnoses", props.diagnoses.length],
    ["analytics.tasks_pending", props.tasks.filter((x) => x.status !== "completed").length],
    ["analytics.tasks_completed", props.tasks.filter((x) => x.status === "completed").length],
  ] as [string, number][]).filter(([key]) => !seen.has(key) && seen.add(key));
  const max = Math.max(1, ...rows.map(([, v]) => v));
  const saveReport = async (format: "csv" | "pdf") => {
    props.setError(""); setDownloading(format);
    try {
      const blob = await api.downloadReport(format);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `chiya-sathi-report.${format}`; a.click();
      URL.revokeObjectURL(url);
    } catch (err) { props.fail(err); } finally { setDownloading(""); }
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("analytics.title")}</h2>
      <h3 className="text-xl font-bold">{t("analytics.summary")}</h3>
      {summary === null ? (
        <div className="card"><p className="muted">{t("common.loading")}</p></div>
      ) : rows.every(([, v]) => v === 0) && props.farms.length === 0 ? (
        <div className="card"><p className="muted">{t("analytics.empty")}</p></div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {rows.map(([key, value]) => (
              <div key={key} className="card">
                <p className="muted text-sm font-semibold">{t(key)}</p>
                <p className="mt-1 text-3xl font-extrabold">{props.fmtNum(value)}</p>
              </div>
            ))}
          </div>
          <div className="card">
            <div role="img" aria-label={t("analytics.chart_label")} className="space-y-3">
              {rows.map(([key, value]) => (
                <div key={key} className="flex items-center gap-3">
                  <span className="w-44 shrink-0 text-sm font-semibold">{t(key)}</span>
                  <span className="h-6 rounded" style={{
                    width: `${Math.max(4, (value / max) * 55)}%`, background: "var(--primary)",
                  }} />
                  <span className="font-bold">{props.fmtNum(value)}</span>
                </div>
              ))}
            </div>
            {typeof summary.generated_at_utc === "string" && (
              <p className="muted mt-4 text-sm">
                {t("analytics.generated_at")}: {summary.generated_at_utc}
              </p>
            )}
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={downloading !== ""}
          onClick={() => void saveReport("csv")}>
          {downloading === "csv" ? t("common.loading") : t("analytics.download_report_csv")}
        </button>
        <button type="button" className="btn btn-soft" disabled={downloading !== ""}
          onClick={() => void saveReport("pdf")}>
          {downloading === "pdf" ? t("common.loading") : t("analytics.download_report_pdf")}
        </button>
      </div>
    </div>
  );
}

function ActivitySection(props: { t: T; activity: ActivityItem[]; fmtDate: (v?: string | null) => string }) {
  const { t } = props;
  const [filter, setFilter] = useState("");
  const visible = props.activity.filter((a) =>
    `${a.type ?? a.activity_type ?? ""} ${a.description ?? ""}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("activity.title")}</h2>
      <div className="field max-w-md"><label htmlFor="activity-filter">{t("activity.filter")}</label>
        <input id="activity-filter" className="input" type="search" value={filter}
          onChange={(e) => setFilter(e.target.value)} /></div>
      {visible.length === 0 ? <div className="card"><p className="muted">{t("activity.empty")}</p></div> : (
        <ol className="card space-y-4">{visible.map((item) => (
          <li key={item.id} className="border-l-4 pl-4" style={{ borderColor: "var(--primary)" }}>
            <p className="font-semibold">{item.type ?? item.activity_type}</p>
            {item.description && <p>{item.description}</p>}
            <p className="muted text-sm">{props.fmtDate(item.created_at)}</p>
          </li>))}</ol>
      )}
    </div>
  );
}

function SearchSection(props: { t: T; api: ApiClient; setError: (s: string) => void; fail: Fail }) {
  const { t, api } = props;
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState<SearchType>("all");
  const [results, setResults] = useState<SearchResultItem[] | null>(null);
  const [recent, setRecent] = useState<string[]>(() => readJson<string[]>("chiya-recent-searches", []));
  const run = async (value: string, type: SearchType = searchType) => {
    if (!value.trim()) return;
    props.setError("");
    const next = [value, ...recent.filter((x) => x !== value)].slice(0, 8);
    setRecent(next); localStorage.setItem("chiya-recent-searches", JSON.stringify(next));
    try { setResults(await api.search(value, type)); } catch (err) { props.fail(err); }
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("nav.search")}</h2>
      <form className="flex max-w-2xl items-end gap-2" role="search"
        onSubmit={(e) => { e.preventDefault(); void run(query); }}>
        <div className="flex-1"><label htmlFor="search-query">{t("nav.search")}</label>
          <input id="search-query" className="input" type="search" autoFocus
            placeholder={t("search.placeholder")} value={query}
            onChange={(e) => setQuery(e.target.value)} /></div>
        <button type="submit" className="btn">{t("common.search")}</button>
      </form>
      <div role="group" aria-label={t("search.filter_type")} className="flex flex-wrap gap-2">
        {(["all", "farm", "plot", "task", "diagnosis"] as SearchType[]).map((type) => (
          <button key={type} type="button" aria-pressed={searchType === type}
            className={searchType === type ? "btn" : "btn btn-soft"}
            onClick={() => { setSearchType(type); if (query.trim()) void run(query, type); }}>
            {t(`search.type_${type}`)}
          </button>
        ))}
      </div>
      {recent.length > 0 && (
        <div><p className="font-semibold">{t("search.recent")}</p>
          <div className="mt-2 flex flex-wrap gap-2">{recent.map((item) => (
            <button key={item} type="button" className="btn btn-soft"
              onClick={() => { setQuery(item); void run(item); }}>{item}</button>))}</div></div>
      )}
      {results !== null && (
        <section aria-label={t("search.results")}>
          <h3 className="text-xl font-bold">{t("search.results")}</h3>
          {results.length === 0 ? <p className="muted mt-2">{t("search.empty")}</p> : (
            <ul className="mt-3 space-y-3">{results.map((r) => (
              <li key={r.id} className="card">
                <p className="font-semibold">{r.title ?? r.name}</p>
                {r.type && <span className="pill">{t(`search.type_${r.type}`)}</span>}
                {r.description && <p className="muted mt-1">{r.description}</p>}
              </li>))}</ul>
          )}
        </section>
      )}
    </div>
  );
}

function AssistantSection(props: {
  t: T; api: ApiClient; locale: Locale; setError: (s: string) => void; fail: Fail;
}) {
  const { t, api } = props;
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("assistant.title")}</h2>
      <div className="card max-w-2xl">
        <p className="muted">{t("assistant.empty")}</p>
        <form className="mt-4" onSubmit={async (e) => {
          e.preventDefault();
          if (!question.trim()) return;
          setBusy(true); props.setError("");
          try { setAnswer(await api.askAssistant(question.trim(), props.locale)); }
          catch (err) { props.fail(err); } finally { setBusy(false); }
        }}>
          <div className="field"><label htmlFor="assistant-q">{t("assistant.title")}</label>
            <textarea id="assistant-q" className="input" rows={3}
              placeholder={t("assistant.placeholder")} value={question}
              onChange={(e) => setQuestion(e.target.value)} /></div>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? t("common.loading") : t("assistant.ask")}
          </button>
        </form>
        {answer && (
          <div className="mt-5" role="status">
            <h3 className="font-bold">{t("assistant.answer")}</h3>
            {answer.answer
              ? <p className="mt-2 whitespace-pre-wrap">{answer.answer}</p>
              : <p className="banner mt-2">{t(answer.message_key ?? "assistant.not_configured")}</p>}
            {answer.confidence != null && (
              <p className="muted mt-2 text-sm">
                {t("assistant.confidence")}: {String(answer.confidence)}
              </p>
            )}
            <h4 className="mt-4 font-bold">{t("assistant.citations")}</h4>
            {answer.citations && answer.citations.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5">{answer.citations.map((c, i) => (
                <li key={i}>
                  {c.url
                    ? <a className="underline" href={c.url} target="_blank" rel="noreferrer">
                        {c.title ?? c.source ?? c.url}</a>
                    : <span>{c.title ?? c.source}</span>}
                  {c.snippet && <span className="muted"> — {c.snippet}</span>}
                </li>))}</ul>
            ) : <p className="muted mt-2 text-sm">{t("assistant.no_citations")}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function LearningSection(props: {
  t: T; api: ApiClient; setError: (s: string) => void;
  setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string;
}) {
  const { t, api } = props;
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const [selected, setSelected] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const refreshProgress = useCallback(() => {
    api.learningProgress().then(setProgress)
      .catch(() => setProgress({ completed_lesson_ids: [] }));
  }, [api]);
  useEffect(() => {
    api.listLessons().then(setLessons).catch(() => setLessons([]));
    refreshProgress();
  }, [api, refreshProgress]);
  const completed = new Set(progress?.completed_lesson_ids ?? []);
  const total = progress?.total_count ?? lessons?.length ?? 0;
  const done = progress?.completed_count ?? completed.size;
  const percent = progress?.percent ?? (total > 0 ? Math.round((done / total) * 100) : 0);
  const open = async (lesson: Lesson) => {
    setSelected(lesson);
    if (!lesson.body && !lesson.content) {
      try { setSelected(await api.getLesson(lesson.id)); } catch (err) { props.fail(err); }
    }
  };
  const markComplete = async (lesson: Lesson) => {
    props.setError("");
    try {
      await api.completeLesson(lesson.id);
      props.setMessage(t("learning.completed"));
      refreshProgress();
    } catch (err) { props.fail(err); }
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("learning.title")}</h2>
      <section className="card max-w-3xl" aria-label={t("learning.progress")}>
        <h3 className="text-xl font-bold">{t("learning.progress")}</h3>
        <p className="muted mt-1">
          {t("learning.progress_text", {
            done: props.fmtNum(done), total: props.fmtNum(total),
            percent: props.fmtNum(percent),
          })}
        </p>
        <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
          aria-label={t("learning.progress")}
          className="mt-3 h-4 overflow-hidden rounded-full" style={{ background: "var(--line)" }}>
          <div className="h-full rounded-full"
            style={{ width: `${Math.min(100, Math.max(0, percent))}%`, background: "var(--primary)" }} />
        </div>
      </section>
      {selected ? (
        <article className="card max-w-3xl">
          <button type="button" className="btn btn-soft" onClick={() => setSelected(null)}>
            ← {t("common.back")}
          </button>
          <h3 className="mt-4 text-2xl font-extrabold">{selected.title}</h3>
          <p className="muted mt-1 text-sm">
            {selected.category}
            {selected.duration_minutes != null
              ? ` · ${t("learning.minutes", { count: props.fmtNum(selected.duration_minutes) })}` : ""}
          </p>
          {(selected.summary ?? selected.description) && (
            <p className="mt-3 font-semibold">{selected.summary ?? selected.description}</p>
          )}
          <div className="mt-3 whitespace-pre-wrap">{selected.body ?? selected.content}</div>
          {completed.has(selected.id)
            ? <p className="mt-4"><span className="pill">✓ {t("learning.completed")}</span></p>
            : (
              <button type="button" className="btn mt-4"
                onClick={() => void markComplete(selected)}>
                {t("learning.mark_complete")}
              </button>
            )}
        </article>
      ) : lessons === null ? (
        <div className="card"><p className="muted">{t("common.loading")}</p></div>
      ) : lessons.length === 0 ? (
        <div className="card"><p>{t("learning.empty")}</p>
          <p className="muted mt-2">{t("learning.note")}</p></div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{lessons.map((lesson) => (
          <li key={lesson.id} className="card">
            <p className="font-bold">{lesson.title}</p>
            {lesson.category && <span className="pill mt-2">{lesson.category}</span>}
            {completed.has(lesson.id) && (
              <span className="pill mt-2 ml-2">✓ {t("learning.completed")}</span>
            )}
            {(lesson.summary ?? lesson.description) && (
              <p className="muted mt-2">{lesson.summary ?? lesson.description}</p>
            )}
            {lesson.duration_minutes != null && (
              <p className="muted mt-2 text-sm">
                {t("learning.minutes", { count: props.fmtNum(lesson.duration_minutes) })}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => void open(lesson)}>
                {t("learning.read")}
              </button>
              {!completed.has(lesson.id) && (
                <button type="button" className="btn btn-soft"
                  onClick={() => void markComplete(lesson)}>
                  {t("learning.mark_complete")}
                </button>
              )}
            </div>
          </li>))}</ul>
      )}
    </div>
  );
}

function AdminSection(props: {
  t: T; api: ApiClient; setError: (s: string) => void;
  setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [tr, setTr] = useState({ locale: "ne" as Locale, key: "", value: "" });
  const [roleBusy, setRoleBusy] = useState<string>("");
  useEffect(() => {
    api.adminStats().then(setStats).catch(() => setStats({}));
    api.adminUsers().then(setUsers).catch(() => setUsers([]));
    api.adminAudit().then(setAudit).catch(() => setAudit([]));
  }, [api]);
  const statEntries = Object.entries(stats ?? {})
    .filter(([, v]) => typeof v === "number" || typeof v === "string");
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">🛡 {t("admin.title")}</h2>
      <section aria-label={t("admin.stats")}>
        <h3 className="text-xl font-bold">{t("admin.stats")}</h3>
        {stats === null ? <p className="muted mt-2">{t("common.loading")}</p> : (
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statEntries.map(([key, value]) => (
              <div key={key} className="card">
                <p className="muted text-sm">{t(`admin.stat_${key}`)}</p>
                <p className="mt-1 text-3xl font-extrabold">
                  {typeof value === "number" ? props.fmtNum(value) : String(value)}
                </p>
              </div>))}
          </div>
        )}
      </section>
      <section className="card overflow-x-auto" aria-label={t("admin.users")}>
        <h3 className="text-xl font-bold">{t("admin.users")}</h3>
        {users.length === 0 ? <p className="muted mt-2">{t("admin.no_users")}</p> : (
          <table className="mt-3">
            <thead><tr>
              <th>{t("common.name")}</th><th>{t("auth.email")}</th>
              <th>{t("admin.role")}</th><th>{t("auth.district")}</th><th>{t("common.date")}</th>
            </tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.id}>
                <td>{u.first_name} {u.last_name}</td><td>{u.email}</td>
                <td>
                  <label className="sr-only" htmlFor={`role-${u.id}`}>{t("admin.change_role")}</label>
                  <select id={`role-${u.id}`} className="input" value={u.role}
                    disabled={roleBusy === u.id}
                    onChange={async (e) => {
                      const role = e.target.value as Role;
                      setRoleBusy(u.id); props.setError("");
                      try {
                        const updated = await api.updateUserRole(u.id, role);
                        setUsers((prev) => prev.map((x) =>
                          x.id === u.id ? { ...x, role: updated.role ?? role } : x));
                        props.setMessage(t("admin.role_updated"));
                      } catch (err) { props.fail(err); }
                      finally { setRoleBusy(""); }
                    }}>
                    {(["farmer", "farm_manager", "agricultural_expert",
                      "agricultural_administrator", "iot_administrator",
                      "platform_administrator"] as Role[]).map((role) => (
                      <option key={role} value={role}>{t(`role.${role}`)}</option>
                    ))}
                    {!["farmer", "farm_manager", "agricultural_expert",
                      "agricultural_administrator", "iot_administrator",
                      "platform_administrator"].includes(u.role) && (
                      <option value={u.role}>{u.role}</option>
                    )}
                  </select>
                </td>
                <td>{u.district ?? "—"}</td><td>{props.fmtDate(u.created_at)}</td>
              </tr>))}</tbody>
          </table>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card" onSubmit={async (e) => {
          e.preventDefault(); props.setError("");
          if (validateRequired(tr.key) || validateRequired(tr.value)) {
            props.setError(t("common.required")); return;
          }
          try {
            await api.setTranslation(tr.locale, tr.key.trim(), tr.value);
            props.setMessage(t("admin.translation_saved"));
            setTr({ ...tr, key: "", value: "" });
          } catch (err) { props.fail(err); }
        }}>
          <h3 className="text-xl font-bold">{t("admin.translations")}</h3>
          <div className="field mt-3"><label htmlFor="tr-locale">{t("settings.language")}</label>
            <select id="tr-locale" className="input" value={tr.locale}
              onChange={(e) => setTr({ ...tr, locale: e.target.value as Locale })}>
              {locales.map((l) => (
                <option key={l} value={l}>{l === "en" ? "English" : l === "ne" ? "नेपाली" : "हिन्दी"}</option>))}
            </select></div>
          <div className="field"><label htmlFor="tr-key">{t("admin.translation_key")}</label>
            <input id="tr-key" className="input" required placeholder="nav.dashboard"
              value={tr.key} onChange={(e) => setTr({ ...tr, key: e.target.value })} /></div>
          <div className="field"><label htmlFor="tr-value">{t("admin.translation_value")}</label>
            <input id="tr-value" className="input" required value={tr.value}
              onChange={(e) => setTr({ ...tr, value: e.target.value })} /></div>
          <button type="submit" className="btn">{t("admin.save_translation")}</button>
        </form>
        <section className="card" aria-label={t("admin.audit")}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xl font-bold">{t("admin.audit")}</h3>
            <button type="button" className="btn btn-soft" onClick={async () => {
              props.setError("");
              try {
                const blob = await api.downloadAuditCsv();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url; a.download = "chiya-sathi-audit.csv"; a.click();
                URL.revokeObjectURL(url);
              } catch (err) { props.fail(err); }
            }}>{t("admin.audit_export")}</button>
            <button type="button" className="btn btn-soft" onClick={async () => {
              props.setError("");
              try {
                const blob = await api.downloadVerifiedDiagnosesCsv();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url; a.download = "chiya-sathi-verified-diagnoses.csv"; a.click();
                URL.revokeObjectURL(url);
              } catch (err) { props.fail(err); }
            }}>{t("admin.verified_diagnoses_export")}</button>
          </div>
          {audit.length === 0 ? <p className="muted mt-2">{t("admin.no_audit")}</p> : (
            <ul className="mt-3 space-y-3">{audit.slice(0, 30).map((entry) => (
              <li key={entry.id} className="border-l-4 pl-3" style={{ borderColor: "var(--primary)" }}>
                <p className="font-semibold">{entry.action ?? entry.summary}</p>
                <p className="muted text-sm">
                  {entry.entity_type}{entry.entity_id ? ` · ${entry.entity_id}` : ""}
                  {" · "}{props.fmtDate(entry.created_at)}
                </p>
                {entry.summary && entry.action && <p className="muted text-sm">{entry.summary}</p>}
              </li>))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}


function textList(value: string | string[] | null | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value.map(String) : [value];
}

function DiseaseLibrarySection(props: {
  t: T; api: ApiClient; setError: (s: string) => void; fail: Fail;
}) {
  const { t, api } = props;
  const [diseases, setDiseases] = useState<DiseaseEntry[] | null>(null);
  const [selected, setSelected] = useState<DiseaseEntry | null>(null);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    api.listDiseases().then(setDiseases).catch(() => setDiseases([]));
  }, [api]);
  const open = async (entry: DiseaseEntry) => {
    setSelected(entry); props.setError("");
    try { setSelected(await api.getDisease(entry.id)); }
    catch (err) { props.fail(err); }
  };
  const visible = (diseases ?? []).filter((d) =>
    `${d.name ?? d.title ?? ""} ${d.scientific_name ?? ""} ${d.category ?? ""}`
      .toLowerCase().includes(filter.toLowerCase()));
  const detailBlock = (labelKey: string, value: string | string[] | null | undefined) => {
    const items = textList(value);
    if (items.length === 0) return null;
    return (
      <div className="mt-4">
        <h4 className="font-bold">{t(labelKey)}</h4>
        {items.length === 1
          ? <p className="mt-1 whitespace-pre-wrap">{items[0]}</p>
          : <ul className="mt-1 list-disc space-y-1 pl-5">
              {items.map((item, i) => <li key={i}>{item}</li>)}
            </ul>}
      </div>
    );
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">🦠 {t("disease.title")}</h2>
      <p className="banner" role="note">{t("disease.disclaimer")}</p>
      {selected ? (
        <article className="card max-w-3xl">
          <button type="button" className="btn btn-soft" onClick={() => setSelected(null)}>
            ← {t("common.back")}
          </button>
          <h3 className="mt-4 text-2xl font-extrabold">{selected.name ?? selected.title}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {selected.category && <span className="pill">{selected.category}</span>}
            {selected.severity && (
              <span className="pill pill-warn">{t("disease.severity")}: {selected.severity}</span>
            )}
          </div>
          {selected.scientific_name && (
            <p className="muted mt-2 text-sm">
              {t("disease.scientific_name")}: <em>{selected.scientific_name}</em>
            </p>
          )}
          {(selected.summary ?? selected.description) && (
            <p className="mt-3 whitespace-pre-wrap">{selected.summary ?? selected.description}</p>
          )}
          {detailBlock("disease.symptoms", selected.symptoms)}
          {detailBlock("disease.causes", selected.causes ?? selected.conditions)}
          {detailBlock("disease.management", selected.management ?? selected.treatment)}
          {detailBlock("disease.prevention", selected.prevention)}
          {selected.sources && selected.sources.length > 0 && (
            <div className="mt-4">
              <h4 className="font-bold">{t("assistant.citations")}</h4>
              <ul className="muted mt-1 list-disc space-y-1 pl-5 text-sm">
                {selected.sources.map((source, i) => <li key={i}>{source}</li>)}
              </ul>
            </div>
          )}
        </article>
      ) : diseases === null ? (
        <div className="card"><p className="muted">{t("common.loading")}</p></div>
      ) : diseases.length === 0 ? (
        <div className="card"><p>{t("disease.empty")}</p></div>
      ) : (
        <>
          <div className="field max-w-md">
            <label htmlFor="disease-filter">{t("common.search")}</label>
            <input id="disease-filter" className="input" type="search" value={filter}
              placeholder={t("search.placeholder")}
              onChange={(e) => setFilter(e.target.value)} />
          </div>
          {visible.length === 0
            ? <div className="card"><p className="muted">{t("search.empty")}</p></div>
            : (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((disease) => (
                  <li key={disease.id} className="card">
                    <p className="text-lg font-bold">{disease.name ?? disease.title}</p>
                    {disease.scientific_name && (
                      <p className="muted text-sm"><em>{disease.scientific_name}</em></p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {disease.category && <span className="pill">{disease.category}</span>}
                      {disease.severity && (
                        <span className="pill pill-warn">
                          {t("disease.severity")}: {disease.severity}
                        </span>
                      )}
                    </div>
                    {(disease.summary ?? disease.description) && (
                      <p className="muted mt-2">{disease.summary ?? disease.description}</p>
                    )}
                    {textList(disease.symptoms).length > 0 && (
                      <p className="mt-2 text-sm">
                        <span className="font-semibold">{t("disease.symptoms")}: </span>
                        {textList(disease.symptoms).join("; ")}
                      </p>
                    )}
                    <button type="button" className="btn mt-3"
                      onClick={() => void open(disease)}>
                      {t("common.view")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </>
      )}
    </div>
  );
}

function SeasonalCalendarSection(props: {
  t: T; api: ApiClient; locale: Locale; setError: (s: string) => void; fail: Fail;
}) {
  const { t, api } = props;
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [calendar, setCalendar] = useState<SeasonalCalendar | null>(null);
  useEffect(() => {
    let cancelled = false;
    setCalendar(null);
    api.seasonalCalendar(month)
      .then((data) => { if (!cancelled) setCalendar(data); })
      .catch((err) => { if (!cancelled) { setCalendar({ month, entries: [] }); props.fail(err); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, month]);
  const monthName = (m: number) => {
    const tag = props.locale === "ne" ? "ne-NP" : props.locale === "hi" ? "hi-IN" : "en-GB";
    return new Intl.DateTimeFormat(tag, { month: "long" }).format(new Date(2026, m - 1, 1));
  };
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">🗓 {t("calendar.title")}</h2>
      <p className="muted max-w-3xl">{t("calendar.note")}</p>
      <div className="card max-w-md">
        <div className="field">
          <label htmlFor="calendar-month">{t("calendar.month")}</label>
          <select id="calendar-month" className="input" value={month}
            onChange={(e) => { props.setError(""); setMonth(Number(e.target.value)); }}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{monthName(m)}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("calendar.month")}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <button key={m} type="button" aria-pressed={month === m}
              className={month === m ? "btn" : "btn btn-soft"}
              onClick={() => { props.setError(""); setMonth(m); }}>
              {monthName(m).slice(0, 3)}
            </button>
          ))}
        </div>
      </div>
      {calendar === null ? (
        <div className="card"><p className="muted">{t("common.loading")}</p></div>
      ) : calendar.entries.length === 0 ? (
        <div className="card"><p>{t("calendar.empty")}</p></div>
      ) : (
        <section aria-label={`${t("calendar.title")} — ${monthName(month)}`}>
          <h3 className="text-xl font-bold">{monthName(month)}</h3>
          <ul className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {calendar.entries.map((entry, i) => (
              <li key={entry.id ?? i} className="card">
                <p className="font-bold">{entry.title ?? entry.activity ?? entry.name}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {entry.crop && <span className="pill">{t(`crop.${entry.crop}`)}</span>}
                  {entry.category && <span className="pill">{entry.category}</span>}
                  {entry.timing && <span className="pill pill-warn">{entry.timing}</span>}
                </div>
                {entry.description && <p className="muted mt-2">{entry.description}</p>}
                {entry.notes && <p className="mt-2 text-sm">{entry.notes}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ManureToolSection(props: {
  t: T; api: ApiClient; setError: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string;
}) {
  const { t, api } = props;
  const [form, setForm] = useState({
    area_ha: "4", crop: "250", manure_type: "50",
    soil_ph: "", organic_matter_percent: "",
  });
  const [result, setResult] = useState<ManureCalculateResult | null>(null);
  const [busy, setBusy] = useState(false);
  const numericRows: [string, number | undefined][] = result ? [
    ["tools.recommended_kg", result.recommended_kg],
    ["tools.recommended_tonnes", result.recommended_tonnes],
    ["tools.rate_kg_per_ha", result.rate_kg_per_ha],
    ["tools.rate_tonnes_per_ha", result.rate_tonnes_per_ha],
  ] : [];
  const extraNumbers = result
    ? Object.entries(result).filter(([key, value]) =>
        typeof value === "number" &&
        !["area_ha", "recommended_kg", "recommended_tonnes",
          "rate_kg_per_ha", "rate_tonnes_per_ha"].includes(key))
    : [];
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">🧮 {t("tools.title")}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card" onSubmit={async (e) => {
          e.preventDefault(); props.setError("");
          const area = Number(form.area_ha);
          if (!Number.isFinite(area) || area <= 0) {
            props.setError(t("common.invalid_number")); return;
          }
          setBusy(true);
          try {
            setResult(await api.calculateManure({
              area_ha: area,
              crop: form.crop,
              manure_type: form.manure_type,
              ...(numOrUndef(form.soil_ph) !== undefined
                ? { soil_ph: numOrUndef(form.soil_ph) } : {}),
              ...(numOrUndef(form.organic_matter_percent) !== undefined
                ? { organic_matter_percent: numOrUndef(form.organic_matter_percent) } : {}),
            }));
          } catch (err) { props.fail(err); } finally { setBusy(false); }
        }}>
          <h3 className="text-xl font-bold">{t("tools.manure_title")}</h3>
          <p className="muted mt-1 text-sm">{t("tools.manure_note")}</p>
          <div className="field mt-4">
            <label htmlFor="manure-area">{t("tools.area_ropani")}</label>
            <input id="manure-area" className="input" type="number" min="0" step="0.01"
              required value={form.area_ha}
              onChange={(e) => setForm({ ...form, area_ha: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="manure-crop">{t("tools.rate_kg_per_ropani")}</label>
            <input id="manure-crop" className="input" type="number" min="0" step="1"
              required value={form.crop}
              onChange={(e) => setForm({ ...form, crop: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="manure-type">{t("tools.bag_kg")}</label>
            <input id="manure-type" className="input" type="number" min="0" step="1"
              value={form.manure_type}
              onChange={(e) => setForm({ ...form, manure_type: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="manure-ph">{t("tools.soil_ph_optional")}</label>
            <input id="manure-ph" className="input" type="number" min="0" max="14" step="0.1"
              value={form.soil_ph}
              onChange={(e) => setForm({ ...form, soil_ph: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="manure-om">{t("tools.organic_matter_optional")}</label>
            <input id="manure-om" className="input" type="number" min="0" max="100" step="0.1"
              value={form.organic_matter_percent}
              onChange={(e) => setForm({ ...form, organic_matter_percent: e.target.value })} />
          </div>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? t("common.loading") : t("tools.calculate")}
          </button>
        </form>
        <section className="card" aria-label={t("tools.result")}>
          <h3 className="text-xl font-bold">{t("tools.result")}</h3>
          {!result ? (
            <p className="muted mt-2">{t("tools.manure_note")}</p>
          ) : (
            <div role="status">
              {result.message_key && <p className="banner mt-3">{t(result.message_key)}</p>}
              <dl className="mt-3 space-y-2">
                {numericRows.filter(([, value]) => value != null).map(([key, value]) => (
                  <div key={key} className="flex flex-wrap justify-between gap-2">
                    <dt className="muted">{t(key)}</dt>
                    <dd className="font-extrabold">{props.fmtNum(Number(value))}</dd>
                  </div>
                ))}
                {extraNumbers.map(([key, value]) => (
                  <div key={key} className="flex flex-wrap justify-between gap-2">
                    <dt className="muted">{key.replaceAll("_", " ")}</dt>
                    <dd className="font-semibold">{props.fmtNum(Number(value))}</dd>
                  </div>
                ))}
              </dl>
              {textList(result.recommendations).length > 0 && (
                <ul className="mt-4 list-disc space-y-1 pl-5">
                  {textList(result.recommendations).map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              )}
              {[...textList(result.notes), ...textList(result.warnings)].map((item, i) => (
                <p key={i} className="muted mt-2 text-sm">{item}</p>
              ))}
              {result.sources && result.sources.length > 0 && (
                <>
                  <h4 className="mt-4 font-bold">{t("assistant.citations")}</h4>
                  <ul className="muted mt-1 list-disc space-y-1 pl-5 text-sm">
                    {result.sources.map((source, i) => <li key={i}>{source}</li>)}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function SettingsSection(props: {
  t: T; api: ApiClient; user: User | null; setUser: (u: User | null) => void;
  prefs: Prefs; setPrefs: (p: Prefs) => void; locale: Locale;
  changeLocale: (l: Locale) => void; farms: Farm[]; pendingCount: number;
  lastSynced: string; fmtDate: (v?: string | null) => string;
  setError: (s: string) => void; setMessage: (s: string) => void; fail: Fail;
  logout: () => void;
  setConfirmAction: (a: null | { textKey: string; run: () => void }) => void;
  restartTour: () => void; demo: boolean;
}) {
  const { t, api, prefs } = props;
  const [profile, setProfile] = useState({
    first_name: props.user?.first_name ?? "", last_name: props.user?.last_name ?? "",
    phone: props.user?.phone ?? "", district: props.user?.district ?? "",
  });
  const set = (patch: Partial<Prefs>) => props.setPrefs({ ...prefs, ...patch });
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [totpSecret, setTotpSecret] = useState("");
  const [totpUrl, setTotpUrl] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpEnabled, setTotpEnabled] = useState(
    Boolean(props.user?.totp_enabled ?? props.user?.two_factor_enabled));
  const savedQuiet = (props.user?.preferences?.quiet_hours ?? {}) as
    { start?: string; end?: string };
  const [quiet, setQuiet] = useState({
    start: savedQuiet.start ?? "22:00", end: savedQuiet.end ?? "06:00",
  });
  const [sessions, setSessions] = useState<AuthSession[] | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreResult, setRestoreResult] = useState<string>("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  useEffect(() => {
    api.listSessions().then(setSessions).catch(() => setSessions([]));
  }, [api]);
  const toggle = (id: string, labelKey: string, value: boolean, onChange: (v: boolean) => void) => (
    <label htmlFor={id} className="flex items-center gap-3 font-normal">
      <input id={id} type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {t(labelKey)}
    </label>
  );
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("nav.settings")}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card" onSubmit={async (e) => {
          e.preventDefault(); props.setError("");
          try {
            const updated = await api.updateMe(profile);
            props.setUser(updated); props.setMessage(t("common.success_saved"));
          } catch (err) { props.fail(err); }
        }}>
          <h3 className="text-xl font-bold">{t("settings.profile")}</h3>
          <div className="mt-3 flex items-center gap-3">
            {api.uploadUrl(props.user?.avatar_url ?? props.user?.avatar_path) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={api.uploadUrl(props.user?.avatar_url ?? props.user?.avatar_path) ?? ""}
                alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : <span className="text-4xl" aria-hidden="true">👤</span>}
            <div>
              <label htmlFor="avatar-upload">{t("profile.avatar")}</label>
              <input id="avatar-upload" className="input" type="file" accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0]; if (!file) return;
                  props.setError("");
                  try {
                    const updated = await api.uploadAvatar(file);
                    props.setUser({ ...(props.user as User), ...updated });
                    props.setMessage(t("common.success_saved"));
                  } catch (err) { props.fail(err); }
                }} />
            </div>
          </div>
          {props.user && (
            <p className="muted mt-1 text-sm">
              {props.user.email} · {t("profile.role")}: {t(`role.${props.user.role}`)}
              {props.user.created_at ? ` · ${t("profile.member_since")}: ${props.fmtDate(props.user.created_at)}` : ""}
            </p>
          )}
          <div className="field mt-3"><label htmlFor="profile-first">{t("auth.first_name")}</label>
            <input id="profile-first" className="input" value={profile.first_name}
              onChange={(e) => setProfile({ ...profile, first_name: e.target.value })} /></div>
          <div className="field"><label htmlFor="profile-last">{t("auth.last_name")}</label>
            <input id="profile-last" className="input" value={profile.last_name}
              onChange={(e) => setProfile({ ...profile, last_name: e.target.value })} /></div>
          <div className="field"><label htmlFor="profile-phone">{t("auth.phone")}</label>
            <input id="profile-phone" className="input" type="tel" value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
          <div className="field"><label htmlFor="profile-district">{t("auth.district")}</label>
            <input id="profile-district" className="input" value={profile.district}
              onChange={(e) => setProfile({ ...profile, district: e.target.value })} /></div>
          <button type="submit" className="btn">{t("common.save")}</button>
        </form>

        <section className="card" aria-label={t("settings.completeness")}>
          <h3 className="text-xl font-bold">{t("settings.completeness")}</h3>
          <p className="muted mt-1 text-sm">{t("settings.completeness_note")}</p>
          {(() => {
            const checks: [string, boolean][] = [
              ["auth.first_name", Boolean(profile.first_name.trim())],
              ["auth.last_name", Boolean(profile.last_name.trim())],
              ["auth.email", Boolean(props.user?.email)],
              ["auth.phone", Boolean(profile.phone.trim())],
              ["auth.district", Boolean(profile.district.trim())],
              ["profile.avatar", Boolean(props.user?.avatar_url ?? props.user?.avatar_path)],
              ["settings.language", Boolean(props.locale)],
              ["settings.two_factor", totpEnabled],
            ];
            const done = checks.filter(([, ok]) => ok).length;
            const percent = Math.round((done / checks.length) * 100);
            return (<>
              <p className="mt-3 text-2xl font-extrabold">{percent}%</p>
              <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
                aria-label={t("settings.completeness")}
                className="mt-2 h-3 overflow-hidden rounded-full" style={{ background: "var(--line)" }}>
                <div className="h-full" style={{ width: `${percent}%`, background: "var(--primary)" }} />
              </div>
              <ul className="mt-3 space-y-1 text-sm">{checks.map(([key, ok]) => (
                <li key={key}>{ok ? "✓" : "○"} {t(key)}
                  {!ok && <span className="pill pill-warn ml-2">{t("settings.missing")}</span>}
                </li>))}</ul>
              {percent === 100 && <p className="mt-2 font-semibold">✓ {t("settings.complete")}</p>}
            </>);
          })()}
        </section>

        <section className="card" aria-label={t("settings.appearance")}>
          <h3 className="text-xl font-bold">{t("settings.appearance")}</h3>
          <div className="field mt-3"><label htmlFor="settings-language">{t("settings.language")}</label>
            <select id="settings-language" className="input" value={props.locale}
              onChange={(e) => props.changeLocale(e.target.value as Locale)}>
              {locales.map((l) => (
                <option key={l} value={l}>{l === "en" ? "English" : l === "ne" ? "नेपाली" : "हिन्दी"}</option>))}
            </select></div>
          <div className="field"><label htmlFor="settings-theme">{t("settings.dark_mode")}</label>
            <select id="settings-theme" className="input" value={prefs.theme}
              onChange={(e) => set({ theme: e.target.value as Prefs["theme"] })}>
              <option value="system">{t("settings.theme_system")}</option>
              <option value="light">{t("settings.theme_light")}</option>
              <option value="dark">{t("settings.theme_dark")}</option>
            </select></div>
          <div className="field"><label htmlFor="settings-font">{t("settings.font_size")}</label>
            <select id="settings-font" className="input" value={prefs.fontScale}
              onChange={(e) => set({ fontScale: e.target.value })}>
              <option value="1">{t("settings.font_normal")}</option>
              <option value="1.125">{t("settings.font_large")}</option>
              <option value="1.25">{t("settings.font_extra_large")}</option>
            </select></div>
          <div className="space-y-3">
            {toggle("pref-motion", "settings.reduced_motion", prefs.reducedMotion,
              (v) => set({ reducedMotion: v }))}
            {toggle("pref-contrast", "settings.high_contrast", prefs.highContrast,
              (v) => set({ highContrast: v }))}
          </div>
          <button type="button" className="btn btn-soft mt-4" onClick={props.restartTour}>
            {t("onboarding.restart_tour")}
          </button>
        </section>

        <section className="card" aria-label={t("settings.farm_preferences")}>
          <h3 className="text-xl font-bold">{t("settings.farm_preferences")}</h3>
          <div className="field mt-3"><label htmlFor="default-farm">{t("settings.default_farm")}</label>
            <select id="default-farm" className="input" value={prefs.defaultFarmId}
              onChange={(e) => set({ defaultFarmId: e.target.value })}>
              <option value="">{t("common.select")}</option>
              {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></div>
          <div className="field"><label htmlFor="settings-units">{t("settings.units")}</label>
            <select id="settings-units" className="input" value={prefs.units}
              onChange={(e) => set({ units: e.target.value })}>
              <option value="metric">{t("settings.units_metric")}</option>
              <option value="imperial">{t("settings.units_imperial")}</option>
            </select></div>
          <div className="field"><label htmlFor="settings-timezone">{t("settings.timezone")}</label>
            <select id="settings-timezone" className="input" value={prefs.timezone}
              onChange={(e) => set({ timezone: e.target.value })}>
              <option value="Asia/Kathmandu">Asia/Kathmandu</option>
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="Europe/London">Europe/London</option>
              <option value="UTC">UTC</option>
            </select></div>
          <h4 className="mt-4 font-bold">{t("settings.offline")}</h4>
          <p className="muted mt-1 text-sm">
            {t("common.last_synced")}: {props.lastSynced ? props.fmtDate(props.lastSynced) : "—"}
            {" · "}{t("common.pending_sync", { count: props.pendingCount })}
          </p>
        </section>

        <section className="card" aria-label={t("settings.notifications_pref")}>
          <h3 className="text-xl font-bold">{t("settings.notifications_pref")}</h3>
          <div className="mt-3 space-y-3">
            {toggle("notify-soil", "nav.soil", prefs.notifySoil, (v) => set({ notifySoil: v }))}
            {toggle("notify-weather", "nav.weather", prefs.notifyWeather, (v) => set({ notifyWeather: v }))}
            {toggle("notify-tasks", "nav.tasks", prefs.notifyTasks, (v) => set({ notifyTasks: v }))}
            {toggle("notify-expert", "nav.expert", prefs.notifyExpert, (v) => set({ notifyExpert: v }))}
          </div>
          <h4 className="mt-5 font-bold">{t("settings.privacy")}</h4>
          <div className="mt-3 space-y-3">
            {toggle("share-data", "settings.data_sharing", prefs.dataSharing, (v) => set({ dataSharing: v }))}
            {toggle("expert-access", "settings.expert_access", prefs.expertAccess, (v) => set({ expertAccess: v }))}
          </div>
        </section>

        <section className="card" aria-label={t("export.title")}>
          <h3 className="text-xl font-bold">{t("export.title")}</h3>
          <p className="muted mt-1 text-sm">{t("export.note")}</p>
          <p className="muted mt-1 text-sm">{t("export.backup_note")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={async () => {
              try {
                const data = await api.exportMyData();
                download("chiya-sathi-my-data.json", JSON.stringify(data, null, 2), "application/json");
              } catch (err) { props.fail(err); }
            }}>{t("export.download_json")}</button>
            <button type="button" className="btn btn-soft" onClick={() => {
              const rows = props.farms.map((f) =>
                [f.name, f.location ?? "", f.district ?? "", f.area_ha ?? ""]
                  .map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","));
              download("chiya-sathi-farms.csv",
                [`"${t("farm.name")}","${t("farm.location")}","${t("farm.district")}","${t("farm.area_ha")}"`,
                 ...rows].join("\n"), "text/csv");
            }}>{t("export.download_csv")}</button>
            <button type="button" className="btn" onClick={async () => {
              props.setError("");
              try {
                const blob = await api.downloadBackup();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url; a.download = "chiya-sathi-backup.json"; a.click();
                URL.revokeObjectURL(url);
              } catch (err) { props.fail(err); }
            }}>{t("export.backup")}</button>
          </div>
          <h4 className="mt-5 font-bold">{t("export.restore")}</h4>
          <p className="muted mt-1 text-sm">{t("export.restore_note")}</p>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => {
            e.preventDefault(); props.setError(""); setRestoreResult("");
            if (!restoreFile) { props.setError(t("common.required")); return; }
            setRestoreBusy(true);
            try {
              const result = await api.restoreBackup(restoreFile);
              const counts = result.counts
                ?? (typeof result.restored === "object" ? result.restored : undefined)
                ?? (typeof result.created === "object" ? result.created : undefined);
              const detail = counts
                ? Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(" · ")
                : typeof result.restored === "number" ? String(result.restored)
                : typeof result.created === "number" ? String(result.created) : "";
              const errors = (result.errors ?? []).map((x) =>
                typeof x === "string" ? x : x.message ?? x.error ?? "").filter(Boolean);
              setRestoreResult([result.message_key ? t(result.message_key) : t("export.restore_done"),
                detail, ...errors].filter(Boolean).join(" — "));
              props.setMessage(t("export.restore_done"));
              setRestoreFile(null);
            } catch (err) { props.fail(err); } finally { setRestoreBusy(false); }
          }}>
            <div className="field flex-1">
              <label htmlFor="restore-file">{t("export.restore_file")}</label>
              <input id="restore-file" className="input" type="file"
                accept=".json,application/json" required
                onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="pb-4">
              <button type="submit" className="btn" disabled={restoreBusy || !restoreFile}>
                {restoreBusy ? t("common.loading") : t("export.restore")}
              </button>
            </div>
          </form>
          {restoreResult && <p className="mt-2 font-semibold" role="status">{restoreResult}</p>}
          <h4 className="mt-5 font-bold">{t("settings.security")}</h4>
          <button type="button" className="btn btn-danger mt-2" onClick={() => props.setConfirmAction({
            textKey: "settings.delete_confirm",
            run: () => {
              if (props.demo) { props.logout(); return; }
              api.deleteAccount().then(() => props.logout()).catch(props.fail);
            },
          })}>{t("settings.delete_account")}</button>
        </section>

        <section className="card" aria-label={t("settings.security")}>
          <h3 className="text-xl font-bold">{t("settings.security")}</h3>
          <form className="mt-3" onSubmit={async (e) => {
            e.preventDefault(); props.setError("");
            const pwError = validatePassword(passwords.next);
            if (pwError) { props.setError(t(pwError)); return; }
            try {
              await api.changePassword(passwords.current, passwords.next);
              setPasswords({ current: "", next: "" });
              props.setMessage(t("settings.password_changed"));
            } catch (err) { props.fail(err); }
          }}>
            <h4 className="font-bold">{t("settings.change_password")}</h4>
            <div className="field mt-2"><label htmlFor="pw-current">{t("settings.current_password")}</label>
              <input id="pw-current" className="input" type="password" required
                autoComplete="current-password" value={passwords.current}
                onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} /></div>
            <div className="field"><label htmlFor="pw-next">{t("settings.new_password")}</label>
              <input id="pw-next" className="input" type="password" required
                autoComplete="new-password" value={passwords.next}
                onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} /></div>
            <button type="submit" className="btn">{t("settings.change_password")}</button>
          </form>
          <div className="mt-6">
            <h4 className="font-bold">{t("settings.two_factor")}</h4>
            <p className="muted mt-1 text-sm">{t("settings.two_factor_hint")}</p>
            <p className="mt-2">
              <span className={totpEnabled ? "pill" : "pill pill-warn"}>
                {totpEnabled ? t("settings.two_factor_enabled") : t("settings.two_factor_disabled")}
              </span>
            </p>
            {!totpEnabled && !totpSecret && (
              <button type="button" className="btn btn-soft mt-3" onClick={async () => {
                props.setError("");
                try {
                  const setup = await api.setup2fa();
                  setTotpSecret(setup.secret ?? "");
                  setTotpUrl(setup.otpauth_url ?? setup.provisioning_uri ?? "");
                } catch (err) { props.fail(err); }
              }}>{t("settings.two_factor_setup")}</button>
            )}
            {totpSecret && (
              <div className="mt-3">
                <p className="font-semibold">{t("settings.two_factor_secret")}</p>
                <p className="mt-1 break-all rounded-2xl border p-3 font-mono text-sm"
                  style={{ borderColor: "var(--line)" }}>{totpSecret}</p>
                {totpUrl && <p className="muted mt-1 break-all text-sm">{totpUrl}</p>}
              </div>
            )}
            {(totpSecret || totpEnabled) && (
              <form className="mt-3 flex items-end gap-2" onSubmit={async (e) => {
                e.preventDefault(); props.setError("");
                try {
                  if (totpEnabled) {
                    await api.disable2fa(totpCode.trim());
                    setTotpEnabled(false);
                    props.setMessage(t("settings.two_factor_disabled"));
                  } else {
                    await api.verify2fa(totpCode.trim());
                    setTotpEnabled(true); setTotpSecret(""); setTotpUrl("");
                    props.setMessage(t("settings.two_factor_enabled"));
                  }
                  setTotpCode("");
                } catch (err) { props.fail(err); }
              }}>
                <div className="flex-1"><label htmlFor="totp-settings">{t("settings.two_factor_code")}</label>
                  <input id="totp-settings" className="input" inputMode="numeric"
                    autoComplete="one-time-code" maxLength={6} required value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)} /></div>
                <button type="submit" className={totpEnabled ? "btn btn-danger" : "btn"}>
                  {totpEnabled ? t("settings.two_factor_disable") : t("settings.two_factor_verify")}
                </button>
              </form>
            )}
          </div>
        </section>

        <section className="card" aria-label={t("settings.quiet_hours")}>
          <h3 className="text-xl font-bold">{t("settings.quiet_hours")}</h3>
          <p className="muted mt-1 text-sm">{t("settings.quiet_hours_hint")}</p>
          <form className="mt-3" onSubmit={async (e) => {
            e.preventDefault(); props.setError("");
            try {
              const updated = await api.updateMe({
                preferences: {
                  ...(props.user?.preferences ?? {}),
                  quiet_hours: { start: quiet.start, end: quiet.end },
                },
              });
              props.setUser(updated); props.setMessage(t("common.success_saved"));
            } catch (err) { props.fail(err); }
          }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field"><label htmlFor="quiet-start">{t("settings.quiet_start")}</label>
                <input id="quiet-start" className="input" type="time" value={quiet.start}
                  onChange={(e) => setQuiet({ ...quiet, start: e.target.value })} /></div>
              <div className="field"><label htmlFor="quiet-end">{t("settings.quiet_end")}</label>
                <input id="quiet-end" className="input" type="time" value={quiet.end}
                  onChange={(e) => setQuiet({ ...quiet, end: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn">{t("common.save")}</button>
          </form>
          <h4 className="mt-6 font-bold">{t("settings.sessions")}</h4>
          {sessions === null ? (
            <p className="muted mt-2">{t("common.loading")}</p>
          ) : sessions.length === 0 ? (
            <p className="muted mt-2">{t("settings.sessions_empty")}</p>
          ) : (
            <ul className="mt-3 space-y-3">{sessions.map((session) => (
              <li key={session.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border p-3"
                style={{ borderColor: "var(--line)" }}>
                <div className="flex-1">
                  <p className="font-semibold">
                    {session.device ?? session.user_agent ?? session.id}
                  </p>
                  <p className="muted text-sm">
                    {session.ip_address ? `${session.ip_address} · ` : ""}
                    {t("settings.session_last_seen")}:{" "}
                    {props.fmtDate(session.last_seen_at ?? session.created_at)}
                  </p>
                </div>
                {(session.is_current ?? session.current) && (
                  <span className="pill">{t("settings.session_current")}</span>
                )}
                <button type="button" className="btn btn-danger" onClick={async () => {
                  props.setError("");
                  try {
                    await api.revokeSession(session.id);
                    setSessions(sessions.filter((x) => x.id !== session.id));
                    props.setMessage(t("common.success_saved"));
                  } catch (err) { props.fail(err); }
                }}>{t("settings.session_revoke")}</button>
              </li>))}</ul>
          )}
        </section>

        <section className="card" aria-label={t("settings.help")}>
          <h3 className="text-xl font-bold">{t("settings.help")}</h3>
          <p className="muted mt-2">{t("settings.help_text")}</p>
          <h4 className="mt-5 font-bold">{t("settings.about")}</h4>
          <p className="muted mt-1">{t("settings.about_text")}</p>
          <p className="muted mt-2 text-sm">{t("app.name")} · {t("settings.version")} 0.1.0</p>
        </section>
      </div>
    </div>
  );
}

/* ================= phase 5 sections ================= */
function SoilImportCard(props: { t: T; api: ApiClient; setError: (s: string) => void; fail: Fail }) {
  const { t, api } = props;
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<SoilImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="card" aria-label={t("soil.import_csv")} onSubmit={async (e) => {
      e.preventDefault(); props.setError("");
      if (!file) { props.setError(t("common.required")); return; }
      setBusy(true);
      try { setResult(await api.importSoilCsv(file)); }
      catch (err) { props.fail(err); } finally { setBusy(false); }
    }}>
      <h3 className="text-xl font-bold">{t("soil.import_csv")}</h3>
      <p className="muted mt-1 text-sm">{t("soil.import_note")}</p>
      <div className="field mt-3">
        <label htmlFor="soil-csv-file">{t("soil.import_csv")}</label>
        <input id="soil-csv-file" className="input" type="file" accept=".csv,text/csv"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? t("common.loading") : t("soil.import_button")}
      </button>
      {result && (
        <div className="mt-4" role="status">
          <p className="font-semibold">{t("soil.import_result", {
            count: result.imported ?? result.created ?? 0, failed: result.failed ?? 0,
          })}</p>
          {result.message_key && <p className="muted text-sm">{t(result.message_key)}</p>}
          {(result.errors ?? []).length > 0 && (
            <ul className="error-text mt-2 list-disc pl-5 text-sm">
              {(result.errors ?? []).map((err, i) => (
                <li key={i}>{typeof err === "string" ? err
                  : `${err.row != null ? `#${err.row}: ` : ""}${err.message ?? err.error ?? ""}`}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}

function FinanceSection(props: {
  t: T; api: ApiClient; farms: Farm[]; setError: (s: string) => void;
  setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [entries, setEntries] = useState<FinanceEntry[]>([]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [form, setForm] = useState({ entry_type: "expense", category: "", amount: "",
    description: "", entry_date: "", farm_id: "" });
  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([api.listFinance(), api.financeSummary()]);
      setEntries(list); setSummary(sum);
    } catch (err) { props.fail(err); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void load(); }, [load]);
  const income = summary?.total_income ?? entries
    .filter((e) => (e.entry_type ?? e.type) === "income").reduce((a, e) => a + Number(e.amount || 0), 0);
  const expense = summary?.total_expense ?? summary?.total_expenses ?? entries
    .filter((e) => (e.entry_type ?? e.type) !== "income").reduce((a, e) => a + Number(e.amount || 0), 0);
  const balance = summary?.balance ?? income - expense;
  const byCategory = Array.isArray(summary?.by_category)
    ? summary.by_category.map((c) => [c.category, c.total] as [string, number])
    : Object.entries(summary?.by_category ?? {});
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("finance.title")}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {([["finance.total_income", income], ["finance.total_expense", expense],
           ["finance.balance", balance]] as [string, number][]).map(([key, value]) => (
          <div key={key} className="card">
            <p className="muted text-sm">{t(key)}</p>
            <p className="mt-1 text-3xl font-extrabold">{props.fmtNum(value)}</p>
          </div>
        ))}
      </div>
      {byCategory.length > 0 && (
        <section className="card" aria-label={t("finance.by_category")}>
          <h3 className="text-xl font-bold">{t("finance.by_category")}</h3>
          <ul className="mt-2 space-y-1">{byCategory.map(([cat, total]) => (
            <li key={cat} className="flex justify-between gap-2">
              <span>{cat}</span><span className="font-semibold">{props.fmtNum(Number(total))}</span>
            </li>))}</ul>
        </section>
      )}
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        const amount = Number(form.amount);
        if (!form.category.trim() || !Number.isFinite(amount) || amount <= 0) {
          props.setError(t("common.required")); return;
        }
        try {
          await api.createFinance({ entry_type: form.entry_type, category: form.category,
            amount, description: form.description || undefined,
            entry_date: form.entry_date || undefined, farm_id: form.farm_id || undefined });
          setForm({ ...form, category: "", amount: "", description: "" });
          props.setMessage(t("common.success_saved")); void load();
        } catch (err) { props.fail(err); }
      }}>
        <div className="field"><label htmlFor="fin-type">{t("finance.entry_type")}</label>
          <select id="fin-type" className="input" value={form.entry_type}
            onChange={(e) => setForm({ ...form, entry_type: e.target.value })}>
            <option value="income">{t("finance.income")}</option>
            <option value="expense">{t("finance.expense")}</option>
          </select></div>
        <div className="field"><label htmlFor="fin-category">{t("finance.category")}</label>
          <input id="fin-category" className="input" required value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
        <div className="field"><label htmlFor="fin-amount">{t("finance.amount")}</label>
          <input id="fin-amount" className="input" type="number" min="0" step="any" required
            value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
        <div className="field"><label htmlFor="fin-date">{t("finance.date")}</label>
          <input id="fin-date" className="input" type="date" value={form.entry_date}
            onChange={(e) => setForm({ ...form, entry_date: e.target.value })} /></div>
        <div className="field"><label htmlFor="fin-farm">{t("farm.select_farm")}</label>
          <select id="fin-farm" className="input" value={form.farm_id}
            onChange={(e) => setForm({ ...form, farm_id: e.target.value })}>
            <option value="">{t("common.select")}</option>
            {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="fin-desc">{t("finance.description")}</label>
          <input id="fin-desc" className="input" value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <div><button type="submit" className="btn">{t("finance.add_entry")}</button></div>
      </form>
      {entries.length === 0 ? <div className="card"><p>{t("finance.empty")}</p></div> : (
        <ul className="space-y-3">{entries.map((entry) => (
          <li key={entry.id} className="card flex flex-wrap items-center gap-3">
            <span className="pill">{(entry.entry_type ?? entry.type) === "income"
              ? t("finance.income") : t("finance.expense")}</span>
            <div className="flex-1">
              <p className="font-semibold">{entry.category ?? entry.description ?? entry.note}</p>
              <p className="muted text-sm">{props.fmtDate(entry.entry_date ?? entry.date ?? entry.created_at)}</p>
            </div>
            <p className="font-extrabold">{props.fmtNum(Number(entry.amount))}</p>
            <button type="button" className="btn btn-soft"
              aria-label={`${t("common.delete")}: ${entry.category ?? entry.id}`}
              onClick={async () => {
                try { await api.deleteFinance(entry.id); void load(); }
                catch (err) { props.fail(err); }
              }}>{t("common.delete")}</button>
          </li>))}</ul>
      )}
    </div>
  );
}

function HarvestSection(props: {
  t: T; api: ApiClient; farms: Farm[]; plots: Plot[]; setError: (s: string) => void;
  setMessage: (s: string) => void; fail: Fail;
  fmtNum: (n: number) => string; fmtDate: (v?: string | null) => string;
}) {
  const { t, api } = props;
  const [entries, setEntries] = useState<HarvestEntry[]>([]);
  const [summary, setSummary] = useState<HarvestSummary | null>(null);
  const [form, setForm] = useState({ crop: "tea", quantity_kg: "", harvest_date: "",
    quality: "", farm_id: "", plot_id: "" });
  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([api.listHarvest(), api.harvestSummary()]);
      setEntries(list); setSummary(sum);
    } catch (err) { props.fail(err); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void load(); }, [load]);
  const totalKg = summary?.total_kg ?? entries
    .reduce((a, e) => a + Number(e.quantity_kg ?? e.kg ?? 0), 0);
  const byCrop = Array.isArray(summary?.by_crop)
    ? summary.by_crop.map((c) => [c.crop, c.total_kg ?? c.kg ?? 0] as [string, number])
    : Object.entries(summary?.by_crop ?? {});
  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-extrabold">{t("harvest.title")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card">
          <p className="muted text-sm">{t("harvest.total_kg")}</p>
          <p className="mt-1 text-3xl font-extrabold">{props.fmtNum(totalKg)}</p>
        </div>
        <section className="card" aria-label={t("harvest.by_crop")}>
          <h3 className="font-bold">{t("harvest.by_crop")}</h3>
          {byCrop.length === 0 ? <p className="muted mt-1">{t("harvest.empty")}</p> : (
            <ul className="mt-2 space-y-1">{byCrop.map(([crop, kg]) => (
              <li key={crop} className="flex justify-between gap-2">
                <span>{t(`crop.${crop}`)}</span>
                <span className="font-semibold">{props.fmtNum(Number(kg))}</span>
              </li>))}</ul>
          )}
        </section>
      </div>
      <form className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault(); props.setError("");
        const kg = Number(form.quantity_kg);
        if (!Number.isFinite(kg) || kg <= 0) { props.setError(t("common.required")); return; }
        try {
          await api.createHarvest({ crop: form.crop, quantity_kg: kg,
            harvest_date: form.harvest_date || undefined, quality: form.quality || undefined,
            farm_id: form.farm_id || undefined, plot_id: form.plot_id || undefined });
          setForm({ ...form, quantity_kg: "", quality: "" });
          props.setMessage(t("common.success_saved")); void load();
        } catch (err) { props.fail(err); }
      }}>
        <div className="field"><label htmlFor="har-crop">{t("harvest.crop")}</label>
          <select id="har-crop" className="input" value={form.crop}
            onChange={(e) => setForm({ ...form, crop: e.target.value })}>
            {CROPS.map((crop) => <option key={crop} value={crop}>{t(`crop.${crop}`)}</option>)}
          </select></div>
        <div className="field"><label htmlFor="har-kg">{t("harvest.quantity_kg")}</label>
          <input id="har-kg" className="input" type="number" min="0" step="any" required
            value={form.quantity_kg} onChange={(e) => setForm({ ...form, quantity_kg: e.target.value })} /></div>
        <div className="field"><label htmlFor="har-date">{t("harvest.date")}</label>
          <input id="har-date" className="input" type="date" value={form.harvest_date}
            onChange={(e) => setForm({ ...form, harvest_date: e.target.value })} /></div>
        <div className="field"><label htmlFor="har-quality">{t("harvest.quality")}</label>
          <input id="har-quality" className="input" value={form.quality}
            onChange={(e) => setForm({ ...form, quality: e.target.value })} /></div>
        <div className="field"><label htmlFor="har-farm">{t("farm.select_farm")}</label>
          <select id="har-farm" className="input" value={form.farm_id}
            onChange={(e) => setForm({ ...form, farm_id: e.target.value })}>
            <option value="">{t("common.select")}</option>
            {props.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select></div>
        <div className="field"><label htmlFor="har-plot">{t("farm.select_plot")}</label>
          <select id="har-plot" className="input" value={form.plot_id}
            onChange={(e) => setForm({ ...form, plot_id: e.target.value })}>
            <option value="">{t("common.select")}</option>
            {props.plots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div><button type="submit" className="btn">{t("harvest.add")}</button></div>
      </form>
      {entries.length === 0 ? <div className="card"><p>{t("harvest.empty")}</p></div> : (
        <ul className="space-y-3">{entries.map((entry) => (
          <li key={entry.id} className="card flex flex-wrap items-center gap-3">
            <div className="flex-1">
              <p className="font-semibold">{t(`crop.${entry.crop}`)}
                {entry.quality ? ` · ${entry.quality}` : ""}</p>
              <p className="muted text-sm">{props.fmtDate(entry.harvest_date ?? entry.date ?? entry.created_at)}</p>
            </div>
            <p className="font-extrabold">{props.fmtNum(Number(entry.quantity_kg ?? entry.kg ?? 0))} kg</p>
            <button type="button" className="btn btn-soft"
              aria-label={`${t("common.delete")}: ${entry.crop}`}
              onClick={async () => {
                try { await api.deleteHarvest(entry.id); void load(); }
                catch (err) { props.fail(err); }
              }}>{t("common.delete")}</button>
          </li>))}</ul>
      )}
    </div>
  );
}
