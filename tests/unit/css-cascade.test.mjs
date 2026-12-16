import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as esbuild from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "../..");
// SHA-256 of the esbuild-minified original monolithic stylesheet (excluding moved @font-face URLs).
const ORIGINAL_CASCADE_SHA256 = "54ea214f52e81a6ec417fb2b44eb29f4c9a6945ef5b58296894bb2591dcaf7f4";

function inlineImports(file, stack = new Set()) {
  if (stack.has(file)) throw new Error(`Circular CSS import: ${file}`);
  stack.add(file);
  const source = fs.readFileSync(file, "utf8");
  const result = source.replace(/@import\s+["']([^"']+)["'];?/g, (_, rel) =>
    inlineImports(path.resolve(path.dirname(file), rel), stack),
  );
  stack.delete(file);
  return result;
}

test("split CSS preserves the exact original rule order and cascade", async () => {
  const indexSource = fs
    .readFileSync(path.join(ROOT, "src/styles/index.css"), "utf8")
    .replace(/@import\s+["']\.\/11-community-polish\.css["'];?\s*/g, "");
  const combined = indexSource
    .replace(/@import\s+["']([^"']+)["'];?/g, (_, rel) =>
      inlineImports(path.resolve(path.dirname(path.join(ROOT, "src/styles/index.css")), rel)),
    )
    .replace(/@font-face\{[^}]+\}\s*/g, "");
  const { code } = await esbuild.transform(combined, { loader: "css", minify: true });
  const hash = crypto.createHash("sha256").update(code).digest("hex");
  assert.equal(hash, ORIGINAL_CASCADE_SHA256, "CSS rules or cascade order drifted from the original build");
});

test("community polish layer loads last and minifies cleanly", async () => {
  const indexSource = fs.readFileSync(path.join(ROOT, "src/styles/index.css"), "utf8");
  const imports = [...indexSource.matchAll(/@import\s+["']([^"']+)["'];?/g)].map((m) => m[1]);
  assert.equal(imports[imports.length - 1], "./11-community-polish.css");
  const full = inlineImports(path.join(ROOT, "src/styles/index.css"));
  assert.ok(!/base64,[A-Za-z0-9+/=]{5000,}/.test(full));
  const { code } = await esbuild.transform(full, { loader: "css", minify: true });
  assert.ok(code.includes(".club-loyalty-hero"));
});

test("font partial keeps swap rendering and shared WOFF2 files", () => {
  const fonts = fs.readFileSync(path.join(ROOT, "src/styles/fonts.css"), "utf8");
  assert.equal((fonts.match(/@font-face/g) || []).length, 3);
  assert.equal((fonts.match(/font-display:swap/g) || []).length, 3);
  assert.ok(!fonts.includes("base64,"));
});
