import { Controller, Get, Header, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { DomainError } from "@tommember/domain";
import {
  deskSectionSchema,
  idempotencyKeySchema,
  orderBodySchema,
  parseInput,
  paymentBodySchema,
  proxyBodySchema,
  recordIdSchema,
  refundBodySchema,
  serviceBodySchema,
  sessionBodySchema,
  settleBodySchema,
  ticketBodySchema,
  ticketMessageSchema,
} from "@tommember/validation";
import type { Request, Response } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import { actorFor } from "../auth/actor.js";
import type { Actor } from "../auth/auth.types.js";
import { readHeader, requestBody } from "../auth/request.js";
import { AssetsService } from "./assets.service.js";
import { CommerceService } from "./commerce.service.js";
import { DeskService } from "./desk.service.js";
import type { ShellView } from "../shell/shell.types.js";

@ApiTags("operations")
@Controller("api/v1")
export class OperationsController {
  constructor(
    private readonly commerce: CommerceService,
    private readonly assets: AssetsService,
    private readonly desk: DeskService,
  ) {}

  @Post("services")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Create a tenant service" })
  createService(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(serviceBodySchema, requestBody(request));
    return this.commerce.createService(this.actor(request), {
      code: body.code,
      name: body.name,
      unitPrice: BigInt(body.unitPrice),
      minQuantity: body.minQuantity,
      maxQuantity: body.maxQuantity,
    });
  }

  @Get("services")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "List tenant services" })
  listServices(@Req() request: Request): Promise<unknown> {
    return this.commerce.listServices(this.actor(request));
  }

  @Post("orders")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Reserve a customer order" })
  createOrder(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(orderBodySchema, requestBody(request));
    return this.commerce.createOrder(this.actor(request), {
      serviceId: body.serviceId,
      lines: body.lines,
      idempotencyKey: parseInput(idempotencyKeySchema, readHeader(request, "idempotency-key")),
    });
  }

  @Post("orders/:id/settle")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Record an operator settlement" })
  settle(@Req() request: Request, @Param("id") id: string): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(settleBodySchema, requestBody(request));
    return this.commerce.settle(this.actor(request), parseInput(recordIdSchema, id), body.succeeded);
  }

  @Post("orders/:id/refund")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Refund a captured order once" })
  refund(@Req() request: Request, @Param("id") id: string): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(refundBodySchema, requestBody(request));
    return this.commerce.refund(this.actor(request), parseInput(recordIdSchema, id), body.reason);
  }

  @Post("payments")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Submit a manual receipt" })
  createPayment(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(paymentBodySchema, requestBody(request));
    return this.commerce.createPayment(this.actor(request), {
      amount: BigInt(body.amount),
      note: body.note === undefined || body.note.length === 0 ? null : body.note,
      mime: body.mime,
      receipt: decodeReceipt(body.receiptBase64),
      idempotencyKey: parseInput(idempotencyKeySchema, readHeader(request, "idempotency-key")),
    });
  }

  @Post("payments/:id/approve")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Approve a pending receipt once" })
  approve(@Req() request: Request, @Param("id") id: string): Promise<{ id: string; replay: boolean }> {
    return this.commerce.approvePayment(this.actor(request), parseInput(recordIdSchema, id));
  }

  @Post("sessions")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Store an encrypted Telegram session" })
  createSession(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(sessionBodySchema, requestBody(request));
    return this.assets.createSession(this.actor(request), {
      label: body.label,
      session: body.session,
      phoneMask: body.phoneMask === undefined || body.phoneMask.length === 0 ? null : body.phoneMask,
    });
  }

  @Get("sessions")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Page tenant sessions without secrets" })
  listSessions(@Req() request: Request): Promise<unknown> {
    return this.assets.listSessions(this.actor(request), queryText(request, "cursor"));
  }

  @Post("proxies")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Activate one SOCKS5 proxy" })
  createProxy(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(proxyBodySchema, requestBody(request));
    return this.assets.createProxy(this.actor(request), {
      host: body.host,
      port: body.port,
      username: body.username === undefined || body.username.length === 0 ? null : body.username,
      password: body.password === undefined || body.password.length === 0 ? null : body.password,
    });
  }

  @Get("proxies")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "List proxies without stored passwords" })
  listProxies(@Req() request: Request): Promise<unknown> {
    return this.assets.listProxies(this.actor(request));
  }

  @Post("tickets")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Open a customer ticket" })
  openTicket(@Req() request: Request): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(ticketBodySchema, requestBody(request));
    return this.assets.openTicket(this.actor(request), body);
  }

  @Post("tickets/:id/messages")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Append a ticket message" })
  addMessage(@Req() request: Request, @Param("id") id: string): Promise<{ id: string; replay: boolean }> {
    const body = parseInput(ticketMessageSchema, requestBody(request));
    return this.assets.addMessage(this.actor(request), parseInput(recordIdSchema, id), body.body);
  }

  @Get("desk/:section")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Dashboard, payments, tickets, or audit" })
  deskView(@Req() request: Request, @Param("section") section: string): Promise<ShellView> {
    return this.desk.view(this.actor(request), parseInput(deskSectionSchema, section));
  }

  @Get("reports/orders.csv")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @ApiOperation({ summary: "Download recent orders as CSV" })
  ordersCsv(@Req() request: Request): Promise<string> {
    return this.desk.ordersCsv(this.actor(request));
  }

  @Get("notifications/stream")
  @UseGuards(AccessGuard)
  @ApiBearerAuth()
  @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/event-stream")
  @Header("X-Accel-Buffering", "no")
  @ApiOperation({ summary: "Unread notification stream" })
  stream(@Req() request: Request, @Res() response: Response): void {
    const actor = this.actor(request);
    const flush = ownValue(response, "flushHeaders");
    if (typeof flush === "function") {
      flush.call(response);
    }
    const timer = setInterval(() => {
      publishUnread(this.desk, actor, response);
    }, 5000);
    publishUnread(this.desk, actor, response);
    const stop = () => {
      clearInterval(timer);
    };
    listenClose(request, stop);
    listenClose(response, stop);
  }

  private actor(request: Request): Actor {
    const actor = actorFor(request);
    if (actor === undefined) {
      throw new DomainError("access_invalid");
    }
    return actor;
  }
}

function publishUnread(desk: DeskService, actor: Actor, response: Response): void {
  void desk
    .unread(actor)
    .then((count) => {
      response.write(`event: unread\ndata: ${JSON.stringify({ count })}\n\n`);
    })
    .catch(() => undefined);
}

function decodeReceipt(value: string): Uint8Array {
  const decoded = Buffer.from(value, "base64");
  if (decoded.byteLength === 0) {
    throw new DomainError("amount_not_positive");
  }
  return new Uint8Array(decoded);
}

function queryText(request: object, name: string): string | undefined {
  const query = ownValue(request, "query");
  if (typeof query !== "object" || query === null) {
    return undefined;
  }
  for (const [key, value] of Object.entries(query)) {
    if (key === name && typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

function listenClose(request: object, done: () => void): void {
  const on = ownValue(request, "on");
  if (typeof on !== "function") {
    return;
  }
  on.call(request, "close", done);
}

function ownValue(target: object, name: string): unknown {
  let current: object | null = target;
  while (current !== null) {
    const described = Object.getOwnPropertyDescriptor(current, name);
    if (described !== undefined) {
      return described.get === undefined ? described.value : described.get.call(target);
    }
    const prototype: unknown = Object.getPrototypeOf(current);
    current = typeof prototype === "object" && prototype !== null ? prototype : null;
  }
  return undefined;
}
