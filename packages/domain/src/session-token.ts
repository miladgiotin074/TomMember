import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { platformLimit } from "@tommember/shared";
import { DomainError } from "./errors.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const refreshTokenPattern = /^[A-Za-z0-9_-]{43,128}$/;
const clockSkewSeconds = 30;

export interface AccessTokenClaims {
  readonly userId: string;
  readonly tenantId: string;
  readonly sessionId: string;
  readonly tokenVersion: number;
}

export interface IssuedAccessToken {
  readonly token: string;
  readonly expiresAt: Date;
}

export interface RefreshSecret {
  readonly token: string;
  readonly hash: string;
}

export function signAccessToken(
  claims: AccessTokenClaims,
  secret: string,
  now: Date,
): IssuedAccessToken {
  assertSecret(secret);
  assertUuid(claims.userId);
  assertUuid(claims.tenantId);
  assertUuid(claims.sessionId);
  if (!Number.isInteger(claims.tokenVersion) || claims.tokenVersion < 0) {
    throw new DomainError("access_invalid");
  }
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + platformLimit.accessTokenMinutes * 60;
  const payload = {
    v: 1,
    sub: claims.userId,
    tid: claims.tenantId,
    sid: claims.sessionId,
    ver: claims.tokenVersion,
    iat: issuedAt,
    exp: expiresAtSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return {
    token: `v1.${encoded}.${signature}`,
    expiresAt: new Date(expiresAtSeconds * 1000),
  };
}

export function verifyAccessToken(token: string, secret: string, now: Date): AccessTokenClaims {
  assertSecret(secret);
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new DomainError("access_invalid");
  }
  const encoded = parts[1];
  const signature = parts[2];
  if (encoded === undefined || signature === undefined || encoded.length === 0 || signature.length === 0) {
    throw new DomainError("access_invalid");
  }
  const expected = createHmac("sha256", secret).update(encoded).digest("base64url");
  if (!safeEqual(expected, signature)) {
    throw new DomainError("access_invalid");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new DomainError("access_invalid");
  }
  const claims = readClaims(parsed);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (claims.issuedAt > nowSeconds + clockSkewSeconds) {
    throw new DomainError("access_invalid");
  }
  if (claims.expiresAt <= nowSeconds) {
    throw new DomainError("access_expired");
  }
  return {
    userId: claims.userId,
    tenantId: claims.tenantId,
    sessionId: claims.sessionId,
    tokenVersion: claims.tokenVersion,
  };
}

export function createRefreshSecret(): RefreshSecret {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  if (!refreshTokenPattern.test(token)) {
    throw new DomainError("refresh_invalid");
  }
  return createHash("sha256").update(token).digest("hex");
}

export function readBearerToken(header: string | undefined): string {
  if (header === undefined || !header.startsWith("Bearer ")) {
    throw new DomainError("access_invalid");
  }
  const token = header.slice("Bearer ".length).trim();
  if (token.length === 0 || /\s/.test(token)) {
    throw new DomainError("access_invalid");
  }
  return token;
}

function assertSecret(secret: string): void {
  if (secret.length < 32) {
    throw new DomainError("auth_secret_invalid");
  }
}

function assertUuid(value: string): void {
  if (!uuidPattern.test(value)) {
    throw new DomainError("access_invalid");
  }
}

interface ParsedClaims {
  readonly userId: string;
  readonly tenantId: string;
  readonly sessionId: string;
  readonly tokenVersion: number;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

function readClaims(value: unknown): ParsedClaims {
  if (typeof value !== "object" || value === null) {
    throw new DomainError("access_invalid");
  }
  if (property(value, "v") !== 1) {
    throw new DomainError("access_invalid");
  }
  const userId = property(value, "sub");
  const tenantId = property(value, "tid");
  const sessionId = property(value, "sid");
  const tokenVersion = property(value, "ver");
  const issuedAt = property(value, "iat");
  const expiresAt = property(value, "exp");
  if (typeof userId !== "string" || typeof tenantId !== "string" || typeof sessionId !== "string") {
    throw new DomainError("access_invalid");
  }
  assertUuid(userId);
  assertUuid(tenantId);
  assertUuid(sessionId);
  if (!isUnixSeconds(tokenVersion) || !isUnixSeconds(issuedAt) || !isUnixSeconds(expiresAt)) {
    throw new DomainError("access_invalid");
  }
  return { userId, tenantId, sessionId, tokenVersion, issuedAt, expiresAt };
}

function property(value: object, key: string): unknown {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key) {
      return entryValue;
    }
  }
  return undefined;
}

function isUnixSeconds(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function safeEqual(expected: string, actual: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
