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

export function unknownServerFnResponse(): Response {
  return Response.json(
    { error: "Fonction introuvable." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
