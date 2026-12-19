import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { emitServiceWorker } from "../../scripts/build-sw.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const ORIGIN = "https://example.github.io";
const SCOPE = "/Isfahan-Project/";

const imageModulePromise = import("../../src/shared/image.js");
function withDpr(dpr, fn) {
  globalThis.window = { devicePixelRatio: dpr };
  try { return fn(); } finally { delete globalThis.window; }
}

test("pickUrl and imgAttrs select DPR-matched hashed candidates and never upscale beyond source", async () => {
  const m = await imageModulePromise;
  const m1 = { ...m, pickUrl: (ref, w, o) => withDpr(1, () => m.pickUrl(ref, w, o)) };
  const m2 = { ...m, pickUrl: (ref, w, o) => withDpr(2, () => m.pickUrl(ref, w, o)), imgAttrs: (ref, o) => withDpr(2, () => m.imgAttrs(ref, o)) };

  // Logical ID, data key and original path all resolve to the same entry.
  assert.equal(m2.resolveImage("art:th").id, m2.resolveImage("th").id);
  assert.equal(m2.resolveImage("assets/art/th.webp").id, "art:th");
  assert.equal(m2.resolveImage("bld:th:3").o, "assets/buildings/ruler-hall-levels/ruler-hall-level-03.webp");
  assert.equal(m2.resolveImage("data:image/png;base64,AAAA"), null);

  // 56px sidebar thumb at 1x -> 96w WebP (when AVIF probe has not completed), at 2x -> 192w.
  assert.match(m1.pickUrl("art:th", 56, { avif: false }), /-96w-[0-9a-f]{8}\.webp$/);
  assert.match(m2.pickUrl("art:th", 56, { avif: false }), /-192w-[0-9a-f]{8}\.webp$/);
  assert.match(m2.pickUrl("art:th", 56, { avif: true }), /-192w-[0-9a-f]{8}\.avif$/);

  // Never pick a variant wider than the intrinsic image (art:tree is 119px wide; 96w is the only rung).
  const treeUrl = m2.pickUrl("art:tree", 200, { avif: false });
  assert.ok(treeUrl === "assets/art/tree.webp" || /art-tree-/.test(treeUrl));
  assert.ok(!/art-tree-768w/.test(treeUrl), "must never fabricate rungs above intrinsic width");

  // srcset/sizes MUST precede src in markup so preload scanner never fetches a fallback twice.
  const attrs = m2.imgAttrs("art:chest", { cssWidth: 22, priority: true });
  assert.ok(attrs.indexOf("srcset=") < attrs.indexOf(" src="), "srcset must precede src");
  assert.match(attrs, /width="228" height="262"/);
  assert.match(attrs, /loading="eager"/);
  assert.match(attrs, /fetchpriority="high"/);

  const lazyAttrs = m2.imgAttrs("card:golem", { cssWidth: 54 });
  assert.match(lazyAttrs, /loading="lazy"/);
  assert.match(lazyAttrs, /decoding="async"/);
  assert.match(lazyAttrs, /fetchpriority="low"/);

  // pickCandidate reuses an already-decoded higher-res variant when preferCached is enabled,
  // preventing duplicate zoom/list fetches for the same building sprite.
  const origImage = globalThis.Image;
  class StubImage {
    constructor() {
      this.complete = false;
      this.naturalWidth = 0;
    }
  }
  globalThis.Image = StubImage;
  try {
    const hi = withDpr(2, () => m.pickCandidate("bld:th:1", 160, { avif: true }));
    assert.equal(hi.width, 384);
    const pooled = m.acquireImage(hi.url);
    pooled.complete = true;
    pooled.naturalWidth = 384;
    assert.equal(m.isImageReady(hi.url), true);
    const reused = withDpr(2, () => m.pickCandidate("bld:th:1", 56, { avif: true, preferCached: true }));
    assert.equal(reused.url, hi.url);
    assert.equal(reused.width, 384);
    assert.equal(reused.ready, true);
    const strict = withDpr(2, () => m.pickCandidate("bld:th:1", 56, { avif: true, preferCached: false }));
    assert.equal(strict.width, 192);
  } finally {
    globalThis.Image = origImage;
  }
});

