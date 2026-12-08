import { describe, expect, it } from "vitest";
import {
  destinationsFor,
  findLine,
  metricSection,
  moreDestinations,
  openSection,
  parseShellView,
  popSection,
  primaryTabs,
} from "./shell-view";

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

  it("keeps four visible tabs and puts the rest behind more", () => {
    expect(primaryTabs("customer")).toEqual(["home", "orders", "wallet"]);
    expect(moreDestinations("customer")).toEqual(["payments", "tickets", "account"]);
    expect(destinationsFor("staff")).toHaveLength(9);
    expect(metricSection("تیکت باز")).toBe("tickets");
    expect(metricSection("نام")).toBeNull();
    expect(findLine([{ label: "موجودی", value: "۰ تومان" }], "موجودی")).toBe("۰ تومان");
  });
});
