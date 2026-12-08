import { Injectable } from "@nestjs/common";
import { activeOrderStatusList } from "@tommember/domain";
import { paymentRequestStatus, ticketStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../prisma.service.js";

export interface NotificationTarget {
  readonly kind: "order" | "payment" | "ticket" | "customer";
  readonly id: string;
}

export interface NotificationItem {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly time: string;
  readonly read: boolean;
  readonly target: NotificationTarget | null;
}

export interface Pulse {
  readonly unread: number;
  readonly latest: NotificationItem | null;
  /** Counts that need attention, keyed by the section that shows them. */
  readonly badges: Readonly<Record<string, number>>;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async list(actor: Actor): Promise<{ readonly unread: number; readonly items: readonly NotificationItem[] }> {
    const [unread, rows] = await Promise.all([
      this.unread(actor),
      this.prisma.client.notification.findMany({
        where: { tenantId: actor.tenantId, userId: actor.userId },
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { id: true, type: true, title: true, body: true, payload: true, readAt: true, createdAt: true },
      }),
    ]);
    return { unread, items: rows.map(toItem) };
  }

  async readAll(actor: Actor): Promise<{ readonly unread: number }> {
    await this.prisma.client.notification.updateMany({
      where: { tenantId: actor.tenantId, userId: actor.userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { unread: 0 };
  }

  unread(actor: Actor): Promise<number> {
    return this.prisma.client.notification.count({
      where: { tenantId: actor.tenantId, userId: actor.userId, readAt: null },
    });
  }

  async pulse(actor: Actor): Promise<Pulse> {
    const workspace = await this.auth.workspace(actor);
    const [unread, latest] = await Promise.all([
      this.unread(actor),
      this.prisma.client.notification.findFirst({
        where: { tenantId: actor.tenantId, userId: actor.userId },
        orderBy: { createdAt: "desc" },
        select: { id: true, type: true, title: true, body: true, payload: true, readAt: true, createdAt: true },
      }),
    ]);
    const tenantId = workspace.tenantId;
    let badges: Record<string, number>;
    if (workspace.staff) {
      const [payments, tickets, orders] = await Promise.all([
        this.prisma.client.paymentRequest.count({ where: { tenantId, status: paymentRequestStatus.pending } }),
        this.prisma.client.ticket.count({
          where: { tenantId, status: { in: [ticketStatus.open, ticketStatus.pendingStaff] } },
        }),
        this.prisma.client.order.count({ where: { tenantId, status: { in: [...activeOrderStatusList()] } } }),
      ]);
      badges = { payments, tickets, orders };
    } else {
      const customer = await this.prisma.client.customer.findUnique({
        where: { userId: actor.userId },
        select: { id: true },
      });
      const tickets =
        customer === null
          ? 0
          : await this.prisma.client.ticket.count({
              where: { tenantId, customerId: customer.id, status: ticketStatus.pendingCustomer },
            });
      badges = { tickets };
    }
    return { unread, latest: latest === null ? null : toItem(latest), badges };
  }
}

function toItem(row: {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  readonly payload: unknown;
  readonly readAt: Date | null;
  readonly createdAt: Date;
}): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    time: row.createdAt.toISOString(),
    read: row.readAt !== null,
    target: readTarget(row.payload),
  };
}

/** Reads the deep-link target. Older rows carried a bare paymentId or customerId instead. */
function readTarget(payload: unknown): NotificationTarget | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const entries = new Map<string, unknown>(Object.entries(payload));
  const target = entries.get("target");
  if (typeof target === "object" && target !== null) {
    const fields = new Map<string, unknown>(Object.entries(target));
    const kind = fields.get("kind");
    const id = fields.get("id");
    if (
      (kind === "order" || kind === "payment" || kind === "ticket" || kind === "customer") &&
      typeof id === "string"
    ) {
      return { kind, id };
    }
  }
  for (const [key, kind] of [
    ["orderId", "order"],
    ["paymentId", "payment"],
    ["ticketId", "ticket"],
  ] as const) {
    const id = entries.get(key);
    if (typeof id === "string") {
      return { kind, id };
    }
  }
  return null;
}
