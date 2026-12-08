import {
  customerStatus,
  orderStatus,
  paymentRequestStatus,
  platformLimit,
  recordStatus,
  settlementStatus,
  telegramSessionStatus,
  ticketStatus,
  toPersianDigits,
} from "@tommember/shared";
import type { RowStatus, Tone } from "./shell.types.js";

const pageSize = platformLimit.pageSizeDefault;

/** The Persian thousands separator and minus sign, matching the mini app's own formatting. */
const groupSeparator = "٬";
const minusSign = "−";

export function formatCount(value: number): string {
  return toPersianDigits(new Intl.NumberFormat("en-US").format(value).replace(/,/g, groupSeparator).replace(/^-/, minusSign));
}

export function formatToman(amount: bigint): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString();
  const groups: string[] = [];
  for (let index = digits.length; index > 0; index -= 3) {
    const start = Math.max(0, index - 3);
    groups.unshift(digits.slice(start, index));
  }
  const body = toPersianDigits(groups.join(groupSeparator));
  return `${negative ? minusSign : ""}${body} تومان`;
}

export function formatTehran(value: Date): string {
  return new Intl.DateTimeFormat("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

/** Midnight of the current day in Tehran, as an instant. */
export function startOfTehranDay(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${parts}T00:00:00+03:30`);
}

export function formatWindow(total: number): string | null {
  if (total <= pageSize) {
    return null;
  }
  return `${formatCount(total)} مورد، ${formatCount(pageSize)} مورد اخیر`;
}

function status(code: string, label: string, tone: Tone): RowStatus {
  return { code, label, tone };
}

export function orderStatusLabel(value: string): string {
  return orderStatusView(value).label;
}

export function orderStatusView(value: string): RowStatus {
  if (value === orderStatus.pending) return status(value, "در انتظار", "info");
  if (value === orderStatus.queued) return status(value, "در صف انجام", "info");
  if (value === orderStatus.processing) return status(value, "در حال انجام", "warning");
  if (value === orderStatus.paused) return status(value, "متوقف", "warning");
  if (value === orderStatus.completed) return status(value, "تکمیل شد", "positive");
  if (value === orderStatus.partiallyCompleted) return status(value, "بخشی انجام شد", "warning");
  if (value === orderStatus.failed) return status(value, "ناموفق", "negative");
  if (value === orderStatus.cancelled) return status(value, "لغو شد", "neutral");
  return status(value, value, "neutral");
}

export function settlementLabel(value: string): string {
  if (value === settlementStatus.reserved) return "مبلغ رزرو شده";
  if (value === settlementStatus.captured) return "کامل برداشت شد";
  if (value === settlementStatus.partiallyCaptured) return "بخشی برداشت و بقیه آزاد شد";
  if (value === settlementStatus.released) return "کل مبلغ آزاد شد";
  if (value === settlementStatus.refunded) return "مبلغ بازگشت داده شد";
  return value;
}

export function customerStatusLabel(value: string): string {
  return customerStatusView(value).label;
}

export function customerStatusView(value: string): RowStatus {
  if (value === customerStatus.active) return status(value, "فعال", "positive");
  if (value === customerStatus.blocked) return status(value, "مسدود", "negative");
  return status(value, value, "neutral");
}

export function sessionStatusLabel(value: string): string {
  return sessionStatusView(value).label;
}

export function sessionStatusView(value: string): RowStatus {
  if (value === telegramSessionStatus.pendingValidation) return status(value, "در انتظار بررسی", "info");
  if (value === telegramSessionStatus.active) return status(value, "سالم", "positive");
  if (value === telegramSessionStatus.inactive) return status(value, "غیرفعال", "neutral");
  if (value === telegramSessionStatus.invalid) return status(value, "نامعتبر", "negative");
  if (value === telegramSessionStatus.limited) return status(value, "محدود", "warning");
  if (value === telegramSessionStatus.banned) return status(value, "مسدود در تلگرام", "negative");
  return status(value, value, "neutral");
}

export function sessionErrorLabel(code: string | null): string | null {
  if (code === null || code.length === 0) return null;
  if (code === "proxy_down") return "پروکسی در دسترس نیست";
  if (code === "not_configured") return "شناسه API تلگرام تنظیم نشده";
  if (code === "cipher_missing") return "کلید رمز نشست تنظیم نشده";
  if (code === "unauthorized") return "نشست از تلگرام خارج شده";
  if (code === "cipher_invalid") return "رمز نشست قابل خواندن نیست";
  if (code === "check_failed") return "بررسی ناموفق بود";
  return code;
}

export function ticketOpenFilter(): { readonly not: string } {
  return { not: ticketStatus.closed };
}

export function paymentStatusLabel(value: string): string {
  return paymentStatusView(value).label;
}

export function paymentStatusView(value: string): RowStatus {
  if (value === paymentRequestStatus.pending) return status(value, "در انتظار بررسی", "warning");
  if (value === paymentRequestStatus.approved) return status(value, "تأیید شد", "positive");
  if (value === paymentRequestStatus.rejected) return status(value, "رد شد", "negative");
  if (value === paymentRequestStatus.expired) return status(value, "منقضی", "neutral");
  return status(value, value, "neutral");
}

export function ticketStatusLabel(value: string): string {
  return ticketStatusView(value).label;
}

export function ticketStatusView(value: string): RowStatus {
  if (value === ticketStatus.open) return status(value, "باز", "info");
  if (value === ticketStatus.pendingStaff) return status(value, "منتظر پشتیبانی", "warning");
  if (value === ticketStatus.pendingCustomer) return status(value, "پاسخ داده شد", "positive");
  if (value === ticketStatus.closed) return status(value, "بسته", "neutral");
  return status(value, value, "neutral");
}

export function serviceStatusView(value: string): RowStatus {
  if (value === recordStatus.active) return status(value, "فعال", "positive");
  return status(value, "غیرفعال", "neutral");
}

export function auditResultView(value: string): RowStatus {
  if (value === "success") return status(value, "موفق", "positive");
  if (value === "denied") return status(value, "رد شد", "negative");
  return status(value, value, "neutral");
}

const auditActions: ReadonlyMap<string, string> = new Map([
  ["auth.login", "ورود به برنامه"],
  ["auth.refresh", "تمدید نشست ورود"],
  ["auth.logout", "خروج از برنامه"],
  ["auth.refresh_reuse", "استفادهٔ دوباره از توکن باطل"],
  ["order.settle", "ثبت نتیجهٔ سفارش"],
  ["order.cancel", "لغو سفارش"],
  ["order.refund", "بازگشت وجه سفارش"],
  ["payment.approve", "تأیید رسید"],
  ["payment.reject", "رد رسید"],
  ["session.create", "افزودن نشست"],
  ["session.delete", "حذف نشست"],
  ["proxy.activate", "فعال کردن پروکسی"],
  ["service.create", "ساخت خدمت"],
  ["service.update", "ویرایش خدمت"],
  ["customer.adjust", "اصلاح موجودی مشتری"],
  ["customer.block", "مسدود کردن مشتری"],
  ["customer.unblock", "رفع مسدودی مشتری"],
  ["settings.payment", "تغییر اطلاعات واریز"],
  ["ticket.close", "بستن تیکت"],
]);

export function auditActionLabel(action: string): string {
  return auditActions.get(action) ?? action;
}

const auditEntities: ReadonlyMap<string, string> = new Map([
  ["auth_session", "نشست ورود"],
  ["user", "کاربر"],
  ["init_data", "دادهٔ ورود تلگرام"],
  ["order", "سفارش"],
  ["payment", "رسید"],
  ["telegram_session", "نشست تلگرام"],
  ["proxy", "پروکسی"],
  ["service", "خدمت"],
  ["customer", "مشتری"],
  ["setting", "تنظیمات"],
  ["ticket", "تیکت"],
]);

export function auditEntityLabel(entity: string): string {
  return auditEntities.get(entity) ?? entity;
}

export interface LedgerView {
  readonly label: string;
  /** Signed effect on the money the customer owns (available plus reserved). */
  readonly sign: 1 | -1 | 0;
}

export function ledgerView(type: string): LedgerView {
  if (type === "topup") return { label: "شارژ با رسید", sign: 1 };
  if (type === "reserve") return { label: "رزرو برای سفارش", sign: 0 };
  if (type === "release") return { label: "آزاد شدن رزرو", sign: 0 };
  if (type === "capture") return { label: "هزینهٔ سفارش", sign: -1 };
  if (type === "refund") return { label: "بازگشت وجه سفارش", sign: 1 };
  if (type === "adjustment_credit") return { label: "افزایش توسط پشتیبانی", sign: 1 };
  if (type === "adjustment_debit") return { label: "کسر توسط پشتیبانی", sign: -1 };
  return { label: type, sign: 0 };
}

export function listLimit(): number {
  return pageSize;
}

export function shown(value: string, fallback: string): string {
  const trimmed = value.trim();
  return trimmed.length === 0 ? fallback : trimmed;
}

export function preview(value: string, max = 90): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** A Telegram username as one left-to-right unit, so the "@" stays attached inside Persian text. */
export function handle(username: string): string {
  return `\u2066@${username}\u2069`;
}

export function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}
