import { Tabs, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { Text, type ColorValue } from "react-native";
import { AppProvider, useApp } from "../src/context";
import { Loading } from "../src/components";
import { ROLE_TABS, canAccessRoute, normalizeRole } from "../src/roles";

/** Text tab icons (no emoji-as-icon dependency, screen-reader labels via title). */
function TabIcon({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 18, fontWeight: "700" }}>{glyph}</Text>;
}

function RootNavigator() {
  const { ready, user, t, theme, dark } = useApp();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!ready) return;
    const onAuthScreen = pathname === "/login" || pathname === "/register";
    if (!user && !onAuthScreen) router.replace("/login");
    if (user && onAuthScreen) router.replace("/");
    if (user && !onAuthScreen && !canAccessRoute(user.role, pathname)) router.replace("/");
  }, [ready, user, pathname, router]);

  if (!ready) return <Loading />;

  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.primary,
          tabBarInactiveTintColor: theme.muted,
          tabBarStyle: {
            backgroundColor: theme.surface,
            borderTopColor: theme.line,
            // Keep the tab bar hidden on auth screens.
            display: user ? "flex" : "none",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("index") ? undefined : null,
            title: t("nav.dashboard"),
            tabBarIcon: ({ color }) => <TabIcon glyph="⌂" color={color} />,
          }}
        />
        <Tabs.Screen
          name="farms"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("farms") ? undefined : null,
            title: t("nav.farms"),
            tabBarIcon: ({ color }) => <TabIcon glyph="♧" color={color} />,
          }}
        />
        <Tabs.Screen
          name="scan"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("scan") ? undefined : null,
            title: t("nav.scan"),
            tabBarIcon: ({ color }) => <TabIcon glyph="◎" color={color} />,
          }}
        />
        <Tabs.Screen
          name="sensors"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("sensors") ? undefined : null,
            title: t("nav.sensors"),
            tabBarIcon: ({ color }) => <TabIcon glyph="≋" color={color} />,
          }}
        />
        <Tabs.Screen
          name="soil"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("soil") ? undefined : null,
            title: t("nav.soil"),
            tabBarIcon: ({ color }) => <TabIcon glyph="▤" color={color} />,
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("settings") ? undefined : null,
            title: t("nav.settings"),
            tabBarIcon: ({ color }) => <TabIcon glyph="⚙" color={color} />,
          }}
        />
        {/* Reachable from the dashboard, not a visible tab. */}
        <Tabs.Screen name="tasks" options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("tasks") ? undefined : null, title: t("nav.tasks") }} />
        <Tabs.Screen name="assistant" options={{ title: t("nav.assistant") }} />
        <Tabs.Screen name="learning" options={{ title: t("nav.learning") }} />
        <Tabs.Screen name="community" options={{ title: t("nav.community") }} />
        <Tabs.Screen name="marketplace" options={{ title: t("nav.marketplace") }} />
        <Tabs.Screen name="expert" options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("expert") ? undefined : null, title: t("nav.expert") }} />
        <Tabs.Screen name="analytics" options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("analytics") ? undefined : null, title: t("nav.analytics") }} />
        <Tabs.Screen name="disease-library" options={{ title: t("scan.result"), href: null }} />
        <Tabs.Screen name="seasonal-calendar" options={{ title: t("weather.title"), href: null }} />
        <Tabs.Screen name="finance" options={{ title: t("analytics.summary"), href: null }} />
        <Tabs.Screen name="weather" options={{ title: t("weather.forecast"), href: null }} />
        <Tabs.Screen name="harvest" options={{ title: t("farm.crop"), href: null }} />
        <Tabs.Screen name="notifications" options={{ title: t("notifications.title"), href: null }} />
        <Tabs.Screen name="farm-members" options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("farm-members") ? undefined : null, title: t("admin.users") }} />
        <Tabs.Screen name="advanced" options={{ href: ROLE_TABS[normalizeRole(user?.role)].includes("advanced") ? undefined : null, title: t("analytics.title") }} />
        <Tabs.Screen name="location" options={{ title: t("farm.location"), href: null }} />
        <Tabs.Screen name="login" options={{ title: t("auth.login"), href: null }} />
        <Tabs.Screen name="register" options={{ title: t("auth.register"), href: null }} />
      </Tabs>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <RootNavigator />
    </AppProvider>
  );
}
