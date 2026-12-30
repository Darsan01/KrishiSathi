import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApiClient } from "@chiya/api-client";
import { createTranslator, isLocale, type Locale, type Translator } from "@chiya/i18n";
import type { User } from "@chiya/shared-types";
import {
  DARK_KEY,
  LOCALE_KEY,
  getLastSync,
  getPendingTasks,
  markSynced,
  setPendingTasks,
} from "./storage";
import { darkTheme, lightTheme, type Theme } from "./theme";
import { Platform } from "react-native";
import Constants from "expo-constants";

const TOKEN_KEY = "chiya.accessToken";
const REFRESH_KEY = "chiya.refreshToken";

function getSessionValue(key: string) {
  return Platform.OS === "web" ? AsyncStorage.getItem(key) : SecureStore.getItemAsync(key);
}

function setSessionValue(key: string, value: string) {
  return Platform.OS === "web"
    ? AsyncStorage.setItem(key, value)
    : SecureStore.setItemAsync(key, value);
}

function removeSessionValue(key: string) {
  return Platform.OS === "web"
    ? AsyncStorage.removeItem(key)
    : SecureStore.deleteItemAsync(key);
}

/**
 * API base URL. On a physical phone "localhost" is the phone itself, so
 * EXPO_PUBLIC_API_URL must use the laptop's LAN IP (see .env.example).
 */
const RAW_API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/$/, "");
/** Expo Go knows the dev computer address (hostUri like 192.168.1.5:8081).
 *  Derive the backend URL from it so a physical phone works with no .env:
 *  localhost on the phone would point at the phone itself. */
function derivedApiUrl(): string {
  const c = Constants as unknown as {
    expoConfig?: { hostUri?: string };
    manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } };
    linkingUri?: string;
  };
  const hostUri = c.expoConfig?.hostUri ?? c.manifest2?.extra?.expoGo?.debuggerHost ?? "";
  const host = hostUri.split(":")[0]?.trim();
  if (host && host !== "localhost" && host !== "127.0.0.1") return `http://${host}:8000`;
  return "";
}
const DERIVED_API_URL = derivedApiUrl();
const envIsLocalhost = /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(RAW_API_URL);
export const API_URL = RAW_API_URL && !envIsLocalhost ? RAW_API_URL
  : DERIVED_API_URL || RAW_API_URL || "http://localhost:8000";
function parseApiConfig() {
  let valid = true; let hostname = "";
  try { const u = new URL(API_URL); hostname = u.hostname; if (!/^https?:$/.test(u.protocol)) valid = false; }
  catch { valid = false; }
  const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1";
  // Physical phone: localhost is the phone. Android emulator: 10.0.2.2. iOS sim/web: localhost ok.
  const warning = (!RAW_API_URL && !DERIVED_API_URL) || !valid ? "common.api_not_configured"
    : isLocalhost && Platform.OS !== "web" ? "common.api_localhost_warning" : null;
  return { url: API_URL, configured: !!RAW_API_URL || !!DERIVED_API_URL, valid, isLocalhost, warning };
}
export const API_CONFIG = parseApiConfig();

export type ConnectionErrorClass = "not_configured" | "unavailable" | "timeout" | "auth" | "server" | "invalid_response";
export interface ConnectionResult { ok: boolean; responseMs?: number; database?: string; errorClass?: ConnectionErrorClass; messageKey: string; checkedAt: string; }

/** Map API/network errors to translation keys; never one generic message. */
export function authErrorKey(err: unknown): string {
  const e = err as { status?: number; message?: string };
  const detail = String(e?.message ?? "");
  if (detail.includes("totp_required")) return "auth.totp_required";
  if (detail.includes("totp_invalid") || detail.includes("invalid_totp")) return "auth.totp_invalid";
  if (detail.includes("invalid_credentials")) return "auth.invalid_credentials";
  if (detail.includes("account_deactivated")) return "auth.account_deactivated";
  if (detail.includes("email_already_registered")) return "auth.email_already_registered";
  if (e?.status === 422) return "auth.validation_error";
  if (e?.status === 0 || /network|fetch|timeout/i.test(detail)) return "common.api_unreachable";
  if (e?.status && e.status >= 500) return "common.server_error";
  return "common.error";
}

