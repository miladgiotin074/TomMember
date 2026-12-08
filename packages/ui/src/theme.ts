/**
 * Fallback palette of the mini app (apps/mini-app/app/globals.css). Inside
 * Telegram the user's theme colors replace surfaces, text and the accent.
 */
export const theme = {
  background: "#0e1014",
  surface: "#181b21",
  text: "#f2f3f5",
  muted: "#8b929c",
  line: "rgba(255, 255, 255, 0.08)",
  accent: "#3e95ea",
  accentText: "#ffffff",
  positive: "#3fcf72",
  negative: "#ff6b6b",
  warning: "#f3b844",
  fontFamily: "Vazirmatn, system-ui, sans-serif",
} as const;

export const lightTheme = {
  background: "#f1f2f6",
  surface: "#ffffff",
  text: "#15171b",
  muted: "#7a808a",
  line: "rgba(21, 23, 27, 0.08)",
  accent: "#2481cc",
  accentText: "#ffffff",
  positive: "#1b9a4b",
  negative: "#d93a3a",
  warning: "#b2720c",
  fontFamily: "Vazirmatn, system-ui, sans-serif",
} as const;

export type ThemeToken = keyof typeof theme;
