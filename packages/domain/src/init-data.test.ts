import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DomainError } from "./errors.js";
import { verifyInitData } from "./init-data.js";

const botToken = "123456789:AA-example-token-value";
const now = new Date("2026-12-08T12:00:00.000Z");

function sign(fields: Readonly<Record<string, string>>): string {
  const keys = Object.keys(fields).sort();
  const dataCheckString = keys.map((key) => `${key}=${fields[key] ?? ""}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const params = new URLSearchParams();
  for (const key of keys) {
    params.set(key, fields[key] ?? "");
  }
  params.set("hash", hash);
  return params.toString();
}

const user = JSON.stringify({
  id: 279058397,
  first_name: "میلاد",
  last_name: "نمونه",
  username: "milad_sample",
  language_code: "fa",
  photo_url: "https://cdn.example/avatar.png",
});

describe("verifyInitData", () => {
  it("accepts a signature built the way Telegram describes", () => {
    const initData = sign({
      auth_date: String(Math.floor(now.getTime() / 1000) - 60),
      query_id: "AAE",
      user,
    });
    const verified = verifyInitData(initData, botToken, now);
    expect(verified.profile.id).toBe("279058397");
    expect(verified.profile.firstName).toBe("میلاد");
    expect(verified.profile.username).toBe("milad_sample");
    expect(verified.profile.photoUrl).toBe("https://cdn.example/avatar.png");
  });

  it("accepts the same initData again inside the freshness window", () => {
    const initData = sign({
      auth_date: String(Math.floor(now.getTime() / 1000)),
      user,
    });
    const first = verifyInitData(initData, botToken, now);
    const second = verifyInitData(initData, botToken, new Date(now.getTime() + 60_000));
    expect(second.profile.id).toBe(first.profile.id);
  });

  it("includes extra signed fields such as signature", () => {
    const initData = sign({
      auth_date: String(Math.floor(now.getTime() / 1000)),
      signature: "ed25519-placeholder",
      user,
    });
    expect(verifyInitData(initData, botToken, now).profile.id).toBe("279058397");
  });

  it("rejects a tampered user and a bad token", () => {
    const initData = sign({
      auth_date: String(Math.floor(now.getTime() / 1000)),
      user,
    });
    const tampered = initData.replace("279058397", "279058398");
    expect(() => verifyInitData(tampered, botToken, now)).toThrow(DomainError);
    expect(() => verifyInitData(initData, `${botToken}-other`, now)).toThrow(DomainError);
  });

  it("rejects initData older than fifteen minutes", () => {
    const initData = sign({
      auth_date: String(Math.floor(now.getTime() / 1000) - 901),
      user,
    });
    expect(() => verifyInitData(initData, botToken, now)).toThrowError(
      expect.objectContaining({ code: "init_data_expired" }),
    );
  });

  it("rejects a future auth date, a missing user, and an unsafe id", () => {
    const future = sign({
      auth_date: String(Math.floor(now.getTime() / 1000) + 120),
      user,
    });
    const missingUser = sign({ auth_date: String(Math.floor(now.getTime() / 1000)) });
    const unsafe = sign({
      auth_date: String(Math.floor(now.getTime() / 1000)),
      user: JSON.stringify({ id: "9223372036854775808", first_name: "x" }),
    });
    expect(() => verifyInitData(future, botToken, now)).toThrow(DomainError);
    expect(() => verifyInitData(missingUser, botToken, now)).toThrow(DomainError);
    expect(() => verifyInitData(unsafe, botToken, now)).toThrow(DomainError);
  });
});
