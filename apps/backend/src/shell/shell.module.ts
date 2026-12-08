import { Module } from "@nestjs/common";
import { AccessGuard } from "../auth/access.guard.js";
import { AuthModule } from "../auth/auth.module.js";
import { ShellController } from "./shell.controller.js";
import { ShellService } from "./shell.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ShellController],
  providers: [ShellService, AccessGuard],
})
export class ShellModule {}
