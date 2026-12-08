import { describe, expect, it } from "vitest";
import { backendUrl, initDataFromHash, messageForAuthCode, parseSession } from "./auth-api";

const refreshToken = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQR";

describe("mini-app auth client", () => {
  it("reads the backend url and the Persian failure copy", () => {
    const previous = process.env.NEXT_PUBLIC_BACKEND_URL;
    delete process.env.NEXT_PUBLIC_BACKEND_URL;
    expect(backendUrl()).toBe("http://127.0.0.1:4000");
    process.env.NEXT_PUBLIC_BACKEND_URL = "http://127.0.0.1:4000/";
    expect(backendUrl()).toBe("http://127.0.0.1:4000");
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_BACKEND_URL;
    } else {
      process.env.NEXT_PUBLIC_BACKEND_URL = previous;
    }
    expect(messageForAuthCode("network")).toBe("ارتباط با سرور برقرار نشد.");
    expect(messageForAuthCode("init_data_expired")).toContain("منقضی");
    expect(messageForAuthCode("outside")).toContain("تلگرام");
    expect(messageForAuthCode("init_data_invalid")).toContain("توکن");
  });

  it("reads Telegram init data from the mini app hash", () => {
    const raw = "query_id=AAE&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc";
    const hash = `#tgWebAppData=${encodeURIComponent(raw)}&tgWebAppVersion=8.0&tgWebAppPlatform=android`;
    expect(initDataFromHash(hash)).toBe(raw);
    expect(initDataFromHash("")).toBeNull();
    expect(initDataFromHash("#tgWebAppVersion=8.0")).toBeNull();
  });

  it("accepts a session payload and rejects a short refresh token", () => {
    const session = parseSession({
      accessToken: "v1.payload.signature",
      accessExpiresAt: "2026-12-08T12:15:00.000Z",
      refreshToken,
      refreshExpiresAt: "2026-12-15T12:00:00.000Z",
      identity: {
        userId: "6c1d5b4a-1f2e-4a3b-8c7d-9e0f1a2b3c4d",
        tenantId: "6c1d5b4a-1f2e-4a3b-8c7d-9e0f1a2b3c4e",
        tenantSlug: "operator",
        tenantName: "اپراتور",
        shell: "customer",
        displayName: "میلاد",
        username: null,
      },
    });
    expect(session.identity.shell).toBe("customer");
    expect(session.identity.username).toBeNull();
    expect(() => parseSession({ ...session, refreshToken: "short" })).toThrow("session_invalid");
  });
});
