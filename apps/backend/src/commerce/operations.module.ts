import { Module } from "@nestjs/common";
import { AccessGuard } from "../auth/access.guard.js";
import { AuthModule } from "../auth/auth.module.js";
import { AssetsService } from "./assets.service.js";
import { CommerceService } from "./commerce.service.js";
import { DeskService } from "./desk.service.js";
import { LedgerBook } from "./ledger-book.js";
import { OperationsController } from "./operations.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [OperationsController],
  providers: [LedgerBook, CommerceService, AssetsService, DeskService, AccessGuard],
})
export class OperationsModule {}
