import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import { Redis } from "ioredis";
import { BACKEND_ENV } from "./backend-env.js";

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(BACKEND_ENV) env: BackendEnv) {
    this.client = new Redis(env.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      enableOfflineQueue: false,
      // Keep trying in the background so a Redis restart heals without restarting the API.
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    this.client.on("error", () => undefined);
  }

  onModuleInit(): void {
    void this.client.connect().catch(() => undefined);
  }

  async ping(): Promise<void> {
    await this.ready();
    const reply = await this.client.ping();
    if (reply !== "PONG") {
      throw new Error("redis_ping_failed");
    }
  }

  /** INCR with an expiry on first use. Throws when Redis is unreachable. */
  async increment(key: string, ttlSeconds: number): Promise<number> {
    await this.ready();
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, ttlSeconds);
    }
    return count;
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect();
  }

  private async ready(): Promise<void> {
    if (this.client.status === "wait" || this.client.status === "end") {
      await this.client.connect();
    }
  }
}
