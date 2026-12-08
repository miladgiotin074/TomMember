# API

Backend همه داده مینی‌اپ را سرو می‌کند: ورود، پوسته، کاتالوگ، سفارش، کیف پول و رسید، پشتیبانی، اعلان، مشتری، نشست و گزارش. Swagger روی `/docs` است.

همه مسیرهای `/api/v1` به‌جز ورود و تازه‌سازی هدر `Authorization: Bearer <access>` می‌خواهند. ستون «کاربر» می‌گوید کدام پوسته مسیر را صدا می‌زند. پوسته دیگر `shell_forbidden` می‌گیرد. کارکنان در تنانت سیستم وارد می‌شوند ولی روی داده تنانت اپراتور کار می‌کنند. همه پاسخ‌ها `Cache-Control: no-store` دارند.

## ورود و پوسته

| روش | مسیر | کاربر | بدنه و نتیجه |
|---|---|---|---|
| GET | `/health` | همه | ۲۰۰ وقتی PostgreSQL و Redis هر دو بالا هستند، وگرنه ۵۰۳ |
| POST | `/api/v1/auth/telegram` | همه | `{ "initData": "..." }` |
| POST | `/api/v1/auth/refresh` | همه | `{ "refreshToken": "..." }` |
| POST | `/api/v1/auth/logout` | همه | همان بدنه refresh؛ ۲۰۴، حتی اگر نشست قبلاً باطل شده باشد |
| GET | `/api/v1/me` | همه | هویت همان نشست |
| GET | `/api/v1/shell/:section` | همه | یک بخش پوسته؛ `?filter=` و `?cursor=` فهرست را صفحه می‌کنند |

پاسخ ورود و تازه‌سازی: `accessToken`، `accessExpiresAt`، `refreshToken`، `refreshExpiresAt`، و `identity` با `userId`، `tenantId`، `tenantSlug`، `tenantName`، `shell` (`customer` یا `staff`)، `displayName` و `username`. initData و توکن در لاگ نمی‌آیند. `tenantName` مشتری همان `OPERATOR_NAME` است و در سربرگ مینی‌اپ دیده می‌شود.

`initData` تا ۱۵ دقیقه بعد از `auth_date` قابل استفاده دوباره است تا بارگذاری مجدد مینی‌اپ نشکند. `auth_date` بیش از ۳۰ ثانیه در آینده، امضای خراب یا توکن ربات نادرست `init_data_invalid` است. قدیمی‌تر از ۱۵ دقیقه `init_data_expired` است.

توکن دسترسی ۱۵ دقیقه و توکن تازه‌سازی ۷ روز عمر دارد. ارائه دوباره توکن تازه‌سازی باطل‌شده، خانواده نشست را باطل می‌کند.

بخش‌های پوسته مشتری: `home`، `orders`، `wallet`، `payments`، `tickets`، `account`. بخش‌های کارکنان: `home`، `orders`، `payments`، `tickets`، `customers`، `services`، `sessions`، `audit`، `account`. پاسخ `section`، `title`، `lines`، `rows`، `filters`، `filter` و `next` است. `next` کرسر صفحه بعد است و در آخرین صفحه `null` می‌شود. فیلترها: `active`، `done`، `all`، `pending`، `open`، `closed`، `blocked`؛ هر بخش فقط فیلترهای خودش را در `filters` برمی‌گرداند. هر ردیف فقط از تنانت همان نشست است.

## کاتالوگ و سفارش

| روش | مسیر | کاربر | بدنه و نتیجه |
|---|---|---|---|
| GET | `/api/v1/services` | همه | مشتری فقط سرویس فعال را می‌بیند. قیمت رشته است |
| POST | `/api/v1/services` | کارکنان | `code`، `name`، `description`، `unitPrice`، `minQuantity`، `maxQuantity` |
| POST | `/api/v1/services/:id` | کارکنان | هر زیرمجموعه‌ای از `name`، `description`، `unitPrice`، `minQuantity`، `maxQuantity`، `active` |
| POST | `/api/v1/orders/quote` | مشتری | `{ "serviceId", "lines": [...] }`؛ شمارش خط معتبر، تکراری و نامعتبر و قیمت، بدون ثبت |
| POST | `/api/v1/orders` | مشتری | همان بدنه؛ هدر `Idempotency-Key`؛ مبلغ از کیف پول رزرو می‌شود |
| GET | `/api/v1/orders/:id` | همه | خط‌های ماسک‌شده، گردش پول و تاریخچه |
| POST | `/api/v1/orders/:id/settle` | کارکنان | `{ "succeeded": n }`؛ سهم انجام‌شده کسر و بقیه آزاد می‌شود |
| POST | `/api/v1/orders/:id/cancel` | همه | `{ "reason"? }`؛ مشتری فقط سفارشی را که هنوز شروع نشده لغو می‌کند |
| POST | `/api/v1/orders/:id/refund` | کارکنان | `{ "reason" }`؛ یک بار، بعد از کسر |

