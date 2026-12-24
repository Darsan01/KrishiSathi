import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Loading, Screen, SectionTitle } from "../src/components";
import { useApp } from "../src/context";

/**
 * Farm analytics summary (Phase 3).
 * GET /analytics/summary via api.raw (packages/ is owned by the web agent).
 * The payload shape is normalised defensively: top-level numeric fields, or
 * a nested counts/summary object. Only fields with an existing i18n label
 * are rendered — unknown keys are skipped rather than shown as raw English.
 */
const LABEL_KEYS: Record<string, string> = {
  farms: "analytics.total_farms",
  total_farms: "analytics.total_farms",
  active_farms: "dashboard.active_farms",
  plots: "admin.stat_plots",
  total_plots: "admin.stat_plots",
  tasks: "admin.stat_tasks",
  total_tasks: "admin.stat_tasks",
  tasks_completed: "analytics.tasks_completed",
  completed_tasks: "analytics.tasks_completed",
  tasks_pending: "task.pending",
  pending_tasks: "task.pending",
  diagnoses: "analytics.diagnoses",
  total_diagnoses: "analytics.diagnoses",
  scans: "analytics.diagnoses",
  total_scans: "dashboard.total_scans",
  devices: "admin.stat_devices",
  total_devices: "admin.stat_devices",
  simulated_devices: "sensor.simulated",
  readings: "admin.stat_readings",
  soil_samples: "admin.stat_soil_samples",
  orders: "admin.stat_orders",
  total_orders: "admin.stat_orders",
  posts: "admin.stat_posts",
  products: "admin.stat_products",
  expert_requests: "admin.stat_expert_requests",
  expert_requests_open: "expert.status_open",
  notifications: "admin.stat_notifications",
  unread_notifications: "notifications.unread",
  lessons: "admin.stat_lessons",
  lessons_completed: "task.completed",
  completed_lessons: "task.completed",
};

function asStats(data: unknown): { key: string; value: number }[] {
  if (!data || typeof data !== "object") return [];
  const root = data as Record<string, unknown>;
  const sources: Record<string, unknown>[] = [root];
  for (const nested of ["counts", "summary", "stats", "totals"]) {
    const value = root[nested];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      sources.push(value as Record<string, unknown>);
    }
  }
  const seen = new Set<string>();
  const out: { key: string; value: number }[] = [];
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const labelKey = LABEL_KEYS[key];
      if (!labelKey || seen.has(labelKey)) continue;
      seen.add(labelKey);
      out.push({ key: labelKey, value });
    }
  }
  return out;
}

export default function AnalyticsScreen() {
  const { t, api } = useApp();
  const [stats, setStats] = useState<{ key: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      setStats(asStats(await api.raw<unknown>("/analytics/summary")));
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setLoading(false); }
  }, [api, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <Screen title={t("analytics.title")} refreshing={loading} onRefresh={load}>
      {loading && stats.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && !error && stats.length === 0 ? <Empty message={t("analytics.empty")} /> : null}
      {stats.map((stat) => (
        <Card key={stat.key}>
          <SectionTitle>{t(stat.key)}</SectionTitle>
          <ChipRow>
            <Chip label={String(stat.value)} />
          </ChipRow>
        </Card>
      ))}
      {stats.length > 0 ? <Body muted>{t("dashboard.overview")}</Body> : null}
    </Screen>
  );
}
