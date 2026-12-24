import { useRouter } from "expo-router";
import React from "react";
import { Image, Switch, Text, View } from "react-native";
import type { Locale } from "@chiya/i18n";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  PrimaryButton,
  Screen,
  SectionTitle,
  SoftButton,
} from "../src/components";
import { API_URL, useApp } from "../src/context";
import { ConnectionDiagnostics } from "../src/diagnostics";

// Language names are shown in their own language (proper nouns, not UI copy).
const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ne: "नेपाली", hi: "हिन्दी" };

export default function SettingsScreen() {
  const {
    t,
    user,
    locale,
    setLocale,
    dark,
    setDark,
    theme,
    logout,
    pendingCount,
    lastSync,
    syncPendingTasks,
  } = useApp();
  const router = useRouter();

  return (
    <Screen title={t("nav.settings")}>
      <ConnectionDiagnostics />
      <Card>
        <SectionTitle>{t("profile.title")}</SectionTitle>
        {user ? (
          <>
            {typeof user.preferences?.avatar_url === "string" && user.preferences.avatar_url ? (
              <Image source={{ uri: user.preferences.avatar_url }} accessibilityLabel={t("profile.title")}
                style={{ width: 72, height: 72, borderRadius: 36, marginBottom: 8 }} />
            ) : (
              <View accessibilityLabel={t("profile.title")} style={{ width: 72, height: 72, borderRadius: 36,
                marginBottom: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.primary }}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 26 }}>
                  {(user.first_name?.[0] ?? "") + (user.last_name?.[0] ?? "")}
                </Text>
              </View>
            )}
            <Body>
              {user.first_name} {user.last_name}
            </Body>
            <Body muted>{user.email}</Body>
            {user.district ? (
              <Body muted>
                {t("auth.district")}: {user.district}
              </Body>
            ) : null}
            <Body muted>
              {t("profile.role")}: {t(
                user.role === "expert"
                  ? "role.agricultural_expert"
                  : user.role === "agri_admin"
                    ? "role.agricultural_administrator"
                    : user.role === "iot_admin"
                      ? "role.iot_administrator"
                      : user.role === "platform_admin"
                        ? "role.platform_administrator"
                        : `role.${user.role}`,
              )}
            </Body>
          </>
        ) : (
          <Body muted>{t("auth.welcome")}</Body>
        )}
      </Card>

      <Card>
        <SectionTitle>{t("settings.notifications_pref")}</SectionTitle>
        <SoftButton label={t("notifications.title")} onPress={() => router.push("/notifications")} />
        <SoftButton label={t("farm.location")} onPress={() => router.push("/location")} />
        <SoftButton label={t("admin.users")} onPress={() => router.push("/farm-members")} />
      </Card>

      <Card>
        <SectionTitle>{t("settings.language")}</SectionTitle>
        <ChipRow>
          {(Object.keys(LANGUAGE_NAMES) as Locale[]).map((code) => (
            <Chip
              key={code}
              label={LANGUAGE_NAMES[code]}
              selected={locale === code}
              onPress={() => setLocale(code)}
            />
          ))}
        </ChipRow>
      </Card>

      <Card>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            minHeight: 48,
          }}
        >
          <Body>{t("settings.dark_mode")}</Body>
          <Switch
            value={dark}
            onValueChange={setDark}
            accessibilityLabel={t("settings.dark_mode")}
            trackColor={{ true: theme.primary, false: theme.line }}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle>{t("settings.offline")}</SectionTitle>
        <Body muted>{t("common.offline_banner")}</Body>
        <Body muted>
          {t("common.sync_pending")}: {pendingCount}
        </Body>
        {lastSync ? (
          <Body muted>
            {t("common.last_synced")}: {new Date(lastSync).toLocaleString()}
          </Body>
        ) : null}
        {pendingCount > 0 ? (
          <SoftButton label={t("common.retry")} onPress={() => syncPendingTasks()} />
        ) : null}
      </Card>

      <Card>
        <SectionTitle>{t("app.name")}</SectionTitle>
        <Body muted>{t("app.tagline")}</Body>
        <Body muted>{API_URL}</Body>
        <Body muted>{t("scan.experimental")}</Body>
        <Body muted>{t("sensor.simulated")}</Body>
      </Card>

      <PrimaryButton
        label={t("auth.logout")}
        onPress={async () => {
          await logout();
          router.replace("/login");
        }}
      />
    </Screen>
  );
}
