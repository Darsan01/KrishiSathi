import type { Config } from "tailwindcss";
import { colors, radius } from "@chiya/design-tokens";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: colors.primary,
        "primary-dark": colors.primaryDark,
        "primary-soft": colors.primarySoft,
        accent: colors.accent,
        danger: colors.danger,
        info: colors.info,
      },
      borderRadius: { card: `${radius.lg}px` },
    },
  },
  plugins: [],
};
export default config;
