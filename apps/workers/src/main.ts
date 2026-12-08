import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { loadRepoEnv, loadWorkerEnv } from "@tommember/config";
import { createPrismaClient } from "@tommember/database";
import { collectHealth, queueName, serviceName, workerRunStatus } from "@tommember/shared";
import { startHealthServer } from "@tommember/shared/node";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { publishOutbox, serial } from "./outbox.js";
import { checkDueSessions } from "./session-health.js";

loadRepoEnv(import.meta.url);

async function main(): Promise<void> {
  const env = loadWorkerEnv(process.env);
  const logger = pino({
    level: env.logLevel,
    redact: ["databaseUrl", "redisUrl", "sessionCipherKey", "telegramApiHash", "session", "apiHash"],
  });
  const workerId = `${hostname()}:${process.pid}:${randomUUID()}`;
  const startedAt = new Date();
  const prisma = createPrismaClient(env.databaseUrl);
  const redis = new Redis(env.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: null,
    connectTimeout: 3000,
    // Keep reconnecting after an outage; the outbox retries what failed meanwhile.
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });
  redis.on("error", (error: Error) => {
    logger.warn({ message: error.name }, "redis connection error");
  });
  await redis.connect();
  const queues = {
    infrastructure: new Queue(queueName.infrastructure, { connection: redis }),
    telegram: new Queue(queueName.telegram, { connection: redis }),
  };
  await Promise.all([queues.infrastructure.waitUntilReady(), queues.telegram.waitUntilReady()]);

  await prisma.worker.upsert({
    where: { id: workerId },
    create: {
      id: workerId,
      role: env.role,
      hostname: hostname(),
      status: workerRunStatus.online,
      maxConcurrentOrders: env.maxConcurrentOrders,
      maxConnections: env.maxConnections,
      startedAt,
      lastHeartbeatAt: startedAt,
    },
    update: {
      status: workerRunStatus.online,
      lastHeartbeatAt: new Date(),
      stoppedAt: null,
    },
  });

  const heartbeat = setInterval(() => {
    void prisma.worker
      .update({
        where: { id: workerId },
        data: { lastHeartbeatAt: new Date(), status: workerRunStatus.online },
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.name : "heartbeat_failed";
        logger.error({ message }, "worker heartbeat failed");
      });
  }, env.heartbeatMs);

  const outbox = setInterval(
    serial(async () => {
      try {
        const run = await publishOutbox(prisma, queues);
        if (run.failed > 0) {
          logger.warn(run, "some outbox messages were not published");
        }
      } catch (error) {
        const message = error instanceof Error ? error.name : "outbox_failed";
        logger.error({ message }, "outbox publish failed");
      }
    }),
    2000,
  );

  const health = setInterval(
    serial(async () => {
      try {
        await checkDueSessions({
          prisma,
          cipherKey: env.sessionCipherKey,
          apiId: env.telegramApiId,
          apiHash: env.telegramApiHash,
          limit: env.maxConnections,
        });
      } catch (error) {
        const message = error instanceof Error ? error.name : "session_check_failed";
        logger.error({ message }, "session check failed");
      }
    }),
    30000,
  );

  const server = await startHealthServer(env.port, () =>
    collectHealth(serviceName.workers, [
      {
        name: "postgres",
        required: true,
        probe: async () => {
          await prisma.$queryRaw`SELECT 1`;
        },
      },
      {
        name: "redis",
        required: true,
        probe: async () => {
          const reply = await redis.ping();
          if (reply !== "PONG") {
            throw new Error("redis_ping_failed");
          }
        },
      },
    ]),
  );

  logger.info({ port: env.port, workerId, queues: Object.values(queueName) }, "worker listening");

  let stopping = false;
  const shutdown = async () => {
    if (stopping) {
      return;
    }
    stopping = true;
    clearInterval(heartbeat);
    clearInterval(outbox);
    clearInterval(health);
    server.close();
    await prisma.worker
      .update({
        where: { id: workerId },
        data: { status: workerRunStatus.offline, stoppedAt: new Date() },
      })
      .catch(() => undefined);
    await Promise.all([queues.infrastructure.close(), queues.telegram.close()]);
    redis.disconnect();
    await prisma.$disconnect();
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
