import { describe, expect, it } from "vitest";
import { pageByKeyset } from "./keyset.js";

describe("keyset page", () => {
  it("walks fifty thousand rows in pages of fifty without repeating a row", () => {
    const rows = Array.from({ length: 50_000 }, (_, index) => {
      const position = 49_999 - index;
      return {
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, position)),
        id: `00000000-0000-4000-8000-${position.toString(16).padStart(12, "0")}`,
      };
    });
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = pageByKeyset(rows, cursor, 50);
      expect(page.items.length).toBeLessThanOrEqual(50);
      for (const row of page.items) {
        expect(seen.has(row.id)).toBe(false);
        seen.add(row.id);
      }
      cursor = page.next;
      pages += 1;
    } while (cursor !== null);
    expect(seen.size).toBe(50_000);
    expect(pages).toBe(1000);
  });
});
