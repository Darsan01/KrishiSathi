import { useFocusEffect, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useState } from "react";
import type { Farm } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Loading,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";

type PermissionState = "unknown" | "granted" | "denied" | "undetermined";

interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
}

/**
 * Location permission is requested only from the explicit button below.
 * expo-location is already an app dependency. If permission is denied, the
 * screen falls back to coordinates already saved on the user's farms and
 * never invents a current position.
 */
export default function LocationScreen() {
  const { t, api } = useApp();
  const router = useRouter();
  const [permission, setPermission] = useState<PermissionState>("unknown");
  const [servicesEnabled, setServicesEnabled] = useState<boolean | null>(null);
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [currentPermission, enabled, farmList] = await Promise.all([
        Location.getForegroundPermissionsAsync(),
        Location.hasServicesEnabledAsync(),
        api.listFarms().catch(() => [] as Farm[]),
      ]);
      setPermission(
        currentPermission.status === "granted"
          ? "granted"
          : currentPermission.status === "denied"
            ? "denied"
            : "undetermined",
      );
      setServicesEnabled(enabled);
      setFarms(farmList);
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [api, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function requestLocation() {
    setBusy(true);
    setError(null);
    try {
      const result = await Location.requestForegroundPermissionsAsync();
      if (result.status !== "granted") {
        setPermission("denied");
        setCoords(null);
        return;
      }
      setPermission("granted");
      const enabled = await Location.hasServicesEnabledAsync();
      setServicesEnabled(enabled);
      if (!enabled) {
        setCoords(null);
        setError(t("common.error"));
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      });
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  const permissionLabel =
    permission === "granted"
      ? t("notifications.permission_granted")
      : permission === "denied"
        ? t("common.no")
        : t("notifications.permission_default");

  const farmsWithCoordinates = farms.filter(
    (farm) => farm.latitude != null && farm.longitude != null,
  );

  return (
    <Screen title={t("farm.location")} refreshing={loading} onRefresh={load}>
      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      <Card>
        <SectionTitle>{t("farm.location")}</SectionTitle>
        <ChipRow>
          <Chip
            label={permissionLabel}
            tone={permission === "granted" ? "primary" : permission === "denied" ? "danger" : "accent"}
          />
          {servicesEnabled !== null ? (
            <Chip
              label={`${t("common.status")}: ${servicesEnabled ? t("sensor.live") : t("sensor.offline")}`}
              tone={servicesEnabled ? "primary" : "danger"}
            />
          ) : null}
        </ChipRow>
        {coords ? (
          <>
            <Body>
              {t("weather.latitude")}: {coords.latitude.toFixed(6)}
            </Body>
            <Body>
              {t("weather.longitude")}: {coords.longitude.toFixed(6)}
            </Body>
            {coords.accuracy != null ? (
              <Body muted>
                {t("common.status")}: {Math.round(coords.accuracy)} m
              </Body>
            ) : null}
          </>
        ) : (
          <Body muted>{t("farm.location")}</Body>
        )}
        <PrimaryButton label={t("farm.location")} onPress={requestLocation} busy={busy} />
        <SoftButton label={t("weather.forecast")} onPress={() => router.push("/weather")} />
      </Card>

      <SectionTitle>{t("nav.farms")}</SectionTitle>
      {loading && farms.length === 0 ? <Loading /> : null}
      {!loading && farmsWithCoordinates.length === 0 ? <Empty message={t("farm.empty")} /> : null}
      {farmsWithCoordinates.map((farm) => (
        <Card key={farm.id}>
          <SectionTitle>{farm.name}</SectionTitle>
          {farm.location || farm.district ? (
            <Body muted>{[farm.location, farm.district].filter(Boolean).join(", ")}</Body>
          ) : null}
          <Body>
            {t("weather.latitude")}: {farm.latitude}
          </Body>
          <Body>
            {t("weather.longitude")}: {farm.longitude}
          </Body>
          <SoftButton label={t("admin.users")} onPress={() => router.push({ pathname: "/farm-members", params: { farmId: farm.id } })} />
        </Card>
      ))}
    </Screen>
  );
}
