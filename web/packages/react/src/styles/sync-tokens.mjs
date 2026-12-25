import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const stylesDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(stylesDir, "../../../../..");
const sourceDir = resolve(repoRoot, "src/msui");
const targetDir = resolve(stylesDir, "generated");

const TOKEN_FILES = ["tokens.css", "tokens-light.css"];

mkdirSync(targetDir, { recursive: true });

for (const filename of TOKEN_FILES) {
  const srcPath = resolve(sourceDir, filename);
  const dstPath = resolve(targetDir, filename);
  if (!existsSync(srcPath)) {
    throw new Error(`Token source file not found: ${srcPath}`);
  }
  const srcBytes = readFileSync(srcPath);
  const dstBytes = existsSync(dstPath) ? readFileSync(dstPath) : null;
  if (!dstBytes || !srcBytes.equals(dstBytes)) {
    copyFileSync(srcPath, dstPath);
  }
}
