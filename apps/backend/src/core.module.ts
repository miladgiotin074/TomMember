import { Global, Module } from "@nestjs/common";
import { BACKEND_ENV, readBackendEnv } from "./backend-env.js";
import { PrismaService } from "./prisma.service.js";
import { RedisService } from "./redis.service.js";

@Global()
@Module({
  providers: [
    {
      provide: BACKEND_ENV,
      useFactory: readBackendEnv,
    },
    PrismaService,
    RedisService,
  ],
  exports: [BACKEND_ENV, PrismaService, RedisService],
})
export class CoreModule {}
