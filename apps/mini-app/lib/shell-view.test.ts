import { describe, expect, it } from "vitest";
import { openSection, parseShellView, popSection } from "./shell-view.js";

describe("shell navigation", () => {
  it("moves inside the current page and parses a real payload", () => {
    expect(openSection(["home"], "orders")).toEqual(["home", "orders"]);
    expect(openSection(["home", "orders", "wallet"], "orders")).toEqual(["home", "orders"]);
    expect(popSection(["home", "orders"])).toEqual(["home"]);
    expect(popSection(["home"])).toEqual(["home"]);
    const view = parseShellView({
      section: "orders",
      title: "سفارش‌ها",
      lines: [{ label: "تعداد", value: "۰" }],
      rows: [],
    });
    expect(view.rows).toEqual([]);
    expect(view.lines[0]?.value).toBe("۰");
  });
});
