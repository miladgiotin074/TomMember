import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module.js";
import { OperationsModule } from "./commerce/operations.module.js";
import { CoreModule } from "./core.module.js";
import { HealthController } from "./health.controller.js";
import { HealthService } from "./health.service.js";
import { ShellModule } from "./shell/shell.module.js";

@Module({
  imports: [CoreModule, AuthModule, ShellModule, OperationsModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
