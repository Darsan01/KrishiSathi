import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Offline-first local storage (AsyncStorage).
 * Cached server data is only a fallback for display; queued writes are
 * clearly marked pending until the backend confirms them. Nothing here
 * stores passwords or auth tokens — those live in expo-secure-store.
 */

const CACHE_PREFIX = "chiya.cache.";
const QUEUE_KEY = "chiya.pendingTasks";
export const LOCALE_KEY = "chiya.locale";
export const DARK_KEY = "chiya.darkMode";
export const LAST_SYNC_KEY = "chiya.lastSync";

export async function cacheSet<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Cache failures must never break the main flow.
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export interface PendingTask {
  localId: string;
  title: string;
  farm_id?: string | null;
  due_date?: string | null;
  priority?: string;
  queuedAt: string;
}

export async function getPendingTasks(): Promise<PendingTask[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as PendingTask[]) : [];
  } catch {
    return [];
  }
}

export async function queueTask(task: Omit<PendingTask, "localId" | "queuedAt">): Promise<PendingTask[]> {
  const pending = await getPendingTasks();
  pending.push({
    ...task,
    localId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: new Date().toISOString(),
  });
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(pending));
  return pending;
}

export async function setPendingTasks(tasks: PendingTask[]): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(tasks));
}

export async function markSynced(): Promise<string> {
  const now = new Date().toISOString();
  await AsyncStorage.setItem(LAST_SYNC_KEY, now);
  return now;
}

export async function getLastSync(): Promise<string | null> {
  return AsyncStorage.getItem(LAST_SYNC_KEY);
}
