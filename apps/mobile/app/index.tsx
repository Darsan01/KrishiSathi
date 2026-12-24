import { useFocusEffect, useRouter } from "expo-router";
import { Image, Text, View } from "react-native";
import React, { useCallback, useState } from "react";
import type { Diagnosis, Farm, Recommendation, Task } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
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

export default function DashboardScreen() {
  const { t, user, api, apiFetch, pendingCount, lastSync, syncPendingTasks, refreshSyncState } =
    useApp();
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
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
  }, [api, apiFetch, refreshSyncState, t]);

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
  const role = user?.role;
  const isExpert =
    role === "agricultural_expert" ||
    role === "agricultural_administrator" ||
    role === "platform_administrator" || role === "super_admin" ||
    role === "expert" ||
    role === "agri_admin" ||
    role === "platform_admin";
  const isAdmin =
    role === "agricultural_administrator" ||
    role === "platform_administrator" ||
    role === "agri_admin" ||
    role === "platform_admin";
  const isIotAdmin =
    role === "iot_administrator" || role === "platform_administrator" || role === "super_admin" || role === "iot_admin" || role === "platform_admin";
  const isFarmTeam = role === "farmer" || role === "farm_manager";
  const roleKey =
    role === "expert"
      ? "role.agricultural_expert"
      : role === "agri_admin"
        ? "role.agricultural_administrator"
        : role === "iot_admin"
          ? "role.iot_administrator"
          : role === "platform_admin"
            ? "role.platform_administrator"
            : role
              ? `role.${role}`
              : "profile.role";
  const unreadNotifications = notifications.filter((n) => !(n.is_read ?? n.read)).length;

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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {typeof user?.preferences?.avatar_url === "string" && user.preferences.avatar_url ? (
          <Image source={{ uri: user.preferences.avatar_url }} accessibilityLabel={t("profile.title")}
            style={{ width: 48, height: 48, borderRadius: 24 }} />
        ) : user ? (
          <View accessibilityLabel={t("profile.title")} style={{ width: 48, height: 48, borderRadius: 24,
            alignItems: "center", justifyContent: "center", backgroundColor: "#1e7a3a" }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>
              {(user.first_name?.[0] ?? "") + (user.last_name?.[0] ?? "")}
            </Text>
          </View>
        ) : null}
        <Body>
          {t("dashboard.welcome")}
          {user ? `, ${user.first_name}` : ""} 🌱
        </Body>
      </View>
      {offline ? <Notice message={t("common.offline_banner")} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      <Card>
        <SectionTitle>{t("dashboard.overview")}</SectionTitle>
        <ChipRow>
          <Chip label={`${t("dashboard.active_farms")}: ${farms.length}`} />
          <Chip label={`${t("dashboard.total_scans")}: ${diagnoses.length}`} />
          <Chip
            label={`${t("dashboard.need_action")}: ${pendingTasks.length}`}
            tone={pendingTasks.length > 0 ? "accent" : "muted"}
          />
        </ChipRow>
        {farms.length === 0 ? <Body muted>{t("farm.empty")}</Body> : null}
      </Card>

      <Card>
        <SectionTitle>{t("common.search")}</SectionTitle>
        <Field label={t("common.search")} value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={search} />
        <SoftButton label={t("common.search")} onPress={search} />
        {results !== null && results.length === 0 ? <Body muted>{t("common.error")}</Body> : null}
        {results?.map((hit, i) => (
          <Body key={hit.id ?? i}>{hit.title ?? hit.name ?? hit.type ?? ""}</Body>
        ))}
      </Card>

      <Card>
        <SectionTitle>{t("dashboard.quick_tools")}</SectionTitle>
        <ChipRow>
          <Chip label={t("nav.scan")} onPress={() => router.push("/scan")} />
          <Chip label={t("nav.sensors")} onPress={() => router.push("/sensors")} />
          <Chip label={t("nav.soil")} onPress={() => router.push("/soil")} />
          <Chip label={t("nav.tasks")} onPress={() => router.push("/tasks")} />
          <Chip label={t("nav.farms")} onPress={() => router.push("/farms")} />
          <Chip label={t("nav.assistant")} onPress={() => router.push("/assistant")} />
          <Chip label={t("nav.learning")} onPress={() => router.push("/learning")} />
          <Chip label={t("nav.community")} onPress={() => router.push("/community")} />
          <Chip label={t("nav.marketplace")} onPress={() => router.push("/marketplace")} />
          <Chip label={t("nav.expert")} onPress={() => router.push("/expert")} />
          <Chip label={t("nav.analytics")} onPress={() => router.push("/analytics")} />
          <Chip label={t("scan.result")} onPress={() => router.push("/disease-library")} />
          <Chip label={t("weather.title")} onPress={() => router.push("/seasonal-calendar")} />
          <Chip label={t("analytics.summary")} onPress={() => router.push("/finance")} />
          <Chip label={t("farm.crop")} onPress={() => router.push("/harvest")} />
          <Chip
            label={`${t("notifications.title")}${unreadNotifications ? `: ${unreadNotifications}` : ""}`}
            tone={unreadNotifications ? "accent" : undefined}
            onPress={() => router.push("/notifications")}
          />
          <Chip label={t("admin.users")} onPress={() => router.push("/farm-members")} />
          <Chip label={t("farm.location")} onPress={() => router.push("/location")} />
          <Chip label={t("analytics.title")} onPress={() => router.push("/advanced")} />
        </ChipRow>
      </Card>

      {user ? (
        <Card>
          <SectionTitle>{t(roleKey)}</SectionTitle>
          <ChipRow>
            <Chip label={t(roleKey)} tone="accent" />
            {isFarmTeam ? (
              <>
                <Chip label={t("nav.farms")} onPress={() => router.push("/farms")} />
                <Chip label={t("admin.users")} onPress={() => router.push("/farm-members")} />
                <Chip label={t("nav.tasks")} onPress={() => router.push("/tasks")} />
                <Chip label={t("nav.finance")} onPress={() => router.push("/finance")} />
                <Chip label={t("nav.harvest")} onPress={() => router.push("/harvest")} />
              </>
            ) : null}
            {isExpert ? (
              <>
                <Chip label={t("expert.queue")} onPress={() => router.push("/expert")} />
                <Chip label={t("nav.scan")} onPress={() => router.push("/scan")} />
                <Chip label={t("nav.diseases")} onPress={() => router.push("/disease-library")} />
                <Chip label={t("nav.analytics")} onPress={() => router.push("/analytics")} />
              </>
            ) : null}
            {isAdmin ? (
              <>
                <Chip label={t("admin.stats")} onPress={() => router.push("/analytics")} />
                <Chip label={t("admin.users")} onPress={() => router.push("/farm-members")} />
                <Chip label={t("nav.community")} onPress={() => router.push("/community")} />
                <Chip label={t("nav.settings")} onPress={() => router.push("/settings")} />
              </>
            ) : null}
            {isIotAdmin ? (
              <>
                <Chip label={t("admin.devices")} onPress={() => router.push("/sensors")} />
                <Chip label={t("sensor.calibration")} onPress={() => router.push("/sensors")} />
                <Chip label={t("nav.farms")} onPress={() => router.push("/farms")} />
                <Chip label={t("farm.location")} onPress={() => router.push("/location")} />
              </>
            ) : null}
          </ChipRow>
        </Card>
      ) : null}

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
    </Screen>
  );
}
