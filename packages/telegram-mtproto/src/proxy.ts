import { connect } from "node:net";
import { MtprotoConfigError, ProxyUnreachableError } from "./errors.js";

export interface Socks5Proxy {
  readonly host: string;
  readonly port: number;
  readonly username?: string;
  readonly password?: string;
}

export interface TeleprotoProxyOptions {
  readonly ip: string;
  readonly port: number;
  readonly socksType: 5;
  readonly timeout: number;
  readonly username?: string;
  readonly password?: string;
}

export function toTeleprotoProxy(proxy: Socks5Proxy, timeoutSeconds: number): TeleprotoProxyOptions {
  if (proxy.host.trim().length === 0) {
    throw new MtprotoConfigError("proxy host is empty");
  }
  if (!Number.isInteger(proxy.port) || proxy.port < 1 || proxy.port > 65535) {
    throw new MtprotoConfigError("proxy port is invalid");
  }
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1) {
    throw new MtprotoConfigError("proxy timeout is invalid");
  }

  const options: {
    ip: string;
    port: number;
    socksType: 5;
    timeout: number;
    username?: string;
    password?: string;
  } = {
    ip: proxy.host.trim(),
    port: proxy.port,
    socksType: 5,
    timeout: timeoutSeconds,
  };
  if (proxy.username !== undefined) {
    options.username = proxy.username;
  }
  if (proxy.password !== undefined) {
    options.password = proxy.password;
  }
  return options;
}

export function probeSocks5(proxy: TeleprotoProxyOptions, timeoutMs: number): Promise<void> {
  if (proxy.socksType !== 5) {
    return Promise.reject(new MtprotoConfigError("proxy must be SOCKS5"));
  }

  return new Promise((resolve, reject) => {
    const socket = connect({ host: proxy.ip, port: proxy.port });
    const fail = () => {
      clearTimeout(timer);
      socket.destroy();
      reject(new ProxyUnreachableError());
    };
    const timer = setTimeout(fail, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once("error", fail);
  });
}
