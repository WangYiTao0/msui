import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cn } from "../src/utils/cn";

const testsDir = dirname(fileURLToPath(import.meta.url));
const reactPkgDir = resolve(testsDir, "..");
const srcDir = resolve(reactPkgDir, "src");
const generatedDir = resolve(srcDir, "styles/generated");
const repoRoot = resolve(reactPkgDir, "../../..");
const showcaseSrcDir = resolve(repoRoot, "web/apps/showcase/src");
const examplePluginSrcDir = resolve(repoRoot, "examples/react-plugin/frontend/src");
const pythonMsuiDir = resolve(repoRoot, "src/msui");

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".css"]);

const LITERAL_COLOR_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "hex color", regex: /#(?:[0-9a-fA-F]{3,8})\b/g },
  { label: "rgb/rgba", regex: /\brgba?\s*\(/gi },
  { label: "hsl/hsla", regex: /\bhsla?\s*\(/gi },
  { label: "oklch", regex: /\boklch\s*\(/gi },
  { label: "oklab", regex: /\boklab\s*\(/gi },
  { label: "color-mix", regex: /\bcolor-mix\s*\(/gi },
  {
    label: "tailwind color opacity modifier",
    regex: /\b(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|shadow)-[a-z0-9-]+\/\d{1,3}\b/g,
  },
];

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = resolve(dir, entry);
    if (fullPath === generatedDir) continue;
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (SOURCE_EXTENSIONS.has(extname(entry))) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseCssCustomProperties(css: string): Map<string, string> {
  const cleaned = stripCssComments(css);
  const props = new Map<string, string>();
  const regex = /--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    props.set(match[1], match[2].trim());
  }
  return props;
}

function isColorTokenValue(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value) || /^rgba?\(/i.test(value);
}

describe("tokens & style gate", () => {
  it("contains zero literal color values across @msui/react src (excluding generated/)", () => {
    const files = collectSourceFiles(srcDir);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      const rel = relative(reactPkgDir, file);
      for (const { label, regex } of LITERAL_COLOR_PATTERNS) {
        regex.lastIndex = 0;
        const matches = content.match(regex);
        if (matches && matches.length > 0) {
          violations.push(`${rel} [${label}]: ${matches.join(", ")}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains zero literal color values across showcase src", () => {
    const files = collectSourceFiles(showcaseSrcDir);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      const rel = relative(repoRoot, file);
      for (const { label, regex } of LITERAL_COLOR_PATTERNS) {
        regex.lastIndex = 0;
        const matches = content.match(regex);
        if (matches && matches.length > 0) {
          violations.push(`${rel} [${label}]: ${matches.join(", ")}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("contains zero literal color values across examples/react-plugin/frontend/src", () => {
    const files = collectSourceFiles(examplePluginSrcDir);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      const rel = relative(repoRoot, file);
      for (const { label, regex } of LITERAL_COLOR_PATTERNS) {
        regex.lastIndex = 0;
        const matches = content.match(regex);
        if (matches && matches.length > 0) {
          violations.push(`${rel} [${label}]: ${matches.join(", ")}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps generated tokens.css and tokens-light.css byte-identical to src/msui/", () => {
    for (const name of ["tokens.css", "tokens-light.css"]) {
      const canonical = readFileSync(resolve(pythonMsuiDir, name));
      const synced = readFileSync(resolve(generatedDir, name));
      expect(synced.equals(canonical), `${name} must match src/msui/${name} byte-for-byte`).toBe(
        true,
      );
    }
  });

  it("exposes every color token from src/msui/tokens.css in theme.css @theme", () => {
    const tokensCss = readFileSync(resolve(pythonMsuiDir, "tokens.css"), "utf-8");
    const themeCss = readFileSync(resolve(srcDir, "styles/theme.css"), "utf-8");

    const allTokens = parseCssCustomProperties(tokensCss);
    const colorTokens = [...allTokens.entries()]
      .filter(([, value]) => isColorTokenValue(value))
      .map(([name]) => name);

    expect(colorTokens.length).toBeGreaterThan(0);

    const themeBlockMatch = stripCssComments(themeCss).match(/@theme\s*\{([\s\S]*?)\n\}/);
    expect(themeBlockMatch, "theme.css must declare a @theme block").not.toBeNull();
    const themeBlock = themeBlockMatch![1];

    expect(themeBlock).toContain("--color-*: initial;");

    const missing = colorTokens.filter((token) => {
      const expected = `--color-${token}: var(--${token});`;
      return !themeBlock.includes(expected);
    });

    expect(missing).toEqual([]);
  });

  it("merges conflicting Tailwind classes cleanly via cn()", () => {
    expect(cn("px-2 py-1 text-text", "px-4", false && "hidden", undefined)).toBe(
      "py-1 text-text px-4",
    );
    expect(cn("bg-card", "bg-card-hover")).toBe("bg-card-hover");
  });
});
