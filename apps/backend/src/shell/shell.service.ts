import { Injectable } from "@nestjs/common";
import { appShell, DomainError } from "@tommember/domain";
import type { ShellSection } from "@tommember/validation";
import type { Actor, IdentityView } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";
import {
  customerStatusLabel,
  formatCount,
  formatTehran,
  formatToman,
  formatWindow,
  listLimit,
  orderStatusLabel,
  sessionStatusLabel,
  shown,
  ticketOpenFilter,
} from "./shell-format.js";
import { sectionAllowed, sectionTitle } from "./sections.js";
import type { ShellLine, ShellRow, ShellView } from "./shell.types.js";

interface OwnedCustomer {
  readonly id: string;
  readonly displayName: string;
  readonly status: string;
}

interface ListedOrder {
  readonly id: string;
  readonly status: string;
  readonly quantitySubmitted: number;
  readonly quantitySucceeded: number;
  readonly totalPrice: bigint;
  readonly createdAt: Date;
  readonly service: { readonly name: string };
  readonly customer?: { readonly displayName: string };
}

@Injectable()
export class ShellService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async view(actor: Actor, section: ShellSection): Promise<ShellView> {
    const identity = await this.auth.identity(actor);
    if (!sectionAllowed(identity.shell, section)) {
      throw new DomainError("shell_forbidden");
    }
    if (section === "account") {
      return this.account(identity);
    }
    if (section === "home") {
      return identity.shell === appShell.staff ? this.staffHome(actor, identity) : this.customerHome(actor, identity);
    }
    if (section === "orders") {
      return identity.shell === appShell.staff ? this.staffOrders(actor) : this.customerOrders(actor);
    }
    if (section === "wallet") {
      return this.wallet(actor);
    }
    if (section === "customers") {
      return this.customers(actor);
    }
    return this.sessions(actor);
  }

  private account(identity: IdentityView): ShellView {
    return view("account", [
      { label: "نام", value: shown(identity.displayName, "کاربر") },
      { label: "مجموعه", value: shown(identity.tenantName, "مجموعه") },
      { label: "پوسته", value: identity.shell === appShell.staff ? "حساب کارکنان" : "حساب مشتری" },
      { label: "نام کاربری", value: identity.username === null ? "ندارد" : `@${identity.username}` },
    ]);
  }

  private async customerHome(actor: Actor, identity: IdentityView): Promise<ShellView> {
    const customer = await this.ownCustomer(actor);
    const tenantId = actor.tenantId;
    const [orders, tickets, wallet] = await Promise.all([
      customer === null
        ? Promise.resolve(0)
        : this.prisma.client.order.count({ where: { tenantId, customerId: customer.id } }),
      customer === null
        ? Promise.resolve(0)
        : this.prisma.client.ticket.count({
            where: { tenantId, customerId: customer.id, status: ticketOpenFilter() },
          }),
      customer === null
        ? Promise.resolve(null)
        : this.prisma.client.wallet.findFirst({
            where: { tenantId, customerId: customer.id },
            select: { availableAmount: true, reservedAmount: true },
          }),
    ]);
    return view("home", [
      { label: "نام", value: shown(identity.displayName, "کاربر") },
      { label: "مجموعه", value: shown(identity.tenantName, "مجموعه") },
      { label: "سفارش‌ها", value: formatCount(orders) },
      { label: "تیکت‌های باز", value: formatCount(tickets) },
      { label: "موجودی", value: wallet === null ? "ساخته نشده" : formatToman(wallet.availableAmount) },
      { label: "رزرو", value: wallet === null ? "ساخته نشده" : formatToman(wallet.reservedAmount) },
    ]);
  }

  private async staffHome(actor: Actor, identity: IdentityView): Promise<ShellView> {
    const tenantId = actor.tenantId;
    const [customers, orders, sessions, tickets] = await Promise.all([
      this.prisma.client.customer.count({ where: { tenantId } }),
      this.prisma.client.order.count({ where: { tenantId } }),
      this.prisma.client.telegramSession.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.client.ticket.count({ where: { tenantId, status: ticketOpenFilter() } }),
    ]);
    return view("home", [
      { label: "نام", value: shown(identity.displayName, "کاربر") },
      { label: "مجموعه", value: shown(identity.tenantName, "مجموعه") },
      { label: "مشتری‌ها", value: formatCount(customers) },
      { label: "سفارش‌ها", value: formatCount(orders) },
      { label: "نشست‌ها", value: formatCount(sessions) },
      { label: "تیکت‌های باز", value: formatCount(tickets) },
    ]);
  }

  private async customerOrders(actor: Actor): Promise<ShellView> {
    const customer = await this.ownCustomer(actor);
    if (customer === null) {
      return view("orders", [{ label: "پرونده", value: "یافت نشد" }]);
    }
    const where = { tenantId: actor.tenantId, customerId: customer.id };
    const [total, orders] = await Promise.all([
      this.prisma.client.order.count({ where }),
      this.prisma.client.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: listLimit(),
        select: orderSelect,
      }),
    ]);
    return view("orders", countLines(total), orders.map((order) => orderRow(order, shown(order.service.name, "خدمت"))));
  }

  private async staffOrders(actor: Actor): Promise<ShellView> {
    const where = { tenantId: actor.tenantId };
    const [total, orders] = await Promise.all([
      this.prisma.client.order.count({ where }),
      this.prisma.client.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: listLimit(),
        select: { ...orderSelect, customer: { select: { displayName: true } } },
      }),
    ]);
    return view(
      "orders",
      countLines(total),
      orders.map((order) =>
        orderRow(order, `${shown(order.customer.displayName, "مشتری")} · ${shown(order.service.name, "خدمت")}`),
      ),
    );
  }

  private async wallet(actor: Actor): Promise<ShellView> {
    const customer = await this.ownCustomer(actor);
    if (customer === null) {
      return view("wallet", [{ label: "پرونده", value: "یافت نشد" }]);
    }
    const wallet = await this.prisma.client.wallet.findFirst({
      where: { tenantId: actor.tenantId, customerId: customer.id },
      select: { availableAmount: true, reservedAmount: true },
    });
    if (wallet === null) {
      return view("wallet", [{ label: "کیف پول", value: "ساخته نشده" }]);
    }
    return view("wallet", [
      { label: "موجودی", value: formatToman(wallet.availableAmount) },
      { label: "رزرو", value: formatToman(wallet.reservedAmount) },
    ]);
  }

  private async customers(actor: Actor): Promise<ShellView> {
    const where = { tenantId: actor.tenantId };
    const [total, customers] = await Promise.all([
      this.prisma.client.customer.count({ where }),
      this.prisma.client.customer.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: listLimit(),
        select: { id: true, displayName: true, status: true },
      }),
    ]);
    return view(
      "customers",
      countLines(total),
      customers.map((customer) => ({
        id: customer.id,
        title: shown(customer.displayName, "مشتری"),
        detail: customerStatusLabel(customer.status),
      })),
    );
  }

  private async sessions(actor: Actor): Promise<ShellView> {
    const where = { tenantId: actor.tenantId, deletedAt: null };
    const [total, sessions] = await Promise.all([
      this.prisma.client.telegramSession.count({ where }),
      this.prisma.client.telegramSession.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: listLimit(),
        select: { id: true, label: true, phoneMask: true, status: true, createdAt: true },
      }),
    ]);
    return view(
      "sessions",
      countLines(total),
      sessions.map((session) => ({
        id: session.id,
        title: shown(session.label, "بدون برچسب"),
        detail: sessionDetail(session.phoneMask, session.status, session.createdAt),
      })),
    );
  }

  private async ownCustomer(actor: Actor): Promise<OwnedCustomer | null> {
    const customer = await this.prisma.client.customer.findUnique({
      where: { userId: actor.userId },
      select: { id: true, tenantId: true, displayName: true, status: true },
    });
    if (customer === null || customer.tenantId !== actor.tenantId) {
      return null;
    }
    return { id: customer.id, displayName: customer.displayName, status: customer.status };
  }
}

