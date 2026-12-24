import { useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

/**
 * Disease library (Phase 4).
 * GET /disease-library via api.raw (packages/ is owned by the web agent).
 * The payload is normalised defensively: a bare array, or wrapped under
 * diseases/items/results/library. Entry text (names, symptoms, guidance)
 * is server-provided content; every UI label uses an existing i18n key.
 * No treatment/dosage text is generated on-device — only what the backend
 * returns is shown, with the experimental-screening notice retained.
 */
interface DiseaseEntry {
  id: string;
  name: string;
  scientificName?: string;
  category?: string;
  severity?: string;
  description?: string;
  symptoms: string[];
  guidance: string[];
  sources: string[];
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
      const text = asText(row.title) ?? asText(row.name) ?? asText(row.source) ?? asText(row.text);
      if (text) out.push(text);
    }
  }
  return out;
}

function asDiseases(data: unknown): DiseaseEntry[] {
  let rows: unknown[] = [];
  if (Array.isArray(data)) rows = data;
  else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of ["diseases", "items", "results", "library", "entries"]) {
      if (Array.isArray(obj[key])) {
        rows = obj[key] as unknown[];
        break;
      }
    }
  }
  const out: DiseaseEntry[] = [];
  rows.forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    const r = row as Record<string, unknown>;
    const name = asText(r.name) ?? asText(r.title) ?? asText(r.label) ?? asText(r.disease);
    if (!name) return;
    out.push({
      id: asText(r.id) ?? asText(r.slug) ?? `${name}-${index}`,
      name,
      scientificName: asText(r.scientific_name) ?? asText(r.scientificName),
      category: asText(r.category) ?? asText(r.type) ?? asText(r.affected_part),
      severity: asText(r.severity),
      description: asText(r.description) ?? asText(r.summary) ?? asText(r.overview),
      symptoms: [
        ...asTextList(r.symptoms),
        ...asTextList(r.signs),
        ...asTextList(r.identification),
      ],
      guidance: [
        ...asTextList(r.management),
        ...asTextList(r.prevention),
        ...asTextList(r.control),
        ...asTextList(r.recommendations),
        ...asTextList(r.next_steps),
      ],
      sources: [...asTextList(r.sources), ...asTextList(r.source), ...asTextList(r.references)],
    });
  });
  return out;
}

export default function DiseaseLibraryScreen() {
  const { t, api } = useApp();
  const [entries, setEntries] = useState<DiseaseEntry[]>([]);
  const [selected, setSelected] = useState<DiseaseEntry | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEntries(asDiseases(await api.raw<unknown>("/disease-library")));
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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) =>
      [entry.name, entry.scientificName ?? "", entry.category ?? "", entry.description ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [entries, query]);

  if (selected) {
    return (
      <Screen title={t("scan.result")}>
        <SoftButton label={t("common.back")} onPress={() => setSelected(null)} />
        <Card>
          <SectionTitle>{selected.name}</SectionTitle>
          {selected.scientificName ? <Body muted>{selected.scientificName}</Body> : null}
          <ChipRow>
            {selected.category ? <Chip label={selected.category} /> : null}
            {selected.severity ? (
              <Chip label={`${t("scan.severity")}: ${selected.severity}`} tone="accent" />
            ) : null}
          </ChipRow>
          {selected.description ? (
            <>
              <SectionTitle>{t("common.description")}</SectionTitle>
              <Body>{selected.description}</Body>
            </>
          ) : null}
          {selected.symptoms.length > 0 ? (
            <>
              <SectionTitle>{t("common.description")}</SectionTitle>
              {selected.symptoms.map((line, i) => (
                <Body key={`symptom-${i}`}>• {line}</Body>
              ))}
            </>
          ) : null}
          {selected.guidance.length > 0 ? (
            <>
              <SectionTitle>{t("recommendation.next_step")}</SectionTitle>
              {selected.guidance.map((line, i) => (
                <Body key={`guidance-${i}`}>• {line}</Body>
              ))}
            </>
          ) : null}
          {selected.sources.length > 0 ? (
            <>
              <SectionTitle>{t("assistant.citations")}</SectionTitle>
              {selected.sources.map((line, i) => (
                <Body key={`source-${i}`} muted>
                  {line}
                </Body>
              ))}
            </>
          ) : null}
        </Card>
        <Notice message={t("scan.experimental")} />
      </Screen>
    );
  }

  return (
    <Screen title={t("scan.result")} refreshing={loading} onRefresh={load}>
      <Notice message={t("scan.experimental")} />
      <Card>
        <Field
          label={t("common.search")}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
        />
      </Card>
      {loading && entries.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && !error && visible.length === 0 ? <Empty message={t("common.empty")} /> : null}
      {visible.map((entry) => (
        <Card key={entry.id}>
          <SectionTitle>{entry.name}</SectionTitle>
          {entry.scientificName ? <Body muted>{entry.scientificName}</Body> : null}
          <ChipRow>
            {entry.category ? <Chip label={entry.category} /> : null}
            {entry.severity ? (
              <Chip label={`${t("scan.severity")}: ${entry.severity}`} tone="accent" />
            ) : null}
          </ChipRow>
          {entry.description ? <Body>{entry.description}</Body> : null}
          <SoftButton label={t("common.view")} onPress={() => setSelected(entry)} />
        </Card>
      ))}
    </Screen>
  );
}
