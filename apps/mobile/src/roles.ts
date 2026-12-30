export type AppRole =
  | "farmer" | "farm_manager" | "agricultural_expert" | "agricultural_administrator"
  | "iot_administrator" | "platform_administrator" | "super_admin";

export interface DashboardAction {
  route:
    | "/farms" | "/scan" | "/tasks" | "/weather" | "/sensors" | "/harvest"
    | "/expert" | "/soil" | "/disease-library" | "/analytics" | "/learning"
    | "/advanced" | "/farm-members" | "/community" | "/marketplace" | "/settings";
  labelKey: string;
  icon: string;
}

export interface RoleDashboard {
  titleKey: string;
  descriptionKey: string;
  actions: DashboardAction[];
}

export function normalizeRole(role?: string | null): AppRole {
  switch (role) {
    case "expert": return "agricultural_expert";
    case "agri_admin": return "agricultural_administrator";
    case "iot_admin": return "iot_administrator";
    case "platform_admin": return "platform_administrator";
    case "farm_manager": case "agricultural_expert": case "agricultural_administrator":
    case "iot_administrator": case "platform_administrator": case "super_admin":
      return role;
    default: return "farmer";
  }
}

/** Each role gets a focused home screen with actions for its daily work. */
export const ROLE_DASHBOARDS: Record<AppRole, RoleDashboard> = {
  farmer: {
    titleKey: "dashboard.role_farmer_title",
    descriptionKey: "dashboard.role_farmer_text",
    actions: [
      { route: "/farms", labelKey: "nav.farms", icon: "🌱" },
      { route: "/scan", labelKey: "nav.scan", icon: "⌕" },
      { route: "/tasks", labelKey: "nav.tasks", icon: "✓" },
      { route: "/weather", labelKey: "weather.forecast", icon: "☀" },
    ],
  },
  farm_manager: {
    titleKey: "dashboard.role_farm_manager_title",
    descriptionKey: "dashboard.role_farm_manager_text",
    actions: [
      { route: "/farms", labelKey: "nav.farms", icon: "🌱" },
      { route: "/tasks", labelKey: "nav.tasks", icon: "✓" },
      { route: "/sensors", labelKey: "nav.sensors", icon: "◉" },
      { route: "/harvest", labelKey: "nav.harvest", icon: "↗" },
    ],
  },
  agricultural_expert: {
    titleKey: "dashboard.role_expert_title",
    descriptionKey: "dashboard.role_expert_text",
    actions: [
      { route: "/expert", labelKey: "expert.queue", icon: "✦" },
      { route: "/scan", labelKey: "nav.scan", icon: "⌕" },
      { route: "/soil", labelKey: "nav.soil", icon: "▤" },
      { route: "/disease-library", labelKey: "scan.result", icon: "⌘" },
    ],
  },
  agricultural_administrator: {
    titleKey: "dashboard.role_agri_admin_title",
    descriptionKey: "dashboard.role_agri_admin_text",
    actions: [
      { route: "/expert", labelKey: "expert.queue", icon: "✦" },
      { route: "/analytics", labelKey: "nav.analytics", icon: "▥" },
      { route: "/soil", labelKey: "nav.soil", icon: "▤" },
      { route: "/learning", labelKey: "nav.learning", icon: "▣" },
    ],
  },
  iot_administrator: {
    titleKey: "dashboard.role_iot_admin_title",
    descriptionKey: "dashboard.role_iot_admin_text",
    actions: [
      { route: "/sensors", labelKey: "nav.sensors", icon: "◉" },
      { route: "/advanced", labelKey: "analytics.title", icon: "⌁" },
      { route: "/farms", labelKey: "nav.farms", icon: "🌱" },
      { route: "/analytics", labelKey: "nav.analytics", icon: "▥" },
    ],
  },
  platform_administrator: {
    titleKey: "dashboard.role_platform_admin_title",
    descriptionKey: "dashboard.role_platform_admin_text",
    actions: [
      { route: "/analytics", labelKey: "nav.analytics", icon: "▥" },
      { route: "/farm-members", labelKey: "admin.users", icon: "♙" },
      { route: "/community", labelKey: "nav.community", icon: "◎" },
      { route: "/marketplace", labelKey: "nav.marketplace", icon: "◇" },
    ],
  },
  super_admin: {
    titleKey: "dashboard.role_super_admin_title",
    descriptionKey: "dashboard.role_super_admin_text",
    actions: [
      { route: "/advanced", labelKey: "analytics.title", icon: "⌁" },
      { route: "/farm-members", labelKey: "admin.users", icon: "♙" },
      { route: "/analytics", labelKey: "nav.analytics", icon: "▥" },
      { route: "/settings", labelKey: "nav.settings", icon: "⚙" },
    ],
  },
};

/** Visible bottom tabs per role (route names). */
export const ROLE_TABS: Record<AppRole, string[]> = {
  farmer: ["index", "farms", "scan", "sensors", "soil", "settings"],
  farm_manager: ["index", "farms", "tasks", "sensors", "soil", "settings"],
  agricultural_expert: ["index", "expert", "scan", "soil", "settings"],
  agricultural_administrator: ["index", "expert", "soil", "analytics", "settings"],
  iot_administrator: ["index", "sensors", "farms", "advanced", "settings"],
  platform_administrator: ["index", "analytics", "community", "farm-members", "settings"],
  super_admin: ["index", "analytics", "advanced", "farm-members", "settings"],
};

/** Routes each role may open directly; others redirect to dashboard. */
const COMMON = ["index", "settings", "notifications", "login", "register", "assistant", "learning", "weather", "seasonal-calendar", "disease-library", "location"];
export const ROLE_ROUTES: Record<AppRole, string[]> = {
  farmer: [...COMMON, "farms", "farm-members", "scan", "sensors", "soil", "tasks", "community", "marketplace", "expert", "analytics", "finance", "harvest", "advanced"],
  farm_manager: [...COMMON, "farms", "farm-members", "scan", "sensors", "soil", "tasks", "community", "marketplace", "expert", "analytics", "finance", "harvest", "advanced"],
  agricultural_expert: [...COMMON, "expert", "scan", "soil", "farms", "analytics", "advanced", "community"],
  agricultural_administrator: [...COMMON, "expert", "soil", "farms", "analytics", "advanced", "community", "scan"],
  iot_administrator: [...COMMON, "sensors", "farms", "advanced", "analytics"],
  platform_administrator: [...COMMON, "analytics", "community", "farm-members", "farms", "advanced", "expert", "marketplace"],
  super_admin: [...COMMON, "analytics", "advanced", "farm-members", "farms", "expert", "community", "marketplace", "sensors", "soil", "scan", "tasks", "finance", "harvest"],
};

export function canAccessRoute(role: string | null | undefined, pathname: string): boolean {
  const name = pathname.replace(/^\//, "") || "index";
  return ROLE_ROUTES[normalizeRole(role)].includes(name);
}
