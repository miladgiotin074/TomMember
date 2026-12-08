export { MtprotoConfigError, ProxyUnreachableError } from "./errors.js";
export { connectThroughProxy, openProxiedConnection } from "./connection.js";
export type { MtprotoHandle, ProxiedConnectInput } from "./connection.js";
export { probeSocks5, toTeleprotoProxy } from "./proxy.js";
export type { Socks5Proxy, TeleprotoProxyOptions } from "./proxy.js";
