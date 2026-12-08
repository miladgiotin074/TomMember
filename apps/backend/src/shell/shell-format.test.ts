import { describe, expect, it } from "vitest";
import {
  auditActionLabel,
  formatCount,
  handle,
  formatToman,
  formatWindow,
  ledgerView,
  orderStatusLabel,
  orderStatusView,
  paymentStatusView,
  preview,
  shortId,
  startOfTehranDay,
} from "./shell-format.js";

describe("shell formatting", () => {
  it("prints toman without rounding and marks a truncated list", () => {
    expect(formatToman(0n)).toBe("۰ تومان");
    expect(formatToman(1500000n)).toBe("۱٬۵۰۰٬۰۰۰ تومان");
    expect(formatToman(-12n)).toBe("−۱۲ تومان");
    expect(formatCount(2000)).toBe("۲٬۰۰۰");
    expect(handle("sara_shop")).toBe(`${String.fromCharCode(0x2066)}@sara_shop${String.fromCharCode(0x2069)}`);
    expect(orderStatusLabel("pending")).toBe("در انتظار");
    expect(orderStatusLabel("custom")).toBe("custom");
    expect(formatWindow(50)).toBeNull();
    expect(formatWindow(51)).toContain("۵۱");
  });

  it("gives every status a label and a tone", () => {
    expect(orderStatusView("completed")).toEqual({ code: "completed", label: "تکمیل شد", tone: "positive" });
    expect(orderStatusView("failed").tone).toBe("negative");
    expect(paymentStatusView("pending").tone).toBe("warning");
    expect(auditActionLabel("payment.approve")).toBe("تأیید رسید");
    expect(auditActionLabel("custom.action")).toBe("custom.action");
    expect(ledgerView("topup").sign).toBe(1);
    expect(ledgerView("capture").sign).toBe(-1);
    expect(ledgerView("reserve").sign).toBe(0);
  });

  it("shortens long text and ids", () => {
    expect(preview("a  b\n c")).toBe("a b c");
    expect(preview("x".repeat(100), 10)).toHaveLength(10);
    expect(shortId("6c1d5b4a-1f2e-4a3b-8c7d-9e0f1a2b3c4d")).toBe("6C1D5B4A");
  });

  it("finds midnight in Tehran", () => {
    const start = startOfTehranDay(new Date("2026-12-08T22:00:00Z"));
    expect(start.toISOString()).toBe("2026-12-08T20:30:00.000Z");
    const early = startOfTehranDay(new Date("2026-12-08T19:00:00Z"));
    expect(early.toISOString()).toBe("2026-12-07T20:30:00.000Z");
  });
});
