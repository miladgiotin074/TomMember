import { describe, expect, it } from "vitest";
import { isDatabaseUnavailable, statusForDomainCode } from "./http-status.js";

describe("auth http status", () => {
  it("hides configuration and membership failures behind the right status", () => {
    expect(statusForDomainCode("init_data_invalid")).toBe(401);
    expect(statusForDomainCode("init_data_expired")).toBe(401);
    expect(statusForDomainCode("refresh_reused")).toBe(401);
    expect(statusForDomainCode("user_blocked")).toBe(403);
    expect(statusForDomainCode("tenant_mismatch")).toBe(403);
    expect(statusForDomainCode("shell_forbidden")).toBe(403);
    expect(statusForDomainCode("auth_not_configured")).toBe(503);
    expect(statusForDomainCode("record_duplicate")).toBe(409);
    expect(statusForDomainCode("insufficient_funds")).toBe(409);
    expect(statusForDomainCode("order_not_found")).toBe(404);
    expect(statusForDomainCode("invalid_quantity")).toBe(400);
    expect(statusForDomainCode("cipher_key_invalid")).toBe(503);
    expect(statusForDomainCode("unknown_domain_code")).toBe(500);
  });

  it("recognises a lost database connection without reading its message", () => {
    expect(isDatabaseUnavailable({ code: "P1001" })).toBe(true);
    expect(isDatabaseUnavailable({ code: "P2002" })).toBe(false);
  });
});
