import { orderStatus, settlementStatus } from "@tommember/shared";
import { describe, expect, it } from "vitest";
import { DomainError } from "./errors.js";
import {
  calculateOrderTotal,
  quantityIsAllowed,
  splitReservedAmount,
  transitionOrder,
  transitionSettlement,
} from "./order.js";

describe("order transitions", () => {
  it("moves a reserved order from pending to queued", () => {
    expect(transitionOrder(orderStatus.pending, orderStatus.queued)).toBe(orderStatus.queued);
  });

  it("rejects skipping the queue", () => {
    expect(() => transitionOrder(orderStatus.pending, orderStatus.processing)).toThrow(DomainError);
  });

  it("refunds a captured settlement and refuses a second refund", () => {
    expect(transitionSettlement(settlementStatus.captured, settlementStatus.refunded)).toBe(
      settlementStatus.refunded,
    );
    expect(() =>
      transitionSettlement(settlementStatus.refunded, settlementStatus.captured),
    ).toThrow(DomainError);
  });
});

describe("pricing", () => {
  it("multiplies the valid quantity by the snapshotted unit price", () => {
    expect(calculateOrderTotal(4, 2500n)).toBe(10000n);
  });

  it("rejects a fractional quantity", () => {
    expect(() => calculateOrderTotal(1.5, 100n)).toThrow(DomainError);
  });

  it("checks inclusive quantity bounds", () => {
    expect(quantityIsAllowed(10, 1, 10)).toBe(true);
    expect(quantityIsAllowed(0, 1, 10)).toBe(false);
  });
});

describe("splitReservedAmount", () => {
  it("captures the successful lines and releases the rest", () => {
    const split = splitReservedAmount({ reserved: 10000n, succeeded: 3, unitPrice: 2500n });
    expect(split.capture).toBe(7500n);
    expect(split.release).toBe(2500n);
    expect(split.nextStatus).toBe(settlementStatus.partiallyCaptured);
  });

  it("releases the whole reserve when nothing succeeds", () => {
    const split = splitReservedAmount({ reserved: 5000n, succeeded: 0, unitPrice: 2500n });
    expect(split.nextStatus).toBe(settlementStatus.released);
    expect(split.capture).toBe(0n);
  });

  it("refuses to capture more than the reserve", () => {
    expect(() =>
      splitReservedAmount({ reserved: 1000n, succeeded: 2, unitPrice: 2500n }),
    ).toThrow(DomainError);
  });
});

describe("order lifecycle rules", () => {
  it("lets the customer cancel only before work starts and staff while the reserve is open", async () => {
    const { cancelOrderStatus, customerMayCancel, orderIsOpen, orderMayRefund } = await import("./order.js");
    expect(customerMayCancel(orderStatus.queued, settlementStatus.reserved)).toBe(true);
    expect(customerMayCancel(orderStatus.processing, settlementStatus.reserved)).toBe(false);
    expect(customerMayCancel(orderStatus.queued, settlementStatus.released)).toBe(false);
    expect(orderIsOpen(orderStatus.paused, settlementStatus.reserved)).toBe(true);
    expect(orderIsOpen(orderStatus.completed, settlementStatus.captured)).toBe(false);
    expect(cancelOrderStatus(orderStatus.queued)).toBe(orderStatus.cancelled);
    expect(() => cancelOrderStatus(orderStatus.completed)).toThrow(DomainError);
    expect(orderMayRefund(settlementStatus.partiallyCaptured, 10n)).toBe(true);
    expect(orderMayRefund(settlementStatus.released, 0n)).toBe(false);
    expect(orderMayRefund(settlementStatus.refunded, 10n)).toBe(false);
  });
});
