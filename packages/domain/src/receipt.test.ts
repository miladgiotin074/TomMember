import { describe, expect, it } from "vitest";
import { acceptReceipt, sniffReceipt } from "./receipt.js";

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

describe("receipt sniffing", () => {
  it("knows jpeg, png, webp and pdf by their first bytes", () => {
    expect(sniffReceipt(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffReceipt(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toBe("image/png");
    expect(
      sniffReceipt(bytes(0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50)),
    ).toBe("image/webp");
    expect(sniffReceipt(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
  });

  it("rejects html, svg and empty files whatever the client says", () => {
    expect(sniffReceipt(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffReceipt(new TextEncoder().encode("<!doctype html>"))).toBeNull();
    expect(() => acceptReceipt(new Uint8Array())).toThrow("receipt_too_large");
    expect(() => acceptReceipt(new TextEncoder().encode("hello world"))).toThrow("receipt_invalid");
    expect(() => acceptReceipt(new Uint8Array(1_500_001))).toThrow("receipt_too_large");
    expect(acceptReceipt(bytes(0xff, 0xd8, 0xff, 0xdb))).toBe("image/jpeg");
  });
});
