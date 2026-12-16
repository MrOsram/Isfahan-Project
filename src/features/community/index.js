import { A } from "../../data/assets.js";
import { PL, PLAYERS, FRIENDS, FEED } from "../../data/content.js";
import { IC, icon, trophyIcon } from "../../data/icons.js";
import { fa, esc, now, fmtDur } from "../../shared/utils.js";
import { qrSvg } from "../../shared/qr.js";
import { imgAttrs } from "../../shared/image.js";

const AV_COLORS = ["#0e9c93", "#1f5faf", "#7a4bd1", "#c47f00", "#cf3f33", "#22894c"];
const BRIDGE_NATURE_IDS = new Set(["sio", "khaju", "marnan", "soffeh", "cable", "chahar"]);

let feedFilter = "all";
let feedSort = "popular";

export function setFeedFilter(k) {
  feedFilter = ["all", "hist", "bridge", "bazaar"].includes(k) ? k : "all";
}

export function setFeedSort(k) {
  feedSort = k === "recent" ? "recent" : "popular";
}

function avColor(name) {
  let h = 0;
  const s = String(name || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}

function feedCategory(plId) {
  if (BRIDGE_NATURE_IDS.has(plId)) return "bridge";
  if (PL[plId]?.cat === "hist") return "hist";
  return "bazaar";
}

function buildBoard(S, rankMode, plLvl, seeded) {
  const seed = seeded(42);
  const me = { n: S.name || "تو", me: 1, tr: S.trophies, dp: S.dp, lv: plLvl() };
  const others = PLAYERS.slice(0, 11).map((n, i) => ({
    n,
    tr: Math.round(40 + seed() * 900 + i * 20),
    dp: Math.round(10 + seed() * 260),
    lv: 2 + Math.floor(seed() * 9),
  }));
  return [...others, me].sort((a, b) => (rankMode === "trophy" ? b.tr - a.tr : b.dp - a.dp));
}

function clubSubTabs({ S, sub }) {
  const publishedCount = S.posts.filter((p) => p.st === "ok").length + FEED.length;
  const onlineCount = FRIENDS.filter((f) => f.on).length;
  const myCoupons = (S.customerClub?.coupons || []).filter((c) => !c.used && c.expires > now());

  const tabs = [
    ["feed", "تجربه‌ها", "camera", `<span class="club-tab-badge num">${fa(publishedCount)}</span>`],
    [
      "rank",
      "رتبه‌بندی و دوستان",
      "trophy",
      `<span class="club-tab-online num"><i class="club-live-dot" aria-hidden="true"></i>${fa(onlineCount)} آنلاین</span>`,
    ],
    ["customer", "باشگاه مشتریان", "gift", `<span class="club-tab-badge num">${fa(myCoupons.length)} کوپن</span>`],
  ];

  return `<div class="club-top"><div class="seg club-seg" role="tablist">${tabs
    .map(
      ([k, label, ic, badge]) =>
        `<button role="tab" aria-selected="${k === sub}" class="${k === sub ? "on" : ""}" data-act="sub" data-tabname="club" data-sub="${k}">${icon(ic)}<span>${label}</span>${badge}</button>`,
    )
    .join("")}</div></div>`;
}

function communityView(S, sectionH) {
  const mine = S.posts.slice().reverse();
  const allPosts = [
    ...S.posts
      .filter((p) => p.st === "ok")
      .map((p, idx) => ({
        u: S.name || "تو",
        pl: p.pl,
        src: p.img,
        t: p.t,
        l: 0,
        mine: 1,
        id: p.id,
        order: -1000 + idx,
      })),
    ...FEED.map((f, i) => ({
      ...f,
      src: A[f.img],
      id: "f" + i,
      order: i,
    })),
  ];

  const filtered = allPosts.filter((f) => feedFilter === "all" || feedCategory(f.pl) === feedFilter);
  const items =
    feedSort === "popular"
      ? [...filtered].sort(
          (a, b) => b.l + (S.likes[b.id] ? 1 : 0) - (a.l + (S.likes[a.id] ? 1 : 0)),
        )
      : [...filtered].sort((a, b) => a.order - b.order);

  const cats = [
    ["all", "همه"],
    ["hist", "تاریخی"],
    ["bridge", "پل‌ها و طبیعت"],
    ["bazaar", "بازار و محله"],
  ];

  return `<div class="club-feed">
    <section class="card share club-share">
      <span class="sh-ic">${icon("camera")}</span>
      <div class="club-share-copy">
        <h2>تجربه‌ات را به اشتراک بگذار</h2>
        <p>عکس و چند خط از مکانی که دیده‌ای بفرست. پس از بررسی منتشر می‌شود و ۵ امتیاز کشف می‌گیری.</p>
      </div>
      <button class="btn gold" data-act="post">${icon("camera")} ثبت تجربه</button>
    </section>

    ${
      mine.length
        ? `<section class="card club-mine-card">
            ${sectionH("ارسال‌های تو", "", "در نسخهٔ نمایشی، بررسی پس از حدود ۲۰ ثانیه شبیه‌سازی می‌شود.")}
            <div class="club-mine-list">
              ${mine
                .map(
                  (p) => `<div class="my-post">
                    ${p.img ? `<img ${imgAttrs(p.img, { cssWidth: 64 })} alt="">` : `<span class="ph">${icon("book")}</span>`}
                    <div><b>${esc(PL[p.pl]?.n || p.pl)}</b><p>${esc(p.t)}</p></div>
                    <span class="status ${p.st}">${p.st === "ok" ? "منتشر شد" : p.st === "rej" ? "رد شد" : "در انتظار بررسی"}</span>
                  </div>`,
                )
                .join("")}
            </div>
          </section>`
        : ""
    }

    <div class="club-filter-bar">
      <div class="club-chip-row" role="group" aria-label="فیلتر دسته‌بندی تجربه‌ها">
        ${cats
          .map(
            ([k, label]) =>
              `<button type="button" class="club-f-chip ${feedFilter === k ? "on" : ""}" data-act="feedFilter" data-k="${k}">${label}</button>`,
          )
          .join("")}
      </div>
      <div class="mini-seg club-sort-seg" role="group" aria-label="مرتب‌سازی تجربه‌ها">
        <button type="button" class="${feedSort === "popular" ? "on" : ""}" data-act="feedSort" data-k="popular">محبوب‌ترین</button>
        <button type="button" class="${feedSort === "recent" ? "on" : ""}" data-act="feedSort" data-k="recent">جدیدترین</button>
      </div>
    </div>

    ${
      items.length
        ? `<section class="feed club-feed-grid">
            ${items
              .map((f) => {
                const placeName = esc(PL[f.pl]?.n || f.pl);
                const likesCount = f.l + (S.likes[f.id] ? 1 : 0);
                return `<article class="post card club-post-card">
                  ${
                    f.src
                      ? `<div class="post-img club-post-img">
                          <img ${imgAttrs(f.src, { cssWidth: 380 })} alt="">
                          <div class="club-post-scrim" aria-hidden="true"></div>
                          <button type="button" class="club-place-tag" data-act="openPlace" data-id="${esc(f.pl)}">${icon("pin")}<span>${placeName}</span></button>
                        </div>`
                      : ""
                  }
                  <div class="post-b club-post-body">
                    <div class="post-u">
                      <span class="av club-av" style="--av-bg:${avColor(f.u)}">${esc(f.u).slice(0, 1)}</span>
                      <b>${esc(f.u)}</b>
                    </div>
                    <p class="club-post-text">${esc(f.t)}</p>
                    <div class="post-f club-post-foot">
                      <button type="button" class="link" data-act="openPlace" data-id="${esc(f.pl)}">${icon("pin")} مشاهده روی نقشه</button>
                      ${
                        f.mine
                          ? `<span class="club-mine-tag">تجربهٔ تو</span>`
                          : `<button type="button" class="like ${S.likes[f.id] ? "on" : ""}" data-act="like" data-id="${esc(f.id)}" aria-pressed="${!!S.likes[f.id]}" aria-label="پسندیدن">${icon("heart")} <span class="num">${fa(likesCount)}</span></button>`
                      }
                    </div>
                  </div>
                </article>`;
              })
              .join("")}
          </section>`
        : `<section class="card club-empty"><p class="muted">تجربه‌ای در این دسته ثبت نشده است.</p></section>`
    }
  </div>`;
}

function rankView({ S, rankMode, plLvl, seeded, sectionH }) {
  const b = buildBoard(S, rankMode, plLvl, seeded);
  const myIndex = b.findIndex((x) => x.me);
  const me = b[myIndex];
  const above = myIndex > 0 ? b[myIndex - 1] : null;
  const metricKey = rankMode === "trophy" ? "tr" : "dp";
  const metricLabel = rankMode === "trophy" ? "کاپ" : "امتیاز کشف";
  const gap = above && me ? Math.max(1, above[metricKey] - me[metricKey]) : 0;
  const top3 = b.slice(0, 3);
  const rest = b.slice(3);
  const onlineCount = FRIENDS.filter((f) => f.on).length;

  const podiumCol = (p, rank, cls) => {
    if (!p) return "";
    return `<div class="club-podium-col ${cls}${p.me ? " me" : ""}">
      <div class="club-podium-player">
        ${rank === 1 ? `<span class="club-podium-crown">${icon("crown")}</span>` : ""}
        <span class="av club-av club-podium-av" style="--av-bg:${avColor(p.n)}">${esc(p.n).slice(0, 1)}</span>
        <b>${esc(p.n)}${p.me ? " (تو)" : ""}</b>
        <small>سطح ${fa(p.lv)}</small>
        <span class="club-podium-score num">${rankMode === "trophy" ? trophyIcon() : IC.hex}<span>${fa(p[metricKey])}</span></span>
      </div>
      <div class="club-podium-pedestal num">${fa(rank)}</div>
    </div>`;
  };

  return `<div class="club-grid club-rank-grid">
    <section class="card club-rank-main">
      ${sectionH(
        "جدول برترین‌ها",
        `<div class="mini-seg"><button type="button" class="${rankMode === "trophy" ? "on" : ""}" data-act="rankMode" data-k="trophy">کاپ</button><button type="button" class="${rankMode === "dp" ? "on" : ""}" data-act="rankMode" data-k="dp">کشف</button></div>`,
        rankMode === "trophy"
          ? "نمونهٔ نمایشی — بر اساس کاپ نبردها"
          : "نمونهٔ نمایشی — فقط امتیاز کشف حضوری؛ پیروزی‌ها حساب نمی‌شوند",
      )}

      ${
        me
          ? `<div class="club-my-rank">
              <div class="club-my-rank-left">
                <span class="club-rank-badge num">#${fa(myIndex + 1)}</span>
                <div>
                  <b>جایگاه فعلی تو (${esc(me.n)})</b>
                  <small>${above ? `${fa(gap)} ${metricLabel} تا رتبهٔ ${fa(myIndex)} (${esc(above.n)})` : "در صدر جدول هستی!"}</small>
                </div>
              </div>
              <span class="club-my-rank-score num">${fa(me[metricKey])} ${metricLabel}</span>
            </div>`
          : ""
      }

      <div class="club-podium">
        ${podiumCol(top3[1], 2, "p2")}
        ${podiumCol(top3[0], 1, "p1")}
        ${podiumCol(top3[2], 3, "p3")}
      </div>

      <ol class="board club-board">
        ${rest
          .map(
            (x, i) => `<li class="${x.me ? "me" : ""}">
              <span class="rk num">${fa(i + 4)}</span>
              <span class="av club-av" style="--av-bg:${avColor(x.n)}">${esc(x.n).slice(0, 1)}</span>
              <span class="bn"><b>${esc(x.n)}${x.me ? " (تو)" : ""}</b><small>سطح ${fa(x.lv)}</small></span>
              <strong class="num">${rankMode === "trophy" ? trophyIcon() : IC.hex}${fa(x[metricKey])}</strong>
            </li>`,
          )
          .join("")}
      </ol>
      <p class="muted club-board-note">${icon("info")} بازیکنان این جدول نمونه‌اند؛ رتبه‌بندی آنلاین در نسخهٔ سروری فعال می‌شود.</p>
    </section>

    <section class="card club-rank-side">
      ${sectionH("دوستان", `<span class="club-online-pill num">${fa(onlineCount)} آنلاین</span>`, "نمونهٔ نمایشی — نبرد دوستانه کاپ کم و زیاد نمی‌کند")}
      <div class="club-friends-list">
        ${FRIENDS.map(
          (f) => `<div class="friend club-friend">
            <span class="av club-av ${f.on ? "on" : ""}" style="--av-bg:${avColor(f.n)}">${esc(f.n).slice(0, 1)}</span>
            <div><b>${esc(f.n)}</b><small>سطح ${fa(f.lv)} — ${fa(f.tr)} کاپ — ${f.on ? "آنلاین" : "آفلاین"}</small></div>
            <button type="button" class="btn ghost sm club-friend-btn" data-act="friendly" data-n="${esc(f.n)}" data-lv="${f.lv}">${icon("swords")} نبرد</button>
          </div>`,
        ).join("")}
      </div>
      <div class="soon club-soon">
        <span>${icon("users")}</span>
        <div><b>گروه‌ها و رقابت تیمی</b><small>به‌زودی: گروه کاشفان، مأموریت مشترک و لیگ تیمی محله‌ها.</small></div>
      </div>
    </section>
  </div>`;
}

function customerClubView(S, sectionH) {
  const C = S.customerClub;
  const sid = "global";
  const currentTime = now();
  const activeToken = (C.tokens || []).find((t) => t.customer === C.customer && t.state === "issued" && t.expires > currentTime);
  const confirmedTokens = (C.tokens || []).filter((t) => t.customer === C.customer && t.state === "confirmed");
  const myCoupons = (C.coupons || []).filter((c) => !c.used && c.expires > currentTime);
  const hasPurchase = confirmedTokens.length > 0;
  const hasGame = S.combat?.arena?.played > 0 || S.combat?.siege?.played > 0 || Object.keys(S.visits || {}).length > 0;
  const hasCoins = (S.coins || 0) >= 600;
  const doneSteps = [hasPurchase, hasGame, hasCoins].filter(Boolean).length;
  const canRedeem = doneSteps === 3;
  const isReturning = confirmedTokens.length > 1;
  const pct = Math.max(8, Math.round((doneSteps / 3) * 100));
  const tokenRemainingPct = activeToken
    ? Math.max(0, Math.min(100, Math.round(((activeToken.expires - currentTime) / 300000) * 100)))
    : 0;

  return `<div class="club-customer">
    <section class="club-loyalty-hero">
      <div class="club-loyalty-inner">
        <div class="club-loyalty-top">
          <div class="club-loyalty-title">
            ${icon("gift")}
            <h2>باشگاه مشتریان</h2>
            <span class="club-loyalty-status">عضویت باشگاهت فعاله</span>
          </div>
          <div class="club-loyalty-id">
            <span>کد مشتری اختصاصی:</span>
            <button type="button" class="club-cust-code" data-act="copyClubId" data-code="${esc(C.customer)}">
              <code dir="ltr">${esc(C.customer)}</code>
              ${icon("copy")}
            </button>
          </div>
        </div>

        <div class="club-kpi-grid">
          <div class="club-kpi-tile">
            <span>خریدهای ثبت‌شده</span>
            <strong class="num">${fa(confirmedTokens.length)}</strong>
          </div>
          <div class="club-kpi-tile">
            <span>کوپن‌های تخفیف</span>
            <strong class="num">${fa(myCoupons.length)}</strong>
          </div>
          <div class="club-kpi-tile">
            <span>سکه‌های بازی</span>
            <strong class="num">${fa(S.coins)}</strong>
          </div>
        </div>
      </div>
    </section>

    <div class="club-loyalty-grid">
      <section class="card club-eq-card">
        ${sectionH(
          "ثبت خرید حضوری",
          `<span class="club-pill club-pill-teal">معتبر در همهٔ همکاران</span>`,
          "کد خریدت رو به صندوقدار هرکدام از کسب‌وکارهای همکار نشون بده.",
        )}

        ${
          activeToken
            ? `<div class="club-soft-panel club-qr-panel">
                <div class="club-pos-head">
                  <b>کد خرید همگانی باشگاه مشتریان</b>
                  ${isReturning ? `<span class="club-pill club-pill-gold">مشتری بازگشتی</span>` : ""}
                </div>
                <p class="muted">برای ثبت خرید حضوری، فاکتور لازم نیست؛ کدت رو به صندوقدار نشون بده تا خرید رو تأیید کنه.</p>
                <div class="club-qr-frame">${qrSvg(activeToken.code)}</div>
                <code dir="ltr" class="club-qr-code">${esc(activeToken.code)}</code>
                <div class="club-timer-box">
                  <div class="club-timer-meta">
                    <span>این کد تا ۵ دقیقه پس از صدور معتبره</span>
                    <span class="num" data-timer="${activeToken.expires}">${fmtDur((activeToken.expires - currentTime) / 1000)}</span>
                  </div>
                  <div class="club-progress-track"><div class="club-progress-fill" style="--pct:${tokenRemainingPct}%"></div></div>
                </div>
                <p class="muted club-expire-note">ساعت ${new Date(activeToken.expires).toLocaleTimeString("fa-IR")} منقضی می‌شه.</p>
                <div class="club-qr-actions">
                  <button type="button" class="btn ghost sm" data-act="copyClubToken" data-code="${esc(activeToken.code)}">${icon("copy")} کپی کد خرید</button>
                  <button type="button" class="btn teal sm" data-act="simConfirmClubToken" data-code="${esc(activeToken.code)}" data-sid="${sid}">${icon("check")} شبیه‌سازی تأیید خرید توسط صندوقدار</button>
                </div>
              </div>`
            : `<div class="club-soft-panel club-pos-idle">
                <div class="club-pos-head">
                  <b>کد خرید همگانی باشگاه مشتریان</b>
                  ${isReturning ? `<span class="club-pill club-pill-gold">مشتری بازگشتی</span>` : ""}
                </div>
                <p class="muted">برای ثبت خرید حضوری، فاکتور لازم نیست؛ کدت رو به صندوقدار نشون بده تا خرید رو تأیید کنه. بعد از خرید حضوری، دکمهٔ زیر رو بزن تا کدت رو به صندوقدار نشون بدی.</p>
                <button type="button" class="btn gold club-btn-full" data-act="genClubToken" data-sid="${sid}">${icon("qr")} صدور کد یک‌بارمصرف خرید حضوری</button>
              </div>`
        }

        <div class="club-eq-foot">
          <div class="club-stand-info">
            <span class="club-stand-ic">${icon("qr")}</span>
            <p><b>اسکن استند کنار صندوق:</b> کد QR کنار صندوق رو اسکن کن تا به باشگاه مشتریان بپیوندی.</p>
          </div>
        </div>
      </section>

      <section class="card club-eq-card">
        ${sectionH(
          "با سکه‌های بازی کوپن نمایشی بگیر",
          `<span class="club-pill num ${canRedeem ? "club-pill-green" : "club-pill-gold"}">${fa(doneSteps)} از ۳ شرط</span>`,
          "برای کوپن ۲۵٪، خرید حضوری ثبت‌شده داشته باش، یک بازی انجام بده یا مکانی رو کشف کن و دست‌کم ۶۰۰ سکه داشته باش.",
        )}

        <div class="club-progress-track"><div class="club-progress-fill" style="--pct:${pct}%"></div></div>

        <div class="club-step-list">
          <div class="club-step-item ${hasPurchase ? "done" : ""}">
            <span class="club-step-num">${hasPurchase ? icon("check") : "۱"}</span>
            <span>یک خرید حضوری از کسب‌وکارهای همکار (${hasPurchase ? "ثبت شده" : "هنوز ثبت نشده"})</span>
          </div>
          <div class="club-step-item ${hasGame ? "done" : ""}">
            <span class="club-step-num">${hasGame ? icon("check") : "۲"}</span>
            <span>یک بازی انجام بده یا مکانی رو کشف کن (${hasGame ? "انجام دادی" : "هنوز انجام ندادی"})</span>
          </div>
          <div class="club-step-item ${hasCoins ? "done" : ""}">
            <span class="club-step-num">${hasCoins ? icon("check") : "۳"}</span>
            <span>دست‌کم ۶۰۰ سکه داشته باش (موجودی فعلی: ${fa(S.coins)} سکه)</span>
          </div>
        </div>

        <div class="club-eq-foot">
          <button type="button" class="btn gold club-btn-full" data-act="redeemClubCoupon" ${canRedeem ? "" : "disabled"}>
            ${icon("gift")} دریافت کوپن نمایشی ۲۵٪ (۶۰۰ سکه)
          </button>
          <p class="muted club-bridge-note">این کدها فقط نمایشی‌اند و در خرید واقعی اعتبار ندارند.${!canRedeem ? " هر سه شرط رو کامل کن تا کوپن بگیری." : ""}</p>
        </div>
      </section>
    </div>

    ${
      myCoupons.length
        ? `<section class="card">
            ${sectionH("کوپن‌های تخفیفت", `<span class="club-pill club-pill-teal num">${fa(myCoupons.length)} کوپن</span>`)}
            <div class="club-voucher-list">
              ${myCoupons
                .map(
                  (cp) => `<div class="club-voucher">
                    <div class="club-voucher-main">
                      <div class="club-voucher-pct num"><b>۲۵٪</b><span>تخفیف</span></div>
                      <div>
                        <b>${esc(cp.title)}</b>
                        <small>اعتبار تا ${new Date(cp.expires).toLocaleDateString("fa-IR")}</small>
                      </div>
                    </div>
                    <div class="club-voucher-side">
                      <code dir="ltr" class="club-voucher-code">${esc(cp.code)}</code>
                      <button type="button" class="btn ghost sm" data-act="copyClubCoupon" data-code="${esc(cp.code)}">${icon("copy")} کپی</button>
                    </div>
                  </div>`,
                )
                .join("")}
            </div>
          </section>`
        : ""
    }

    <section class="card">
      ${sectionH("سوابق خرید حضوری", "", "خریدهایی که صندوقدار تأیید کرده.")}
      ${
        confirmedTokens.length
          ? `<div class="club-history-list">
              ${confirmedTokens
                .slice()
                .reverse()
                .map(
                  (t) => `<div class="club-history-row">
                    <div>
                      <b>${esc(PL[t.sid]?.n || t.sid)}</b>
                      <small>${new Date(t.confirmedAt || t.issuedAt).toLocaleString("fa-IR")} — کد: ${esc(t.code)}</small>
                    </div>
                    <span class="club-pill club-pill-teal">✓ تأییدشده</span>
                  </div>`,
                )
                .join("")}
            </div>`
          : `<p class="muted club-history-empty">هنوز خرید حضوری‌ای برات ثبت نشده.</p>`
      }
    </section>
  </div>`;
}

export function renderClubView({ S, sub, rankMode, plLvl, seeded, sectionH }) {
  const activeSub = sub === "rank" ? "rank" : sub === "customer" ? "customer" : "feed";
  const body =
    activeSub === "rank"
      ? rankView({ S, rankMode, plLvl, seeded, sectionH })
      : activeSub === "customer"
        ? customerClubView(S, sectionH)
        : communityView(S, sectionH);
  return `<div class="wrap club">${clubSubTabs({ S, sub: activeSub })}${body}</div>`;
}
