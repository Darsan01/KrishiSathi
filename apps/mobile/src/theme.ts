import { colors, radius, spacing } from "@chiya/design-tokens";

export interface Theme {
  primary: string;
  primaryDark: string;
  primarySoft: string;
  accent: string;
  danger: string;
  dangerSoft: string;
  info: string;
  text: string;
  muted: string;
  line: string;
  surface: string;
  surface2: string;
  surface3: string;
  onPrimary: string;
  radius: typeof radius;
  spacing: typeof spacing;
}

export const lightTheme: Theme = {
  primary: colors.primary,
  primaryDark: colors.primaryDark,
  primarySoft: colors.primarySoft,
  accent: colors.accent,
  danger: colors.danger,
  dangerSoft: colors.dangerSoft,
  info: colors.info,
  text: colors.text,
  muted: colors.muted,
  line: colors.line,
  surface: colors.surface,
  surface2: colors.surface2,
  surface3: colors.surface3,
  onPrimary: "#ffffff",
  radius,
  spacing,
};

export const darkTheme: Theme = {
  ...lightTheme,
  primarySoft: colors.dark.primarySoft,
  dangerSoft: colors.dark.dangerSoft,
  text: colors.dark.text,
  muted: colors.dark.muted,
  line: colors.dark.line,
  surface: colors.dark.surface,
  surface2: colors.dark.surface2,
  surface3: colors.dark.surface3,
};
