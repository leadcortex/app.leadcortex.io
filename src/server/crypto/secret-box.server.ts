// src/server/crypto/secret-box.server.ts

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const UNREADABLE = "Secret illisible.";

function masterKey(): Buffer {
  // API_KEYS_ENCRYPTION_KEY : nom utilisé par l'ancienne version, accepté en repli.
  const value = process.env.API_KEY_ENCRYPTION_KEY || process.env.API_KEYS_ENCRYPTION_KEY;
  if (!value || !/^[\da-fA-F]{64}$/.test(value)) {
    throw new Error(
      "API_KEY_ENCRYPTION_KEY must be 32 bytes encoded as 64 hexadecimal characters.",
    );
  }
  return Buffer.from(value, "hex");
}

function contextBytes(context: string): Buffer {
  if (typeof context !== "string" || context.length === 0) {
    throw new Error("Contexte de chiffrement requis.");
  }
  return Buffer.from(context, "utf8");
}

export function sealSecret(plain: string, context: string): string {
  const aad = contextBytes(context);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function openSecret(sealed: string, context: string): string {
  const aad = contextBytes(context);
  const key = masterKey();
  const [version, iv, tag, ciphertext, ...extra] = String(sealed).split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext || extra.length > 0) {
    throw new Error(UNREADABLE);
  }
  const ivBytes = Buffer.from(iv, "base64url");
  const tagBytes = Buffer.from(tag, "base64url");
  if (ivBytes.length !== 12 || tagBytes.length !== 16) throw new Error(UNREADABLE);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, ivBytes, { authTagLength: 16 });
    decipher.setAAD(aad);
    decipher.setAuthTag(tagBytes);
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error(UNREADABLE);
  }
}
