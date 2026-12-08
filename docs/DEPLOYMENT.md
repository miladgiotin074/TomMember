# Deployment

## Server install

On Ubuntu or Debian, point a domain at the server, then run:

```bash
curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo env BOT_TOKEN='123456:botfather-token' PUBLIC_HOST='app.example.com' bash
```

The script installs Docker, writes a private `.env`, starts PostgreSQL, Redis, the four processes, Nginx, and Caddy with a real certificate, then applies migrations. Docker is enabled on boot. A second run keeps the existing production `.env`. If the prompt returns right after the migration message, continue from the copy already on the server:

```bash
cd /opt/tommember
export BOT_TOKEN="$(grep '^BOT_TOKEN=' .env | cut -d= -f2-)"
export PUBLIC_HOST="$(grep '^PUBLIC_HOST=' .env | cut -d= -f2-)"
bash infrastructure/scripts/install-server.sh
```

Optional settings go in the same `env` list as `BOT_TOKEN`: `SUPER_ADMIN_TELEGRAM_IDS` (comma-separated Telegram ids of the staff), `OPERATOR_NAME` (the shop name customers see in the Mini App, `TomMember` by default), and `TG_API_ID` with `TG_API_HASH`. To change one later, edit `/opt/tommember/.env` and recreate the backend:

```bash
cd /opt/tommember
docker compose -f compose.prod.yml -f compose.server.yml --env-file .env up -d --force-recreate backend
```

استقرار هدف اوبونتو با Docker است. `compose.prod.yml` چهار فرآیند، PostgreSQL، Redis و Nginx را تعریف می‌کند. فایل `compose.server.yml` گواهی TLS را با Caddy جلوی Nginx می‌گذارد.

## متغیرهای تولید

`POSTGRES_USER` و `POSTGRES_PASSWORD` در Compose تولید اجباری هستند و مقدار پیش‌فرض ندارند. `DATABASE_URL` باید به سرویس `postgres` داخل شبکه Compose اشاره کند، نه به `127.0.0.1`، مگر اینکه فرآیند بیرون از شبکه داکر اجرا شود.

تصویرها از `infrastructure/docker/` ساخته می‌شوند. زمینه ساخت ریشه مخزن است. مینی‌اپ با `next start` اجرا می‌شود. `NEXT_PUBLIC_BACKEND_URL` هنگام ساخت تصویر داخل کد مرورگر نشانده می‌شود، پس بعد از تغییر آن تصویر `mini-app` را دوباره بسازید.

```bash
docker compose -f compose.prod.yml build
docker compose -f compose.prod.yml up -d
```

بعد از بالا آمدن دیتابیس:

```bash
docker compose -f compose.prod.yml exec backend pnpm --filter @tommember/database migrate:deploy
```

مهاجرت اولیه همین قیود را دارد و اجرای جداگانه `integrity.sql` لازم نیست. مهاجرت `20261208180000_staff_workspace` داده‌ای را که کارکنان در نسخه‌های قبل در تنانت سیستم ساخته بودند به تنانت اپراتور می‌برد. اگر `OPERATOR_TENANT_SLUG` یا `SYSTEM_TENANT_SLUG` را عوض کرده‌اید، پیش از آن `docs/DATABASE.md` را بخوانید.

## Nginx

`infrastructure/nginx/tommember.conf` روی پورت ۸۰ پروکسی می‌کند و Compose همین فایل را نصب می‌کند. برای TLS، به‌جای آن `infrastructure/nginx/tommember.tls.conf` را نصب کنید، پورت ۴۴۳ را منتشر کنید، و گواهی را در `/etc/tommember/tls/fullchain.pem` و کلید را در `/etc/tommember/tls/privkey.pem` بگذارید. این فایل‌ها داخل مخزن نیستند. `/api/health` به Mini App و بقیه `/api/` به Backend می‌رود. Nginx به هر دو اتصال keepalive نگه می‌دارد و نشانی و scheme کاربر را با `X-Real-IP`، `X-Forwarded-For` و `X-Forwarded-Proto` می‌فرستد؛ Backend فقط به پروکسی‌های شبکه خصوصی اعتماد می‌کند. بدنه درخواست حداکثر ۸ مگابایت است. جریان اعلان بافر و کش Nginx را خاموش می‌کند و تا یک ساعت باز می‌ماند. Backend هر جریان را بعد از ۱۰ دقیقه می‌بندد و مینی‌اپ خودش دوباره وصل می‌شود.

## پشتیبان

روی میزبان اوبونتو:

```bash
DATABASE_URL="postgresql://..." BACKUP_DIR=/var/backups/tommember ./infrastructure/scripts/backup-postgres.sh
DATABASE_URL="postgresql://..." ./infrastructure/scripts/restore-postgres.sh /var/backups/tommember/tommember-STAMP.dump --confirm
```

فایل dump را جدا از `SESSION_CIPHER_KEY` نگه دارید. اسکریپت بازیابی بدون `--confirm` اجرا نمی‌شود. این بازیابی در این مرحله اجرا نشده است.

## مانیتورینگ

هر فرآیند مسیر سلامت دارد. متریک Prometheus و هشدار در فاز ۱۰ به همین مسیرها اضافه می‌شود.
