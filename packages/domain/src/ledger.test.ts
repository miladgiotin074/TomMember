import { describe, expect, it } from "vitest";
import { DomainError } from "./errors.js";
import {
  assertBalanced,
  createCapturePostings,
  createRefundPostings,
  createReservePostings,
  createTopupPostings,
  ledgerAccount,
  postingDirection,
} from "./ledger.js";

describe("ledger postings", () => {
  it("balances a wallet topup against platform cash", () => {
    const postings = createTopupPostings(50000n);
    expect(postings).toHaveLength(2);
    expect(postings[0]).toMatchObject({
      account: ledgerAccount.platformCash,
      direction: postingDirection.debit,
    });
    expect(postings[1]).toMatchObject({
      account: ledgerAccount.customerAvailable,
      direction: postingDirection.credit,
    });
  });

  it("moves available balance into reserve without creating revenue", () => {
    const postings = createReservePostings(12000n);
    expect(postings.every((entry) => entry.account !== ledgerAccount.platformRevenue)).toBe(true);
  });

  it("recognizes revenue only when a reserve is captured", () => {
    const postings = createCapturePostings(8000n);
    expect(postings[1]?.account).toBe(ledgerAccount.platformRevenue);
  });

  it("returns captured revenue to the customer on refund", () => {
    const postings = createRefundPostings(8000n);
    expect(postings[0]?.account).toBe(ledgerAccount.platformRevenue);
    expect(postings[1]?.account).toBe(ledgerAccount.customerAvailable);
  });

  it("rejects a zero amount and an unbalanced pair", () => {
    expect(() => createTopupPostings(0n)).toThrow(DomainError);
    expect(() =>
      assertBalanced([
        {
          account: ledgerAccount.platformCash,
          direction: postingDirection.debit,
          amount: 10n,
        },
        {
          account: ledgerAccount.customerAvailable,
          direction: postingDirection.credit,
          amount: 9n,
        },
      ]),
    ).toThrow(DomainError);
  });
});
