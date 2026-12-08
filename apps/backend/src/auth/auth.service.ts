import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { BackendEnv } from "@tommember/config";
import {
  appShell,
  assertActiveMembership,
  assertExistingUserCanLogin,
  createRefreshSecret,
  displayNameFor,
  displayNameFromParts,
  DomainError,
  hashRefreshToken,
  readBearerToken,
  resolveTenantRole,
  shellForTenantRole,
  signAccessToken,
  tenantRole,
  verifyAccessToken,
  verifyInitData,
  type AppShell,
  type TelegramProfile,
} from "@tommember/domain";
import type { AuthTransaction } from "@tommember/database";
import { customerStatus, platformLimit, tenantStatus, userStatus } from "@tommember/shared";
import { BACKEND_ENV } from "../backend-env.js";
import { PrismaService } from "../prisma.service.js";
import type { Actor, IdentityView, RequestMeta, SessionResponse, StaffRecipient, Workspace } from "./auth.types.js";

type Tx = AuthTransaction;

type LoginDecision =
  | { readonly kind: "denied"; readonly code: string }
  | { readonly kind: "ready"; readonly session: SessionResponse };

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);
  private operatorId: string | null = null;

  constructor(
    @Inject(BACKEND_ENV) private readonly env: BackendEnv,
    private readonly prisma: PrismaService,
  ) {}

  /** Puts OPERATOR_NAME on the operator tenant at start, so open sessions see a rename too. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.operatorTenantId();
    } catch (error) {
      const reason = error instanceof Error ? error.name : "unknown";
      this.logger.warn(`operator tenant not ready at start (${reason}); the next sign-in retries`);
    }
  }

  async login(initData: string, meta: RequestMeta): Promise<SessionResponse> {
    if (this.env.botToken === undefined) {
      throw new DomainError("auth_not_configured");
    }
    const botToken = this.env.botToken;
    let profile: TelegramProfile;
    try {
      profile = verifyInitData(initData, botToken, new Date()).profile;
    } catch (error) {
      if (error instanceof DomainError) {
        await this.recordDenial(error.code, meta);
      }
      throw error;
    }

    const role = resolveTenantRole(profile.id, this.env.superAdminTelegramIds);
    const slug = role === tenantRole.system ? this.env.systemTenantSlug : this.env.operatorTenantSlug;
    const tenantName = role === tenantRole.system ? "سیستم" : this.env.operatorName;
    await this.ensureTenant(slug, tenantName);

    const decision = await this.transaction((tx) => this.loginInTransaction(tx, profile, role, slug, meta));
    if (decision.kind === "denied") {
      throw new DomainError(decision.code);
    }
    return decision.session;
  }

  async refresh(refreshToken: string, meta: RequestMeta): Promise<SessionResponse> {
    const hash = hashRefreshToken(refreshToken);
    const existing = await this.prisma.client.authSession.findUnique({
      where: { tokenHash: hash },
      include: { user: { include: { tenant: true } } },
    });
    if (existing === null) {
      throw new DomainError("refresh_invalid");
    }
    if (existing.revokedAt !== null) {
      await this.transaction(async (tx) => {
        await tx.authSession.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            tenantId: existing.tenantId,
            actorUserId: existing.userId,
            actorType: "user",
            action: "auth.refresh_reuse",
            entityType: "auth_session",
            entityId: existing.id,
            result: "denied",
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { code: "refresh_reused" },
          },
        });
      });
      throw new DomainError("refresh_reused");
    }
    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new DomainError("refresh_expired");
    }
    try {
      assertActiveMembership(existing.user.status, existing.user.tenant.status);
    } catch (error) {
      if (error instanceof DomainError && (error.code === "user_blocked" || error.code === "tenant_suspended")) {
        await this.revokeUserSessions(existing.userId);
      }
      throw error;
    }

    const now = new Date();
    const secret = createRefreshSecret();
    const refreshExpiresAt = new Date(now.getTime() + platformLimit.refreshTokenDays * 24 * 60 * 60 * 1000);
    const decision = await this.transaction(async (tx): Promise<LoginDecision> => {
      const revoked = await tx.authSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (revoked.count !== 1) {
        await tx.authSession.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { kind: "denied", code: "refresh_reused" };
      }
      const created = await tx.authSession.create({
        data: {
          userId: existing.userId,
          tenantId: existing.tenantId,
          tokenHash: secret.hash,
          familyId: existing.familyId,
          expiresAt: refreshExpiresAt,
        },
      });
      const loaded = await this.loadIdentity(existing.userId);
      const access = signAccessToken(
        {
          userId: existing.userId,
          tenantId: existing.tenantId,
          sessionId: created.id,
          tokenVersion: existing.user.tokenVersion,
        },
        this.env.authTokenSecret,
        now,
      );
      await tx.auditLog.create({
        data: {
          tenantId: existing.tenantId,
          actorUserId: existing.userId,
          actorType: "user",
          action: "auth.refresh",
          entityType: "auth_session",
          entityId: created.id,
          result: "success",
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { shell: loaded.shell },
        },
      });
      return {
        kind: "ready",
        session: {
          accessToken: access.token,
          accessExpiresAt: access.expiresAt.toISOString(),
          refreshToken: secret.token,
          refreshExpiresAt: refreshExpiresAt.toISOString(),
          identity: loaded,
        },
      };
    });
    if (decision.kind === "denied") {
      throw new DomainError(decision.code);
    }
    return decision.session;
  }

  async logout(refreshToken: string, meta: RequestMeta): Promise<void> {
    const hash = hashRefreshToken(refreshToken);
    const existing = await this.prisma.client.authSession.findUnique({ where: { tokenHash: hash } });
    if (existing === null) {
      throw new DomainError("refresh_invalid");
    }
    if (existing.revokedAt !== null) {
      return;
    }
    const now = new Date();
    await this.transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.auditLog.create({
        data: {
          tenantId: existing.tenantId,
          actorUserId: existing.userId,
          actorType: "user",
          action: "auth.logout",
          entityType: "auth_session",
          entityId: existing.id,
          result: "success",
          ip: meta.ip,
          userAgent: meta.userAgent,
        },
      });
    });
  }

  async authenticate(authorization: string | null | undefined): Promise<Actor> {
    const header = authorization === null ? undefined : authorization;
    const claims = verifyAccessToken(readBearerToken(header), this.env.authTokenSecret, new Date());
    const session = await this.prisma.client.authSession.findUnique({
      where: { id: claims.sessionId },
      include: { user: { include: { tenant: true } } },
    });
    if (
      session === null ||
      session.revokedAt !== null ||
      session.userId !== claims.userId ||
      session.tenantId !== claims.tenantId ||
      session.user.tokenVersion !== claims.tokenVersion
    ) {
      throw new DomainError("access_invalid");
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new DomainError("access_expired");
    }
    assertActiveMembership(session.user.status, session.user.tenant.status);
    return claims;
  }

  async identity(actor: Actor): Promise<IdentityView> {
    const view = await this.loadIdentity(actor.userId);
    if (view.userId !== actor.userId || view.tenantId !== actor.tenantId) {
      throw new DomainError("access_invalid");
    }
    return view;
  }

  /** Resolves the tenant whose operator data this actor reads and writes. */
  async workspace(actor: Actor): Promise<Workspace> {
    const identity = await this.identity(actor);
    if (identity.shell === appShell.customer) {
      return { actor, identity, tenantId: actor.tenantId, staff: false };
    }
    return { actor, identity, tenantId: await this.operatorTenantId(), staff: true };
  }

  async operatorTenantId(): Promise<string> {
    if (this.operatorId !== null) {
      return this.operatorId;
    }
    await this.ensureTenant(this.env.operatorTenantSlug, this.env.operatorName);
    const tenant = await this.prisma.client.tenant.findUnique({
      where: { slug: this.env.operatorTenantSlug },
      select: { id: true },
    });
    if (tenant === null) {
      throw new DomainError("tenant_suspended");
    }
    this.operatorId = tenant.id;
    return tenant.id;
  }

  /** Active staff members who should hear about new receipts, orders and tickets. */
  async staffRecipients(): Promise<readonly StaffRecipient[]> {
    if (this.env.superAdminTelegramIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.client.user.findMany({
      where: {
        status: userStatus.active,
        telegramUserId: { in: this.env.superAdminTelegramIds.map((id) => BigInt(id)) },
        tenant: { slug: this.env.systemTenantSlug, status: tenantStatus.active },
      },
      select: { id: true, tenantId: true, telegramUserId: true },
      take: 50,
    });
    return rows.map((row) => ({
      userId: row.id,
      tenantId: row.tenantId,
      telegramUserId: row.telegramUserId.toString(),
    }));
  }

  private async loginInTransaction(
    tx: Tx,
    profile: TelegramProfile,
    role: ReturnType<typeof resolveTenantRole>,
    slug: string,
    meta: RequestMeta,
  ): Promise<LoginDecision> {
    const tenant = await tx.tenant.findUnique({ where: { slug } });
    if (tenant === null) {
      return { kind: "denied", code: "tenant_suspended" };
    }
    const now = new Date();
    const existing = await tx.user.findUnique({ where: { telegramUserId: BigInt(profile.id) } });
    if (existing !== null) {
      try {
        assertExistingUserCanLogin({
          userStatusValue: existing.status,
          tenantStatusValue: tenant.status,
          userTenantId: existing.tenantId,
          expectedTenantId: tenant.id,
        });
      } catch (error) {
        if (!(error instanceof DomainError)) {
          throw error;
        }
        if (error.code === "user_blocked" || error.code === "tenant_suspended") {
          await tx.authSession.updateMany({
            where: { userId: existing.id, revokedAt: null },
            data: { revokedAt: now },
          });
        }
        await this.audit(tx, {
          tenantId: existing.tenantId,
          actorUserId: existing.id,
          action: "auth.login",
          entityId: existing.id,
          result: "denied",
          code: error.code,
          meta,
        });
        return { kind: "denied", code: error.code };
      }
    } else if (tenant.status !== tenantStatus.active) {
      await this.audit(tx, {
        tenantId: tenant.id,
        action: "auth.login",
        entityId: profile.id,
        result: "denied",
        code: "tenant_suspended",
        meta,
      });
      return { kind: "denied", code: "tenant_suspended" };
    }

    const user =
      existing === null
        ? await tx.user.create({
            data: {
              tenantId: tenant.id,
              telegramUserId: BigInt(profile.id),
              username: profile.username,
              firstName: profile.firstName,
              lastName: profile.lastName,
              languageCode: profile.languageCode,
              photoUrl: profile.photoUrl,
              status: userStatus.active,
              lastSeenAt: now,
            },
          })
        : await tx.user.update({
            where: { id: existing.id },
            data: {
              username: profile.username,
              firstName: profile.firstName,
              lastName: profile.lastName,
              languageCode: profile.languageCode,
              photoUrl: profile.photoUrl,
              lastSeenAt: now,
            },
          });

    const displayName = displayNameFor(profile);
    if (role === tenantRole.operator) {
      const customer = await tx.customer.findUnique({ where: { userId: user.id } });
      if (customer === null) {
        await tx.customer.create({
          data: {
            tenantId: tenant.id,
            userId: user.id,
            displayName,
            status: customerStatus.active,
          },
        });
      } else if (customer.displayName !== displayName) {
        await tx.customer.update({ where: { id: customer.id }, data: { displayName } });
      }
    }

    const secret = createRefreshSecret();
    const refreshExpiresAt = new Date(now.getTime() + platformLimit.refreshTokenDays * 24 * 60 * 60 * 1000);
    const created = await tx.authSession.create({
      data: {
        userId: user.id,
        tenantId: tenant.id,
        tokenHash: secret.hash,
        familyId: randomUUID(),
        expiresAt: refreshExpiresAt,
      },
    });
    const access = signAccessToken(
      {
        userId: user.id,
        tenantId: tenant.id,
        sessionId: created.id,
        tokenVersion: user.tokenVersion,
      },
      this.env.authTokenSecret,
      now,
    );
    const shell = shellForTenantRole(role);
    const identity: IdentityView = {
      userId: user.id,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      shell,
      displayName: shell === appShell.customer ? displayName : displayNameFromParts(user),
      username: user.username,
    };
    await this.audit(tx, {
      tenantId: tenant.id,
      actorUserId: user.id,
      action: "auth.login",
      entityId: created.id,
      result: "success",
      shell,
      meta,
    });
    return {
      kind: "ready",
      session: {
        accessToken: access.token,
        accessExpiresAt: access.expiresAt.toISOString(),
        refreshToken: secret.token,
        refreshExpiresAt: refreshExpiresAt.toISOString(),
        identity,
      },
    };
  }

  private async loadIdentity(userId: string): Promise<IdentityView> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      include: { tenant: true, customer: true },
    });
    if (user === null) {
      throw new DomainError("access_invalid");
    }
    assertActiveMembership(user.status, user.tenant.status);
    return this.viewFor(user, user.tenant, user.customer);
  }

  private viewFor(
    user: {
      readonly id: string;
      readonly tenantId: string;
      readonly firstName: string;
      readonly lastName: string | null;
      readonly username: string | null;
    },
    tenant: { readonly id: string; readonly slug: string; readonly name: string },
    customer: { readonly displayName: string } | null,
  ): IdentityView {
    const shell = this.shellForSlug(tenant.slug);
    const personalName = displayNameFromParts(user);
    return {
      userId: user.id,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      shell,
      displayName: shell === appShell.customer && customer !== null ? customer.displayName : personalName,
      username: user.username,
    };
  }

  private shellForSlug(slug: string): AppShell {
    if (slug === this.env.systemTenantSlug) {
      return appShell.staff;
    }
    if (slug === this.env.operatorTenantSlug) {
      return appShell.customer;
    }
    throw new DomainError("tenant_mismatch");
  }

  /** Creates the tenant on first use, and keeps its name in step with the configured one. */
  private async ensureTenant(slug: string, name: string): Promise<void> {
    const found = await this.prisma.client.tenant.findUnique({ where: { slug } });
    if (found !== null) {
      if (found.name !== name) {
        await this.prisma.client.tenant.update({ where: { slug }, data: { name } });
      }
      return;
    }
    try {
      await this.prisma.client.tenant.create({
        data: { slug, name, status: tenantStatus.active },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }

  private async revokeUserSessions(userId: string): Promise<void> {
    await this.prisma.client.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async recordDenial(code: string, meta: RequestMeta): Promise<void> {
    try {
      await this.prisma.client.auditLog.create({
        data: {
          actorType: "anonymous",
          action: "auth.login",
          entityType: "init_data",
          entityId: "rejected",
          result: "denied",
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { code },
        },
      });
    } catch {
      return;
    }
  }

  private async audit(
    tx: Tx,
    input: {
      readonly tenantId: string;
      readonly actorUserId?: string;
      readonly action: string;
      readonly entityId: string;
      readonly result: string;
      readonly code?: string;
      readonly shell?: AppShell;
      readonly meta: RequestMeta;
    },
  ): Promise<void> {
    const metadata = {
      ...(input.code === undefined ? {} : { code: input.code }),
      ...(input.shell === undefined ? {} : { shell: input.shell }),
    };
    await tx.auditLog.create({
      data: {
        tenantId: input.tenantId,
        actorUserId: input.actorUserId ?? null,
        actorType: input.actorUserId === undefined ? "anonymous" : "user",
        action: input.action,
        entityType: input.action === "auth.login" && input.result === "denied" ? "user" : "auth_session",
        entityId: input.entityId,
        result: input.result,
        ip: input.meta.ip,
        userAgent: input.meta.userAgent,
        metadata,
      },
    });
  }

  private async transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.client.$transaction(work);
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      return this.prisma.client.$transaction(work);
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  return error["code"] === "P2002";
}
