import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { DomainError } from "./errors.js";

export interface SealedSecret {
  readonly ciphertext: Uint8Array;
  readonly nonce: Uint8Array;
}

export function encryptSecret(plain: string, keyMaterial: string): SealedSecret {
  const key = cipherKey(keyMaterial);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return { ciphertext: copyBytes(body), nonce: copyBytes(nonce) };
}

export function decryptSecret(sealed: SealedSecret, keyMaterial: string): string {
  if (sealed.ciphertext.length < 17) {
    throw new DomainError("cipher_invalid");
  }
  const key = cipherKey(keyMaterial);
  const tag = sealed.ciphertext.slice(sealed.ciphertext.length - 16);
  const body = sealed.ciphertext.slice(0, sealed.ciphertext.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.nonce);
  decipher.setAuthTag(tag);
  try {
    const plain = Buffer.concat([decipher.update(body), decipher.final()]);
    return plain.toString("utf8");
  } catch {
    throw new DomainError("cipher_invalid");
  }
}

export function fingerprintSecret(plain: string): Uint8Array {
  return copyBytes(createHash("sha256").update(plain).digest());
}

function cipherKey(keyMaterial: string): Buffer {
  if (keyMaterial.length < 32) {
    throw new DomainError("cipher_key_invalid");
  }
  return createHash("sha256").update(keyMaterial).digest();
}

function copyBytes(value: Uint8Array): Uint8Array {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}
