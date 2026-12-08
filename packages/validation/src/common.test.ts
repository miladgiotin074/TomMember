import { describe, expect, it } from "vitest";
import { loginBodySchema, refreshBodySchema } from "./auth.js";
import { idempotencyKeySchema, pageQuerySchema } from "./common.js";
import { parseInput, RequestValidationError } from "./parse.js";

describe("parseInput", () => {
  it("accepts an idempotency key and a default page size", () => {
    expect(parseInput(idempotencyKeySchema, "order-key-1")).toBe("order-key-1");
    expect(parseInput(pageQuerySchema, {}).limit).toBe(50);
  });

  it("rejects a short key and a page above the maximum", () => {
    expect(() => parseInput(idempotencyKeySchema, "short")).toThrow(RequestValidationError);
    expect(() => parseInput(pageQuerySchema, { limit: "500" })).toThrow(RequestValidationError);
  });

  it("accepts login and refresh bodies and rejects a short refresh token", () => {
    expect(parseInput(loginBodySchema, { initData: "auth_date=1&user=%7B%7D&hash=ab" }).initData).toContain(
      "auth_date",
    );
    expect(() => parseInput(refreshBodySchema, { refreshToken: "short" })).toThrow(RequestValidationError);
  });
});
