// vitest.config.ts
// Config des tests (npm test). Deux projets :
// - app : l'application (alias du tsconfig, @ -> frontend/) ;
// - academy : l'Académie (en pause), qui a sa propre racine d'alias (@ -> academy/src/) et un DOM.

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react(), tsconfigPaths()],
        test: {
          name: "app",
          include: ["frontend/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
        },
      },
      {
        plugins: [react()],
        resolve: { alias: { "@": r("./academy/src") } },
        test: {
          name: "academy",
          include: ["academy/src/**/*.test.{ts,tsx}"],
          environment: "happy-dom",
          setupFiles: ["academy/src/test/setup.ts"],
        },
      },
    ],
  },
});
