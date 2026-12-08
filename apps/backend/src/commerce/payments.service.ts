import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Injectable } from "@nestjs/common";
import type { AuthTransaction } from "@tommember/database";
import { acceptReceipt, createTopupPostings, DomainError, sniffReceipt } from "@tommember/domain";
import { paymentRequestStatus } from "@tommember/shared";
import type { Actor, Workspace } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { formatToman, paymentStatusView } from "../shell/shell-format.js";
import type { RowStatus } from "../shell/shell.types.js";
import {
  audit,
  ensureWallet,
  inTransaction,
  isUniqueViolation,
  ownCustomerId,
  requireCustomerId,
  requireStaff,
  type CommerceResult,
} from "./access.js";
import { LedgerBook } from "./ledger-book.js";
import { NotifierService } from "./notifier.service.js";

const receiptDir = fileURLToPath(new URL("../../../../data/receipts", import.meta.url));
const destinationKey = "payment.destination";

export interface PaymentDetail {
  readonly id: string;
  readonly amount: string;
  readonly status: RowStatus;
  readonly note: string | null;
  readonly reviewNote: string | null;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly receipt: { readonly mime: string; readonly sizeBytes: number } | null;
  readonly can: { readonly approve: boolean; readonly reject: boolean };
}

export interface PaymentDestination {
  readonly configured: boolean;
  readonly cardNumber: string | null;
  readonly holder: string | null;
  readonly bank: string | null;
  readonly sheba: string | null;
  readonly note: string | null;
}

