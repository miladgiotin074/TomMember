import { describe, expect, it } from "vitest";
import { sessionCheckPlan } from "./session-plan.js";

describe("session check plan", () => {
  it("does not connect when the proxy or credentials are missing", () => {
    expect(
      sessionCheckPlan({
        cipherKey: "test-session-cipher-key-32chars-min",
        apiId: 1,
        apiHash: "hash-value",
        proxyHost: null,
      }),
    ).toBe("proxy_down");
    expect(sessionCheckPlan({ cipherKey: undefined, apiId: 1, apiHash: "hash-value", proxyHost: "127.0.0.1" })).toBe(
      "cipher_missing",
    );
    expect(
      sessionCheckPlan({
        cipherKey: "test-session-cipher-key-32chars-min",
        apiId: undefined,
        apiHash: undefined,
        proxyHost: "127.0.0.1",
      }),
    ).toBe("not_configured");
    expect(
      sessionCheckPlan({
        cipherKey: "test-session-cipher-key-32chars-min",
        apiId: 1,
        apiHash: "hash-value",
        proxyHost: "127.0.0.1",
      }),
    ).toBe("connect");
  });
});
