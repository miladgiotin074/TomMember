import { describe, expect, it } from "vitest";
import { classifyPhoneLines, hashPhone, normalizePhone } from "./phone.js";

const pepper = "test-pepper-value-32b-minimum";

describe("normalizePhone", () => {
  it("normalizes Iranian local, country, and plus forms to the same E.164 value", () => {
    expect(normalizePhone("0912 123 4567")).toBe("+989121234567");
    expect(normalizePhone("+98 912-123-4567")).toBe("+989121234567");
    expect(normalizePhone("00989121234567")).toBe("+989121234567");
    expect(normalizePhone("989121234567")).toBe("+989121234567");
  });

  it("reads Persian and Arabic digits and a mobile typed without the leading zero", () => {
    expect(normalizePhone("۰۹۱۲ ۱۲۳ ۴۵۶۷")).toBe("+989121234567");
    expect(normalizePhone("٠٩١٢١٢٣٤٥٦٧")).toBe("+989121234567");
    expect(normalizePhone("9121234567")).toBe("+989121234567");
    expect(normalizePhone("‎+98 (912) 123.4567")).toBe("+989121234567");
  });

  it("rejects numbers that are not E.164", () => {
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
});

describe("classifyPhoneLines", () => {
  it("drops blanks, rejects duplicates and invalid rows, and skips suppressed hashes", () => {
    const kept = hashPhone("+989121234567", pepper);
    const result = classifyPhoneLines(
      ["", "09121234567", "09121234567", "not-a-phone", "+989351112233"],
      new Set([kept]),
      pepper,
    );

    expect(result.submitted).toBe(4);
    expect(result.rejected).toBe(2);
    expect(result.duplicates).toBe(1);
    expect(result.suppressed).toBe(1);
    expect(result.valid).toEqual([{ hash: hashPhone("+989351112233", pepper), mask: "••••2233" }]);
    expect(JSON.stringify(result)).not.toContain("0912");
  });
});
