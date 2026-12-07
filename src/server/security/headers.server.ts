// src/server/security/headers.server.ts

// shortcut: 'unsafe-inline' dans script-src (script de thème et rendu serveur sans nonce) ;
// à remplacer par un nonce quand TanStack Start le fournira.
// Les scripts externes restent bloqués : seul notre domaine sert du JavaScript.
function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    // 'unsafe-eval' : Vite (rechargement à chaud) en dev seulement.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: blob: https://fonts.gstatic.com",
    // Logos d'entreprises, photos Google, images des e-mails (affichées à la demande).
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob:",
    [
      "connect-src 'self'",
      "https://tiles.openfreemap.org",
      "https://recherche-entreprises.api.gouv.fr",
      "https://api.gleif.org",
      // Feuille de polices relue en fetch (vue sur /app/carte puis /app/agent).
      "https://fonts.googleapis.com",
      "https://fonts.gstatic.com",
      ...(dev ? ["ws:", "wss:"] : []),
    ].join(" "),
    "worker-src 'self' blob:",
    "frame-src 'self' https://js.stripe.com",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
}
const PERMISSIONS_POLICY =
  "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), browsing-topics=()";

export function applySecurityHeaders(headers: Headers, pathname?: string): void {
  headers.set("Content-Security-Policy", contentSecurityPolicy());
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
