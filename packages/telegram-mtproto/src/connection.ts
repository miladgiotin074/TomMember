import { TelegramClient } from "teleproto";
import { StringSession } from "teleproto/sessions";
import { MtprotoConfigError } from "./errors.js";
import {
  probeSocks5,
  toTeleprotoProxy,
  type Socks5Proxy,
  type TeleprotoProxyOptions,
} from "./proxy.js";

export interface ProxiedConnectInput {
  readonly session: string;
  readonly apiId: number;
  readonly apiHash: string;
  readonly proxy: Socks5Proxy;
  readonly timeoutSeconds: number;
  readonly probeTimeoutMs: number;
}

export interface MtprotoHandle {
  isAuthorized(): Promise<boolean>;
  getOwnUserId(): Promise<string>;
  disconnect(): Promise<void>;
  saveSession(): string;
}

interface ConnectDependencies {
  probe(proxy: TeleprotoProxyOptions): Promise<void>;
  connect(input: {
    session: string;
    apiId: number;
    apiHash: string;
    proxy: TeleprotoProxyOptions;
  }): Promise<MtprotoHandle>;
}

function assertSessionConfig(input: ProxiedConnectInput): void {
  if (input.session.trim().length === 0) {
    throw new MtprotoConfigError("session string is empty");
  }
  if (!Number.isInteger(input.apiId) || input.apiId <= 0) {
    throw new MtprotoConfigError("api id is invalid");
  }
  if (input.apiHash.trim().length === 0) {
    throw new MtprotoConfigError("api hash is empty");
  }
}

export async function openProxiedConnection(
  input: ProxiedConnectInput,
  dependencies: ConnectDependencies,
): Promise<MtprotoHandle> {
  assertSessionConfig(input);
  const proxy = toTeleprotoProxy(input.proxy, input.timeoutSeconds);
  await dependencies.probe(proxy);
  return dependencies.connect({
    session: input.session,
    apiId: input.apiId,
    apiHash: input.apiHash,
    proxy,
  });
}

export async function connectWithTeleproto(input: {
  readonly session: string;
  readonly apiId: number;
  readonly apiHash: string;
  readonly proxy: TeleprotoProxyOptions;
}): Promise<MtprotoHandle> {
  const client = new TelegramClient(new StringSession(input.session), input.apiId, input.apiHash, {
    connectionRetries: 2,
    proxy: input.proxy,
  });
  await client.connect();
  return {
    isAuthorized: () => client.isUserAuthorized(),
    getOwnUserId: async () => {
      const me = await client.getMe();
      const id = me.id;
      if (typeof id === "bigint" || typeof id === "number") {
        return String(id);
      }
      throw new MtprotoConfigError("telegram user id is missing");
    },
    disconnect: () => client.disconnect(),
    saveSession: () => {
      const saved = client.session.save();
      if (typeof saved !== "string" || saved.length === 0) {
        throw new MtprotoConfigError("session did not persist");
      }
      return saved;
    },
  };
}

export function connectThroughProxy(input: ProxiedConnectInput): Promise<MtprotoHandle> {
  return openProxiedConnection(input, {
    probe: (proxy) => probeSocks5(proxy, input.probeTimeoutMs),
    connect: connectWithTeleproto,
  });
}
