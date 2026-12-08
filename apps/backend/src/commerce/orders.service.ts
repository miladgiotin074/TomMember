import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import type { AuthTransaction } from "@tommember/database";
import {
  activeOrderStatusList,
  assertOrderCapacity,
  calculateOrderTotal,
  cancelOrderStatus,
  classifyPhoneLines,
  createCapturePostings,
  createRefundPostings,
  createReleasePostings,
  createReservePostings,
  customerMayCancel,
  DomainError,
  orderIsOpen,
  orderMayRefund,
  quantityIsAllowed,
  settleOrderStatus,
  splitReservedAmount,
  transitionSettlement,
  type PhoneClassification,
} from "@tommember/domain";
import { orderItemStatus, orderStatus, platformLimit, recordStatus, settlementStatus } from "@tommember/shared";
import type { Actor, Workspace } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { BACKEND_ENV } from "../backend-env.js";
import { PrismaService } from "../prisma.service.js";
import { formatCount, formatToman, orderStatusView, settlementLabel, shortId } from "../shell/shell-format.js";
import type { RowStatus } from "../shell/shell.types.js";
import {
  audit,
  ensureWallet,
  inTransaction,
  knownOrderStatus,
  ownCustomerId,
  requireCustomerId,
  requireStaff,
  type CommerceResult,
} from "./access.js";
import { LedgerBook } from "./ledger-book.js";
import { NotifierService } from "./notifier.service.js";

export interface OrderQuote {
  readonly submitted: number;
  readonly valid: number;
  readonly rejected: number;
  readonly duplicates: number;
  readonly suppressed: number;
  readonly unitPrice: string;
  readonly total: string;
  readonly available: string;
  readonly sufficient: boolean;
  readonly minQuantity: number;
  readonly maxQuantity: number;
  readonly quantityOk: boolean;
}

export interface OrderDetail {
  readonly id: string;
  readonly shortId: string;
  readonly status: RowStatus;
  readonly settlement: { readonly code: string; readonly label: string };
  readonly service: { readonly id: string; readonly name: string };
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly quantities: {
    readonly submitted: number;
    readonly valid: number;
    readonly rejected: number;
    readonly succeeded: number;
    readonly failed: number;
  };
  readonly amounts: {
    readonly unitPrice: string;
    readonly total: string;
    readonly reserved: string;
    readonly captured: string;
    readonly released: string;
    readonly refunded: string;
  };
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
  readonly items: readonly { readonly lineNo: number; readonly mask: string; readonly status: string }[];
  readonly itemCount: number;
  readonly events: readonly { readonly label: string; readonly time: string }[];
  readonly can: { readonly settle: boolean; readonly refund: boolean; readonly cancel: boolean };
}

const detailItemLimit = 200;

@Injectable()
export class OrdersService {
  constructor(
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerBook,
    private readonly notifier: NotifierService,
  ) {}

