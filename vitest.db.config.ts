// vitest.db.config.ts

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.itest.ts"],
    environment: "node",
    fileParallelism: false,
  },
});
