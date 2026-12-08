import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { AuthTransaction } from "@tommember/database";
import {
  applyPostings,
  assertBalanced,
  DomainError,
  type LedgerPosting,
} from "@tommember/domain";

export interface LedgerPostInput {
  readonly tenantId: string;
  readonly walletId: string;
  readonly idempotencyKey: string;
  readonly type: string;
  readonly amount: bigint;
  readonly referenceType: string;
  readonly referenceId: string;
  readonly reason: string;
  readonly actorUserId: string;
  readonly postings: readonly LedgerPosting[];
}

@Injectable()
export class LedgerBook {
  async post(tx: AuthTransaction, input: LedgerPostInput): Promise<"created" | "replay"> {
    const existing = await tx.ledgerTransaction.findUnique({
      where: { tenantId_idempotencyKey: { tenantId: input.tenantId, idempotencyKey: input.idempotencyKey } },
      select: { id: true },
    });
    if (existing !== null) {
      return "replay";
    }
    const wallet = await tx.wallet.findFirst({
      where: { id: input.walletId, tenantId: input.tenantId },
    });
    if (wallet === null) {
      throw new DomainError("wallet_conflict");
    }
    assertBalanced(input.postings);
    const next = applyPostings(
      { available: wallet.availableAmount, reserved: wallet.reservedAmount },
      input.postings,
    );
    const moved = await tx.wallet.updateMany({
      where: { id: wallet.id, version: wallet.version },
      data: {
        availableAmount: next.available,
        reservedAmount: next.reserved,
        version: { increment: 1 },
      },
    });
    if (moved.count !== 1) {
      throw new DomainError("wallet_conflict");
    }
    const entryId = randomUUID();
    await tx.ledgerTransaction.create({
      data: {
        id: entryId,
        tenantId: input.tenantId,
        walletId: wallet.id,
        type: input.type,
        amount: input.amount,
        availableAfter: next.available,
        reservedAfter: next.reserved,
        idempotencyKey: input.idempotencyKey,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        reason: input.reason,
        actorUserId: input.actorUserId,
        postings: {
          create: input.postings.map((posting) => ({
            tenantId: input.tenantId,
            account: posting.account,
            direction: posting.direction,
            amount: posting.amount,
          })),
        },
      },
    });
    return "created";
  }
}
