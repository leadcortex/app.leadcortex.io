// src/server/auth/avatar-url.server.ts

import { APIError } from "better-auth/api";

const MESSAGE = "L'adresse de l'avatar doit commencer par https://.";

function isHttpsUrl(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "";
  } catch {
    return false;
  }
}

// Photo téléversée depuis Paramètres : réduite à 256 px côté navigateur, stockée en data URL.
// shortcut: stockée dans la table users et renvoyée par /api/me, passer à un stockage de fichiers si les photos grossissent.
export const MAX_UPLOADED_AVATAR_LENGTH = 200_000;
const UPLOADED_AVATAR = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export function isUploadedAvatar(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_UPLOADED_AVATAR_LENGTH &&
    UPLOADED_AVATAR.test(value)
  );
}

export function assertHttpsAvatar(data: Record<string, unknown>): void {
  for (const key of ["image", "avatarUrl"]) {
    const value = data[key];
    if (value === undefined || value === null) continue;
    if (!isHttpsUrl(value)) throw new APIError("BAD_REQUEST", { message: MESSAGE });
  }
}
