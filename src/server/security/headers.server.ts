// src/server/security/headers.server.ts

const CONTENT_SECURITY_POLICY = "frame-ancestors 'self'; base-uri 'self'; object-src 'none'";

export function applySecurityHeaders(headers: Headers, pathname?: string): void {
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set(
    "Referrer-Policy",
    pathname?.replace(/\/+$/, "") === "/reset-password"
      ? "no-referrer"
      : "strict-origin-when-cross-origin",
  );
  if (process.env.NODE_ENV === "production") {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }
}

export function secureResponse(response: Response, pathname?: string): Response {
  try {
    applySecurityHeaders(response.headers, pathname);
    return response;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers, pathname);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}
