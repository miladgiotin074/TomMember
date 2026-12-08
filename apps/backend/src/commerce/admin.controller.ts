import { Controller, Get, Header, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  adjustBodySchema,
  customerStatusSchema,
  parseInput,
  proxyBodySchema,
  recordIdSchema,
  sessionBodySchema,
} from "@tommember/validation";
import type { Request } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { requestBody } from "../auth/request.js";
import type { CommerceResult } from "./access.js";
import { AssetsService, type ProxyItem, type SessionPage } from "./assets.service.js";
import { CustomersService, type CustomerDetail } from "./customers.service.js";
import { actorOf, idempotencyKeyOf, queryValue } from "./http.js";
import { ReportsService } from "./reports.service.js";

@ApiTags("staff")
@ApiBearerAuth()
@Controller("api/v1")
@UseGuards(AccessGuard, RateLimitGuard)
export class AdminController {
  constructor(
    private readonly customers: CustomersService,
    private readonly assets: AssetsService,
    private readonly reports: ReportsService,
  ) {}

  @Get("customers/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Customer profile, balance and recent orders (staff)" })
  customer(@Req() request: Request, @Param("id") id: string): Promise<CustomerDetail> {
    return this.customers.detail(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Post("customers/:id/adjust")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Credit or debit a wallet with a reason; Idempotency-Key header (staff)" })
  adjust(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(adjustBodySchema, requestBody(request));
    return this.customers.adjust(actorOf(request), parseInput(recordIdSchema, id), {
      direction: body.direction,
      amount: BigInt(body.amount),
      reason: body.reason,
      idempotencyKey: idempotencyKeyOf(request),
    });
  }

  @Post("customers/:id/status")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Block or unblock a customer (staff)" })
  setStatus(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(customerStatusSchema, requestBody(request));
    return this.customers.setStatus(actorOf(request), parseInput(recordIdSchema, id), body.status, body.reason);
  }

  @Get("sessions")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Page sessions without secrets (staff)" })
  listSessions(@Req() request: Request): Promise<SessionPage> {
    return this.assets.listSessions(actorOf(request), queryValue(request, "cursor"));
  }

  @Post("sessions")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Store an encrypted Telegram session (staff)" })
  createSession(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(sessionBodySchema, requestBody(request));
    return this.assets.createSession(actorOf(request), {
      label: body.label,
      session: body.session,
      phoneMask: body.phoneMask === undefined || body.phoneMask.length === 0 ? null : body.phoneMask,
    });
  }

  @Post("sessions/:id/delete")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Retire a session (staff)" })
  deleteSession(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    return this.assets.deleteSession(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Get("proxies")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Proxies without stored passwords (staff)" })
  listProxies(@Req() request: Request): Promise<readonly ProxyItem[]> {
    return this.assets.listProxies(actorOf(request));
  }

  @Post("proxies")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Activate one SOCKS5 proxy (staff)" })
  createProxy(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(proxyBodySchema, requestBody(request));
    return this.assets.createProxy(actorOf(request), {
      host: body.host,
      port: body.port,
      username: body.username === undefined || body.username.length === 0 ? null : body.username,
      password: body.password === undefined || body.password.length === 0 ? null : body.password,
    });
  }

  @Get("reports/orders.csv")
  @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="orders.csv"')
  @ApiOperation({ summary: "Recent orders as CSV (staff)" })
  ordersCsv(@Req() request: Request): Promise<string> {
    return this.reports.ordersCsv(actorOf(request));
  }
}
