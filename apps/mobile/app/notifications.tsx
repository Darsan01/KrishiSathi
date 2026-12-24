import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Loading,
  Notice,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

/**
 * In-app notification centre.
 *
 * expo-notifications is intentionally not a dependency of this app, so this
 * screen does not claim push delivery. It lists the authenticated user's
 * server notifications and marks them read through the backend endpoint.
 */
interface NotificationRow {
  id: string;
  title?: string;
  title_key?: string;
  message?: string;
  body?: string;
  body_key?: string;
  message_key?: string;
  params?: Record<string, unknown>;
  is_read?: boolean;
  read?: boolean;
  created_at?: string;
}

function rowsFrom(payload: unknown): NotificationRow[] {
  if (Array.isArray(payload)) return payload as NotificationRow[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["notifications", "items", "results"]) {
      if (Array.isArray(record[key])) return record[key] as NotificationRow[];
    }
  }
  return [];
}

export default function NotificationsScreen() {
  const { t, apiFetch } = useApp();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(rowsFrom(await apiFetch<unknown>("/notifications")));
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [apiFetch, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function translated(key: string | undefined, params?: Record<string, unknown>): string | null {
    if (!key) return null;
    const primitiveParams: Record<string, string | number> = {};
    for (const [name, value] of Object.entries(params ?? {})) {
      if (typeof value === "string" || typeof value === "number") {
        primitiveParams[name] = value;
      }
    }
    const text = t(key, primitiveParams);
    // The translator returns the key itself for unknown keys; do not present
    // an internal key as if it were user-facing copy.
    return text === key ? null : text;
  }

  function titleFor(item: NotificationRow): string {
    return (
      item.title ??
      translated(item.title_key, item.params) ??
      item.message ??
      translated(item.message_key, item.params) ??
      t("notifications.title")
    );
  }

  function bodyFor(item: NotificationRow): string | null {
    return item.body ?? translated(item.body_key, item.params) ?? item.message ?? null;
  }

  const unread = items.filter((item) => !(item.is_read ?? item.read));

  async function markRead(item: NotificationRow) {
    if (item.is_read ?? item.read) return;
    setBusyId(item.id);
    setError(null);
    try {
      const updated = await apiFetch<NotificationRow>(`/notifications/${item.id}/read`, {
        method: "POST",
      });
      setItems((current) =>
        current.map((row) =>
          row.id === item.id ? { ...row, ...updated, is_read: true, read: true } : row,
        ),
      );
    } catch {
      setError(t("common.error"));
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    if (unread.length === 0) return;
    setBusyAll(true);
    setError(null);
    const completed = new Set<string>();
    try {
      for (const item of unread) {
        await apiFetch(`/notifications/${item.id}/read`, { method: "POST" });
        completed.add(item.id);
      }
    } catch {
      setError(t("common.error"));
    } finally {
      if (completed.size > 0) {
        setItems((current) =>
          current.map((row) =>
            completed.has(row.id) ? { ...row, is_read: true, read: true } : row,
          ),
        );
      }
      setBusyAll(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/notifications/test", { method: "POST" });
      setMessage(t("notifications.test_sent"));
      await load();
    } catch {
      setError(t("common.error"));
    } finally {
      setTesting(false);
    }
  }

  return (
    <Screen title={t("notifications.title")} refreshing={loading} onRefresh={load}>
      {message ? <Notice message={message} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      <Card>
        <SectionTitle>{t("settings.notifications_pref")}</SectionTitle>
        <ChipRow>
          <Chip
            label={`${t("notifications.unread")}: ${unread.length}`}
            tone={unread.length > 0 ? "accent" : "muted"}
          />
          <Chip label={`${t("notifications.title")}: ${items.length}`} />
        </ChipRow>
        <SoftButton label={t("notifications.test")} onPress={sendTest} />
        {testing ? <Loading /> : null}
        {unread.length > 0 ? (
          <PrimaryButton
            label={t("notifications.mark_read")}
            onPress={markAllRead}
            busy={busyAll}
          />
        ) : null}
      </Card>

      {loading && items.length === 0 ? <Loading /> : null}
      {!loading && items.length === 0 ? <Empty message={t("notifications.empty")} /> : null}

      {items.map((item) => {
        const read = !!(item.is_read ?? item.read);
        const body = bodyFor(item);
        return (
          <Card key={item.id}>
            <SectionTitle>{titleFor(item)}</SectionTitle>
            {body && body !== titleFor(item) ? <Body>{body}</Body> : null}
            <ChipRow>
              {!read ? <Chip label={t("notifications.unread")} tone="accent" /> : null}
              {item.created_at ? (
                <Chip label={new Date(item.created_at).toLocaleString()} />
              ) : null}
            </ChipRow>
            {!read ? (
              <SoftButton
                label={busyId === item.id ? t("common.loading") : t("notifications.mark_read")}
                onPress={() => markRead(item)}
              />
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