هر سفارش ۱ تا ۲۰۰۰ خط دارد. خط‌ها شماره تلفن هستند و فقط هش و ماسک ذخیره می‌شود.

## کیف پول و رسید

| روش | مسیر | کاربر | بدنه و نتیجه |
|---|---|---|---|
| GET | `/api/v1/settings/payment` | همه | کارت یا حسابی که مشتری به آن واریز می‌کند |
| POST | `/api/v1/settings/payment` | کارکنان | `cardNumber`، `holder`، `bank`، `sheba`، `note` |
| POST | `/api/v1/payments` | مشتری | `amount`، `note`، `receiptBase64`؛ هدر `Idempotency-Key` |
| GET | `/api/v1/payments/:id` | همه | جزئیات درخواست شارژ |
| GET | `/api/v1/payments/:id/receipt` | همه | فایل رسید؛ نوع از خود بایت‌ها خوانده می‌شود |
| POST | `/api/v1/payments/:id/approve` | کارکنان | تأیید یک‌باره و شارژ کیف پول |
| POST | `/api/v1/payments/:id/reject` | کارکنان | `{ "note" }`؛ دلیل رد برای مشتری فرستاده می‌شود |
| GET | `/api/v1/customers/:id` | کارکنان | پرونده، موجودی و سفارش‌های اخیر مشتری |
| POST | `/api/v1/customers/:id/adjust` | کارکنان | `direction` (`credit` یا `debit`)، `amount`، `reason`؛ هدر `Idempotency-Key` |
| POST | `/api/v1/customers/:id/status` | کارکنان | `status` (`active` یا `blocked`)، `reason` |

مبلغ‌ها رشته تومان صحیح و مثبت هستند. رقم فارسی و جداکننده هزارگان پذیرفته می‌شود. رسید JPEG، PNG، WebP یا PDF تا ۱٫۵ مگابایت است. مینی‌اپ عکس را پیش از ارسال کوچک می‌کند. پاسخ فایل رسید `Content-Security-Policy: sandbox` و `X-Content-Type-Options: nosniff` دارد.

## پشتیبانی و اعلان

| روش | مسیر | کاربر | بدنه و نتیجه |
|---|---|---|---|
| POST | `/api/v1/tickets` | مشتری | `{ "subject", "body" }` |
| GET | `/api/v1/tickets/:id` | همه | تیکت با گفتگو |
| POST | `/api/v1/tickets/:id/messages` | همه | `{ "body" }`، حداکثر ۴۰۰۰ نویسه |
| POST | `/api/v1/tickets/:id/close` | همه | بستن تیکت |
| GET | `/api/v1/notifications` | همه | اعلان‌های اخیر و `unread` |
| POST | `/api/v1/notifications/read` | همه | همه اعلان‌ها خوانده می‌شوند |
| GET | `/api/v1/notifications/stream` | همه | `text/event-stream` |

جریان اعلان هر ۵ ثانیه وضعیت را می‌سنجد و فقط وقتی چیزی عوض شده باشد رویداد `pulse` می‌فرستد: `unread`، `latest` (آخرین اعلان با `target` برای باز کردن صفحه‌اش) و `badges`. نشان کارکنان `payments`، `tickets` و `orders` است و نشان مشتری `tickets`. هر ۲۵ ثانیه یک `: ping` می‌آید و اتصال بعد از ۱۰ دقیقه بسته می‌شود. کلاینت با `retry: 4000` دوباره وصل می‌شود. مینی‌اپ جریان را با `fetch` و هدر `Authorization` می‌خواند.

## نشست، پروکسی و گزارش

| روش | مسیر | کاربر | بدنه و نتیجه |
|---|---|---|---|
| GET | `/api/v1/sessions?cursor=` | کارکنان | صفحه ۵۰تایی بدون متن رمزشده |
| POST | `/api/v1/sessions` | کارکنان | `label`، `session`، `phoneMask`؛ پاسخ فقط شناسه است |
| POST | `/api/v1/sessions/:id/delete` | کارکنان | کنار گذاشتن نشست |
| GET | `/api/v1/proxies` | کارکنان | بدون رمز ذخیره‌شده |
| POST | `/api/v1/proxies` | کارکنان | `host`، `port`، `username`، `password`؛ پروکسی فعال تنانت می‌شود |
| GET | `/api/v1/reports/orders.csv` | کارکنان | خروجی CSV سفارش‌های اخیر |

پاسخ نشست فقط برچسب، ماسک شماره، وضعیت و زمان را دارد. متن رمزشده، nonce و اثرانگشت در این مسیر انتخاب نمی‌شوند.

