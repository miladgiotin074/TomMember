export const theme = {
  background: "#101114",
  surface: "#1a1c21",
  text: "#f3efe6",
  muted: "#a39e93",
  line: "#2c2e34",
  accent: "#d7b56d",
  fontFamily: "Vazirmatn, sans-serif",
} as const;

export type ThemeToken = keyof typeof theme;
