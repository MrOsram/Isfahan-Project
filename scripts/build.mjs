import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { optimizeImages } from "./optimize-images.mjs";
import { emitServiceWorker } from "./build-sw.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_SITE_URL = "https://mrosram.github.io/Isfahan-Project/";

const PAGES = [
  { template: "src/index.html", entryPoint: "src/app/main.js", output: "index.html" },
  { template: "src/admin-panel.html", entryPoint: "src/features/admin/panel.js", output: "admin-panel.html" },
  { template: "src/chop.html", entryPoint: "src/features/chop/game.js", output: "chop.html" },
];

// Same 2x2 AVIF probe as src/shared/image.js so the <link rel=preload> URL matches bgUrl() byte-for-byte.
const AVIF_PROBE =
  "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAXBtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABlAABAAAAAAAAACQAAgAAAAABuAABAAAAAAAAABQAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAr2lwcnAAAACKaXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAcAAAAAA5waXhpAAAAAAEIAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAdaXBtYQAAAAAAAAACAAEDgQIDAAIEhAIFhgAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAQG1kYXQSAAoHOAA2kBDQaTIXF4JjBMAAMoAAAABIVDZhrLNx/k+Z+cASAAoEGAA2FTIKFkAAAQABdVCh2A==";

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function walkFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out.sort();
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

function normalizeSiteUrl(value) {
  if (!value) return "";
  return value.endsWith("/") ? value : `${value}/`;
}

function collectStaticChunks(metafile, entryOutput, seen = new Set()) {
  const meta = metafile.outputs[entryOutput];
  if (!meta) return [];
  for (const imp of meta.imports || []) {
    if (imp.kind !== "import-statement" || imp.external || seen.has(imp.path)) continue;
    seen.add(imp.path);
    collectStaticChunks(metafile, imp.path, seen);
  }
  return [...seen].map((file) => path.basename(file));
}

/** Rewrite static CSS asset URLs (e.g. chop SVGs) to their content-hashed assets/opt/ files. */
function hashedCssPlugin(imageManifest) {
  const svgByOriginal = new Map();
  for (const entry of Object.values(imageManifest.entries)) {
    if (entry.s) svgByOriginal.set(entry.o, `assets/opt/${entry.s}`);
  }
  return {
    name: "hashed-css-assets",
    setup(build) {
      build.onLoad({ filter: /\.css$/ }, (args) => {
        let contents = fs.readFileSync(args.path, "utf8");
        contents = contents.replace(/url\((['"]?)(?:\.\/)?(assets\/chop\/[a-z-]+\.svg)\1\)/g, (m, q, rel) => {
          const hashed = svgByOriginal.get(rel);
          return hashed ? `url(${q}${hashed}${q})` : m;
        });
        return { contents, loader: "css", resolveDir: path.dirname(args.path) };
      });
    },
  };
}

function expandStaticImages(html, imageManifest) {
  return html.replace(/<img\b[^>]*\bdata-img="([^"]+)"[^>]*>/g, (tag, id) => {
    const entry = imageManifest.entries[id];
    if (!entry) throw new Error(`Unknown data-img manifest id in HTML: ${id}`);
    if (/\bsrc=/.test(tag)) throw new Error(`data-img tag for ${id} must omit src so srcset precedes src`);
    const priority = /\bdata-priority\b/.test(tag);
    const eager = priority || /\bdata-eager\b/.test(tag);
    let out = tag
      .replace(/\swidth="[^"]*"/, "")
      .replace(/\sheight="[^"]*"/, "")
      .replace(/\sloading="[^"]*"/, "")
      .replace(/\sdecoding="[^"]*"/, "")
      .replace(/\sfetchpriority="[^"]*"/, "");
    out = out.replace(
      "<img",
      `<img width="${entry.w}" height="${entry.h}" loading="${eager ? "eager" : "lazy"}" decoding="${priority ? "sync" : "async"}" fetchpriority="${priority ? "high" : eager ? "auto" : "low"}"`,
    );
    return out;
  });
}

function onboardingPreloadScript(imageManifest) {
  const entry = imageManifest.entries["art:key"];
  if (!entry) return "";
  const payload = {
    probe: AVIF_PROBE,
    o: entry.o,
    w: entry.w,
    a: entry.a.map(([w, f]) => [w, `assets/opt/${f}`]),
    p: [...entry.p.map(([w, f]) => [w, `assets/opt/${f}`]), [entry.w, entry.o]],
  };
  return (
    `(function(){var K=${JSON.stringify(payload)},T=Math.max(1,Math.round(Math.min(innerWidth,560)*Math.min(devicePixelRatio||1,3))),done=false,res;` +
    `var P=function(list){for(var i=0;i<list.length;i++)if(list[i][0]>=T)return list[i][1];return list[list.length-1][1]};` +
    `var fin=function(ok){if(done)return;done=true;window.__avifOk=!!ok;res(!!ok);if(!onboarded){var l=document.createElement('link');l.rel='preload';l.as='image';l.href=P(ok&&K.a.length?K.a:K.p);l.fetchPriority='high';document.head.appendChild(l)}};` +
    `window.__avifP=new Promise(function(r){res=r;setTimeout(function(){fin(!!window.__avifOk)},150)});` +
    `if(K.a.length&&typeof Image!=='undefined'){var im=new Image();im.onload=function(){fin(im.naturalWidth>0)};im.onerror=function(){fin(false)};im.src=K.probe;` +
    `if(im.decode)im.decode().then(function(){fin(true)},function(){fin(false)})}else fin(false)})()`
  );
}

