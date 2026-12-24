import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import type { Farm, Plot, SuitabilityAssessment } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  ErrorBox,
  Field,
  Notice,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

/** Crop codes sent to the backend suitability service (data values). */
const CROPS = ["tea", "coffee", "cardamom", "ginger", "maize", "rice", "vegetables"];
/** Drainage enum values accepted by the backend (data values). */
const DRAINAGE = ["good", "moderate", "poor"];

function classificationKey(classification: string): string {
  switch (classification) {
    case "suitable":
      return "soil.suitable";
    case "conditionally_suitable":
      return "soil.conditionally_suitable";
    case "unsuitable":
      return "soil.unsuitable";
    default:
      return "soil.insufficient_data";
  }
}

export default function SoilScreen() {
  const { t, api } = useApp();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [plotId, setPlotId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [drainage, setDrainage] = useState<string>("good");
  const [texture, setTexture] = useState("");
  const [assessments, setAssessments] = useState<SuitabilityAssessment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await api.listFarms();
      setFarms(list);
      if (list[0] && !farmId) {
        setFarmId(list[0].id);
        setPlots(await api.listPlots(list[0].id).catch(() => []));
      }
    } catch {
      setError(t("common.error"));
    }
  }, [api, farmId, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function set(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function num(key: string): number | undefined {
    const raw = values[key]?.trim();
    if (!raw) return undefined;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  async function submit(compare: boolean) {
    const ph = num("ph");
    if (ph !== undefined && (ph < 0 || ph > 14)) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    setAssessments([]);
    try {
      const sample = await api.createSoilSample({
        farm_id: farmId ?? undefined,
        plot_id: plotId ?? undefined,
        ph,
        organic_matter_percent: num("organic"),
        nitrogen: num("nitrogen"),
        phosphorus: num("phosphorus"),
        potassium: num("potassium"),
        ec: num("ec"),
        texture: texture.trim() || undefined,
        drainage,
        depth_cm: num("depth"),
        elevation_m: num("elevation"),
        slope_degrees: num("slope"),
        annual_rainfall_mm: num("rainfall"),
        mean_temperature_c: num("temperature"),
        source: "farmer_input",
      });
      if (compare) {
        setAssessments(await api.compareCrops(sample.id, CROPS));
      } else {
        setAssessments([await api.assessSoil(sample.id, "tea")]);
      }
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  const fields: Array<[string, string]> = [
    ["ph", t("soil.ph")],
    ["organic", t("soil.organic_matter")],
    ["nitrogen", t("sensor.nitrogen")],
    ["phosphorus", t("sensor.phosphorus")],
    ["potassium", t("sensor.potassium")],
    ["ec", t("sensor.ec")],
    ["depth", t("soil.depth")],
    ["elevation", t("soil.elevation")],
    ["slope", t("soil.slope")],
    ["rainfall", t("soil.rainfall")],
    ["temperature", t("soil.temperature")],
  ];

  return (
    <Screen title={t("soil.analysis")}>
      <Notice message={t("soil.lab_recommendation")} />
      {error ? <ErrorBox message={error} /> : null}

      <Card>
        <SectionTitle>{t("scan.select_plot")}</SectionTitle>
        {farms.length === 0 ? (
          <Body muted>{t("farm.empty")}</Body>
        ) : (
          <ChipRow>
            {farms.map((farm) => (
              <Chip
                key={farm.id}
                label={farm.name}
                selected={farmId === farm.id}
                onPress={async () => {
                  setFarmId(farm.id);
                  setPlotId(null);
                  setPlots(await api.listPlots(farm.id).catch(() => []));
                }}
              />
            ))}
          </ChipRow>
        )}
        {plots.length > 0 ? (
          <ChipRow>
            {plots.map((plot) => (
              <Chip
                key={plot.id}
                label={plot.name}
                selected={plotId === plot.id}
                onPress={() => setPlotId(plot.id)}
              />
            ))}
          </ChipRow>
        ) : null}
      </Card>

      <Card>
        {fields.map(([key, label]) => (
          <Field
            key={key}
            label={label}
            value={values[key] ?? ""}
            onChangeText={(v) => set(key, v)}
            keyboardType="decimal-pad"
          />
        ))}
        <Field label={t("soil.texture")} value={texture} onChangeText={setTexture} />
        <Body>{t("soil.drainage")}</Body>
        <ChipRow>
          {DRAINAGE.map((value) => (
            <Chip
              key={value}
              label={value}
              selected={drainage === value}
              onPress={() => setDrainage(value)}
            />
          ))}
        </ChipRow>
        <PrimaryButton label={t("soil.assess")} onPress={() => submit(false)} busy={busy} />
        <SoftButton label={t("soil.compare_crops")} onPress={() => submit(true)} />
      </Card>

      {assessments.map((assessment, i) => {
        const favourable = assessment.favourable_factors ?? assessment.favorable_factors ?? [];
        return (
          <Card key={assessment.id ?? `${assessment.crop}-${i}`}>
            <SectionTitle>
              {assessment.crop}: {t(classificationKey(assessment.classification))}
            </SectionTitle>
            {assessment.score != null ? (
              <Body muted>
                {t("soil.suitability")}: {assessment.score}
              </Body>
            ) : null}
            {assessment.confidence != null ? (
              <Body muted>
                {t("scan.confidence")}: {assessment.confidence}
              </Body>
            ) : null}
            {favourable.length > 0 ? (
              <>
                <Body>{t("soil.favourable")}</Body>
                {favourable.map((factor) => (
                  <Body key={factor} muted>
                    • {factor}
                  </Body>
                ))}
              </>
            ) : null}
            {(assessment.limiting_factors ?? []).length > 0 ? (
              <>
                <Body>{t("soil.limiting")}</Body>
                {assessment.limiting_factors?.map((factor) => (
                  <Body key={factor} muted>
                    • {factor}
                  </Body>
                ))}
              </>
            ) : null}
            {(assessment.missing_information ?? []).length > 0 ? (
              <>
                <Body>{t("soil.missing")}</Body>
                {assessment.missing_information?.map((item) => (
                  <Body key={item} muted>
                    • {item}
                  </Body>
                ))}
              </>
            ) : null}
            {(assessment.data_sources ?? []).map((source) => (
              <Body key={source} muted>
                {source}
              </Body>
            ))}
            <Body muted>{t("soil.lab_recommendation")}</Body>
          </Card>
        );
      })}
    </Screen>
  );
}
