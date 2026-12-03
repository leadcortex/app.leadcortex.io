// frontend/lib/people/safe-link.ts

/**
 * Lien cliquable sûr : http(s) seulement. Un lien saisi sans protocole reçoit
 * https:// ; javascript:, data:, etc. renvoient null (anti-XSS).
 */
export function safeHref(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(candidate)) return null;
  const url = new URL(candidate);
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
}
