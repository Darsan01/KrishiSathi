import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import type { Farm, SensorDashboard } from "@chiya/shared-types";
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
import { normalizeRole } from "../src/roles";

/** Metric code -> translation key. Unknown metrics show their raw code (data, not UI copy). */
const METRIC_KEYS: Record<string, string> = {
  soil_moisture: "sensor.soil_moisture",
  soil_temperature: "sensor.soil_temperature",
  soil_ph: "sensor.soil_ph",
  ec: "sensor.ec",
  electrical_conductivity: "sensor.ec",
  nitrogen: "sensor.nitrogen",
  phosphorus: "sensor.phosphorus",
  potassium: "sensor.potassium",
  air_temperature: "sensor.air_temperature",
  humidity: "sensor.humidity",
  rainfall: "sensor.rainfall",
  leaf_wetness: "sensor.leaf_wetness",
};

interface IotDeviceSummary {
  id: string;
  name: string;
  device_type: string;
  status: string;
  last_seen_at?: string | null;
  is_simulated: boolean;
}

export default function SensorsScreen() {
  const { t, api, apiFetch, user } = useApp();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<SensorDashboard | null>(null);
  const [iotDevices, setIotDevices] = useState<IotDeviceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isIotAdmin = normalizeRole(user?.role) === "iot_administrator";

  const loadDashboard = useCallback(
    async (id: string) => {
      try {
        setDashboard(await api.sensorDashboard(id));
        setError(null);
      } catch {
        setDashboard(null);
        setError(t("common.error"));
      }
    },
    [api, t],
  );

  const loadIotDevices = useCallback(async () => {
    try {
      setIotDevices(await apiFetch<IotDeviceSummary[]>("/devices"));
      setError(null);
    } catch {
      setError(t("common.error"));
    }
  }, [apiFetch, t]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isIotAdmin) {
        setFarms([]);
        setFarmId(null);
        setDashboard(null);
        await loadIotDevices();
        return;
      }
      setIotDevices([]);
      const list = await api.listFarms();
      setFarms(list);
      const first = farmId ?? list[0]?.id ?? null;
      if (first) {
        setFarmId(first);
        await loadDashboard(first);
      }
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [api, farmId, isIotAdmin, loadDashboard, loadIotDevices, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Poll while this screen is open; freshness labels come from the backend,
  // old readings are never presented as live.
  useEffect(() => {
    if (isIotAdmin) {
      const timer = setInterval(loadIotDevices, 30000);
      return () => clearInterval(timer);
    }
    if (!farmId) return;
    const timer = setInterval(() => loadDashboard(farmId), 30000);
    return () => clearInterval(timer);
  }, [farmId, isIotAdmin, loadDashboard, loadIotDevices]);

  function freshnessLabel(freshness: string): string {
    if (freshness === "live") return t("sensor.live");
    if (freshness === "offline") return t("sensor.offline");
    return t("sensor.last_known");
  }

  return (
    <Screen title={t("sensor.title")} refreshing={loading} onRefresh={load}>
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {isIotAdmin ? (
        <>
          {loading && iotDevices.length === 0 ? <Loading /> : null}
          {!loading && iotDevices.length === 0 && !error ? (
            <Empty message={t("sensor.no_devices")} />
          ) : null}
          {iotDevices.map((device) => (
            <Card key={device.id}>
              <SectionTitle>{device.name}</SectionTitle>
              <Body muted>{device.device_type}</Body>
              <ChipRow>
                <Chip
                  label={device.status === "online" ? t("sensor.live") : t("sensor.offline")}
                  tone={device.status === "online" ? "primary" : "danger"}
                />
                {device.is_simulated ? <Chip label={t("sensor.simulated")} tone="accent" /> : null}
              </ChipRow>
              {device.is_simulated ? <Notice message={t("sensor.simulated")} /> : null}
              {device.last_seen_at ? (
                <Body muted>
                  {t("sensor.last_seen")}: {new Date(device.last_seen_at).toLocaleString()}
                </Body>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}
      {!isIotAdmin ? (
        <>
          {farms.length > 0 ? (
            <ChipRow>
              {farms.map((farm) => (
                <Chip
                  key={farm.id}
                  label={farm.name}
                  selected={farmId === farm.id}
                  onPress={() => {
                    setFarmId(farm.id);
                    loadDashboard(farm.id);
                  }}
                />
              ))}
            </ChipRow>
          ) : null}

          {loading && !dashboard ? <Loading /> : null}
          {!loading && farms.length === 0 ? <Empty message={t("farm.empty")} /> : null}
          {dashboard && dashboard.devices.length === 0 ? (
            <Empty message={t("sensor.no_devices")} />
          ) : null}

          {dashboard?.devices.map((device) => (
            <Card key={device.id}>
              <SectionTitle>{device.name}</SectionTitle>
              <ChipRow>
                <Chip
                  label={device.status === "online" ? t("sensor.live") : t("sensor.offline")}
                  tone={device.status === "online" ? "primary" : "danger"}
                />
                {device.is_simulated ? <Chip label={t("sensor.simulated")} tone="accent" /> : null}
              </ChipRow>
              {device.is_simulated ? <Notice message={t("sensor.simulated")} /> : null}
              {device.last_seen_at ? (
                <Body muted>
                  {t("sensor.last_seen")}: {new Date(device.last_seen_at).toLocaleString()}
                </Body>
              ) : null}
              {device.readings.length === 0 ? <Body muted>{t("sensor.no_devices")}</Body> : null}
              {device.readings.map((reading) => (
                <Card key={`${device.id}-${reading.metric}`}>
                  <Body>
                    {METRIC_KEYS[reading.metric] ? t(METRIC_KEYS[reading.metric]) : reading.metric}:{" "}
                    {reading.value} {reading.unit}
                  </Body>
                  <ChipRow>
                    <Chip
                      label={freshnessLabel(reading.freshness)}
                      tone={reading.freshness === "live" ? "primary" : "accent"}
                    />
                    {reading.is_simulated || device.is_simulated ? (
                      <Chip label={t("sensor.simulated")} tone="accent" />
                    ) : null}
                  </ChipRow>
                  <Body muted>{new Date(reading.recorded_at).toLocaleString()}</Body>
                </Card>
              ))}
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
