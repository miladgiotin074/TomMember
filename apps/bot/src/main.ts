import { loadBotEnv, loadRepoEnv, ConfigError } from "@tommember/config";
import { collectHealth, healthStatus, serviceName } from "@tommember/shared";
import { startHealthServer } from "@tommember/shared/node";
import { Bot } from "grammy";
import { Redis } from "ioredis";
import { pino } from "pino";

loadRepoEnv(import.meta.url);

async function main(): Promise<void> {
  const env = loadBotEnv(process.env);
  const logger = pino({ level: env.logLevel });
  const redis = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    retryStrategy: () => null,
  });
  let telegramUp = false;
  let stopBot: (() => Promise<void>) | undefined;

  if (env.botEnabled) {
    const token = env.botToken;
    if (token === undefined) {
      throw new ConfigError("BOT_TOKEN is required when BOT_ENABLED is true");
    }
    const bot = new Bot(token);
    if (env.miniAppOrigin !== undefined) {
      const origin = env.miniAppOrigin;
      bot.command("start", async (context) => {
        await context.reply("برای شروع، دکمه زیر را بزنید.", {
          reply_markup: {
            inline_keyboard: [[{ text: "ورود", web_app: { url: origin } }]],
          },
        });
      });
    }
    await bot.api.getMe();
    if (env.miniAppOrigin !== undefined) {
      try {
        await bot.api.setChatMenuButton({
          menu_button: {
            type: "web_app",
            text: "ورود",
            web_app: { url: env.miniAppOrigin },
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.name : "menu_failed";
        logger.error({ message }, "menu button was not set");
      }
    }
    telegramUp = true;
    void bot.start();
    stopBot = async () => {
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

  const shutdown = async () => {
    server.close();
    if (stopBot) {
      await stopBot();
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
