import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import { MtprotoConfigError, ProxyUnreachableError } from "./errors.js";
import { openProxiedConnection } from "./connection.js";
import { probeSocks5, toTeleprotoProxy } from "./proxy.js";

const proxy = { host: "127.0.0.1", port: 10808 };

describe("toTeleprotoProxy", () => {
  it("builds the documented SOCKS5 options and keeps credentials when present", () => {
    expect(toTeleprotoProxy({ ...proxy, username: "u", password: "p" }, 8)).toEqual({
      ip: "127.0.0.1",
      port: 10808,
      socksType: 5,
      timeout: 8,
      username: "u",
      password: "p",
    });
  });

  it("refuses an empty host or a direct-connect fallback", () => {
    expect(() => toTeleprotoProxy({ host: " ", port: 10808 }, 8)).toThrow(MtprotoConfigError);
    expect(() => toTeleprotoProxy({ host: "127.0.0.1", port: 0 }, 8)).toThrow(MtprotoConfigError);
  });
});

describe("openProxiedConnection", () => {
  const input = {
    session: "saved-session",
    apiId: 1000,
    apiHash: "hash",
    proxy,
    timeoutSeconds: 5,
    probeTimeoutMs: 200,
  };

  it("does not open a client when the proxy probe fails", async () => {
    let connected = false;
    await expect(
      openProxiedConnection(input, {
        probe: async () => {
          throw new ProxyUnreachableError();
        },
        connect: async () => {
          connected = true;
          throw new Error("client should not be constructed");
        },
      }),
    ).rejects.toBeInstanceOf(ProxyUnreachableError);
    expect(connected).toBe(false);
  });

  it("passes SOCKS5 options only after the probe succeeds", async () => {
    const handle = await openProxiedConnection(input, {
      probe: async () => undefined,
      connect: async (connectInput) => {
        expect(connectInput.proxy.socksType).toBe(5);
        expect(connectInput.proxy.ip).toBe("127.0.0.1");
        return {
          isAuthorized: async () => true,
          getOwnUserId: async () => "1",
          disconnect: async () => undefined,
          saveSession: () => "saved-session",
        };
      },
    });
    await expect(handle.getOwnUserId()).resolves.toBe("1");
  });
});

describe("probeSocks5", () => {
  it("accepts an open local port and rejects a closed one", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    if (address === null || typeof address === "string") {
      throw new Error("test server did not bind");
    }
    const openProxy = toTeleprotoProxy({ host: "127.0.0.1", port: address.port }, 2);
    await probeSocks5(openProxy, 1000);
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });

    const closedProxy = toTeleprotoProxy({ host: "127.0.0.1", port: address.port }, 2);
    await expect(probeSocks5(closedProxy, 1000)).rejects.toBeInstanceOf(ProxyUnreachableError);
  });
});
