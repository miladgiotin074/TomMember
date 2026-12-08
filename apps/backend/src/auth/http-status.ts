const statusByCode: ReadonlyMap<string, number> = new Map<string, number>([
  ["auth_not_configured", 503],
  ["cipher_key_invalid", 503],
  ["phone_pepper_missing", 503],
  ["dependency_down", 503],

  ["user_blocked", 403],
  ["tenant_suspended", 403],
  ["tenant_mismatch", 403],
  ["shell_forbidden", 403],

  ["order_capacity", 409],
  ["insufficient_funds", 409],
  ["wallet_conflict", 409],
  ["session_duplicate", 409],
  ["record_duplicate", 409],
  ["invalid_order_transition", 409],
  ["invalid_settlement_transition", 409],
  ["capture_exceeds_reserve", 409],
  ["payment_not_pending", 409],
  ["ticket_closed", 409],
  ["service_inactive", 409],

  ["service_not_found", 404],
  ["order_not_found", 404],
  ["payment_not_found", 404],
  ["ticket_not_found", 404],
  ["customer_not_found", 404],
  ["session_not_found", 404],
  ["receipt_not_found", 404],
  ["not_found", 404],

  ["invalid_cursor", 400],
  ["invalid_quantity", 400],
  ["invalid_phone", 400],
  ["invalid_unit_price", 400],
  ["amount_not_positive", 400],
  ["pepper_too_short", 400],
  ["cipher_invalid", 400],
  ["receipt_invalid", 400],
  ["request_invalid", 400],

  ["receipt_too_large", 413],
  ["payload_too_large", 413],

  ["rate_limited", 429],

  ["init_data_invalid", 401],
  ["init_data_expired", 401],
  ["access_invalid", 401],
  ["access_expired", 401],
  ["refresh_invalid", 401],
  ["refresh_expired", 401],
  ["refresh_reused", 401],
  ["auth_secret_invalid", 401],
]);

export function statusForDomainCode(code: string): number {
  return statusByCode.get(code) ?? 500;
}

const connectionCodes = new Set(["P1001", "P1002", "P1017", "P2024"]);

export function isDatabaseUnavailable(error: unknown): boolean {
  return connectionCodes.has(readCode(error) ?? "");
}

/** Body parser errors carry an http status and a `type` such as `entity.too.large`. */
export function bodyParserCode(error: unknown): { readonly status: number; readonly code: string } | null {
  if (typeof error !== "object" || error === null || !("type" in error)) {
    return null;
  }
  const type = error["type"];
  if (type === "entity.too.large") {
    return { status: 413, code: "payload_too_large" };
  }
  if (type === "entity.parse.failed" || type === "encoding.unsupported" || type === "charset.unsupported") {
    return { status: 400, code: "request_invalid" };
  }
  return null;
}

/** Maps a Nest HttpException status to the stable `{ code }` body every client reads. */
export function codeForHttpStatus(status: number): string {
  if (status === 404) {
    return "not_found";
  }
  if (status === 413) {
    return "payload_too_large";
  }
  if (status === 429) {
    return "rate_limited";
  }
  if (status >= 400 && status < 500) {
    return "request_invalid";
  }
  return "internal_error";
}

function readCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = error["code"];
  return typeof code === "string" ? code : undefined;
}
