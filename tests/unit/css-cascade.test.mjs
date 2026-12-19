import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as esbuild from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "../..");
// SHA-256 of the esbuild-minified original 00..10 monolithic stylesheet (excluding moved @font-face URLs).
const ORIGINAL_CASCADE_SHA256 = "54ea214f52e81a6ec417fb2b44eb29f4c9a6945ef5b58296894bb2591dcaf7f4";

function inlineImports(file, stack = new Set(), filter = null) {
  if (stack.has(file)) throw new Error(`Circular CSS import: ${file}`);
  stack.add(file);
  const source = fs.readFileSync(file, "utf8");
  const result = source.replace(/@import\s+["']([^"']+)["'];?/g, (_, rel) => {
    if (filter && !filter(rel)) return "";
    return inlineImports(path.resolve(path.dirname(file), rel), stack, filter);
  });
  stack.delete(file);
  return result;
}

test("split CSS preserves exact 00..10 cascade order and appends 11-base-ux and 12-community-polish cleanly", async () => {
  const indexPath = path.join(ROOT, "src/styles/index.css");
  const indexSource = fs.readFileSync(indexPath, "utf8");
  const imports = [...indexSource.matchAll(/@import\s+["']\.\/(\d+)-[^"']+\.css["'];?/g)].map((m) => Number(m[1]));
  assert.deepEqual(
    imports,
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    "CSS partials must stay in strict numeric cascade order",
  );

  const baselineCombined = inlineImports(
    indexPath,
    new Set(),
    (rel) => !rel.includes("11-base-ux.css") && !rel.includes("12-community-polish.css"),
  ).replace(/@font-face\{[^}]+\}\s*/g, "");
  const { code: baselineCode } = await esbuild.transform(baselineCombined, { loader: "css", minify: true });
  const hash = crypto.createHash("sha256").update(baselineCode).digest("hex");
  assert.equal(hash, ORIGINAL_CASCADE_SHA256, "Original 00..10 CSS rules or cascade order drifted");

  const fullCombined = inlineImports(indexPath).replace(/@font-face\{[^}]+\}\s*/g, "");
  assert.ok(!/base64,[A-Za-z0-9+/=]{5000,}/.test(fullCombined), "No large inline base64 payloads allowed in CSS");
  const { code: fullCode, warnings } = await esbuild.transform(fullCombined, { loader: "css", minify: true });
  assert.equal(warnings.length, 0);
  assert.ok(fullCode.includes(".bp-peek") && fullCode.includes(".art-loading"), "11-base-ux rules must be bundled after baseline");
  assert.ok(fullCode.includes(".club-loyalty-hero"), "12-community-polish rules must be bundled after 11-base-ux");
});

test("font partial keeps swap rendering and shared WOFF2 files", () => {
  const fonts = fs.readFileSync(path.join(ROOT, "src/styles/fonts.css"), "utf8");
  assert.equal((fonts.match(/@font-face/g) || []).length, 3);
  assert.equal((fonts.match(/font-display:swap/g) || []).length, 3);
  assert.ok(!fonts.includes("base64,"));
});
