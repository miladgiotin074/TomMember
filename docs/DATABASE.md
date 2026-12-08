# Database

PostgreSQL 16 و Prisma 7. طرح در `packages/database/prisma/schema.prisma` است. قیود اضافه در `packages/database/prisma/integrity.sql` نوشته شده‌اند و داخل مهاجرت `20261208140000_init` اعمال می‌شوند.

شناسه‌ها UUID هستند، به‌جز `audit_logs.id` که bigserial است و شناسه تلگرام که bigint است. پول `bigint` به تومان است. زمان‌ها `timestamptz` و به UTC ذخیره می‌شوند.

## گروه‌ها

- هویت: `tenants`, `users`, `customers`, `auth_sessions`
- دسترسی: `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permission_overrides`
- نشست تلگرام: `telegram_sessions`, `session_groups`, `telegram_session_events`
- شبکه و یکپارچه‌سازی: `proxy_configs`, `api_keys`, `api_key_permissions`, `api_request_logs`
- کاتالوگ و سفارش: `services`, `service_price_history`, `orders`, `order_items`, `order_events`, `order_progress`, `suppression_entries`
- مالی: `wallets`, `ledger_transactions`, `ledger_postings`, `payment_requests`, `payment_receipts`, `refunds`
- ارتباط و عملیات: `tickets`, `ticket_messages`, `notifications`, `outbox`, `workers`, `audit_logs`, `system_settings`, `idempotency_records`

## جداسازی تنانت

`users`, `customers`, `services`, `orders`, `wallets`, `session_groups` و `ledger_transactions` کلید یکتای `(tenant_id, id)` دارند. قیود خارجی مرکب در `integrity.sql` مانع ارجاع یک ردیف به والدِ تنانت دیگر می‌شوند. برای مثال سفارش نمی‌تواند مشتری یا سرویس تنانت دیگری را نشانه بگیرد.

نقش سراسری `tenant_id` تهی دارد. یکتایی کد نقش و کلید تنظیمات با ایندکس جزئی اعمال می‌شود، چون یکتایی معمولی PostgreSQL مقدار NULL را تکراری نمی‌داند.

## داده حساس

`telegram_sessions.ciphertext` رشته نشست است و فهرست‌ها نباید آن را انتخاب کنند. اثرانگشت برای تشخیص تکرار است و ایندکس یکتای جزئی فقط ردیف‌های حذف‌نشده را می‌پوشاند. شماره خام جدول ندارد. `order_items` هش و ماسک را نگه می‌دارد.

موجودی کیف پول بدون سند مثبت و متعادل قابل تغییر نیست: مبلغ سند و ثبت دفترکل باید مثبت باشد و موجودی‌ها نامنفی. وضعیت سفارش و تسویه به مقدارهای تأییدشده محدود است.

`audit_logs` به کاربر کلید خارجی ندارد تا سابقه بعد از حذف منطقی کاربر بماند. شناسه عامل روی سند مالی هم همین نقش را دارد.

## ایندکس فهرست‌ها

فهرست‌های پوسته با کرسر `createdAt|id` و ترتیب نزولی خوانده می‌شوند و ایندکس مرکب همان ترتیب را دارند:

- `(tenant_id, created_at DESC, id DESC)` روی `customers`، `orders` و `payment_requests`
- `(tenant_id, updated_at DESC, id DESC)` روی `tickets`
- `(customer_id, created_at DESC)` روی `payment_requests` و `(customer_id, updated_at DESC)` روی `tickets` برای فهرست خود مشتری
- `(tenant_id, type, created_at)` روی `ledger_transactions` برای جمع کسر، بازگشت و شارژ امروز در خانه کارکنان
- `notifications_unread_idx` ایندکس جزئی `user_id` برای اعلان‌های خوانده‌نشده که در هر pulse شمرده می‌شوند

## مهاجرت

دو مهاجرت هست. `20261208140000_init` جدول‌ها و قیود را می‌سازد. `20261208180000_staff_workspace` ایندکس‌های بالا را می‌سازد و ردیف‌هایی را که نسخه‌های قبل برای کارکنان در تنانت سیستم نوشته بودند به تنانت اپراتور می‌برد:

- سرویس بدون سفارش جابه‌جا می‌شود. اگر کد آن در تنانت اپراتور هست، پسوند می‌گیرد. سرویسی که سفارش دارد سر جایش می‌ماند.
- گروه نشست و نشست تلگرام جابه‌جا می‌شوند. نشستی که در هر دو تنانت هست، در تنانت سیستم حذف منطقی می‌شود.
- پروکسی جابه‌جا می‌شود. اگر تنانت اپراتور پروکسی فعال دارد، پروکسی منتقل‌شده غیرفعال می‌شود.

این مهاجرت slugهای پیش‌فرض `system` و `operator` را می‌خواند. اگر `OPERATOR_TENANT_SLUG` یا `SYSTEM_TENANT_SLUG` را عوض کرده‌اید، همان دستورها را با slug خودتان اجرا کنید. روی دیتابیس تازه که هنوز تنانتی ندارد کاری نمی‌کند.

```powershell
pnpm db:deploy
```

`pnpm db:migrate` برای ساخت مهاجرت جدید در توسعه است. تولید کلاینت جدا است، چون Prisma 7 بعد از مهاجرت خودش generate نمی‌کند:

```powershell
pnpm db:generate
```
