import { describe, expect, it } from "vitest";
import { assertOrderCapacity, settleOrderStatus } from "./capacity.js";
import { DomainError } from "./errors.js";

describe("order capacity and settlement status", () => {
  it("stops the eleventh active order and maps a partial result", () => {
    expect(() => assertOrderCapacity(10)).toThrow(DomainError);
    expect(settleOrderStatus("queued", 1, 3)).toBe("partially_completed");
    expect(settleOrderStatus("processing", 0, 2)).toBe("failed");
    expect(() => settleOrderStatus("completed", 1, 1)).toThrow(DomainError);
  });
});
