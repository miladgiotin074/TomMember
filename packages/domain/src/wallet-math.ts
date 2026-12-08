import { DomainError } from "./errors.js";
import { ledgerAccount, postingDirection, type LedgerPosting } from "./ledger.js";

export interface WalletBalances {
  readonly available: bigint;
  readonly reserved: bigint;
}

export function applyPostings(balances: WalletBalances, postings: readonly LedgerPosting[]): WalletBalances {
  let available = balances.available;
  let reserved = balances.reserved;
  for (const entry of postings) {
    const signed = entry.direction === postingDirection.credit ? entry.amount : -entry.amount;
    if (entry.account === ledgerAccount.customerAvailable) {
      available += signed;
    } else if (entry.account === ledgerAccount.customerReserved) {
      reserved += signed;
    }
  }
  if (available < 0n || reserved < 0n) {
    throw new DomainError("insufficient_funds");
  }
  return { available, reserved };
}
