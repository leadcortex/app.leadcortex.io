// vitest.db.config.ts

import "dotenv/config";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Ces tests créent et effacent des lignes : jamais sur une base distante (le .env vise Neon).
for (const name of ["DATABASE_URL", "AUTH_DATABASE_URL", "MIGRATION_DATABASE_URL"]) {
  const url = process.env[name];
  if (url && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
    throw new Error(`test:db refusé : ${name} ne vise pas une base locale.`);
  }
}

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.itest.ts"],
    environment: "node",
    fileParallelism: false,
  },
});
