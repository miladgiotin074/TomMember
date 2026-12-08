export interface IdentityView {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantName: string;
  readonly shell: "customer" | "staff";
  readonly displayName: string;
  readonly username: string | null;
}

export interface SessionView {
  readonly accessToken: string;
  readonly accessExpiresAt: string;
  readonly refreshToken: string;
  readonly refreshExpiresAt: string;
  readonly identity: IdentityView;
}

const storageKey = "tommember.refreshToken";
const refreshTokenPattern = /^[A-Za-z0-9_-]{43,128}$/;

let accessToken: string | null = null;
let pending: Promise<SessionView> | null = null;

export function backendUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BACKEND_URL;
  const value = configured === undefined || configured.trim().length === 0 ? "http://127.0.0.1:4000" : configured.trim();
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

export function initDataFromHash(hash: string): string | null {
  const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
  if (trimmed.length === 0) {
    return null;
  }
  const data = new URLSearchParams(trimmed).get("tgWebAppData");
  if (data === null || data.length === 0) {
    return null;
  }
  return data;
}

export function readInitData(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const data = window.Telegram?.WebApp?.initData;
  if (data !== undefined && data.length > 0) {
    return data;
  }
  return initDataFromHash(window.location.hash);
}

export function prepareTelegram(): void {
  const webApp = window.Telegram?.WebApp;
  if (webApp === undefined) {
    return;
  }
  if (typeof webApp.ready === "function") {
    webApp.ready();
  }
  if (typeof webApp.expand === "function") {
    webApp.expand();
  }
}

export function messageForAuthCode(code: string): string {
  if (code === "outside") {
    return "این برنامه فقط داخل تلگرام باز می‌شود.";
  }
  if (code === "init_data_expired") {
    return "نشست تلگرام منقضی شده است. مینی‌اپ را ببندید و دوباره باز کنید.";
  }
  if (code === "init_data_invalid") {
    return "ورود تلگرام تأیید نشد. توکن داخل سرور باید همان توکن این ربات باشد.";
  }
  if (code === "user_blocked") {
    return "این حساب مسدود است.";
  }
  if (code === "tenant_suspended") {
    return "این مجموعه موقتاً بسته است.";
  }
  if (code === "tenant_mismatch") {
    return "این حساب تلگرام به مجموعه دیگری وصل است.";
  }
  if (code === "auth_not_configured") {
    return "ورود هنوز پیکربندی نشده است.";
  }
  if (code === "network") {
    return "ارتباط با سرور برقرار نشد.";
  }
  if (code === "shell_forbidden") {
    return "این بخش برای حساب شما نیست.";
  }
  if (code === "insufficient_funds") {
    return "موجودی برای این سفارش کافی نیست.";
  }
  if (code === "order_capacity") {
    return "سقف سفارش همزمان پر است.";
  }
  if (code === "record_duplicate") {
    return "این مورد قبلاً ثبت شده است.";
  }
  if (code === "cipher_key_invalid") {
    return "کلید رمزنگاری هنوز تنظیم نشده است.";
  }
  return "درخواست انجام نشد.";
}

export function parseIdentity(value: unknown): IdentityView {
  if (!isObject(value)) {
    throw new Error("session_invalid");
  }
  const shell = readField(value, "shell");
  if (shell !== "customer" && shell !== "staff") {
    throw new Error("session_invalid");
  }
  return {
    userId: requireString(value, "userId"),
    tenantId: requireString(value, "tenantId"),
    tenantSlug: requireString(value, "tenantSlug"),
    tenantName: requireString(value, "tenantName"),
    shell,
    displayName: requireString(value, "displayName"),
    username: readNullableString(value, "username"),
  };
}

export function parseSession(value: unknown): SessionView {
  if (!isObject(value)) {
    throw new Error("session_invalid");
  }
  const refreshToken = requireString(value, "refreshToken");
  if (!refreshTokenPattern.test(refreshToken)) {
    throw new Error("session_invalid");
  }
  return {
    accessToken: requireString(value, "accessToken"),
    accessExpiresAt: requireString(value, "accessExpiresAt"),
    refreshToken,
    refreshExpiresAt: requireString(value, "refreshExpiresAt"),
    identity: parseIdentity(readField(value, "identity")),
  };
}

export function establishSession(): Promise<SessionView> {
  if (pending === null) {
    pending = loginOnce().catch((error: unknown) => {
      pending = null;
      throw error;
    });
  }
  return pending;
}

export function clearSessionAttempt(): void {
  pending = null;
}

export async function authorizedPost(
  path: string,
  body: object,
  extra?: Readonly<Record<string, string>>,
): Promise<unknown> {
  const run = () => send(path, body, accessToken ?? undefined, extra);
  try {
    return await run();
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code !== "access_invalid" && code !== "access_expired") {
      throw error;
    }
    clearSessionAttempt();
    await establishSession();
    return send(path, body, accessToken ?? undefined, extra);
  }
}

export async function authorizedGet(path: string): Promise<unknown> {
  try {
    return await send(path, null);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code !== "access_invalid" && code !== "access_expired") {
      throw error;
    }
    clearSessionAttempt();
    await establishSession();
    return await send(path, null);
  }
}

