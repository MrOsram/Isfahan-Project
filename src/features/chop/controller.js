import { sameOrigin } from "../../shared/utils.js";

let deps = null;
let chopOv = null;
let chopFr = null;

export function initChopController(nextDeps) {
  if (deps) return;
  deps = nextDeps;
  document.addEventListener("keydown", e => { if (e.key === "Escape" && chopOv) closeChop(); });
  window.addEventListener("message", e => {
    if (!chopOv || !chopFr || e.source !== chopFr.contentWindow || !sameOrigin(e)) return;
    const d = e.data;
    if (!d || d.chop !== "over") return;
    const { S, grant, save, toast } = deps;
    const sc = Math.max(0, Math.min(1e6, Math.floor(Number(d.score) || 0)));
    if (!S.chop || typeof S.chop !== "object") S.chop = { played: 0, best: 0 };
    S.chop.played = (S.chop.played || 0) + 1;
    S.chop.best = Math.max(S.chop.best || 0, sc);
    S.day.chop = (S.day.chop || 0) + 1;
    if (sc > 0 && S.day.chop <= 5) grant({ coins: Math.min(80, Math.floor(sc / 2)), xp: Math.min(20, Math.floor(sc / 5)) });
    else { save(); if (sc > 0) toast("جایزهٔ امروز چوب‌شکن رو گرفتی! دوباره بازی کن و برای ثبت رکورد تازه تلاش کن."); }
  });
}

export function isChopOpen() { return !!chopOv; }

export function openChop() {
  if (deps.getActiveCombat() || chopOv) return;
  const { closeModal, sfx } = deps;
  closeModal(true);
  sfx("tap");
  const ov = document.createElement("div");
  ov.className = "chop-ov";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-modal", "true");
  ov.setAttribute("aria-label", "چوب‌شکن");
  ov.innerHTML = '<div class="chop-box"><header class="chop-top"><div><b>چوب‌شکن</b><small>بازی سریع — جایزهٔ سکه و تجربه</small></div><button type="button" class="chop-x" aria-label="بستن بازی">✕</button></header><iframe class="chop-fr" title="چوب‌شکن" allow="autoplay"></iframe></div>';
  document.body.appendChild(ov);
  chopOv = ov;
  chopFr = ov.querySelector("iframe");
  ov.querySelector(".chop-x").addEventListener("click", closeChop);
  ov.addEventListener("pointerdown", e => { if (e.target === ov) closeChop(); });
  chopFr.addEventListener("load", () => {
    try { chopFr.contentWindow.focus(); } catch (e) {}
  });
  // Loaded on demand from a cacheable document instead of decoding a 1 MB base64 string.
  chopFr.src = "chop.html";
  ov.querySelector(".chop-x").focus({ preventScroll: true });
}

export function closeChop() {
  if (!chopOv) return;
  chopOv.remove();
  chopOv = null;
  chopFr = null;
  if (deps.getTab() === "battle") deps.rerender();
}
