import { Module } from "@nestjs/common";
import { AccessGuard } from "./access.guard.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";

@Module({
  controllers: [AuthController],
  providers: [AuthService, AccessGuard],
  exports: [AuthService],
})
export class AuthModule {}
