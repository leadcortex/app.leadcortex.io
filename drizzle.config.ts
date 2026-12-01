// drizzle.config.ts

import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set MIGRATION_DATABASE_URL before running Drizzle Kit.");
}
const parsedUrl = URL.canParse(databaseUrl) ? new URL(databaseUrl) : undefined;
// Base distante (ex. Neon en production) : seulement sur demande explicite,
// et toujours en TLS.
const allowRemote = process.env.MIGRATION_ALLOW_REMOTE === "true";
const isLoopback = !!parsedUrl && ["localhost", "127.0.0.1"].includes(parsedUrl.hostname);
if (
  allowRemote &&
  parsedUrl &&
  !isLoopback &&
  parsedUrl.searchParams.get("sslmode") !== "require"
) {
  throw new Error("A remote MIGRATION_DATABASE_URL must use sslmode=require.");
}
if (
  !parsedUrl ||
  (!isLoopback && !allowRemote) ||
  [...parsedUrl.searchParams.keys()].some((key) => ["host", "hostaddr"].includes(key.toLowerCase()))
) {
  throw new Error(
    "MIGRATION_DATABASE_URL must target localhost or 127.0.0.1 (set MIGRATION_ALLOW_REMOTE=true for a remote database).",
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/auth-schema.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
