import { initDataUserId, readInitData } from "./telegram";

export type Shell = "customer" | "staff";

export interface Identity {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantName: string;
  readonly shell: Shell;
  readonly displayName: string;
  readonly username: string | null;
}

export interface FieldIssue {
  readonly path: string;
}

/** A failed request. `code` is the backend's error code, or a client-side one. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly issues: readonly FieldIssue[];

  constructor(code: string, status = 0, issues: readonly FieldIssue[] = []) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export function errorCode(error: unknown): string {
  if (error instanceof ApiError) {
    return error.code;
  }
  if (error instanceof Error && /^[a-z_]+$/.test(error.message)) {
    return error.message;
  }
  return "request_failed";
}

const storageKey = "tommember.refreshToken";
const refreshTokenPattern = /^[A-Za-z0-9_-]{43,128}$/;
/** Renew this long before the access token expires, so a request never races expiry. */
const renewMarginMs = 60_000;

interface AccessState {
  readonly token: string;
  readonly expiresAt: number;
}

let access: AccessState | null = null;
let identity: Identity | null = null;
let renewing: Promise<Identity> | null = null;

export function backendUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BACKEND_URL;
  const value =
    configured === undefined || configured.trim().length === 0 ? "http://127.0.0.1:4000" : configured.trim();
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

/** Signs in once per page: a stored refresh token first, Telegram init data otherwise. */
export function startSession(): Promise<Identity> {
  if (identity !== null && access !== null && access.expiresAt - Date.now() > renewMarginMs) {
    return Promise.resolve(identity);
  }
  return renew();
}

function renew(): Promise<Identity> {
  if (renewing === null) {
    renewing = signIn().finally(() => {
      renewing = null;
    });
  }
  return renewing;
}

async function signIn(): Promise<Identity> {
  const stored = readStoredRefresh();
  if (stored !== null) {
    try {
      return remember(await raw("/api/v1/auth/refresh", { refreshToken: stored }));
    } catch (error) {
      if (!canFallBackToInitData(error)) {
        throw error;
      }
      clearStoredRefresh();
    }
  }
  const initData = readInitData();
  if (initData === null) {
    throw new ApiError("outside");
  }
  return remember(await raw("/api/v1/auth/telegram", { initData }));
}

function canFallBackToInitData(error: unknown): boolean {
  const code = errorCode(error);
  return (
    code === "refresh_invalid" ||
    code === "refresh_expired" ||
    code === "refresh_reused" ||
    code === "access_invalid" ||
    code === "access_expired" ||
    code === "session_invalid" ||
    code === "request_validation_failed"
  );
}

export async function signOut(): Promise<void> {
  const refreshToken = readStoredRefresh();
  access = null;
  identity = null;
  clearStoredRefresh();
  if (refreshToken === null) {
    return;
  }
  try {
    await raw("/api/v1/auth/logout", { refreshToken });
  } catch {
    // The server forgets the session on its own when the token expires.
  }
}

/** A valid access token, renewed first when it is about to expire. */
export async function accessToken(): Promise<string> {
  if (access === null || access.expiresAt - Date.now() < renewMarginMs) {
    await renew();
  }
  if (access === null) {
    throw new ApiError("access_invalid", 401);
  }
  return access.token;
}

/** Drops the current access token so the next request signs in again. */
export function forgetAccess(): void {
  access = null;
}

