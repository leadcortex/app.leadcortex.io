// src/server/security/client-ip.server.ts

import { isIP } from "node:net";

export const CLIENT_IP_HEADER = "x-lc-client-ip";

export function proxiedIp(request: Request): string | undefined {
  // Render place toujours l'application derrière son proxy (variable RENDER=true
  // posée par l'hébergeur) : l'adresse du visiteur est la dernière de X-Forwarded-For.
  const trusted = process.env.TRUSTED_PROXY === "true" || process.env.RENDER === "true";
  if (!trusted) return undefined;
  const last = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return last && isIP(last) ? last : undefined;
}

export function withClientIp(request: Request, socketIp: string | undefined): Request {
  const ip = proxiedIp(request) ?? socketIp;
  const headers = new Headers(request.headers);
  headers.delete("x-forwarded-for");
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return new Request(request.url, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    signal: request.signal,
    duplex: "half",
  } as RequestInit);
}
