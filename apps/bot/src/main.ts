import { loadBotEnv, loadRepoEnv, ConfigError } from "@tommember/config";
import { collectHealth, queueName, serviceName, telegramNotifyJob } from "@tommember/shared";
import { startHealthServer } from "@tommember/shared/node";
import { Worker } from "bullmq";
import { Bot, type Context } from "grammy";
import type { InlineKeyboardMarkup } from "grammy/types";
import { Redis } from "ioredis";
import { pino } from "pino";
import { deliverNotice, readNoticeJob, type MessageSender } from "./notify.js";

loadRepoEnv(import.meta.url);

const openLabel = "باز کردن پنل";

const helpText = [
  "از داخل پنل می‌توانید:",
  "• فهرست شماره‌ها را بفرستید و سفارش ثبت کنید",
  "• کیف پول را با رسید کارت‌به‌کارت شارژ کنید",
  "• وضعیت سفارش‌ها و رسیدها را دنبال کنید",
  "• با پشتیبانی گفتگو کنید",
  "",
  "هر تغییری در سفارش، رسید یا پاسخ پشتیبانی همین‌جا به شما خبر داده می‌شود.",
].join("\n");

async function main(): Promise<void> {
  const env = loadBotEnv(process.env);
  const logger = pino({ level: env.logLevel });
  const redis = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });
  redis.on("error", (error: Error) => {
    logger.warn({ message: error.name }, "redis connection error");
  });
  let telegramUp = false;
  let stopBot: (() => Promise<void>) | undefined;

  if (env.botEnabled) {
    const token = env.botToken;
    if (token === undefined) {
      throw new ConfigError("BOT_TOKEN is required when BOT_ENABLED is true");
    }
    const bot = new Bot(token);
    const origin = env.miniAppOrigin;
    const openButton = (): InlineKeyboardMarkup | undefined =>
      origin === undefined ? undefined : { inline_keyboard: [[{ text: openLabel, web_app: { url: `${origin}/` } }]] };

    const welcome = async (context: Context) => {
      const name = context.from?.first_name?.trim();
      const greeting = name === undefined || name.length === 0 ? "سلام 👋" : `سلام ${name} 👋`;
      const body =
        origin === undefined
          ? "پنل هنوز راه‌اندازی نشده است. کمی بعد دوباره امتحان کنید."
          : "برای ثبت سفارش، شارژ کیف پول و پیگیری پشتیبانی، پنل را باز کنید.";
      const markup = openButton();
      await context.reply(`${greeting}\n${body}`, markup === undefined ? {} : { reply_markup: markup });
    };

    bot.command("start", welcome);
    bot.command("help", async (context) => {
      const markup = openButton();
      await context.reply(helpText, markup === undefined ? {} : { reply_markup: markup });
    });
    bot.on("message", async (context) => {
      if (context.chat.type !== "private") {
        return;
      }
      await welcome(context);
    });
    bot.catch((error) => {
      logger.error({ message: error.error instanceof Error ? error.error.name : "update_failed" }, "update failed");
    });

    await bot.api.getMe();
    try {
      await bot.api.setMyCommands([
        { command: "start", description: "باز کردن پنل" },
        { command: "help", description: "راهنما" },
      ]);
    } catch (error) {
      logger.warn({ message: error instanceof Error ? error.name : "commands_failed" }, "commands were not set");
    }
    if (origin !== undefined) {
      try {
        await bot.api.setChatMenuButton({
          menu_button: { type: "web_app", text: "پنل", web_app: { url: `${origin}/` } },
        });
      } catch (error) {
        const message = error instanceof Error ? error.name : "menu_failed";
        logger.error({ message }, "menu button was not set");
      }
    }

    const sender: MessageSender = {
      async send(chatId, text, buttonUrl) {
        await bot.api.sendMessage(Number(chatId), text, {
          link_preview_options: { is_disabled: true },
          ...(buttonUrl === null
            ? {}
            : { reply_markup: { inline_keyboard: [[{ text: "مشاهده در پنل", web_app: { url: buttonUrl } }]] } }),
        });
      },
    };

    // Notifications written by the backend arrive here through the outbox.
    const notices = new Worker(
      queueName.telegram,
      async (job) => {
        if (job.name !== telegramNotifyJob) {
          return "ignored";
        }
        return deliverNotice(sender, readNoticeJob(job.data), origin);
      },
      {
        connection: new Redis(env.redisUrl, {
          maxRetriesPerRequest: null,
          retryStrategy: (times) => Math.min(times * 500, 5000),
        }),
        concurrency: 4,
        // Telegram allows about 30 messages a second per bot.
        limiter: { max: 20, duration: 1000 },
      },
    );
    notices.on("failed", (job, error) => {
      logger.warn({ job: job?.id, attempts: job?.attemptsMade, message: error.name }, "notification not sent yet");
    });
    notices.on("error", (error) => {
      logger.warn({ message: error.name }, "notification worker error");
    });

    telegramUp = true;
    void bot.start({
      allowed_updates: ["message"],
      onStart: () => {
        logger.info("bot polling");
      },
    });
    stopBot = async () => {
      await notices.close();
      await bot.stop();
    };
  }

  const server = await startHealthServer(env.port, () =>
    collectHealth(serviceName.bot, [
      {
        name: "redis",
        required: true,
        probe: async () => {
          if (redis.status === "wait") {
            await redis.connect();
          }
          const reply = await redis.ping();
          if (reply !== "PONG") {
            throw new Error("redis_ping_failed");
          }
        },
      },
      ...(env.botEnabled
        ? [
            {
              name: "telegram",
              required: true,
              probe: async () => {
                if (!telegramUp) {
                  throw new Error("telegram_not_ready");
                }
              },
            },
          ]
        : []),
    ]),
  );

  logger.info({ port: env.port, botEnabled: env.botEnabled }, "bot listening");

  let stopping = false;
  const shutdown = async () => {
    if (stopping) {
      return;
    }
    stopping = true;
    server.close();
    if (stopBot) {
      await stopBot().catch(() => undefined);
    }
    redis.disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}

void main();
