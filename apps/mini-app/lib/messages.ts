import { ApiError, errorCode } from "./api";

const byCode: Readonly<Record<string, string>> = {
  outside: "این برنامه از داخل تلگرام باز می‌شود. از دکمهٔ «پنل» در ربات وارد شوید.",
  network: "ارتباط با سرور برقرار نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.",
  aborted: "درخواست لغو شد.",
  rate_limited: "تعداد درخواست‌ها زیاد بود. چند ثانیه بعد دوباره تلاش کنید.",
  response_invalid: "پاسخ سرور قابل خواندن نبود.",
  session_invalid: "نشست ورود معتبر نیست. برنامه را ببندید و دوباره باز کنید.",
  init_data_expired: "اعتبار ورود تلگرام تمام شده است. برنامه را ببندید و دوباره باز کنید.",
  init_data_invalid: "ورود تلگرام تأیید نشد. اگر مدیر هستید، توکن ربات را در سرور بررسی کنید.",
  auth_not_configured: "ورود هنوز روی سرور پیکربندی نشده است.",
  access_expired: "نشست شما تمام شد. دوباره وارد شوید.",
  access_invalid: "نشست شما معتبر نیست. دوباره وارد شوید.",
  refresh_reused: "این نشست جای دیگری استفاده شده بود و برای امنیت بسته شد. دوباره وارد شوید.",
  user_blocked: "این حساب مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.",
  tenant_suspended: "این مجموعه موقتاً غیرفعال است.",
  tenant_mismatch: "این حساب تلگرام به مجموعهٔ دیگری وصل است.",
  shell_forbidden: "این بخش برای حساب شما در دسترس نیست.",
  customer_not_found: "حساب مشتری پیدا نشد.",
  insufficient_funds: "موجودی کیف پول برای این سفارش کافی نیست.",
  order_capacity: "سقف سفارش‌های هم‌زمان پر است. کمی بعد دوباره تلاش کنید.",
  order_not_found: "این سفارش پیدا نشد.",
  invalid_order_transition: "وضعیت این سفارش دیگر اجازهٔ این کار را نمی‌دهد.",
  invalid_settlement_transition: "تسویهٔ این سفارش قبلاً انجام شده است.",
  invalid_quantity: "تعداد شماره‌ها خارج از بازهٔ مجاز این خدمت است.",
  invalid_phone: "هیچ شمارهٔ معتبری در فهرست نیست.",
  capture_exceeds_reserve: "تعداد موفق بیشتر از شماره‌های معتبر سفارش است.",
  service_inactive: "این خدمت فعلاً غیرفعال است.",
  service_not_found: "این خدمت پیدا نشد.",
  payment_not_found: "این رسید پیدا نشد.",
  payment_not_pending: "این رسید قبلاً بررسی شده است.",
  receipt_invalid: "فایل رسید باید عکس (JPG، PNG، WEBP) یا PDF باشد.",
  receipt_too_large: "حجم فایل رسید زیاد است (حداکثر ۱٫۵ مگابایت).",
  receipt_not_found: "فایل این رسید پیدا نشد.",
  payload_too_large: "حجم اطلاعات ارسالی زیاد است.",
  ticket_not_found: "این گفتگو پیدا نشد.",
  ticket_closed: "این گفتگو بسته شده است.",
  record_duplicate: "این مورد قبلاً ثبت شده است.",
  session_duplicate: "این نشست قبلاً اضافه شده است.",
  session_not_found: "این نشست پیدا نشد.",
  cipher_key_invalid: "کلید رمزنگاری نشست‌ها روی سرور تنظیم نشده است.",
  phone_pepper_missing: "پردازش شماره‌ها هنوز روی سرور پیکربندی نشده است.",
  wallet_conflict: "کیف پول هم‌زمان تغییر کرد. دوباره تلاش کنید.",
  invalid_cursor: "صفحه‌بندی فهرست معتبر نبود. فهرست را تازه کنید.",
  dependency_down: "سرویس موقتاً در دسترس نیست. کمی بعد دوباره تلاش کنید.",
  internal_error: "خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کنید.",
  not_found: "پیدا نشد.",
};

const fieldLabels: Readonly<Record<string, string>> = {
  amount: "مبلغ",
  note: "توضیح",
  receiptBase64: "فایل رسید",
  lines: "فهرست شماره‌ها",
  serviceId: "خدمت",
  subject: "موضوع",
  body: "متن پیام",
  code: "کد خدمت",
  name: "نام",
  description: "توضیح",
  unitPrice: "قیمت هر شماره",
  minQuantity: "حداقل تعداد",
  maxQuantity: "حداکثر تعداد",
  reason: "دلیل",
  succeeded: "تعداد موفق",
  cardNumber: "شمارهٔ کارت",
  holder: "نام صاحب کارت",
  bank: "نام بانک",
  sheba: "شمارهٔ شبا",
  host: "آدرس پروکسی",
  port: "پورت",
  username: "نام کاربری",
  password: "رمز",
  label: "برچسب",
  session: "رشتهٔ نشست",
  phoneMask: "شمارهٔ نمایشی",
  direction: "نوع تغییر",
  status: "وضعیت",
};

export function messageFor(error: unknown): string {
  const code = errorCode(error);
  if (code === "request_validation_failed" && error instanceof ApiError) {
    const labels = error.issues
      .map((issue) => fieldLabels[issue.path.split(".")[0] ?? ""])
      .filter((label): label is string => label !== undefined);
    const unique = [...new Set(labels)];
    return unique.length === 0 ? "اطلاعات فرم کامل یا درست نیست." : `مقدار ${unique.join("، ")} درست نیست.`;
  }
  return byCode[code] ?? "درخواست انجام نشد. دوباره تلاش کنید.";
}
