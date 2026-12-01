// src/server/http/web.server.ts

export function appUrl(): URL {
  const value = process.env.APP_URL;
  if (!value) throw new Error("APP_URL is required.");
  const url = new URL(value);
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("APP_URL must contain only the application origin.");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && !isLocalHttp(url)) {
    throw new Error("APP_URL must use HTTPS in production.");
  }
  return url;
}

function isLocalHttp(url: URL): boolean {
  if (process.env.APP_LOCAL_HTTP !== "true") return false;
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("APP_LOCAL_HTTP=true is only allowed for a localhost APP_URL.");
  }
  return true;
}

function isSecureCookie(): boolean {
  return appUrl().protocol === "https:";
}

export function readCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function cookie(name: string, value: string, maxAge: number): string {
  const secure = isSecureCookie() ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function expiredCookie(name: string): string {
  const secure = isSecureCookie() ? "; Secure" : "";
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function responseWithCookies(response: Response, cookies: string[]): Response {
  const headers = new Headers(response.headers);
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === appUrl().origin;
  } catch {
    return false;
  }
}

export async function readLimitedBody(request: Request, maxBytes: number): Promise<string | null> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return null;

  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}
