export type SessionCheckPlan = "connect" | "proxy_down" | "not_configured" | "cipher_missing";

export function sessionCheckPlan(input: {
  readonly cipherKey: string | undefined;
  readonly apiId: number | undefined;
  readonly apiHash: string | undefined;
  readonly proxyHost: string | null;
}): SessionCheckPlan {
  if (input.cipherKey === undefined) {
    return "cipher_missing";
  }
  if (input.apiId === undefined || input.apiHash === undefined) {
    return "not_configured";
  }
  if (input.proxyHost === null || input.proxyHost.trim().length === 0) {
    return "proxy_down";
  }
  return "connect";
}