// --- Minimal spec-shaped CacheStorage harness to execute the REAL generated sw.js in Node ---
function makeSwHarness(networkFiles) {
  const stores = new Map(); // name -> Map<url, Response>
  let networkHits = 0;
  let claimed = false;
  let skippedWaiting = false;
  const listeners = { install: [], activate: [], fetch: [], message: [] };

  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return {
        async match(req) {
          const key = typeof req === "string" ? req : req.url;
          const hit = map.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(req, res) {
          const key = typeof req === "string" ? req : req.url;
          map.set(key, res.clone());
        },
        async keys() {
          return [...map.keys()].map((u) => new Request(u));
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };

  const fetchFn = async (req) => {
    networkHits += 1;
    const url = typeof req === "string" ? req : req.url;
    if (networkFiles.failNetwork) throw new TypeError("offline");
    if (!(url in networkFiles)) return new Response("not found", { status: 404 });
    const body = networkFiles[url];
    const type = url.endsWith(".html") ? "text/html; charset=utf-8" : url.endsWith(".js") ? "text/javascript" : "application/octet-stream";
    return new Response(body, { status: 200, headers: { "content-type": type } });
  };

  const selfObj = {
    registration: { scope: ORIGIN + SCOPE },
    location: new URL(ORIGIN + SCOPE),
    clients: { claim: async () => { claimed = true; } },
    skipWaiting: () => { skippedWaiting = true; },
    addEventListener(type, fn) { listeners[type].push(fn); },
  };
  const context = vm.createContext({
    self: selfObj,
    caches,
    fetch: fetchFn,
    crypto: crypto.webcrypto,
    URL,
    Request,
    Response,
    TextEncoder,
    Set,
    Map,
    Promise,
    Array,
    Object,
    JSON,
    Math,
    Error,
    TypeError,
    Uint8Array,
  });

  async function dispatch(type, event = {}) {
    const waits = [];
    const ev = {
      ...event,
      waitUntil: (p) => waits.push(Promise.resolve(p)),
      respondWith: (p) => { ev._response = Promise.resolve(p); },
    };
    for (const fn of listeners[type]) fn(ev);
    await Promise.all(waits);
    return ev._response ? ev._response : undefined;
  }

  return { stores, listeners, dispatch, context, stats: () => ({ networkHits, claimed, skippedWaiting }) };
}

function emitBuild(outDir, buildId, files, immutable = []) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const shellFiles = files.map(({ url, body }) => {
    const buf = Buffer.from(body);
    fs.writeFileSync(path.join(outDir, url), buf);
    return {
      url,
      body: buf,
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      bytes: buf.length,
      type: url.endsWith(".html") ? "text/html; charset=utf-8" : "text/javascript",
    };
  });
  const doc = emitServiceWorker({
    outDir,
    buildId,
    siteUrl: ORIGIN + SCOPE,
    shellFiles,
    immutableFiles: immutable,
    prod: true,
  });
  const code = fs.readFileSync(path.join(outDir, "sw.js"), "utf8");
  return { code, doc, shellFiles };
}

test("generated service worker installs atomically, rolls back on checksum mismatch, retains 1 prior generation, and guards HTML build-id", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "isfahan-sw-unit-"));
  try {
    const v1Html = '<!doctype html><meta name="build-id" content="v1">v1';
    const v2Html = '<!doctype html><meta name="build-id" content="v2">v2';
    const v3Html = '<!doctype html><meta name="build-id" content="v3">v3';

    const b1 = emitBuild(path.join(tmp, "v1"), "v1", [
      { url: "index.html", body: v1Html },
      { url: "app-OLDAAAA1.js", body: "console.log('v1')" },
    ]);
    const net = {};
    for (const f of b1.shellFiles) net[ORIGIN + SCOPE + f.url] = f.body;
    net[ORIGIN + SCOPE + "assets/opt/img-192w-deadbeef.avif"] = Buffer.from("image-v1-bytes");

    const h1 = makeSwHarness(net);
    vm.runInContext(b1.code, h1.context);
    await h1.dispatch("install");
    await h1.dispatch("activate");
    assert.equal(h1.stores.size, 1);
    assert.equal(h1.stats().claimed, true);

    // Cache an immutable image in v1, simulating prior usage.
    const imgUrl = ORIGIN + SCOPE + "assets/opt/img-192w-deadbeef.avif";
    const imgRes = await h1.dispatch("fetch", { request: new Request(imgUrl) });
    assert.equal(Buffer.from(await imgRes.arrayBuffer()).toString(), "image-v1-bytes");
    // Second fetch must come from cache without touching network.
    const before = h1.stats().networkHits;
    await h1.dispatch("fetch", { request: new Request(imgUrl) });
    assert.equal(h1.stats().networkHits, before);

    // Build v2: checksum mismatch on JS bundle -> install rejects and partial cache is deleted.
    const b2 = emitBuild(path.join(tmp, "v2"), "v2", [
      { url: "index.html", body: v2Html },
      { url: "app-NEWBBBB2.js", body: "console.log('v2')" },
    ], ["assets/opt/img-192w-deadbeef.avif"]);
    const netCorrupt = { ...net };
    for (const f of b2.shellFiles) netCorrupt[ORIGIN + SCOPE + f.url] = f.body;
    netCorrupt[ORIGIN + SCOPE + "app-NEWBBBB2.js"] = Buffer.from("TAMPERED!");

    const h2bad = makeSwHarness(netCorrupt);
    vm.runInContext(b2.code, h2bad.context);
    await assert.rejects(() => h2bad.dispatch("install"), /checksum mismatch/);
    assert.equal(h2bad.stores.size, 0, "partial failed cache must be rolled back completely");

    // Healthy v2 install on the SAME CacheStorage as v1: reuses shared store & carries image forward.
    const h2 = makeSwHarness(net);
    for (const [k, v] of h1.stores) h2.stores.set(k, v);
    vm.runInContext(b2.code, h2.context);
    // Serve ONLY index.html from network; hashed bundle and image come from previous cache carry-forward.
    h2.context.fetch = async (req) => {
      const u = typeof req === "string" ? req : req.url;
      if (u === ORIGIN + SCOPE + "index.html") return new Response(v2Html, { headers: { "content-type": "text/html" } });
      if (u === ORIGIN + SCOPE + "app-NEWBBBB2.js") return new Response("console.log('v2')", { headers: { "content-type": "text/javascript" } });
      throw new Error("unexpected network request during v2 install: " + u);
    };
    await h2.dispatch("install");
    // Simulate an even older cache "v0" created BEFORE v1 to verify creation-order pruning (not lexical sort).
    const zeroMap = new Map();
    h2.stores.delete("isfahan-pwa-v1:v1");
    h2.stores.set("isfahan-pwa-v1:v0", zeroMap);
    // Re-insert v1 AFTER v0 in creation order:
    for (const [k, v] of h1.stores) h2.stores.set(k, v);
    await h2.dispatch("activate");
    const keysAfterV2 = [...h2.stores.keys()];
    assert.deepEqual(keysAfterV2.sort(), ["isfahan-pwa-v1:v1", "isfahan-pwa-v1:v2"]);
    assert.ok(!keysAfterV2.includes("isfahan-pwa-v1:v0"), "oldest generation pruned");
    const v2Cache = h2.stores.get("isfahan-pwa-v1:v2");
    assert.ok(v2Cache.has(imgUrl), "immutable image carried forward into v2 cache with zero network");

    // Old tab still in battle asks for v1's hashed bundle -> served from retained v1 cache.
    const oldChunk = await h2.dispatch("fetch", { request: new Request(ORIGIN + SCOPE + "app-OLDAAAA1.js") });
    assert.equal(await oldChunk.text(), "console.log('v1')");

    // Navigation guard: online v3 HTML on network must NOT overwrite v2's cached index.html.
    let indexPutCount = 0;
    const origOpen = h2.context.caches.open;
    h2.context.caches.open = async (name) => {
      const c = await origOpen(name);
      if (name === "isfahan-pwa-v1:v2") {
        const put = c.put.bind(c);
        c.put = async (req, res) => {
          const u = typeof req === "string" ? req : req.url;
          if (u.endsWith("/index.html")) indexPutCount += 1;
          return put(req, res);
        };
      }
      return c;
    };
    h2.context.fetch = async () => new Response(v3Html, { status: 200, headers: { "content-type": "text/html" } });
    // Node's Request constructor restricts mode:'navigate'; emulate it with a plain request object.
    const navRes = await h2.dispatch("fetch", {
      request: { url: ORIGIN + SCOPE, method: "GET", mode: "navigate", headers: new Headers() },
    });
    assert.equal(await navRes.text(), v3Html, "network-first navigation returns live response");
    assert.equal(indexPutCount, 0, "must NOT cache HTML from a different build-id");

    // Offline navigation falls back to v2's verified cached HTML.
    h2.context.fetch = async () => { throw new TypeError("offline"); };
    const offlineRes = await h2.dispatch("fetch", {
      request: { url: ORIGIN + SCOPE, method: "GET", mode: "navigate", headers: new Headers() },
    });
    assert.equal(await offlineRes.text(), v2Html);

    // Message handshake: GET_BUILD + SKIP_WAITING.
    let replied = null;
    await h2.dispatch("message", { data: { type: "GET_BUILD" }, ports: [{ postMessage: (m) => { replied = m; } }] });
    assert.deepEqual({ ...replied }, { type: "BUILD", buildId: "v2" });
    await h2.dispatch("message", { data: { type: "SKIP_WAITING" } });
    assert.equal(h2.stats().skippedWaiting, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    // Manifest is generated; verify it exists in repo after build.
    assert.ok(fs.existsSync(path.join(ROOT, "src/data/image-manifest.js")));
  }
});
