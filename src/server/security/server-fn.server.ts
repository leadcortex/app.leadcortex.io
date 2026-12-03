// src/server/security/server-fn.server.ts

const UNKNOWN_MESSAGES = [
  "Server function info not found for ",
  "Server function not accessible from client: ",
  "Invalid server function ID: ",
];

export function isUnknownServerFn(error: unknown): boolean {
  return error instanceof Error && UNKNOWN_MESSAGES.some((m) => error.message.startsWith(m));
}

export function isEmptyServerFnPath(pathname: string | undefined): boolean {
  if (!pathname?.startsWith("/_serverFn/")) return false;
  const id = pathname.slice("/_serverFn/".length).split("/")[0];
  return id === "";
}

// Le plus gros envoi prévu : un lot d'import de prospects (200 lignes) ou une photo recadrée.
export const SERVER_FN_MAX_BYTES = 4 * 1024 * 1024;

/** Corps déclaré trop gros, ou absent de déclaration (envoi en flux), sur une fonction serveur. */
export function isOversizedServerFnRequest(
  request: Request,
  pathname: string | undefined,
): boolean {
  if (!pathname?.startsWith("/_serverFn/") || request.method === "GET") return false;
  const declared = request.headers.get("content-length");
  if (declared === null) return request.body !== null;
  const bytes = Number(declared);
  return !Number.isFinite(bytes) || bytes > SERVER_FN_MAX_BYTES;
}

export function oversizedServerFnResponse(): Response {
  return Response.json(
    { error: "Envoi trop volumineux." },
    { status: 413, headers: { "Cache-Control": "no-store" } },
  );
}

export function unknownServerFnResponse(): Response {
  return Response.json(
    { error: "Fonction introuvable." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
