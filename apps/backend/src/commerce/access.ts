import type { AuthTransaction, PrismaClient } from "@tommember/database";
import { DomainError } from "@tommember/domain";
import { customerStatus, orderStatus, type OrderStatus } from "@tommember/shared";
import type { Workspace } from "../auth/auth.types.js";

export interface CommerceResult {
  readonly id: string;
  readonly replay: boolean;
}

export function requireStaff(workspace: Workspace): void {
  if (!workspace.staff) {
    throw new DomainError("shell_forbidden");
  }
}

/** The customer record behind a signed-in customer. Blocked customers cannot buy or pay. */
export async function requireCustomerId(prisma: PrismaClient, workspace: Workspace): Promise<string> {
  if (workspace.staff) {
    throw new DomainError("shell_forbidden");
  }
  const customer = await prisma.customer.findUnique({
    where: { userId: workspace.actor.userId },
    select: { id: true, tenantId: true, status: true },
  });
  if (customer === null || customer.tenantId !== workspace.tenantId) {
    throw new DomainError("customer_not_found");
  }
  if (customer.status !== customerStatus.active) {
    throw new DomainError("user_blocked");
  }
  return customer.id;
}

/** The customer id for read access: null for staff, the own id for a customer. */
export async function ownCustomerId(prisma: PrismaClient, workspace: Workspace): Promise<string | null> {
  if (workspace.staff) {
    return null;
  }
  const customer = await prisma.customer.findUnique({
    where: { userId: workspace.actor.userId },
    select: { id: true, tenantId: true },
  });
  if (customer === null || customer.tenantId !== workspace.tenantId) {
    throw new DomainError("customer_not_found");
  }
  return customer.id;
}

export async function ensureWallet(tx: AuthTransaction, tenantId: string, customerId: string): Promise<{ id: string }> {
  const found = await tx.wallet.findUnique({ where: { customerId }, select: { id: true, tenantId: true } });
  if (found !== null) {
    if (found.tenantId !== tenantId) {
      throw new DomainError("tenant_mismatch");
    }
    return { id: found.id };
  }
  return tx.wallet.create({
    data: { tenantId, customerId, availableAmount: 0n, reservedAmount: 0n },
    select: { id: true },
  });
}

/** Runs the work in a transaction and retries once after a unique or optimistic-lock conflict. */
export async function inTransaction<T>(prisma: PrismaClient, work: (tx: AuthTransaction) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(work);
  } catch (error) {
    if (!isRetryable(error)) {
      throw error;
    }
    return prisma.$transaction(work);
  }
}

export function knownOrderStatus(value: string): OrderStatus {
  for (const status of Object.values(orderStatus)) {
    if (status === value) {
      return status;
    }
  }
  throw new DomainError("invalid_order_transition");
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error["code"] === "P2002";
}

function isRetryable(error: unknown): boolean {
  if (error instanceof DomainError) {
    return error.code === "wallet_conflict";
  }
  return isUniqueViolation(error);
}

export async function audit(
  tx: AuthTransaction,
  input: {
    readonly tenantId: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly entityType: string;
    readonly entityId: string;
    readonly result?: string;
    readonly metadata?: Record<string, string | number | boolean | null>;
  },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      actorType: "user",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      result: input.result ?? "success",
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    },
  });
}
