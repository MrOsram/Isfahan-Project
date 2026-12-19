import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import jsQR from "jsqr";
import { buildSite } from "../../scripts/build.mjs";
import { createStaticServer } from "../../scripts/static-server.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BASE = "/Isfahan-Project";
const SAVE_KEY = "isfahan.cityplay.v10";

function resolveChromium() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    chromium.executablePath(),
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/tmp/chromium", // sandboxed container fallback
  ].filter(Boolean);
  const executablePath = candidates.find((p) => fs.existsSync(p));
  if (!executablePath) {
    throw new Error(
      "No Chromium binary found. Install Chromium or set CHROMIUM_PATH=/path/to/chromium before running npm run test:e2e.",
    );
  }
  const env = { ...process.env };
  if (executablePath === "/tmp/chromium" && fs.existsSync("/tmp/al2023/lib")) {
    env.LD_LIBRARY_PATH = ["/tmp/al2023/lib", "/tmp/chromium/swiftshader-linux", env.LD_LIBRARY_PATH].filter(Boolean).join(":");
    if (fs.existsSync("/tmp/fonts")) env.FONTCONFIG_PATH = "/tmp/fonts";
  }
  return { executablePath, env };
}

const readSave = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), SAVE_KEY);

function decodeSvgQr(svgMarkup) {
  const viewBox = svgMarkup.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.ok(viewBox, "QR SVG missing viewBox");
  const total = Number(viewBox[1]);
  const scale = 8;
  const size = total * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  const pathData = svgMarkup.match(/<path d="([^"]+)"/)?.[1] || "";
  for (const match of pathData.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const mx = Number(match[1]);
    const my = Number(match[2]);
    for (let y = my * scale; y < (my + 1) * scale; y++) {
      for (let x = mx * scale; x < (mx + 1) * scale; x++) {
        const i = (y * size + x) * 4;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
      }
    }
  }
  return jsQR(pixels, size, size)?.data ?? null;
}

async function decodePngInPage(page, buffer) {
  const b64 = buffer.toString("base64");
  const { width, height, data } = await page.evaluate(async (base64) => {
    const res = await fetch(`data:image/png;base64,${base64}`);
    const bmp = await createImageBitmap(await res.blob());
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bmp, 0, 0);
    return { width: canvas.width, height: canvas.height, data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) };
  }, b64);
  return jsQR(Uint8ClampedArray.from(data), width, height)?.data ?? null;
}

