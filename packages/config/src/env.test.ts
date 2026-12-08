import { describe, expect, it } from "vitest";
import { ConfigError } from "./errors.js";
import { loadBackendEnv, loadBotEnv, loadWorkerEnv } from "./env.js";

const databaseUrl = "postgresql://tommember:tommember@127.0.0.1:5432/tommember";
const redisUrl = "redis://127.0.0.1:6379";
const authSecret = "test-auth-secret-value-32chars-min";

describe("loadBackendEnv", () => {
  it("applies local defaults for port, origin, and tenant slugs", () => {
    const env = loadBackendEnv({
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
      AUTH_TOKEN_SECRET: authSecret,
    });
    expect(env.port).toBe(4000);
    expect(env.miniAppOrigin).toBe("http://localhost:3000");
    expect(env.nodeEnv).toBe("development");
    expect(env.operatorTenantSlug).toBe("operator");
    expect(env.systemTenantSlug).toBe("system");
    expect(env.operatorName).toBe("TomMember");
    expect(env.botToken).toBeUndefined();
    expect(env.superAdminTelegramIds).toEqual([]);
  });

  it("tidies the configured shop name and rejects an overly long one", () => {
    const base = { DATABASE_URL: databaseUrl, REDIS_URL: redisUrl, AUTH_TOKEN_SECRET: authSecret };
    expect(loadBackendEnv({ ...base, OPERATOR_NAME: "  فروشگاه   ممبر  " }).operatorName).toBe("فروشگاه ممبر");
    expect(loadBackendEnv({ ...base, OPERATOR_NAME: "   " }).operatorName).toBe("TomMember");
    expect(loadBackendEnv({ ...base, OPERATOR_NAME: "ب".repeat(64) }).operatorName).toHaveLength(64);
    expect(() => loadBackendEnv({ ...base, OPERATOR_NAME: "x".repeat(65) })).toThrow(ConfigError);
  });

  it("keeps a bot token and super-admin ids used by Mini App login", () => {
    const env = loadBackendEnv({
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
      AUTH_TOKEN_SECRET: authSecret,
      BOT_TOKEN: "123456789:AA-example-token-value",
      SUPER_ADMIN_TELEGRAM_IDS: "100, 100, 200",
    });
    expect(env.botToken).toBe("123456789:AA-example-token-value");
    expect(env.superAdminTelegramIds).toEqual(["100", "200"]);
  });

  it("rejects a missing database url", () => {
    expect(() => loadBackendEnv({ REDIS_URL: redisUrl, AUTH_TOKEN_SECRET: authSecret })).toThrow(
      ConfigError,
    );
  });

  it("rejects a short auth secret, identical tenant slugs, and a bad telegram id", () => {
    expect(() =>
      loadBackendEnv({ DATABASE_URL: databaseUrl, REDIS_URL: redisUrl, AUTH_TOKEN_SECRET: "short" }),
    ).toThrow(ConfigError);
    expect(() =>
      loadBackendEnv({
        DATABASE_URL: databaseUrl,
        REDIS_URL: redisUrl,
        AUTH_TOKEN_SECRET: authSecret,
        OPERATOR_TENANT_SLUG: "same",
        SYSTEM_TENANT_SLUG: "same",
      }),
    ).toThrow(ConfigError);
    expect(() =>
      loadBackendEnv({
        DATABASE_URL: databaseUrl,
        REDIS_URL: redisUrl,
        AUTH_TOKEN_SECRET: authSecret,
        SUPER_ADMIN_TELEGRAM_IDS: "abc",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects a port outside the TCP range", () => {
    expect(() =>
      loadBackendEnv({
        DATABASE_URL: databaseUrl,
        REDIS_URL: redisUrl,
        AUTH_TOKEN_SECRET: authSecret,
        BACKEND_PORT: "70000",
      }),
    ).toThrow(ConfigError);
  });
});

describe("loadBotEnv", () => {
  it("starts without a bot token while polling is disabled", () => {
    const env = loadBotEnv({ REDIS_URL: redisUrl, BOT_ENABLED: "false" });
    expect(env.botEnabled).toBe(false);
    expect(env.botToken).toBeUndefined();
  });

  it("requires a token when polling is enabled", () => {
    expect(() => loadBotEnv({ REDIS_URL: redisUrl, BOT_ENABLED: "true" })).toThrow(ConfigError);
  });

  it("keeps the token when polling is enabled", () => {
    const env = loadBotEnv({
      REDIS_URL: redisUrl,
      BOT_ENABLED: "true",
      BOT_TOKEN: "123456789:AA-example-token-value",
    });
    expect(env.botToken).toBe("123456789:AA-example-token-value");
  });
});

describe("loadWorkerEnv", () => {
  it("uses the approved initial capacity defaults", () => {
    const env = loadWorkerEnv({ DATABASE_URL: databaseUrl, REDIS_URL: redisUrl });
    expect(env.maxConcurrentOrders).toBe(10);
    expect(env.maxConnections).toBe(1);
    expect(env.heartbeatMs).toBe(10000);
    expect(env.role).toBe("infrastructure");
  });
});
