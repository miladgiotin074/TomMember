import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, fingerprintSecret } from "./cipher.js";
import { DomainError } from "./errors.js";

const key = "test-session-cipher-key-32chars-min";

describe("secret cipher", () => {
  it("round-trips a session string and rejects a short key", () => {
    const sealed = encryptSecret("1session-secret", key);
    expect(decryptSecret(sealed, key)).toBe("1session-secret");
    expect(fingerprintSecret("1session-secret")).toHaveLength(32);
    expect(() => encryptSecret("secret", "short")).toThrow(DomainError);
  });
});
