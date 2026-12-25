import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const packageDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@msui\/react$/, replacement: resolve(packageDir, "src/index.ts") },
      { find: /^@msui\/react\/primitives$/, replacement: resolve(packageDir, "src/primitives/index.ts") },
      { find: /^@msui\/react\/components$/, replacement: resolve(packageDir, "src/components/index.ts") },
      { find: /^@msui\/react\/runtime$/, replacement: resolve(packageDir, "src/runtime/index.ts") },
    ],
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    setupFiles: [resolve(packageDir, "tests/setup.ts")],
  },
});
