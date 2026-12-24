import { useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useState } from "react";
import { Image } from "react-native";
import type { Diagnosis, Farm, Plot } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Notice,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

interface PickedImage {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export default function ScanScreen() {
  const { t, api } = useApp();
  const [image, setImage] = useState<PickedImage | null>(null);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [plotId, setPlotId] = useState<string | null>(null);
  const [result, setResult] = useState<Diagnosis | null>(null);
  const [history, setHistory] = useState<Diagnosis[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [farmList, diagnosisList] = await Promise.all([
        api.listFarms(),
        api.listDiagnoses().catch(() => [] as Diagnosis[]),
      ]);
      setFarms(farmList);
      setHistory(diagnosisList);
      if (farmList[0] && !farmId) {
        setFarmId(farmList[0].id);
        setPlots(await api.listPlots(farmList[0].id).catch(() => []));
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

  async function selectFarm(id: string) {
    setFarmId(id);
    setPlotId(null);
    setPlots(await api.listPlots(id).catch(() => []));
  }

  async function takePhoto() {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (permission.status !== "granted") {
      setError(t("common.error"));
      return;
    }
    const picked = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.85 });
    if (!picked.canceled && picked.assets[0]) setImage(picked.assets[0]);
  }

  async function choosePhoto() {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== "granted") {
      setError(t("common.error"));
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!picked.canceled && picked.assets[0]) setImage(picked.assets[0]);
  }

  async function submit() {
    if (!image) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      // React Native FormData file part: { uri, name, type }.
      form.append("image", {
        uri: image.uri,
        name: image.fileName ?? "tea-leaf.jpg",
        type: image.mimeType ?? "image/jpeg",
      } as unknown as Blob);
      if (plotId) form.append("plot_id", plotId);
      const diagnosis = await api.createDiagnosisForm(form);
      setResult(diagnosis);
      setHistory(await api.listDiagnoses().catch(() => history));
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t("scan.title")}>
      <Notice message={t("scan.experimental")} />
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
                onPress={() => selectFarm(farm.id)}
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
        {image ? (
          <Image
            source={{ uri: image.uri }}
            style={{ width: "100%", height: 260, borderRadius: 18 }}
            accessibilityLabel={t("scan.title")}
          />
        ) : null}
        <PrimaryButton label={t("scan.camera")} onPress={takePhoto} />
        <SoftButton label={t("scan.upload")} onPress={choosePhoto} />
        {image ? <PrimaryButton label={t("scan.start")} onPress={submit} busy={busy} /> : null}
      </Card>

      {result ? (
        <Card>
          <SectionTitle>{t("scan.result")}</SectionTitle>
          {result.predicted_label ? (
            <>
              <Body>{result.predicted_label}</Body>
              {result.confidence != null ? (
                <Body muted>
                  {t("scan.confidence")}: {Math.round(result.confidence * 100)}%
                </Body>
              ) : null}
              {result.severity ? (
                <Body muted>
                  {t("scan.severity")}: {result.severity}
                </Body>
              ) : null}
            </>
          ) : (
            // Honest state: no validated model connected, no invented prediction.
            <Body>{t(result.message_key ?? "scan.pending_model")}</Body>
          )}
          <Body muted>{t("scan.experimental")}</Body>
        </Card>
      ) : null}

      <SectionTitle>{t("scan.history")}</SectionTitle>
      {history.length === 0 ? (
        <Empty message={t("task.empty")} />
      ) : (
        history.map((item) => (
          <Card key={item.id}>
            <Body>{item.predicted_label ?? t("scan.pending_model")}</Body>
            {item.created_at ? <Body muted>{new Date(item.created_at).toLocaleString()}</Body> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
