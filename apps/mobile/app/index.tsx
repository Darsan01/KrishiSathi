import { useFocusEffect, useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import React, { useCallback, useState } from "react";
import type { Diagnosis, Farm, Recommendation, Task } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Notice,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";
import { canAccessRoute, normalizeRole, ROLE_DASHBOARDS } from "../src/roles";
import { cacheGet, cacheSet, markSynced } from "../src/storage";

interface SearchHit {
  id?: string;
  title?: string;
  name?: string;
  type?: string;
}

interface ActivityItem {
  id?: string;
  title?: string;
  title_key?: string;
  message?: string;
  body_key?: string;
  params?: Record<string, unknown>;
  is_read?: boolean;
  read?: boolean;
  created_at?: string;
}

interface IotDeviceSummary {
  status: string;
}

type DashboardMetric = { labelKey: string; value: number };
type OverviewCounts = Record<string, number>;

function numericOverview(data: unknown): OverviewCounts {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return Object.fromEntries(
    Object.entries(data).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]),
    ),
  );
}

const styles = StyleSheet.create({
  roleHero: {
    gap: 8,
    padding: 20,
    shadowColor: "#142018",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 7 },
    elevation: 3,
  },
  roleLabel: {
    color: "#e5f6e8",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  roleTitle: {
    color: "#ffffff",
    fontSize: 23,
    fontWeight: "800",
  },
  roleDescription: {
    color: "#f0fff2",
    fontSize: 14,
    lineHeight: 20,
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 10,
  },
  metricCard: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 88,
    justifyContent: "center",
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: "800",
  },
  metricLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 10,
  },
  actionTile: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 76,
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  actionIcon: {
    fontSize: 19,
    fontWeight: "800",
  },
  actionLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
  },
  actionPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});

function metricsForRole(
  role: ReturnType<typeof normalizeRole>,
  farms: Farm[],
  tasks: Task[],
  diagnoses: Diagnosis[],
  overview: OverviewCounts | null,
): DashboardMetric[] {
  const pending = tasks.filter((task) => task.status !== "completed").length;
  switch (role) {
    case "farmer":
      return [
        { labelKey: "dashboard.active_farms", value: farms.length },
        { labelKey: "dashboard.total_scans", value: diagnoses.length },
        { labelKey: "dashboard.need_action", value: pending },
      ];
    case "farm_manager":
      return [
        { labelKey: "dashboard.active_farms", value: farms.length },
        { labelKey: "admin.stat_tasks", value: tasks.length },
        { labelKey: "task.pending", value: pending },
      ];
    case "agricultural_expert":
      return overview
        ? [
            { labelKey: "expert.queue", value: overview.open_cases ?? 0 },
            { labelKey: "analytics.diagnoses", value: diagnoses.length },
          ]
        : [];
    case "agricultural_administrator":
      return overview
        ? [
            { labelKey: "admin.stat_farms", value: overview.farms ?? 0 },
            { labelKey: "admin.stat_plots", value: overview.plots ?? 0 },
            { labelKey: "admin.stat_expert_requests", value: overview.expert_requests_open ?? 0 },
          ]
        : [];
    case "iot_administrator":
      return overview
        ? [
            { labelKey: "admin.stat_devices", value: overview.devices ?? 0 },
            { labelKey: "sensor.live", value: overview.devices_online ?? 0 },
            { labelKey: "sensor.offline", value: overview.devices_offline ?? 0 },
          ]
        : [];
    case "platform_administrator":
      return overview
        ? [
            { labelKey: "admin.stat_users", value: overview.users ?? 0 },
            { labelKey: "admin.stat_posts", value: overview.posts ?? 0 },
            { labelKey: "admin.stat_orders", value: overview.orders ?? 0 },
          ]
        : [];
    case "super_admin":
      return overview
        ? [
            { labelKey: "admin.stat_users", value: overview.total_users ?? 0 },
            { labelKey: "admin.stat_devices", value: overview.devices_offline ?? 0 },
            { labelKey: "admin.stat_diagnoses", value: overview.diagnoses ?? 0 },
          ]
        : [];
  }
}

