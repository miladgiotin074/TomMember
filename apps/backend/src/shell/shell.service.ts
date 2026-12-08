import { Injectable } from "@nestjs/common";
import { activeOrderStatusList, DomainError, formatCursor, parseCursor, type KeyedRow } from "@tommember/domain";
import { customerStatus, paymentRequestStatus, platformLimit, telegramSessionStatus, ticketStatus } from "@tommember/shared";
import type { ListFilter, ShellSection } from "@tommember/validation";
import type { Workspace } from "../auth/auth.types.js";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import {
  auditActionLabel,
  auditEntityLabel,
  auditResultView,
  customerStatusView,
  formatCount,
  formatToman,
  handle,
  ledgerView,
  orderStatusView,
  paymentStatusView,
  preview,
  serviceStatusView,
  sessionErrorLabel,
  sessionStatusView,
  shown,
  startOfTehranDay,
  ticketOpenFilter,
  ticketStatusView,
} from "./shell-format.js";
import { sectionAllowed, sectionTitle } from "./sections.js";
import type { ShellFilter, ShellLine, ShellRow, ShellView, Tone } from "./shell.types.js";

const pageSize = platformLimit.pageSizeDefault;
const homeQueueSize = 5;

interface ViewQuery {
  readonly cursor?: string | undefined;
  readonly filter?: ListFilter | undefined;
}

interface ListedOrder {
  readonly id: string;
  readonly status: string;
  readonly settlementStatus: string;
  readonly quantityValid: number;
  readonly quantitySucceeded: number;
  readonly totalPrice: bigint;
  readonly createdAt: Date;
  readonly service: { readonly name: string };
  readonly customer: { readonly displayName: string };
}

const orderSelect = {
  id: true,
  status: true,
  settlementStatus: true,
  quantityValid: true,
  quantitySucceeded: true,
  totalPrice: true,
  createdAt: true,
  service: { select: { name: true } },
  customer: { select: { displayName: true } },
} as const;

