import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { TelegramSdk } from "../components/telegram-sdk";
import "@fontsource/vazirmatn/arabic-400.css";
import "@fontsource/vazirmatn/arabic-500.css";
import "@fontsource/vazirmatn/arabic-700.css";
import "@fontsource/vazirmatn/latin-400.css";
import "@fontsource/vazirmatn/latin-500.css";
import "@fontsource/vazirmatn/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "TomMember",
  description: "سفارش، کیف پول و پشتیبانی TomMember داخل تلگرام",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0e1014" },
    { media: "(prefers-color-scheme: light)", color: "#f1f2f6" },
  ],
};

/**
 * Runs before the first paint: applies the theme colors Telegram put in the launch
 * hash (or that the SDK kept from an earlier load) and picks light or dark the way
 * Telegram does, so the page never flashes the wrong scheme while it boots.
 */
const themeBoot = `(function () {
  try {
    var root = document.documentElement;
    var raw = new URLSearchParams(location.hash.slice(1)).get("tgWebAppThemeParams");
    if (!raw) {
      try { raw = sessionStorage.getItem("__telegram__themeParams"); } catch (e) {}
    }
    var theme = raw ? JSON.parse(raw) : null;
    var scheme = null;
    var color = /^#[0-9a-f]{6}$/i;
    if (theme && typeof theme === "object") {
      for (var key in theme) {
        if (typeof theme[key] === "string" && color.test(theme[key])) {
          root.style.setProperty("--tg-theme-" + key.split("_").join("-"), theme[key]);
        }
      }
      if (typeof theme.bg_color === "string" && color.test(theme.bg_color)) {
        var n = parseInt(theme.bg_color.slice(1), 16);
        var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
        scheme = Math.sqrt(0.299 * r * r + 0.587 * g * g + 0.114 * b * b) < 120 ? "dark" : "light";
      }
    }
    if (!scheme) {
      scheme = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    root.setAttribute("data-scheme", scheme);
  } catch (e) {}
})();`;

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-scheme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body>
        {children}
        <TelegramSdk />
      </body>
    </html>
  );
}
