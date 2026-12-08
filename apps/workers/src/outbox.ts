import type { PrismaClient } from "@tommember/database";
import { queueName, telegramNotifyJob } from "@tommember/shared";
import type { JobsOptions, Queue } from "bullmq";

export interface OutboxQueues {
  readonly infrastructure: Queue;
  readonly telegram: Queue;
}

export interface OutboxRun {
  readonly published: number;
  readonly failed: number;
}

const batchSize = 50;
/** After this many failed publishes a row is left for an operator to inspect. */
export const outboxMaxAttempts = 25;

/**
 * Completed jobs are kept for a day so a row published twice (two workers, or a
 * crash between add and update) keeps the same job id and is not sent twice.
 */
export const outboxJobOptions: JobsOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 15_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 5000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

export function queueFor(type: string): keyof OutboxQueues {
  return type === telegramNotifyJob ? "telegram" : "infrastructure";
}

export function queueNameFor(type: string): string {
  return queueName[queueFor(type)];
}

export async function publishOutbox(prisma: PrismaClient, queues: OutboxQueues): Promise<OutboxRun> {
  const pending = await prisma.outboxMessage.findMany({
    where: { publishedAt: null, attempts: { lt: outboxMaxAttempts } },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    select: { id: true, tenantId: true, type: true, payload: true, createdAt: true },
  });
  let published = 0;
  let failed = 0;
  for (const message of pending) {
    try {
      await queues[queueFor(message.type)].add(
        message.type,
        {
          outboxId: message.id,
          tenantId: message.tenantId,
          payload: message.payload,
          createdAt: message.createdAt.toISOString(),
        },
        { ...outboxJobOptions, jobId: message.id },
      );
      await prisma.outboxMessage.update({
        where: { id: message.id },
        data: { publishedAt: new Date(), attempts: { increment: 1 } },
      });
      published += 1;
    } catch {
      failed += 1;
      await prisma.outboxMessage.update({
        where: { id: message.id },
        data: { attempts: { increment: 1 } },
      });
    }
  }
  return { published, failed };
}

/** Runs a periodic task without letting two runs overlap when one is slow. */
export function serial(task: () => Promise<void>): () => void {
  let running = false;
  return () => {
    if (running) {
      return;
    }
    running = true;
    void task().finally(() => {
      running = false;
    });
  };
}
