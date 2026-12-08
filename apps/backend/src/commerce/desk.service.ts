import { Injectable } from "@nestjs/common";
import { appShell, DomainError } from "@tommember/domain";
import type { DeskSection } from "@tommember/validation";
import { paymentRequestStatus, ticketStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import { formatCount, formatTehran, formatToman, shown, paymentStatusLabel, ticketStatusLabel } from "../shell/shell-format.js";
import { sectionTitle } from "../shell/sections.js";
import type { ShellView } from "../shell/shell.types.js";

@Injectable()
export class DeskService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async view(actor: Actor, section: DeskSection): Promise<ShellView> {
    const identity = await this.auth.identity(actor);
    if (section === "dashboard" || section === "audit") {
      if (identity.shell !== appShell.staff) {
        throw new DomainError("shell_forbidden");
      }
    }
    if (section === "dashboard") {
      return this.dashboard(actor, section);
    }
    if (section === "payments") {
      return this.payments(actor, identity.shell, section);
    }
    if (section === "tickets") {
      return this.tickets(actor, identity.shell, section);
    }
    return this.audit(actor, section);
  }

  async ordersCsv(actor: Actor): Promise<string> {
    const identity = await this.auth.identity(actor);
    if (identity.shell !== appShell.staff) {
      throw new DomainError("shell_forbidden");
    }
    const rows = await this.prisma.client.order.findMany({
      where: { tenantId: actor.tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 5000,
      select: {
        id: true,
        status: true,
        settlementStatus: true,
        quantityValid: true,
        quantitySucceeded: true,
        totalPrice: true,
        createdAt: true,
      },
    });
    const header = ["id", "status", "settlement", "valid", "succeeded", "total", "createdAt"];
    const lines = [header.join(",")];
    for (const row of rows) {
      lines.push(
        [
          cell(row.id),
          cell(row.status),
          cell(row.settlementStatus),
          cell(String(row.quantityValid)),
          cell(String(row.quantitySucceeded)),
          cell(row.totalPrice.toString()),
          cell(row.createdAt.toISOString()),
        ].join(","),
      );
    }
    return `\uFEFF${lines.join("\n")}`;
  }

  private async dashboard(actor: Actor, section: DeskSection): Promise<ShellView> {
    const [customers, orders, sessions, openTickets, pendingPayments] = await Promise.all([
      this.prisma.client.customer.count({ where: { tenantId: actor.tenantId } }),
      this.prisma.client.order.count({ where: { tenantId: actor.tenantId, status: { in: ["pending", "queued", "processing", "paused"] } } }),
      this.prisma.client.telegramSession.count({ where: { tenantId: actor.tenantId, deletedAt: null } }),
      this.prisma.client.ticket.count({ where: { tenantId: actor.tenantId, status: { not: ticketStatus.closed } } }),
      this.prisma.client.paymentRequest.count({ where: { tenantId: actor.tenantId, status: paymentRequestStatus.pending } }),
    ]);
    return {
      section,
      title: sectionTitle(section),
      lines: [
        { label: "مشتری‌ها", value: formatCount(customers) },
        { label: "سفارش فعال", value: formatCount(orders) },
        { label: "نشست‌ها", value: formatCount(sessions) },
        { label: "تیکت باز", value: formatCount(openTickets) },
        { label: "رسید در انتظار", value: formatCount(pendingPayments) },
      ],
      rows: [],
    };
  }

  private async payments(actor: Actor, shell: "customer" | "staff", section: DeskSection): Promise<ShellView> {
    const customerId = shell === "customer" ? await this.ownCustomer(actor) : null;
    const rows = await this.prisma.client.paymentRequest.findMany({
      where: { tenantId: actor.tenantId, ...(customerId === null ? {} : { customerId }) },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, amount: true, status: true, createdAt: true },
    });
    return {
      section,
      title: sectionTitle(section),
      lines: [{ label: "تعداد", value: formatCount(rows.length) }],
      rows: rows.map((row) => ({
        id: row.id,
        title: formatToman(row.amount),
        detail: `${paymentStatusLabel(row.status)} · ${formatTehran(row.createdAt)}`,
      })),
    };
  }

  private async tickets(actor: Actor, shell: "customer" | "staff", section: DeskSection): Promise<ShellView> {
    const customerId = shell === "customer" ? await this.ownCustomer(actor) : null;
    const rows = await this.prisma.client.ticket.findMany({
      where: { tenantId: actor.tenantId, ...(customerId === null ? {} : { customerId }) },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, subject: true, status: true, updatedAt: true },
    });
    return {
      section,
      title: sectionTitle(section),
      lines: [{ label: "تعداد", value: formatCount(rows.length) }],
      rows: rows.map((row) => ({
        id: row.id,
        title: shown(row.subject, "بدون موضوع"),
        detail: `${ticketStatusLabel(row.status)} · ${formatTehran(row.updatedAt)}`,
      })),
    };
  }

  private async audit(actor: Actor, section: DeskSection): Promise<ShellView> {
    const rows = await this.prisma.client.auditLog.findMany({
      where: { tenantId: actor.tenantId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, action: true, result: true, entityType: true, createdAt: true },
    });
    return {
      section,
      title: sectionTitle(section),
      lines: [{ label: "تعداد", value: formatCount(rows.length) }],
      rows: rows.map((row) => ({
        id: row.id.toString(),
        title: shown(row.action, "رویداد"),
        detail: `${shown(row.result, "نامشخص")} · ${shown(row.entityType, "رکورد")} · ${formatTehran(row.createdAt)}`,
      })),
    };
  }

  private async ownCustomer(actor: Actor): Promise<string> {
    const customer = await this.prisma.client.customer.findUnique({
      where: { userId: actor.userId },
      select: { id: true, tenantId: true },
    });
    if (customer === null || customer.tenantId !== actor.tenantId) {
      throw new DomainError("service_not_found");
    }
    return customer.id;
  }

  async unread(actor: Actor): Promise<number> {
    return this.prisma.client.notification.count({
      where: { tenantId: actor.tenantId, userId: actor.userId, readAt: null },
    });
  }
}

function cell(value: string): string {
  const guarded = value.startsWith("=") || value.startsWith("+") || value.startsWith("-") || value.startsWith("@") ? `'${value}` : value;
  return `"${guarded.replaceAll("\"", "\"\"")}"`;
}
