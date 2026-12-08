export function statusForDomainCode(code: string): number {
  if (code === "auth_not_configured" || code === "cipher_key_invalid" || code === "dependency_down") {
    return 503;
  }
  if (
    code === "user_blocked" ||
    code === "tenant_suspended" ||
    code === "tenant_mismatch" ||
    code === "shell_forbidden"
  ) {
    return 403;
  }
  if (
    code === "order_capacity" ||
    code === "insufficient_funds" ||
    code === "wallet_conflict" ||
    code === "session_duplicate" ||
    code === "record_duplicate" ||
    code === "invalid_order_transition" ||
    code === "invalid_settlement_transition" ||
    code === "capture_exceeds_reserve"
  ) {
    return 409;
  }
  if (code === "service_not_found" || code === "order_not_found" || code === "payment_not_found" || code === "ticket_not_found") {
    return 404;
  }
  if (
    code === "invalid_cursor" ||
    code === "invalid_quantity" ||
    code === "invalid_phone" ||
    code === "invalid_unit_price" ||
    code === "amount_not_positive" ||
    code === "pepper_too_short" ||
    code === "cipher_invalid"
  ) {
    return 400;
  }
  if (
    code === "init_data_invalid" ||
    code === "init_data_expired" ||
    code === "access_invalid" ||
    code === "access_expired" ||
    code === "refresh_invalid" ||
    code === "refresh_expired" ||
    code === "refresh_reused" ||
    code === "auth_secret_invalid"
  ) {
    return 401;
  }
  return 500;
}

const connectionCodes = new Set(["P1001", "P1002", "P1017", "P2024"]);

export function isDatabaseUnavailable(error: unknown): boolean {
  return connectionCodes.has(readCode(error) ?? "");
}

function readCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = error["code"];
  return typeof code === "string" ? code : undefined;
}
