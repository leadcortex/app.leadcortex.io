// src/server/onboarding/key-hint.server.ts

export function keyHint(key: string): string {
  return key.length >= 16 ? key.slice(-4) : "";
}
