import { describe, expect, it } from "vitest";
import { createReservePostings, createTopupPostings } from "./ledger.js";
import { DomainError } from "./errors.js";
import { applyPostings } from "./wallet-math.js";

describe("wallet postings", () => {
  it("credits available money and refuses a reserve larger than the balance", () => {
    const topped = applyPostings({ available: 0n, reserved: 0n }, createTopupPostings(500n));
    expect(topped).toEqual({ available: 500n, reserved: 0n });
    const reserved = applyPostings(topped, createReservePostings(200n));
    expect(reserved).toEqual({ available: 300n, reserved: 200n });
    expect(() => applyPostings(reserved, createReservePostings(400n))).toThrow(DomainError);
  });
});
