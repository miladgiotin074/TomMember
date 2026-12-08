import { describe, expect, it } from "vitest";
import { formatToman, formatWindow, orderStatusLabel } from "./shell-format.js";

describe("shell formatting", () => {
  it("prints toman without rounding and marks a truncated list", () => {
    expect(formatToman(0n)).toBe("۰ تومان");
    expect(formatToman(1500000n)).toBe("۱,۵۰۰,۰۰۰ تومان");
    expect(formatToman(-12n)).toBe("-۱۲ تومان");
    expect(orderStatusLabel("pending")).toBe("در انتظار");
    expect(orderStatusLabel("custom")).toBe("custom");
    expect(formatWindow(50)).toBeNull();
    expect(formatWindow(51)).toContain("۵۱");
  });
});
