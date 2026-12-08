import { createHmac, timingSafeEqual } from "node:crypto";
import { platformLimit } from "@tommember/shared";
import { DomainError } from "./errors.js";

const maxInitDataLength = 4096;
const authDateFutureSkewSeconds = 30;
const maxSignedInteger = 9223372036854775807n;

export interface TelegramProfile {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string | null;
  readonly username: string | null;
  readonly languageCode: string | null;
  readonly photoUrl: string | null;
}

export interface VerifiedInitData {
  readonly authDate: number;
  readonly profile: TelegramProfile;
}

export function verifyInitData(initData: string, botToken: string, now: Date): VerifiedInitData {
  if (initData.length === 0 || initData.length > maxInitDataLength || botToken.length < 20) {
    throw new DomainError("init_data_invalid");
  }

  const params = new URLSearchParams(initData);
  const fields: { key: string; value: string }[] = [];
  const hashes: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash") {
      hashes.push(value);
    } else {
      fields.push({ key, value });
    }
  }
  const hash = hashes[0];
  if (hashes.length !== 1 || hash === undefined || !/^[0-9a-f]{64}$/i.test(hash)) {
    throw new DomainError("init_data_invalid");
  }

  fields.sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  const dataCheckString = fields.map((field) => `${field.key}=${field.value}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (!safeEqualHex(expected, hash.toLowerCase())) {
    throw new DomainError("init_data_invalid");
  }

  const authDateRaw = fields.find((field) => field.key === "auth_date")?.value;
  const userRaw = fields.find((field) => field.key === "user")?.value;
  if (authDateRaw === undefined || userRaw === undefined || !/^[0-9]{1,12}$/.test(authDateRaw)) {
    throw new DomainError("init_data_invalid");
  }
  const authDate = Number(authDateRaw);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (authDate > nowSeconds + authDateFutureSkewSeconds) {
    throw new DomainError("init_data_invalid");
  }
  if (nowSeconds - authDate > platformLimit.initDataMaxAgeSeconds) {
    throw new DomainError("init_data_expired");
  }

  return {
    authDate,
    profile: parseProfile(userRaw),
  };
}

function parseProfile(userRaw: string): TelegramProfile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(userRaw);
  } catch {
    throw new DomainError("init_data_invalid");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new DomainError("init_data_invalid");
  }
  const id = readTelegramId(property(parsed, "id"));
  if (id === null) {
    throw new DomainError("init_data_invalid");
  }
  return {
    id,
    firstName: cleanText(property(parsed, "first_name"), 128),
    lastName: emptyToNull(cleanText(property(parsed, "last_name"), 128)),
    username: readUsername(property(parsed, "username")),
    languageCode: readLanguage(property(parsed, "language_code")),
    photoUrl: readHttpsUrl(property(parsed, "photo_url")),
  };
}

function property(value: object, key: string): unknown {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key) {
      return entryValue;
    }
  }
  return undefined;
}

function readTelegramId(value: unknown): string | null {
  let digits: string | null = null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    digits = String(value);
  } else if (typeof value === "string" && /^[1-9]\d{0,18}$/.test(value)) {
    digits = value;
  }
  if (digits === null || BigInt(digits) > maxSignedInteger) {
    return null;
  }
  return digits;
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/[\r\n\t]/g, " ").trim().slice(0, max);
}

function emptyToNull(value: string): string | null {
  return value.length === 0 ? null : value;
}

function readUsername(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.startsWith("@") ? value.slice(1) : value;
  if (!/^[A-Za-z0-9_]{1,64}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function readLanguage(value: unknown): string | null {
  if (typeof value !== "string" || !/^[A-Za-z-]{2,16}$/.test(value)) {
    return null;
  }
  return value;
}

function readHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048 || !value.startsWith("https://")) {
    return null;
  }
  return value;
}

function safeEqualHex(expected: string, actual: string): boolean {
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
