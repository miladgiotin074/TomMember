import { describe, expect, it } from "vitest";
import {
  adjustBodySchema,
  amountSchema,
  paymentSettingsSchema,
  serviceBodySchema,
  serviceUpdateSchema,
  settleBodySchema,
} from "./commerce.js";
import { parseInput, RequestValidationError } from "./parse.js";

describe("commerce bodies", () => {
  it("reads amounts typed with Persian digits and separators", () => {
    expect(parseInput(amountSchema, "۱٬۵۰۰٬۰۰۰")).toBe("1500000");
    expect(parseInput(amountSchema, "250,000 تومان")).toBe("250000");
    expect(parseInput(amountSchema, 5000)).toBe("5000");
    expect(() => parseInput(amountSchema, "0")).toThrow(RequestValidationError);
    expect(() => parseInput(amountSchema, "-10")).toThrow(RequestValidationError);
  });

  it("checks service bounds and needs at least one field to update", () => {
    const service = parseInput(serviceBodySchema, {
      code: "Members-Fast",
      name: "عضو سریع",
      unitPrice: "۱۲۰۰",
      minQuantity: "۱۰",
      maxQuantity: 500,
    });
    expect(service.code).toBe("members-fast");
    expect(service.unitPrice).toBe("1200");
    expect(service.minQuantity).toBe(10);
    expect(service.description).toBeNull();
    expect(() =>
      parseInput(serviceBodySchema, { code: "ab", name: "x", unitPrice: "1", minQuantity: 5, maxQuantity: 2 }),
    ).toThrow(RequestValidationError);
    expect(() => parseInput(serviceUpdateSchema, {})).toThrow(RequestValidationError);
    expect(parseInput(serviceUpdateSchema, { active: false }).active).toBe(false);
  });

  it("normalizes a card number and an optional sheba", () => {
    const settings = parseInput(paymentSettingsSchema, {
      cardNumber: "۶۰۳۷-۹۹۷۵ ۱۲۳۴ ۵۶۷۸",
      holder: "علی رضایی",
      sheba: "",
    });
    expect(settings.cardNumber).toBe("6037997512345678");
    expect(settings.sheba).toBeNull();
    expect(settings.bank).toBeNull();
    expect(() => parseInput(paymentSettingsSchema, { cardNumber: "1234", holder: "علی" })).toThrow(
      RequestValidationError,
    );
  });

  it("reads settlement counts and wallet adjustments", () => {
    expect(parseInput(settleBodySchema, { succeeded: "۳" }).succeeded).toBe(3);
    expect(parseInput(adjustBodySchema, { direction: "debit", amount: "۱۰۰۰", reason: "اصلاح" }).amount).toBe("1000");
    expect(() => parseInput(adjustBodySchema, { direction: "gift", amount: "1", reason: "xx" })).toThrow(
      RequestValidationError,
    );
  });
});
