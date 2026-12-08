import { describe, expect, it } from "vitest";
import { readWholeAmount, toLatinDigits, toPersianDigits } from "./digits.js";

describe("digits", () => {
  it("turns Persian and Arabic digits into ASCII and back", () => {
    expect(toLatinDigits("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(toLatinDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(toLatinDigits("+98 ۹۱۲")).toBe("+98 912");
    expect(toPersianDigits(1500000)).toBe("۱۵۰۰۰۰۰");
    expect(toPersianDigits("12,000 تومان")).toBe("۱۲,۰۰۰ تومان");
  });

  it("reads a typed toman amount with separators", () => {
    expect(readWholeAmount("۱٬۵۰۰٬۰۰۰")).toBe("1500000");
    expect(readWholeAmount("1,500,000 تومان")).toBe("1500000");
    expect(readWholeAmount(" 0042 ")).toBe("42");
    expect(readWholeAmount("0")).toBe("0");
    expect(readWholeAmount("12.5")).toBeNull();
    expect(readWholeAmount("")).toBeNull();
    expect(readWholeAmount("abc")).toBeNull();
  });
});
