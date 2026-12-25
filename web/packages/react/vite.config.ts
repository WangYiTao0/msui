import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const packageDir = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(packageDir, "package.json"), "utf-8")) as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const externalPackages = new Set([
  "react",
  "react-dom",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
]);

function isExternal(id: string): boolean {
  if (externalPackages.has(id)) return true;
  for (const name of externalPackages) {
    if (id.startsWith(`${name}/`)) return true;
  }
  return false;
}

function copyRawCssAssets(): Plugin {
  return {
    name: "msui-copy-raw-css-assets",
    closeBundle() {
      const distDir = resolve(packageDir, "dist");
      mkdirSync(distDir, { recursive: true });
      copyFileSync(
        resolve(packageDir, "src/styles/generated/tokens.css"),
        resolve(distDir, "tokens.css"),
      );
      copyFileSync(
        resolve(packageDir, "src/styles/generated/tokens-light.css"),
        resolve(distDir, "tokens-light.css"),
      );
      copyFileSync(
        resolve(packageDir, "src/styles/theme.css"),
        resolve(distDir, "theme.css"),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), copyRawCssAssets()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    cssCodeSplit: true,
    lib: {
      entry: {
        index: resolve(packageDir, "src/index.ts"),
        "primitives/index": resolve(packageDir, "src/primitives/index.ts"),
        "components/index": resolve(packageDir, "src/components/index.ts"),
        "runtime/index": resolve(packageDir, "src/runtime/index.ts"),
        styles: resolve(packageDir, "src/styles/styles.css"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: isExternal,
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (assetInfo) => {
          if (assetInfo.names?.some((n) => n.endsWith(".css"))) {
            return "styles.css";
          }
          return "assets/[name]-[hash][extname]";
        },
      },
    },
  },
});
