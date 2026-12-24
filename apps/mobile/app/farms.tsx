import { useFocusEffect, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useState } from "react";
import type { Farm, Plot } from "@chiya/shared-types";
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
import { cacheGet, cacheSet } from "../src/storage";

export default function FarmsScreen() {
  const { t, api } = useApp();
  const router = useRouter();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plots, setPlots] = useState<Record<string, Plot[]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [district, setDistrict] = useState("");
  const [area, setArea] = useState("");
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [plotName, setPlotName] = useState("");
  const [plotArea, setPlotArea] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listFarms();
      setFarms(list);
      setOffline(false);
      await cacheSet("farms", list);
      const plotMap: Record<string, Plot[]> = {};
      await Promise.all(
        list.map(async (farm) => {
          plotMap[farm.id] = await api.listPlots(farm.id).catch(() => []);
        }),
      );
      setPlots(plotMap);
    } catch {
      const cached = await cacheGet<Farm[]>("farms");
      if (cached) {
        setFarms(cached);
        setOffline(true);
      } else {
        setError(t("common.error"));
      }
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /** Location is requested only when the farmer taps this button. */
  async function useMyLocation() {
    setError(null);
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      setError(t("common.error"));
      return;
    }
    const position = await Location.getCurrentPositionAsync({});
    setCoords({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    });
  }

  async function addFarm() {
    if (!name.trim()) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createFarm({
        name: name.trim(),
        location: location.trim() || undefined,
        district: district.trim() || undefined,
        area_ha: area ? Number(area) : undefined,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      });
      setName("");
      setLocation("");
      setDistrict("");
      setArea("");
      setCoords(null);
      await load();
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function addPlot(farmId: string) {
    if (!plotName.trim()) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    try {
      await api.createPlot(farmId, {
        name: plotName.trim(),
        area_ha: plotArea ? Number(plotArea) : undefined,
        crop: "tea",
      });
      setPlotName("");
      setPlotArea("");
      await load();
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  const visible = farms.filter(
    (farm) =>
      !search.trim() ||
      `${farm.name} ${farm.location ?? ""} ${farm.district ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  return (
    <Screen title={t("nav.farms")} refreshing={loading} onRefresh={load}>
      {offline ? <Notice message={t("common.offline_banner")} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      <Field label={t("farm.search")} value={search} onChangeText={setSearch} />

      {loading && farms.length === 0 ? <Loading /> : null}
      {!loading && visible.length === 0 ? <Empty message={t("farm.empty")} /> : null}

      {visible.map((farm) => (
        <Card key={farm.id}>
          <SectionTitle>{farm.name}</SectionTitle>
          {farm.location ? (
            <Body muted>
              {t("farm.location")}: {farm.location}
              {farm.district ? `, ${farm.district}` : ""}
            </Body>
          ) : null}
          {farm.area_ha != null ? (
            <Body muted>
              {t("farm.area_ha")}: {farm.area_ha}
            </Body>
          ) : null}
          <SectionTitle>{t("farm.plots")}</SectionTitle>
          {(plots[farm.id] ?? []).length === 0 ? (
            <Body muted>{t("farm.empty")}</Body>
          ) : (
            <ChipRow>
              {(plots[farm.id] ?? []).map((plot) => (
                <Chip key={plot.id} label={plot.name} />
              ))}
            </ChipRow>
          )}
          <SoftButton
            label={t("admin.users")}
            onPress={() => router.push({ pathname: "/farm-members", params: { farmId: farm.id } })}
          />
          {selected === farm.id ? (
            <>
              <Field label={t("farm.plot_name")} value={plotName} onChangeText={setPlotName} />
              <Field
                label={t("farm.area_ha")}
                value={plotArea}
                onChangeText={setPlotArea}
                keyboardType="decimal-pad"
              />
              <PrimaryButton label={t("farm.add_plot")} onPress={() => addPlot(farm.id)} busy={busy} />
            </>
          ) : (
            <SoftButton label={t("farm.add_plot")} onPress={() => setSelected(farm.id)} />
          )}
        </Card>
      ))}

      <Card>
        <SectionTitle>{t("farm.add_new")}</SectionTitle>
        <Field label={t("farm.name")} value={name} onChangeText={setName} />
        <Field label={t("farm.location")} value={location} onChangeText={setLocation} />
        <Field label={t("auth.district")} value={district} onChangeText={setDistrict} />
        <Field label={t("farm.area_ha")} value={area} onChangeText={setArea} keyboardType="decimal-pad" />
        {coords ? (
          <Body muted>
            {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)}
          </Body>
        ) : null}
        <SoftButton label={t("farm.location")} onPress={useMyLocation} />
        <PrimaryButton label={t("farm.add_new")} onPress={addFarm} busy={busy} />
      </Card>
    </Screen>
  );
}
