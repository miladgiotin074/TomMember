import { toLatinDigits, toPersianDigits } from "@tommember/shared";

export { toLatinDigits, toPersianDigits };

const timeZone = "Asia/Tehran";

/** 1234567 → ۱٬۲۳۴٬۵۶۷ (whole numbers of any size, as a string or bigint). */
export function grouped(value: string | number | bigint): string {
  const raw = typeof value === "string" ? value : value.toString();
  const negative = raw.startsWith("-");
  const digits = (negative ? raw.slice(1) : raw).replace(/^0+(?=\d)/, "");
  const withSeparators = digits.replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  return `${negative ? "−" : ""}${toPersianDigits(withSeparators)}`;
}

export function toman(value: string | number | bigint): string {
  return `${grouped(value)} تومان`;
}

/** A ledger amount with its direction: +۱۲۰٬۰۰۰ or −۴۰٬۰۰۰. */
export function signedAmount(value: string): string {
  if (value.startsWith("-")) {
    return grouped(value);
  }
  return value === "0" ? grouped(value) : `+${grouped(value)}`;
}

export function digits(value: string | number): string {
  return toPersianDigits(String(value));
}

/** Digits a person typed, in any script, as plain ASCII digits. */
export function onlyDigits(value: string, max = 15): string {
  return toLatinDigits(value).replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);
}

const dayFormat = new Intl.DateTimeFormat("fa-IR", { timeZone, day: "numeric", month: "long" });
const dayYearFormat = new Intl.DateTimeFormat("fa-IR", { timeZone, day: "numeric", month: "long", year: "numeric" });
const clockFormat = new Intl.DateTimeFormat("fa-IR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
const keyFormat = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });

function parse(iso: string): Date | null {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time) : null;
}

/** "همین حالا", "۵ دقیقه پیش", "دیروز ۱۴:۳۰", "۱۷ آذر". */
export function relativeTime(iso: string | null, now = new Date()): string {
  if (iso === null) {
    return "";
  }
  const date = parse(iso);
  if (date === null) {
    return "";
  }
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 45) {
    return "همین حالا";
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `${digits(minutes)} دقیقه پیش`;
  }
  const today = keyFormat.format(now);
  const day = keyFormat.format(date);
  if (day === today) {
    return `امروز ${clockFormat.format(date)}`;
  }
  const yesterday = keyFormat.format(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  if (day === yesterday) {
    return `دیروز ${clockFormat.format(date)}`;
  }
  const sameYear = dayYearFormat.format(date).split(" ").pop() === dayYearFormat.format(now).split(" ").pop();
  return sameYear ? dayFormat.format(date) : dayYearFormat.format(date);
}

/** "۱۷ آذر ۱۴۰۵، ۱۴:۳۰" */
export function dateTime(iso: string | null): string {
  if (iso === null) {
    return "—";
  }
  const date = parse(iso);
  if (date === null) {
    return "—";
  }
  return `${dayYearFormat.format(date)}، ${clockFormat.format(date)}`;
}

/** 6037991122334455 → 6037 9911 2233 4455, kept in Latin digits for copying. */
export function cardGroups(value: string): string {
  return value.replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** An IBAN (sheba) in groups of four, the way banks print it: IR12 3456 …. */
export function ibanGroups(value: string): string {
  return value
    .replace(/\s/g, "")
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, "$1 ");
}

/** A Telegram username as one left-to-right unit, so the "@" stays attached inside Persian text. */
export function handle(username: string): string {
  return `\u2066@${username}\u2069`;
}

/** Today in Tehran, e.g. «سه‌شنبه ۱۸ آذر». */
export function dayLabel(value: Date = new Date()): string {
  return new Intl.DateTimeFormat("fa-IR", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(value);
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${digits(bytes)} بایت`;
  }
  if (bytes < 1024 * 1024) {
    return `${digits(Math.round(bytes / 1024))} کیلوبایت`;
  }
  return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter((part) => part.length > 0);
  const first = parts[0]?.[0] ?? "؟";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${second}`.toUpperCase();
}

/** Splits a pasted list into one entry per line, comma or semicolon. */
export function splitLines(value: string): string[] {
  return value
    .split(/[\n\r,;،؛]+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
