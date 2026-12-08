import { Inject, Injectable } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import { DomainError, encryptSecret, fingerprintSecret, formatCursor, parseCursor } from "@tommember/domain";
import { platformLimit, telegramSessionStatus } from "@tommember/shared";
import type { Actor } from "../auth/auth.types.js";
import { AuthService } from "../auth/auth.service.js";
import { BACKEND_ENV } from "../backend-env.js";
import { PrismaService } from "../prisma.service.js";
import { audit, isUniqueViolation, requireStaff, type CommerceResult } from "./access.js";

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

export interface ProxyItem {
  readonly id: string;
  readonly host: string;
  readonly port: number;
  readonly hasAuth: boolean;
  readonly active: boolean;
  readonly lastOk: boolean | null;
  readonly lastCheckedAt: string | null;
}

@Injectable()
export class AssetsService {
  constructor(
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  async createSession(actor: Actor, input: { label: string; session: string; phoneMask: string | null }): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const key = this.cipherKey();
    const sealed = encryptSecret(input.session, key);
    const fingerprint = dbBytes(fingerprintSecret(input.session));
    const duplicate = await this.prisma.client.telegramSession.findFirst({
      where: { tenantId: workspace.tenantId, fingerprint, deletedAt: null },
      select: { id: true },
    });
    if (duplicate !== null) {
      throw new DomainError("session_duplicate");
    }
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.telegramSession.create({
          data: {
            tenantId: workspace.tenantId,
            label: input.label,
            phoneMask: input.phoneMask,
            ciphertext: dbBytes(sealed.ciphertext),
            nonce: dbBytes(sealed.nonce),
            keyVersion: 1,
            fingerprint,
            status: telegramSessionStatus.pendingValidation,
            createdBy: workspace.actor.userId,
          },
          select: { id: true },
        });
        await audit(tx, {
          tenantId: workspace.tenantId,
          actorUserId: workspace.actor.userId,
          action: "session.create",
          entityType: "telegram_session",
          entityId: created.id,
        });
        return { id: created.id, replay: false };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DomainError("session_duplicate");
      }
      throw error;
    }
  }

  async deleteSession(actor: Actor, sessionId: string): Promise<CommerceResult> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    return this.prisma.client.$transaction(async (tx) => {
      const session = await tx.telegramSession.findFirst({
        where: { id: sessionId, tenantId: workspace.tenantId },
        select: { id: true, deletedAt: true },
      });
      if (session === null) {
        throw new DomainError("session_not_found");
      }
      if (session.deletedAt !== null) {
        return { id: session.id, replay: true };
      }
      await tx.telegramSession.update({
        where: { id: session.id },
        data: { deletedAt: new Date(), status: telegramSessionStatus.inactive, leasedByWorkerId: null, leaseExpiresAt: null },
      });
      await audit(tx, {
        tenantId: workspace.tenantId,
        actorUserId: workspace.actor.userId,
        action: "session.delete",
        entityType: "telegram_session",
        entityId: session.id,
      });
      return { id: session.id, replay: false };
    });
  }

  async listSessions(actor: Actor, cursor: string | undefined): Promise<SessionPage> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const parsed = cursor === undefined ? null : parseCursor(cursor);
    if (cursor !== undefined && parsed === null) {
      throw new DomainError("invalid_cursor");
    }
    const rows = await this.prisma.client.telegramSession.findMany({
      where: {
        tenantId: workspace.tenantId,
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
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const sealed = input.password === null ? null : encryptSecret(input.password, this.cipherKey());
    const write = () =>
      this.prisma.client.$transaction(async (tx) => {
        await tx.proxyConfig.updateMany({
          where: { tenantId: workspace.tenantId, isActive: true },
          data: { isActive: false },
        });
        const created = await tx.proxyConfig.create({
          data: {
            tenantId: workspace.tenantId,
            host: input.host,
            port: input.port,
            username: input.username,
            passwordCiphertext: sealed === null ? null : dbBytes(sealed.ciphertext),
            passwordNonce: sealed === null ? null : dbBytes(sealed.nonce),
            isActive: true,
            updatedBy: workspace.actor.userId,
          },
          select: { id: true },
        });
        await audit(tx, {
          tenantId: workspace.tenantId,
          actorUserId: workspace.actor.userId,
          action: "proxy.activate",
          entityType: "proxy",
          entityId: created.id,
        });
        return created;
      });
    try {
      return { id: (await write()).id, replay: false };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      try {
        return { id: (await write()).id, replay: false };
      } catch (again) {
        if (isUniqueViolation(again)) {
          throw new DomainError("record_duplicate");
        }
        throw again;
      }
    }
  }

  async listProxies(actor: Actor): Promise<readonly ProxyItem[]> {
    const workspace = await this.auth.workspace(actor);
    requireStaff(workspace);
    const rows = await this.prisma.client.proxyConfig.findMany({
      where: { tenantId: workspace.tenantId },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      take: 20,
      select: { id: true, host: true, port: true, username: true, isActive: true, lastOk: true, lastCheckedAt: true },
    });
    return rows.map((row) => ({
      id: row.id,
      host: row.host,
      port: row.port,
      hasAuth: row.username !== null,
      active: row.isActive,
      lastOk: row.lastOk,
      lastCheckedAt: row.lastCheckedAt === null ? null : row.lastCheckedAt.toISOString(),
    }));
  }

  private cipherKey(): string {
    if (this.env.sessionCipherKey === undefined) {
      throw new DomainError("cipher_key_invalid");
    }
    return this.env.sessionCipherKey;
  }
}

function dbBytes(value: Uint8Array) {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}