## محدودیت نرخ

شمارنده در Redis است و برای کاربر واردشده با شناسه کاربر، وگرنه با نشانی IP کلید می‌خورد. اگر Redis در دسترس نباشد درخواست رد نمی‌شود. عبور از سقف `rate_limited` با وضعیت ۴۲۹ است.

| قاعده | مسیرها | سقف در دقیقه |
|---|---|---:|
| `auth-login` | ورود | ۳۰ |
| `auth-refresh` | تازه‌سازی و خروج | ۶۰ |
| `order-quote` | پیش‌فاکتور | ۹۰ |
| `order-create` | ثبت سفارش | ۲۰ |
| `order-cancel` | لغو سفارش | ۳۰ |
| `payment-create` | ارسال رسید | ۱۰ |
| `ticket-open` | تیکت تازه | ۱۰ |
| `ticket-message` | پیام و بستن تیکت | ۳۰ |
| `staff-write` | هر تغییر کارکنان | ۱۲۰ |

## خطا

بدنه خطا `{ "code": "..." }` است. خطای اعتبارسنجی `issues` را هم دارد تا مینی‌اپ فیلد اشتباه را نشان دهد.

| کد | وضعیت |
|---|---:|
| `request_validation_failed` | ۴۰۰، همراه `issues` |
| `request_invalid`، `invalid_cursor`، `invalid_quantity`، `invalid_phone`، `invalid_unit_price`، `amount_not_positive`، `pepper_too_short`، `cipher_invalid`، `receipt_invalid` | ۴۰۰ |
| `init_data_invalid`، `init_data_expired`، `access_invalid`، `access_expired`، `refresh_invalid`، `refresh_expired`، `refresh_reused`، `auth_secret_invalid` | ۴۰۱ |
| `user_blocked`، `tenant_suspended`، `tenant_mismatch`، `shell_forbidden` | ۴۰۳ |
| `not_found`، `service_not_found`، `order_not_found`، `payment_not_found`، `ticket_not_found`، `customer_not_found`، `session_not_found`، `receipt_not_found` | ۴۰۴ |
| `order_capacity`، `insufficient_funds`، `wallet_conflict`، `session_duplicate`، `record_duplicate`، `invalid_order_transition`، `invalid_settlement_transition`، `capture_exceeds_reserve`، `payment_not_pending`، `ticket_closed`، `service_inactive` | ۴۰۹ |
| `receipt_too_large`، `payload_too_large` | ۴۱۳ |
| `rate_limited` | ۴۲۹ |
| `auth_not_configured`، `cipher_key_invalid`، `phone_pepper_missing`، `dependency_down` | ۵۰۳ |
| `internal_error` | ۵۰۰، بدون متن داخلی |

`phone_pepper_missing` یعنی `PHONE_PEPPER` روی سرور تنظیم نشده است. تا آن وقت پیش‌فاکتور و ثبت سفارش کار نمی‌کنند، چون هش شماره‌ها به آن نیاز دارد. سقف بدنه JSON چهار مگابایت است.

بدنه سلامت:

```json
{
  "service": "backend",
  "status": "ok",
  "checkedAt": "2026-12-08T00:00:00.000Z",
  "dependencies": [
    { "name": "postgres", "state": "up", "latencyMs": 4 },
    { "name": "redis", "state": "up", "latencyMs": 2 }
  ]
}
```

`status` یکی از `ok`، `degraded` و `down` است. وابستگی ضروریِ خراب، وضعیت را `down` می‌کند. متن خطای داخلی در پاسخ نمی‌آید.

CORS فقط مبدأ `MINI_APP_ORIGIN` را می‌پذیرد. هدرهای مجاز: `Authorization`، `Content-Type`، `Idempotency-Key`. هدر `Content-Disposition` برای دانلود گزارش در دسترس کلاینت است.

## بقیه فرآیندها

| فرآیند | مسیر |
|---|---|
| workers | `GET /health` |
| bot | `GET /health` |
| mini-app | `GET /api/health` |

سلامت بات Redis را ضروری می‌داند. تلگرام فقط وقتی `BOT_ENABLED=true` باشد بررسی می‌شود.

## قراردادها

کلید یکتا ۸ تا ۱۲۸ نویسه از حروف، عدد، `_` و `-` است و برای سفارش، رسید و اصلاح موجودی در هدر `Idempotency-Key` می‌آید. تکرار همان کلید سند تازه‌ای نمی‌سازد و شناسه همان سند قبلی را با `replay: true` برمی‌گرداند. صفحه پیش‌فرض ۵۰ است. کرسر فهرست‌ها زمان ISO و شناسه با `|` بین آن‌ها است (`createdAt|id`) و کلاینت آن را همان‌طور که در `next` آمده برمی‌گرداند.
