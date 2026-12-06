// src/server/security/headers.server.ts

// shortcut: pas de script-src (les scripts en ligne du rendu serveur demanderaient un nonce) ;
// à durcir quand TanStack Start fournira le nonce.
const CONTENT_SECURITY_POLICY =
  "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'";
const PERMISSIONS_POLICY =
  "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), browsing-topics=()";

export function applySecurityHeaders(headers: Headers, pathname?: string): void {
  headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Permissions-Policy", PERMISSIONS_POLICY);
  headers.set(
    "Referrer-Policy",
    pathname?.replace(/\/+$/, "") === "/reset-password"
      ? "no-referrer"
      : "strict-origin-when-cross-origin",
  );
  if (process.env.NODE_ENV === "production") {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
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
