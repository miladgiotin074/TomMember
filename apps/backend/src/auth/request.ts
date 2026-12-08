import type { Request } from "express";
import type { RequestMeta } from "./auth.types.js";

export function requestMeta(request: Request): RequestMeta {
  const agent = readHeader(request, "user-agent");
  return {
    ip: readIp(request),
    userAgent: agent === null ? null : agent.slice(0, 300),
  };
}

export function requestBody(request: object): unknown {
  return readProperty(request, "body");
}

export function readHeader(request: object, name: string): string | null {
  if (!("header" in request)) {
    return null;
  }
  const header = request["header"];
  if (typeof header !== "function") {
    return null;
  }
  const value: unknown = header.call(request, name);
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }
  return value;
}

function readIp(request: object): string | null {
  const raw = readProperty(request, "ip");
  if (typeof raw !== "string" || raw.length === 0) {
    return null;
  }
  return raw.slice(0, 64);
}

function readProperty(target: object, name: string): unknown {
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
