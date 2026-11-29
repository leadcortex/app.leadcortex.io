// vitest.config.ts

import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Deux projets : l'app principale (alias @ -> frontend/) et l'academy, qui
// a sa propre racine d'alias (@ -> academy/src/) et a besoin d'un DOM.
// Ce fichier évite de charger le plugin tanstackStart de vite.config.ts.
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        resolve: {
          alias: {
            "@academy": r("./academy/src"),
            "@server": r("./src/server"),
            "@shared": r("./src/shared"),
            "@": r("./frontend"),
          },
        },
        test: {
          name: "app",
          include: ["frontend/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
          environment: "node",
        },
      },
      {
        plugins: [react()],
        resolve: {
          alias: { "@": r("./academy/src") },
        },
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
