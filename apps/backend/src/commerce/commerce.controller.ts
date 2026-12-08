import { Controller, Get, Header, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  orderBodySchema,
  orderCancelSchema,
  parseInput,
  paymentBodySchema,
  paymentRejectSchema,
  paymentSettingsSchema,
  recordIdSchema,
  refundBodySchema,
  serviceBodySchema,
  serviceUpdateSchema,
  settleBodySchema,
} from "@tommember/validation";
import type { Request, Response } from "express";
import { AccessGuard } from "../auth/access.guard.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { requestBody } from "../auth/request.js";
import type { CommerceResult } from "./access.js";
import { CatalogService, type ServiceItem } from "./catalog.service.js";
import { actorOf, decodeBase64, idempotencyKeyOf } from "./http.js";
import { OrdersService, type OrderDetail, type OrderQuote } from "./orders.service.js";
import { PaymentsService, type PaymentDestination, type PaymentDetail } from "./payments.service.js";

@ApiTags("commerce")
@ApiBearerAuth()
@Controller("api/v1")
@UseGuards(AccessGuard, RateLimitGuard)
export class CommerceController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @Get("services")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Services of the workspace; customers see active ones only" })
  listServices(@Req() request: Request): Promise<{ readonly items: readonly ServiceItem[] }> {
    return this.catalog.list(actorOf(request));
  }

  @Post("services")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Create a service (staff)" })
  createService(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(serviceBodySchema, requestBody(request));
    return this.catalog.create(actorOf(request), {
      code: body.code,
      name: body.name,
      description: body.description,
      unitPrice: BigInt(body.unitPrice),
      minQuantity: body.minQuantity,
      maxQuantity: body.maxQuantity,
    });
  }

  @Post("services/:id")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Change price, bounds, name or availability of a service (staff)" })
  updateService(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(serviceUpdateSchema, requestBody(request));
    return this.catalog.update(actorOf(request), parseInput(recordIdSchema, id), {
      name: body.name,
      description: body.description,
      unitPrice: body.unitPrice === undefined ? undefined : BigInt(body.unitPrice),
      minQuantity: body.minQuantity,
      maxQuantity: body.maxQuantity,
      active: body.active,
    });
  }

  @Post("orders/quote")
  @Header("Cache-Control", "no-store")
  @RateLimit("order-quote", 90, 60)
  @ApiOperation({ summary: "Count valid lines and price an order without placing it" })
  quote(@Req() request: Request): Promise<OrderQuote> {
    const body = parseInput(orderBodySchema, requestBody(request));
    return this.orders.quote(actorOf(request), body);
  }

  @Post("orders")
  @Header("Cache-Control", "no-store")
  @RateLimit("order-create", 20, 60)
  @ApiOperation({ summary: "Reserve a customer order; Idempotency-Key header" })
  createOrder(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(orderBodySchema, requestBody(request));
    return this.orders.create(actorOf(request), { ...body, idempotencyKey: idempotencyKeyOf(request) });
  }

  @Get("orders/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Order detail with masked lines, money movement and history" })
  order(@Req() request: Request, @Param("id") id: string): Promise<OrderDetail> {
    return this.orders.detail(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Post("orders/:id/settle")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Record the operator result (staff)" })
  settle(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(settleBodySchema, requestBody(request));
    return this.orders.settle(actorOf(request), parseInput(recordIdSchema, id), body.succeeded);
  }

  @Post("orders/:id/cancel")
  @Header("Cache-Control", "no-store")
  @RateLimit("order-cancel", 30, 60)
  @ApiOperation({ summary: "Cancel an open order and release its reserve" })
  cancel(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(orderCancelSchema, requestBody(request) ?? {});
    return this.orders.cancel(actorOf(request), parseInput(recordIdSchema, id), body.reason);
  }

  @Post("orders/:id/refund")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Refund the captured amount once (staff)" })
  refund(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(refundBodySchema, requestBody(request));
    return this.orders.refund(actorOf(request), parseInput(recordIdSchema, id), body.reason);
  }

  @Post("payments")
  @Header("Cache-Control", "no-store")
  @RateLimit("payment-create", 10, 60)
  @ApiOperation({ summary: "Submit a bank receipt; Idempotency-Key header" })
  createPayment(@Req() request: Request): Promise<CommerceResult> {
    const body = parseInput(paymentBodySchema, requestBody(request));
    return this.payments.create(actorOf(request), {
      amount: BigInt(body.amount),
      note: body.note,
      receipt: decodeBase64(body.receiptBase64),
      idempotencyKey: idempotencyKeyOf(request),
    });
  }

  @Get("payments/:id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Receipt request detail" })
  payment(@Req() request: Request, @Param("id") id: string): Promise<PaymentDetail> {
    return this.payments.detail(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Get("payments/:id/receipt")
  @ApiOperation({ summary: "Receipt file; the content type is read from the bytes" })
  async receipt(@Req() request: Request, @Param("id") id: string, @Res() response: Response): Promise<void> {
    const file = await this.payments.receipt(actorOf(request), parseInput(recordIdSchema, id));
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", file.mime);
    response.setHeader("Content-Disposition", `inline; filename="receipt-${id.slice(0, 8)}"`);
    response.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.end(file.bytes);
  }

  @Post("payments/:id/approve")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Approve a pending receipt once (staff)" })
  approve(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    return this.payments.approve(actorOf(request), parseInput(recordIdSchema, id));
  }

  @Post("payments/:id/reject")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Reject a pending receipt with a reason (staff)" })
  reject(@Req() request: Request, @Param("id") id: string): Promise<CommerceResult> {
    const body = parseInput(paymentRejectSchema, requestBody(request));
    return this.payments.reject(actorOf(request), parseInput(recordIdSchema, id), body.note);
  }

  @Get("settings/payment")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Card or account customers transfer to" })
  destination(@Req() request: Request): Promise<PaymentDestination> {
    return this.payments.destination(actorOf(request));
  }

  @Post("settings/payment")
  @Header("Cache-Control", "no-store")
  @RateLimit("staff-write", 120, 60)
  @ApiOperation({ summary: "Set the transfer destination (staff)" })
  saveDestination(@Req() request: Request): Promise<PaymentDestination> {
    const body = parseInput(paymentSettingsSchema, requestBody(request));
    return this.payments.saveDestination(actorOf(request), body);
  }
}