export function watchUnread(onCount: (count: number) => void): () => void {
  const controller = new AbortController();
  void readUnread(controller.signal, onCount).catch(() => undefined);
  return () => {
    controller.abort();
  };
}

async function readUnread(signal: AbortSignal, onCount: (count: number) => void): Promise<void> {
  const token = accessToken;
  if (token === null) {
    return;
  }
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/api/v1/notifications/stream`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal,
    });
  } catch {
    return;
  }
  if (response.status === 401) {
    clearSessionAttempt();
    await establishSession();
    return;
  }
  if (!response.ok || response.body === null) {
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (!signal.aborted) {
    const chunk = await reader.read();
    if (chunk.done) {
      return;
    }
    buffer += decoder.decode(chunk.value, { stream: true });
    const parts = buffer.split("\n\n");
    const rest = parts.pop();
    buffer = rest === undefined ? "" : rest;
    for (const part of parts) {
      const count = readUnreadCount(part);
      if (count !== null) {
        onCount(count);
      }
    }
  }
}

function readUnreadCount(part: string): number | null {
  const line = part.split("\n").find((entry) => entry.startsWith("data:"));
  if (line === undefined) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(line.slice(5).trim());
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    for (const [key, value] of Object.entries(parsed)) {
      if (key === "count" && typeof value === "number" && Number.isFinite(value)) {
        return value;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function logoutSession(): Promise<void> {
  const refreshToken = readStoredRefresh();
  accessToken = null;
  pending = null;
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(storageKey);
  }
  if (refreshToken === null) {
    return;
  }
  try {
    await send("/api/v1/auth/logout", { refreshToken });
  } catch {
    return;
  }
}

async function loginOnce(): Promise<SessionView> {
  const stored = readStoredRefresh();
  if (stored !== null) {
    try {
      return await openFromRefresh(stored);
    } catch (error) {
      if (!canFallBackToInitData(error)) {
        throw error;
      }
      clearStoredRefresh();
    }
  }
  const initData = readInitData();
  if (initData === null) {
    throw new Error("outside");
  }
  return openFromInitData(initData);
}

async function openFromRefresh(refreshToken: string): Promise<SessionView> {
  const session = parseSession(await send("/api/v1/auth/refresh", { refreshToken }));
  remember(session);
  const identity = parseIdentity(await send("/api/v1/me", null, session.accessToken));
  return { ...session, identity };
}

async function openFromInitData(initData: string): Promise<SessionView> {
  const session = parseSession(await send("/api/v1/auth/telegram", { initData }));
  remember(session);
  const identity = parseIdentity(await send("/api/v1/me", null, session.accessToken));
  return { ...session, identity };
}

function remember(session: SessionView): void {
  accessToken = session.accessToken;
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(storageKey, session.refreshToken);
  }
}

function readStoredRefresh(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const value = window.sessionStorage.getItem(storageKey);
  if (value === null || !refreshTokenPattern.test(value)) {
    if (value !== null) {
      window.sessionStorage.removeItem(storageKey);
    }
    return null;
  }
  return value;
}

function clearStoredRefresh(): void {
  accessToken = null;
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(storageKey);
  }
}

function canFallBackToInitData(error: unknown): boolean {
  const code = error instanceof Error ? error.message : "";
  return (
    code === "refresh_invalid" ||
    code === "refresh_expired" ||
    code === "refresh_reused" ||
    code === "access_invalid" ||
    code === "access_expired" ||
    code === "session_invalid"
  );
}

async function send(
  path: string,
  body: object | null,
  token?: string,
  extra?: Readonly<Record<string, string>>,
): Promise<unknown> {
  const bearer = token ?? (body === null ? accessToken ?? undefined : undefined);
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${path}`, {
      method: body === null ? "GET" : "POST",
      headers: {
        ...(body === null ? {} : { "Content-Type": "application/json" }),
        ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
        ...(extra === undefined ? {} : extra),
      },
      body: body === null ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new Error("network");
  }
  if (!response.ok) {
    throw new Error(await readErrorCode(response));
  }
  if (response.status === 204) {
    return undefined;
  }
  try {
    const parsed: unknown = await response.json();
    return parsed;
  } catch {
    throw new Error("session_invalid");
  }
}

async function readErrorCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (!isObject(body)) {
      return "request_failed";
    }
    const code = readField(body, "code");
    return typeof code === "string" && code.length > 0 ? code : "request_failed";
  } catch {
    return "request_failed";
  }
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function readField(value: object, key: string): unknown {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key) {
      return entryValue;
    }
  }
  return undefined;
}

function requireString(value: object, key: string): string {
  const field = readField(value, key);
  if (typeof field !== "string" || field.length === 0) {
    throw new Error("session_invalid");
  }
  return field;
}

function readNullableString(value: object, key: string): string | null {
  const field = readField(value, key);
  if (field === null || field === undefined) {
    return null;
  }
  if (typeof field !== "string") {
    throw new Error("session_invalid");
  }
  return field;
}