const orderSelect = {
  id: true,
  status: true,
  quantitySubmitted: true,
  quantitySucceeded: true,
  totalPrice: true,
  createdAt: true,
  service: { select: { name: true } },
};

function view(section: ShellSection, lines: readonly ShellLine[], rows: readonly ShellRow[] = []): ShellView {
  return { section, title: sectionTitle(section), lines, rows };
}

function countLines(total: number): readonly ShellLine[] {
  const window = formatWindow(total);
  const lines: ShellLine[] = [{ label: "تعداد", value: formatCount(total) }];
  if (window !== null) {
    lines.push({ label: "فهرست", value: window });
  }
  return lines;
}

function orderRow(order: ListedOrder, title: string): ShellRow {
  return {
    id: order.id,
    title,
    detail: [
      orderStatusLabel(order.status),
      `${formatCount(order.quantitySucceeded)} از ${formatCount(order.quantitySubmitted)}`,
      formatToman(order.totalPrice),
      formatTehran(order.createdAt),
    ].join(" · "),
  };
}

function sessionDetail(phoneMask: string | null, status: string, createdAt: Date): string {
  const parts = [sessionStatusLabel(status), formatTehran(createdAt)];
  if (phoneMask !== null && phoneMask.length > 0) {
    parts.unshift(phoneMask);
  }
  return parts.join(" · ");
}
