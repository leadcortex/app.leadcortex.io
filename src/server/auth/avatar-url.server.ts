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

export function assertHttpsAvatar(data: Record<string, unknown>): void {
  for (const key of ["image", "avatarUrl"]) {
    const value = data[key];
    if (value === undefined || value === null) continue;
    if (!isHttpsUrl(value)) throw new APIError("BAD_REQUEST", { message: MESSAGE });
  }
}
