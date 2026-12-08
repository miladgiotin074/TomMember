import { Injectable } from "@nestjs/common";
import { collectHealth, serviceName, type HealthReport } from "@tommember/shared";
import { PrismaService } from "./prisma.service.js";
import { RedisService } from "./redis.service.js";

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  report(): Promise<HealthReport> {
    return collectHealth(serviceName.backend, [
      {
        name: "postgres",
        required: true,
        probe: async () => {
          await this.prisma.client.$queryRaw`SELECT 1`;
        },
      },
      {
        name: "redis",
        required: true,
        probe: async () => {
          if (this.redis.client.status === "wait") {
            await this.redis.client.connect();
          }
          const reply = await this.redis.client.ping();
          if (reply !== "PONG") {
            throw new Error("redis_ping_failed");
          }
        },
      },
    ]);
  }
}
