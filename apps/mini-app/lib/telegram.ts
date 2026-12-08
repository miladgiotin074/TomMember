/**
 * Thin wrapper over Telegram.WebApp. Every call is optional: outside Telegram, on an
 * older client, or before the SDK script has arrived, the app keeps working and only
 * the native touches wait. The SDK loads after the page is interactive, so a slow or
 * unreachable telegram.org never holds the app on its loading screen; until then the
 * launch parameters in the URL hash (init data, theme, start parameter) stand in.
 */

/** Fired on window once the SDK script has loaded. */
export const telegramReadyEvent = "tommember:telegram-ready";

export function webApp(): TelegramWebApp | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  return window.Telegram?.WebApp;
}

function supports(version: string): boolean {
  const app = webApp();
  return app?.isVersionAtLeast?.(version) ?? false;
}

export function insideTelegram(): boolean {
  const data = webApp()?.initData;
  return data !== undefined && data.length > 0;
}

function launchParams(): URLSearchParams {
  if (typeof window === "undefined") {
    return new URLSearchParams();
  }
  const hash = window.location.hash;
  return new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
}

export function initDataFromHash(hash: string): string | null {
  const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
  if (trimmed.length === 0) {
    return null;
  }
  const data = new URLSearchParams(trimmed).get("tgWebAppData");
  return data === null || data.length === 0 ? null : data;
}

export function readInitData(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const data = webApp()?.initData;
  if (data !== undefined && data.length > 0) {
    return data;
  }
  return initDataFromHash(window.location.hash);
}

/** The `user` object inside init data. Unverified: only for local display and checks. */
function initDataUser(initData: string | null): object | null {
  if (initData === null) {
    return null;
  }
  const user = new URLSearchParams(initData).get("user");
  if (user === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(user);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

/** The Telegram user id named in init data, or null when it names none. Unverified: only for local checks. */
export function initDataUserId(initData: string | null): string | null {
  const user = initDataUser(initData);
  if (user === null) {
    return null;
  }
  const id = Reflect.get(user, "id");
  if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) {
    return String(id);
  }
  return typeof id === "string" && /^\d{1,20}$/.test(id) ? id : null;
}

function startParam(): string | null {
  const fromSdk = webApp()?.initDataUnsafe?.start_param;
  if (fromSdk !== undefined && fromSdk.length > 0) {
    return fromSdk;
  }
  const initData = readInitData();
  const fromInitData = initData === null ? null : new URLSearchParams(initData).get("start_param");
  if (fromInitData !== null && fromInitData.length > 0) {
    return fromInitData;
  }
  const fromHash = launchParams().get("tgWebAppStartParam");
  return fromHash !== null && fromHash.length > 0 ? fromHash : null;
}

/** Screen a notification or a startapp link asks to open, as "kind.id". */
export function requestedScreen(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const fromQuery = new URLSearchParams(window.location.search).get("open");
  if (fromQuery !== null && fromQuery.length > 0) {
    return fromQuery;
  }
  // t.me/<bot>/<app>?startapp=order_<id>: start parameters cannot contain dots.
  const start = startParam();
  if (start !== null && /^[a-z]+_[0-9a-f-]{36}$/.test(start)) {
    return start.replace("_", ".");
  }
  return null;
}

export function forgetRequestedScreen(): void {
  if (typeof window === "undefined") {
    return;
  }
  const url = new URL(window.location.href);
  if (!url.searchParams.has("open")) {
    return;
  }
  url.searchParams.delete("open");
  window.history.replaceState(window.history.state, "", url.toString());
}

export type ColorScheme = "light" | "dark";

/** Theme colors Telegram passed at launch, kept by the SDK across reloads in sessionStorage. */
function launchTheme(): Readonly<Record<string, string>> | null {
  const raw = launchParams().get("tgWebAppThemeParams") ?? readSessionTheme();
  if (raw === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const theme: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") {
        theme[key] = value;
      }
    }
    return theme;
  } catch {
    return null;
  }
}

function readSessionTheme(): string | null {
  try {
    return window.sessionStorage.getItem("__telegram__themeParams");
  } catch {
    return null;
  }
}

/** Telegram's own rule for a dark background: perceived brightness under 120. */
export function isDarkColor(hex: string): boolean | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (match === null) {
    return null;
  }
  const value = Number.parseInt(match[1] ?? "", 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return Math.sqrt(0.299 * red * red + 0.587 * green * green + 0.114 * blue * blue) < 120;
}

