import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import { createPrismaClient, type PrismaClient } from "@tommember/database";
import { BACKEND_ENV } from "./backend-env.js";

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(@Inject(BACKEND_ENV) env: BackendEnv) {
    this.client = createPrismaClient(env.databaseUrl);
  }

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
