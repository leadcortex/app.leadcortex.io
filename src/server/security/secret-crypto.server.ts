// src/server/security/secret-crypto.server.ts
//
// Chiffrement des secrets utilisateur (clés API des fournisseurs IA).
//
//  - AES-256-GCM (chiffrement authentifié) avec un IV aléatoire de 12 octets
//    par chiffrement.
//  - Clé maîtresse lue côté serveur uniquement : API_KEYS_ENCRYPTION_KEY
//    (32 octets en hexadécimal = 64 caractères). Elle n'est jamais envoyée au
//    navigateur et n'est jamais stockée en base.
//  - Données associées (AAD) : le chiffré est lié à son propriétaire et à son
//    usage (« user:<id>|provider:<nom> »). Un chiffré copié vers un autre
//    utilisateur ou un autre fournisseur ne se déchiffre pas.
//  - Rotation : définir la nouvelle clé dans API_KEYS_ENCRYPTION_KEY et
//    l'ancienne dans API_KEYS_ENCRYPTION_KEY_PREVIOUS. Les anciens chiffrés
//    restent lisibles et sont ré-écrits avec la nouvelle clé à leur prochain
//    usage (voir `needsReEncryption`).

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const FORMAT_VERSION = "s1";
const KEY_PATTERN = /^[\da-fA-F]{64}$/;

type MasterKey = { id: string; key: Buffer };

function readKey(name: string): MasterKey | null {
  const value = process.env[name];
  if (!value) return null;
  if (!KEY_PATTERN.test(value)) {
    throw new Error(`${name} doit contenir 32 octets encodés en 64 caractères hexadécimaux.`);
  }
  const key = Buffer.from(value, "hex");
  // Identifiant public et court de la clé (empreinte), pour savoir quelle clé
  // a servi sans rien révéler d'elle.
  const id = createHash("sha256").update(key).digest("base64url").slice(0, 8);
  return { id, key };
}

function currentKey(): MasterKey {
  const key = readKey("API_KEYS_ENCRYPTION_KEY");
  if (!key) {
    throw new Error("API_KEYS_ENCRYPTION_KEY est requis pour enregistrer des clés API.");
  }
  return key;
}

function keyById(id: string): MasterKey | null {
  for (const name of ["API_KEYS_ENCRYPTION_KEY", "API_KEYS_ENCRYPTION_KEY_PREVIOUS"]) {
    const key = readKey(name);
    if (key?.id === id) return key;
  }
  return null;
}

export function isSecretEncryptionConfigured(): boolean {
  try {
    return readKey("API_KEYS_ENCRYPTION_KEY") !== null;
  } catch {
    return false;
  }
}

export function encryptSecret(plaintext: string, context: string): string {
  const { id, key } = currentKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    FORMAT_VERSION,
    id,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function parse(value: string) {
  const [version, keyId, iv, tag, ciphertext, ...extra] = value.split(".");
  if (version !== FORMAT_VERSION || !keyId || !iv || !tag || !ciphertext || extra.length > 0) {
    throw new Error("Format de secret chiffré non pris en charge.");
  }
  return { keyId, iv, tag, ciphertext };
}

export function decryptSecret(value: string, context: string): string {
  const parts = parse(value);
  const master = keyById(parts.keyId);
  if (!master) throw new Error("Clé de chiffrement inconnue pour ce secret.");
  const decipher = createDecipheriv("aes-256-gcm", master.key, Buffer.from(parts.iv, "base64url"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(parts.tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(parts.ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/** Vrai si le secret a été chiffré avec une ancienne clé (rotation en cours). */
export function needsReEncryption(value: string): boolean {
  try {
    return parse(value).keyId !== currentKey().id;
  } catch {
    return false;
  }
}

export function apiKeyContext(userId: string, provider: string): string {
  return `user:${userId}|provider:${provider}`;
}
