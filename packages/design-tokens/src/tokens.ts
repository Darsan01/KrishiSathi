/** Design tokens carried over from the legacy Chiya Sathi AI Pro prototype. */
export const colors = {
  primary: "#238b43",
  primaryDark: "#176632",
  primarySoft: "#eaf6ec",
  accent: "#f1a83b",
  danger: "#e55a5a",
  dangerSoft: "#fff0f0",
  info: "#3a8fcb",
  purple: "#8b6fca",
  text: "#1d2821",
  muted: "#6d7770",
  line: "#e6ebe7",
  surface: "#ffffff",
  surface2: "#f6f8f6",
  surface3: "#eef3ef",
  dark: {
    text: "#edf5ef",
    muted: "#a9b5ad",
    line: "#34443a",
    surface: "#17221b",
    surface2: "#111a15",
    surface3: "#223027",
    primarySoft: "#22392a",
    dangerSoft: "#3a2525",
  },
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 13, lg: 18, xl: 24, pill: 999 } as const;
export const typography = {
  fontFamily:
    'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
  sizes: { xs: 11, sm: 13, base: 15, lg: 18, xl: 22, xxl: 32 },
  weights: { regular: 400, medium: 600, bold: 800 },
} as const;
export const shadow = "0 10px 28px rgba(27,67,42,.09)";

export const tokens = { colors, spacing, radius, typography, shadow } as const;
export default tokens;
