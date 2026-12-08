import { Module } from "@nestjs/common";
import { AccessGuard } from "../auth/access.guard.js";
import { AuthModule } from "../auth/auth.module.js";
import { RateLimitGuard } from "../auth/rate-limit.guard.js";
import { AdminController } from "./admin.controller.js";
import { AssetsService } from "./assets.service.js";
import { CatalogService } from "./catalog.service.js";
import { CommerceController } from "./commerce.controller.js";
import { CustomersService } from "./customers.service.js";
import { LedgerBook } from "./ledger-book.js";
import { NotificationsService } from "./notifications.service.js";
import { NotifierService } from "./notifier.service.js";
import { OrdersService } from "./orders.service.js";
import { PaymentsService } from "./payments.service.js";
import { ReportsService } from "./reports.service.js";
import { SupportController } from "./support.controller.js";
import { SupportService } from "./support.service.js";

@Module({
  imports: [AuthModule],
  controllers: [CommerceController, SupportController, AdminController],
  providers: [
    AccessGuard,
    RateLimitGuard,
    LedgerBook,
    NotifierService,
    CatalogService,
    OrdersService,
    PaymentsService,
    SupportService,
    CustomersService,
    AssetsService,
    NotificationsService,
    ReportsService,
  ],
})
export class OperationsModule {}
