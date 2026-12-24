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
  Screen,
  SectionTitle,
} from "../src/components";
import { useApp } from "../src/context";

/**
 * Seasonal calendar (Phase 4).
 * GET /calendar/seasonal via api.raw (packages/ is owned by the web agent).
 * The payload is normalised defensively: a bare array of month/activity
 * rows, wrapped under months/items/results/calendar/entries, or an object
 * keyed by month. Entry text is server-provided content; every UI label
 * uses an existing i18n key. Nothing is invented on-device: if the backend
 * returns no entries, the honest empty state is shown.
 */
interface SeasonalEntry {
  id: string;
  month?: number;
  monthLabel?: string;
  season?: string;
  title: string;
  description?: string;
  activities: string[];
  crop?: string;
  region?: string;
}

function asText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asTextList(value: unknown): string[] {
  if (typeof value === "string" && value.trim()) return [value.trim()];
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim()) out.push(item.trim());
    else if (item && typeof item === "object") {
      const row = item as Record<string, unknown>;
      const text =
        asText(row.title) ?? asText(row.name) ?? asText(row.activity) ?? asText(row.text);
      if (text) out.push(text);
    }
  }
  return out;
}

function asMonth(value: unknown): number | undefined {
  if (typeof value === "number" && value >= 1 && value <= 12) return Math.trunc(value);
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 12) return parsed;
  }
  return undefined;
}

function toEntry(row: Record<string, unknown>, index: number, monthHint?: number): SeasonalEntry | null {
  const month = asMonth(row.month) ?? asMonth(row.month_number) ?? monthHint;
  const monthLabel =
    asText(row.month_name) ?? (typeof row.month === "string" ? asText(row.month) : undefined);
  const title =
    asText(row.title) ??
    asText(row.activity) ??
    asText(row.name) ??
    asText(row.season) ??
    monthLabel ??
    (month != null ? String(month) : undefined);
  if (!title) return null;
  return {
    id: asText(row.id) ?? `${month ?? "season"}-${title}-${index}`,
    month,
    monthLabel,
    season: asText(row.season),
    title,
    description: asText(row.description) ?? asText(row.summary) ?? asText(row.notes) ?? asText(row.note),
    activities: [
      ...asTextList(row.activities),
      ...asTextList(row.tasks),
      ...asTextList(row.recommendations),
      ...asTextList(row.actions),
    ],
    crop: asText(row.crop),
    region: asText(row.region) ?? asText(row.area),
  };
}

function asSeasonal(data: unknown): SeasonalEntry[] {
  const out: SeasonalEntry[] = [];
  const pushRows = (rows: unknown[], monthHint?: number) => {
    rows.forEach((row, index) => {
      if (typeof row === "string" && row.trim()) {
        out.push({
          id: `${monthHint ?? "season"}-${index}`,
          month: monthHint,
          title: row.trim(),
          activities: [],
        });
      } else if (row && typeof row === "object") {
        const entry = toEntry(row as Record<string, unknown>, index, monthHint);
        if (entry) out.push(entry);
      }
    });
  };

  if (Array.isArray(data)) {
    pushRows(data);
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    let wrapped = false;
    for (const key of ["months", "items", "results", "calendar", "entries", "seasons"]) {
      if (Array.isArray(obj[key])) {
        pushRows(obj[key] as unknown[]);
        wrapped = true;
        break;
      }
    }
    if (!wrapped) {
      // Object keyed by month number/name: { "1": [...], "2": {...} }.
      for (const [key, value] of Object.entries(obj)) {
        const month = asMonth(key);
        if (Array.isArray(value)) pushRows(value, month);
        else if (value && typeof value === "object") {
          const entry = toEntry(value as Record<string, unknown>, out.length, month);
          if (entry) out.push(entry);
        }
      }
    }
  }

  // Calendar order when month numbers are known; stable otherwise.
  return out
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const am = a.entry.month ?? 99;
      const bm = b.entry.month ?? 99;
      return am === bm ? a.index - b.index : am - bm;
    })
    .map(({ entry }) => entry);
}

export default function SeasonalCalendarScreen() {
  const { t, api } = useApp();
  const [entries, setEntries] = useState<SeasonalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentMonth = new Date().getMonth() + 1;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEntries(asSeasonal(await api.raw<unknown>("/calendar/seasonal")));
    } catch {
      setError(t("common.api_unreachable"));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Screen title={t("weather.title")} refreshing={loading} onRefresh={load}>
      <Notice message={t("weather.risk_note")} />
      {loading && entries.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && !error && entries.length === 0 ? <Empty message={t("common.empty")} /> : null}
      {entries.map((entry) => {
        const isCurrent = entry.month === currentMonth;
        const monthText =
          entry.monthLabel ?? (entry.month != null ? String(entry.month) : undefined);
        return (
          <Card key={entry.id}>
            <SectionTitle>{entry.title}</SectionTitle>
            <ChipRow>
              {monthText ? (
                <Chip
                  label={`${t("common.date")}: ${monthText}`}
                  tone={isCurrent ? "accent" : "muted"}
                />
              ) : null}
              {entry.season && entry.season !== entry.title ? <Chip label={entry.season} /> : null}
              {entry.crop ? <Chip label={entry.crop} /> : null}
              {entry.region ? <Chip label={entry.region} /> : null}
              {isCurrent ? <Chip label={t("dashboard.today_tasks")} tone="accent" /> : null}
            </ChipRow>
            {entry.description ? <Body>{entry.description}</Body> : null}
            {entry.activities.length > 0 ? (
              <>
                <SectionTitle>{t("recommendation.next_step")}</SectionTitle>
                {entry.activities.map((line, i) => (
                  <Body key={`activity-${i}`}>• {line}</Body>
                ))}
              </>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
