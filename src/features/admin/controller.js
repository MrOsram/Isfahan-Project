import { $, sameOrigin, messageTargetOrigin } from "../../shared/utils.js";

let deps = null;
let currentEmbeddedAdminSid = "cafe1";
let adminPrevScrollY = 0;

function adminUrl(sid) {
  return "admin-panel.html?sid=" + encodeURIComponent(sid) + "&embed=1";
}

export function isAdminPanelOpen() {
  const ov = $("#adminPanelOverlay");
  return !!(ov && !ov.hidden);
}

export function updateAdminOverlayStoreInfo(sid) {
  const { PL, PLACES, CATS, $: q } = deps;
  const p = PL[sid] || PLACES.find(x => x.id === sid) || PLACES.find(x => x.biz) || PLACES[0];
  const titleEl = q("#adminOverlayStoreTitle");
  const subEl = q("#adminOverlayStoreSub");
  if (titleEl) titleEl.textContent = "مدیریت منوی " + (p ? p.n : "دیجیتال");
  if (subEl) subEl.textContent = p ? (CATS[p.cat]?.n || "پنل همکاران") : "پنل اختصاصی همکاران";
  const standaloneBtn = q("#adminStandaloneBtn");
  if (standaloneBtn) standaloneBtn.title = "باز کردن پنل مدیریت " + (p ? p.n : "") + " در صفحه مستقل";
}

export function openEmbeddedAdminPanel(sid = "cafe1") {
  const { PL, PLACES, getMenuSubState, toast, S, go, closeModal, closeDigitalMenu, h, icon } = deps;
  const place = PL[sid] || PLACES.find(x => x.id === sid) || PLACES.find(x => x.biz) || PLACES[0];
  const targetSid = place ? place.id : "cafe1";
  const subState = getMenuSubState(targetSid);
  if (!subState.active) {
    toast("برای دسترسی به پنل مدیریت، ابتدا یکی از پلن‌های اشتراک را فعال کنید.", "warn");
    if (S) S.currentSubBizSid = targetSid;
    go("partner");
    return;
  }
  currentEmbeddedAdminSid = targetSid;
  closeModal(true);
  closeDigitalMenu();
  adminPrevScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  document.body.style.overflow = "hidden";

  let ov = $("#adminPanelOverlay");
  if (!ov) {
    ov = h(`<div id="adminPanelOverlay" class="admin-panel-overlay" role="dialog" aria-modal="true" aria-label="پنل مدیریت منوی دیجیتال" hidden>
      <header class="admin-overlay-hdr">
        <div class="admin-overlay-title">
          <span class="admin-overlay-ic">${icon("settings")}</span>
          <div class="admin-overlay-text">
            <b id="adminOverlayStoreTitle">مدیریت منوی دیجیتال</b>
            <small id="adminOverlayStoreSub" class="muted">پنل اختصاصی همکاران</small>
          </div>
        </div>
        <div class="admin-overlay-actions">
          <button class="btn ghost sm admin-standalone-btn" id="adminStandaloneBtn" type="button" title="باز کردن پنل مدیریت در صفحه مستقل">
            ${icon("share")} <span class="btn-lbl">صفحه مستقل</span>
          </button>
          <button class="btn ghost sm admin-close-btn" id="adminCloseOverlayBtn" type="button" aria-label="بستن پنل مدیریت">
            ${icon("close")} <span class="btn-lbl">بازگشت به بازی</span>
          </button>
        </div>
      </header>
      <div class="admin-overlay-frame-wrap" id="adminFrameWrap">
        <div class="admin-frame-loading" id="adminFrameLoading"><span>در حال بارگذاری پنل مدیریت...</span></div>
        <iframe id="adminPanelIframe" name="adminPanelIframe" title="پنل مدیریت منوی دیجیتال"></iframe>
      </div>
    </div>`);
    document.body.appendChild(ov);
    $("#adminCloseOverlayBtn", ov)?.addEventListener("click", closeEmbeddedAdminPanel);
    $("#adminStandaloneBtn", ov)?.addEventListener("click", () => {
      window.open("admin-panel.html?sid=" + encodeURIComponent(currentEmbeddedAdminSid), "_blank", "noopener");
    });
    const iframe = $("#adminPanelIframe", ov);
    iframe.addEventListener("load", () => {
      $("#adminFrameLoading", ov)?.classList.add("fade-out");
      try {
        const theme = document.documentElement.dataset.theme || (S && S.theme) || "light";
        iframe.contentWindow?.postMessage({ type: "ISFAHAN_SET_THEME", theme }, messageTargetOrigin());
      } catch (e) {}
    });
  }

  updateAdminOverlayStoreInfo(targetSid);
  ov.hidden = false;
  const iframe = $("#adminPanelIframe", ov);
  if (!iframe.dataset.loaded) {
    $("#adminFrameLoading", ov)?.classList.remove("fade-out");
    iframe.dataset.loaded = "1";
    iframe.src = adminUrl(targetSid);
  } else {
    try {
      iframe.contentWindow?.postMessage({ type: "ISFAHAN_SYNC_SID", sid: targetSid }, messageTargetOrigin());
    } catch (e) {}
  }
}

export function closeEmbeddedAdminPanel() {
  const ov = $("#adminPanelOverlay");
  if (!ov || ov.hidden) return;
  ov.hidden = true;
  document.body.style.overflow = "";
  window.scrollTo({ top: adminPrevScrollY, behavior: "instant" });
  try { deps.load(); deps.applyPrefs(); deps.renderHUD(); deps.rerender(); } catch (e) {}
}

export function initAdminController(nextDeps) {
  if (deps) return;
  deps = nextDeps;
  window.addEventListener("message", e => {
    const iframe = $("#adminPanelIframe");
    if (!iframe || e.source !== iframe.contentWindow || !sameOrigin(e)) return;
    if (!e.data || typeof e.data !== "object") return;
    if (e.data.type === "ISFAHAN_ADMIN_SID_CHANGE" && typeof e.data.sid === "string") {
      const newSid = e.data.sid;
      if (deps.PLACES.some(p => p.id === newSid)) {
        currentEmbeddedAdminSid = newSid;
        updateAdminOverlayStoreInfo(newSid);
      }
    }
    if (e.data.type === "ISFAHAN_ADMIN_CLOSE") {
      closeEmbeddedAdminPanel();
      if (e.data.openMenu) {
        try { deps.openDigitalMenu(currentEmbeddedAdminSid); } catch (err) {}
      }
    }
  });
}