export default function DashboardScreen() {
  const { t, user, api, apiFetch, pendingCount, lastSync, syncPendingTasks, refreshSyncState, theme } = useApp();
  const router = useRouter();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [weatherMessage, setWeatherMessage] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<ActivityItem[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewCounts | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setOverview(null);
    setOverviewError(null);
    try {
      const [farmList, taskList, diagnosisList] = await Promise.all([
        api.listFarms(),
        api.listTasks(),
        api.listDiagnoses().catch(() => [] as Diagnosis[]),
      ]);
      setFarms(farmList);
      setTasks(taskList);
      setDiagnoses(diagnosisList);
      await Promise.all([cacheSet("farms", farmList), cacheSet("tasks", taskList)]);
      setOffline(false);
      await markSynced();
      await refreshSyncState();

      const first = farmList[0];
      const role = normalizeRole(user?.role);
      try {
        if (role === "agricultural_expert") {
          const queue = await apiFetch<unknown>("/expert-requests/queue");
          setOverview({ open_cases: Array.isArray(queue) ? queue.length : 0 });
        } else if (role === "agricultural_administrator" || role === "platform_administrator") {
          setOverview(numericOverview(await apiFetch<unknown>("/admin/stats")));
        } else if (role === "super_admin") {
          setOverview(numericOverview(await apiFetch<unknown>("/super-admin/overview")));
        } else if (role === "iot_administrator") {
          const devices = await apiFetch<IotDeviceSummary[]>("/devices");
          setOverview({
            devices: devices.length,
            devices_online: devices.filter((device) => device.status === "online").length,
            devices_offline: devices.filter((device) => device.status !== "online").length,
          });
        }
      } catch {
        setOverviewError(t("common.error"));
      }

      if (first) {
        api.recommendations(first.id).then((r) => setRecommendations(Array.isArray(r) ? r : [])).catch(() => setRecommendations([]));
        if (first.latitude != null && first.longitude != null) {
          api
            .weather(first.latitude, first.longitude)
            .then((w) =>
              setWeatherMessage(
                w.status === "not_configured" ? t("weather.not_configured") : t("weather.title"),
              ),
            )
            .catch(() => setWeatherMessage(t("weather.not_configured")));
        } else {
          setWeatherMessage(t("weather.not_configured"));
        }
      }
      // Optional endpoints: absence must not break the dashboard.
      apiFetch<ActivityItem[]>("/notifications").then(setNotifications).catch(() => undefined);
      apiFetch<ActivityItem[]>("/activity").then(setActivity).catch(() => undefined);
    } catch {
      // Offline fallback: show cached data, clearly bannered, never as live.
      const [cachedFarms, cachedTasks] = await Promise.all([
        cacheGet<Farm[]>("farms"),
        cacheGet<Task[]>("tasks"),
      ]);
      if (cachedFarms || cachedTasks) {
        setFarms(cachedFarms ?? []);
        setTasks(cachedTasks ?? []);
        setOffline(true);
      } else {
        setError(t("common.error"));
      }
    } finally {
      setLoading(false);
    }
  }, [api, apiFetch, refreshSyncState, t, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function search() {
    if (!query.trim()) return;
    try {
      const hits = await apiFetch<SearchHit[]>(`/search?q=${encodeURIComponent(query.trim())}`);
      setResults(Array.isArray(hits) ? hits : []);
    } catch {
      setResults([]);
      setError(t("common.error"));
    }
  }

  if (loading && farms.length === 0) {
    return (
      <Screen title={t("nav.dashboard")}>
        <Loading />
      </Screen>
    );
  }

  const pendingTasks = tasks.filter((task) => task.status !== "completed");
  const role = normalizeRole(user?.role);
  const dashboard = ROLE_DASHBOARDS[role];
  const roleKey = `role.${role}`;
  const isFarmTeam = role === "farmer" || role === "farm_manager";
  const dashboardMetrics = metricsForRole(role, farms, tasks, diagnoses, overview);

  function notificationTitle(item: ActivityItem): string {
    if (item.title) return item.title;
    if (item.title_key) {
      const primitiveParams: Record<string, string | number> = {};
      for (const [name, value] of Object.entries(item.params ?? {})) {
        if (typeof value === "string" || typeof value === "number") primitiveParams[name] = value;
      }
      const translated = t(item.title_key, primitiveParams);
      if (translated !== item.title_key) return translated;
    }
    return item.message ?? t("notifications.title");
  }

  return (
    <Screen title={t("nav.dashboard")} refreshing={loading} onRefresh={load}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
        {typeof user?.preferences?.avatar_url === "string" && user.preferences.avatar_url ? (
          <Image
            source={{ uri: user.preferences.avatar_url }}
            accessibilityLabel={t("profile.title")}
            style={{ width: 52, height: 52, borderRadius: 26 }}
          />
        ) : user ? (
          <View
            accessibilityLabel={t("profile.title")}
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: theme.primary,
            }}
          >
            <Text style={{ color: theme.onPrimary, fontWeight: "800", fontSize: 18 }}>
              {(user.first_name?.[0] ?? "") + (user.last_name?.[0] ?? "")}
            </Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.muted, fontSize: 14 }}>{t("dashboard.welcome")}</Text>
          <Text style={{ color: theme.text, fontSize: 21, fontWeight: "800" }}>
            {user?.first_name ?? ""}
          </Text>
        </View>
      </View>
      {offline ? <Notice message={t("common.offline_banner")} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      <View style={[styles.roleHero, { backgroundColor: theme.primary, borderRadius: theme.radius.lg }]}>
        <Text style={styles.roleLabel}>{t(roleKey)}</Text>
        <Text style={styles.roleTitle}>{t(dashboard.titleKey)}</Text>
        <Text style={styles.roleDescription}>{t(dashboard.descriptionKey)}</Text>
      </View>

      {dashboardMetrics.length > 0 ? (
        <View>
          <SectionTitle>{t("dashboard.role_snapshot")}</SectionTitle>
          <View style={styles.metricGrid}>
            {dashboardMetrics.map((metric) => (
              <View
                key={metric.labelKey}
                style={[
                  styles.metricCard,
                  { backgroundColor: theme.surface, borderColor: theme.line, borderRadius: theme.radius.md },
                ]}
              >
                <Text style={[styles.metricValue, { color: theme.primary }]}>{metric.value}</Text>
                <Text style={[styles.metricLabel, { color: theme.muted }]}>{t(metric.labelKey)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : overviewError ? (
        <ErrorBox message={overviewError} onRetry={load} />
      ) : null}

      <View>
        <SectionTitle>{t("dashboard.quick_tools")}</SectionTitle>
        <View style={styles.actionGrid}>
          {dashboard.actions
            .filter((action) => canAccessRoute(role, action.route))
            .map((action) => (
              <Pressable
                key={action.route}
                accessibilityRole="button"
                accessibilityLabel={t(action.labelKey)}
                onPress={() => router.push(action.route)}
                style={({ pressed }) => [
                  styles.actionTile,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.line,
                    borderRadius: theme.radius.md,
                  },
                  pressed ? styles.actionPressed : null,
                ]}
              >
                <Text style={[styles.actionIcon, { color: theme.primary }]} accessible={false}>
                  {action.icon}
                </Text>
                <Text style={[styles.actionLabel, { color: theme.text }]} numberOfLines={2}>
                  {t(action.labelKey)}
                </Text>
              </Pressable>
            ))}
        </View>
      </View>

      <Card>
        <SectionTitle>{t("common.search")}</SectionTitle>
        <Field label={t("common.search")} value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={search} />
        <SoftButton label={t("common.search")} onPress={search} />
        {results !== null && results.length === 0 ? <Body muted>{t("common.error")}</Body> : null}
        {results?.map((hit, i) => (
          <Body key={hit.id ?? i}>{hit.title ?? hit.name ?? hit.type ?? ""}</Body>
        ))}
      </Card>

      {isFarmTeam ? (
        <>
          <Card>
            <SectionTitle>{t("weather.title")}</SectionTitle>
            <Body muted>{weatherMessage ?? t("weather.not_configured")}</Body>
            <Body muted>{t("weather.risk_note")}</Body>
            <SoftButton label={t("weather.forecast")} onPress={() => router.push("/weather")} />
          </Card>

          <SectionTitle>{t("dashboard.today_tasks")}</SectionTitle>
          {pendingTasks.length === 0 ? (
            <Empty message={t("task.empty")} />
          ) : (
            pendingTasks.slice(0, 5).map((task) => (
              <Card key={task.id}>
                <Body>{task.title}</Body>
                {task.due_date ? (
                  <Body muted>
                    {t("task.due")}: {task.due_date}
                  </Body>
                ) : null}
              </Card>
            ))
          )}
          <SoftButton label={t("nav.tasks")} onPress={() => router.push("/tasks")} />

          <SectionTitle>{t("recommendation.title")}</SectionTitle>
          {recommendations.length === 0 ? (
            <Empty message={t("soil.insufficient_data")} />
          ) : (
            recommendations.map((rec, i) => (
              <Card key={rec.id ?? i}>
                {rec.title ? <Body>{rec.title}</Body> : null}
                {rec.message ? <Body>{rec.message}</Body> : null}
                {rec.why ? (
                  <Body muted>
                    {t("recommendation.why")}: {rec.why}
                  </Body>
                ) : null}
                {rec.next_step ? (
                  <Body muted>
                    {t("recommendation.next_step")}: {rec.next_step}
                  </Body>
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : null}

      {notifications.length > 0 ? (
        <>
          <SectionTitle>{t("notifications.title")}</SectionTitle>
          {notifications.slice(0, 5).map((n, i) => (
            <Card key={n.id ?? i}>
              <Body>{notificationTitle(n)}</Body>
              {!(n.is_read ?? n.read) ? <Chip label={t("notifications.unread")} tone="accent" /> : null}
            </Card>
          ))}
          <SoftButton label={t("notifications.title")} onPress={() => router.push("/notifications")} />
        </>
      ) : null}

      {activity.length > 0 ? (
        <>
          <SectionTitle>{t("dashboard.recent_diagnosis")}</SectionTitle>
          {activity.slice(0, 5).map((a, i) => (
            <Card key={a.id ?? i}>
              <Body>{a.title ?? a.message ?? ""}</Body>
              {a.created_at ? <Body muted>{a.created_at}</Body> : null}
            </Card>
          ))}
        </>
      ) : null}

      {isFarmTeam ? (
        <Card>
          <SectionTitle>{t("settings.offline")}</SectionTitle>
          <Body muted>
            {t("common.sync_pending")}: {pendingCount}
          </Body>
          {lastSync ? (
            <Body muted>
              {t("common.last_synced")}: {new Date(lastSync).toLocaleString()}
            </Body>
          ) : null}
          {pendingCount > 0 ? (
            <PrimaryButton
              label={t("common.retry")}
              onPress={async () => {
                await syncPendingTasks();
                load();
              }}
            />
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
