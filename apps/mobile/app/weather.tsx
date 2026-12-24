import React, { useCallback, useEffect, useState } from "react";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Loading, Notice, Screen, SectionTitle } from "../src/components";
import { useApp } from "../src/context";

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

function rowsOf(data: unknown): Row[] {
  if (Array.isArray(data)) return data as Row[];
  if (data && typeof data === "object") {
    const o = data as Row;
    for (const k of ["forecast", "daily", "days", "items", "entries", "list"]) {
      if (Array.isArray(o[k])) return o[k] as Row[];
    }
  }
  return [];
}

export default function WeatherScreen() {
  const { t, api, apiFetch } = useApp();
  const [current, setCurrent] = useState<Row | null>(null);
  const [forecast, setForecast] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const farms = await api.listFarms();
      const farm = farms.find((f) => f.latitude != null && f.longitude != null);
      if (!farm) { setCurrent({ status: "not_configured" }); return; }
      const q = `latitude=${farm.latitude}&longitude=${farm.longitude}`;
      const cur = await apiFetch<Row>(`/weather?${q}`).catch(() => ({ status: "not_configured" } as Row));
      setCurrent(cur);
      // Forecast endpoint is phase-6 backend work; absence degrades honestly.
      const fc = await apiFetch<unknown>(`/weather/forecast?${q}`).catch(() => null);
      setForecast(rowsOf(fc));
    } catch { setError(t("common.error")); } finally { setLoading(false); }
  }, [api, apiFetch, t]);

  useEffect(() => { load(); }, [load]);
  if (loading) return <Screen title={t("weather.title")}><Loading /></Screen>;

  const notConfigured = !current || current.status === "not_configured";
  const temp = num(current?.temperature_c ?? current?.temp_c ?? current?.temperature);
  const humidity = num(current?.humidity_percent ?? current?.humidity);
  const wind = num(current?.wind_kmh ?? current?.wind_speed);
  const condition = str(current?.condition ?? current?.description ?? current?.summary);

  return (
    <Screen title={t("weather.title")} refreshing={loading} onRefresh={load}>
      <Notice message={t("weather.risk_note")} />
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      <Card>
        <SectionTitle>{t("weather.title")}</SectionTitle>
        {notConfigured ? <Body muted>{t("weather.not_configured")}</Body> : (
          <>
            {condition ? <Body>{condition}</Body> : null}
            <ChipRow>
              {temp != null ? <Chip label={`${t("weather.temperature")}: ${temp}°C`} /> : null}
              {humidity != null ? <Chip label={`${t("weather.humidity")}: ${humidity}%`} /> : null}
              {wind != null ? <Chip label={`${t("weather.wind")}: ${wind} km/h`} /> : null}
            </ChipRow>
          </>
        )}
      </Card>
      <SectionTitle>{t("weather.forecast")}</SectionTitle>
      {forecast.length === 0 ? <Empty message={t("weather.not_configured")} /> : forecast.slice(0, 7).map((d, i) => {
        const date = str(d.date ?? d.day ?? d.dt_txt) ?? `#${i + 1}`;
        const hi = num(d.temp_max_c ?? d.max_temp_c ?? d.temperature_max);
        const lo = num(d.temp_min_c ?? d.min_temp_c ?? d.temperature_min);
        const rain = num(d.rain_probability ?? d.pop ?? d.precipitation_probability);
        const cond = str(d.condition ?? d.description ?? d.summary);
        return (
          <Card key={date + i}>
            <Body>{date}{cond ? ` — ${cond}` : ""}</Body>
            <ChipRow>
              {hi != null ? <Chip label={`${t("weather.temperature")}: ${lo != null ? `${lo}–` : ""}${hi}°C`} /> : null}
              {rain != null ? <Chip label={`${t("weather.rain_probability")}: ${rain <= 1 ? Math.round(rain * 100) : rain}%`} /> : null}
            </ChipRow>
          </Card>
        );
      })}
    </Screen>
  );
}
