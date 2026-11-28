// src/server/security/log-error.server.ts

function clean(value: string): string {
  return value.replace(/[^\w.-]/g, "");
}

function summary(error: unknown): string {
  if (!(error instanceof Error)) return "inconnue";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number"
    ? `${clean(error.name)} ${clean(String(code))}`
    : clean(error.name);
}

export function logServerError(scope: string, error: unknown): void {
  console.error(`[${scope}] erreur interne : ${summary(error)}`);
  if (process.env.NODE_ENV !== "production") console.error(error);
}
