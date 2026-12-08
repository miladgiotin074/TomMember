import { Module } from "@nestjs/common";
import { AccessGuard } from "./access.guard.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { RateLimitGuard } from "./rate-limit.guard.js";

@Module({
  controllers: [AuthController],
  providers: [AuthService, AccessGuard, RateLimitGuard],
  exports: [AuthService],
})
export class AuthModule {}
