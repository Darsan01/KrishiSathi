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

const TOKEN_KEY = "chiya.accessToken";
const REFRESH_KEY = "chiya.refreshToken";

/**
 * API base URL. On a physical phone "localhost" is the phone itself, so
 * EXPO_PUBLIC_API_URL must use the laptop's LAN IP (see .env.example).
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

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
  login: (email: string, password: string) => Promise<void>;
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
          SecureStore.getItemAsync(TOKEN_KEY),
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
            // Token expired or backend unreachable: keep token, user must
            // log in again once the backend is reachable. Never fake a user.
            tokenRef.current = null;
            await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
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
    await SecureStore.setItemAsync(TOKEN_KEY, access);
    await SecureStore.setItemAsync(REFRESH_KEY, refresh);
    setUser(nextUser);
    if (isLocale(nextUser.language)) setLocaleState(nextUser.language);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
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
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
    await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
  }, []);

  const apiFetch = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (tokenRef.current) headers.Authorization = `Bearer ${tokenRef.current}`;
    const response = await fetch(`${API_URL}/api/v1${path}`, { ...init, headers });
    if (!response.ok) throw new Error(`http_${response.status}`);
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