function renderPage(template, jsFile, cssFile, staticChunks, { siteUrl, dev, imageManifest }) {
  let html = fs.readFileSync(path.join(ROOT, template), "utf8");
  const preloadTags = staticChunks
    .map((file) => `<link rel="modulepreload" href="./${file}">`)
    .join("");
  const cssTag = (cssFile ? `<link rel="stylesheet" href="./${cssFile}">` : "") + preloadTags;
  const reloadTag = dev
    ? `<script>new EventSource("__reload").addEventListener("message",()=>location.reload())</script>`
    : "";
  const jsTag = `<script type="module" src="./${jsFile}"></script>${reloadTag}`;
  html = expandStaticImages(html, imageManifest)
    .replace("<!--@ONBOARD_PRELOAD@-->", onboardingPreloadScript(imageManifest))
    .replace("<!--@CSS@-->", cssTag)
    .replace("<!--@JS@-->", jsTag)
    .replaceAll("__SITE_URL__", siteUrl);
  if (/127\.0\.0\.1|localhost/.test(html)) {
    throw new Error(`Browser-facing page ${template} must not reference localhost`);
  }
  if (html.includes("<!--@")) throw new Error(`Unresolved build placeholder in ${template}`);
  return html;
}

function writeMetadata(outDir, siteUrl) {
  const manifest = {
    id: "./",
    name: "اصفهان — شهر قابل بازی",
    short_name: "اصفهان",
    description: "کشف شهر اصفهان، مأموریت، نبرد، ساخت پایگاه و منوی دیجیتال کسب‌وکارهای محلی",
    lang: "fa",
    dir: "rtl",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#edf1f6",
    theme_color: "#0e9c93",
    icons: [
      { src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "assets/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "assets/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  fs.writeFileSync(path.join(outDir, "manifest.webmanifest"), JSON.stringify(manifest, null, 2) + "\n");
  if (siteUrl) {
    fs.writeFileSync(
      path.join(outDir, "robots.txt"),
      `User-agent: *\nAllow: /\nDisallow: /admin-panel.html\nDisallow: /chop.html\n\nSitemap: ${siteUrl}sitemap.xml\n`,
    );
    fs.writeFileSync(
      path.join(outDir, "sitemap.xml"),
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}</loc></url>\n</urlset>\n`,
    );
  }
}

const SHELL_MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

const PWA_ICONS = [
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-192.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon-180.png",
];

export async function buildSite({ prod = true, outDir: requestedOutDir, siteUrl: requestedSiteUrl, quiet = false } = {}) {
  const outDir = path.resolve(ROOT, requestedOutDir || (prod ? "dist" : ".dev"));
  const topSegment = path.relative(ROOT, outDir).split(path.sep)[0];
  const protectedDirs = new Set(["src", "assets", "scripts", "tests", ".git", ".github", "node_modules"]);
  if (outDir === ROOT || !outDir.startsWith(ROOT + path.sep) || protectedDirs.has(topSegment)) {
    throw new Error(`Refusing to clean unsafe output directory: ${outDir}`);
  }
  const siteUrl = normalizeSiteUrl(
    requestedSiteUrl ?? (prod ? process.env.SITE_URL || DEFAULT_SITE_URL : ""),
  );

  await optimizeImages({ quiet: true });
  const manifestHref = pathToFileURL(path.join(ROOT, "src/data/image-manifest.js")).href;
  const imageManifest = (await import(`${manifestHref}?t=${fs.statSync(path.join(ROOT, "src/data/image-manifest.js")).mtimeMs}`)).default;

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const result = await esbuild.build({
    entryPoints: {
      app: path.join(ROOT, "src/app/main.js"),
      admin: path.join(ROOT, "src/features/admin/panel.js"),
      chop: path.join(ROOT, "src/features/chop/game.js"),
    },
    bundle: true,
    format: "esm",
    splitting: true,
    outdir: outDir,
    entryNames: "[name]-[hash]",
    chunkNames: "[name]-[hash]",
    target: ["es2020", "chrome90", "firefox90", "safari15"],
    charset: "utf8",
    minify: prod,
    sourcemap: prod ? false : "linked",
    legalComments: "none",
    // Static art/font URLs are relative to the published page (works on /<repo>/ on GitHub Pages).
    external: ["assets/*", "./assets/*"],
    plugins: [hashedCssPlugin(imageManifest)],
    metafile: true,
    logLevel: "warning",
  });

  const byEntry = new Map();
  for (const [outputFile, meta] of Object.entries(result.metafile.outputs)) {
    if (meta.entryPoint) byEntry.set(path.normalize(meta.entryPoint), { outputFile, ...meta });
  }

  for (const page of PAGES) {
    const meta = byEntry.get(path.normalize(page.entryPoint));
    if (!meta) throw new Error(`Missing bundle for ${page.entryPoint}`);
    const html = renderPage(
      page.template,
      path.basename(meta.outputFile),
      meta.cssBundle ? path.basename(meta.cssBundle) : null,
      collectStaticChunks(result.metafile, meta.outputFile),
      { siteUrl, dev: !prod, imageManifest },
    );
    fs.writeFileSync(path.join(outDir, page.output), html);
  }

  copyDir(path.join(ROOT, "assets"), path.join(outDir, "assets"));
  fs.writeFileSync(path.join(outDir, ".nojekyll"), "");
  writeMetadata(outDir, siteUrl);

  // Deterministic Build ID: commit prefix + content hash of every emitted file (HTML hashed with placeholder).
  // Identical artifacts produce the identical Build ID (no spurious reloads on rebuild/retry).
  const commit = (process.env.GITHUB_SHA || "").slice(0, 8);
  const buildHasher = crypto.createHash("sha256");
  const preSwFiles = walkFiles(outDir).filter((f) => !f.endsWith(".map") && f !== "sw.js" && f !== "version.json");
  for (const rel of preSwFiles) {
    buildHasher.update(rel);
    buildHasher.update("\0");
    buildHasher.update(sha256(fs.readFileSync(path.join(outDir, rel))));
    buildHasher.update("\n");
  }
  const buildId = `${commit || "local"}-${buildHasher.digest("hex").slice(0, 12)}`;
  for (const page of PAGES) {
    const file = path.join(outDir, page.output);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("__BUILD_ID__", buildId));
  }

  const allFiles = walkFiles(outDir).filter((f) => !f.endsWith(".map") && f !== "sw.js" && f !== "version.json");
  const shellSet = new Set([
    "index.html",
    "chop.html",
    "admin-panel.html",
    "manifest.webmanifest",
    ...allFiles.filter((f) => !f.includes("/") && /\.(js|css)$/.test(f)),
    ...allFiles.filter((f) => f.startsWith("assets/fonts/") && f.endsWith(".woff2")),
    ...PWA_ICONS,
  ]);
  const shellFiles = [...shellSet].sort().map((rel) => {
    const buf = fs.readFileSync(path.join(outDir, rel));
    return {
      url: rel,
      sha256: sha256(buf),
      bytes: buf.length,
      type: SHELL_MIME[path.extname(rel)] || "application/octet-stream",
    };
  });
  const immutableSet = new Set(allFiles.filter((f) => f.startsWith("assets/opt/")));
  // Ship superseded hashed image variants from previous builds (excluded from buildId so local cache
  // history never changes the deterministic Build ID) for tabs still finishing an older battle.
  const archiveDir = path.join(ROOT, ".cache", "opt-archive");
  if (fs.existsSync(archiveDir)) {
    for (const file of fs.readdirSync(archiveDir)) {
      const rel = `assets/opt/${file}`;
      const dest = path.join(outDir, rel);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(path.join(archiveDir, file), dest);
        immutableSet.add(rel);
      }
    }
  }
  emitServiceWorker({ outDir, buildId, siteUrl, shellFiles, immutableFiles: [...immutableSet].sort(), prod });

  if (prod && !quiet) {
    const rows = Object.keys(result.metafile.outputs)
      .filter((file) => /\.(js|css)$/.test(file))
      .sort()
      .map((file) => {
        const buf = fs.readFileSync(path.resolve(ROOT, file));
        return { file, raw: buf.length, gzip: zlib.gzipSync(buf, { level: 9 }).length };
      });
    for (const page of PAGES) {
      const buf = fs.readFileSync(path.join(outDir, page.output));
      rows.push({ file: page.output, raw: buf.length, gzip: zlib.gzipSync(buf, { level: 9 }).length });
    }
    console.table(rows.map((r) => ({ file: r.file, "raw KiB": (r.raw / 1024).toFixed(1), "gzip KiB": (r.gzip / 1024).toFixed(1) })));
    const shellGzip = shellFiles.reduce((sum, f) => sum + zlib.gzipSync(fs.readFileSync(path.join(outDir, f.url)), { level: 9 }).length, 0);
    console.log(`Build ID: ${buildId} | Atomic shell: ${shellFiles.length} files, ${(shellGzip / 1024).toFixed(1)} KiB gzip`);
  }

  return { outDir, siteUrl, buildId, metafile: result.metafile };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildSite({ prod: !process.argv.includes("--dev") }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
