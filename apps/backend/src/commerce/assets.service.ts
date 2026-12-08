import { Inject, Injectable } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import { appShell, DomainError, encryptSecret, fingerprintSecret, formatCursor, parseCursor } from "@tommember/domain";
import { customerStatus, platformLimit, telegramSessionStatus, ticketPriority, ticketStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { BACKEND_ENV } from "../backend-env.js";
import { PrismaService } from "../prisma.service.js";
import type { CommerceResult } from "./commerce.service.js";

export interface SessionPage {
  readonly items: readonly {
    readonly id: string;
    readonly label: string;
    readonly phoneMask: string;
    readonly status: string;
    readonly createdAt: string;
  }[];
  readonly next: string | null;
}

@Injectable()
export class AssetsService {
  constructor(
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async createSession(actor: Actor, input: { label: string; session: string; phoneMask: string | null }): Promise<CommerceResult> {
    await this.requireStaff(actor);
    const key = this.cipherKey();
    const sealed = encryptSecret(input.session, key);
    const fingerprint = dbBytes(fingerprintSecret(input.session));
    const duplicate = await this.prisma.client.telegramSession.findFirst({
      where: { tenantId: actor.tenantId, fingerprint, deletedAt: null },
      select: { id: true },
    });
    if (duplicate !== null) {
      throw new DomainError("session_duplicate");
    }
    try {
      const created = await this.prisma.client.telegramSession.create({
        data: {
          tenantId: actor.tenantId,
          label: input.label,
          phoneMask: input.phoneMask,
          ciphertext: dbBytes(sealed.ciphertext),
          nonce: dbBytes(sealed.nonce),
          keyVersion: 1,
          fingerprint,
          status: telegramSessionStatus.pendingValidation,
          createdBy: actor.userId,
        },
        select: { id: true },
      });
      await this.prisma.client.auditLog.create({
        data: {
          tenantId: actor.tenantId,
          actorUserId: actor.userId,
          actorType: "user",
          action: "session.create",
          entityType: "telegram_session",
          entityId: created.id,
          result: "success",
        },
      });
      return { id: created.id, replay: false };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError("session_duplicate");
      }
      throw error;
    }
  }

  async listSessions(actor: Actor, cursor: string | undefined): Promise<SessionPage> {
    await this.requireStaff(actor);
    const parsed = cursor === undefined ? null : parseCursor(cursor);
    if (cursor !== undefined && parsed === null) {
      throw new DomainError("invalid_cursor");
    }
    const rows = await this.prisma.client.telegramSession.findMany({
      where: {
        tenantId: actor.tenantId,
        deletedAt: null,
        ...(parsed === null
          ? {}
          : {
              OR: [
                { createdAt: { lt: parsed.createdAt } },
                { AND: [{ createdAt: parsed.createdAt }, { id: { lt: parsed.id } }] },
              ],
            }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: platformLimit.pageSizeDefault,
      select: { id: true, label: true, phoneMask: true, status: true, createdAt: true },
    });
    const last = rows[rows.length - 1];
    return {
      items: rows.map((row) => ({
        id: row.id,
        label: row.label,
        phoneMask: row.phoneMask ?? "",
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      })),
      next: rows.length === platformLimit.pageSizeDefault && last !== undefined ? formatCursor(last) : null,
    };
  }

  async createProxy(
    actor: Actor,
    input: { host: string; port: number; username: string | null; password: string | null },
  ): Promise<CommerceResult> {
    await this.requireStaff(actor);
    const key = this.cipherKey();
    const sealed = input.password === null ? null : encryptSecret(input.password, key);
    const created = await onceUnique(() =>
      this.prisma.client.$transaction(async (tx) => {
        await tx.proxyConfig.updateMany({
          where: { tenantId: actor.tenantId, isActive: true },
          data: { isActive: false },
        });
        return tx.proxyConfig.create({
          data: {
            tenantId: actor.tenantId,
            host: input.host,
            port: input.port,
            username: input.username,
            passwordCiphertext: sealed === null ? null : dbBytes(sealed.ciphertext),
            passwordNonce: sealed === null ? null : dbBytes(sealed.nonce),
            isActive: true,
            updatedBy: actor.userId,
          },
          select: { id: true },
        });
      }),
    );
    return { id: created.id, replay: false };
  }

  async listProxies(actor: Actor): Promise<readonly { id: string; host: string; port: number; active: boolean }[]> {
    await this.requireStaff(actor);
    const rows = await this.prisma.client.proxyConfig.findMany({
      where: { tenantId: actor.tenantId },
      orderBy: { createdAt: "desc" },
      take: platformLimit.pageSizeDefault,
      select: { id: true, host: true, port: true, isActive: true },
    });
    return rows.map((row) => ({ id: row.id, host: row.host, port: row.port, active: row.isActive }));
  }

  async openTicket(actor: Actor, input: { subject: string; body: string }): Promise<CommerceResult> {
    const customerId = await this.requireCustomer(actor);
    const created = await this.prisma.client.ticket.create({
      data: {
        tenantId: actor.tenantId,
        customerId,
        subject: input.subject,
        priority: ticketPriority.normal,
        status: ticketStatus.open,
        messages: {
          create: {
            tenantId: actor.tenantId,
            authorUserId: actor.userId,
            body: input.body,
          },
        },
      },
      select: { id: true },
    });
    return { id: created.id, replay: false };
  }

  async addMessage(actor: Actor, ticketId: string, body: string): Promise<CommerceResult> {
    const identity = await this.auth.identity(actor);
    const ticket = await this.prisma.client.ticket.findFirst({
      where: { id: ticketId, tenantId: actor.tenantId },
      select: {
        id: true,
        customerId: true,
        status: true,
        assigneeUserId: true,
        customer: { select: { userId: true, tenantId: true } },
      },
    });
    if (ticket === null || ticket.status === ticketStatus.closed || ticket.customer.tenantId !== actor.tenantId) {
      throw new DomainError("ticket_not_found");
    }
    if (identity.shell === appShell.customer) {
      const customer = await this.prisma.client.customer.findUnique({
        where: { userId: actor.userId },
        select: { id: true, tenantId: true },
      });
      if (customer === null || customer.tenantId !== actor.tenantId || customer.id !== ticket.customerId) {
        throw new DomainError("ticket_not_found");
      }
    }
    const message = await this.prisma.client.ticketMessage.create({
      data: { ticketId: ticket.id, tenantId: actor.tenantId, authorUserId: actor.userId, body },
      select: { id: true },
    });
    await this.prisma.client.ticket.update({
      where: { id: ticket.id },
      data: { status: identity.shell === appShell.staff ? ticketStatus.pendingCustomer : ticketStatus.pendingStaff },
    });
    const recipient = identity.shell === appShell.staff ? ticket.customer.userId : ticket.assigneeUserId;
    if (recipient !== null && recipient !== actor.userId) {
      await this.prisma.client.notification.create({
        data: {
          tenantId: actor.tenantId,
          userId: recipient,
          type: "ticket.message",
          title: "پیام تازه",
          body: "یک پیام روی تیکت ثبت شد.",
          payload: { ticketId: ticket.id },
        },
      });
    }
    return { id: message.id, replay: false };
  }

  private cipherKey(): string {
    if (this.env.sessionCipherKey === undefined) {
      throw new DomainError("cipher_key_invalid");
    }
    return this.env.sessionCipherKey;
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
      select: { id: true, tenantId: true, status: true },
    });
    if (customer === null || customer.tenantId !== actor.tenantId || customer.status !== customerStatus.active) {
      throw new DomainError("service_not_found");
    }
    return customer.id;
  }
}

function dbBytes(value: Uint8Array) {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error["code"] === "P2002";
}

async function onceUnique<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
    try {
      return await work();
    } catch (again) {
      if (isUniqueViolation(again)) {
        throw new DomainError("record_duplicate");
      }
      throw again;
    }
  }
}
