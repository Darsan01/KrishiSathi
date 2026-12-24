import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Loading, Screen, SectionTitle } from "../src/components";
import { useApp } from "../src/context";

/**
 * Advanced agricultural intelligence (hidden route).
 * Satellite status, disease risk + irrigation for the first plot,
 * yield analytics summary and soil laboratory reports.
 * Defensive about payload shapes; existing i18n keys only — API values
 * are data, unknown/internal keys are not rendered as copy.
 * Vegetation/risk values are indicators, never confirmed diagnoses.
 */
type Row = { label: string; value: string };

function rows(data: unknown, depth = 0): Row[] {
  if (!data || typeof data !== "object" || depth > 1) return [];
  const out: Row[] = [];
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value === "number" && Number.isFinite(value)) out.push({ label: key, value: String(Math.round(value * 100) / 100) });
    else if (typeof value === "string" && value && !key.endsWith("_key") && key !== "id") out.push({ label: key, value });
    else if (typeof value === "boolean") out.push({ label: key, value: value ? "✓" : "—" });
    else if (value && typeof value === "object" && !Array.isArray(value)) out.push(...rows(value, depth + 1));
    if (out.length >= 14) break;
  }
  return out.slice(0, 14);
}
function asList(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  if (data && typeof data === "object") {
    for (const k of ["items", "reports", "results", "data"]) {
      const v = (data as Record<string, unknown>)[k];
      if (Array.isArray(v)) return asList(v);
    }
  }
  return [];
}

export default function AdvancedScreen() {
  const { t, apiFetch } = useApp();
  const [sections, setSections] = useState<{ title: string; rows: Row[]; note?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const out: { title: string; rows: Row[]; note?: string }[] = [];
    try {
      const sat = await apiFetch<unknown>("/satellite/status").catch(() => null);
      const satRows = rows(sat);
      const notConfigured = JSON.stringify(sat ?? "").includes("not_configured");
      out.push({ title: t("nav.weather"), rows: satRows, note: notConfigured || !sat ? t("weather.not_configured") : t("weather.risk_note") });

      const farms = asList(await apiFetch<unknown>("/farms").catch(() => []));
      let plotId: string | null = null;
      if (farms[0]?.id) {
        const plots = asList(await apiFetch<unknown>(`/farms/${farms[0].id}/plots`).catch(() => []));
        plotId = plots[0]?.id ? String(plots[0].id) : null;
      }
      if (plotId) {
        const risk = await apiFetch<unknown>(`/disease-risk/plots/${plotId}`).catch(() => null);
        out.push({ title: t("weather.risk_note"), rows: rows(risk), note: t("soil.lab_recommendation") });
        const irr = await apiFetch<unknown>(`/irrigation/plots/${plotId}/recommendation`).catch(() => null);
        out.push({ title: t("sensor.soil_moisture"), rows: rows(irr) });
      }
      const yieldData = await apiFetch<unknown>("/yield-analytics").catch(() => null);
      out.push({ title: t("analytics.title"), rows: rows(yieldData) });

      const labs = asList(await apiFetch<unknown>("/soil-lab-reports").catch(() => []));
      out.push({
        title: t("soil.analysis"),
        rows: labs.slice(0, 10).map((r) => ({
          label: String(r.lab_name ?? r.laboratory ?? r.sampled_at ?? r.created_at ?? "—"),
          value: String(r.status ?? r.source ?? r.ph ?? "—"),
        })),
        note: labs.length === 0 ? t("soil.insufficient_data") : undefined,
      });
      setSections(out);
    } catch {
      setError(t("common.error"));
    } finally { setLoading(false); }
  }, [apiFetch, t]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (loading) return <Loading />;
  return (
    <Screen title={t("analytics.title")}>
      <SectionTitle>{t("analytics.title")}</SectionTitle>
      {error ? <ErrorBox message={error} /> : null}
      {sections.map((s, i) => (
        <Card key={i}>
          <SectionTitle>{s.title}</SectionTitle>
          {s.rows.length === 0 ? <Empty message={s.note ?? t("soil.insufficient_data")} /> : (
            <ChipRow>{s.rows.map((r, j) => <Chip key={j} label={`${r.label}: ${r.value}`} />)}</ChipRow>
          )}
          {s.note && s.rows.length > 0 ? <Body>{s.note}</Body> : null}
        </Card>
      ))}
    </Screen>
  );
}
