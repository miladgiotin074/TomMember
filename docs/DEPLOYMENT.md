# Deployment

## Server install and update

On Ubuntu or Debian, point the domain's DNS A record at the server, then run this one line as root:

```bash
curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo bash
```

The first run asks for the BotFather token, the domain and the staff Telegram ids. It installs Docker, adds swap on servers with less than 2.5 GB of memory, clones the code into `/opt/tommember`, writes a private `.env` with fresh secrets, builds the images, starts PostgreSQL and Redis, applies migrations, starts the four processes behind Nginx and Caddy (with a real certificate), and checks the backend and the public address. Everything restarts after a reboot.

To skip the questions, pass the answers in the same line:

```bash
curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo env BOT_TOKEN='123456:botfather-token' PUBLIC_HOST='app.example.com' SUPER_ADMIN_TELEGRAM_IDS='111111111' OPERATOR_NAME='My Shop' bash
```

**Updating** is the same command. It pulls the latest `main`, keeps `.env` (a dated backup is written next to it), rebuilds, applies new migrations and restarts what changed. The database, Redis data and receipts live in Docker volumes and are kept.

**Changing a setting** is also the same command with the new value, for example `sudo env SUPER_ADMIN_TELEGRAM_IDS='111,222' OPERATOR_NAME='My Shop' bash` at the end of the line. Settings you do not pass stay as they are. `TG_API_ID` and `TG_API_HASH` work the same way.

Logs:

```bash
cd /opt/tommember && docker compose -f compose.prod.yml -f compose.server.yml logs -f --tail=100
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
