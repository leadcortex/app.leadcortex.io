// eslint.config.js

import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

const serverOnlyImport = {
  name: "server-only",
  message:
    "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
};

const databaseAccessFiles = [
  "src/server/db/database.server.ts",
  "src/server/db/with-user.server.ts",
  "src/server/auth/better-auth.server.ts",
  "src/server/auth/session.server.ts",
  // Accès offert : écriture par lc_auth, appelée seulement par admin.server.ts (runAdminAction).
  "src/server/billing/complimentary.server.ts",
  // Moteur d'envoi : seule lecture hors utilisateur (fonction SQL sequence_due_user_ids,
  // identifiants seulement) ; tout le reste passe par withUser.
  "src/server/sequences/sequence-engine.server.ts",
  "**/*.itest.ts",
];

const databaseAccessMessage =
  "Accès direct à la base interdit ici : passer par withUser (données utilisateur) ou par les modules d'authentification.";

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi", "videos"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [serverOnlyImport],
          patterns: [
            {
              group: ["**/database.server", "**/database.server.ts"],
              importNames: ["getDatabase", "getAuthDatabase"],
              message: databaseAccessMessage,
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "Literal[value=/set_config/i]", message: databaseAccessMessage },
        { selector: "TemplateElement[value.raw=/set_config/i]", message: databaseAccessMessage },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    files: databaseAccessFiles,
    rules: {
      "no-restricted-imports": ["error", { paths: [serverOnlyImport] }],
      "no-restricted-syntax": "off",
    },
  },
  eslintPluginPrettier,
);