interface AppState {
  ready: boolean;
  locale: Locale;
  t: Translator;
  setLocale: (locale: Locale) => Promise<void>;
  dark: boolean;
  theme: Theme;
  setDark: (dark: boolean) => Promise<void>;
  user: User | null;
  api: ApiClient;
  /** Direct fetch for endpoints not yet in @chiya/api-client (notifications/search/activity). */
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  login: (email: string, password: string, totpCode?: string) => Promise<void>;
  testConnection: () => Promise<ConnectionResult>;
  register: (input: {
    email: string;
    password: string;
    first_name: string;
    last_name: string;
    phone?: string;
    district?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  pendingCount: number;
  lastSync: string | null;
  refreshSyncState: () => Promise<void>;
  /** Push queued offline tasks to the backend. Returns how many were synced. */
  syncPendingTasks: () => Promise<number>;
}

const AppContext = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locale, setLocaleState] = useState<Locale>("en");
  const [dark, setDarkState] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);

  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: API_URL,
        getToken: () => tokenRef.current,
      }),
    [],
  );

  const t = useMemo(() => createTranslator(locale), [locale]);
  const theme = dark ? darkTheme : lightTheme;

  const refreshSyncState = useCallback(async () => {
    const [pending, sync] = await Promise.all([getPendingTasks(), getLastSync()]);
    setPendingCount(pending.length);
    setLastSync(sync);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [savedLocale, savedDark, token] = await Promise.all([
          AsyncStorage.getItem(LOCALE_KEY),
          AsyncStorage.getItem(DARK_KEY),
          getSessionValue(TOKEN_KEY),
        ]);
        if (isLocale(savedLocale)) setLocaleState(savedLocale);
        setDarkState(savedDark === "1");
        if (token) {
          tokenRef.current = token;
          try {
            const me = await api.me();
            setUser(me);
            if (isLocale(me.language)) setLocaleState(me.language);
          } catch {
            // Access token expired: try refresh-token rotation once.
            try {
              const refresh = await getSessionValue(REFRESH_KEY);
              if (!refresh) throw new Error("no_refresh");
              const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ refresh_token: refresh }),
              });
              if (!res.ok) throw new Error("refresh_failed");
              const data = await res.json();
              tokenRef.current = data.access_token;
              await setSessionValue(TOKEN_KEY, data.access_token);
              if (data.refresh_token) await setSessionValue(REFRESH_KEY, data.refresh_token);
              const me = await api.me(); setUser(me);
            } catch {
              tokenRef.current = null;
              await removeSessionValue(TOKEN_KEY).catch(() => undefined);
              await removeSessionValue(REFRESH_KEY).catch(() => undefined);
            }
          }
        }
        await refreshSyncState();
      } finally {
        setReady(true);
      }
    })();
  }, [api, refreshSyncState]);

  const setLocale = useCallback(
    async (next: Locale) => {
      setLocaleState(next);
      await AsyncStorage.setItem(LOCALE_KEY, next);
      if (tokenRef.current) {
        // Persist server-side too; failure is non-fatal (local pref kept).
        api.updateMe({ language: next }).catch(() => undefined);
      }
    },
    [api],
  );

  const setDark = useCallback(async (next: boolean) => {
    setDarkState(next);
    await AsyncStorage.setItem(DARK_KEY, next ? "1" : "0");
  }, []);

  const storeSession = useCallback(async (access: string, refresh: string, nextUser: User) => {
    tokenRef.current = access;
    await setSessionValue(TOKEN_KEY, access);
    await setSessionValue(REFRESH_KEY, refresh);
    setUser(nextUser);
    if (isLocale(nextUser.language)) setLocaleState(nextUser.language);
  }, []);

  const login = useCallback(
    async (email: string, password: string, totpCode?: string) => {
      const res = await api.login(email, password, totpCode || undefined);
      await storeSession(res.access_token, res.refresh_token, res.user);
    },
    [api, storeSession],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      first_name: string;
      last_name: string;
      phone?: string;
      district?: string;
    }) => {
      const res = await api.register({ ...input, language: locale });
      await storeSession(res.access_token, res.refresh_token, res.user);
    },
    [api, locale, storeSession],
  );

  const logout = useCallback(async () => {
    tokenRef.current = null;
    setUser(null);
    await removeSessionValue(TOKEN_KEY).catch(() => undefined);
    await removeSessionValue(REFRESH_KEY).catch(() => undefined);
  }, []);

  const apiFetch = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (tokenRef.current) headers.Authorization = `Bearer ${tokenRef.current}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response: Response;
    try {
      response = await fetch(`${API_URL}/api/v1${path}`, { ...init, headers, signal: controller.signal });
    } catch (err) {
      const e = new Error(controller.signal.aborted ? "timeout" : "network_error") as Error & { status: number };
      e.status = 0; throw e;
    } finally { clearTimeout(timer); }
    if (!response.ok) {
      let detail = `http_${response.status}`;
      try { const b = await response.json(); if (b?.detail) detail = String(b.detail); } catch { /* keep */ }
      const e = new Error(detail) as Error & { status: number }; e.status = response.status; throw e;
    }
    return (await response.json()) as T;
  }, []);

  const syncPendingTasks = useCallback(async (): Promise<number> => {
    const pending = await getPendingTasks();
    if (pending.length === 0) return 0;
    const remaining = [];
    let synced = 0;
    for (const task of pending) {
      try {
        await api.createTask({
          title: task.title,
          farm_id: task.farm_id ?? undefined,
          due_date: task.due_date ?? undefined,
          priority: task.priority,
          status: "pending",
        });
        synced += 1;
      } catch {
        remaining.push(task); // never silently drop an offline record
      }
    }
    await setPendingTasks(remaining);
    if (synced > 0) setLastSync(await markSynced());
    setPendingCount(remaining.length);
    return synced;
  }, [api]);

  const testConnection = useCallback(async (): Promise<ConnectionResult> => {
    const checkedAt = new Date().toISOString();
    if (!API_CONFIG.configured || !API_CONFIG.valid)
      return { ok: false, errorClass: "not_configured", messageKey: "common.api_not_configured", checkedAt };
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${API_URL}/health`, { signal: controller.signal });
      const responseMs = Date.now() - start;
      if (res.status === 401 || res.status === 403)
        return { ok: false, responseMs, errorClass: "auth", messageKey: "auth.invalid_credentials", checkedAt };
      if (!res.ok)
        return { ok: false, responseMs, errorClass: "server", messageKey: "common.server_error", checkedAt };
      const body = await res.json().catch(() => null);
      if (!body || body.status !== "ok")
        return { ok: false, responseMs, errorClass: "invalid_response", messageKey: "common.invalid_response", checkedAt };
      return { ok: true, responseMs, database: body.database, messageKey: "common.connected", checkedAt };
    } catch {
      return controller.signal.aborted
        ? { ok: false, errorClass: "timeout", messageKey: "common.api_timeout", checkedAt }
        : { ok: false, errorClass: "unavailable", messageKey: "common.api_unreachable", checkedAt };
    } finally { clearTimeout(timer); }
  }, []);

  const value: AppState = {
    ready,
    locale,
    t,
    setLocale,
    dark,
    theme,
    setDark,
    user,
    api,
    apiFetch,
    login,
    testConnection,
    register,
    logout,
    pendingCount,
    lastSync,
    refreshSyncState,
    syncPendingTasks,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
