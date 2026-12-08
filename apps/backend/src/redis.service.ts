import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import { Redis } from "ioredis";
import { BACKEND_ENV } from "./backend-env.js";

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(BACKEND_ENV) env: BackendEnv) {
    this.client = new Redis(env.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      retryStrategy: () => null,
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect();
  }
}
