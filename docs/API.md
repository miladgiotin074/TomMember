# API

سلامت، ورود مینی‌اپ، پوسته، سفارش، دفترکل، نشست و میز کار روی Backend هستند.

## Backend

| روش | مسیر | نتیجه |
|---|---|---|
| GET | `/health` | ۲۰۰ وقتی PostgreSQL و Redis هر دو بالاهستند، وگرنه ۵۰۳ |
| GET | `/docs` | Swagger |
| POST | `/api/v1/auth/telegram` | بدنه `{ "initData": "..." }` |
| POST | `/api/v1/auth/refresh` | بدنه `{ "refreshToken": "..." }` |
| POST | `/api/v1/auth/logout` | همان بدنه refresh؛ ۲۰۴. اگر همان نشست قبلاً باطل شده باشد هم ۲۰۴ است |
| GET | `/api/v1/me` | هدر `Authorization: Bearer <access>` |
| GET | `/api/v1/shell/:section` | همان هدر. `section` یکی از `home`، `orders`، `wallet`، `customers`، `sessions`، `account` است |
| GET | `/api/v1/desk/:section` | `dashboard`، `payments`، `tickets`، `audit` |
| GET | `/api/v1/sessions?cursor=` | صفحه ۵۰تایی بدون متن رمزشده |
| POST | `/api/v1/sessions` | ذخیره رشته نشست؛ پاسخ فقط شناسه است |
| POST | `/api/v1/proxies` | یک پروکسی فعال برای تنانت |
| GET | `/api/v1/proxies` | بدون رمز ذخیره‌شده |
| POST | `/api/v1/services` | ساخت سرویس توسط کارکنان |
| GET | `/api/v1/services` | سرویس‌های همان تنانت؛ قیمت به صورت رشته |
| POST | `/api/v1/orders` | رزرو سفارش؛ هدر `Idempotency-Key` |
| POST | `/api/v1/orders/:id/settle` | ثبت نتیجه اپراتور |
| POST | `/api/v1/orders/:id/refund` | یک بازگشت برای سفارش |
| POST | `/api/v1/payments` | رسید دستی؛ هدر `Idempotency-Key` |
| POST | `/api/v1/payments/:id/approve` | تأیید یک‌باره رسید |
| POST | `/api/v1/tickets` | تیکت مشتری |
| POST | `/api/v1/tickets/:id/messages` | پیام تیکت |
| GET | `/api/v1/reports/orders.csv` | خروجی CSV کارکنان |
| GET | `/api/v1/notifications/stream` | `text/event-stream` |

پاسخ ورود و تازه‌سازی: `accessToken`، `accessExpiresAt`، `refreshToken`، `refreshExpiresAt`، و `identity` با `userId`، `tenantId`، `tenantSlug`، `tenantName`، `shell` (`customer` یا `staff`)، `displayName` و `username`. پاسخ‌ها `Cache-Control: no-store` دارند. initData و توکن در لاگ نمی‌آیند.

`initData` تا ۱۵ دقیقه بعد از `auth_date` قابل استفاده دوباره است تا بارگذاری مجدد مینی‌اپ نشکند. تکراری بودن یعنی یک شناسه تلگرام نمی‌تواند به تنانت دوم وصل شود. `auth_date` بیش از ۳۰ ثانیه در آینده، امضای خراب، یا توکن ربات نادرست `init_data_invalid` است. قدیمی‌تر از ۱۵ دقیقه `init_data_expired` است.

پاسخ پوسته `lines` و `rows` است و فقط ردیف‌های همان تنانت را دارد. مشتری `wallet` را می‌بیند و `customers` و `sessions` را نه. کارکنان برعکس. فهرست حداکثر ۵۰ مورد اخیر است. پاسخ نشست فقط برچسب، ماسک شماره، وضعیت و زمان را دارد؛ متن رمزشده، nonce و اثرانگشت در این مسیر انتخاب نمی‌شوند.

توکن دسترسی ۱۵ دقیقه و توکن تازه‌سازی ۷ روز عمر دارد. ارائه دوباره توکن تازه‌سازی باطل‌شده، خانواده نشست را باطل می‌کند.

| کد | وضعیت |
|---|---:|
| `request_validation_failed` | ۴۰۰، همراه `issues` |
| `init_data_invalid`، `init_data_expired`، `access_invalid`، `access_expired`، `refresh_invalid`، `refresh_expired`، `refresh_reused` | ۴۰۱ |
| `user_blocked`، `tenant_suspended`، `tenant_mismatch`، `shell_forbidden` | ۴۰۳ |
| `invalid_cursor`، `invalid_quantity`، `invalid_phone`، `invalid_unit_price`، `amount_not_positive`، `cipher_invalid` | ۴۰۰ |
| `order_capacity`، `insufficient_funds`، `wallet_conflict`، `session_duplicate`، `invalid_order_transition`، `invalid_settlement_transition`، `capture_exceeds_reserve` | ۴۰۹ |
| `service_not_found`، `order_not_found`، `payment_not_found`، `ticket_not_found` | ۴۰۴ |
| `auth_not_configured`، `cipher_key_invalid`، `dependency_down` | ۵۰۳ |
| `internal_error` | ۵۰۰، بدون متن داخلی |

بدنه خطا `{ "code": "..." }` است. خطای اعتبارسنجی فیلدها را هم دارد. `HttpException` سلامت همان بدنه گزارش را برمی‌گرداند.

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

CORS فقط مبدأ `MINI_APP_ORIGIN` را می‌پذیرد. هدرهای مجاز: `Authorization`، `Content-Type`، `Idempotency-Key`.

## بقیه فرآیندها

| فرآیند | مسیر |
|---|---|
| workers | `GET /health` |
| bot | `GET /health` |
| mini-app | `GET /api/health` |

سلامت بات Redis را ضروری می‌داند. تلگرام فقط وقتی `BOT_ENABLED=true` باشد بررسی می‌شود.

## قراردادهای فاز بعد

کلید یکتا ۸ تا ۱۲۸ نویسه از حروف، عدد، `_` و `-` است و برای سفارش و پرداخت در هدر `Idempotency-Key` می‌آید. صفحه پیش‌فرض ۵۰ است. کرسر نشست `createdAt|id` است و تکرار همان کلید سند تازه‌ای نمی‌سازد.
