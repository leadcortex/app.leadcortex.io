// src/server/security/client-ip.server.ts

export const CLIENT_IP_HEADER = "x-lc-client-ip";

export function withClientIp(request: Request, ip: string | undefined): Request {
  const headers = new Headers(request.headers);
  headers.delete("x-forwarded-for");
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request, { headers });
}
