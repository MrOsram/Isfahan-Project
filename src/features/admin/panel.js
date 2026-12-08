import "./panel.css";
import "./embedded.css";
import { KEY as STORAGE_KEY } from "../../state/store-keys.js";
import { MENU_PLANS, DEFAULT_MENU_CONFIG, DEFAULT_MENU_PRODUCTS, BUSINESSES } from "../../shared/menu-catalog.js";
import { PL } from "../../data/content.js";
import { A } from "../../data/assets.js";
import { qrSvg, downloadQrPng } from "../../shared/qr.js";
import { avifReady, imgAttrs } from "../../shared/image.js";
import { initAutoUpdate, registerUpdateGuard, markFieldClean } from "../../shared/updater.js";

/* ---------- State & Shared Constants ---------- */
const PLANS = MENU_PLANS;
const DEFAULT_PRODUCTS = DEFAULT_MENU_PRODUCTS;
const PARENT_ORIGIN = location.protocol === 'file:' ? '*' : location.origin;
const ADMIN_OWNED_KEYS = ['menuSubscription', 'menuProducts', 'menuConfig', 'customerClub', 'theme'];

let currentSid = 'cafe1';
let currentTab = 'plan';
let appState = null;

function loadState(){
 try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if(raw) appState = JSON.parse(raw);
 }catch(e){ appState = null; }
 if(!appState || typeof appState !== 'object' || Array.isArray(appState)) appState = {};
 appState.menuSubscription = appState.menuSubscription || { periods: [], invoices: [], version: 'MENU-1.0' };
 if(!Array.isArray(appState.menuSubscription.periods)) appState.menuSubscription.periods = [];
 if(!Array.isArray(appState.menuSubscription.invoices)) appState.menuSubscription.invoices = [];
 appState.menuProducts = appState.menuProducts || {};
 for(const b of BUSINESSES){
  if(!Array.isArray(appState.menuProducts[b.id])) {
   appState.menuProducts[b.id] = JSON.parse(JSON.stringify(DEFAULT_PRODUCTS[b.id] || []));
  }
 }
 appState.menuConfig = appState.menuConfig || {};
 for(const b of BUSINESSES){
  appState.menuConfig[b.id] = Object.assign({ tpl: 'modern', acc: '#0e9c93' }, DEFAULT_MENU_CONFIG[b.id], { phone: b.phone, hours: b.hours, address: b.address }, appState.menuConfig[b.id]);
  const c = appState.menuConfig[b.id];
  if(!/^#[0-9a-f]{6}$/i.test(String(c.acc || ''))) c.acc = '#0e9c93';
  if(!['modern', 'classic', 'dark'].includes(c.tpl)) c.tpl = 'modern';
 }
 appState.customerClub = appState.customerClub || { since: Date.now(), version: 'JL-COOP-7.1', members: {}, onboarding: {}, tokens: [], visits: [], customer: 'CUST-DEMO', trialDays: 14 };
 if(!appState.customerClub.members) appState.customerClub.members = {};
 if(!Array.isArray(appState.customerClub.acceptances)) appState.customerClub.acceptances = [];
 if(!appState.customerClub.onboarding || typeof appState.customerClub.onboarding !== 'object') appState.customerClub.onboarding = {};
 if(!Array.isArray(appState.customerClub.tokens)) appState.customerClub.tokens = [];
 if(!Array.isArray(appState.customerClub.visits)) appState.customerClub.visits = [];
 if(!Array.isArray(appState.customerClub.coupons)) appState.customerClub.coupons = [];
}

function saveState(){
 try {
  let latest = null;
  try { latest = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) {}
  const base = latest && typeof latest === 'object' && !Array.isArray(latest) ? latest : {};
  const merged = Object.keys(base).length ? { ...base } : { ...appState };
  for (const key of ADMIN_OWNED_KEYS) if (appState[key] !== undefined) merged[key] = appState[key];
  appState = { ...appState, ...base };
  for (const key of ADMIN_OWNED_KEYS) if (merged[key] !== undefined) appState[key] = merged[key];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  return true;
 }catch(e){
  console.error('Save error', e);
  try{ toast('ذخیره‌سازی انجام نشد؛ حافظهٔ مرورگر پر یا غیرفعال است. چند تصویر حجیم را حذف کنید و دوباره تلاش کنید.', 'warn'); }catch(_){}
  return false;
 }
}

