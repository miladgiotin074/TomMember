# Development

توسعه روی ویندوز ۱۱ با Node.js 24 است. مسیر اصلی دیتابیس PostgreSQL 16 و Redis 7 داخل Docker Compose است تا با استقرار اوبونتو یکی باشد.

## راه‌اندازی

```powershell
copy .env.example .env
docker compose up -d
pnpm install
pnpm db:deploy
pnpm db:generate
pnpm build
```

مهاجرت `20261208140000_init` قیود `prisma/integrity.sql` را در انتهای خودش دارد. آن فایل را جداگانه اجرا نکنید؛ تکرارش با خطای «already exists» متوقف می‌شود. مهاجرت اعمال‌شده منبع حقیقت است.

رمز `tommember` فقط برای محیط محلی است و در تولید استفاده نمی‌شود.

اگر Docker روی ماشین توسعه نصب نیست، PostgreSQL 16 را با این اسکریپت بالا بیاورید. فرآیند تا وقتی ترمینال باز است زنده می‌ماند و داده را در `data/pg` با کدگذاری UTF-8 نگه می‌دارد:

```powershell
node infrastructure/scripts/start-embedded-postgres.mjs
```

BullMQ به Redis نسخه ۵ یا جدیدتر نیاز دارد. تصویر Compose نسخه ۷ است. اگر پورت ۶۳۷۹ را Redis ۳ اشغال کرده، یک Redis ۷ یا جدیدتر را روی پورت دیگر اجرا کنید و `REDIS_URL` را به همان پورت بگذارید.

## فرآیندها

هر فرمان را در یک ترمینال جدا اجرا کنید:

```powershell
pnpm --filter @tommember/backend dev
pnpm --filter @tommember/workers dev
pnpm --filter @tommember/bot dev
pnpm --filter @tommember/mini-app dev
```

`pnpm health:check` هر چهار سلامت را می‌خواند.

## متغیرها

فایل نمونه `.env.example` است. اعتبارسنجی در `@tommember/config` انجام می‌شود و فرآیند بدون مقدار الزامی بالا نمی‌آید.

`AUTH_TOKEN_SECRET` برای Backend الزامی و حداقل ۳۲ نویسه است. مقدار نمونه فقط برای توسعه محلی است.

`BOT_TOKEN` برای ورود مینی‌اپ لازم است، حتی وقتی `BOT_ENABLED=false` بات را از Bot API جدا کرده است. بدون توکن واقعی، سلامت بالا می‌آید ولی ورود `auth_not_configured` برمی‌گرداند.

`SUPER_ADMIN_TELEGRAM_IDS` شناسه‌های تلگرام تنانت سیستم است. بقیه کاربران به تنانت اپراتور می‌روند. `NEXT_PUBLIC_BACKEND_URL` آدرس Backend برای مینی‌اپ است و پیش‌فرض آن `http://127.0.0.1:4000` است.

`SESSION_CIPHER_KEY` حداقل ۳۲ نویسه و `PHONE_PEPPER` حداقل ۱۶ نویسه است. اگر خالی باشند، سلامت فرآیند بالا می‌آید ولی ساخت نشست و سفارش `cipher_key_invalid` می‌دهد. `TG_API_ID` و `TG_API_HASH` فقط برای سلامت واقعی MTProto لازم‌اند.

`PROXY_HOST` و `PROXY_PORT` نمونه محلی SOCKS5 هستند. پروکسی فعال هر تنانت در جدول `proxy_configs` است، نه در این دو متغیر.

## آزمون

```powershell
pnpm test
pnpm typecheck
```

قواعد سفارش، دفترکل، شماره، رمز، ظرفیت، صفحه‌بندی پنجاه‌هزار ردیف در حافظه، initData، توکن نشست، محیط و پروکسی تست واحد دارند. زمان‌سنجی دیتابیس با `RUN_KEYSET_BENCH=1 node infrastructure/scripts/keyset-page.mjs` است و در این مخزن اجرا نشده است.

## نکته ویندوز

`corepack enable` اگر روی `Program Files` مجوز نسازد، pnpm را در پروفایل کاربر نصب کنید و پوشه `pnpm.cmd` را به `PATH` اضافه کنید. Turbo برای `pnpm test` همان باینری را از `PATH` پیدا می‌کند. مخزن فیلد `packageManager` را روی pnpm 10.28.0 گذاشته است.
