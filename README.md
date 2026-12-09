# TomMember

پلتفرم چندمستأجری مدیریت سرویس تلگرام. کد فازهای ۲ تا ۱۰ در مخزن است: ورود، پوسته، نشست رمزشده، سفارش با رزرو، دفترکل دستی، میز کار، صفحه‌بندی، و پیکربندی Nginx.

مینی‌اپ دو چهره دارد. مشتری سفارش را با پیش‌فاکتور زنده ثبت می‌کند، کیف پول را با رسید بانکی شارژ می‌کند و تیکت پشتیبانی می‌فرستد. کارکنان رسید را تأیید یا رد می‌کنند، نتیجه سفارش را ثبت می‌کنند، به تیکت جواب می‌دهند و سرویس، مشتری، نشست و کارت مقصد را مدیریت می‌کنند. هر تغییر چند ثانیه بعد در مینی‌اپ طرف مقابل دیده می‌شود و اگر بات فعال باشد در تلگرام هم اعلان می‌شود.

معماری تأییدشده در `docs/ARCHITECTURE.md` است. تکمیل سفارش را اپراتور ثبت می‌کند. فرآیندها تا وقتی خودتان آن‌ها را اجرا کنید پایین می‌مانند.

## فرآیندها

| فرآیند | پورت محلی | سلامت |
|---|---:|---|
| mini-app | 3000 | `GET /api/health` |
| backend | 4000 | `GET /health` |
| workers | 4001 | `GET /health` |
| bot | 4002 | `GET /health` |

## نصب و به‌روزرسانی روی سرور

روی اوبونتو یا دبیان، بعد از اینکه دامنه را به سرور وصل کردید، با کاربر root فقط همین یک خط را بزنید. اجرای اول توکن ربات، دامنه و شناسه تلگرام کارکنان را می‌پرسد. اجرای دوباره همین خط کد تازه را می‌گیرد و همه چیز را به‌روز می‌کند:

```bash
curl -fsSL https://raw.githubusercontent.com/miladgiotin074/TomMember/main/infrastructure/scripts/install-server.sh | sudo bash
```

جزئیات در `docs/DEPLOYMENT.md` است.

## پیش‌نیاز

- Node.js 24
- pnpm 10.28
- Docker، برای PostgreSQL 16 و Redis 7

برنامه‌ها با Node اجرا می‌شوند. PostgreSQL و Redis در Compose هستند. اگر Docker نصب نباشد، Redis روی پورت ۶۳۷۹ و `node infrastructure/scripts/start-embedded-postgres.mjs` همان نقش را برای توسعه محلی دارند. جزئیات در `docs/DEVELOPMENT.md` است.

## اجرا

```powershell
copy .env.example .env
docker compose up -d
pnpm install
pnpm db:deploy
pnpm db:generate
pnpm build
pnpm --filter @tommember/backend start
pnpm --filter @tommember/workers start
pnpm --filter @tommember/bot start
pnpm --filter @tommember/mini-app start
pnpm health:check
```

`BOT_ENABLED=false` است تا بات بدون توکن واقعی بالا بیاید. اتصال MTProto در این فاز باز نمی‌شود.

## آزمون

```powershell
pnpm test
pnpm typecheck
```

جزئیات توسعه، استقرار و مدل داده در پوشه `docs/` است.
