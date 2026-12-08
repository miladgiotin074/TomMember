import { describe, expect, it } from "vitest";
import { bodyParserCode, codeForHttpStatus, isDatabaseUnavailable, statusForDomainCode } from "./http-status.js";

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
    expect(statusForDomainCode("ticket_closed")).toBe(409);
    expect(statusForDomainCode("order_not_found")).toBe(404);
    expect(statusForDomainCode("customer_not_found")).toBe(404);
    expect(statusForDomainCode("invalid_quantity")).toBe(400);
    expect(statusForDomainCode("receipt_invalid")).toBe(400);
    expect(statusForDomainCode("receipt_too_large")).toBe(413);
    expect(statusForDomainCode("rate_limited")).toBe(429);
    expect(statusForDomainCode("cipher_key_invalid")).toBe(503);
    expect(statusForDomainCode("phone_pepper_missing")).toBe(503);
    expect(statusForDomainCode("unknown_domain_code")).toBe(500);
  });

  it("recognises a lost database connection without reading its message", () => {
    expect(isDatabaseUnavailable({ code: "P1001" })).toBe(true);
    expect(isDatabaseUnavailable({ code: "P2002" })).toBe(false);
  });

  it("turns body parser failures and bare http errors into stable codes", () => {
    expect(bodyParserCode({ type: "entity.too.large", status: 413 })).toEqual({ status: 413, code: "payload_too_large" });
    expect(bodyParserCode({ type: "entity.parse.failed" })).toEqual({ status: 400, code: "request_invalid" });
    expect(bodyParserCode(new Error("x"))).toBeNull();
    expect(codeForHttpStatus(404)).toBe("not_found");
    expect(codeForHttpStatus(400)).toBe("request_invalid");
    expect(codeForHttpStatus(502)).toBe("internal_error");
  });
});
