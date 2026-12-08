import { describe, expect, it } from "vitest";
import { sectionAllowed, sectionTitle } from "./sections.js";

describe("shell sections", () => {
  it("keeps wallet on the customer shell and tenant lists on the staff shell", () => {
    expect(sectionAllowed("customer", "wallet")).toBe(true);
    expect(sectionAllowed("customer", "sessions")).toBe(false);
    expect(sectionAllowed("staff", "customers")).toBe(true);
    expect(sectionAllowed("staff", "wallet")).toBe(false);
    expect(sectionTitle("orders")).toBe("سفارش‌ها");
  });
});