export interface RequestOptions {
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export function get<T>(path: string, read: (value: unknown) => T, options: RequestOptions = {}): Promise<T> {
  return authorized(path, null, options).then(async (response) => read(await json(response)));
}

export function post<T>(
  path: string,
  body: object,
  read: (value: unknown) => T,
  options: RequestOptions = {},
): Promise<T> {
  return authorized(path, body, options).then(async (response) => read(await json(response)));
}

/** A file the API serves, such as a receipt image or a CSV export. */
export async function download(path: string, options: RequestOptions = {}): Promise<Blob> {
  const response = await authorized(path, null, options);
  return response.blob();
}

async function authorized(path: string, body: object | null, options: RequestOptions): Promise<Response> {
  const attempt = async () => send(path, body, await accessToken(), options);
  try {
    return await attempt();
  } catch (error) {
    const code = errorCode(error);
    if (code !== "access_invalid" && code !== "access_expired") {
      throw error;
    }
    forgetAccess();
    return attempt();
  }
}

async function raw(path: string, body: object): Promise<unknown> {
  return json(await send(path, body, null, {}));
}

async function send(path: string, body: object | null, token: string | null, options: RequestOptions): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${path}`, {
      method: body === null ? "GET" : "POST",
      headers: {
        ...(body === null ? {} : { "Content-Type": "application/json" }),
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        ...(options.idempotencyKey === undefined ? {} : { "Idempotency-Key": options.idempotencyKey }),
      },
      body: body === null ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("aborted");
    }
    throw new ApiError("network");
  }
  if (!response.ok) {
    throw await failure(response);
  }
  return response;
}

async function json(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }
  try {
    const parsed: unknown = await response.json();
    return parsed;
  } catch {
    throw new ApiError("response_invalid", response.status);
  }
}

async function failure(response: Response): Promise<ApiError> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      const code = Reflect.get(body, "code");
      const issues = Reflect.get(body, "issues");
      return new ApiError(
        typeof code === "string" && code.length > 0 ? code : "request_failed",
        response.status,
        Array.isArray(issues) ? issues.flatMap(readIssue) : [],
      );
    }
  } catch {
    // Not JSON: fall through to a status-based code.
  }
  return new ApiError(response.status === 429 ? "rate_limited" : "request_failed", response.status);
}

function readIssue(value: unknown): FieldIssue[] {
  if (typeof value !== "object" || value === null) {
    return [];
  }
  const path = Reflect.get(value, "path");
  return typeof path === "string" ? [{ path }] : [];
}

function remember(value: unknown): Identity {
  const session = readSession(value);
  access = { token: session.accessToken, expiresAt: session.accessExpiresAt };
  identity = session.identity;
  if (typeof window !== "undefined") {
    // A refresh signs in without init data, so it keeps the owner recorded at the first sign-in.
    const owner = initDataUserId(readInitData()) ?? readStored()?.owner ?? null;
    const stored: StoredRefresh = { token: session.refreshToken, owner };
    window.sessionStorage.setItem(storageKey, JSON.stringify(stored));
  }
  return session.identity;
}

/** The refresh token and the Telegram user it was issued to. */
export interface StoredRefresh {
  readonly token: string;
  readonly owner: string | null;
}

export function parseStoredRefresh(value: string): StoredRefresh | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const token = Reflect.get(parsed, "token");
  const owner = Reflect.get(parsed, "owner");
  if (typeof token !== "string" || !refreshTokenPattern.test(token)) {
    return null;
  }
  if (owner !== null && (typeof owner !== "string" || !/^\d{1,20}$/.test(owner))) {
    return null;
  }
  return { token, owner };
}

/**
 * Whether a stored token may sign this page in. When Telegram names the user, the
 * token must have been issued to that same user: another account opening the app
 * in the same webview never inherits the previous session.
 */
export function storedRefreshFits(stored: StoredRefresh, currentUser: string | null): boolean {
  return currentUser === null || stored.owner === currentUser;
}

function readStored(): StoredRefresh | null {
  if (typeof window === "undefined") {
    return null;
  }
  const value = window.sessionStorage.getItem(storageKey);
  if (value === null) {
    return null;
  }
  const stored = parseStoredRefresh(value);
  if (stored === null) {
    window.sessionStorage.removeItem(storageKey);
  }
  return stored;
}

function readStoredRefresh(): string | null {
  const stored = readStored();
  if (stored === null) {
    return null;
  }
  if (!storedRefreshFits(stored, initDataUserId(readInitData()))) {
    clearStoredRefresh();
    return null;
  }
  return stored.token;
}

function clearStoredRefresh(): void {
  access = null;
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(storageKey);
  }
}

export interface SessionPayload {
  readonly accessToken: string;
  readonly accessExpiresAt: number;
  readonly refreshToken: string;
  readonly identity: Identity;
}

export function readSession(value: unknown): SessionPayload {
  if (typeof value !== "object" || value === null) {
    throw new ApiError("session_invalid");
  }
  const accessTokenValue = Reflect.get(value, "accessToken");
  const accessExpiresAt = Reflect.get(value, "accessExpiresAt");
  const refreshToken = Reflect.get(value, "refreshToken");
  if (typeof accessTokenValue !== "string" || accessTokenValue.length === 0) {
    throw new ApiError("session_invalid");
  }
  if (typeof refreshToken !== "string" || !refreshTokenPattern.test(refreshToken)) {
    throw new ApiError("session_invalid");
  }
  const expires = typeof accessExpiresAt === "string" ? Date.parse(accessExpiresAt) : Number.NaN;
  return {
    accessToken: accessTokenValue,
    // Without a readable expiry, assume the documented 15 minutes.
    accessExpiresAt: Number.isFinite(expires) ? expires : Date.now() + 15 * 60_000,
    refreshToken,
    identity: readIdentity(Reflect.get(value, "identity")),
  };
}

export function readIdentity(value: unknown): Identity {
  if (typeof value !== "object" || value === null) {
    throw new ApiError("session_invalid");
  }
  const text = (key: string): string => {
    const field = Reflect.get(value, key);
    if (typeof field !== "string" || field.length === 0) {
      throw new ApiError("session_invalid");
    }
    return field;
  };
  const shell = Reflect.get(value, "shell");
  if (shell !== "customer" && shell !== "staff") {
    throw new ApiError("session_invalid");
  }
  const username = Reflect.get(value, "username");
  return {
    userId: text("userId"),
    tenantId: text("tenantId"),
    tenantSlug: text("tenantSlug"),
    tenantName: text("tenantName"),
    shell,
    displayName: text("displayName"),
    username: typeof username === "string" && username.length > 0 ? username : null,
  };
}

/** A fresh key per user intent; a retry of the same submit reuses it. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
