import { createHash, randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Inject, Injectable } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import type { AuthTransaction } from "@tommember/database";
import {
  activeOrderStatusList,
  appShell,
  assertOrderCapacity,
  calculateOrderTotal,
  classifyPhoneLines,
  createCapturePostings,
  createRefundPostings,
  createReleasePostings,
  createReservePostings,
  createTopupPostings,
  DomainError,
  quantityIsAllowed,
  settleOrderStatus,
  splitReservedAmount,
  transitionSettlement,
} from "@tommember/domain";
import { paymentRequestStatus, platformLimit, recordStatus, settlementStatus, orderStatus, type OrderStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { BACKEND_ENV } from "../backend-env.js";
import { PrismaService } from "../prisma.service.js";
import { LedgerBook } from "./ledger-book.js";

const receiptDir = fileURLToPath(new URL("../../../../data/receipts", import.meta.url));

export interface CommerceResult {
  readonly id: string;
  readonly replay: boolean;
}

@Injectable()
export class CommerceService {
  constructor(
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerBook,
  ) {}

  async createService(actor: Actor, input: { code: string; name: string; unitPrice: bigint; minQuantity: number; maxQuantity: number }): Promise<CommerceResult> {
    await this.requireStaff(actor);
    if (input.unitPrice <= 0n || input.minQuantity < 1 || input.maxQuantity < input.minQuantity || input.maxQuantity > platformLimit.maxPhoneLinesPerOrder) {
      throw new DomainError("invalid_quantity");
    }
    try {
      const created = await this.prisma.client.service.create({
        data: {
          tenantId: actor.tenantId,
          code: input.code,
          name: input.name,
          inputType: "phone",
          unitPrice: input.unitPrice,
          minQuantity: input.minQuantity,
          maxQuantity: input.maxQuantity,
          status: recordStatus.active,
          priceHistory: {
            create: {
              tenantId: actor.tenantId,
              unitPrice: input.unitPrice,
              minQuantity: input.minQuantity,
              maxQuantity: input.maxQuantity,
              changedBy: actor.userId,
            },
          },
        },
        select: { id: true },
      });
      return { id: created.id, replay: false };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError("record_duplicate");
      }
      throw error;
    }
  }

  async listServices(actor: Actor): Promise<{
    readonly items: readonly {
      readonly id: string;
      readonly code: string;
      readonly name: string;
      readonly unitPrice: string;
      readonly minQuantity: number;
      readonly maxQuantity: number;
    }[];
  }> {
    const identity = await this.auth.identity(actor);
    const rows = await this.prisma.client.service.findMany({
      where: {
        tenantId: actor.tenantId,
        ...(identity.shell === appShell.staff ? {} : { status: recordStatus.active }),
      },
      orderBy: { createdAt: "desc" },
      take: platformLimit.pageSizeDefault,
      select: { id: true, code: true, name: true, unitPrice: true, minQuantity: true, maxQuantity: true },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        unitPrice: row.unitPrice.toString(),
        minQuantity: row.minQuantity,
        maxQuantity: row.maxQuantity,
      })),
    };
  }

  async createOrder(actor: Actor, input: { serviceId: string; lines: readonly string[]; idempotencyKey: string }): Promise<CommerceResult> {
    const customerId = await this.requireCustomer(actor);
    const pepper = this.pepper();
    return this.transaction((tx) => this.createOrderIn(tx, actor, customerId, pepper, input));
  }

  async settle(actor: Actor, orderId: string, succeeded: number): Promise<CommerceResult> {
    await this.requireStaff(actor);
    return this.transaction((tx) => this.settleIn(tx, actor, orderId, succeeded));
  }

  async refund(actor: Actor, orderId: string, reason: string): Promise<CommerceResult> {
    await this.requireStaff(actor);
    return this.transaction((tx) => this.refundIn(tx, actor, orderId, reason));
  }

  async createPayment(
    actor: Actor,
    input: { amount: bigint; note: string | null; mime: string; receipt: Uint8Array; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const customerId = await this.requireCustomer(actor);
    if (input.amount <= 0n || input.receipt.byteLength === 0 || input.receipt.byteLength > 1_500_000) {
      throw new DomainError("amount_not_positive");
    }
    const paymentId = randomUUID();
    const storageKey = `${paymentId}.bin`;
    await mkdir(receiptDir, { recursive: true });
    const filePath = path.join(receiptDir, storageKey);
    await writeFile(filePath, input.receipt);
    try {
      const created = await this.transaction((tx) =>
        this.createPaymentIn(tx, actor, customerId, paymentId, storageKey, input),
      );
      if (created.replay) {
        await rm(filePath, { force: true });
      }
      return created;
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }
  }

  async approvePayment(actor: Actor, paymentId: string): Promise<CommerceResult> {
    await this.requireStaff(actor);
    return this.transaction((tx) => this.approveIn(tx, actor, paymentId));
  }

  private async createOrderIn(
    tx: AuthTransaction,
    actor: Actor,
    customerId: string,
    pepper: string,
    input: { serviceId: string; lines: readonly string[]; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const existing = await tx.order.findUnique({
      where: {
        tenantId_customerId_idempotencyKey: {
          tenantId: actor.tenantId,
          customerId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      select: { id: true },
    });
    if (existing !== null) {
      return { id: existing.id, replay: true };
    }
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.tenantId})::bigint)`;
    const active = await tx.order.count({
      where: { tenantId: actor.tenantId, status: { in: [...activeOrderStatusList()] } },
    });
    assertOrderCapacity(active);
    const service = await tx.service.findFirst({
      where: { id: input.serviceId, tenantId: actor.tenantId, status: recordStatus.active },
    });
    if (service === null) {
      throw new DomainError("service_not_found");
    }
    if (input.lines.length > platformLimit.maxPhoneLinesPerOrder) {
      throw new DomainError("invalid_quantity");
    }
    const suppressedRows = await tx.suppressionEntry.findMany({
      where: { tenantId: actor.tenantId, status: recordStatus.active, phoneHash: { not: null } },
      select: { phoneHash: true },
    });
    const suppressed = new Set<string>();
    for (const row of suppressedRows) {
      if (row.phoneHash !== null) {
        suppressed.add(Buffer.from(row.phoneHash).toString("hex"));
      }
    }
    const classified = classifyPhoneLines(input.lines, suppressed, pepper);
    if (!quantityIsAllowed(classified.valid.length, service.minQuantity, service.maxQuantity)) {
      throw new DomainError("invalid_quantity");
    }
    const total = calculateOrderTotal(classified.valid.length, service.unitPrice);
    const wallet = await this.ensureWallet(tx, actor.tenantId, customerId);
    const orderId = randomUUID();
    await this.ledger.post(tx, {
      tenantId: actor.tenantId,
      walletId: wallet.id,
      idempotencyKey: `order:${input.idempotencyKey}:reserve`,
      type: "reserve",
      amount: total,
      referenceType: "order",
      referenceId: orderId,
      reason: "order reserve",
      actorUserId: actor.userId,
      postings: createReservePostings(total),
    });
    await tx.order.create({
      data: {
        id: orderId,
        tenantId: actor.tenantId,
        customerId,
        serviceId: service.id,
        inputType: service.inputType,
        status: "queued",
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
            tenantId: actor.tenantId,
            lineNo: index + 1,
            phoneHash: Buffer.from(line.hash, "hex"),
            phoneMask: line.mask,
            destinationType: "phone",
            status: "queued",
          })),
        },
        events: {
          create: {
            tenantId: actor.tenantId,
            toStatus: "queued",
            messageCode: "order_queued",
            actorType: "user",
            actorId: actor.userId,
          },
        },
      },
    });
    await tx.outboxMessage.create({
      data: { tenantId: actor.tenantId, type: "order.queued", payload: { orderId } },
    });
    return { id: orderId, replay: false };
  }

  private async settleIn(tx: AuthTransaction, actor: Actor, orderId: string, succeeded: number): Promise<CommerceResult> {
    const order = await tx.order.findFirst({ where: { id: orderId, tenantId: actor.tenantId } });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    if (order.settlementStatus !== settlementStatus.reserved) {
      return { id: order.id, replay: true };
    }
    const split = splitReservedAmount({
      reserved: order.reservedAmount,
      succeeded,
      unitPrice: order.unitPrice,
    });
    const nextOrder = settleOrderStatus(knownOrderStatus(order.status), succeeded, order.quantityValid);
    const nextSettlement = transitionSettlement(settlementStatus.reserved, split.nextStatus);
    const wallet = await this.ensureWallet(tx, actor.tenantId, order.customerId);
    if (split.capture > 0n) {
      await this.ledger.post(tx, {
        tenantId: actor.tenantId,
        walletId: wallet.id,
        idempotencyKey: `order:${order.id}:capture`,
        type: "capture",
        amount: split.capture,
        referenceType: "order",
        referenceId: order.id,
        reason: "operator settlement",
        actorUserId: actor.userId,
        postings: createCapturePostings(split.capture),
      });
    }
    if (split.release > 0n) {
      await this.ledger.post(tx, {
        tenantId: actor.tenantId,
        walletId: wallet.id,
        idempotencyKey: `order:${order.id}:release`,
        type: "release",
        amount: split.release,
        referenceType: "order",
        referenceId: order.id,
        reason: "operator settlement",
        actorUserId: actor.userId,
        postings: createReleasePostings(split.release),
      });
    }
    const saved = await tx.order.updateMany({
      where: { id: order.id, tenantId: actor.tenantId, settlementStatus: settlementStatus.reserved },
      data: {
        status: nextOrder,
        settlementStatus: nextSettlement,
        quantitySucceeded: succeeded,
        quantityFailed: order.quantityValid - succeeded,
        capturedAmount: split.capture,
        releasedAmount: split.release,
        completedAt: new Date(),
      },
    });
    if (saved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        tenantId: actor.tenantId,
        fromStatus: order.status,
        toStatus: nextOrder,
        messageCode: "order_settled",
        actorType: "user",
        actorId: actor.userId,
      },
    });
    await this.notifyCustomer(tx, actor.tenantId, order.customerId, "order.settled", "نتیجه سفارش ثبت شد", "وضعیت سفارش به‌روز شد.");
    await tx.outboxMessage.create({
      data: { tenantId: actor.tenantId, type: "order.settled", payload: { orderId: order.id } },
    });
    await tx.auditLog.create({
      data: {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorType: "user",
        action: "order.settle",
        entityType: "order",
        entityId: order.id,
        result: "success",
      },
    });
    return { id: order.id, replay: false };
  }

  private async refundIn(tx: AuthTransaction, actor: Actor, orderId: string, reason: string): Promise<CommerceResult> {
    const order = await tx.order.findFirst({ where: { id: orderId, tenantId: actor.tenantId } });
    if (order === null) {
      throw new DomainError("order_not_found");
    }
    const existing = await tx.refund.findUnique({ where: { orderId: order.id }, select: { id: true } });
    if (existing !== null) {
      return { id: existing.id, replay: true };
    }
    if (order.settlementStatus === settlementStatus.refunded) {
      return { id: order.id, replay: true };
    }
    if (order.settlementStatus !== settlementStatus.captured && order.settlementStatus !== settlementStatus.partiallyCaptured) {
      throw new DomainError("invalid_settlement_transition");
    }
    if (order.capturedAmount <= 0n) {
      throw new DomainError("invalid_settlement_transition");
    }
    const wallet = await this.ensureWallet(tx, actor.tenantId, order.customerId);
    await this.ledger.post(tx, {
      tenantId: actor.tenantId,
      walletId: wallet.id,
      idempotencyKey: `order:${order.id}:refund`,
      type: "refund",
      amount: order.capturedAmount,
      referenceType: "order",
      referenceId: order.id,
      reason,
      actorUserId: actor.userId,
      postings: createRefundPostings(order.capturedAmount),
    });
    const ledger = await tx.ledgerTransaction.findUnique({
      where: { tenantId_idempotencyKey: { tenantId: actor.tenantId, idempotencyKey: `order:${order.id}:refund` } },
      select: { id: true },
    });
    if (ledger === null) {
      throw new DomainError("wallet_conflict");
    }
    transitionSettlement(
      order.settlementStatus === settlementStatus.captured ? settlementStatus.captured : settlementStatus.partiallyCaptured,
      settlementStatus.refunded,
    );
    const refund = await tx.refund.create({
      data: {
        tenantId: actor.tenantId,
        orderId: order.id,
        amount: order.capturedAmount,
        reason,
        actorUserId: actor.userId,
        ledgerTransactionId: ledger.id,
      },
      select: { id: true },
    });
    const saved = await tx.order.updateMany({
      where: {
        id: order.id,
        tenantId: actor.tenantId,
        settlementStatus: { in: [settlementStatus.captured, settlementStatus.partiallyCaptured] },
      },
      data: { settlementStatus: settlementStatus.refunded },
    });
    if (saved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    await this.notifyCustomer(tx, actor.tenantId, order.customerId, "order.refunded", "مبلغ برگشت", "مبلغ گرفته‌شده به موجودی برگشت.");
    return { id: refund.id, replay: false };
  }

  private async createPaymentIn(
    tx: AuthTransaction,
    actor: Actor,
    customerId: string,
    paymentId: string,
    storageKey: string,
    input: { amount: bigint; note: string | null; mime: string; receipt: Uint8Array; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const existing = await tx.paymentRequest.findUnique({
      where: {
        tenantId_customerId_idempotencyKey: {
          tenantId: actor.tenantId,
          customerId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      select: { id: true },
    });
    if (existing !== null) {
      return { id: existing.id, replay: true };
    }
    const wallet = await this.ensureWallet(tx, actor.tenantId, customerId);
    await tx.paymentRequest.create({
      data: {
        id: paymentId,
        tenantId: actor.tenantId,
        customerId,
        walletId: wallet.id,
        amount: input.amount,
        status: paymentRequestStatus.pending,
        destinationSnapshot: { method: "manual" },
        customerNote: input.note,
        idempotencyKey: input.idempotencyKey,
        expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        receipt: {
          create: {
            storageKey,
            mime: input.mime,
            sizeBytes: input.receipt.byteLength,
            sha256: createHash("sha256").update(input.receipt).digest("hex"),
          },
        },
      },
    });
    return { id: paymentId, replay: false };
  }

  private async approveIn(tx: AuthTransaction, actor: Actor, paymentId: string): Promise<CommerceResult> {
    const payment = await tx.paymentRequest.findFirst({ where: { id: paymentId, tenantId: actor.tenantId } });
    if (payment === null) {
      throw new DomainError("payment_not_found");
    }
    if (payment.status === paymentRequestStatus.approved) {
      return { id: payment.id, replay: true };
    }
    if (payment.status !== paymentRequestStatus.pending) {
      throw new DomainError("invalid_settlement_transition");
    }
    const claimed = await tx.paymentRequest.updateMany({
      where: { id: payment.id, status: paymentRequestStatus.pending },
      data: { status: paymentRequestStatus.approved, reviewerUserId: actor.userId, reviewedAt: new Date() },
    });
    if (claimed.count !== 1) {
      return { id: payment.id, replay: true };
    }
    const customer = await tx.customer.findUnique({
      where: { id: payment.customerId },
      select: { userId: true, tenantId: true },
    });
    if (customer === null || customer.tenantId !== actor.tenantId) {
      throw new DomainError("payment_not_found");
    }
    await this.ledger.post(tx, {
      tenantId: actor.tenantId,
      walletId: payment.walletId,
      idempotencyKey: `payment:${payment.id}:approve`,
      type: "topup",
      amount: payment.amount,
      referenceType: "payment",
      referenceId: payment.id,
      reason: "manual receipt approval",
      actorUserId: actor.userId,
      postings: createTopupPostings(payment.amount),
    });
    await tx.notification.create({
      data: {
        tenantId: actor.tenantId,
        userId: customer.userId,
        type: "payment.approved",
        title: "پرداخت تأیید شد",
        body: "رسید دستی به موجودی اضافه شد.",
        payload: { paymentId: payment.id },
      },
    });
    await tx.outboxMessage.create({
      data: { tenantId: actor.tenantId, type: "payment.approved", payload: { paymentId: payment.id } },
    });
    await tx.auditLog.create({
      data: {
        tenantId: actor.tenantId,
        actorUserId: actor.userId,
        actorType: "user",
        action: "payment.approve",
        entityType: "payment",
        entityId: payment.id,
        result: "success",
      },
    });
    return { id: payment.id, replay: false };
  }

  private async ensureWallet(tx: AuthTransaction, tenantId: string, customerId: string): Promise<{ id: string }> {
    const found = await tx.wallet.findUnique({ where: { customerId }, select: { id: true, tenantId: true } });
    if (found !== null) {
      if (found.tenantId !== tenantId) {
        throw new DomainError("tenant_mismatch");
      }
      return { id: found.id };
    }
    return tx.wallet.create({
      data: { tenantId, customerId, availableAmount: 0n, reservedAmount: 0n },
      select: { id: true },
    });
  }

  private async requireStaff(actor: Actor): Promise<void> {
    const identity = await this.auth.identity(actor);
    if (identity.shell !== appShell.staff) {
      throw new DomainError("shell_forbidden");
    }
  }

  private async requireCustomer(actor: Actor): Promise<string> {
    const identity = await this.auth.identity(actor);
    if (identity.shell !== appShell.customer) {
      throw new DomainError("shell_forbidden");
    }
    const customer = await this.prisma.client.customer.findUnique({
      where: { userId: actor.userId },
      select: { id: true, tenantId: true },
    });
    if (customer === null || customer.tenantId !== actor.tenantId) {
      throw new DomainError("service_not_found");
    }
    return customer.id;
  }

  private async notifyCustomer(
    tx: AuthTransaction,
    tenantId: string,
    customerId: string,
    type: string,
    title: string,
    body: string,
  ): Promise<void> {
    const customer = await tx.customer.findFirst({
      where: { id: customerId, tenantId },
      select: { userId: true },
    });
    if (customer === null) {
      return;
    }
    await tx.notification.create({
      data: { tenantId, userId: customer.userId, type, title, body, payload: { customerId } },
    });
  }

  private pepper(): string {
    if (this.env.phonePepper === undefined) {
      throw new DomainError("cipher_key_invalid");
    }
    return this.env.phonePepper;
  }

  private async transaction<T>(work: (tx: AuthTransaction) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(work);
    } catch (error) {
      if (!isConflict(error)) {
        throw error;
      }
      return this.prisma.client.$transaction(work);
    }
  }
}

function knownOrderStatus(value: string): OrderStatus {
  for (const status of Object.values(orderStatus)) {
    if (status === value) {
      return status;
    }
  }
  throw new DomainError("invalid_order_transition");
}

function isConflict(error: unknown): boolean {
  if (error instanceof DomainError) {
    return error.code === "wallet_conflict";
  }
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  return error["code"] === "P2002";
}

function isUniqueViolation(error: unknown): boolean {
  return isConflict(error) && !(error instanceof DomainError);
}
