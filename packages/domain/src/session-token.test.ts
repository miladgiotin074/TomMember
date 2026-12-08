import { describe, expect, it } from "vitest";
import { DomainError } from "./errors.js";
import {
  createRefreshSecret,
  hashRefreshToken,
  readBearerToken,
  signAccessToken,
  verifyAccessToken,
} from "./session-token.js";

const secret = "test-auth-secret-value-32chars-min";
const now = new Date("2026-12-08T12:00:00.000Z");
const claims = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  sessionId: "33333333-3333-4333-8333-333333333333",
  tokenVersion: 0,
};

describe("access tokens", () => {
  it("round-trips claims and rejects tampering, expiry, and a short secret", () => {
    const issued = signAccessToken(claims, secret, now);
    expect(verifyAccessToken(issued.token, secret, now)).toEqual(claims);
    const [prefix, payload, signature] = issued.token.split(".");
    expect(() => verifyAccessToken(`${prefix}.${payload}.${signature}x`, secret, now)).toThrow(DomainError);
    expect(() => verifyAccessToken(issued.token, `${secret}-other-secret-value`, now)).toThrow(DomainError);
    expect(() => verifyAccessToken(issued.token, secret, new Date(now.getTime() + 16 * 60_000))).toThrowError(
      expect.objectContaining({ code: "access_expired" }),
    );
    expect(() => signAccessToken(claims, "short-secret", now)).toThrow(DomainError);
  });
});

describe("refresh secrets", () => {
  it("hashes only well-formed tokens and reads a bearer header", () => {
    const refresh = createRefreshSecret();
    expect(hashRefreshToken(refresh.token)).toBe(refresh.hash);
    expect(() => hashRefreshToken("short")).toThrow(DomainError);
    expect(readBearerToken(`Bearer ${refresh.token}`)).toBe(refresh.token);
    expect(() => readBearerToken("Basic abc")).toThrow(DomainError);
  });
});