export interface ReceiptFile {
  readonly mime: string;
  readonly bytes: Buffer;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerBook,
    private readonly notifier: NotifierService,
  ) {}

  async create(
    actor: Actor,
    input: { amount: bigint; note: string | null; receipt: Uint8Array; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await requireCustomerId(this.prisma.client, workspace);
    if (input.amount <= 0n) {
      throw new DomainError("amount_not_positive");
    }
    const mime = acceptReceipt(input.receipt);
    const paymentId = randomUUID();
    const storageKey = `${paymentId}.bin`;
    await mkdir(receiptDir, { recursive: true });
    const filePath = path.join(receiptDir, storageKey);
    await writeFile(filePath, input.receipt);
    try {
      const created = await inTransaction(this.prisma.client, (tx) =>
        this.createIn(tx, workspace, customerId, paymentId, storageKey, mime, input),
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

  async detail(actor: Actor, paymentId: string): Promise<PaymentDetail> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    const payment = await this.prisma.client.paymentRequest.findFirst({
      where: { id: paymentId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
      include: {
        customer: { select: { id: true, displayName: true } },
        receipt: { select: { mime: true, sizeBytes: true } },
      },
    });
    if (payment === null) {
      throw new DomainError("payment_not_found");
    }
    const pending = payment.status === paymentRequestStatus.pending;
    return {
      id: payment.id,
      amount: payment.amount.toString(),
      status: paymentStatusView(payment.status),
      note: payment.customerNote,
      reviewNote: payment.reviewNote,
      createdAt: payment.createdAt.toISOString(),
      reviewedAt: payment.reviewedAt === null ? null : payment.reviewedAt.toISOString(),
      customer: workspace.staff ? { id: payment.customer.id, name: payment.customer.displayName } : null,
      receipt: payment.receipt === null ? null : { mime: payment.receipt.mime, sizeBytes: payment.receipt.sizeBytes },
      can: { approve: workspace.staff && pending, reject: workspace.staff && pending },
    };
  }

  /** The stored receipt bytes. The content type comes from the bytes, never from the upload. */
  async receipt(actor: Actor, paymentId: string): Promise<ReceiptFile> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    const payment = await this.prisma.client.paymentRequest.findFirst({
      where: { id: paymentId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
      select: { receipt: { select: { storageKey: true } } },
    });
    if (payment === null || payment.receipt === null || !/^[0-9a-f-]{36}\.bin$/.test(payment.receipt.storageKey)) {
      throw new DomainError("receipt_not_found");
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(path.join(receiptDir, payment.receipt.storageKey));
    } catch {
      throw new DomainError("receipt_not_found");
    }
    return { mime: sniffReceipt(bytes) ?? "application/octet-stream", bytes };
  }

  async approve(actor: Actor, paymentId: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return inTransaction(this.prisma.client, (tx) => this.approveIn(tx, workspace, paymentId));
  }

  async reject(actor: Actor, paymentId: string, note: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return inTransaction(this.prisma.client, async (tx) => {
      const payment = await tx.paymentRequest.findFirst({ where: { id: paymentId, tenantId: workspace.tenantId } });
      if (payment === null) {
        throw new DomainError("payment_not_found");
      }
      if (payment.status === paymentRequestStatus.rejected) {
        return { id: payment.id, replay: true };
      }
      if (payment.status !== paymentRequestStatus.pending) {
        throw new DomainError("payment_not_pending");
      }
      const claimed = await tx.paymentRequest.updateMany({
        where: { id: payment.id, status: paymentRequestStatus.pending },
        data: {
          status: paymentRequestStatus.rejected,
          reviewerUserId: workspace.actor.userId,
          reviewNote: note,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw new DomainError("payment_not_pending");
      }
      await audit(tx, {
        tenantId: workspace.tenantId,
        actorUserId: workspace.actor.userId,
        action: "payment.reject",
        entityType: "payment",
        entityId: payment.id,
      });
      await this.notifier.customer(tx, workspace.tenantId, payment.customerId, {
        type: "payment.rejected",
        title: "رسید تأیید نشد",
        body: `رسید ${formatToman(payment.amount)} رد شد. ${note}`,
        target: { kind: "payment", id: payment.id },
        telegram: `❌ رسید ${formatToman(payment.amount)} تأیید نشد.\nدلیل: ${note}\nاگر فکر می‌کنید اشتباهی پیش آمده، از بخش پشتیبانی پیام بدهید.`,
      });
      return { id: payment.id, replay: false };
    });
  }

  async destination(actor: Actor): Promise<PaymentDestination> {
    const workspace = await this.auth.workspace(actor);
    const row = await this.prisma.client.systemSetting.findFirst({
      where: { tenantId: workspace.tenantId, key: destinationKey },
      select: { value: true },
    });
    return readDestination(row?.value);
  }

  async saveDestination(
    actor: Actor,
    input: { cardNumber: string; holder: string; bank: string | null; sheba: string | null; note: string | null },
  ): Promise<PaymentDestination> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const value = {
      cardNumber: input.cardNumber,
      holder: input.holder,
      bank: input.bank,
      sheba: input.sheba,
      note: input.note,
    };
    const write = () =>
      this.prisma.client.$transaction(async (tx) => {
        const existing = await tx.systemSetting.findFirst({
          where: { tenantId: workspace.tenantId, key: destinationKey },
          select: { id: true },
        });
        if (existing === null) {
          await tx.systemSetting.create({
            data: { tenantId: workspace.tenantId, key: destinationKey, value, updatedBy: workspace.actor.userId },
          });
        } else {
          await tx.systemSetting.update({
            where: { id: existing.id },
            data: { value, updatedBy: workspace.actor.userId },
          });
        }
        await audit(tx, {
          tenantId: workspace.tenantId,
          actorUserId: workspace.actor.userId,
          action: "settings.payment",
          entityType: "setting",
          entityId: destinationKey,
        });
      });
    try {
      await write();
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      await write();
    }
    return readDestination(value);
  }

  private async createIn(
    tx: AuthTransaction,
    workspace: Workspace,
    customerId: string,
    paymentId: string,
    storageKey: string,
    mime: string,
    input: { amount: bigint; note: string | null; receipt: Uint8Array; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const existing = await tx.paymentRequest.findUnique({
      where: {
        tenantId_customerId_idempotencyKey: { tenantId, customerId, idempotencyKey: input.idempotencyKey },
      },
      select: { id: true },
    });
    if (existing !== null) {
      return { id: existing.id, replay: true };
    }
    const wallet = await ensureWallet(tx, tenantId, customerId);
    const destination = await tx.systemSetting.findFirst({
      where: { tenantId, key: destinationKey },
      select: { value: true },
    });
    const snapshot = readDestination(destination?.value);
    await tx.paymentRequest.create({
      data: {
        id: paymentId,
        tenantId,
        customerId,
        walletId: wallet.id,
        amount: input.amount,
        status: paymentRequestStatus.pending,
        destinationSnapshot: {
          method: "manual",
          cardNumber: snapshot.cardNumber,
          holder: snapshot.holder,
        },
        customerNote: input.note,
        idempotencyKey: input.idempotencyKey,
        expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        receipt: {
          create: {
            storageKey,
            mime,
            sizeBytes: input.receipt.byteLength,
            sha256: createHash("sha256").update(input.receipt).digest("hex"),
          },
        },
      },
    });
    await this.notifier.staff(tx, tenantId, {
      type: "payment.submitted",
      title: "رسید تازه برای بررسی",
      body: `${workspace.identity.displayName} · ${formatToman(input.amount)}`,
      target: { kind: "payment", id: paymentId },
      telegram: `🧾 رسید تازه برای بررسی\n${workspace.identity.displayName} · ${formatToman(input.amount)}`,
    });
    return { id: paymentId, replay: false };
  }

  private async approveIn(tx: AuthTransaction, workspace: Workspace, paymentId: string): Promise<CommerceResult> {
    const tenantId = workspace.tenantId;
    const payment = await tx.paymentRequest.findFirst({ where: { id: paymentId, tenantId } });
    if (payment === null) {
      throw new DomainError("payment_not_found");
    }
    if (payment.status === paymentRequestStatus.approved) {
      return { id: payment.id, replay: true };
    }
    if (payment.status !== paymentRequestStatus.pending) {
      throw new DomainError("payment_not_pending");
    }
    const claimed = await tx.paymentRequest.updateMany({
      where: { id: payment.id, status: paymentRequestStatus.pending },
      data: { status: paymentRequestStatus.approved, reviewerUserId: workspace.actor.userId, reviewedAt: new Date() },
    });
    if (claimed.count !== 1) {
      return { id: payment.id, replay: true };
    }
    await this.ledger.post(tx, {
      tenantId,
      walletId: payment.walletId,
      idempotencyKey: `payment:${payment.id}:approve`,
      type: "topup",
      amount: payment.amount,
      referenceType: "payment",
      referenceId: payment.id,
      reason: "manual receipt approval",
      actorUserId: workspace.actor.userId,
      postings: createTopupPostings(payment.amount),
    });
    await tx.outboxMessage.create({
      data: { tenantId, type: "payment.approved", payload: { paymentId: payment.id } },
    });
    await audit(tx, {
      tenantId,
      actorUserId: workspace.actor.userId,
      action: "payment.approve",
      entityType: "payment",
      entityId: payment.id,
    });
    const wallet = await tx.wallet.findUnique({ where: { id: payment.walletId }, select: { availableAmount: true } });
    const balance = wallet === null ? "" : `\nموجودی فعلی: ${formatToman(wallet.availableAmount)}`;
    await this.notifier.customer(tx, tenantId, payment.customerId, {
      type: "payment.approved",
      title: "رسید تأیید شد",
      body: `${formatToman(payment.amount)} به کیف پول اضافه شد.`,
      target: { kind: "payment", id: payment.id },
      telegram: `✅ رسید شما تأیید شد\n${formatToman(payment.amount)} به کیف پول اضافه شد.${balance}`,
    });
    return { id: payment.id, replay: false };
  }
}

function readDestination(value: unknown): PaymentDestination {
  const empty: PaymentDestination = {
    configured: false,
    cardNumber: null,
    holder: null,
    bank: null,
    sheba: null,
    note: null,
  };
  if (typeof value !== "object" || value === null) {
    return empty;
  }
  const cardNumber = textOf(value, "cardNumber");
  const holder = textOf(value, "holder");
  return {
    configured: cardNumber !== null && holder !== null,
    cardNumber,
    holder,
    bank: textOf(value, "bank"),
    sheba: textOf(value, "sheba"),
    note: textOf(value, "note"),
  };
}

function textOf(value: object, key: string): string | null {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key && typeof entryValue === "string" && entryValue.length > 0) {
      return entryValue;
    }
  }
  return null;
}
