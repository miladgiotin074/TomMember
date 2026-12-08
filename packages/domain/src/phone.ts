import { createHmac } from "node:crypto";
import { toLatinDigits } from "@tommember/shared";
import { DomainError } from "./errors.js";

const e164Pattern = /^\+[1-9]\d{7,14}$/;
const separators = /[\s()\-.‌‎‏‪-‮]/g;

export function normalizePhone(input: string): string | null {
  const compact = toLatinDigits(input).trim().replace(separators, "");
  if (compact.length === 0) {
    return null;
  }

  let candidate = compact;
  if (candidate.startsWith("00")) {
    candidate = `+${candidate.slice(2)}`;
  } else if (candidate.startsWith("+")) {
    candidate = `+${candidate.slice(1).replace(/\D/g, "")}`;
  } else if (/^09\d{9}$/.test(candidate)) {
    candidate = `+98${candidate.slice(1)}`;
  } else if (/^98\d{10}$/.test(candidate)) {
    candidate = `+${candidate}`;
  } else if (/^9\d{9}$/.test(candidate)) {
    candidate = `+98${candidate}`;
  } else {
    const digits = candidate.replace(/\D/g, "");
    candidate = `+${digits}`;
  }

  if (!e164Pattern.test(candidate)) {
    return null;
  }
  return candidate;
}

export function maskPhone(e164: string): string {
  const normalized = normalizePhone(e164);
  if (normalized === null) {
    throw new DomainError("invalid_phone");
  }
  return `••••${normalized.slice(-4)}`;
}

export function hashPhone(e164: string, pepper: string): string {
  const normalized = normalizePhone(e164);
  if (normalized === null) {
    throw new DomainError("invalid_phone");
  }
  if (pepper.length < 16) {
    throw new DomainError("pepper_too_short");
  }
  return createHmac("sha256", pepper).update(normalized).digest("hex");
}

export interface ClassifiedPhone {
  readonly hash: string;
  readonly mask: string;
}

export interface PhoneClassification {
  readonly submitted: number;
  readonly valid: readonly ClassifiedPhone[];
  readonly rejected: number;
  readonly duplicates: number;
  readonly suppressed: number;
}

export function classifyPhoneLines(
  lines: readonly string[],
  suppressedHashes: ReadonlySet<string>,
  pepper: string,
): PhoneClassification {
  const valid: ClassifiedPhone[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  let duplicates = 0;
  let suppressed = 0;
  let submitted = 0;

  for (const line of lines) {
    if (line.trim().length === 0) {
      continue;
    }
    submitted += 1;
    const normalized = normalizePhone(line);
    if (normalized === null) {
      rejected += 1;
      continue;
    }
    const hash = hashPhone(normalized, pepper);
    if (seen.has(hash)) {
      rejected += 1;
      duplicates += 1;
      continue;
    }
    seen.add(hash);
    if (suppressedHashes.has(hash)) {
      suppressed += 1;
      continue;
    }
    valid.push({ hash, mask: maskPhone(normalized) });
  }

  return { submitted, valid, rejected, duplicates, suppressed };
}