  /** Prices the lines exactly as an order would, without writing anything. */
  async quote(actor: Actor, input: { serviceId: string; lines: readonly string[] }): Promise<OrderQuote> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await requireCustomerId(this.prisma.client, workspace);
    const pepper = this.pepper();
    const service = await this.activeService(this.prisma.client, workspace.tenantId, input.serviceId);
    const classified = await this.classify(this.prisma.client, workspace.tenantId, input.lines, pepper);
    const total = calculateOrderTotal(classified.valid.length, service.unitPrice);
    const wallet = await this.prisma.client.wallet.findUnique({
      where: { customerId },
      select: { availableAmount: true },
    });
    const available = wallet?.availableAmount ?? 0n;
    return {
      submitted: classified.submitted,
      valid: classified.valid.length,
      rejected: classified.rejected - classified.duplicates,
      duplicates: classified.duplicates,
      suppressed: classified.suppressed,
      unitPrice: service.unitPrice.toString(),
      total: total.toString(),
      available: available.toString(),
      sufficient: available >= total,
      minQuantity: service.minQuantity,
      maxQuantity: service.maxQuantity,
      quantityOk: quantityIsAllowed(classified.valid.length, service.minQuantity, service.maxQuantity),
    };
  }

  async create(
    actor: Actor,
    input: { serviceId: string; lines: readonly string[]; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await requireCustomerId(this.prisma.client, workspace);
    const pepper = this.pepper();
    return inTransaction(this.prisma.client, (tx) => this.createIn(tx, workspace, customerId, pepper, input));
  }

  async detail(actor: Actor, orderId: string): Promise<OrderDetail> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    const order = await this.prisma.client.order.findFirst({
      where: { id: orderId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
      include: {
        service: { select: { id: true, name: true } },
        customer: { select: { id: true, displayName: true } },
        refund: { select: { amount: true } },
        items: { orderBy: { lineNo: "asc" }, take: detailItemLimit, select: { lineNo: true, phoneMask: true, status: true } },
        events: { orderBy: { createdAt: "asc" }, select: { messageCode: true, createdAt: true } },
        _count: { select: { items: true } },
      },
    });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    const open = orderIsOpen(order.status, order.settlementStatus);
    return {
      id: order.id,
      shortId: shortId(order.id),
      status: orderStatusView(order.status),
      settlement: { code: order.settlementStatus, label: settlementLabel(order.settlementStatus) },
      service: { id: order.service.id, name: order.service.name },
      customer: workspace.staff ? { id: order.customer.id, name: order.customer.displayName } : null,
      quantities: {
        submitted: order.quantitySubmitted,
        valid: order.quantityValid,
        rejected: order.quantityRejected,
        succeeded: order.quantitySucceeded,
        failed: order.quantityFailed,
      },
      amounts: {
        unitPrice: order.unitPrice.toString(),
        total: order.totalPrice.toString(),
        reserved: order.reservedAmount.toString(),
        captured: order.capturedAmount.toString(),
        released: order.releasedAmount.toString(),
        refunded: (order.refund?.amount ?? 0n).toString(),
      },
      cancelReason: order.cancelReason,
      createdAt: order.createdAt.toISOString(),
      completedAt: order.completedAt === null ? null : order.completedAt.toISOString(),
      items: order.items.map((item) => ({ lineNo: item.lineNo, mask: item.phoneMask, status: item.status })),
      itemCount: order._count.items,
      events: order.events.map((event) => ({ label: eventLabel(event.messageCode), time: event.createdAt.toISOString() })),
      can: {
        settle: workspace.staff && open,
        refund: workspace.staff && order.refund === null && orderMayRefund(order.settlementStatus, order.capturedAmount),
        cancel: workspace.staff ? open : customerMayCancel(order.status, order.settlementStatus),
      },
    };
  }

  async settle(actor: Actor, orderId: string, succeeded: number): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return inTransaction(this.prisma.client, (tx) => this.settleIn(tx, workspace, orderId, succeeded));
  }

  async cancel(actor: Actor, orderId: string, reason: string | null): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    return inTransaction(this.prisma.client, (tx) => this.cancelIn(tx, workspace, customerId, orderId, reason));
  }

  async refund(actor: Actor, orderId: string, reason: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return inTransaction(this.prisma.client, (tx) => this.refundIn(tx, workspace, orderId, reason));
  }

  private async createIn(
    tx: AuthTransaction,
    workspace: Workspace,
    customerId: string,
    pepper: string,
    input: { serviceId: string; lines: readonly string[]; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const existing = await tx.order.findUnique({
      where: {
        tenantId_customerId_idempotencyKey: { tenantId, customerId, idempotencyKey: input.idempotencyKey },
      },
      select: { id: true },
    });
    if (existing !== null) {
      return { id: existing.id, replay: true };
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId})::bigint)`;
    const active = await tx.order.count({
      where: { tenantId, status: { in: [...activeOrderStatusList()] } },
    });
    assertOrderCapacity(active);
    const service = await this.activeService(tx, tenantId, input.serviceId);
    if (input.lines.length > platformLimit.maxPhoneLinesPerOrder) {
      throw new DomainError("invalid_quantity");
    }
    const classified = await this.classify(tx, tenantId, input.lines, pepper);
    if (!quantityIsAllowed(classified.valid.length, service.minQuantity, service.maxQuantity)) {
      throw new DomainError("invalid_quantity");
    }
    const total = calculateOrderTotal(classified.valid.length, service.unitPrice);
    const wallet = await ensureWallet(tx, tenantId, customerId);
    const orderId = randomUUID();
    await this.ledger.post(tx, {
      tenantId,
      walletId: wallet.id,
      idempotencyKey: `order:${input.idempotencyKey}:reserve`,
      type: "reserve",
      amount: total,
      referenceType: "order",
      referenceId: orderId,
      reason: "order reserve",
      actorUserId: workspace.actor.userId,
      postings: createReservePostings(total),
    });
    await tx.order.create({
      data: {
        id: orderId,
        tenantId,
        customerId,
        serviceId: service.id,
        inputType: service.inputType,
        status: orderStatus.queued,
        settlementStatus: settlementStatus.reserved,
        quantitySubmitted: classified.submitted,
        quantityValid: classified.valid.length,
        quantityRejected: classified.rejected + classified.suppressed,
        unitPrice: service.unitPrice,
        totalPrice: total,
        reservedAmount: total,
        idempotencyKey: input.idempotencyKey,
        items: {
          create: classified.valid.map((line, index) => ({
            tenantId,
            lineNo: index + 1,
            phoneHash: Buffer.from(line.hash, "hex"),
            phoneMask: line.mask,
            destinationType: "phone",
            status: orderItemStatus.queued,
          })),
        },
        events: {
          create: {
            tenantId,
            toStatus: orderStatus.queued,
            messageCode: "order_queued",
            actorType: "user",
            actorId: workspace.actor.userId,
          },
        },
      },
    });
    await tx.outboxMessage.create({
      data: { tenantId, type: "order.queued", payload: { orderId } },
    });
    await this.notifier.staff(tx, tenantId, {
      type: "order.queued",
      title: "سفارش تازه",
      body: `${workspace.identity.displayName} · ${service.name} · ${formatCount(classified.valid.length)} شماره`,
      target: { kind: "order", id: orderId },
      telegram: `🆕 سفارش تازه\n${workspace.identity.displayName}\n${service.name} · ${formatCount(classified.valid.length)} شماره · ${formatToman(total)}`,
    });
    return { id: orderId, replay: false };
  }

  private async settleIn(tx: AuthTransaction, workspace: Workspace, orderId: string, succeeded: number): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const order = await tx.order.findFirst({ where: { id: orderId, tenantId } });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    if (order.settlementStatus !== settlementStatus.reserved) {
      return { id: order.id, replay: true };
    }
    if (succeeded > order.quantityValid) {
      throw new DomainError("invalid_quantity");
    }
    const split = splitReservedAmount({ reserved: order.reservedAmount, succeeded, unitPrice: order.unitPrice });
    const nextOrder = settleOrderStatus(knownOrderStatus(order.status), succeeded, order.quantityValid);
    const nextSettlement = transitionSettlement(settlementStatus.reserved, split.nextStatus);
    const wallet = await ensureWallet(tx, tenantId, order.customerId);
    if (split.capture > 0n) {
      await this.ledger.post(tx, {
        tenantId,
        walletId: wallet.id,
        idempotencyKey: `order:${order.id}:capture`,
        type: "capture",
        amount: split.capture,
        referenceType: "order",
        referenceId: order.id,
        reason: "operator settlement",
        actorUserId: workspace.actor.userId,
        postings: createCapturePostings(split.capture),
      });
    }
    if (split.release > 0n) {
      await this.ledger.post(tx, {
        tenantId,
        walletId: wallet.id,
        idempotencyKey: `order:${order.id}:release`,
        type: "release",
        amount: split.release,
        referenceType: "order",
        referenceId: order.id,
        reason: "operator settlement",
        actorUserId: workspace.actor.userId,
        postings: createReleasePostings(split.release),
      });
    }
    const saved = await tx.order.updateMany({
      where: { id: order.id, tenantId, settlementStatus: settlementStatus.reserved },
      data: {
        status: nextOrder,
        settlementStatus: nextSettlement,
        quantitySucceeded: succeeded,
        quantityFailed: order.quantityValid - succeeded,
        capturedAmount: split.capture,
        releasedAmount: split.release,
        startedAt: order.startedAt ?? new Date(),
        completedAt: new Date(),
      },
    });
    if (saved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        tenantId,
        fromStatus: order.status,
        toStatus: nextOrder,
        messageCode: "order_settled",
        actorType: "user",
        actorId: workspace.actor.userId,
      },
    });
    await tx.outboxMessage.create({
      data: { tenantId, type: "order.settled", payload: { orderId: order.id } },
    });
    await audit(tx, {
      tenantId,
      actorUserId: workspace.actor.userId,
      action: "order.settle",
      entityType: "order",
      entityId: order.id,
      metadata: { succeeded, valid: order.quantityValid },
    });
    const outcome = `${formatCount(succeeded)} از ${formatCount(order.quantityValid)} شماره انجام شد.`;
    const money =
      split.release > 0n ? ` ${formatToman(split.release)} به موجودی برگشت.` : "";
    await this.notifier.customer(tx, tenantId, order.customerId, {
      type: "order.settled",
      title: "نتیجهٔ سفارش ثبت شد",
      body: `${outcome}${money}`,
      target: { kind: "order", id: order.id },
      telegram: `${succeeded === order.quantityValid ? "✅" : succeeded === 0 ? "⚠️" : "☑️"} نتیجهٔ سفارش ${shortId(order.id)}\n${outcome}${money}`,
    });
    return { id: order.id, replay: false };
  }

  private async cancelIn(
    tx: AuthTransaction,
    workspace: Workspace,
    customerId: string | null,
    orderId: string,
    reason: string | null,
  ): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const order = await tx.order.findFirst({
      where: { id: orderId, tenantId, ...(customerId === null ? {} : { customerId }) },
    });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    if (order.status === orderStatus.cancelled) {
      return { id: order.id, replay: true };
    }
    const allowed = workspace.staff
      ? orderIsOpen(order.status, order.settlementStatus)
      : customerMayCancel(order.status, order.settlementStatus);
    if (!allowed) {
      throw new DomainError("invalid_order_transition");
    }
    const nextOrder = cancelOrderStatus(knownOrderStatus(order.status));
    const nextSettlement = transitionSettlement(settlementStatus.reserved, settlementStatus.released);
    if (order.reservedAmount > 0n) {
      const wallet = await ensureWallet(tx, tenantId, order.customerId);
      await this.ledger.post(tx, {
        tenantId,
        walletId: wallet.id,
        idempotencyKey: `order:${order.id}:release`,
        type: "release",
        amount: order.reservedAmount,
        referenceType: "order",
        referenceId: order.id,
        reason: "order cancelled",
        actorUserId: workspace.actor.userId,
        postings: createReleasePostings(order.reservedAmount),
      });
    }
    const saved = await tx.order.updateMany({
      where: { id: order.id, tenantId, settlementStatus: settlementStatus.reserved },
      data: {
        status: nextOrder,
        settlementStatus: nextSettlement,
        releasedAmount: order.reservedAmount,
        cancelReason: reason ?? (workspace.staff ? "لغو توسط پشتیبانی" : "لغو توسط مشتری"),
        completedAt: new Date(),
      },
    });
    if (saved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    await tx.orderItem.updateMany({
      where: { orderId: order.id, tenantId },
      data: { status: orderItemStatus.skipped },
    });
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        tenantId,
        fromStatus: order.status,
        toStatus: nextOrder,
        messageCode: "order_cancelled",
        actorType: "user",
        actorId: workspace.actor.userId,
      },
    });
    await audit(tx, {
      tenantId,
      actorUserId: workspace.actor.userId,
      action: "order.cancel",
      entityType: "order",
      entityId: order.id,
    });
    const released = formatToman(order.reservedAmount);
    if (workspace.staff) {
      await this.notifier.customer(tx, tenantId, order.customerId, {
        type: "order.cancelled",
        title: "سفارش لغو شد",
        body: `${released} به موجودی برگشت.${reason === null ? "" : ` دلیل: ${reason}`}`,
        target: { kind: "order", id: order.id },
        telegram: `↩️ سفارش ${shortId(order.id)} لغو شد و ${released} به موجودی برگشت.${reason === null ? "" : `\nدلیل: ${reason}`}`,
      });
    } else {
      await this.notifier.staff(tx, tenantId, {
        type: "order.cancelled",
        title: "سفارش لغو شد",
        body: `${workspace.identity.displayName} سفارش ${shortId(order.id)} را لغو کرد.`,
        target: { kind: "order", id: order.id },
      });
    }
    return { id: order.id, replay: false };
  }

  private async refundIn(tx: AuthTransaction, workspace: Workspace, orderId: string, reason: string): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const order = await tx.order.findFirst({ where: { id: orderId, tenantId } });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    const existing = await tx.refund.findUnique({ where: { orderId: order.id }, select: { id: true } });
    if (existing !== null || order.settlementStatus === settlementStatus.refunded) {
      return { id: existing?.id ?? order.id, replay: true };
    }
    if (!orderMayRefund(order.settlementStatus, order.capturedAmount)) {
      throw new DomainError("invalid_settlement_transition");
    }
    transitionSettlement(
      order.settlementStatus === settlementStatus.captured ? settlementStatus.captured : settlementStatus.partiallyCaptured,
      settlementStatus.refunded,
    );
    const wallet = await ensureWallet(tx, tenantId, order.customerId);
    const key = `order:${order.id}:refund`;
    await this.ledger.post(tx, {
      tenantId,
      walletId: wallet.id,
      idempotencyKey: key,
      type: "refund",
      amount: order.capturedAmount,
      referenceType: "order",
      referenceId: order.id,
      reason,
      actorUserId: workspace.actor.userId,
      postings: createRefundPostings(order.capturedAmount),
    });
    const ledger = await tx.ledgerTransaction.findUnique({
      where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: key } },
      select: { id: true },
    });
    if (ledger === null) {
      throw new DomainError("wallet_conflict");
    }
    const refund = await tx.refund.create({
      data: {
        tenantId,
        orderId: order.id,
        amount: order.capturedAmount,
        reason,
        actorUserId: workspace.actor.userId,
        ledgerTransactionId: ledger.id,
      },
      select: { id: true },
    });
    const saved = await tx.order.updateMany({
      where: {
        id: order.id,
        tenantId,
        settlementStatus: { in: [settlementStatus.captured, settlementStatus.partiallyCaptured] },
      },
      data: { settlementStatus: settlementStatus.refunded },
    });
    if (saved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        tenantId,
        fromStatus: order.status,
        toStatus: order.status,
        messageCode: "order_refunded",
        actorType: "user",
        actorId: workspace.actor.userId,
      },
    });
    await audit(tx, {
      tenantId,
      actorUserId: workspace.actor.userId,
      action: "order.refund",
      entityType: "order",
      entityId: order.id,
    });
    await this.notifier.customer(tx, tenantId, order.customerId, {
      type: "order.refunded",
      title: "بازگشت وجه",
      body: `${formatToman(order.capturedAmount)} به موجودی شما برگشت.`,
      target: { kind: "order", id: order.id },
      telegram: `💸 بازگشت وجه سفارش ${shortId(order.id)}\n${formatToman(order.capturedAmount)} به موجودی شما برگشت.\nدلیل: ${reason}`,
    });
    return { id: refund.id, replay: false };
  }

  private async activeService(
    client: Pick<AuthTransaction, "service">,
    tenantId: string,
    serviceId: string,
  ): Promise<{ id: string; name: string; inputType: string; unitPrice: bigint; minQuantity: number; maxQuantity: number }> {
    const service = await client.service.findFirst({
      where: { id: serviceId, tenantId },
      select: { id: true, name: true, inputType: true, unitPrice: true, minQuantity: true, maxQuantity: true, status: true },
    });
    if (service === null) {
      throw new DomainError("service_not_found");
    }
    if (service.status !== recordStatus.active) {
      throw new DomainError("service_inactive");
    }
    return service;
  }

  private async classify(
    client: Pick<AuthTransaction, "suppressionEntry">,
    tenantId: string,
    lines: readonly string[],
    pepper: string,
  ): Promise<PhoneClassification> {
    const suppressedRows = await client.suppressionEntry.findMany({
      where: { tenantId, status: recordStatus.active, phoneHash: { not: null } },
      select: { phoneHash: true },
    });
    const suppressed = new Set<string>();
    for (const row of suppressedRows) {
      if (row.phoneHash !== null) {
        suppressed.add(Buffer.from(row.phoneHash).toString("hex"));
      }
    }
    return classifyPhoneLines(lines, suppressed, pepper);
  }

  private pepper(): string {
    if (this.env.phonePepper === undefined) {
      throw new DomainError("phone_pepper_missing");
    }
    return this.env.phonePepper;
  }
}

function eventLabel(code: string): string {
  if (code === "order_queued") return "ثبت و رزرو مبلغ";
  if (code === "order_settled") return "ثبت نتیجه";
  if (code === "order_cancelled") return "لغو سفارش";
  if (code === "order_refunded") return "بازگشت وجه";
  return code;
}
