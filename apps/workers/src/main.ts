import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { loadRepoEnv, loadWorkerEnv } from "@tommember/config";
import { createPrismaClient } from "@tommember/database";
import { collectHealth, serviceName, workerRunStatus } from "@tommember/shared";
import { startHealthServer } from "@tommember/shared/node";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { pino } from "pino";
import { publishOutbox } from "./outbox.js";
import { checkDueSessions } from "./session-health.js";

loadRepoEnv(import.meta.url);

const infrastructureQueue = "tommember.infrastructure";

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
    retryStrategy: () => null,
  });
  await redis.connect();
  const queue = new Queue(infrastructureQueue, { connection: redis });
  await queue.waitUntilReady();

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

  const outbox = setInterval(() => {
    void publishOutbox(prisma, queue).catch((error: unknown) => {
      const message = error instanceof Error ? error.name : "outbox_failed";
      logger.error({ message }, "outbox publish failed");
    });
  }, 5000);

  const health = setInterval(() => {
    void checkDueSessions({
      prisma,
      cipherKey: env.sessionCipherKey,
      apiId: env.telegramApiId,
      apiHash: env.telegramApiHash,
      limit: env.maxConnections,
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.name : "session_check_failed";
      logger.error({ message }, "session check failed");
    });
  }, 30000);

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

  logger.info({ port: env.port, workerId, queue: infrastructureQueue }, "worker listening");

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
    await prisma.worker.update({
      where: { id: workerId },
      data: { status: workerRunStatus.offline, stoppedAt: new Date() },
    });
    await queue.close();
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
