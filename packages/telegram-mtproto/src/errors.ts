export class MtprotoConfigError extends Error {
  readonly code = "mtproto_config_invalid";

  constructor(message: string) {
    super(message);
    this.name = "MtprotoConfigError";
  }
}

export class ProxyUnreachableError extends Error {
  readonly code = "proxy_unreachable";

  constructor() {
    super("SOCKS5 proxy is unreachable");
    this.name = "ProxyUnreachableError";
  }
}
