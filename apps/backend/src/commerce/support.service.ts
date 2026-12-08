import { Injectable } from "@nestjs/common";
import { DomainError } from "@tommember/domain";
import { ticketPriority, ticketStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { preview, ticketStatusView } from "../shell/shell-format.js";
import type { RowStatus } from "../shell/shell.types.js";
import { audit, ownCustomerId, requireCustomerId, type CommerceResult } from "./access.js";
import { NotifierService } from "./notifier.service.js";

export interface TicketThread {
  readonly id: string;
  readonly subject: string;
  readonly status: RowStatus;
  readonly createdAt: string;
  readonly closedAt: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly messages: readonly {
    readonly id: string;
    readonly body: string;
    readonly fromStaff: boolean;
    readonly mine: boolean;
    readonly author: string;
    readonly time: string;
  }[];
  readonly can: { readonly reply: boolean; readonly close: boolean };
}

const threadLimit = 200;

@Injectable()
export class SupportService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  async open(actor: Actor, input: { subject: string; body: string }): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await requireCustomerId(this.prisma.client, workspace);
    return this.prisma.client.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          tenantId: workspace.tenantId,
          customerId,
          subject: input.subject,
          priority: ticketPriority.normal,
          status: ticketStatus.open,
          messages: {
            create: { tenantId: workspace.tenantId, authorUserId: workspace.actor.userId, body: input.body },
          },
        },
        select: { id: true },
      });
      await this.notifier.staff(tx, workspace.tenantId, {
        type: "ticket.opened",
        title: "تیکت تازه",
        body: `${workspace.identity.displayName}: ${preview(input.subject, 80)}`,
        target: { kind: "ticket", id: created.id },
        telegram: `💬 تیکت تازه از ${workspace.identity.displayName}\n${preview(input.subject, 120)}\n${preview(input.body, 400)}`,
      });
      return { id: created.id, replay: false };
    });
  }

  async thread(actor: Actor, ticketId: string): Promise<TicketThread> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    const ticket = await this.prisma.client.ticket.findFirst({
      where: { id: ticketId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
      include: {
        customer: { select: { id: true, displayName: true, userId: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          take: threadLimit,
          select: { id: true, body: true, authorUserId: true, createdAt: true },
        },
      },
    });
    if (ticket === null) {
      throw new DomainError("ticket_not_found");
    }
    const closed = ticket.status === ticketStatus.closed;
    return {
      id: ticket.id,
      subject: ticket.subject,
      status: ticketStatusView(ticket.status),
      createdAt: ticket.createdAt.toISOString(),
      closedAt: ticket.closedAt === null ? null : ticket.closedAt.toISOString(),
      customer: workspace.staff ? { id: ticket.customer.id, name: ticket.customer.displayName } : null,
      messages: ticket.messages.map((message) => {
        const fromStaff = message.authorUserId !== ticket.customer.userId;
        return {
          id: message.id,
          body: message.body,
          fromStaff,
          mine: message.authorUserId === workspace.actor.userId,
          author: fromStaff ? "پشتیبانی" : ticket.customer.displayName,
          time: message.createdAt.toISOString(),
        };
      }),
      can: { reply: !closed, close: !closed },
    };
  }

  async reply(actor: Actor, ticketId: string, body: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    return this.prisma.client.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
        select: { id: true, subject: true, status: true, customerId: true, assigneeUserId: true },
      });
      if (ticket === null) {
        throw new DomainError("ticket_not_found");
      }
      if (ticket.status === ticketStatus.closed) {
        throw new DomainError("ticket_closed");
      }
      const message = await tx.ticketMessage.create({
        data: { ticketId: ticket.id, tenantId: workspace.tenantId, authorUserId: workspace.actor.userId, body },
        select: { id: true },
      });
      await tx.ticket.update({
        where: { id: ticket.id },
        data: {
          status: workspace.staff ? ticketStatus.pendingCustomer : ticketStatus.pendingStaff,
          ...(workspace.staff && ticket.assigneeUserId === null ? { assigneeUserId: workspace.actor.userId } : {}),
        },
      });
      if (workspace.staff) {
        await this.notifier.customer(tx, workspace.tenantId, ticket.customerId, {
          type: "ticket.message",
          title: "پاسخ پشتیبانی",
          body: preview(body, 120),
          target: { kind: "ticket", id: ticket.id },
          telegram: `💬 پاسخ پشتیبانی دربارهٔ «${preview(ticket.subject, 60)}»\n${preview(body, 600)}`,
        });
      } else {
        await this.notifier.staff(tx, workspace.tenantId, {
          type: "ticket.message",
          title: "پیام تازهٔ مشتری",
          body: `${workspace.identity.displayName}: ${preview(body, 100)}`,
          target: { kind: "ticket", id: ticket.id },
          telegram: `💬 پیام تازه از ${workspace.identity.displayName}\n«${preview(ticket.subject, 60)}»\n${preview(body, 600)}`,
        });
      }
      return { id: message.id, replay: false };
    });
  }

  async close(actor: Actor, ticketId: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    const customerId = await ownCustomerId(this.prisma.client, workspace);
    return this.prisma.client.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, tenantId: workspace.tenantId, ...(customerId === null ? {} : { customerId }) },
        select: { id: true, status: true, subject: true, customerId: true },
      });
      if (ticket === null) {
        throw new DomainError("ticket_not_found");
      }
      if (ticket.status === ticketStatus.closed) {
        return { id: ticket.id, replay: true };
      }
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { status: ticketStatus.closed, closedAt: new Date() },
      });
      await audit(tx, {
        tenantId: workspace.tenantId,
        actorUserId: workspace.actor.userId,
        action: "ticket.close",
        entityType: "ticket",
        entityId: ticket.id,
      });
      if (workspace.staff) {
        await this.notifier.customer(tx, workspace.tenantId, ticket.customerId, {
          type: "ticket.closed",
          title: "تیکت بسته شد",
          body: `گفتگوی «${preview(ticket.subject, 60)}» بسته شد.`,
          target: { kind: "ticket", id: ticket.id },
        });
      }
      return { id: ticket.id, replay: false };
    });
  }
}