async function run() {
  const outDir = path.join(ROOT, `.e2e-${process.pid}`);
  // Resolve the browser before building/serving so a missing Chromium fails fast
  // without leaving a listening server (and a hung process) behind.
  const { executablePath, env } = resolveChromium();
  await buildSite({ prod: true, outDir, quiet: true });

  const server = createStaticServer(outDir, { basePath: BASE });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const appUrl = `${origin}${BASE}/`;

  const browser = await chromium.launch({
    executablePath,
    env,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const badResponses = [];
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    locale: "fa-IR",
    acceptDownloads: true,
  });
  // The QR stand popup auto-calls window.print() after 400ms; suppress print preview in headless runs.
  await context.addInitScript(() => {
    if (window.opener) window.print = () => {};
  });
  const watch = (p, label) => {
    p.on("pageerror", (err) => errors.push(`${label} pageerror: ${err.message}`));
    p.on("console", (msg) => {
      if (msg.type() === "error") {
        const loc = msg.location()?.url;
        errors.push(`${label} console.error: ${msg.text()}${loc ? ` (${loc})` : ""}`);
      }
    });
    p.on("response", (res) => {
      if (res.status() >= 400 && res.url().startsWith(origin)) badResponses.push(`${res.status()} ${res.url()}`);
    });
    return p;
  };
  const page = watch(await context.newPage(), "app");

  const steps = [];
  const step = async (name, fn) => {
    await fn();
    steps.push(name);
    console.log(`  ✓ ${name}`);
  };

  try {
    await step("initial HTML is lightweight and combat stays lazy", async () => {
      const res = await page.goto(appUrl, { waitUntil: "networkidle" });
      assert.equal(res.status(), 200);
      const html = await res.text();
      assert.ok(Buffer.byteLength(html) < 20_000, `HTML too large: ${Buffer.byteLength(html)}`);
      assert.ok(!html.includes("srcdoc="));
      assert.ok(!/base64,[A-Za-z0-9+/=]{5000,}/.test(html));
      await page.locator(".onboard").waitFor({ state: "visible" });
      const metrics = await page.evaluate(() => ({
        resources: performance.getEntriesByType("resource").map((r) => r.name),
        transfer: performance.getEntriesByType("resource").reduce((sum, r) => sum + (r.transferSize || 0), 0),
        combatLoaded: performance.getEntriesByType("resource").some((r) => /combat-.*\.js/.test(r.name)),
      }));
      assert.equal(metrics.combatLoaded, false, "Combat engine must stay lazy until battle/siege opens");
      // Local static server serves identity encoding (~725 KB raw); GitHub Pages serves gzip (~325 KB).
      assert.ok(metrics.transfer < 800_000, `Initial raw transfer exceeded budget: ${metrics.transfer}`);
      assert.ok(
        metrics.resources.some((u) => /(\/key\.webp|\/art-key-\d+w-[0-9a-f]{8}\.(?:avif|webp))$/.test(u)),
        `Onboarding art should load; got: ${metrics.resources.filter((u) => /key/.test(u)).join(", ")}`,
      );
      assert.ok(
        !metrics.resources.some((u) => /(\/hero\.webp|\/art-hero-\d+w-)/.test(u)),
        "Home hero must not block onboarding",
      );
    });

    await step("onboarding completes and persists across reload", async () => {
      await page.click('[data-ob="next"]');
      await page.fill("#obName", "کاشف تست");
      await page.click('[data-int="hist"]');
      await page.click('[data-ob="next"]');
      await page.click('[data-ob="done"]');
      await page.waitForSelector("#scr-home:not([hidden])");
      assert.ok((await page.locator("#scr-home .card").count()) >= 10);
      const saved = await readSave(page);
      assert.equal(saved.onboarded, true);
      assert.equal(saved.name, "کاشف تست");
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForSelector("#scr-home:not([hidden])");
      assert.equal((await readSave(page)).name, "کاشف تست");
    });

    await step("notification center: toast bar, HUD bell badge and history sheet", async () => {
      const unread = () => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) || "{}").notifs || []).filter((n) => !n.read).length, SAVE_KEY);
      assert.equal(await page.locator("#hudBell .badge").isHidden(), true, "badge starts hidden without unread notifications");
      await page.evaluate(() => window.IsfahanApp.toast("اعلان آزمایشی مرکز اعلان", "ok"));
      await page.evaluate(() => window.IsfahanApp.toast("یک هشدار طولانی‌تر برای بررسی شکستن خطوط نوار اعلان و اینکه هرگز از کادر بیرون نزند.", "warn"));
      await page.locator("#toasts .toast.warn .t-x").waitFor({ state: "visible" });
      const geometry = await page.evaluate(() => {
        const box = document.querySelector("#toasts").getBoundingClientRect();
        const items = [...document.querySelectorAll("#toasts .toast")].map((el) => el.getBoundingClientRect());
        return {
          viewport: innerWidth,
          boxLeft: box.left,
          boxRight: box.right,
          overflow: items.filter((r) => r.left < -0.5 || r.right > innerWidth + 0.5).length,
          heights: items.map((r) => Math.round(r.height)),
          bellVisible: !!document.querySelector("#hudBell")?.offsetParent,
        };
      });
      assert.ok(geometry.bellVisible, "the HUD bell must be reachable on mobile");
      assert.equal(geometry.overflow, 0, `toasts must stay inside the viewport: ${JSON.stringify(geometry)}`);
      assert.ok(geometry.heights.every((h) => h > 24), "toast height must follow its wrapped text");
      assert.equal(await unread(), 2, "both toasts are recorded as unread history entries");
      assert.equal(await page.locator("#hudBell .badge").isVisible(), true);
      assert.equal(await page.locator("#hudBell .badge").textContent(), "۲");

      await page.locator("#hudBell").click();
      await page.locator("#layer .overlay .notif").first().waitFor({ state: "visible" });
      assert.equal(await page.locator("#layer .overlay .notif").count(), 2);
      assert.equal(await page.locator("#layer .overlay .notif.unread").count(), 2, "fresh items stay highlighted while opening");
      assert.equal(await unread(), 0, "opening the center marks everything as read");
      assert.equal(await page.locator("#hudBell .badge").isHidden(), true);
      await page.locator('#layer .overlay [data-mact="1"]').click();
      await page.waitForSelector("#layer .overlay", { state: "detached" });
      // History survives a reload and can be cleared from the sheet.
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForSelector("#scr-home:not([hidden])");
      assert.ok((await readSave(page)).notifs.length >= 2, "history persists across reloads");
      await page.locator("#hudBell").click();
      await page.locator('#layer .overlay [data-mact="0"]').click();
      await page.waitForTimeout(100);
      assert.equal((await readSave(page)).notifs.length, 0, "clear-all empties the history");
      assert.equal(await page.locator("#hudBell .badge").isHidden(), true);
    });

    await step("city map renders 20 pins and base renders 10 buildings / 236 shared tree instances", async () => {
      await page.click('.tab[data-tab="city"]');
      await page.waitForTimeout(200);
      assert.equal(await page.locator("#pins .pin").count(), 20);
      assert.ok(await page.locator(".map-img").evaluate((img) => img.complete && img.naturalWidth > 0));
      await page.click('.tab[data-tab="base"]');
      await page.waitForTimeout(200);
      assert.equal(await page.locator(".base-svg .bld").count(), 10);
      assert.equal(await page.locator('.base-svg use[href="#base-tree"]').count(), 236);
      // 10 building sprites + 1 shared <defs> tree (instead of 246 duplicate <image> nodes).
      assert.equal(await page.locator(".base-svg image").count(), 11);
      // Every building sprite immediately gets a real optimized asset URL (no 1x1 blank GIF placeholder).
      const hrefs = await page.locator(".base-svg image.building-art").evaluateAll((els) =>
        els.map((el) => el.getAttribute("href") || ""),
      );
      assert.equal(hrefs.length, 10);
      assert.ok(hrefs.every((h) => h.startsWith("assets/") && !h.startsWith("data:image/gif")));
      // Mobile peek bottom-sheet header is visible above the fold without scrolling, opens & closes cleanly.
      const peek = page.locator("#scr-base .bp-peek");
      await peek.waitFor({ state: "visible" });
      assert.equal(await peek.getAttribute("aria-expanded"), "false");
      const peekBox = await peek.boundingBox();
      assert.ok(peekBox && peekBox.y + peekBox.height <= 915, "Base peek drawer must be visible without scrolling");
      await peek.click();
      assert.equal(await peek.getAttribute("aria-expanded"), "true");
      assert.ok((await page.locator("#basePanelBody .b-list .b-item").count()) >= 8);
      await page.keyboard.press("Escape");
      assert.equal(await peek.getAttribute("aria-expanded"), "false");
      // First tap on a building shows floating preview card; second tap opens full details sheet.
      await page.locator('.base-svg .bld[data-id="th"]').click();
      await page.locator("#baseView .base-pick").waitFor({ state: "visible" });
      await page.locator('.base-svg .bld[data-id="th"]').click();
      await page.locator('#layer .sheet[aria-label="تالار فرمانروا"]').waitFor({ state: "visible" });
      await page.click("#layer [data-close]");
      await page.locator("#layer .overlay").waitFor({ state: "detached" });
    });

    await step("battle lobby renders deck and modes (hover-intent warms combat chunk)", async () => {
      await page.click('.tab[data-tab="battle"]');
      await page.waitForTimeout(200);
      assert.equal(await page.locator(".deck .ccard").count(), 12);
      assert.equal(await page.locator(".modes .mode").count(), 3);
    });

    await step("Chop mini-game loads from chop.html and posts real game-over back to save", async () => {
      await page.click('[data-act="chop"]');
      await page.locator(".chop-fr").waitFor({ state: "visible" });
      const frame = page.frameLocator(".chop-fr");
      await frame.locator("#gameStage").waitFor({ state: "visible", timeout: 10000 });
      // The game no longer starts by itself: the lobby is the resting state and must not post a score.
      await frame.locator("#startCard").waitFor({ state: "visible", timeout: 10000 });
      const playedOnLobby = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) || "{}").chop?.played ?? 0,
        SAVE_KEY,
      );
      assert.equal(playedOnLobby, 0, "opening the Chop start screen must not register a game");
      // A stray tap on the lobby must not fire the countdown either — only the Start button may.
      await frame.locator("#gameStage").click({ position: { x: 40, y: 40 } });
      assert.ok(
        await frame.locator("#countdown").evaluate((el) => el.classList.contains("hidden")),
        "a stray lobby tap must not start the countdown",
      );
      await frame.locator("#startBtn").click();
      await frame.locator("#countdown:not(.hidden)").waitFor({ state: "visible", timeout: 5000 });
      await frame.locator("#countdown.hidden").waitFor({ state: "attached", timeout: 8000 });
      await page.keyboard.press("Enter");
      await frame.locator("#gameOver:not(.hidden)").waitFor({ state: "visible", timeout: 15000 });
      // Regression: a lost round must stay lost. Taps on the play area and on the HUD, a swipe, Enter/Space and a
      // second Retry press must not restart anything; only one deliberate Retry click may show one countdown.
      for (const point of [{ x: 60, y: 300 }, { x: 330, y: 420 }, { x: 195, y: 30 }]) {
        await frame.locator("#gameStage").click({ position: point });
      }
      await page.keyboard.press("Enter");
      await page.keyboard.press(" ");
      await page.waitForTimeout(250);
      assert.ok(
        await frame.locator("#countdown").evaluate((el) => el.classList.contains("hidden")),
        "no stray input after game over may bring the countdown back",
      );
      assert.ok(
        await frame.locator("#gameOver").evaluate((el) => !el.classList.contains("hidden")),
        "the result card must stay up until Retry is chosen",
      );
      await frame.locator("#gameStage").evaluate((el) => {
        window.__countdownShows = 0;
        new MutationObserver(() => {
          if (!document.getElementById("countdown").classList.contains("hidden")) window.__countdownShows++;
        }).observe(document.getElementById("countdown"), { attributes: true, attributeFilter: ["class"] });
      });
      await frame.locator("#retryBtn").click();
      await frame.locator("#countdown:not(.hidden)").waitFor({ state: "visible", timeout: 5000 });
      await page.keyboard.press("Enter");
      await page.keyboard.press(" ");
      await page.waitForTimeout(200);
      assert.equal(
        await frame.locator("#gameStage").evaluate(() => window.__countdownShows),
        1,
        "one Retry press must run exactly one countdown",
      );
      await frame.locator("#countdown.hidden").waitFor({ state: "attached", timeout: 8000 });
      // The power-status feed is one flow column: the transient message and the active-power chips never overlap,
      // and the column sits clear of the HUD and the timer bar.
      const boxes = await frame.locator("#gameStage").evaluate(() => {
        const stage = document.getElementById("gameStage");
        const effects = document.getElementById("effects");
        const message = document.getElementById("powerMessage");
        effects.innerHTML = '<span class="fx-chip fury"><b>🔥</b>خشم<i></i></span><span class="fx-chip freeze"><b>❄️</b>توقف<i></i></span>';
        message.textContent = "❄️ توقف زمان";
        message.classList.add("on");
        const r = (el) => {
          const b = el.getBoundingClientRect();
          return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
        };
        const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const chips = [...effects.querySelectorAll(".fx-chip")].map(r);
        const m = r(message), hud = r(document.querySelector(".hud")), timer = r(document.querySelector(".timer"));
        return {
          stage: r(stage),
          overlaps: chips.map((c) => hit(c, m)),
          messageOverHud: hit(m, hud) || hit(m, timer),
          chipsOverHud: chips.some((c) => hit(c, hud) || hit(c, timer)),
        };
      });
      assert.deepEqual(boxes.overlaps, [false, false], "power chips and the power message must not overlap");
      assert.equal(boxes.messageOverHud, false, "the power message must stay clear of the HUD and timer");
      assert.equal(boxes.chipsOverHud, false, "power chips must stay clear of the HUD and timer");
      await page.click(".chop-x");
    });

    await step("Chop countdown swallows all gameplay input until the round begins", async () => {
      await page.click('[data-act="chop"]');
      const frame = page.frameLocator(".chop-fr");
      await frame.locator("#startCard").waitFor({ state: "visible", timeout: 10000 });
      const played = () =>
        page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}").chop?.played ?? 0, SAVE_KEY);
      const playedBefore = await played();

      // Record the countdown number sequence and every moment the countdown becomes visible.
      await frame.locator("#gameStage").evaluate(() => {
        window.__countSeq = [];
        window.__countdownShows = 0;
        const num = document.getElementById("countNum");
        new MutationObserver(() => {
          window.__countSeq.push(num.textContent);
        }).observe(num, { childList: true, characterData: true, subtree: true });
        new MutationObserver(() => {
          if (!document.getElementById("countdown").classList.contains("hidden")) window.__countdownShows++;
        }).observe(document.getElementById("countdown"), { attributes: true, attributeFilter: ["class"] });
      });
      const snap = () =>
        frame.locator("#gameStage").evaluate(() => ({
          score: document.getElementById("score").textContent,
          combo: document.getElementById("combo").textContent,
          tower: document.querySelector("#gameStage .boards").innerHTML,
          over: document.getElementById("gameOver").classList.contains("hidden"),
          countdown: document.getElementById("countdown").classList.contains("hidden"),
          tap: document.getElementById("tapHint").classList.contains("hidden"),
        }));
      // Input sent while the countdown is up must leave every gameplay observable untouched.
      const assertIgnored = (before, after, what) => {
        assert.equal(after.score, before.score, `${what}: score changed during the countdown`);
        assert.equal(after.combo, before.combo, `${what}: combo changed during the countdown`);
        assert.equal(after.tower, before.tower, `${what}: tree segments changed during the countdown`);
        assert.equal(after.over, before.over, `${what}: game over fired during the countdown`);
        assert.equal(after.tap, before.tap, `${what}: tap hint changed during the countdown`);
      };
      // Send a burst of clicks on both sides plus the chop keys; only inputs provably sent while the
      // countdown is still up are asserted (if it ends mid-burst, later taps belong to the live round).
      const burst = async (before, label) => {
        let clicks = 0;
        let keys = 0;
        for (const point of [
          { x: 60, y: 300 },
          { x: 330, y: 300 },
          { x: 60, y: 420 },
          { x: 330, y: 420 },
          { x: 195, y: 360 },
          { x: 120, y: 240 },
        ]) {
          if ((await snap()).countdown) break;
          // force: dispatch immediately — actionability waits must not eat the countdown window.
          await frame.locator("#gameStage").click({ position: point, force: true });
          const after = await snap();
          if (after.countdown) break;
          assertIgnored(before, after, `${label} click ${clicks + 1}`);
          clicks++;
        }
        for (const key of ["ArrowLeft", "ArrowRight", "a", "d", "Enter", " "]) {
          if ((await snap()).countdown) break;
          await page.keyboard.press(key);
          const after = await snap();
          if (after.countdown) break;
          assertIgnored(before, after, `${label} key ${JSON.stringify(key)}`);
          keys++;
        }
        assert.ok(
          clicks >= 3 && keys >= 2,
          `${label}: expected an input burst during the countdown, got ${clicks} clicks / ${keys} keys`,
        );
      };

      // Start: exactly one countdown, even if the Start button fires again immediately.
      await frame.locator("#startBtn").click();
      await frame.locator("#startBtn").evaluate((el) => el.click());
      await frame.locator("#countdown:not(.hidden)").waitFor({ state: "visible", timeout: 5000 });
      const before = await snap();
      assert.equal(before.countdown, false, "the countdown must be visible right after Start");
      assert.equal(before.over, true, "no result card yet");
      assert.equal(before.score, "۰", "score must start at zero");
      assert.equal(before.combo, "×۱", "combo must start at ×1");
      assert.equal(await played(), playedBefore, "showing the countdown must not post a game over");
      await burst(before, "start countdown");

      // The countdown still runs ۳→۲→۱ to completion, exactly once, and posts nothing.
      await frame.locator("#countdown.hidden").waitFor({ state: "attached", timeout: 8000 });
      const counts = await frame
        .locator("#gameStage")
        .evaluate(() => window.__countSeq.filter((v, i, a) => i === 0 || v !== a[i - 1]));
      assert.deepEqual(counts, ["۳", "۲", "۱"], "the countdown must run ۳→۲→۱ normally after ignored input");
      assert.equal(
        await frame.locator("#gameStage").evaluate(() => window.__countdownShows),
        1,
        "the Start button must start exactly one countdown",
      );
      assert.equal(await played(), playedBefore, "countdown input must not finish the game");

      // Only after the round officially starts does input reach the engine.
      const live = await snap();
      assert.equal(live.over, true, "the round starts with no result card");
      assert.equal(live.tap, false, "the tap hint marks a running round");
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(60);
      const afterKey = await snap();
      assert.notDeepEqual(
        { tower: afterKey.tower, over: afterKey.over },
        { tower: live.tower, over: live.over },
        "the first keyboard chop after the countdown must register",
      );
      const beforeClick = await snap();
      await frame.locator("#gameStage").click({ position: { x: 330, y: 360 }, force: true });
      await page.waitForTimeout(60);
      const afterClick = await snap();
      assert.notDeepEqual(
        { tower: afterClick.tower, score: afterClick.score, over: afterClick.over },
        { tower: beforeClick.tower, score: beforeClick.score, over: beforeClick.over },
        "a click after the countdown must register",
      );
      // Stray Enter/Space during the live round must not spawn a second countdown.
      await page.keyboard.press("Enter");
      await page.keyboard.press(" ");
      await page.waitForTimeout(150);
      assert.equal(
        await frame.locator("#gameStage").evaluate(() => window.__countdownShows),
        1,
        "no key during a live round may start another countdown",
      );

      // The round then ends exactly as before: result card plus one posted game-over.
      await frame.locator("#gameOver:not(.hidden)").waitFor({ state: "visible", timeout: 15000 });
      assert.equal(await played(), playedBefore + 1, "a finished round must post exactly one game over");

      // Retry: same countdown, same immunity, same normal ۳→۲→۱, exactly one countdown.
      await frame.locator("#gameStage").evaluate(() => {
        window.__countSeq = [];
        window.__countdownShows = 0;
      });
      await frame.locator("#retryBtn").click();
      await frame.locator("#countdown:not(.hidden)").waitFor({ state: "visible", timeout: 5000 });
      const retryBefore = await snap();
      assert.equal(retryBefore.countdown, false, "Retry must show a countdown");
      assert.equal(retryBefore.over, true, "Retry hides the result card first");
      assert.equal(retryBefore.score, "۰", "the retry countdown restarts the score display at zero");
      await burst(retryBefore, "retry countdown");
      await frame.locator("#countdown.hidden").waitFor({ state: "attached", timeout: 8000 });
      const retryCounts = await frame
        .locator("#gameStage")
        .evaluate(() => window.__countSeq.filter((v, i, a) => i === 0 || v !== a[i - 1]));
      assert.deepEqual(retryCounts, ["۳", "۲", "۱"], "the retry countdown must run ۳→۲→۱ normally");
      assert.equal(
        await frame.locator("#gameStage").evaluate(() => window.__countdownShows),
        1,
        "one Retry press must start exactly one countdown",
      );
      assert.equal(await played(), playedBefore + 1, "retry countdown input must not post a game over");
      const retryLive = await snap();
      assert.equal(retryLive.tap, false, "the retry round is live after its countdown");
      await frame.locator("#gameStage").click({ position: { x: 60, y: 360 }, force: true });
      await page.waitForTimeout(60);
      const retryAfter = await snap();
      assert.notDeepEqual(
        { tower: retryAfter.tower, over: retryAfter.over },
        { tower: retryLive.tower, over: retryLive.over },
        "input must register after the retry countdown too",
      );
      await page.click(".chop-x");
    });

    await step("arena lazy-loads combat, deploys a card, and settles surrender rewards", async () => {
      await page.click('#scr-battle [data-act="battle"][data-mode="arena"]');
      await page.waitForSelector("#battle #combatCanvas", { timeout: 15000 });
      await page.waitForTimeout(1200);
      assert.equal(await page.locator("#combatHand [data-hand]").count(), 4);
      await page.click('[data-hand="0"]');
      const box = await page.locator("#combatCanvas").boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.78);
      const before = await readSave(page);
      await page.click('[data-combat-action="pause"]');
      await page.click('[data-combat-action="end"]');
      await page.waitForSelector("#combatModal:not(.hide) .b-dialog.result", { timeout: 6000 });
      const after = await readSave(page);
      assert.equal(after.coins - before.coins, 25);
      assert.equal(after.xp - before.xp, 15);
      assert.equal(after.trophies - before.trophies, 0);
      await page.click('[data-combat-action="home"]');
      await page.waitForSelector("#battle", { state: "detached" });
      const combatLoaded = await page.evaluate(() =>
        performance.getEntriesByType("resource").some((r) => /combat-.*\.js/.test(r.name)),
      );
      assert.ok(combatLoaded);
    });

    await step("partner activation + embedded admin product edit preserves game progress", async () => {
      await page.click('.tab[data-tab="home"]');
      await page.click('#scr-home [data-act="manageMenu"][data-id="cafe1"]');
      await page.waitForSelector("#scr-partner:not([hidden])");
      await page.click('#scr-partner [data-act="partnerQuickCheckout"][data-plan="pro"][data-sid="cafe1"]:visible');
      await page.click('button:has-text("تأیید پرداخت و فعال‌سازی فوری")');
      await page.waitForSelector("#adminPanelOverlay:not([hidden])", { timeout: 10000 });
      const admin = page.frameLocator("#adminPanelIframe");
      await admin.locator("#mainTabContainer .card").first().waitFor({ timeout: 10000 });
      await admin.locator('[data-tab="products"]').click();
      await admin.locator('button:has-text("افزودن محصول جدید")').click();
      await admin.locator("#pTitle").fill("چای زعفرانی تست");
      await admin.locator("#pPrice").fill("45000");
      await admin.locator('[data-mact="1"]').click();
      await page.waitForTimeout(200);
      const saved = await readSave(page);
      assert.equal(saved.name, "کاشف تست");
      assert.ok(saved.coins >= 525, "Admin saveState() must not clobber game coins");
      // 1 finished round in the Chop step + 1 in the countdown-immunity step (both post before admin saves).
      assert.equal(saved.chop.played, 2, "Admin saveState() must not clobber Chop stats");
      assert.ok(saved.menuProducts.cafe1.some((p) => p.title === "چای زعفرانی تست" && p.price === 45000));
      assert.ok(saved.menuSubscription.periods.some((p) => p.sid === "cafe1"));
      await admin.locator("#storeSelect").selectOption("food1");
      await page.waitForTimeout(150);
      assert.match(await page.locator("#adminOverlayStoreTitle").innerText(), /غذا|رستوران|فست|بریانی|سنتی|کباب|پیتزا|فست‌فود/i);
      await page.click("#adminCloseOverlayBtn");
      assert.equal(await page.locator("#adminPanelOverlay").evaluate((el) => el.hidden), true);
      await page.waitForSelector("#scr-partner:not([hidden])");
      await page.click('[data-act="setPartnerTab"][data-ptab="menu"]');
    });

    await step("digital menu #menu/cafe1 deep-link + QR PNG download & print SVG scan to live URL", async () => {
      await page.goto(`${appUrl}#menu/cafe1`, { waitUntil: "networkidle" });
      await page.waitForSelector("#digitalMenuOverlay");
      assert.ok((await page.locator("#digitalMenuOverlay").getByText("چای زعفرانی تست").count()) >= 1);

      const qrDlBtn = page.locator('#digitalMenuOverlay [data-act="mQrDl"][data-sid="cafe1"]');
      // Capture the exact Blob handed to URL.createObjectURL and verify <a download>.click() is invoked.
      const qrDownload = await page.evaluate(async () => {
        const origCreate = URL.createObjectURL.bind(URL);
        const origAnchorClick = HTMLAnchorElement.prototype.click;
        let resolveDone;
        const done = new Promise((r) => { resolveDone = r; });
        URL.createObjectURL = (blob) => {
          const url = origCreate(blob);
          if (blob instanceof Blob && blob.type === "image/png") {
            blob.arrayBuffer().then((buf) => {
              const bytes = new Uint8Array(buf);
              let bin = "";
              for (const b of bytes) bin += String.fromCharCode(b);
              window.__qrPngB64 = btoa(bin);
            });
          }
          return url;
        };
        HTMLAnchorElement.prototype.click = function (...args) {
          if (this.download.endsWith("-qr.png")) {
            const finish = () => {
              URL.createObjectURL = origCreate;
              HTMLAnchorElement.prototype.click = origAnchorClick;
              resolveDone({ filename: this.download, b64: window.__qrPngB64 });
            };
            if (window.__qrPngB64) finish();
            else setTimeout(finish, 50);
          }
          return origAnchorClick.apply(this, args);
        };
        document.querySelector('#digitalMenuOverlay [data-act="mQrDl"][data-sid="cafe1"]').click();
        return done;
      });
      assert.equal(qrDownload.filename, "menu-cafe1-qr.png");
      const pngBuffer = Buffer.from(qrDownload.b64, "base64");
      assert.equal(pngBuffer.subarray(1, 4).toString("ascii"), "PNG");
      assert.equal(await decodePngInPage(page, pngBuffer), `${appUrl}#menu/cafe1`);

      const [popup] = await Promise.all([
        context.waitForEvent("page"),
        page.click('#digitalMenuOverlay [data-act="mQrPrint"][data-sid="cafe1"]'),
      ]);
      watch(popup, "qr-print");
      await popup.waitForSelector('svg[aria-label="QR Code"]');
      const svgMarkup = await popup.locator('svg[aria-label="QR Code"]').evaluate((el) => el.outerHTML);
      assert.equal(decodeSvgQr(svgMarkup), `${appUrl}#menu/cafe1`);
      await popup.close();
      await page.click("#dmCloseFsBtn");
    });

    await step("backup export/import round-trips save data", async () => {
      await page.evaluate(() => window.IsfahanApp.go("club", "me"));
      await page.waitForSelector('[data-act="export"]');
      const downloadPromise = page.waitForEvent("download");
      await page.click('[data-act="export"]');
      const download = await downloadPromise;
      const parsed = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
      assert.equal(parsed.app, "isfahan-cityplay");
      assert.equal(parsed.state.name, "کاشف تست");
      assert.ok(parsed.state.menuProducts.cafe1.some((p) => p.title === "چای زعفرانی تست"));

      const mutated = structuredClone(parsed);
      mutated.state.coins = 4321;
      const chooserPromise = page.waitForEvent("filechooser");
      await page.click('[data-act="import"]');
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: "backup.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(mutated)),
      });
      await page.click('button:has-text("جایگزین کن")');
      await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key) || "{}").coins === 4321, SAVE_KEY);
      await page.waitForSelector("#scr-home:not([hidden]), #scr-club:not([hidden])");
    });

    await step("standalone admin-panel.html and chop.html boot under the Pages subpath", async () => {
      for (const sub of ["admin-panel.html", "chop.html"]) {
        const p = watch(await context.newPage(), sub);
        const res = await p.goto(`${appUrl}${sub}`, { waitUntil: "networkidle" });
        assert.equal(res.status(), 200);
        if (sub === "admin-panel.html") await p.locator("#mainTabContainer .card").first().waitFor();
        else await p.locator("#gameStage").waitFor({ state: "visible" });
        await p.close();
      }
    });

    assert.deepEqual(badResponses, [], `HTTP errors:\n${badResponses.join("\n")}`);
    assert.deepEqual(errors, [], `Browser errors:\n${errors.join("\n")}`);
    console.log(`\nE2E smoke passed (${steps.length} scenarios, 0 page errors, 0 HTTP 4xx/5xx).`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