@Injectable()
export class ShellService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async view(actor: Actor, section: ShellSection, query: ViewQuery = {}): Promise<ShellView> {
    const workspace = await this.auth.workspace(actor);
    if (!sectionAllowed(workspace.identity.shell, section)) {
      throw new DomainError("shell_forbidden");
    }
    if (section === "account") return this.account(workspace);
    if (section === "home") return workspace.staff ? this.staffHome(workspace) : this.customerHome(workspace);
    if (section === "orders") return this.orders(workspace, query);
    if (section === "wallet") return this.wallet(workspace, query);
    if (section === "payments") return this.payments(workspace, query);
    if (section === "tickets") return this.tickets(workspace, query);
    if (section === "customers") return this.customers(workspace, query);
    if (section === "services") return this.services(workspace);
    if (section === "sessions") return this.sessions(workspace, query);
    return this.audit(workspace, query);
  }

  private account(workspace: Workspace): ShellView {
    const identity = workspace.identity;
    return view("account", [
      line("name", "نام", shown(identity.displayName, "کاربر")),
      line("username", "نام کاربری", identity.username === null ? "ندارد" : handle(identity.username)),
      line("tenant", "مجموعه", shown(identity.tenantName, "مجموعه")),
      line("role", "نوع حساب", workspace.staff ? "کارکنان" : "مشتری"),
    ]);
  }

  private async customerHome(workspace: Workspace): Promise<ShellView> {
    const customerId = await this.customerIdOf(workspace);
    const tenantId = workspace.tenantId;
    if (customerId === null) {
      return view("home", [line("available", "موجودی قابل استفاده", formatToman(0n))]);
    }
    const [wallet, activeOrders, openTickets, pendingPayments, recent] = await Promise.all([
      this.prisma.client.wallet.findUnique({
        where: { customerId },
        select: { availableAmount: true, reservedAmount: true },
      }),
      this.prisma.client.order.count({
        where: { tenantId, customerId, status: { in: [...activeOrderStatusList()] } },
      }),
      this.prisma.client.ticket.count({ where: { tenantId, customerId, status: ticketOpenFilter() } }),
      this.prisma.client.paymentRequest.count({
        where: { tenantId, customerId, status: paymentRequestStatus.pending },
      }),
      this.prisma.client.order.findMany({
        where: { tenantId, customerId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: homeQueueSize,
        select: orderSelect,
      }),
    ]);
    return view(
      "home",
      [
        line("available", "موجودی قابل استفاده", formatToman(wallet?.availableAmount ?? 0n)),
        line("reserved", "رزرو سفارش‌های باز", formatToman(wallet?.reservedAmount ?? 0n)),
        line("activeOrders", "سفارش در جریان", formatCount(activeOrders), activeOrders > 0 ? "info" : null, "orders"),
        line("openTickets", "گفتگوی باز", formatCount(openTickets), null, "tickets"),
        line("pendingPayments", "رسید در انتظار", formatCount(pendingPayments), pendingPayments > 0 ? "warning" : null, "wallet"),
      ],
      recent.map((order) => orderRow(order, false, "سفارش‌های اخیر")),
    );
  }

  private async staffHome(workspace: Workspace): Promise<ShellView> {
    const tenantId = workspace.tenantId;
    const today = startOfTehranDay(new Date());
    const [
      pendingPayments,
      activeOrders,
      waitingTickets,
      customers,
      sessions,
      healthySessions,
      revenue,
      refunds,
      topups,
      paymentQueue,
      orderQueue,
      ticketQueue,
    ] = await Promise.all([
      this.prisma.client.paymentRequest.count({ where: { tenantId, status: paymentRequestStatus.pending } }),
      this.prisma.client.order.count({ where: { tenantId, status: { in: [...activeOrderStatusList()] } } }),
      this.prisma.client.ticket.count({
        where: { tenantId, status: { in: [ticketStatus.open, ticketStatus.pendingStaff] } },
      }),
      this.prisma.client.customer.count({ where: { tenantId } }),
      this.prisma.client.telegramSession.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.client.telegramSession.count({
        where: { tenantId, deletedAt: null, status: telegramSessionStatus.active },
      }),
      this.prisma.client.ledgerTransaction.aggregate({
        where: { tenantId, type: "capture", createdAt: { gte: today } },
        _sum: { amount: true },
      }),
      this.prisma.client.ledgerTransaction.aggregate({
        where: { tenantId, type: "refund", createdAt: { gte: today } },
        _sum: { amount: true },
      }),
      this.prisma.client.ledgerTransaction.aggregate({
        where: { tenantId, type: "topup", createdAt: { gte: today } },
        _sum: { amount: true },
      }),
      this.prisma.client.paymentRequest.findMany({
        where: { tenantId, status: paymentRequestStatus.pending },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: homeQueueSize,
        select: {
          id: true,
          amount: true,
          status: true,
          customerNote: true,
          reviewNote: true,
          createdAt: true,
          customer: { select: { displayName: true } },
        },
      }),
      this.prisma.client.order.findMany({
        where: { tenantId, status: { in: [...activeOrderStatusList()] } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: homeQueueSize,
        select: orderSelect,
      }),
      this.prisma.client.ticket.findMany({
        where: { tenantId, status: { in: [ticketStatus.open, ticketStatus.pendingStaff] } },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: homeQueueSize,
        select: ticketSelect,
      }),
    ]);
    const earned = (revenue._sum.amount ?? 0n) - (refunds._sum.amount ?? 0n);
    return view(
      "home",
      [
        line("pendingPayments", "رسید در انتظار", formatCount(pendingPayments), pendingPayments > 0 ? "warning" : "positive", "payments"),
        line("activeOrders", "سفارش باز", formatCount(activeOrders), activeOrders > 0 ? "info" : null, "orders"),
        line("waitingTickets", "تیکت منتظر پاسخ", formatCount(waitingTickets), waitingTickets > 0 ? "warning" : null, "tickets"),
        line("customers", "مشتری", formatCount(customers), null, "customers"),
        line(
          "sessions",
          "نشست سالم",
          `${formatCount(healthySessions)} از ${formatCount(sessions)}`,
          sessions > 0 && healthySessions === 0 ? "negative" : null,
          "sessions",
        ),
        line("revenueToday", "درآمد امروز", formatToman(earned), earned > 0n ? "positive" : null),
        line("topupsToday", "شارژ امروز", formatToman(topups._sum.amount ?? 0n)),
      ],
      [
        ...paymentQueue.map((payment) => paymentRow(payment, true, "رسیدهای در انتظار بررسی")),
        ...orderQueue.map((order) => orderRow(order, true, "سفارش‌های باز")),
        ...ticketQueue.map((ticket) => ticketRow(ticket, true, "تیکت‌های منتظر پاسخ")),
      ],
    );
  }

  private async orders(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const customerId = workspace.staff ? null : await this.customerIdOf(workspace);
    const filter = pickFilter(query.filter, workspace.staff ? "active" : "all", ["active", "done", "all"]);
    if (!workspace.staff && customerId === null) {
      return view("orders", [], [], { filter, filters: orderFilters(workspace.staff) });
    }
    const active = [...activeOrderStatusList()];
    const where = {
      tenantId: workspace.tenantId,
      ...(customerId === null ? {} : { customerId }),
      ...(filter === "active" ? { status: { in: active } } : filter === "done" ? { status: { notIn: active } } : {}),
    };
    const cursor = readCursor(query.cursor);
    const [total, rows] = await Promise.all([
      this.prisma.client.order.count({ where }),
      this.prisma.client.order.findMany({
        where: { ...where, ...before("createdAt", cursor) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: pageSize,
        select: orderSelect,
      }),
    ]);
    return view("orders", [countLine(total)], rows.map((order) => orderRow(order, workspace.staff, null)), {
      next: nextCursor(rows, (row) => row.createdAt),
      filter,
      filters: orderFilters(workspace.staff),
    });
  }

  private async wallet(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const customerId = await this.customerIdOf(workspace);
    if (customerId === null) {
      return view("wallet", [line("available", "موجودی قابل استفاده", formatToman(0n))]);
    }
    const wallet = await this.prisma.client.wallet.findUnique({
      where: { customerId },
      select: { id: true, availableAmount: true, reservedAmount: true },
    });
    const cursor = readCursor(query.cursor);
    const rows =
      wallet === null
        ? []
        : await this.prisma.client.ledgerTransaction.findMany({
            where: { tenantId: workspace.tenantId, walletId: wallet.id, ...before("createdAt", cursor) },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: pageSize,
            select: { id: true, type: true, amount: true, availableAfter: true, createdAt: true, reason: true },
          });
    return view(
      "wallet",
      [
        line("available", "موجودی قابل استفاده", formatToman(wallet?.availableAmount ?? 0n)),
        line("reserved", "رزرو سفارش‌های باز", formatToman(wallet?.reservedAmount ?? 0n)),
      ],
      rows.map((entry) => {
        const kind = ledgerView(entry.type);
        const signed = kind.sign === -1 ? -entry.amount : entry.amount;
        const manual = entry.type === "adjustment_credit" || entry.type === "adjustment_debit";
        return {
          id: entry.id,
          kind: "ledger",
          title: kind.label,
          subtitle: manual ? preview(entry.reason, 80) : `موجودی بعد: ${formatToman(entry.availableAfter)}`,
          amount: kind.sign === 0 ? entry.amount.toString() : signed.toString(),
          status:
            kind.sign === 0
              ? { code: entry.type, label: entry.type === "reserve" ? "رزرو" : "آزاد", tone: "neutral" }
              : null,
          time: entry.createdAt.toISOString(),
          group: null,
        } satisfies ShellRow;
      }),
      { next: nextCursor(rows, (row) => row.createdAt) },
    );
  }

  private async payments(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const customerId = workspace.staff ? null : await this.customerIdOf(workspace);
    const filter = pickFilter(query.filter, workspace.staff ? "pending" : "all", ["pending", "all"]);
    const filters: ShellFilter[] = workspace.staff
      ? [option("pending", "در انتظار"), option("all", "همه")]
      : [option("all", "همه"), option("pending", "در انتظار")];
    if (!workspace.staff && customerId === null) {
      return view("payments", [], [], { filter, filters });
    }
    const where = {
      tenantId: workspace.tenantId,
      ...(customerId === null ? {} : { customerId }),
      ...(filter === "pending" ? { status: paymentRequestStatus.pending } : {}),
    };
    const cursor = readCursor(query.cursor);
    const [total, rows] = await Promise.all([
      this.prisma.client.paymentRequest.count({ where }),
      this.prisma.client.paymentRequest.findMany({
        where: { ...where, ...before("createdAt", cursor) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: pageSize,
        select: {
          id: true,
          amount: true,
          status: true,
          customerNote: true,
          reviewNote: true,
          createdAt: true,
          customer: { select: { displayName: true } },
        },
      }),
    ]);
    return view("payments", [countLine(total)], rows.map((payment) => paymentRow(payment, workspace.staff, null)), {
      next: nextCursor(rows, (row) => row.createdAt),
      filter,
      filters,
    });
  }

  private async tickets(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const customerId = workspace.staff ? null : await this.customerIdOf(workspace);
    const filter = pickFilter(query.filter, workspace.staff ? "open" : "all", ["open", "closed", "all"]);
    const filters: ShellFilter[] = workspace.staff
      ? [option("open", "باز"), option("closed", "بسته"), option("all", "همه")]
      : [option("all", "همه"), option("open", "باز"), option("closed", "بسته")];
    if (!workspace.staff && customerId === null) {
      return view("tickets", [], [], { filter, filters });
    }
    const where = {
      tenantId: workspace.tenantId,
      ...(customerId === null ? {} : { customerId }),
      ...(filter === "open" ? { status: ticketOpenFilter() } : filter === "closed" ? { status: ticketStatus.closed } : {}),
    };
    const cursor = readCursor(query.cursor);
    const [total, rows] = await Promise.all([
      this.prisma.client.ticket.count({ where }),
      this.prisma.client.ticket.findMany({
        where: { ...where, ...before("updatedAt", cursor) },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: pageSize,
        select: ticketSelect,
      }),
    ]);
    return view("tickets", [countLine(total)], rows.map((ticket) => ticketRow(ticket, workspace.staff, null)), {
      next: nextCursor(rows, (row) => row.updatedAt),
      filter,
      filters,
    });
  }

  private async customers(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const filter = pickFilter(query.filter, "all", ["all", "blocked"]);
    const where = {
      tenantId: workspace.tenantId,
      ...(filter === "blocked" ? { status: customerStatus.blocked } : {}),
    };
    const cursor = readCursor(query.cursor);
    const [total, rows] = await Promise.all([
      this.prisma.client.customer.count({ where }),
      this.prisma.client.customer.findMany({
        where: { ...where, ...before("createdAt", cursor) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: pageSize,
        select: {
          id: true,
          displayName: true,
          status: true,
          createdAt: true,
          user: { select: { username: true } },
          wallet: { select: { availableAmount: true } },
          _count: { select: { orders: true } },
        },
      }),
    ]);
    return view(
      "customers",
      [countLine(total)],
      rows.map((customer) => ({
        id: customer.id,
        kind: "customer",
        title: shown(customer.displayName, "مشتری"),
        subtitle: [
          customer.user.username === null ? null : handle(customer.user.username),
          `${formatCount(customer._count.orders)} سفارش`,
        ]
          .filter((part) => part !== null)
          .join(" · "),
        amount: (customer.wallet?.availableAmount ?? 0n).toString(),
        status: customer.status === customerStatus.active ? null : customerStatusView(customer.status),
        time: customer.createdAt.toISOString(),
        group: null,
      })),
      {
        next: nextCursor(rows, (row) => row.createdAt),
        filter,
        filters: [option("all", "همه"), option("blocked", "مسدود")],
      },
    );
  }

  private async services(workspace: Workspace): Promise<ShellView> {
    const rows = await this.prisma.client.service.findMany({
      where: { tenantId: workspace.tenantId },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: platformLimit.pageSizeMax,
      select: { id: true, code: true, name: true, unitPrice: true, minQuantity: true, maxQuantity: true, status: true },
    });
    return view(
      "services",
      [countLine(rows.length)],
      rows.map((service) => ({
        id: service.id,
        kind: "service",
        title: shown(service.name, "خدمت"),
        subtitle: `${service.code} · ${formatCount(service.minQuantity)} تا ${formatCount(service.maxQuantity)} شماره`,
        amount: service.unitPrice.toString(),
        status: serviceStatusView(service.status),
        time: null,
        group: null,
      })),
    );
  }

  private async sessions(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    const tenantId = workspace.tenantId;
    const where = { tenantId, deletedAt: null };
    const cursor = readCursor(query.cursor);
    const [total, healthy, invalid, proxy, rows] = await Promise.all([
      this.prisma.client.telegramSession.count({ where }),
      this.prisma.client.telegramSession.count({ where: { ...where, status: telegramSessionStatus.active } }),
      this.prisma.client.telegramSession.count({
        where: { ...where, status: { in: [telegramSessionStatus.invalid, telegramSessionStatus.banned] } },
      }),
      this.prisma.client.proxyConfig.findFirst({
        where: { tenantId, isActive: true },
        select: { host: true, port: true, lastOk: true },
      }),
      this.prisma.client.telegramSession.findMany({
        where: { ...where, ...before("createdAt", cursor) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: pageSize,
        select: { id: true, label: true, phoneMask: true, status: true, lastErrorCode: true, createdAt: true },
      }),
    ]);
    return view(
      "sessions",
      [
        line("total", "نشست ثبت‌شده", formatCount(total)),
        line("healthy", "سالم", formatCount(healthy), healthy > 0 ? "positive" : null),
        line("invalid", "نامعتبر", formatCount(invalid), invalid > 0 ? "negative" : null),
        line(
          "proxy",
          "پروکسی فعال",
          proxy === null ? "تنظیم نشده" : `${proxy.host}:${proxy.port}`,
          proxy === null ? "warning" : proxy.lastOk === false ? "negative" : null,
        ),
      ],
      rows.map((session) => ({
        id: session.id,
        kind: "session",
        title: shown(session.label, "بدون برچسب"),
        subtitle:
          [session.phoneMask, sessionErrorLabel(session.lastErrorCode)]
            .filter((part): part is string => part !== null && part.length > 0)
            .join(" · ") || null,
        amount: null,
        status: sessionStatusView(session.status),
        time: session.createdAt.toISOString(),
        group: null,
      })),
      { next: nextCursor(rows, (row) => row.createdAt) },
    );
  }

  private async audit(workspace: Workspace, query: ViewQuery): Promise<ShellView> {
    let beforeId: bigint | null = null;
    if (query.cursor !== undefined) {
      if (!/^\d{1,19}$/.test(query.cursor)) {
        throw new DomainError("invalid_cursor");
      }
      beforeId = BigInt(query.cursor);
    }
    const rows = await this.prisma.client.auditLog.findMany({
      where: {
        OR: [{ tenantId: { in: [workspace.tenantId, workspace.actor.tenantId] } }, { tenantId: null }],
        ...(beforeId === null ? {} : { id: { lt: beforeId } }),
      },
      orderBy: { id: "desc" },
      take: pageSize,
      select: { id: true, action: true, result: true, entityType: true, actorType: true, createdAt: true },
    });
    const last = rows[rows.length - 1];
    return view(
      "audit",
      [],
      rows.map((row) => ({
        id: row.id.toString(),
        kind: "audit",
        title: auditActionLabel(row.action),
        subtitle: `${auditEntityLabel(row.entityType)}${row.actorType === "anonymous" ? " · بدون ورود" : ""}`,
        amount: null,
        status: auditResultView(row.result),
        time: row.createdAt.toISOString(),
        group: null,
      })),
      { next: rows.length === pageSize && last !== undefined ? last.id.toString() : null },
    );
  }

  private async customerIdOf(workspace: Workspace): Promise<string | null> {
    const customer = await this.prisma.client.customer.findUnique({
      where: { userId: workspace.actor.userId },
      select: { id: true, tenantId: true },
    });
    if (customer === null || customer.tenantId !== workspace.tenantId) {
      return null;
    }
    return customer.id;
  }
}

const ticketSelect = {
  id: true,
  subject: true,
  status: true,
  updatedAt: true,
  customer: { select: { displayName: true } },
  messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true } },
} as const;

function view(
  section: ShellSection,
  lines: readonly ShellLine[],
  rows: readonly ShellRow[] = [],
  extra: { next?: string | null; filter?: string | null; filters?: readonly ShellFilter[] } = {},
): ShellView {
  return {
    section,
    title: sectionTitle(section),
    lines,
    rows,
    next: extra.next ?? null,
    filter: extra.filter ?? null,
    filters: extra.filters ?? [],
  };
}

function line(
  key: string,
  label: string,
  value: string,
  tone: Tone | null = null,
  target: ShellSection | null = null,
): ShellLine {
  return { key, label, value, tone, target };
}

function countLine(total: number): ShellLine {
  return line("count", "تعداد", formatCount(total));
}

function option(key: string, label: string): ShellFilter {
  return { key, label };
}

function orderFilters(staff: boolean): readonly ShellFilter[] {
  return staff
    ? [option("active", "باز"), option("done", "پایان‌یافته"), option("all", "همه")]
    : [option("all", "همه"), option("active", "در جریان"), option("done", "پایان‌یافته")];
}

function pickFilter(requested: ListFilter | undefined, fallback: ListFilter, allowed: readonly ListFilter[]): ListFilter {
  return requested !== undefined && allowed.includes(requested) ? requested : fallback;
}

function readCursor(cursor: string | undefined): KeyedRow | null {
  if (cursor === undefined) {
    return null;
  }
  const parsed = parseCursor(cursor);
  if (parsed === null) {
    throw new DomainError("invalid_cursor");
  }
  return parsed;
}

function before(field: "createdAt" | "updatedAt", cursor: KeyedRow | null) {
  if (cursor === null) {
    return {};
  }
  return {
    OR: [{ [field]: { lt: cursor.createdAt } }, { [field]: cursor.createdAt, id: { lt: cursor.id } }],
  };
}

function nextCursor<T extends { readonly id: string }>(rows: readonly T[], time: (row: T) => Date): string | null {
  const last = rows[rows.length - 1];
  if (rows.length < pageSize || last === undefined) {
    return null;
  }
  return formatCursor({ createdAt: time(last), id: last.id });
}

function orderRow(order: ListedOrder, staff: boolean, group: string | null): ShellRow {
  const settled = order.quantitySucceeded > 0 || !activeOrderStatusList().some((status) => status === order.status);
  const count = settled
    ? `${formatCount(order.quantitySucceeded)} از ${formatCount(order.quantityValid)} انجام شد`
    : `${formatCount(order.quantityValid)} شماره`;
  return {
    id: order.id,
    kind: "order",
    title: staff ? shown(order.customer.displayName, "مشتری") : shown(order.service.name, "خدمت"),
    subtitle: staff ? `${shown(order.service.name, "خدمت")} · ${count}` : count,
    amount: order.totalPrice.toString(),
    status: orderStatusView(order.status),
    time: order.createdAt.toISOString(),
    group,
  };
}

function paymentRow(
  payment: {
    readonly id: string;
    readonly amount: bigint;
    readonly status: string;
    readonly customerNote: string | null;
    readonly reviewNote: string | null;
    readonly createdAt: Date;
    readonly customer: { readonly displayName: string };
  },
  staff: boolean,
  group: string | null,
): ShellRow {
  const note = payment.status === paymentRequestStatus.rejected ? payment.reviewNote : payment.customerNote;
  return {
    id: payment.id,
    kind: "payment",
    title: staff ? shown(payment.customer.displayName, "مشتری") : "شارژ با رسید",
    subtitle: note === null || note.trim().length === 0 ? null : preview(note, 80),
    amount: payment.amount.toString(),
    status: paymentStatusView(payment.status),
    time: payment.createdAt.toISOString(),
    group,
  };
}

function ticketRow(
  ticket: {
    readonly id: string;
    readonly subject: string;
    readonly status: string;
    readonly updatedAt: Date;
    readonly customer: { readonly displayName: string };
    readonly messages: readonly { readonly body: string }[];
  },
  staff: boolean,
  group: string | null,
): ShellRow {
  const last = ticket.messages[0]?.body;
  const lastText = last === undefined ? null : preview(last, 80);
  return {
    id: ticket.id,
    kind: "ticket",
    title: shown(ticket.subject, "بدون موضوع"),
    subtitle: staff
      ? [shown(ticket.customer.displayName, "مشتری"), lastText].filter((part) => part !== null).join(": ")
      : lastText,
    amount: null,
    status: ticketStatusView(ticket.status),
    time: ticket.updatedAt.toISOString(),
    group,
  };
}
