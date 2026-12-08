import type { PrismaClient } from "@tommember/database";
import type { Queue } from "bullmq";

export async function publishOutbox(prisma: PrismaClient, queue: Queue): Promise<void> {
  const pending = await prisma.outboxMessage.findMany({
    where: { publishedAt: null },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { id: true, tenantId: true, type: true },
  });
  for (const message of pending) {
    try {
      await queue.add(message.type, { outboxId: message.id, tenantId: message.tenantId }, { jobId: message.id });
      await prisma.outboxMessage.update({
        where: { id: message.id },
        data: { publishedAt: new Date(), attempts: { increment: 1 } },
      });
    } catch {
      await prisma.outboxMessage.update({
        where: { id: message.id },
        data: { attempts: { increment: 1 } },
      });
    }
  }
}
