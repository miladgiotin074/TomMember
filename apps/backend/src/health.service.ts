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
        probe: () => this.redis.ping(),
      },
    ]);
  }
}
