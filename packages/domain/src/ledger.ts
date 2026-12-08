import { DomainError } from "./errors.js";

export const ledgerAccount = {
  customerAvailable: "customer_available",
  customerReserved: "customer_reserved",
  platformCash: "platform_cash",
  platformRevenue: "platform_revenue",
  platformAdjustment: "platform_adjustment",
} as const;

export type LedgerAccount = (typeof ledgerAccount)[keyof typeof ledgerAccount];

export const postingDirection = {
  debit: "debit",
  credit: "credit",
} as const;

export type PostingDirection = (typeof postingDirection)[keyof typeof postingDirection];

export interface LedgerPosting {
  readonly account: LedgerAccount;
  readonly direction: PostingDirection;
  readonly amount: bigint;
}

function posting(account: LedgerAccount, direction: PostingDirection, amount: bigint): LedgerPosting {
  return { account, direction, amount };
}

export function assertBalanced(postings: readonly LedgerPosting[]): void {
  let debit = 0n;
  let credit = 0n;
  for (const entry of postings) {
    if (entry.amount <= 0n) {
      throw new DomainError("amount_not_positive");
    }
    if (entry.direction === postingDirection.debit) {
      debit += entry.amount;
    } else {
      credit += entry.amount;
    }
  }
  if (debit !== credit) {
    throw new DomainError("unbalanced_postings");
  }
}

function balanced(postings: readonly LedgerPosting[]): readonly LedgerPosting[] {
  assertBalanced(postings);
  return postings;
}

export function createTopupPostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.platformCash, postingDirection.debit, amount),
    posting(ledgerAccount.customerAvailable, postingDirection.credit, amount),
  ]);
}

export function createReservePostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.customerAvailable, postingDirection.debit, amount),
    posting(ledgerAccount.customerReserved, postingDirection.credit, amount),
  ]);
}

export function createCapturePostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.customerReserved, postingDirection.debit, amount),
    posting(ledgerAccount.platformRevenue, postingDirection.credit, amount),
  ]);
}

export function createReleasePostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.customerReserved, postingDirection.debit, amount),
    posting(ledgerAccount.customerAvailable, postingDirection.credit, amount),
  ]);
}

export function createRefundPostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.platformRevenue, postingDirection.debit, amount),
    posting(ledgerAccount.customerAvailable, postingDirection.credit, amount),
  ]);
}

export function createAdjustmentDebitPostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.customerAvailable, postingDirection.debit, amount),
    posting(ledgerAccount.platformAdjustment, postingDirection.credit, amount),
  ]);
}

export function createAdjustmentCreditPostings(amount: bigint): readonly LedgerPosting[] {
  return balanced([
    posting(ledgerAccount.platformAdjustment, postingDirection.debit, amount),
    posting(ledgerAccount.customerAvailable, postingDirection.credit, amount),
  ]);
}
