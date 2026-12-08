import { Injectable } from "@nestjs/common";
import {
  activeOrderStatusList,
  createAdjustmentCreditPostings,
  createAdjustmentDebitPostings,
  DomainError,
} from "@tommember/domain";
import { customerStatus, paymentRequestStatus, userStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { customerStatusView, formatCount, formatToman, orderStatusView, ticketOpenFilter } from "../shell/shell-format.js";
import type { RowStatus, ShellRow } from "../shell/shell.types.js";
import { audit, ensureWallet, inTransaction, requireStaff, type CommerceResult } from "./access.js";
import { LedgerBook } from "./ledger-book.js";
import { NotifierService } from "./notifier.service.js";

export interface CustomerDetail {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly telegramId: string;
  readonly status: RowStatus;
  readonly joinedAt: string;
  readonly lastSeenAt: string | null;
  readonly wallet: { readonly available: string; readonly reserved: string };
  readonly counts: {
    readonly orders: number;
    readonly activeOrders: number;
    readonly openTickets: number;
    readonly pendingPayments: number;
  };
  readonly recentOrders: readonly ShellRow[];
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerBook,
    private readonly notifier: NotifierService,
  ) {}

  async detail(actor: Actor, customerId: string): Promise<CustomerDetail> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const tenantId = workspace.tenantId;
    const customer = await this.prisma.client.customer.findFirst({
      where: { id: customerId, tenantId },
      include: {
        user: { select: { username: true, telegramUserId: true, lastSeenAt: true } },
        wallet: { select: { availableAmount: true, reservedAmount: true } },
      },
    });
    if (customer === null) {
      throw new DomainError("customer_not_found");
    }
    const [orders, activeOrders, openTickets, pendingPayments, recent] = await Promise.all([
      this.prisma.client.order.count({ where: { tenantId, customerId } }),
      this.prisma.client.order.count({ where: { tenantId, customerId, status: { in: [...activeOrderStatusList()] } } }),
      this.prisma.client.ticket.count({ where: { tenantId, customerId, status: ticketOpenFilter() } }),
      this.prisma.client.paymentRequest.count({ where: { tenantId, customerId, status: paymentRequestStatus.pending } }),
      this.prisma.client.order.findMany({
        where: { tenantId, customerId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
        select: {
          id: true,
          status: true,
          quantityValid: true,
          totalPrice: true,
          createdAt: true,
          service: { select: { name: true } },
        },
      }),
    ]);
    return {
      id: customer.id,
      name: customer.displayName,
      username: customer.user.username,
      telegramId: customer.user.telegramUserId.toString(),
      status: customerStatusView(customer.status),
      joinedAt: customer.createdAt.toISOString(),
      lastSeenAt: customer.user.lastSeenAt === null ? null : customer.user.lastSeenAt.toISOString(),
      wallet: {
        available: (customer.wallet?.availableAmount ?? 0n).toString(),
        reserved: (customer.wallet?.reservedAmount ?? 0n).toString(),
      },
      counts: { orders, activeOrders, openTickets, pendingPayments },
      recentOrders: recent.map((order) => ({
        id: order.id,
        kind: "order",
        title: order.service.name,
        subtitle: `${formatCount(order.quantityValid)} شماره`,
        amount: order.totalPrice.toString(),
        status: orderStatusView(order.status),
        time: order.createdAt.toISOString(),
        group: null,
      })),
    };
  }

  async adjust(
    actor: Actor,
    customerId: string,
    input: { direction: "credit" | "debit"; amount: bigint; reason: string; idempotencyKey: string },
  ): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    if (input.amount <= 0n) {
      throw new DomainError("amount_not_positive");
    }
    const tenantId = workspace.tenantId;
    return inTransaction(this.prisma.client, async (tx) => {
      const customer = await tx.customer.findFirst({ where: { id: customerId, tenantId }, select: { id: true } });
      if (customer === null) {
        throw new DomainError("customer_not_found");
      }
      const key = `adjust:${customer.id}:${input.idempotencyKey}`;
      const replay = await tx.ledgerTransaction.findUnique({
        where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: key } },
        select: { id: true },
      });
      if (replay !== null) {
        return { id: replay.id, replay: true };
      }
      const wallet = await ensureWallet(tx, tenantId, customer.id);
      const credit = input.direction === "credit";
      await this.ledger.post(tx, {
        tenantId,
        walletId: wallet.id,
        idempotencyKey: key,
        type: credit ? "adjustment_credit" : "adjustment_debit",
        amount: input.amount,
        referenceType: "customer",
        referenceId: customer.id,
        reason: input.reason,
        actorUserId: workspace.actor.userId,
        postings: credit ? createAdjustmentCreditPostings(input.amount) : createAdjustmentDebitPostings(input.amount),
      });
      const entry = await tx.ledgerTransaction.findUnique({
        where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: key } },
        select: { id: true },
      });
      await audit(tx, {
        tenantId,
        actorUserId: workspace.actor.userId,
        action: "customer.adjust",
        entityType: "customer",
        entityId: customer.id,
        metadata: { direction: input.direction, amount: input.amount.toString() },
      });
      await this.notifier.customer(tx, tenantId, customer.id, {
        type: credit ? "wallet.credit" : "wallet.debit",
        title: credit ? "افزایش موجودی" : "کسر از موجودی",
        body: `${formatToman(input.amount)} · ${input.reason}`,
        target: null,
        telegram: `${credit ? "➕" : "➖"} ${formatToman(input.amount)} ${credit ? "به موجودی شما اضافه شد" : "از موجودی شما کسر شد"}.\nتوضیح: ${input.reason}`,
      });
      return { id: entry?.id ?? customer.id, replay: false };
    });
  }

  /** Blocking locks both the customer record and the Telegram login, and ends open sessions. */
  async setStatus(actor: Actor, customerId: string, status: "active" | "blocked", reason: string | null): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const tenantId = workspace.tenantId;
    return this.prisma.client.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
        select: { id: true, userId: true, status: true },
      });
      if (customer === null) {
        throw new DomainError("customer_not_found");
      }
      const blocked = status === "blocked";
      if (customer.status === (blocked ? customerStatus.blocked : customerStatus.active)) {
        return { id: customer.id, replay: true };
      }
      await tx.customer.update({
        where: { id: customer.id },
        data: { status: blocked ? customerStatus.blocked : customerStatus.active },
      });
      await tx.user.update({
        where: { id: customer.userId },
        data: {
          status: blocked ? userStatus.blocked : userStatus.active,
          blockedReason: blocked ? reason : null,
          ...(blocked ? { tokenVersion: { increment: 1 } } : {}),
        },
      });
      if (blocked) {
        await tx.authSession.updateMany({
          where: { userId: customer.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await audit(tx, {
        tenantId,
        actorUserId: workspace.actor.userId,
        action: blocked ? "customer.block" : "customer.unblock",
        entityType: "customer",
        entityId: customer.id,
      });
      return { id: customer.id, replay: false };
    });
  }
}
