import { DomainError } from "@tommember/domain";
import { idempotencyKeySchema, parseInput } from "@tommember/validation";
import { actorFor } from "../auth/actor.js";
import type { Actor } from "../auth/auth.types.js";
import { readHeader } from "../auth/request.js";

export function actorOf(request: object): Actor {
  const actor = actorFor(request);
  if (actor === undefined) {
    throw new DomainError("access_invalid");
  }
  return actor;
}

export function idempotencyKeyOf(request: object): string {
  return parseInput(idempotencyKeySchema, readHeader(request, "idempotency-key"));
}

export function queryValue(request: object, name: string): string | undefined {
  const query = ownValue(request, "query");
  if (typeof query !== "object" || query === null) {
    return undefined;
  }
  for (const [key, value] of Object.entries(query)) {
    if (key === name && typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

export function decodeBase64(value: string): Uint8Array {
  const decoded = Buffer.from(value, "base64");
  if (decoded.byteLength === 0) {
    throw new DomainError("receipt_invalid");
  }
  return new Uint8Array(decoded);
}

export function listenClose(target: object, done: () => void): void {
  const on = ownValue(target, "on");
  if (typeof on !== "function") {
    return;
  }
  on.call(target, "close", done);
}

export function ownValue(target: object, name: string): unknown {
  let current: object | null = target;
  while (current !== null) {
    const described = Object.getOwnPropertyDescriptor(current, name);
    if (described !== undefined) {
      return described.get === undefined ? described.value : described.get.call(target);
    }
    const prototype: unknown = Object.getPrototypeOf(current);
    current = typeof prototype === "object" && prototype !== null ? prototype : null;
  }
  return undefined;
}
