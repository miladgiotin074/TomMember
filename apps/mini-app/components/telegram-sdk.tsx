"use client";

import Script from "next/script";
import { telegramReadyEvent } from "../lib/telegram";

/**
 * Loads Telegram's SDK after the page is interactive. Loading it before hydration
 * would hold the whole app on its loading screen whenever telegram.org is slow or
 * unreachable from the user's network; the app attaches to it when it arrives.
 */
export function TelegramSdk() {
  return (
    <Script
      src="https://telegram.org/js/telegram-web-app.js"
      strategy="afterInteractive"
      onReady={() => {
        window.dispatchEvent(new Event(telegramReadyEvent));
      }}
    />
  );
}