function prefersLight(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches === true;
}

export function colorScheme(): ColorScheme {
  const app = webApp();
  // Without theme parameters the SDK reports "light" by default; that is not a real Telegram theme.
  const themed = app?.themeParams !== undefined && Object.keys(app.themeParams).length > 0;
  if (themed && (app?.colorScheme === "light" || app?.colorScheme === "dark")) {
    return app.colorScheme;
  }
  const background = launchTheme()?.bg_color;
  const dark = background === undefined ? null : isDarkColor(background);
  if (dark !== null) {
    return dark ? "dark" : "light";
  }
  return prefersLight() ? "light" : "dark";
}

function applyScheme(): void {
  const root = document.documentElement;
  root.dataset.scheme = colorScheme();
  // The page's own back arrow gives way to Telegram's only where that button exists.
  root.dataset.telegram = insideTelegram() && supports("6.1") ? "yes" : "no";
  const app = webApp();
  if (app === undefined || !supports("6.1")) {
    return;
  }
  // Match the native header and the area behind the page to the app background.
  app.setHeaderColor?.("secondary_bg_color");
  app.setBackgroundColor?.("secondary_bg_color");
  if (supports("7.10")) {
    app.setBottomBarColor?.("secondary_bg_color");
  }
}

let booted = false;
let attached = false;

/** Hands the page to Telegram once the SDK is present; safe to call again. */
function attach(): void {
  const app = webApp();
  if (attached || app === undefined) {
    return;
  }
  attached = true;
  applyScheme();
  app.ready?.();
  app.expand?.();
  if (supports("7.7")) {
    // Scrolling a list must not drag the whole mini app closed.
    app.disableVerticalSwipes?.();
  }
  app.onEvent?.("themeChanged", applyScheme);
  // Pages opened before the SDK arrived still get the native back button and close guard.
  syncBackButton();
  syncClosingConfirmation();
}

export function bootTelegram(): void {
  if (booted || typeof window === "undefined") {
    return;
  }
  booted = true;
  applyScheme();
  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", applyScheme);
  attach();
  if (!attached) {
    window.addEventListener(telegramReadyEvent, attach, { once: true });
  }
}

export const haptic = {
  tap(): void {
    if (supports("6.1")) webApp()?.HapticFeedback?.impactOccurred?.("light");
  },
  select(): void {
    if (supports("6.1")) webApp()?.HapticFeedback?.selectionChanged?.();
  },
  success(): void {
    if (supports("6.1")) webApp()?.HapticFeedback?.notificationOccurred?.("success");
  },
  warning(): void {
    if (supports("6.1")) webApp()?.HapticFeedback?.notificationOccurred?.("warning");
  },
  error(): void {
    if (supports("6.1")) webApp()?.HapticFeedback?.notificationOccurred?.("error");
  },
};

let backHandler: (() => void) | null = null;
const onNativeBack = () => {
  backHandler?.();
};
let backBound = false;

/** Shows Telegram's back button while a handler is set; null hides it. */
export function setBackButton(handler: (() => void) | null): void {
  backHandler = handler;
  syncBackButton();
}

function syncBackButton(): void {
  const button = webApp()?.BackButton;
  if (button === undefined || !supports("6.1")) {
    return;
  }
  if (!backBound) {
    button.onClick?.(onNativeBack);
    backBound = true;
  }
  if (backHandler === null) {
    button.hide?.();
  } else {
    button.show?.();
  }
}

let dirtyForms = 0;

/** Asks before closing the mini app while any form holds unsent input. */
export function markDirty(dirty: boolean): () => void {
  if (!dirty) {
    return () => undefined;
  }
  dirtyForms += 1;
  syncClosingConfirmation();
  return () => {
    dirtyForms = Math.max(0, dirtyForms - 1);
    syncClosingConfirmation();
  };
}

function syncClosingConfirmation(): void {
  const app = webApp();
  if (app === undefined || !supports("6.2")) {
    return;
  }
  if (dirtyForms > 0) {
    app.enableClosingConfirmation?.();
  } else {
    app.disableClosingConfirmation?.();
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

export function telegramPhoto(): string | null {
  const fromSdk = webApp()?.initDataUnsafe?.user?.photo_url;
  const user = initDataUser(readInitData());
  const url = fromSdk ?? (user === null ? undefined : Reflect.get(user, "photo_url"));
  return typeof url === "string" && url.startsWith("https://") ? url : null;
}
