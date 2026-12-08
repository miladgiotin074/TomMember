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

استقرار هدف اوبونتو با Docker است. `compose.prod.yml` چهار فرآیند، PostgreSQL، Redis و Nginx را تعریف می‌کند. فایل `compose.server.yml` گواهی TLS را با Caddy جلوی Nginx می‌گذارد.

## متغیرهای تولید

`POSTGRES_USER` و `POSTGRES_PASSWORD` در Compose تولید اجباری هستند و مقدار پیش‌فرض ندارند. `DATABASE_URL` باید به سرویس `postgres` داخل شبکه Compose اشاره کند، نه به `127.0.0.1`، مگر اینکه فرآیند بیرون از شبکه داکر اجرا شود.

تصویرها از `infrastructure/docker/` ساخته می‌شوند. زمینه ساخت ریشه مخزن است.

```bash
docker compose -f compose.prod.yml build
docker compose -f compose.prod.yml up -d
```

بعد از بالا آمدن دیتابیس:

```bash
docker compose -f compose.prod.yml exec backend pnpm --filter @tommember/database migrate:deploy
```

مهاجرت اولیه همین قیود را دارد و اجرای جداگانه `integrity.sql` لازم نیست.

## Nginx

`infrastructure/nginx/tommember.conf` روی پورت ۸۰ پروکسی می‌کند و Compose همین فایل را نصب می‌کند. برای TLS، به‌جای آن `infrastructure/nginx/tommember.tls.conf` را نصب کنید، پورت ۴۴۳ را منتشر کنید، و گواهی را در `/etc/tommember/tls/fullchain.pem` و کلید را در `/etc/tommember/tls/privkey.pem` بگذارید. این فایل‌ها داخل مخزن نیستند. `/api/health` به Mini App و بقیه `/api/` به Backend می‌رود. جریان اعلان بافر Nginx را خاموش می‌کند.

## پشتیبان

روی میزبان اوبونتو:

```bash
DATABASE_URL="postgresql://..." BACKUP_DIR=/var/backups/tommember ./infrastructure/scripts/backup-postgres.sh
DATABASE_URL="postgresql://..." ./infrastructure/scripts/restore-postgres.sh /var/backups/tommember/tommember-STAMP.dump --confirm
```

فایل dump را جدا از `SESSION_CIPHER_KEY` نگه دارید. اسکریپت بازیابی بدون `--confirm` اجرا نمی‌شود. این بازیابی در این مرحله اجرا نشده است.

## مانیتورینگ

هر فرآیند مسیر سلامت دارد. متریک Prometheus و هشدار در فاز ۱۰ به همین مسیرها اضافه می‌شود.
