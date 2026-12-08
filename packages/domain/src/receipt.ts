import { platformLimit } from "@tommember/shared";
import { DomainError } from "./errors.js";

export type ReceiptMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Reads the file type from its first bytes. The type the client claims is never trusted. */
export function sniffReceipt(bytes: Uint8Array): ReceiptMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && matchesAt(bytes, 8, [0x57, 0x45, 0x42, 0x50])) {
    return "image/webp";
  }
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "application/pdf";
  }
  return null;
}

/** Accepts a receipt only when it is a known image or PDF within the size limit. */
export function acceptReceipt(bytes: Uint8Array): ReceiptMime {
  if (bytes.byteLength === 0 || bytes.byteLength > platformLimit.receiptMaxBytes) {
    throw new DomainError("receipt_too_large");
  }
  const mime = sniffReceipt(bytes);
  if (mime === null) {
    throw new DomainError("receipt_invalid");
  }
  return mime;
}

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return matchesAt(bytes, 0, prefix);
}

function matchesAt(bytes: Uint8Array, offset: number, expected: readonly number[]): boolean {
  if (bytes.byteLength < offset + expected.length) {
    return false;
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (bytes[offset + index] !== expected[index]) {
      return false;
    }
  }
  return true;
}
