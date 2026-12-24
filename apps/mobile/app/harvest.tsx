import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import type { Farm } from "@chiya/shared-types";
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

/**
 * Harvest records (Phase 5).
 * GET /harvest and POST /harvest via api.raw (packages/ is owned by the
 * web agent; the backend lands in parallel). Payloads are normalised
 * defensively: bare arrays or wrapped lists, and common field aliases for
 * crop/quantity/date. Only existing i18n keys are used — the screen title
 * reuses farm.crop because no harvest.* keys exist yet (parent/web agent
 * may add dedicated keys later).
 */
const CROPS = ["tea", "cardamom", "coffee", "ginger", "maize", "rice", "vegetables"] as const;

interface HarvestEntry {
  id?: string;
  farm_id?: string;
  plot_id?: string;
  crop?: string;
  quantity?: number | string;
  quantity_kg?: number | string;
  amount_kg?: number | string;
  unit?: string;
  quality?: string;
  grade?: string;
  harvest_date?: string;
  date?: string;
  created_at?: string;
  notes?: string;
  note?: string;
  description?: string;
}

function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of keys) if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

function entryQuantity(entry: HarvestEntry): number {
  const value = Number(entry.quantity_kg ?? entry.quantity ?? entry.amount_kg ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function formatQuantity(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export default function HarvestScreen() {
  const { t, api } = useApp();
  const [entries, setEntries] = useState<HarvestEntry[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [crop, setCrop] = useState<(typeof CROPS)[number]>("tea");
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [harvestRows, farmRows] = await Promise.all([
        api.raw<unknown>("/harvest"),
        api.listFarms().catch(() => [] as Farm[]),
      ]);
      setEntries(
        asArray<HarvestEntry>(harvestRows, ["harvest", "harvests", "records", "items"]),
      );
      setFarms(farmRows);
      setFarmId((current) => current ?? farmRows[0]?.id ?? null);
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

  const totalKg = useMemo(
    () => entries.reduce((sum, entry) => sum + entryQuantity(entry), 0),
    [entries],
  );

  async function addEntry() {
    const value = Number(quantity);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("common.invalid_number"));
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const note = notes.trim() || undefined;
      await api.raw("/harvest", {
        method: "POST",
        body: JSON.stringify({
          farm_id: farmId ?? undefined,
          crop,
          quantity: value,
          quantity_kg: value,
          unit: "kg",
          harvest_date: date.trim() || undefined,
          date: date.trim() || undefined,
          notes: note,
          note,
          description: note,
        }),
      });
      setQuantity("");
      setNotes("");
      setMessage(t("common.success_saved"));
      await load();
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t("farm.crop")} refreshing={loading} onRefresh={load}>
      {message ? <Notice message={message} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {loading && entries.length === 0 ? <Loading /> : null}

      <Card>
        <SectionTitle>{t("analytics.summary")}</SectionTitle>
        <ChipRow>
          <Chip label={`${t("marketplace.total")}: ${formatQuantity(totalKg)} kg`} tone="accent" />
          <Chip label={`${t("common.view")}: ${entries.length}`} />
        </ChipRow>
      </Card>

      <Card>
        <SectionTitle>{t("common.add")}</SectionTitle>
        {farms.length > 0 ? (
          <>
            <Body muted>{t("farm.select_farm")}</Body>
            <ChipRow>
              {farms.map((farm) => (
                <Chip
                  key={farm.id}
                  label={farm.name}
                  selected={farmId === farm.id}
                  onPress={() => setFarmId(farm.id)}
                />
              ))}
            </ChipRow>
          </>
        ) : null}
        <Body muted>{t("farm.crop")}</Body>
        <ChipRow>
          {CROPS.map((option) => (
            <Chip
              key={option}
              label={t(`crop.${option}`)}
              selected={crop === option}
              onPress={() => setCrop(option)}
            />
          ))}
        </ChipRow>
        <Field
          label={`${t("marketplace.quantity")} (kg)`}
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          placeholder="0"
        />
        <Field
          label={t("common.date")}
          value={date}
          onChangeText={setDate}
          placeholder="2026-12-31"
        />
        <Field label={t("common.description")} value={notes} onChangeText={setNotes} />
        <PrimaryButton label={t("common.add")} onPress={addEntry} busy={busy} />
      </Card>

      <SectionTitle>{t("common.view")}</SectionTitle>
      {!loading && entries.length === 0 ? <Empty message={t("common.empty")} /> : null}
      {entries.map((entry, index) => {
        const when = entry.harvest_date ?? entry.date ?? entry.created_at;
        const cropLabel =
          entry.crop && (CROPS as readonly string[]).includes(entry.crop)
            ? t(`crop.${entry.crop}`)
            : entry.crop;
        return (
          <Card key={entry.id ?? index}>
            {cropLabel ? <Body>{cropLabel}</Body> : null}
            {entry.notes ?? entry.note ?? entry.description ? (
              <Body muted>{entry.notes ?? entry.note ?? entry.description}</Body>
            ) : null}
            <ChipRow>
              <Chip
                label={`${t("marketplace.quantity")}: ${formatQuantity(entryQuantity(entry))} ${
                  entry.unit ?? "kg"
                }`}
                tone="accent"
              />
              {entry.quality ?? entry.grade ? (
                <Chip label={`${t("common.status")}: ${entry.quality ?? entry.grade}`} />
              ) : null}
              {when ? (
                <Chip
                  label={`${t("common.date")}: ${
                    when.length > 10 ? new Date(when).toLocaleDateString() : when
                  }`}
                />
              ) : null}
            </ChipRow>
          </Card>
        );
      })}
      <SoftButton label={t("common.refresh")} onPress={load} />
    </Screen>
  );
}
