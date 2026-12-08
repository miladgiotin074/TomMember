import {
  customerStatus,
  orderStatus,
  platformLimit,
  telegramSessionStatus,
  ticketStatus,
} from "@tommember/shared";

const pageSize = platformLimit.pageSizeDefault;
const persianDigits = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export function formatCount(value: number): string {
  return localizeDigits(new Intl.NumberFormat("en-US").format(value));
}

export function formatToman(amount: bigint): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString();
  const groups: string[] = [];
  for (let index = digits.length; index > 0; index -= 3) {
    const start = Math.max(0, index - 3);
    groups.unshift(digits.slice(start, index));
  }
  const body = localizeDigits(groups.join(","));
  return `${negative ? "-" : ""}${body} تومان`;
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

export function formatWindow(total: number): string | null {
  if (total <= pageSize) {
    return null;
  }
  return `${formatCount(total)} مورد، ${formatCount(pageSize)} مورد اخیر`;
}

export function orderStatusLabel(status: string): string {
  if (status === orderStatus.pending) return "در انتظار";
  if (status === orderStatus.queued) return "در صف";
  if (status === orderStatus.processing) return "در حال انجام";
  if (status === orderStatus.paused) return "متوقف";
  if (status === orderStatus.completed) return "تکمیل‌شده";
  if (status === orderStatus.partiallyCompleted) return "ناقص تکمیل‌شده";
  if (status === orderStatus.failed) return "ناموفق";
  if (status === orderStatus.cancelled) return "لغوشده";
  return status;
}

export function customerStatusLabel(status: string): string {
  if (status === customerStatus.active) return "فعال";
  if (status === customerStatus.blocked) return "مسدود";
  return status;
}

export function sessionStatusLabel(status: string): string {
  if (status === telegramSessionStatus.pendingValidation) return "در انتظار بررسی";
  if (status === telegramSessionStatus.active) return "فعال";
  if (status === telegramSessionStatus.inactive) return "غیرفعال";
  if (status === telegramSessionStatus.invalid) return "نامعتبر";
  if (status === telegramSessionStatus.limited) return "محدود";
  if (status === telegramSessionStatus.banned) return "مسدود در تلگرام";
  return status;
}

export function ticketOpenFilter(): { readonly not: string } {
  return { not: ticketStatus.closed };
}

export function paymentStatusLabel(status: string): string {
  if (status === "pending") return "در انتظار بررسی";
  if (status === "approved") return "تأییدشده";
  if (status === "rejected") return "ردشده";
  if (status === "expired") return "منقضی";
  return status;
}

export function ticketStatusLabel(status: string): string {
  if (status === ticketStatus.open) return "باز";
  if (status === ticketStatus.pendingCustomer) return "منتظر مشتری";
  if (status === ticketStatus.pendingStaff) return "منتظر کارکنان";
  if (status === ticketStatus.closed) return "بسته";
  return status;
}

export function listLimit(): number {
  return pageSize;
}

export function shown(value: string, fallback: string): string {
  const trimmed = value.trim();
  return trimmed.length === 0 ? fallback : trimmed;
}

function localizeDigits(value: string): string {
  let result = "";
  for (const char of value) {
    const index = "0123456789".indexOf(char);
    const digit = index >= 0 ? persianDigits[index] : undefined;
    result += digit ?? char;
  }
  return result;
}