/* Helpers */
const fa = n => Math.round(Number(n) || 0).toLocaleString('fa-IR');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const toLatinDigits = s => String(s ?? '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const parseNum = s => parseInt(toLatinDigits(s).replace(/[^\d]/g, ''), 10);

function toast(msg, type = 'ok'){
 const cont = document.getElementById('toastContainer');
 const el = document.createElement('div');
 el.className = 'toast-item';
 el.innerHTML = `<span>${type === 'ok' ? '✓' : '⚠️'}</span><span>${esc(msg)}</span>`;
 cont.appendChild(el);
 setTimeout(() => el.remove(), 3200);
}

let lastFocus = null;
function modal({ title='', body='', actions=[], cls='', onClose=null, wide=false }){
 closeModal(true);
 lastFocus = document.activeElement;
 const container = document.getElementById('modalContainer');
 const el = document.createElement('div');
 el.className = `modal-overlay ${cls}`;
 el.setAttribute('role', 'presentation');
 el.innerHTML = `
  <div class="modal-box ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" ${title ? `aria-label="${esc(title).replace(/<[^>]*>/g, '')}"` : ''}>
   ${title ? `
    <div class="modal-head">
     <h3>${title}</h3>
     <button class="btn ghost sm" data-close aria-label="بستن" style="min-width:36px;padding:0;font-size:1.1rem;line-height:1">✕</button>
    </div>` : `
    <div style="text-align:left;margin-bottom:8px">
     <button class="btn ghost sm" data-close aria-label="بستن" style="min-width:36px;padding:0;font-size:1.1rem;line-height:1">✕</button>
    </div>`}
   <div class="modal-body" style="line-height:1.6">${body}</div>
   ${actions.length ? `
    <div class="modal-foot">
     ${actions.map((a, i) => `<button class="btn ${a.cls || 'ghost'}" data-mact="${i}" ${a.disabled ? 'disabled' : ''}>${a.t}</button>`).join('')}
    </div>` : ''}
  </div>
 `;
 container.appendChild(el);
 document.body.style.overflow = 'hidden';
 el._onClose = onClose;
 el.addEventListener('click', e => {
  if(e.target === el || e.target.closest('[data-close]')) return closeModal();
  const b = e.target.closest('[data-mact]');
  if(b){
   const a = actions[+b.dataset.mact];
   if(a.close) closeModal();
   if(a.fn) a.fn(b);
  }
 });
 requestAnimationFrame(() => {
  el.classList.add('in');
  const f = el.querySelector('.modal-foot .btn:not([disabled]), .modal-body button, .modal-body input') || el.querySelector('[data-close]');
  f?.focus({ preventScroll: true });
 });
 return el;
}

function closeModal(silent = false){
 const el = document.querySelector('.modal-overlay');
 if(!el) return;
 const cb = el._onClose;
 el.remove();
 document.body.style.overflow = '';
 if(!silent && lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
 if(!silent && cb) cb();
}

document.addEventListener('keydown', e => {
 const ov = document.querySelector('.modal-overlay');
 if(!ov) return;
 if(e.key === 'Escape'){ closeModal(); return; }
 if(e.key === 'Tab'){
  const f = [...ov.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="file"]), select, textarea, a[href]')];
  if(!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if(!ov.contains(document.activeElement)){ e.preventDefault(); first.focus(); }
  else if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
  else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
 }
});

/* Store Helpers */
function getStore(sid){ return BUSINESSES.find(b => b.id === sid) || BUSINESSES[0]; }
function getSubState(sid){
 const M = appState.menuSubscription;
 const active = M.periods.find(p => p.sid === sid && p.start <= now() && p.end > now());
 const upcoming = M.periods.filter(p => p.sid === sid && p.start > now()).sort((a,b) => a.start - b.start);
 const invoices = (M.invoices || []).filter(i => i.sid === sid).sort((a,b) => (b.created || 0) - (a.created || 0));
 const curPlan = active ? PLANS.find(p => p.id === active.plan) : null;
 return { active, upcoming, invoices, curPlan };
}

/* ---------- Pure JS QR Encoder (Reed-Solomon Math) ---------- */
function qrPngExport(text, filename = "menu-qr.png", color = "#14202B"){
 try { downloadQrPng(text, filename, color); }
 catch(e){ toast("ساخت تصویر QR ممکن نشد؛ دوباره تلاش کنید.", "warn"); }
}

function getAppBase(){
 /* Absolute URL of the customer-facing index.html (QR codes must never contain a relative path). */
 let href = location.href;
 const embedded = window.parent && window.parent !== window;
 if(embedded){
  try { href = window.parent.location.href; }
  catch(e){ if(document.referrer) href = document.referrer; }
 }
 try {
  const u = new URL(href);
  if(!/^(https?|file):$/.test(u.protocol)) return 'index.html';
  u.search = ''; u.hash = '';
  if(!embedded) u.pathname = u.pathname.replace(/[^\/]*$/, 'index.html');
  return u.href;
 } catch(e){ return 'index.html'; }
}
function getMenuUrl(sid){ return getAppBase() + '#menu/' + encodeURIComponent(sid); }
function getClubUrl(sid){ return getAppBase() + '#club?sid=' + encodeURIComponent(sid); }

/* ---------- Rendering Views ---------- */

function renderHeaderStoreOptions(){
 const sel = document.getElementById('storeSelect');
 if(!sel) return;
 sel.innerHTML = BUSINESSES.map(b => `<option value="${b.id}" ${b.id === currentSid ? 'selected' : ''}>${esc(b.name)} (${esc(b.cat)})</option>`).join('');
 sel.value = currentSid;
}

function renderTab(tab = currentTab){
 const { active } = getSubState(currentSid);
 document.querySelectorAll('.tab-btn').forEach(b => {
  const isLocked = !active && b.dataset.tab !== 'plan';
  b.classList.toggle('locked', isLocked);
  b.setAttribute('aria-disabled', isLocked ? 'true' : 'false');
  b.setAttribute('role', 'tab');
  b.title = isLocked ? 'برای استفاده از این بخش، ابتدا اشتراک منوی دیجیتال را فعال کنید.' : '';
 });

 if(!active && tab !== 'plan'){
  tab = 'plan';
  toast('برای استفاده از پنل مدیریت، لطفاً یکی از پلن‌های اشتراک را فعال کنید.', 'warn');
 }

 currentTab = tab;
 document.querySelectorAll('.tab-btn').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
 const cont = document.getElementById('mainTabContainer');

 if(tab === 'plan') renderPlanTab(cont);
 else if(tab === 'products') renderProductsTab(cont);
 else if(tab === 'theme') renderThemeTab(cont);
 else if(tab === 'qr') renderQrTab(cont);
 else if(tab === 'club') renderClubTab(cont);
}

/* 1. Subscription & Invoices View */
function renderPlanTab(container){
 const store = getStore(currentSid);
 const { active, upcoming, invoices, curPlan } = getSubState(currentSid);

 const gatingHtml = !active ? `
  <div class="sub-gating-banner">
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
   <div>
    <strong>دسترسی به پنل مدیریت فعلاً غیرفعال است:</strong>
    این کسب‌وکار اشتراک فعال منوی دیجیتال ندارد. برای دسترسی به مدیریت محصولات، قالب منو، کد QR و باشگاه مشتریان، یکی از پلن‌های ۳۰روزهٔ زیر را انتخاب و فعال کنید.
   </div>
  </div>` : '';

 container.innerHTML = gatingHtml + `
  <div class="sub-status-box">
   <div class="sub-icon">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
   </div>
   <div class="sub-details">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
     <h3>${curPlan ? `پلن ${esc(curPlan.name)}` : 'اشتراک فعال یافت نشد'}</h3>
     <span class="pill ${active ? 'active' : ''}">${active ? '✓ اشتراک فعال است' : 'غیرفعال'}</span>
    </div>
    <p>
     ${active
       ? `اعتبار اشتراک فعلی شما تا <b>${new Date(active.end).toLocaleDateString('fa-IR')}</b> است (بدون تمدید اجباری).`
       : 'با فعال‌کردن یکی از پلن‌های زیر، منوی دیجیتال، لینک اختصاصی و کد QR فوراً در دسترس مشتری‌ها قرار می‌گیرد.'}
    </p>
    ${upcoming.length ? `<div style="margin-top:10px;font-size:.84rem;color:var(--teal-ink);font-weight:800">
      دورهٔ بعدی رزرو شده در صف: پلن ${PLANS.find(p=>p.id===upcoming[0].plan)?.name||upcoming[0].plan} از ${new Date(upcoming[0].start).toLocaleDateString('fa-IR')} تا ${new Date(upcoming[0].end).toLocaleDateString('fa-IR')}
    </div>` : ''}
   </div>
   <div>
    <button class="btn gold sm" id="quickRenewBtn">انتخاب یا تمدید پلن</button>
   </div>
  </div>

  <div class="card">
   <div class="card-header">
    <div>
     <h2 class="card-title">پلن‌های اشتراک ۳۰ روزه منوی دیجیتال</h2>
     <p class="card-subtitle">هر دوره ۳۰ روز است و تمدید خودکار ندارد. اگر اشتراک فعالی داشته باشید، دورهٔ بعدی به‌صورت خودکار در صف قرار می‌گیرد.</p>
    </div>
   </div>
   <div class="plans-grid">
    ${PLANS.map(plan => {
      const isCur = active && active.plan === plan.id;
      return `
      <div class="plan-card ${plan.pop ? 'recommended' : ''}">
       ${plan.pop ? `<span class="plan-ribbon">پیشنهاد ما</span>` : ''}
       <h3 class="plan-name">پلن ${esc(plan.name)}</h3>
       <p class="plan-desc">${esc(plan.desc)}</p>
       <div class="plan-price">
        <b>${fa(plan.price)}</b>
        <small>تومان / ۳۰ روز</small>
       </div>
       <button class="btn ${plan.pop ? 'teal' : 'ghost'} wide" type="button" data-admin-act="choosePlan" data-id="${plan.id}">
        ${isCur ? 'تمدید برای دوره بعدی' : `انتخاب پلن ${plan.name}`}
       </button>
       <ul class="plan-features">
        ${plan.feats.map(([feat, inc]) => `
         <li class="${inc ? 'inc' : 'exc'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${inc ? '<path d="M20 6L9 17l-5-5"/>' : '<path d="M18 6L6 18M6 6l12 12"/>'}</svg>
          <span>${esc(feat)}</span>
         </li>
        `).join('')}
       </ul>
      </div>`;
    }).join('')}
   </div>
  </div>

  <div class="card">
   <div class="card-header">
    <div>
     <h2 class="card-title">صورتحساب‌ها و سوابق پرداخت</h2>
     <p class="card-subtitle">صورتحساب‌های ${esc(store.name)}؛ امکان پرداخت آزمایشی و فعال‌سازی فوری.</p>
    </div>
   </div>
   <div class="table-responsive">
    <table class="data-table">
     <thead>
      <tr>
       <th>شناسه صورتحساب</th>
       <th>عنوان و پلن</th>
       <th>مبلغ (تومان)</th>
       <th>تاریخ صدور</th>
       <th>وضعیت</th>
       <th>عملیات</th>
      </tr>
     </thead>
     <tbody>
      ${invoices.length === 0
        ? `<tr><td colspan="6" style="text-align:center;padding:28px;color:var(--muted)">هنوز هیچ صورتحسابی برای این کسب‌وکار ثبت نشده است.</td></tr>`
        : invoices.map(inv => `
        <tr>
         <td data-th="شناسه صورتحساب"><code>${esc(inv.id)}</code></td>
         <td data-th="عنوان و پلن"><b>${esc(inv.title)}</b></td>
         <td data-th="مبلغ (تومان)"><b>${fa(inv.amount)} تومان</b></td>
         <td data-th="تاریخ صدور">${new Date(inv.created || now()).toLocaleDateString('fa-IR')}</td>
         <td data-th="وضعیت">
          ${inv.paid
            ? `<span class="pill active">✓ پرداخت آزمایشی ثبت شد</span>`
            : inv.canceled
            ? `<span class="pill danger">لغو شده</span>`
            : `<span class="pill gold">در انتظار پرداخت</span>`}
         </td>
         <td data-th="عملیات">
          ${!inv.paid && !inv.canceled ? `
           <div style="display:flex;gap:6px">
            <button class="btn teal sm" type="button" data-admin-act="payInvoiceSim" data-id="${inv.id}">پرداخت آزمایشی</button>
            <button class="btn danger sm" type="button" data-admin-act="cancelInvoice" data-id="${inv.id}">لغو</button>
           </div>
          ` : `<small class="muted">—</small>`}
         </td>
        </tr>
      `).join('')}
     </tbody>
    </table>
   </div>
  </div>
 `;

 document.getElementById('quickRenewBtn')?.addEventListener('click', () => {
  document.querySelector('.plans-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
 });
}

function choosePlan(planId){
 const plan = PLANS.find(p => p.id === planId);
 if(!plan) return;
 const store = getStore(currentSid);
 const M = appState.menuSubscription;

 if(M.invoices.some(i => i.sid === currentSid && !i.paid && !i.canceled)){
  return toast('یک صورتحساب پرداخت‌نشده دارید؛ ابتدا آن را پرداخت یا لغو کنید.', 'warn');
 }

 modal({
  title: `انتخاب اشتراک منوی ${esc(plan.name)}`,
  body: `
   <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
    <div style="font-size:1.8rem">📋</div>
    <div>
     <div style="font-size:1.05rem;font-weight:900">پلن ${esc(plan.name)} · ۳۰ روزه</div>
     <div style="color:var(--teal-ink);font-weight:800">${fa(plan.price)} تومان / دوره ۳۰ روزه</div>
    </div>
   </div>
   <p style="margin:0 0 10px;color:var(--text);font-size:.9rem;line-height:1.6">
    این اشتراک برای منوی دیجیتال و کد QR فروشگاه <b>${esc(store.name)}</b> صادر می‌شود. تمدید خودکار اجباری ندارد و در صورت داشتن دوره فعال، دوره جدید به صف اضافه می‌شود.
   </p>
   <div style="background:var(--surface2);padding:10px 14px;border-radius:12px;border:1px solid var(--line);font-size:.82rem;color:var(--muted)">
    ℹ️ این فرایند در نسخهٔ نمایشی شبیه‌سازی می‌شود و تراکنش واقعی انجام نمی‌شود. پس از صدور صورتحساب، پرداخت آزمایشی را تأیید کنید تا اشتراک منو فعال شود.
   </div>
  `,
  actions: [
   { t: 'انصراف', cls: 'ghost', close: true },
   {
    t: 'صدور و ثبت صورتحساب',
    cls: 'teal',
    close: true,
    fn: () => {
     if(M.invoices.some(i => i.sid === currentSid && !i.paid && !i.canceled)) return;
     let newId;
     do { newId = 'INV-M' + Math.floor(100000 + Math.random() * 900000); } while(M.invoices.some(i => i.id === newId));
     const inv = {
      id: newId,
      sid: currentSid,
      title: `اشتراک ۳۰ روزه منوی دیجیتال · پلن ${plan.name}`,
      plan: plan.id,
      amount: plan.price,
      days: 30,
      paid: false,
      created: now()
     };
     M.invoices.push(inv);
     saveState();
     toast(`صورتحساب پلن ${plan.name} صادر شد؛ حالا می‌توانید پرداخت آزمایشی را انجام دهید.`);
     renderTab('plan');
    }
   }
  ]
 });
}

function payInvoiceSim(invId){
 const M = appState.menuSubscription;
 const inv = M.invoices.find(i => i.id === invId);
 if(!inv || inv.paid || inv.canceled) return;
 const plan = PLANS.find(p => p.id === inv.plan) || { name: inv.plan, price: inv.amount };
 const sid = inv.sid;
 const activePeriods = M.periods.filter(p => p.sid === sid && p.end > now());
 const maxEnd = activePeriods.length ? Math.max(...activePeriods.map(p => p.end)) : 0;
 const start = Math.max(now(), maxEnd);
 const end = start + (inv.days || 30) * 864e5;
 const isQueued = maxEnd > now();

 modal({
  title: 'تأیید پرداخت آزمایشی اشتراک',
  body: `
   <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
    <div style="font-size:1.8rem">💳</div>
    <div>
     <div style="font-size:1.05rem;font-weight:900">${esc(inv.title)}</div>
     <div style="color:var(--teal-ink);font-weight:800">مبلغ قابل پرداخت: ${fa(inv.amount)} تومان</div>
    </div>
   </div>
   <div style="background:var(--surface2);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin-bottom:12px;font-size:.88rem">
    <div style="display:flex;justify-content:space-between;margin-bottom:6px">
     <span class="muted">تاریخ شروع اعتبار:</span>
     <b>${new Date(start).toLocaleDateString('fa-IR')}</b>
    </div>
    <div style="display:flex;justify-content:space-between;margin-bottom:6px">
     <span class="muted">تاریخ پایان اعتبار:</span>
     <b>${new Date(end).toLocaleDateString('fa-IR')}</b>
    </div>
    <div style="display:flex;justify-content:space-between">
     <span class="muted">وضعیت دوره:</span>
     <b>${isQueued ? 'رزرو در صف (پس از دوره فعلی)' : 'فعال‌سازی فوری از امروز'}</b>
    </div>
   </div>
   <p style="margin:0;font-size:.82rem;color:var(--muted);line-height:1.5">
    💡 این پرداخت به‌صورت شبیه‌سازی است و تراکنش بانکی واقعی انجام نمی‌شود. بعد از تأیید، دورهٔ اشتراک منو ثبت می‌شود.
   </p>
  `,
  actions: [
   { t: 'انصراف', cls: 'ghost', close: true },
   {
    t: 'تأیید پرداخت آزمایشی',
    cls: 'teal',
    close: true,
    fn: () => {
     if(inv.paid || inv.canceled) return;
     inv.paid = true;
     inv.paidAt = now();
     inv.start = start;
     inv.end = end;
     M.periods.push({
      sid,
      plan: inv.plan,
      start,
      end,
      invoice: inv.id
     });
     saveState();
     toast('پرداخت آزمایشی ثبت شد و اشتراک منوی دیجیتال فعال شد.');
     renderTab('plan');
    }
   }
  ]
 });
}

function cancelInvoice(invId){
 const M = appState.menuSubscription;
 const inv = M.invoices.find(i => i.id === invId);
 if(!inv || inv.paid || inv.canceled) return;

 modal({
  title: 'لغو صورتحساب منوی دیجیتال',
  body: `
   <p style="margin:0 0 10px;font-size:.92rem;line-height:1.6">
    آیا از لغو صورتحساب <b>«${esc(inv.title)}»</b> به مبلغ <b>${fa(inv.amount)} تومان</b> اطمینان دارید؟
   </p>
   <p style="margin:0;font-size:.82rem;color:var(--muted)">
    صورتحساب پرداخت‌نشده لغو خواهد شد و دوره‌های فعال قبلی تغییری نخواهند کرد.
   </p>
  `,
  actions: [
   { t: 'انصراف', cls: 'ghost', close: true },
   {
    t: 'لغو صورتحساب',
    cls: 'danger',
    close: true,
    fn: () => {
     if(inv.paid) return;
     inv.canceled = true;
     inv.canceledAt = now();
     saveState();
     toast('صورتحساب لغو شد.');
     renderTab('plan');
    }
   }
  ]
 });
}

/* 2. Products Catalog View */
let productSearchQuery = '';
let productCategoryFilter = 'all';

function productLimit(){
 const { curPlan } = getSubState(currentSid);
 return curPlan && curPlan.id === 'basic' ? 80 : Infinity;
}

function moveProduct(pid, dir){
 const prods = appState.menuProducts[currentSid] || [];
 const idx = prods.findIndex(x => x.id === pid);
 if(idx === -1) return;
 const sec = prods[idx].sec || 'عمومی';
 let t = idx + dir;
 while(t >= 0 && t < prods.length && (prods[t].sec || 'عمومی') !== sec) t += dir;
 if(t < 0 || t >= prods.length) return toast('این محصول در دستهٔ خودش جای بالاتر یا پایین‌تری ندارد.', 'warn');
 const temp = prods[idx];
 prods[idx] = prods[t];
 prods[t] = temp;
 saveState();
 renderProductsTab(document.getElementById('mainTabContainer'));
}

function openCategoryModal(){
 const prods = appState.menuProducts[currentSid] || [];
 const getCategories = () => {
  const cats = [];
  prods.forEach(p => {
   const s = p.sec || 'عمومی';
   if(!cats.includes(s)) cats.push(s);
  });
  return cats;
 };

 const renderCatList = () => {
  const cats = getCategories();
  return cats.map((cat, i) => {
   const count = prods.filter(p => (p.sec || 'عمومی') === cat).length;
   return `
    <div class="cat-row" style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:var(--surface2);border:1px solid var(--line);border-radius:12px;gap:8px">
     <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">
      <span class="pill" style="flex:none">${fa(count)} محصول</span>
      <b style="font-size:.92rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(cat)}</b>
     </div>
     <div class="cat-actions" style="display:flex;gap:4px;flex:none">
      <button class="btn ghost sm" data-cat-up="${i}" ${i === 0 ? 'disabled' : ''} title="انتقال به بالا">▲</button>
      <button class="btn ghost sm" data-cat-down="${i}" ${i === cats.length - 1 ? 'disabled' : ''} title="انتقال به پایین">▼</button>
      <button class="btn ghost sm" data-cat-rename="${esc(cat)}" title="تغییر نام">ویرایش</button>
      <button class="btn danger sm" data-cat-del="${esc(cat)}" title="حذف دسته">✕</button>
     </div>
    </div>
   `;
  }).join('') || '<div style="text-align:center;color:var(--muted);padding:14px">هنوز دسته‌ای برای محصولات ثبت نشده است.</div>';
 };

 const m = modal({
  title: 'مدیریت دسته‌های منو',
  wide: true,
  body: `
   <div style="margin-bottom:16px">
    <div class="cat-input-row" style="display:flex;gap:8px;margin-bottom:12px">
     <input type="text" class="form-control" id="newCatInp" placeholder="نام دستهٔ جدید؛ مثلاً نوشیدنی گرم یا دسر" style="flex:1">
     <button class="btn teal" id="addCatBtn">افزودن دسته</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto" id="catItemsWrap">
     ${renderCatList()}
    </div>
   </div>
  `,
  actions: [
   { t: 'بستن', cls: 'ghost', close: true }
  ]
 });

 const refresh = () => {
  const wrap = m.querySelector('#catItemsWrap');
  if(wrap) wrap.innerHTML = renderCatList();
  bindEvents();
  renderProductsTab(document.getElementById('mainTabContainer'));
 };

 const bindEvents = () => {
  m.querySelectorAll('[data-cat-rename]').forEach(b => {
   b.onclick = () => {
    const oldName = b.dataset.catRename;
    const newName = prompt(`نام جدید برای دسته «${oldName}»:`, oldName);
    if(newName && newName.trim() && newName.trim() !== oldName){
     const trimmed = newName.trim();
     prods.forEach(p => {
      if((p.sec || 'عمومی') === oldName) p.sec = trimmed;
     });
     saveState();
     toast(`نام دستهٔ «${oldName}» به «${trimmed}» تغییر کرد.`);
     refresh();
    }
   };
  });

  m.querySelectorAll('[data-cat-del]').forEach(b => {
   b.onclick = () => {
    const cat = b.dataset.catDel;
    const count = prods.filter(p => (p.sec || 'عمومی') === cat).length;
    if(confirm(`دستهٔ «${cat}» حذف شود؟ ${count > 0 ? `(${count} محصول به دستهٔ عمومی منتقل می‌شود)` : ''}`)){
     prods.forEach(p => {
      if((p.sec || 'عمومی') === cat) p.sec = 'عمومی';
     });
     saveState();
     toast(`دستهٔ منو «${cat}» حذف شد.`);
     refresh();
    }
   };
  });

  m.querySelectorAll('[data-cat-up]').forEach(b => {
   b.onclick = () => {
    const idx = +b.dataset.catUp;
    const cats = getCategories();
    if(idx <= 0) return;
    const prevCat = cats[idx - 1];
    const thisCat = cats[idx];
    cats[idx - 1] = thisCat;
    cats[idx] = prevCat;
    const ordered = [];
    cats.forEach(c => {
     prods.filter(p => (p.sec || 'عمومی') === c).forEach(p => ordered.push(p));
    });
    prods.splice(0, prods.length, ...ordered);
    saveState();
    refresh();
   };
  });

  m.querySelectorAll('[data-cat-down]').forEach(b => {
   b.onclick = () => {
    const idx = +b.dataset.catDown;
    const cats = getCategories();
    if(idx >= cats.length - 1) return;
    const nextCat = cats[idx + 1];
    const thisCat = cats[idx];
    cats[idx + 1] = thisCat;
    cats[idx] = nextCat;
    const ordered = [];
    cats.forEach(c => {
     prods.filter(p => (p.sec || 'عمومی') === c).forEach(p => ordered.push(p));
    });
    prods.splice(0, prods.length, ...ordered);
    saveState();
    refresh();
   };
  });
 };

 m.querySelector('#addCatBtn')?.addEventListener('click', () => {
  const inp = m.querySelector('#newCatInp');
  const val = inp?.value.trim();
  if(!val) return toast('نام دسته را وارد کنید.', 'warn');
  const cats = getCategories();
  if(cats.includes(val)) return toast('این دسته از قبل وجود دارد.', 'warn');
  if(prods.length >= productLimit()) return toast('در پلن پایه حداکثر ۸۰ محصول می‌توانید ثبت کنید. برای افزودن محصول بیشتر، پلن را ارتقا دهید.', 'warn');
  prods.push({
   id: 'p_' + currentSid + '_' + Date.now().toString(36),
   title: 'محصول جدید ' + val,
   price: 50000,
   sec: val,
   desc: '',
   avail: 1
  });
  saveState();
  inp.value = '';
  toast(`دستهٔ «${val}» ایجاد شد.`);
  refresh();
 });

 bindEvents();
}

function renderProductsTab(container){
 const store = getStore(currentSid);
 const prods = appState.menuProducts[currentSid] || [];
 const sections = ['all', ...new Set(prods.map(p => p.sec).filter(Boolean))];
 if(!sections.includes(productCategoryFilter)) productCategoryFilter = 'all';

 const filtered = prods.filter(p => {
  const matchCat = productCategoryFilter === 'all' || p.sec === productCategoryFilter;
  const q = productSearchQuery.trim().toLowerCase();
  const matchQ = !q || p.title.toLowerCase().includes(q) || (p.desc && p.desc.toLowerCase().includes(q));
  return matchCat && matchQ;
 });

 container.innerHTML = `
  <div class="card">
   <div class="card-header">
    <div>
     <h2 class="card-title">محصولات منو (${fa(prods.length)} محصول)</h2>
     <p class="card-subtitle">قیمت و موجودی را به‌روز کنید؛ محصولات را هم مرتب یا ویرایش کنید.</p>
    </div>
    <div style="display:flex;gap:8px">
     <button class="btn ghost" id="manageCatsBtn">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h7"/></svg>
      مدیریت دسته‌ها
     </button>
     <button class="btn teal" id="addNewProdBtn">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
      افزودن محصول جدید
     </button>
    </div>
   </div>

   <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap">
    <div style="flex:1;min-width:240px">
     <input type="search" class="form-control" id="prodSearchInp" aria-label="جستجوی محصول" placeholder="جستجو در نام و توضیحات محصول…" value="${esc(productSearchQuery)}">
    </div>
    <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px" id="prodCatChips">
     ${sections.map(s => `
      <button class="btn sm ${productCategoryFilter === s ? 'teal' : 'ghost'}" data-cat="${esc(s)}">
       ${s === 'all' ? 'همه دسته‌ها' : esc(s)}
      </button>
     `).join('')}
    </div>
   </div>

   <div class="table-responsive">
    <table class="data-table">
     <thead>
      <tr>
       <th>تصویر</th>
       <th>نام و مشخصات</th>
       <th>دسته منو</th>
       <th>قیمت (تومان)</th>
       <th>موجود</th>
       <th>ترتیب</th>
       <th>عملیات</th>
      </tr>
     </thead>
     <tbody>
      ${filtered.length === 0
        ? `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">محصولی با این عبارت پیدا نشد.</td></tr>`
        : filtered.map((item, idx) => `
        <tr class="${item.avail === 0 ? 'na' : ''}">
         <td data-th="تصویر" class="td-thumb">
          <div class="prod-thumb">
           <img ${imgAttrs(item.img || 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2394a3b8%22 stroke-width=%222%22><path d=%22M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z%22/></svg>',{cssWidth:56})} alt="">
          </div>
         </td>
         <td data-th="نام و مشخصات" class="td-main">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
           <b>${esc(item.title)}</b>
           ${item.pop ? `<span class="pill gold" style="font-size:.68rem">محبوب</span>` : ''}
          </div>
          <small class="muted" style="display:block;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(item.desc || '')}</small>
         </td>
         <td data-th="دسته منو"><span class="pill">${esc(item.sec || 'عمومی')}</span></td>
         <td data-th="قیمت (تومان)">
          <input class="price-input" type="text" inputmode="numeric" aria-label="قیمت ${esc(item.title)}" value="${fa(item.price)}" data-pid="${item.id}" title="قیمت را تغییر دهید و Enter بزنید یا بیرون از کادر کلیک کنید.">
         </td>
         <td data-th="موجود">
          <label class="switch" title="تغییر وضعیت موجودی محصول">
           <input type="checkbox" ${item.avail !== 0 ? 'checked' : ''} data-avail-pid="${item.id}" aria-label="موجودی ${esc(item.title)}">
           <span class="slider"></span>
          </label>
         </td>
         <td data-th="ترتیب">
          <div style="display:flex;gap:4px">
           <button class="btn ghost sm" type="button" data-admin-act="moveProduct" data-id="${item.id}" data-dir="-1" title="انتقال به بالا" aria-label="انتقال ${esc(item.title)} به بالا" style="padding:4px 8px">▲</button>
           <button class="btn ghost sm" type="button" data-admin-act="moveProduct" data-id="${item.id}" data-dir="1" title="انتقال به پایین" aria-label="انتقال ${esc(item.title)} به پایین" style="padding:4px 8px">▼</button>
          </div>
         </td>
         <td data-th="عملیات" class="td-actions">
          <div style="display:flex;gap:6px">
           <button class="btn ghost sm" type="button" data-admin-act="openProductModal" data-id="${item.id}" title="ویرایش">ویرایش</button>
           <button class="btn danger sm" type="button" data-admin-act="deleteProduct" data-id="${item.id}" title="حذف">حذف</button>
          </div>
         </td>
        </tr>
      `).join('')}
     </tbody>
    </table>
   </div>
  </div>
 `;

 document.getElementById('addNewProdBtn')?.addEventListener('click', () => openProductModal());
 document.getElementById('manageCatsBtn')?.addEventListener('click', () => openCategoryModal());
 document.getElementById('prodSearchInp')?.addEventListener('input', e => {
  const caret = e.target.selectionStart;
  productSearchQuery = e.target.value;
  renderProductsTab(container);
  const ni = document.getElementById('prodSearchInp');
  if(ni){ ni.focus(); try { ni.setSelectionRange(caret, caret); } catch(_){} }
 });
 document.querySelectorAll('#prodCatChips button').forEach(b => {
  b.addEventListener('click', () => {
   productCategoryFilter = b.dataset.cat;
   renderProductsTab(container);
  });
 });
 document.querySelectorAll('.price-input').forEach(inp => {
  inp.addEventListener('blur', () => {
   const val = parseNum(inp.value);
   const prods = appState.menuProducts[currentSid];
   const p = prods.find(x => x.id === inp.dataset.pid);
   if(!p) return;
   if(val > 0){
    if(p.price !== val){
     p.price = val;
     saveState();
     toast('قیمت محصول به‌روز شد.');
    }
   } else {
    toast('قیمت واردشده معتبر نیست؛ قیمت قبلی تغییر نکرد.', 'warn');
   }
   inp.value = fa(p.price);
   markFieldClean(inp);
  });
  inp.addEventListener('keydown', e => { if(e.key === 'Enter') inp.blur(); });
 });
 document.querySelectorAll('[data-avail-pid]').forEach(chk => {
  chk.addEventListener('change', () => {
   const prods = appState.menuProducts[currentSid];
   const p = prods.find(x => x.id === chk.dataset.availPid);
   if(p){
    p.avail = chk.checked ? 1 : 0;
    saveState();
    toast(p.avail ? 'محصول موجود شد.' : 'محصول ناموجود شد.');
    renderProductsTab(container);
   }
  });
 });
}

function openProductModal(pid = null){
 const prods = appState.menuProducts[currentSid] || [];
 const p = pid ? prods.find(x => x.id === pid) : null;
 const sections = [...new Set(prods.map(x => x.sec).filter(Boolean))];
 let photoData = p?.img || '';

 const m = modal({
  title: p ? 'ویرایش محصول' : 'افزودن محصول جدید',
  wide: false,
  body: `
   <form id="pForm" data-prevent-submit>
    <div style="display:flex;gap:16px;align-items:center;margin-bottom:16px">
     <div class="prod-thumb" style="width:72px;height:72px;border-radius:16px;border:1px solid var(--line);overflow:hidden;flex:none">
      <img id="pPreviewImg" ${imgAttrs(photoData || 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2394a3b8%22 stroke-width=%222%22><path d=%22M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z%22/></svg>',{cssWidth:72,eager:true})} style="width:100%;height:100%;object-fit:cover" alt="">
     </div>
     <div>
      <label class="btn ghost sm" style="cursor:pointer">
       انتخاب تصویر محصول
       <input type="file" id="pImgInput" accept="image/*" style="display:none">
      </label>
      <small class="muted" style="display:block;margin-top:4px">عکس به‌صورت خودکار به ۶۴۰ پیکسل فشرده می‌شود</small>
     </div>
    </div>

    <div class="form-group">
     <label for="pTitle">نام محصول *</label>
     <input type="text" class="form-control" id="pTitle" value="${esc(p?.title || '')}" required placeholder="مثال: دبل اسپرسو">
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(130px, 1fr));gap:12px">
     <div class="form-group">
      <label for="pPrice">قیمت (تومان) *</label>
      <input type="number" class="form-control" id="pPrice" value="${p?.price || ''}" required placeholder="مثال: 65000">
     </div>
     <div class="form-group">
      <label for="pOld">قیمت قبل (تخفیف)</label>
      <input type="number" class="form-control" id="pOld" value="${p?.old || ''}" placeholder="اختیاری">
     </div>
    </div>

    <div class="form-group">
     <label for="pSec">دسته منو</label>
     <input type="text" class="form-control" id="pSec" list="secDatalist" value="${esc(p?.sec || (sections[0] || 'اصلی'))}" placeholder="انتخاب یا تایپ دسته جدید">
     <datalist id="secDatalist">
      ${sections.map(s => `<option value="${esc(s)}">`).join('')}
     </datalist>
    </div>

    <div class="form-group">
     <label for="pDesc">توضیحات و ترکیبات</label>
     <textarea class="form-control" id="pDesc" rows="3" placeholder="توضیح مواد اولیه، طعم یا جزئیات">${esc(p?.desc || '')}</textarea>
    </div>

    <div style="display:flex;align-items:center;gap:10px;margin-top:12px">
     <label class="switch">
      <input type="checkbox" id="pPop" aria-label="محصول ویژه و محبوب" ${p?.pop ? 'checked' : ''}>
      <span class="slider"></span>
     </label>
     <span style="font-size:.88rem;font-weight:800">علامت‌گذاری به عنوان محصول محبوب منو</span>
    </div>

    <div style="display:flex;align-items:center;gap:10px;margin-top:12px">
     <label class="switch">
      <input type="checkbox" id="pAvail" aria-label="محصول موجود است" ${p ? (p.avail !== 0 ? 'checked' : '') : 'checked'}>
      <span class="slider"></span>
     </label>
     <span style="font-size:.88rem;font-weight:800">این محصول موجود است و در منو نمایش داده می‌شود.</span>
    </div>
   </form>
  `,
  actions: [
   { t: 'انصراف', cls: 'ghost', close: true },
   {
    t: 'ذخیره محصول',
    cls: 'teal',
    close: false,
    fn: () => {
     const title = m.querySelector('#pTitle').value.trim();
     const price = parseInt(m.querySelector('#pPrice').value || '0', 10);
     const old = parseInt(m.querySelector('#pOld').value || '0', 10);
     const sec = m.querySelector('#pSec').value.trim() || 'عمومی';
     const desc = m.querySelector('#pDesc').value.trim();
     const avail = m.querySelector('#pAvail').checked ? 1 : 0;
     const pop = m.querySelector('#pPop').checked ? 1 : 0;

     if(!title) return toast('نام محصول الزامی است.', 'warn');
     if(!(price > 0)) return toast('قیمت باید بیشتر از صفر باشد.', 'warn');
     if(old > 0 && old <= price) return toast('«قیمت قبل» باید بیشتر از قیمت فعلی باشد.', 'warn');

     if(p){
      p.title = title;
      p.price = price;
      if(old > 0) p.old = old; else delete p.old;
      p.sec = sec;
      p.desc = desc;
      p.avail = avail;
      if(pop) p.pop = 1; else delete p.pop;
      if(photoData) p.img = photoData;
     } else {
      if(prods.length >= productLimit()) return toast('در پلن پایه حداکثر ۸۰ محصول می‌توانید ثبت کنید. برای افزودن محصول بیشتر، پلن را ارتقا دهید.', 'warn');
      prods.unshift({
       id: 'p_' + currentSid + '_' + Date.now().toString(36),
       title,
       price,
       ...(old > 0 ? { old } : {}),
       sec,
       desc,
       avail,
       ...(pop ? { pop: 1 } : {}),
       ...(photoData ? { img: photoData } : {})
      });
     }

     saveState();
     toast('محصول با موفقیت ذخیره شد.');
     closeModal();
     renderProductsTab(document.getElementById('mainTabContainer'));
    }
   }
  ]
 });

 const imgInp = m.querySelector('#pImgInput');
 imgInp?.addEventListener('change', () => {
  const file = imgInp.files?.[0];
  if(!file) return;
  if(!file.type.startsWith('image/')) return toast('لطفاً یک فایل تصویری انتخاب کنید.', 'warn');
  if(file.size > 15 * 1024 * 1024) return toast('حجم تصویر بیشتر از ۱۵ مگابایت است؛ لطفاً تصویر کم‌حجم‌تری انتخاب کنید.', 'warn');
  const reader = new FileReader();
  reader.onload = e => {
   const img = new Image();
   img.onload = () => {
    const canvas = document.createElement('canvas');
    const max = 640;
    let w = img.width, h = img.height;
    if(w > max || h > max){
     if(w > h){ h = Math.round(h * max / w); w = max; }
     else { w = Math.round(w * max / h); h = max; }
    }
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    photoData = canvas.toDataURL('image/jpeg', 0.82);
    const prev = m.querySelector('#pPreviewImg');
    if(prev) prev.src = photoData;
   };
   img.onerror = () => toast('خواندن این تصویر ممکن نشد؛ فایل دیگری را امتحان کنید.', 'warn');
   img.src = e.target.result;
  };
  reader.readAsDataURL(file);
 });
}

function deleteProduct(pid){
 const prods = appState.menuProducts[currentSid] || [];
 const p = prods.find(x => x.id === pid);
 if(!p) return;

 modal({
  title: 'حذف محصول از منو',
  body: `
   <p style="margin:0 0 10px;font-size:.92rem;line-height:1.6">
    محصول <b>«${esc(p.title)}»</b> از منوی دیجیتال حذف شود؟
   </p>
   <p style="margin:0;font-size:.82rem;color:var(--danger)">
    ⚠️ این عملیات قابل بازگشت نیست.
   </p>
  `,
  actions: [
   { t: 'انصراف', cls: 'ghost', close: true },
   {
    t: 'حذف محصول',
    cls: 'danger',
    close: true,
    fn: () => {
     const idx = prods.findIndex(x => x.id === pid);
     if(idx !== -1){
      prods.splice(idx, 1);
      saveState();
      toast('محصول از منو حذف شد.');
      renderProductsTab(document.getElementById('mainTabContainer'));
     }
    }
   }
  ]
 });
}

/* 3. Theme & Customization View */
function renderThemeTab(container){
 const store = getStore(currentSid);
 const cfg = appState.menuConfig[currentSid] || { tpl: 'modern', acc: '#0e9c93' };
 const prods = appState.menuProducts[currentSid] || [];
 const _place = PL[currentSid];
 const cover = _place?.img ? (A[_place.img] || _place.img) : A.p_bazaar;
 const pdesc = _place?.d || store.address || '';
 const accents = ['#0e9c93', '#1f5faf', '#d97706', '#dc2626', '#16a34a', '#7c3aed', '#1e293b'];

 container.innerHTML = `
  <div class="theme-grid">
   <div>
    <div class="card">
     <div class="card-header">
      <div>
       <h2 class="card-title">قالب منوی مشتریان</h2>
       <p class="card-subtitle">قالبی متناسب با حال‌وهوای کافه یا رستورانتان انتخاب کنید.</p>
      </div>
     </div>
     <div class="tpl-selector">
      <div class="tpl-card ${cfg.tpl === 'modern' ? 'on' : ''}" data-set-tpl="modern" role="button" tabindex="0" aria-pressed="${cfg.tpl === 'modern'}">
       <div class="tpl-preview-box" style="background:#fff;border:1px solid #e2e8f0">
        <i style="background:${cfg.acc};width:60%"></i>
        <i style="background:#e2e8f0;width:80%"></i>
        <i style="background:#e2e8f0;width:40%"></i>
       </div>
       <b>مدرن</b>
       <small class="muted" style="display:block;font-size:.76rem">روشن و مینیمال</small>
      </div>
      <div class="tpl-card ${cfg.tpl === 'classic' ? 'on' : ''}" data-set-tpl="classic" role="button" tabindex="0" aria-pressed="${cfg.tpl === 'classic'}">
       <div class="tpl-preview-box" style="background:#fdfbf7;border:1px solid #ebd9c5">
        <i style="background:#b45309;width:60%"></i>
        <i style="background:#ebd9c5;width:80%"></i>
        <i style="background:#ebd9c5;width:40%"></i>
       </div>
       <b>کلاسیک</b>
       <small class="muted" style="display:block;font-size:.76rem">کرمی و سنتی</small>
      </div>
      <div class="tpl-card ${cfg.tpl === 'dark' ? 'on' : ''}" data-set-tpl="dark" role="button" tabindex="0" aria-pressed="${cfg.tpl === 'dark'}">
       <div class="tpl-preview-box" style="background:#111827;border:1px solid #374151">
        <i style="background:${cfg.acc};width:60%"></i>
        <i style="background:#374151;width:80%"></i>
        <i style="background:#374151;width:40%"></i>
       </div>
       <b>تیره</b>
       <small class="muted" style="display:block;font-size:.76rem">تیره و چشم‌نواز</small>
      </div>
     </div>

     <label style="font-size:.88rem;font-weight:800;display:block">رنگ اصلی منو:</label>
     <div class="swatches-bar">
      ${accents.map(c => `
       <button class="color-swatch ${cfg.acc === c ? 'on' : ''}" style="background:${c}" data-set-acc="${c}" aria-label="رنگ ${c}" aria-pressed="${cfg.acc === c}"></button>
      `).join('')}
     </div>
    </div>

    <div class="card">
     <div class="card-header">
      <div>
       <h2 class="card-title">اطلاعات منو و راه‌های تماس</h2>
       <p class="card-subtitle">این اطلاعات در بالای منو به مشتری‌ها نمایش داده می‌شود.</p>
      </div>
     </div>
     <form id="storeInfoForm" data-prevent-submit>
      <div class="form-group">
       <label for="cfgPhone">شماره تماسی که مشتری‌ها می‌بینند</label>
       <input type="tel" inputmode="tel" class="form-control" id="cfgPhone" value="${esc(cfg.phone || store.phone)}">
      </div>
      <div class="form-group">
       <label for="cfgHours">ساعات کاری</label>
       <input type="text" class="form-control" id="cfgHours" value="${esc(cfg.hours || store.hours)}">
      </div>
      <div class="form-group">
       <label for="cfgAddress">نشانی دقیق</label>
       <input type="text" class="form-control" id="cfgAddress" value="${esc(cfg.address || store.address)}">
      </div>
      <button type="button" class="btn teal sm" id="saveStoreInfoBtn">ذخیره اطلاعات تماس</button>
     </form>
    </div>
   </div>

   <div>
    <div style="text-align:center;margin-bottom:8px">
     <b style="font-size:.9rem">پیش‌نمایش منو روی گوشی مشتری</b>
    </div>
    <div class="phone-preview">
     <div class="dm-view t-${cfg.tpl}" style="--acc:${cfg.acc};font-size:.82rem">
      <div class="dm-head-cover" style="height:100px">${cover ? `<img ${imgAttrs(cover,{cssWidth:380,eager:true})} alt="">` : ''}<div class="dm-head-shade"></div><div class="dm-head-info" style="bottom:6px;inset-inline:8px"><h1 style="font-size:1.05rem">${esc(store.name)}</h1><p style="font-size:.7rem">${esc(pdesc)}</p></div></div>
      <div class="dm-items" style="padding:8px;gap:6px;max-height:320px;overflow-y:auto">${prods.slice(0,4).map(item => `<div class="dm-item" style="padding:6px;gap:8px"><div class="dm-item-th" style="width:48px;height:48px">${(item.img || cover) ? `<img ${imgAttrs(item.img || cover,{cssWidth:48})} alt="">` : ''}</div><div class="dm-item-content"><h3 style="font-size:.85rem;margin:0">${esc(item.title)}</h3><div class="dm-item-foot" style="padding-top:2px"><span class="dm-item-price" style="font-size:.82rem">${fa(item.price)} ت</span><span class="pill" style="font-size:.65rem">${item.avail !== 0 ? 'موجود' : 'ناموجود'}</span></div></div></div>`).join('')}</div>
     </div>
    </div>
   </div>
  </div>
 `;

 document.querySelectorAll('[data-set-tpl]').forEach(el => {
  el.addEventListener('keydown', ev => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); el.click(); } });
  el.addEventListener('click', () => {
   cfg.tpl = el.dataset.setTpl;
   saveState();
   toast(`قالب منو به «${({ modern: 'مدرن', classic: 'کلاسیک', dark: 'تیره' })[cfg.tpl]}» تغییر یافت.`);
   renderThemeTab(container);
  });
 });

 document.querySelectorAll('[data-set-acc]').forEach(el => {
  el.addEventListener('click', () => {
   cfg.acc = el.dataset.setAcc;
   saveState();
   toast('رنگ سازمانی منو به‌روز شد.');
   renderThemeTab(container);
  });
 });

 document.getElementById('saveStoreInfoBtn')?.addEventListener('click', () => {
  cfg.phone = document.getElementById('cfgPhone').value.trim();
  cfg.hours = document.getElementById('cfgHours').value.trim();
  cfg.address = document.getElementById('cfgAddress').value.trim();
  saveState();
  toast('اطلاعات تماس کسب‌وکار ذخیره شد.');
  renderThemeTab(container);
 });
}

/* 4. QR Code & Table Stand View */
function renderQrTab(container){
 const store = getStore(currentSid);
 const cfg = appState.menuConfig[currentSid] || { tpl: 'modern', acc: '#0e9c93' };
 const accColor = cfg.acc || '#0e9c93';
 const menuUrl = getMenuUrl(currentSid);
 const svgCode = qrSvg(menuUrl, accColor);

 container.innerHTML = `
  <div class="card">
   <div class="card-header">
    <div>
     <h2 class="card-title">کد QR و استند اختصاصی منو</h2>
     <p class="card-subtitle">کد QR را دانلود کنید یا استند رومیزی را برای چاپ آماده کنید.</p>
    </div>
   </div>

   <div class="qr-box-wrap">
    <div>
     <div class="qr-stage" id="qrStageContainer">
      ${svgCode || '<span class="muted">ساخت QR ممکن نشد</span>'}
     </div>
    </div>
    <div>
     <h3 style="margin:0 0 8px;font-size:1.3rem">${esc(store.name)}</h3>
     <p style="margin:0 0 16px;color:var(--muted);font-size:.9rem;line-height:1.6">
      مشتری‌ها با اسکن کد، منوی تمام‌صفحهٔ شما را می‌بینند؛ برای دیدن منو نیازی به نصب برنامه ندارند.
     </p>

     <div style="background:var(--surface2);border:1px solid var(--line);border-radius:12px;padding:8px 12px;display:flex;align-items:center;gap:10px;margin-bottom:16px;direction:ltr">
      <code style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.82rem">${esc(menuUrl)}</code>
      <button class="btn ghost sm" id="copyUrlBtn">کپی لینک</button>
     </div>

     <div class="qr-actions-row" style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn teal" id="downloadPngBtn">
       <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
       دانلود PNG با کیفیت بالا
      </button>
      <button class="btn gold" id="printStandBtn">
       <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z"/></svg>
       چاپ استند QR
      </button>
      <a href="${esc(menuUrl)}" target="_blank" rel="noopener" class="btn ghost">
       <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/></svg>
       مشاهده مستقیم منو
      </a>
     </div>
    </div>
   </div>
  </div>
 `;

 document.getElementById('copyUrlBtn')?.addEventListener('click', () => {
  if(navigator.clipboard && navigator.clipboard.writeText){
   navigator.clipboard.writeText(menuUrl).then(() => toast('لینک منوی دیجیتال در کلیپ‌بورد کپی شد.')).catch(() => prompt('لینک منوی دیجیتال:', menuUrl));
  } else {
   prompt('لینک منوی دیجیتال:', menuUrl);
  }
 });

 document.getElementById('downloadPngBtn')?.addEventListener('click', () => {
  qrPngExport(menuUrl, `qr-${currentSid}.png`, accColor);
  toast('تصویر کد QR دانلود شد و آمادهٔ چاپ است.');
 });

 document.getElementById('printStandBtn')?.addEventListener('click', () => {
  const printWin = window.open('', '_blank');
  if(!printWin) return toast('لطفاً اجازه دهید پنجرهٔ چاپ در مرورگر باز شود.', 'warn');
  let fontCss = '';
  try { for(const sh of document.styleSheets) for(const r of sh.cssRules) if(r instanceof CSSFontFaceRule) fontCss += r.cssText + '\n'; } catch(_){}
  printWin.document.write(`
   <!doctype html>
   <html dir="rtl" lang="fa">
   <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>استند منوی دیجیتال ${esc(store.name)}</title>
    <style>
     ${fontCss}
     body { font-family: IsfahanSans, Tahoma, sans-serif; margin: 0; background: #f8f9fa; display: flex; flex-direction: column; align-items: center; min-height: 100vh; padding: 24px 16px; box-sizing: border-box; }
     .nav-bar { width: 100%; max-width: 9.6cm; display: flex; justify-content: space-between; gap: 10px; margin-bottom: 16px; }
     .nav-btn { background: #fff; border: 1.5px solid #cbd5e1; padding: 8px 14px; border-radius: 12px; font-family: inherit; font-weight: 800; font-size: 13px; cursor: pointer; color: #1e293b; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.04); transition: all .15s; }
     .nav-btn:hover { background: #f1f5f9; border-color: ${accColor}; color: ${accColor}; }
     .stand-card { width: 100%; max-width: 9.6cm; border: 3px solid ${accColor}; border-radius: 26px; padding: 36px 28px; text-align: center; background: #fff; box-shadow: 0 10px 30px rgba(0,0,0,0.06); box-sizing: border-box; }
     h1 { margin: 0 0 6px; font-size: 24px; color: #1e293b; font-family: IsfahanDisplay, IsfahanSans, Tahoma, sans-serif; font-weight: 900; }
     p { margin: 0 0 24px; color: #64748b; font-size: 13.5px; line-height: 1.6; }
     svg { width: 6.4cm; height: 6.4cm; max-width: 100%; margin: 0 auto 20px; display: block; }
     b { display: block; color: ${accColor}; font-size: 16px; margin-bottom: 4px; font-weight: 900; }
     small { display: block; color: #94a3b8; font-size: 11px; direction: ltr; word-break: break-all; }
     @media print {
      body { padding: 0; background: #fff; display: block; }
      .no-print { display: none !important; }
      .stand-card { box-shadow: none; border-color: #000; margin: 0 auto; page-break-inside: avoid; }
     }
    </style>
   </head>
   <body>
    <div class="nav-bar no-print">
     <button class="nav-btn" onclick="if(window.opener&&!window.opener.closed){window.opener.focus();window.close();}else{location.href='index.html#menu/${currentSid}';}">← بازگشت به صفحه قبل</button>
     <button class="nav-btn" onclick="if(window.opener&&!window.opener.closed){try{window.opener.focus();window.opener.location.hash='';if(window.opener.IsfahanApp)window.opener.IsfahanApp.go('home');}catch(e){}window.close();}else{location.href='index.html';}">بازگشت به خانه 🏠</button>
    </div>
    <div class="stand-card">
     <h1>${esc(store.name)}</h1>
     <p>برای دیدن منو و قیمت‌های به‌روز، کد را با دوربین گوشی اسکن کنید.</p>
     ${svgCode}
     <b>منوی دیجیتال شهر اصفهان</b>
     <small>${esc(menuUrl)}</small>
    </div>
    <script>(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(() => window.print(), 250));<\/script>
   </body>
   </html>
  `);
  printWin.document.close();
 });
}

/* 5. Jam Life Customer Club & In-Person Verification */
function validIban(raw){
 const s = String(raw || '').replace(/[\s-]/g, '').toUpperCase();
 if(!/^IR\d{24}$/.test(s)) return false;
 const n = s.slice(4) + '1827' + s.slice(2, 4);
 let rem = 0;
 for(const x of n) rem = (rem * 10 + Number(x)) % 97;
 return rem === 1;
}

function renderClubTab(container){
 const store = getStore(currentSid);
 const club = appState.customerClub = appState.customerClub || { since: Date.now(), version: 'JL-COOP-7.1', members: {}, acceptances: [], onboarding: {}, tokens: [], visits: [], customer: 'CUST-DEMO', trialDays: 14 };
 club.members = club.members || {};
 club.tokens = Array.isArray(club.tokens) ? club.tokens : [];
 club.visits = Array.isArray(club.visits) ? club.visits : [];
 club.acceptances = Array.isArray(club.acceptances) ? club.acceptances : [];
 club.onboarding = club.onboarding || {};

 const member = club.members[currentSid] = club.members[currentSid] || { perk: '' };
 const onboarding = club.onboarding[currentSid] = club.onboarding[currentSid] || { legalName: store.name || '', iban: '', mockVerified: true };
 const acceptance = club.acceptances.find(a => a.sid === currentSid && a.version === club.version);

 const visits = club.visits.filter(v => v.sid === currentSid);
 const storeTokens = club.tokens.filter(t => t.sid === currentSid);
 const openTokens = club.tokens.filter(t => (t.sid === currentSid || t.sid === 'global') && t.state === 'issued' && t.expires > now());
 const confirmed = storeTokens.filter(t => t.state === 'confirmed');
 const issued = openTokens;
 const users = [...new Set(confirmed.map(t => t.customer))];
 const returning = users.filter(u => confirmed.filter(t => t.customer === u).length > 1).length;

 const counterUrl = getClubUrl(currentSid);
 const counterSvg = qrSvg(counterUrl, '#14202B');

 container.innerHTML = `
  <div class="club-metrics-grid">
   <div class="club-metric-card">
    <span>بازدیدهای ثبت‌شده</span>
    <strong>${fa(visits.length)}</strong>
   </div>
   <div class="club-metric-card">
    <span>کدهای خرید معتبر</span>
    <strong>${fa(issued.length)}</strong>
   </div>
   <div class="club-metric-card">
    <span>خریدهای حضوری تأییدشده</span>
    <strong>${fa(confirmed.length)}</strong>
   </div>
   <div class="club-metric-card">
    <span>مشتریان بازگشتی</span>
    <strong>${fa(returning)}</strong>
   </div>
  </div>

  <div class="card" style="margin-bottom:24px">
   <div class="card-header">
    <div>
     <h2 class="card-title">تأیید خرید حضوری مشتری</h2>
     <p class="card-subtitle">کد یک‌بارمصرف مشتری (با پیشوند JL) را وارد کنید. برای تأیید خرید، ثبت مبلغ فاکتور لازم نیست و خرید حضوری هم کارمزد ندارد.</p>
    </div>
   </div>
   <form id="verifyTokenForm" style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
    <div style="flex:1;min-width:240px">
     <label for="tokenCodeInput" style="display:block;margin-bottom:6px;font-size:.85rem;font-weight:700">کد یک‌بارمصرف خرید (مثال: JL4A9B12)</label>
     <input type="text" id="tokenCodeInput" placeholder="JL..." style="width:100%;padding:10px 14px;border:1.5px solid var(--line);border-radius:var(--r);font-family:monospace;direction:ltr;font-size:1.1rem;text-transform:uppercase" required>
    </div>
    <button type="submit" class="btn primary" style="height:44px;padding:0 24px">
     <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
     تأیید و ثبت خرید
    </button>
   </form>
  </div>

  <div class="card" style="margin-bottom:24px">
   <div class="card-header">
    <div>
     <h2 class="card-title">کد QR باشگاه مشتریان برای کنار صندوق</h2>
     <p class="card-subtitle">این کد QR را چاپ کنید و کنار صندوق بگذارید تا مشتری‌ها با اسکن آن وارد باشگاه شوند و کد خریدشان را دریافت کنند.</p>
    </div>
   </div>
   <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;background:var(--surface2);padding:18px;border-radius:var(--r);border:1px dashed var(--line)">
    <div style="background:#fff;padding:10px;border-radius:14px;box-shadow:var(--sh1);display:inline-flex;flex-shrink:0;width:150px;height:150px;align-items:center;justify-content:center">
     ${counterSvg}
    </div>
    <div style="flex:1;min-width:220px">
     <div style="font-weight:800;font-size:.88rem;margin-bottom:6px">لینک صفحه اختصاصی فروشگاه در باشگاه:</div>
     <code style="display:block;padding:8px 12px;background:var(--surface);border:1px solid var(--line);border-radius:8px;font-family:monospace;direction:ltr;font-size:.82rem;margin-bottom:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(counterUrl)}</code>
     <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" class="btn secondary sm" id="copyCounterUrlBtn">
       <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
       کپی لینک مشتری
      </button>
      <a href="${esc(counterUrl)}" target="_blank" rel="noopener" class="btn ghost sm">
       <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/></svg>
       بازکردن صفحه مشتری
      </a>
     </div>
    </div>
   </div>
  </div>

  <div class="card" style="margin-bottom:24px">
   <div class="card-header">
    <div>
     <h2 class="card-title">پیشنهاد ویژه و مزیت باشگاه برای مشتریان</h2>
     <p class="card-subtitle">متن تخفیف یا امتیازی که مشتریان با خرید از این فروشگاه دریافت می‌کنند.</p>
    </div>
   </div>
   <form id="clubPerkForm" style="display:flex;gap:12px;flex-wrap:wrap">
    <input type="text" id="clubPerkInput" aria-label="پیشنهاد ویژهٔ باشگاه" value="${esc(member.perk || '')}" placeholder="مثال: ۱۰٪ تخفیف روی سفارش بعدی بالای ۱۵۰ هزار تومان" style="flex:1;min-width:280px;padding:10px 14px;border:1.5px solid var(--line);border-radius:var(--r);font-size:.92rem" maxlength="150">
    <button type="submit" class="btn secondary">ذخیره پیشنهاد</button>
   </form>
  </div>

  <div class="card" style="margin-bottom:24px">
   <div class="card-header">
    <div>
     <h2 class="card-title">قرارداد همکاری تجاری و حساب تسویه (JL-COOP-7.1)</h2>
     <p class="card-subtitle">پذیرش شرایط همکاری و اعتبارسنجی شماره شبای بانکی صاحب کسب‌وکار</p>
    </div>
   </div>
   <div style="background:var(--surface2);padding:14px;border-radius:var(--r);border:1px solid var(--line);margin-bottom:14px;font-size:.85rem;line-height:1.6">
    <p style="margin:0 0 8px"><b>قوانین همکاری تجاری:</b> خرید حضوری با کد مشتری کارمزد ندارد. کمیسیون سفارش‌های آنلاین ۵٪ است و تسویه‌حساب پس از تأیید تحویل سفارش انجام می‌شود.</p>
    <div style="display:flex;align-items:center;gap:8px">
     <span class="pill ${acceptance ? 'active' : ''}">${acceptance ? '✓ شرایط همکاری پذیرفته شده است' : 'شرایط هنوز ثبت نشده'}</span>
     ${acceptance ? `<small class="muted">پذیرنده: ${esc(acceptance.name)}</small>` : ''}
    </div>
   </div>
   <form id="onboardingForm" style="display:flex;gap:12px;flex-wrap:wrap">
    <div style="flex:1;min-width:200px">
     <label for="legalNameInput" style="display:block;margin-bottom:6px;font-size:.82rem;font-weight:700">نام کامل صاحب کسب‌وکار</label>
     <input type="text" id="legalNameInput" value="${esc(onboarding.legalName || '')}" placeholder="نام و نام خانوادگی" style="width:100%;padding:10px 14px;border:1.5px solid var(--line);border-radius:var(--r);font-size:.9rem" required minlength="3">
    </div>
    <div style="flex:1.5;min-width:240px">
     <label for="ibanInput" style="display:block;margin-bottom:6px;font-size:.82rem;font-weight:700">شمارهٔ شبا (IBAN)</label>
     <input type="text" id="ibanInput" value="${esc(onboarding.iban || '')}" placeholder="IR..." maxlength="32" style="width:100%;padding:10px 14px;border:1.5px solid var(--line);border-radius:var(--r);font-family:monospace;direction:ltr;font-size:.9rem" required>
    </div>
    ${acceptance ? '' : '<label style="flex-basis:100%;display:flex;gap:8px;align-items:center;font-size:.85rem;font-weight:700"><input type="checkbox" id="acceptTerms" required> شرایط همکاری تجاری (JL-COOP-7.1) را خوانده‌ام و می‌پذیرم</label>'}
    <div style="align-self:flex-end">
     <button type="submit" class="btn secondary" style="height:44px">بررسی و ذخیرهٔ شبا</button>
    </div>
   </form>
  </div>

  <div class="card">
   <div class="card-header">
    <div>
     <h2 class="card-title">سوابق خرید حضوری تأییدشده</h2>
     <p class="card-subtitle">خریدهایی که صندوقدار این کافه یا فروشگاه تأیید کرده است.</p>
    </div>
   </div>
   ${confirmed.length ? `
    <div class="table-responsive">
     <table class="data-table">
      <thead>
       <tr>
        <th>کد خرید</th>
        <th>تاریخ و ساعت</th>
        <th>مشتری</th>
        <th>وضعیت</th>
        <th>عملیات</th>
       </tr>
      </thead>
      <tbody>
       ${confirmed.slice().reverse().map(t => `
        <tr>
         <td data-th="کد خرید"><code style="font-weight:700;color:var(--teal-ink)">${esc(t.code)}</code></td>
         <td data-th="تاریخ و ساعت">${new Date(t.confirmedAt || t.issuedAt).toLocaleString('fa-IR')}</td>
         <td data-th="مشتری">${esc(t.customer || 'مشتری ناشناس')}</td>
         <td data-th="وضعیت"><span class="pill active">تأییدشده</span></td>
         <td data-th="عملیات">
          <button type="button" class="btn ghost sm revoke-token-btn" data-tid="${esc(t.id || t.code)}" style="color:var(--danger)">لغو تأیید</button>
         </td>
        </tr>
       `).join('')}
      </tbody>
     </table>
    </div>
   ` : `<p class="muted" style="text-align:center;padding:24px 0">هنوز خرید حضوری برای این فروشگاه تأیید نشده است.</p>`}
  </div>
 `;

 document.getElementById('copyCounterUrlBtn')?.addEventListener('click', () => {
  if(navigator.clipboard && navigator.clipboard.writeText){
   navigator.clipboard.writeText(counterUrl).then(() => toast('لینک صفحه مشتری کپی شد.')).catch(() => prompt('لینک مشتری:', counterUrl));
  } else {
   prompt('لینک مشتری:', counterUrl);
  }
 });

 document.getElementById('verifyTokenForm')?.addEventListener('submit', e => {
  e.preventDefault();
  const rawCode = toLatinDigits(document.getElementById('tokenCodeInput').value).trim().toUpperCase();
  if(!rawCode) return;
  const token = club.tokens.find(t => t.code === rawCode);
  if(!token){
   return toast('کد خرید پیدا نشد؛ لطفاً آن را بررسی کنید و دوباره تلاش کنید.', 'danger');
  }
  if(token.sid !== currentSid && token.sid !== 'global'){
   return toast('این کد برای فروشگاه دیگری است.', 'danger');
  }
  if(token.state !== 'issued'){
   return toast('این کد قبلاً تأیید یا لغو شده است.', 'warn');
  }
  if(token.expires <= now()){
   return toast('مهلت استفاده از این کد به پایان رسیده است؛ لطفاً از مشتری بخواهید کد تازه‌ای دریافت کند.', 'danger');
  }
  const day = new Date().toLocaleDateString('en-CA');
  if(club.tokens.some(t => t.id !== token.id && t.state === 'confirmed' && t.customer === token.customer && (t.day || new Date(t.confirmedAt || 0).toLocaleDateString('en-CA')) === day)){
   return toast('خرید پاداش‌دار این مشتری امروز قبلاً تأیید شده است؛ هر مشتری روزی یک‌بار پاداش می‌گیرد.', 'warn');
  }

  token.state = 'confirmed';
  token.sid = currentSid;
  token.confirmedAt = now();
  token.day = day;
  club.visits.push({ key: `${currentSid}:${day}:${token.customer}`, sid: currentSid, at: now(), customer: token.customer, code: token.code });
  saveState();
  toast(`خرید با کد ${token.code} تأیید شد و پاداش مشتری ثبت شد.`);
  renderClubTab(container);
 });

 document.getElementById('clubPerkForm')?.addEventListener('submit', e => {
  e.preventDefault();
  const perk = document.getElementById('clubPerkInput').value.trim();
  member.perk = perk;
  saveState();
  toast('پیشنهاد ویژه باشگاه ذخیره شد.');
 });

 document.getElementById('onboardingForm')?.addEventListener('submit', e => {
  e.preventDefault();
  const legalName = document.getElementById('legalNameInput').value.trim();
  const iban = toLatinDigits(document.getElementById('ibanInput').value).replace(/[\s-]/g, '').toUpperCase();
  if(legalName.length < 3) return toast('لطفاً نام کامل صاحب کسب‌وکار را وارد کنید.', 'danger');
  if(iban && !validIban(iban)) return toast('شمارهٔ شبا معتبر نیست؛ آن را با IR و ۲۴ رقم وارد کنید.', 'danger');
  onboarding.legalName = legalName;
  onboarding.iban = iban;
  onboarding.mockVerified = true;
  if(!acceptance){
   club.acceptances.push({
    id: 'acc-' + Math.random().toString(36).slice(2, 8),
    sid: currentSid,
    name: legalName,
    at: now(),
    version: club.version,
    rate: 5,
    monthly: 350000
   });
  }
  saveState();
  toast('اطلاعات پذیرنده و شمارهٔ شبا بررسی و ذخیره شد.');
  renderClubTab(container);
 });

 container.querySelectorAll('.revoke-token-btn').forEach(btn => {
  btn.addEventListener('click', () => {
   const tid = btn.dataset.tid;
   const t = club.tokens.find(x => (x.id || x.code) === tid);
   if(t){
    modal({
     title: 'لغو تأیید خرید',
     body: `<p style="margin:0;line-height:1.7">تأیید خرید با کد <b>${esc(t.code)}</b> لغو شود؟ این خرید از آمار بازدیدها هم کم می‌شود.</p>`,
     actions: [
      { t: 'انصراف', cls: 'ghost', close: true },
      { t: 'لغو تأیید', cls: 'danger', close: true, fn: () => {
        t.state = 'revoked';
        t.revokedAt = now();
        club.visits = club.visits.filter(v => !(v.code === t.code && v.sid === currentSid));
        saveState();
        toast('تأیید خرید لغو شد.');
        renderClubTab(container);
      } }
     ]
    });
   }
  });
 });
}


document.addEventListener('click', e => {
 const btn = e.target.closest?.('[data-admin-act]');
 if (!btn) return;
 const id = btn.dataset.id;
 const actions = {
  choosePlan: () => choosePlan(id),
  payInvoiceSim: () => payInvoiceSim(id),
  cancelInvoice: () => cancelInvoice(id),
  moveProduct: () => moveProduct(id, Number(btn.dataset.dir) || 0),
  openProductModal: () => openProductModal(id),
  deleteProduct: () => deleteProduct(id)
 };
 actions[btn.dataset.adminAct]?.();
});
document.addEventListener('submit', e => {
 if (e.target.matches?.('[data-prevent-submit]')) e.preventDefault();
});

/* ---------- Boot & Listeners ---------- */
function updateNavLinks(){
 const backBtn = document.getElementById('backToMenuBtn');
 if(backBtn) backBtn.href = `index.html#menu/${currentSid}`;
}

// Inside the app iframe, defer reload to the parent (parent waits until #adminPanelOverlay closes).
registerUpdateGuard('admin-modal', () => window.parent !== window || !!document.querySelector('#modalContainer .modal-overlay'));
registerUpdateGuard('admin-editing', () => !!document.activeElement && document.activeElement.classList?.contains('price-input'));
initAutoUpdate({ page: 'admin' });
avifReady.then(() => { try { renderTab(currentTab); } catch (_) {} });

function init(){
 const params = new URLSearchParams(window.location.search);
 const requestedSid = (typeof window !== 'undefined' && window.__INITIAL_SID__) || params.get('sid') || location.hash.replace('#', '');
 if(requestedSid && BUSINESSES.some(b => b.id === requestedSid)) {
  currentSid = requestedSid;
 } else {
  currentSid = BUSINESSES[0].id;
 }
 try {
  const url = new URL(window.location.href);
  url.searchParams.set('sid', currentSid);
  if(location.hash) url.hash = '';
  window.history.replaceState({}, '', url.toString());
 } catch(err) {}

 loadState();
 const dark = appState.theme === 'dark' || ((appState.theme === 'auto' || !appState.theme) && window.matchMedia('(prefers-color-scheme: dark)').matches);
 document.documentElement.dataset.theme = dark ? 'dark' : 'light';

 renderHeaderStoreOptions();
 updateNavLinks();
 renderTab('plan');

 if(window.parent && window.parent !== window) {
  try {
   window.parent.postMessage({ type: 'ISFAHAN_ADMIN_SID_CHANGE', sid: currentSid }, PARENT_ORIGIN);
  } catch(err) {}
 }

 const handleEmbedClose = e => {
  if (window.parent && window.parent !== window) {
   e.preventDefault();
   try {
    window.parent.postMessage({ type: 'ISFAHAN_ADMIN_CLOSE' }, PARENT_ORIGIN);
   } catch(err) {}
  }
 };
 document.getElementById('backToMenuBtn')?.addEventListener('click', e => {
  if (window.parent && window.parent !== window) {
   e.preventDefault();
   try {
    window.parent.postMessage({ type: 'ISFAHAN_ADMIN_CLOSE', openMenu: true }, PARENT_ORIGIN);
   } catch(err) {}
  }
 });
 document.getElementById('backToCityBtn')?.addEventListener('click', handleEmbedClose);

 document.getElementById('storeSelect')?.addEventListener('change', e => {
  const val = e.target.value;
  currentSid = BUSINESSES.some(b => b.id === val) ? val : BUSINESSES[0].id;
  try {
   const url = new URL(window.location.href);
   url.searchParams.set('sid', currentSid);
   window.history.replaceState({}, '', url.toString());
  } catch(err) {}
  updateNavLinks();
  renderTab(currentTab);
  if(window.parent && window.parent !== window) {
   try {
    window.parent.postMessage({ type: 'ISFAHAN_ADMIN_SID_CHANGE', sid: currentSid }, PARENT_ORIGIN);
   } catch(err) {}
  }
 });

 document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
   renderTab(btn.dataset.tab);
  });
 });

 document.querySelector('.tabs-wrap')?.addEventListener('keydown', e => {
  if(e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const tabs = [...document.querySelectorAll('.tab-btn')];
  const i = tabs.indexOf(document.activeElement);
  if(i < 0) return;
  e.preventDefault();
  tabs[(i + (e.key === 'ArrowLeft' ? 1 : -1) + tabs.length) % tabs.length].focus();
 });

 document.getElementById('openLiveMenuBtn')?.addEventListener('click', () => {
  window.open(getMenuUrl(currentSid), '_blank', 'noopener');
 });

 document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const nextTheme = isDark ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  appState.theme = nextTheme;
  saveState();
 });

 // Cross-tab sync
 window.addEventListener('storage', e => {
  if(e.key === STORAGE_KEY){
   closeModal(true);
   loadState();
   const dark = appState.theme === 'dark' || ((appState.theme === 'auto' || !appState.theme) && window.matchMedia('(prefers-color-scheme: dark)').matches);
   document.documentElement.dataset.theme = dark ? 'dark' : 'light';
   renderTab(currentTab);
  }
 });

 window.addEventListener('message', e => {
  if (!e.data || typeof e.data !== 'object') return;
  if (window.parent === window || e.source !== window.parent) return;
  if (location.protocol !== 'file:' && e.origin !== location.origin) return;
  if (e.data.type === 'ISFAHAN_SYNC_SID' && typeof e.data.sid === 'string') {
   if (BUSINESSES.some(b => b.id === e.data.sid) && e.data.sid !== currentSid) {
    currentSid = e.data.sid;
    const sel = document.getElementById('storeSelect');
    if (sel) sel.value = currentSid;
    try {
     const url = new URL(window.location.href);
     url.searchParams.set('sid', currentSid);
     window.history.replaceState({}, '', url.toString());
    } catch(err) {}
    updateNavLinks();
    renderTab(currentTab);
   }
  }
  if (e.data.type === 'ISFAHAN_SET_THEME' && ['light', 'dark'].includes(e.data.theme)) {
   document.documentElement.dataset.theme = e.data.theme;
  }
 });
}

document.addEventListener('DOMContentLoaded', init);
