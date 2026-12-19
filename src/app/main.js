import "./../styles/index.css";
import { A, CA, IMGSZ } from "../data/assets.js";
import { PLACES, PL, QUESTS, CITY, CITIES, CATS, INTERESTS, QUIZ, OFFERS, PLAYERS, FRIENDS, FEED } from "../data/content.js";
import { BT, BASE_LAYOUT, TH_DP, LEAGUES, CHEST_T, CARD_UP, CARD_COST, CARD_MAX, START_CARDS, LOCKED_CARDS, CARDS, SIEGE_GENERIC_RUIN, SIEGE_RUINS, cardArt, arenaBuildingLevel, typeOf, dpFor } from "../data/rules.js";
import { BUILDING_ART } from "../data/building-art.js";
import { IC, INT_ART, ICONS, icon, intArt, trophyIcon, crownRow, starRow } from "../data/icons.js";
import { $, $$, h, fa, faD, faK, esc, clamp, rnd, rint, pick, now, shuf, today, fmtDur, fmtDist, walkMin } from "../shared/utils.js";
import { MENU_PLANS, STORE_META, DEFAULT_MENU_PRODUCTS } from "../shared/menu-catalog.js";
import { KEY, S, setState, configureStore, save, load, normalize, rollDay, hardReset, isResetting as RESETTING_FN } from "../state/store.js";
import { qrSvg, downloadQrPng } from "../shared/qr.js";
import { initChopController, openChop, isChopOpen } from "../features/chop/controller.js";
import { initAdminController, openEmbeddedAdminPanel, closeEmbeddedAdminPanel, isAdminPanelOpen } from "../features/admin/controller.js";
import { initAutoUpdate, registerUpdateGuard } from "../shared/updater.js";
import { avifReady, imgAttrs, bgUrl, pickUrl, pickCandidate, isImageReady, loadDecodedImage, warmImages, hydrateStaticImages } from "../shared/image.js";

let activeCombat = null;

function qrPng(text,name="menu-qr.png",color="#14202B"){try{downloadQrPng(text,name,color)}catch(e){toast("متن لینک برای ساخت کد QR طولانی است.","warn")}}
/* ---------- sound & haptics ---------- */
let AC=null;
function sfx(k){if(!S||!S.sound)return;try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();const t=AC.currentTime,o=AC.createOscillator(),g=AC.createGain();const m={tap:[520,.05,'triangle'],up:[660,.18,'sine'],coin:[880,.12,'square'],boom:[90,.3,'sawtooth'],win:[523,.5,'triangle'],lose:[200,.45,'sine'],err:[160,.12,'square']}[k]||[440,.1,'sine'];o.type=m[2];o.frequency.setValueAtTime(m[0],t);if(k==='win'){o.frequency.setValueAtTime(523,t);o.frequency.setValueAtTime(659,t+.12);o.frequency.setValueAtTime(784,t+.24)}if(k==='up')o.frequency.exponentialRampToValueAtTime(990,t+.16);g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.0001,t+m[1]);o.connect(g).connect(AC.destination);o.start(t);o.stop(t+m[1]+.02)}catch(e){}}
function buzz(p=12){if(S&&S.vibe&&navigator.vibrate)try{navigator.vibrate(p)}catch(e){}}

/* ---------- derived rules & state helpers ---------- */
function applyPrefs(){const r=document.documentElement;const dark=S.theme==='dark'||(S.theme==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);r.dataset.theme=dark?'dark':'light';r.classList.toggle('big-text',!!S.big);document.body&&document.body.classList.toggle('reduce',!S.motion);const m=document.querySelector('meta[name=theme-color]');if(m)m.content=dark?'#0f1b2d':'#edf1f6'}
/* ---------- derived rules ---------- */
const bLvl=id=>S.base.lv[id]||1;
const xpNeed=l=>120+(l-1)*90;
function lvlInfo(){let l=1,x=S.xp;while(x>=xpNeed(l)){x-=xpNeed(l);l++}return{l,x,need:xpNeed(l)}}
const plLvl=()=>lvlInfo().l;
const vaultCap=()=>2000*bLvl('vault');
const campRate=()=>240*bLvl('camp'); const campCap=()=>campRate()*2;
const mineRate=()=>3*bLvl('mine'); const mineCap=()=>mineRate()*3;
const towerMul=()=>(1+.05*((bLvl('tw1')+bLvl('tw2'))/2-1))*(buffMul('tower'));
const xpMul=()=>(1+.04*(bLvl('fountain')-1))*buffMul('xp');
const bazaarMul=()=>1+.15*(bLvl('bazaar')-1);
const visitedCount=()=>Object.keys(S.visits).length;
function buffMul(k){return S.buffs.filter(b=>b.k===k&&b.end>now()).reduce((m,b)=>m*b.m,1)}
function league(t=S.trophies){let i=0;LEAGUES.forEach((l,j)=>{if(t>=l.min)i=j});return i}
const foeCardLvl=()=>clamp(1+Math.floor(S.trophies/300),1,CARD_MAX);
function upCost(id){const t=typeOf(id),l=bLvl(id);return Math.round(BT[t].base*Math.pow(1.75,l-1)/10)*10}
const upTime=id=>20*Math.pow(bLvl(id),2);
const bName=id=>{const t=typeOf(id),same=BASE_LAYOUT.filter(x=>x.t===t);return BT[t].n+(same.length>1?' '+fa(same.findIndex(x=>x.id===id)+1):'')};
function maxFor(id){const t=typeOf(id);return t==='th'?BT.th.max:Math.min(BT[t].max,bLvl('th'))}
const gemsFor=sec=>Math.max(1,Math.ceil(sec/60));
function stored(k){const el=(now()-S.base.collect[k])/3600000;return k==='camp'?Math.min(campCap(),Math.floor(el*campRate())):Math.min(mineCap(),Math.floor(el*mineRate()))}

/* ---------- reward pipeline ---------- */
function grant(r,quiet){const out={};
 if(r.xp){const before=plLvl();out.xp=Math.round(r.xp*xpMul());S.xp+=out.xp;const after=plLvl();if(after>before){S.gems+=8*(after-before);setTimeout(()=>levelUp(after),400)}}
 if(r.coins){const room=Math.max(0,vaultCap()-S.coins);out.coins=Math.min(r.coins,room);out.lost=r.coins-out.coins;S.coins+=out.coins}
 if(r.gems){out.gems=r.gems;S.gems+=r.gems}
 if(r.dp){out.dp=r.dp;S.dp+=r.dp}
 save();renderHUD();if(!quiet&&(out.coins||out.gems||out.xp||out.dp))toast(rewardText(out),'ok');if(out.lost>0)toast(fa(out.lost)+' سکه به‌دلیل پر بودن خزانه ذخیره نشد. برای نگه‌داشتن سکه‌های بیشتر، خزانه را ارتقا بده.','warn');checkBadges();return out}
function rewardText(o){return[o.coins?'+'+fa(o.coins)+' سکه':'',o.gems?'+'+fa(o.gems)+' فیروزه':'',o.dp?'+'+fa(o.dp)+' امتیاز کشف':'',o.xp?'+'+fa(o.xp)+' تجربه':''].filter(Boolean).join(' — ')}
function rewardChips(o){return `<div class="chips-reward">${o.coins?`<span class="rw">${IC.coin}<b>${fa(o.coins)}</b><small>سکه</small></span>`:''}${o.gems?`<span class="rw">${IC.gem}<b>${fa(o.gems)}</b><small>فیروزه</small></span>`:''}${o.dp?`<span class="rw">${IC.hex}<b>${fa(o.dp)}</b><small>امتیاز کشف</small></span>`:''}${o.xp?`<span class="rw">${IC.xp}<b>${fa(o.xp)}</b><small>تجربه</small></span>`:''}</div>`}
function levelUp(l){if(activeCombat||$('#layer .overlay'))return toast('به سطح کاشف '+fa(l)+' رسیدی — ۸ فیروزه هدیه گرفتی.','ok');sfx('up');modal({cls:'celebrate',body:`<div class="celebrate-badge"><span>${fa(l)}</span></div><h2>سطح ${fa(l)}!</h2><p>۸ فیروزه هدیه گرفتی.${PLACES.some(p=>p.lock===l)?' گنج‌های پنهان تازه‌ای روی نقشه پیدا شدند.':''}</p>`,actions:[{t:'عالی',cls:'gold',close:1}]})}
function checkBadges(){BADGES.forEach(b=>{if(!S.badges.includes(b.id)&&b.ok()){S.badges.push(b.id);S.gems+=10;save();toast('نشان تازه: «'+b.t+'» — ۱۰ فیروزه','ok')}})}

/* ---------- toasts, sheets, modals ---------- */
function timeAgo(at){const s=Math.max(0,(now()-at)/1000);if(s<45)return 'همین الان';const m=Math.floor(s/60);if(m<60)return fa(m||1)+' دقیقه پیش';const h=m/60;if(h<24)return fa(Math.floor(h))+' ساعت پیش';return fa(Math.floor(h/24))+' روز پیش'}
function unreadNotifs(){return (S?.notifs||[]).filter(n=>!n.read).length}
function notifIcon(k){return k==='ok'?'sparkle':k==='error'?'warn':'info'}
function updateBell(){const b=$('#hudBell');if(!b)return;const n=unreadNotifs();const badge=$('.badge',b);if(!badge)return;badge.hidden=!n;badge.textContent=n>9?'۹+':fa(n);b.setAttribute('aria-label','اعلان‌ها'+(n?`؛ ${fa(n)} خوانده‌نشده`:''))}
function markNotifsRead(){if(!S)return;S.notifs=Array.isArray(S.notifs)?S.notifs:[];let ch=false;for(const n of S.notifs)if(!n.read){n.read=true;ch=true}if(ch){save();updateBell()}}
function notifBody(list){if(!list.length)return `<div class="empty-notif">${icon('bell')}<p>هنوز اعلانی برات نیومده.</p><small>پاداش‌ها، ارتقای سطح و پیام‌های مهم رو اینجا می‌بینی.</small></div>`;
 return `<div class="notif-list" role="list">${list.map(n=>`<div class="notif ${n.k}${n.read?'':' unread'}" role="listitem"><span class="n-ic">${icon(notifIcon(n.k))}</span><div class="n-bd"><p>${esc(n.t)}</p><small>${timeAgo(n.at)}</small></div></div>`).join('')}</div>`}
function openNotifs(){if(!S||!S.onboarded)return;
 // snapshot the read flags first, so newly-arrived items stay highlighted while the badge resets
 const list=(Array.isArray(S.notifs)?S.notifs:[]).map(n=>({...n}));markNotifsRead();
 return modal({title:'اعلان‌ها',cls:'notif-sheet',body:notifBody(list),actions:[...(list.length?[{t:'پاک کردن همه',cls:'ghost',fn:()=>{S.notifs=[];save();updateBell();closeModal();sfx('tap');toast('همهٔ اعلان‌ها پاک شدند.','info',{quiet:true})}}]:[]),{t:'بستن',cls:'gold',close:1}]})}
let _notifWriting=false;
function toast(t,k='',opts={}){t=String(t??'').trim();if(!t)return null;k=['ok','warn','error','info'].includes(k)?k:'info';opts=opts&&typeof opts==='object'?opts:{};const box=$('#toasts');if(!box)return null;
 if(!opts.quiet&&S&&S.onboarded&&!_notifWriting){S.notifs=Array.isArray(S.notifs)?S.notifs:[];const last=S.notifs[0];if(!last||last.t!==t||now()-last.at>2500){
  S.notifs.unshift({t,k,at:now(),read:false});if(S.notifs.length>40)S.notifs.length=40;
  /* a failed save() reports back through toast(); the flag stops that report from re-entering save() */
  _notifWriting=true;try{save()}finally{_notifWriting=false}updateBell()}}
 if(k==='warn'||k==='error'){sfx('err');buzz(k==='error'?[40,40,40]:[25])}
 if(opts.quiet)return null;
 const ic=notifIcon(k);
 const el=h(`<div class="toast ${k}" role="status"><span class="t-ic">${icon(ic)}</span><span class="t-tx">${esc(t)}</span>${opts&&opts.action?`<button class="t-act" type="button">${esc(opts.action.label)}</button>`:''}<button class="t-x" type="button" aria-label="بستن" title="بستن">${icon('close')}</button></div>`);
 box.appendChild(el);while(box.children.length>3)box.firstChild.remove();
 let remaining=Math.min(6000,1700+t.length*38),started=performance.now(),timer=null;
 const kill=()=>{if(el.classList.contains('out'))return;el.classList.add('out');clearTimeout(timer);setTimeout(()=>el.remove(),350)};
 el._kill=kill;
 const arm=()=>{clearTimeout(timer);started=performance.now();timer=setTimeout(kill,remaining)};
 const disarm=()=>{clearTimeout(timer);remaining=Math.max(400,remaining-(performance.now()-started))};
 el.addEventListener('mouseenter',disarm);el.addEventListener('mouseleave',arm);el.addEventListener('focusin',disarm);el.addEventListener('focusout',arm);
 el.addEventListener('click',e=>{const a=e.target.closest('.t-act');if(a&&opts.action){kill();try{opts.action.fn&&opts.action.fn()}catch(err){console.error('toast action failed',err)}return}if(!e.target.closest('button'))kill()});
 $('.t-x',el).addEventListener('click',e=>{e.stopPropagation();kill()});
 arm();return el}
let lastFocus=null;
function modal({title='',body='',actions=[],cls='',onClose=null,wide=false,img=''}){
 closeModal(true);lastFocus=document.activeElement;
 const el=h(`<div class="overlay" role="presentation"><div class="sheet ${cls} ${wide?'wide':''} ${img?'has-img':''}" role="dialog" aria-modal="true" ${title?`aria-label="${esc(title).replace(/<[^>]*>/g,'')}"`:''}>${img?`<div class="sheet-img"><img ${imgAttrs(img,{cssWidth:420,eager:true})} alt=""></div>`:''}${title?`<header class="sheet-h"><h2>${title}</h2><button class="icon-btn" data-close aria-label="بستن">${icon('close')}</button></header>`:`<button class="icon-btn sheet-x" data-close aria-label="بستن">${icon('close')}</button>`}<div class="sheet-b">${body}</div>${actions.length?`<footer class="sheet-f">${actions.map((a,i)=>`<button class="btn ${a.cls||'ghost'}" data-mact="${i}" ${a.disabled?'disabled':''}>${a.t}</button>`).join('')}</footer>`:''}</div></div>`);
 $('#layer').appendChild(el);el._onClose=onClose;
 el.addEventListener('click',e=>{if(e.target===el||e.target.closest('[data-close]'))return closeModal();const b=e.target.closest('[data-mact]');if(b){const a=actions[+b.dataset.mact];if(a.close)closeModal();a.fn&&a.fn(b)}});
 requestAnimationFrame(()=>{el.classList.add('in');const f=$('.sheet-f .btn:not([disabled]), .sheet-b button, .sheet-b input',el)||$('[data-close]',el);f&&f.focus({preventScroll:true})});
 return el}
function closeModal(silent){const el=$('#layer .overlay');if(!el)return;const cb=el._onClose;el.remove();if(!silent&&lastFocus&&document.contains(lastFocus))lastFocus.focus({preventScroll:true});if(!silent&&cb)cb()}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('#layer .overlay')&&!activeCombat)return closeModal();if($('#digitalMenuOverlay'))return closeDigitalMenu();if($('#adminPanelOverlay')&&!$('#adminPanelOverlay').hidden)return closeEmbeddedAdminPanel();if(TAB==='base'&&baseDrawerOpen)return setBaseDrawer(false);if(TAB==='base'&&selectedBase)return clearBaseSelection();}if(e.key==='Tab'){const ov=$('#layer .overlay')||$('.onboard')||$('#digitalMenuOverlay')||$('#adminPanelOverlay');if(!ov)return;const f=$$('button:not([disabled]),input,select,textarea,[tabindex="0"]',ov).filter(x=>x.offsetParent);if(!f.length)return;const i=f.indexOf(document.activeElement);if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}else if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus()}}});


const CHALS=[
 {id:'c1',t:'یک مکان را حضوری کشف کن',ic:'pin',n:1,v:()=>S.day.visits.length,r:{xp:30,coins:120}},
 {id:'c2',t:'دو مکان تاریخی را ببین',ic:'dome',n:2,v:()=>S.day.visits.filter(i=>PL[i].cat==='hist').length,r:{xp:60,coins:220}},
 {id:'c3',t:'یک کیلومتر در شهر پیاده‌روی کن',ic:'walk',n:1000,u:'متر',v:()=>S.day.walk,r:{xp:40,gems:3}},
 {id:'c4',t:'به یک پرسش فرهنگی درست جواب بده',ic:'book',n:1,v:()=>S.day.quiz,r:{xp:30,gems:2}},
 {id:'c5',t:'در آوردگاه یا محاصره پیروز شو',ic:'swords',n:1,v:()=>S.day.wins,r:{xp:40,coins:200}}
];
const BADGES=[
 {id:'first',t:'اولین قدم',d:'اولین کشف حضوری',ic:'pin',ok:()=>visitedCount()>=1},
 {id:'hist5',t:'تاریخ‌دان',d:'۵ مکان تاریخی',ic:'dome',ok:()=>Object.keys(S.visits).filter(i=>PL[i]&&PL[i].cat==='hist').length>=5},
 {id:'walk5',t:'پیادهٔ شهر',d:'۵ کیلومتر پیاده‌روی',ic:'walk',ok:()=>S.walk>=5000},
 {id:'quiz5',t:'راوی شهر',d:'۵ پاسخ درست فرهنگی',ic:'book',ok:()=>Object.values(S.quiz).filter(Boolean).length>=5},
 {id:'win3',t:'جنگاور',d:'۳ پیروزی',ic:'swords',ok:()=>S.combat.arena.wins+S.combat.siege.wins>=3},
 {id:'league',t:'باغبان چهل‌ستون',d:'۲۰۰ کاپ',ic:'trophy',ok:()=>S.best>=200},
 {id:'hidden',t:'گنج‌یاب',d:'یک گنج پنهان',ic:'eye',ok:()=>Object.keys(S.visits).some(i=>PL[i]&&PL[i].cat==='hidden')},
 {id:'th4',t:'معمار',d:'تالار سطح ۴',ic:'castle',ok:()=>bLvl('th')>=4},
 {id:'photo',t:'چشم کاشف',d:'اولین تجربهٔ تأییدشده',ic:'camera',ok:()=>S.posts.some(p=>p.st==='ok')},
 {id:'local',t:'حامی محله',d:'استفاده از ۲ پیشنهاد همکار',ic:'store',ok:()=>Object.keys(S.redeemed).length>=2}
];

/* ---------- shell & views ---------- */
/* ---------- shell: navigation, header, router ---------- */
let TAB='home';const SUB={city:'map',club:'feed'};
const TABS=[['home','خانه','home'],['city','کاوش','map'],['battle','بازی','swords'],['base','پایگاه','castle'],['club','جامعه','users']];
const TITLES={partner:'پنل و اشتراک همکاران',home:'خانه',city:'کاوش شهر',menu:'منوی دیجیتال',battle:'بازی',base:'پایگاه من',club:'جامعه',me:'پروفایل و تنظیمات'};
function shell(){
 $('#app').innerHTML=`<nav class="nav" aria-label="بخش‌های اصلی">
  <div class="brand"><span class="brand-mark">${icon('dome')}</span><span><b>اصفهان</b><small>شهر قابل بازی</small></span></div>
  <div class="nav-items">${TABS.map(t=>`<button class="tab ${t[0]==='battle'?'tab-play':''}" data-tab="${t[0]}"><span class="tab-ic">${icon(t[2])}<i class="dot" hidden></i></span><span class="tab-l">${t[1]}</span></button>`).join('')}</div>
  <button class="nav-me" data-tab="me" id="navMe"></button>
 </nav>
 <header class="hud" id="hud"></header>
 <main class="main" id="main">${[...TABS.map(t=>t[0]),'menu','partner','me'].map(k=>`<section class="screen" data-screen="${k}" id="scr-${k}" hidden tabindex="-1" aria-label="${TITLES[k]}"></section>`).join('')}</main>`;
}
function resPill(k){const cap=vaultCap();
 if(k==='coins')return `<button class="res coin" data-act="resInfo" data-k="coins" aria-label="سکه: ${fa(S.coins)} از ظرفیت ${fa(cap)}">${IC.coin}<span><b>${faK(S.coins)}</b><small>سکه</small></span><i class="cap"><i style="width:${Math.min(100,S.coins/cap*100)}%"></i></i></button>`;
 if(k==='gems')return `<button class="res gem" data-act="resInfo" data-k="gems" aria-label="فیروزه: ${fa(S.gems)}">${IC.gem}<span><b>${fa(S.gems)}</b><small>فیروزه</small></span></button>`;
 return `<button class="res dp" data-act="resInfo" data-k="dp" aria-label="امتیاز کشف: ${fa(S.dp)}">${IC.hex}<span><b>${fa(S.dp)}</b><small>امتیاز کشف</small></span></button>`}
function renderHUD(){const hud=$('#hud');if(!hud)return;const L=lvlInfo();
 hud.innerHTML=`<button class="hud-me" data-tab="me" aria-label="پروفایل؛ سطح ${fa(L.l)}"><span class="avatar"><img ${imgAttrs(A.hero,{cssWidth:40,eager:true})} alt=""><i class="lvl">${fa(L.l)}</i></span><span class="hud-name"><b>${esc(S.name||'کاشف')}</b><i class="xpbar"><i style="width:${L.x/L.need*100}%"></i></i></span></button>
 <div class="hud-title" role="heading" aria-level="2" style="font-weight:900;margin:0;line-height:1.2">${TITLES[TAB]||''}</div>
 <div class="hud-res">${resPill('coins')}${resPill('gems')}${resPill('dp')}</div>
 <button class="icon-btn hud-bell" id="hudBell" data-act="notifs" aria-label="اعلان‌ها">${icon('bell')}<i class="badge" hidden></i></button>
 <button class="icon-btn hud-set" data-tab="me" aria-label="تنظیمات">${icon('settings')}</button>`;
 const nm=$('#navMe');if(nm)nm.innerHTML=`<span class="avatar"><img ${imgAttrs(A.hero,{cssWidth:40,eager:true})} alt=""><i class="lvl">${fa(L.l)}</i></span><span><b>${esc(S.name||'کاشف')}</b><small>سطح ${fa(L.l)} — ${fa(visitedCount())} مکان کشف‌شده</small></span>${icon('settings')}`;
 updateDots();updateBell();
}
function updateDots(){const d={home:readyItems().length>0,city:questReady()>0,menu:false,battle:S.chests.some(c=>c&&(c.st==='ready'||(c.st==='open'&&c.end<=now()))),base:stored('camp')>=campRate()*.25||!!(S.base.build&&S.base.build.end<=now()),club:false};
 const key=TABS.map(([k])=>d[k]?1:0).join('');if(key===_lastDotKey)return;_lastDotKey=key;
 TABS.forEach(([k])=>{const el=$(`.tab[data-tab="${k}"] .dot`);if(el)el.hidden=!d[k]})}

const SEO_DESC={home:'اصفهان را بگرد، مکان‌های تازه کشف کن، مأموریت انجام بده و برای نبرد آماده شو؛ هر کشف هم یک صندوق جایزه دارد.',city:'نقشه تعاملی اصفهان را بگرد؛ مکان‌های تاریخی و فرهنگی، کافه‌ها و رستوران‌ها را پیدا کن و مسیر پیشنهادی امروزت را ببین.',battle:'در اصفهان وارد نبرد شو، پایگاه‌ها را محاصره کن یا چوب‌شکن بازی کن؛ کارت‌ها، نتیجه‌ها و صندوق‌هایت را هم ببین.',base:'پایگاه خودت را در اصفهان بساز و ارتقا بده: تالارها، برج‌ها و گنجینه.',club:'باشگاه بازیکنان اصفهان: تجربه‌های کاربران، رتبه‌بندی و دوستان.',me:'پروفایل، تنظیمات، نشان‌ها و پیشرفت تو در اصفهان قابل بازی.',menu:'منوی دیجیتال کافه‌ها و رستوران‌های اصفهان را ببین، قیمت‌ها را بررسی کن و کسب‌وکارهای همکار را روی نقشه پیدا کن.',partner:'پنل و اشتراک همکاران: منوی دیجیتال، استند QR و مدیریت کسب‌وکار در اصفهان قابل بازی.'};
function seoUpdate(tab){try{const d=SEO_DESC[tab]||SEO_DESC.home;const t=document.title;
 const set=(sel,attr,v)=>{const e=document.querySelector(sel);if(e)e.setAttribute(attr,v)};
 set('meta[name="description"]','content',d);set('meta[property="og:description"]','content',d);set('meta[name="twitter:description"]','content',d);
 set('meta[property="og:title"]','content',t);set('meta[name="twitter:title"]','content',t);
 const h=document.querySelector('.seo-static h1');if(h)h.textContent=(tab==='home'||!TITLES[tab]?'':TITLES[tab]+' — ')+'اصفهان — شهر قابل بازی';
 const p=document.querySelector('.seo-static p');if(p)p.textContent=d}catch(e){}}
function go(tab,sub){if(activeCombat)return;if(!RENDER[tab]&&!(tab==='community'))tab='home';if(tab==='community')tab='club';if(tab==='club'&&sub==='partner'){tab='partner';sub=null}if(tab==='club'&&sub==='me'){tab='me';sub=null}
 if(sub&&SUB[tab]!==undefined)SUB[tab]=sub;const changed=TAB!==tab;if(changed&&tab!=='base')baseDrawerOpen=false;TAB=tab;closeModal(true);
 $$('.tab').forEach(b=>{const on=b.dataset.tab===tab;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 $('#navMe')?.classList.toggle('on',tab==='me');
 $$('.screen').forEach(s=>s.hidden=s.dataset.screen!==tab);document.body.dataset.tab=tab;
 const t=$('.hud-title');if(t)t.textContent=TITLES[tab]||'';document.title=(tab==='home'||!TITLES[tab]?'':TITLES[tab]+' | ')+'اصفهان — شهر قابل بازی';seoUpdate(tab);
 RENDER[tab]();const m=$('#scr-'+tab);if(m&&changed&&tab!=='city'&&tab!=='base')m.scrollTop=0;updateDots();}
const RENDER={partner:renderPartner,home:renderHome,city:renderCity,menu:renderMenu,battle:renderBattle,base:renderBase,club:renderClub,me:renderMe};
function rerender(){if(!activeCombat&&RENDER[TAB]){const m=$('#scr-'+TAB),y=m?m.scrollTop:0;RENDER[TAB]();if(m)m.scrollTop=y}}

/* ---------- shared widgets ---------- */
function seg(name,items,cur,cls=''){return `<div class="seg ${cls}" role="tablist">${items.map(([k,t,ic,dot])=>`<button role="tab" aria-selected="${k===cur}" class="${k===cur?'on':''}" data-act="sub" data-tabname="${name}" data-sub="${k}">${ic?icon(ic):''}<span>${t}</span>${dot?'<i class="dot"></i>':''}</button>`).join('')}</div>`}
function progress(v,max,cls=''){return `<span class="bar ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.min(v,max)}"><i style="width:${clamp(max?v/max:0,0,1)*100}%"></i></span>`}
function sectionH(t,more,sub){return `<div class="sec-h"><div><h2>${t}</h2>${sub?`<p>${sub}</p>`:''}</div>${more||''}</div>`}
function more(t,act,attrs=''){return `<button class="link" data-act="${act}" ${attrs}>${t} ${icon('chevl')}</button>`}
function dist(p){return Math.hypot(p.x-S.me.x,p.y-S.me.y)}
function unlockedPlace(p){return !p.lock||plLvl()>=p.lock}
function visitedToday(id){return S.day.visits.includes(id)}
function placeScore(p){const why=[];let s=0;const first=!S.visits[p.id];const qs=new Set(activeQuestTargets());
 if(S.interests.includes(p.cat)){s+=3;why.push('مطابق علاقه‌ات')}
 if(first){s+=3;why.push('صندوق کشف دارد')}else s+=.4;
 if(qs.has(p.id)){s+=2.2;why.push('بخشی از مأموریت')}
 if(p.crowd<.35){s+=1;why.push('خلوت‌تر')}
 if(p.cat==='hidden')s+=1.5;return{s,why}}
function recommend(){return PLACES.filter(p=>unlockedPlace(p)&&!visitedToday(p.id)).map(p=>{const b=placeScore(p);const km=dist(p)*CITY.mPerPx/1000;const why=[...b.why];if(km<.8)why.unshift('نزدیک توست');return{p,s:b.s-km*.9,why:why.slice(0,2)}}).sort((a,b)=>b.s-a.s)}
function placeRewards(p){const first=!S.visits[p.id];return{xp:first?p.xp:Math.round(p.xp/3),coins:first?80+p.xp*2:50,dp:dpFor(p,first),first}}
function placeThumb(p,cls=''){const c=CATS[p.cat],w=cls.includes('sm')?52:cls.includes('pc-img')?88:104;return p.img?`<img class="thumb ${cls}" ${imgAttrs(A[p.img],{cssWidth:w,eager:cls.includes('pc-img')})} alt="">`:`<span class="thumb ph ${cls}" style="--c:${c.c}">${icon(c.ic)}</span>`}
function catTag(p){const c=CATS[p.cat];return `<span class="cat" style="--c:${c.c}">${icon(c.ic)}${c.n}</span>`}

/* ---------- personal route of the day ---------- */
function todayRoute(){const ok=S.route&&S.route.d===today()&&S.route.stops.every(id=>PL[id]&&unlockedPlace(PL[id]));if(ok)return S.route.stops;return buildRoute(S.route&&S.route.d===today()?S.route.seed:0)}
function buildRoute(seed=0){const cand=PLACES.filter(p=>unlockedPlace(p)&&!visitedToday(p.id)).map(p=>({p,s:placeScore(p).s})).sort((a,b)=>b.s-a.s);
 const pool=cand.slice(seed%Math.max(1,Math.min(4,cand.length)),(seed%Math.max(1,Math.min(4,cand.length)))+9);const stops=[];let cur={...S.me};
 while(stops.length<3&&pool.length){let bi=0,bv=-1e9;pool.forEach((c,i)=>{const km=Math.hypot(c.p.x-cur.x,c.p.y-cur.y)*CITY.mPerPx/1000;const v=c.s-km*1.6;if(v>bv){bv=v;bi=i}});const c=pool.splice(bi,1)[0];stops.push(c.p.id);cur=c.p}
 S.route={d:today(),stops,seed};save();return stops}
function routeLen(stops){let cur={...S.me},d=0;stops.filter(id=>!visitedToday(id)).forEach(id=>{const p=PL[id];d+=Math.hypot(p.x-cur.x,p.y-cur.y);cur=p});return d}

/* ---------- ready-to-claim items (one place for every "red dot") ---------- */
function readyItems(){rollDay();const L=[];
 S.day.visits.forEach(id=>{if(QUIZ[id]&&S.quiz[id]===undefined)L.push({ic:'book',t:'پرسش فرهنگی',s:PL[id].n,act:'quiz',a:`data-id="${id}"`,k:'quiz'})});
 QUESTS.forEach(q=>{if(questUnlocked(q)&&!S.questClaim[q.id]&&questComplete(q))L.push({ic:'flag',t:'پاداش مأموریت',s:q.t,act:'claimQuest',a:`data-id="${q.id}"`,k:'gold'})});
 CHALS.forEach(c=>{if(!S.day.claimed.includes(c.id)&&c.v()>=c.n)L.push({ic:c.ic,t:'پاداش چالش',s:c.t,act:'claimChal',a:`data-id="${c.id}"`,k:'gold'})});
 S.chests.forEach((c,i)=>{if(c&&(c.st==='ready'||(c.st==='open'&&c.end<=now())))L.push({img:A.chest,t:'صندوق آماده',s:CHEST_T[c.t].n,act:'chest',a:`data-i="${i}"`,k:'gold'})});
 if(!dailyChestTaken())L.push({ic:'gift',t:'هدیهٔ روزانه',s:'رایگان، هر روز',act:'daily',a:'',k:'teal'});
 const cs=stored('camp'),ms=stored('mine');if(cs>=campRate()*.25||ms>=1)L.push({ic:'download',t:'جمع‌آوری پایگاه',s:[cs?fa(cs)+' سکه':'',ms?fa(ms)+' فیروزه':''].filter(Boolean).join(' و '),act:'collectAll',a:'',k:'teal'});
 if(!S.chests.some(c=>c&&c.st==='open')){const i=S.chests.findIndex(c=>c&&c.st==='locked');if(i>=0)L.push({img:A.chest,t:'باز کردن صندوق',s:CHEST_T[S.chests[i].t].n+' — '+fa(CHEST_T[S.chests[i].t].min)+' دقیقه',act:'chest',a:`data-i="${i}"`,k:''})}
 const subCafe=getMenuSubState('cafe1');
 if(!subCafe.active&&S.visits&&S.visits.cafe1){
  L.push({ic:'store',t:'اشتراک منوی کافه',s:'فعال‌سازی پلن ۳۰ روزه',act:'partner',a:'data-sid="cafe1"',k:'gold'});
 }
 return L}
function readyStrip(){const L=readyItems();if(!L.length)return'';return `<section class="ready" aria-label="کارهای آماده"><div class="ready-h"><b>کارهای آماده</b><small class="count">${fa(L.length)} مورد</small></div><div class="hscroll ready-list">${L.map(x=>`<button class="ready-it ${x.k}" data-act="${x.act}" ${x.a}><span class="ri-ic">${x.img?`<img ${imgAttrs(x.img,{cssWidth:32,eager:true})} alt="">`:icon(x.ic)}</span><span><b>${x.t}</b><small>${x.s}</small></span><i class="ri-go">${icon('chevl')}</i></button>`).join('')}</div></section>`}

/* ---------- chests ---------- */
function chestSlots(){const any=S.chests.some(Boolean);return `<div class="chests">${S.chests.map((c,i)=>{if(!c)return `<div class="chest empty" aria-label="جای صندوق خالی"><span>${icon('plus')}</span></div>`;const T=CHEST_T[c.t];
 if(c.st==='open'&&c.end<=now())c.st='ready';
 const state=c.st==='ready'?`<b class="go">باز کن</b>`:c.st==='open'?`<b data-timer="${c.end}">${fmtDur((c.end-now())/1000)}</b>`:`<b>${fa(T.min)} دقیقه</b>`;
 return `<button class="chest ${c.t} ${c.st}" data-act="chest" data-i="${i}" aria-label="${T.n}"><img ${imgAttrs(A.chest,{cssWidth:56,eager:true})} alt=""><small>${T.n}</small>${state}</button>`}).join('')}</div>${S.chests.every(Boolean)?'<p class="hint">همهٔ جایگاه‌های صندوق پر است. یکی را باز کن تا بتوانی صندوق دیگری بگیری.</p>':!any?'<p class="hint">با هر پیروزی یک صندوق می‌گیری و با کشف هر مکان تازه، یک صندوق کشف فوری به دست می‌آری.</p>':''}`}
function chestAct(i){const c=S.chests[i];if(!c)return;const T=CHEST_T[c.t];
 if(c.st==='open'&&c.end<=now())c.st='ready';
 if(c.st==='ready')return openChest(i);
 const busy=S.chests.some(x=>x&&x.st==='open');
 if(c.st==='locked'){modal({title:T.n,body:`<div class="chest-info"><img ${imgAttrs(A.chest,{cssWidth:120,eager:true})} class="chest-big ${c.t}" alt=""><div><p><b>${fa(T.cards)} کارت</b> و ${fa(T.coins[0])} تا ${fa(T.coins[1])} سکه${T.gems?' و کمی فیروزه':''}.</p><p class="muted">باز شدن صندوق ${fa(T.min)} دقیقه طول می‌کشد؛ هم‌زمان فقط یک صندوق می‌تواند باز شود.</p></div></div>`,actions:[{t:busy?'یک صندوق در حال باز شدن است':'شروع باز کردن',cls:'gold',disabled:busy,close:1,fn:()=>{c.st='open';c.end=now()+T.min*60000;save();rerender();updateDots()}},{t:`باز کردن فوری — ${fa(gemsFor(T.min*60))} فیروزه`,cls:'ghost',close:1,fn:()=>openNow(i,T.min*60)}]});return}
 const left=(c.end-now())/1000;modal({title:T.n,body:`<div class="chest-info"><img ${imgAttrs(A.chest,{cssWidth:120,eager:true})} class="chest-big ${c.t}" alt=""><p>در حال باز شدن: <b data-timer="${c.end}">${fmtDur(left)}</b></p></div>`,actions:[{t:`باز کردن فوری — ${fa(gemsFor(left))} فیروزه`,cls:'gold',close:1,fn:()=>openNow(i,left)},{t:'صبر می‌کنم',cls:'ghost',close:1}]})}
function openNow(i,sec){const g=gemsFor(sec);if(S.gems<g){sfx('err');return toast('فیروزه‌ات کافی نیست؛ با انجام مأموریت یا جمع‌کردن فیروزه از معدن دوباره امتحان کن.','warn')}S.gems-=g;openChest(i)}
function rollChest(t){const T=CHEST_T[t];const owned=Object.keys(S.cards);const r={coins:rint(T.coins[0],T.coins[1]),gems:T.gems?rint(T.gems[0],T.gems[1]):0,cards:{},newCard:null};
 if(T.unlock){const need=[2,4,7,10];const locked=LOCKED_CARDS.filter(k=>!S.cards[k]);if(locked.length&&need.includes(visitedCount()))r.newCard=locked[0]}
 let left=T.cards;const kinds=Math.min(3,owned.length);for(let j=0;j<kinds;j++){const k=pick(owned);const n=j===kinds-1?left:Math.max(1,Math.round(left*rnd(.3,.55)));r.cards[k]=(r.cards[k]||0)+n;left-=n;if(left<=0)break}
 return r}
function applyChest(r){Object.entries(r.cards).forEach(([k,n])=>S.cards[k].n+=n);if(r.newCard)S.cards[r.newCard]={lvl:1,n:0};return grant({coins:r.coins,gems:r.gems},true)}
function chestReveal(t,r,got,extra=''){sfx('coin');buzz([20,40,20]);modal({cls:'reveal',body:`<div class="reveal-top"><img ${imgAttrs(A.chest,{cssWidth:120,eager:true})} class="chest-big ${t} pop" alt=""><h2>${CHEST_T[t].n}</h2></div>${rewardChips({coins:got.coins,gems:got.gems})}${got.lost?`<p class="warn-note">${fa(got.lost)} سکه به‌خاطر پر بودن خزانه جا نشد.</p>`:''}<div class="reveal-cards">${r.newCard?`<div class="rc new"><img ${imgAttrs(cardArt(r.newCard),{cssWidth:84,eager:true})} alt=""><b>${CARDS[r.newCard].n}</b><small>کارت تازه!</small></div>`:''}${Object.entries(r.cards).map(([k,n])=>`<div class="rc"><img ${imgAttrs(cardArt(k),{cssWidth:84,eager:true})} alt=""><b>${CARDS[k].n}</b><small>×${fa(n)}</small></div>`).join('')}</div>${extra}`,actions:[{t:'دریافت پاداش',cls:'gold',close:1}],onClose:rerender})}
function openChest(i){const c=S.chests[i];const r=rollChest(c.t);S.chests[i]=null;const got=applyChest(r);save();chestReveal(c.t,r,got);updateDots()}
function addChest(t){const i=S.chests.findIndex(c=>!c);if(i<0)return false;S.chests[i]={t,st:'locked'};return true}

/* ---------- daily ---------- */
function challengeReady(){rollDay();return CHALS.filter(c=>!S.day.claimed.includes(c.id)&&c.v()>=c.n).length}
function claimChal(id){const c=CHALS.find(x=>x.id===id);if(!c||S.day.claimed.includes(id)||c.v()<c.n)return;S.day.claimed.push(id);sfx('coin');grant(c.r);rerender()}
const dailyChestTaken=()=>S.base.dailyChest===today();
function takeDaily(){if(dailyChestTaken())return toast('هدیهٔ امروز را گرفته‌ای؛ فردا دوباره سر بزن.');S.base.dailyChest=today();const got=grant({coins:150+40*bLvl('th'),gems:3},true);sfx('coin');modal({cls:'reveal',body:`<div class="reveal-top"><img ${imgAttrs(A.chest,{cssWidth:120,eager:true})} class="chest-big gold pop" alt=""><h2>هدیهٔ روزانه</h2></div>${rewardChips(got)}<p class="muted center">فردا هم یک هدیه منتظرت است.</p>`,actions:[{t:'عالی',cls:'gold',close:1}],onClose:rerender})}

/* ---------- HOME ---------- */
function cafeRestaurantsSection(){
 const biz=PLACES.filter(p=>p.biz);
 return `<section class="block cafes-showcase" aria-label="کافه‌ها و رستوران‌های اصفهان">
  ${sectionH('کافه‌ها و رستوران‌های اصفهان',more('همه','go','data-to="city" data-sub="local"'),'منو و قیمت‌ها رو ببین و همکارهای محلی رو روی نقشه پیدا کن')}
  <div class="hscroll cafe-cards" style="gap:14px;padding-block:4px 10px">
   ${biz.map(p=>{
    const c=CATS[p.cat];
    const sub=getMenuSubState(p.id);
    const prods=getProducts(p.id);
    const meta=STORE_META[p.id]||{};
    return `<article class="card cafe-card" style="flex:0 0 280px;min-width:270px;max-width:320px;display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--line)">
     <div style="display:flex;gap:12px;align-items:center">
      <div style="width:54px;height:54px;border-radius:14px;overflow:hidden;flex:none;background:var(--surface2);border:1px solid var(--line)">
       <img ${imgAttrs(p.img?(A[p.img]||p.img):A.p_bazaar,{cssWidth:54})} style="width:100%;height:100%;object-fit:cover" alt="">
      </div>
      <div style="flex:1;min-width:0">
       <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
        <span class="pill" style="font-size:.7rem;padding:2px 8px;--c:${c.c}">${icon(c.ic)} ${c.n}</span>
        ${sub.active?`<span class="pill" style="font-size:.68rem;background:var(--teal-soft);color:var(--teal2);font-weight:900">اشتراک فعال</span>`:''}
       </div>
       <h3 style="margin:4px 0 2px;font-size:1.02rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.n)}</h3>
       <small class="muted" style="display:block;font-size:.74rem">${meta.hours||esc(p.d)}</small>
      </div>
     </div>
     <p style="margin:0;font-size:.82rem;color:var(--muted);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.d)}</p>
     <div style="display:flex;justify-content:space-between;align-items:center;font-size:.76rem;color:var(--muted);border-top:1px dashed var(--line);padding-top:8px">
      <span>${icon('list')} ${fa(prods.length)} محصول</span>
      <span>${icon('walk')} ${fmtDist(dist(p))}</span>
     </div>
     <div class="row" style="gap:6px;margin-top:2px">
      <button class="btn gold sm grow" data-act="viewMenu" data-id="${p.id}">${icon('book')} مشاهده منو</button>
      <button class="btn ghost sm" data-act="manageMenu" data-id="${p.id}" title="مدیریت اشتراک و منو">${icon('settings')}</button>
     </div>
    </article>`;
   }).join('')}
  </div>
 </section>`;
}
function renderHome(){rollDay();const el=$('#scr-home');const rec=recommend();const LV=lvlInfo();
 const here=PLACES.find(p=>unlockedPlace(p)&&dist(p)<=18&&!visitedToday(p.id));
 const top=here?{p:here,why:['همین‌جایی']}:rec.length?rec[(S.recSkip||0)%Math.min(rec.length,5)]:null;
 const q=activeQuest();
 el.innerHTML=`<div class="wrap home">
 <div class="greet"><div class="greet-main"><small>${greetWord()}${S.streak.n>1?` — ${icon('fire')} ${fa(S.streak.n)} روز پیاپی`:''}</small><h1>${esc(S.name||'کاشف')}، امروز کجا بریم؟</h1></div><div class="greet-lvl" aria-label="سطح کاشف"><div class="gl-top"><b>سطح ${fa(LV.l)}</b><small>${fa(LV.x)} از ${fa(LV.need)} تجربه</small></div><i class="xpbar"><i style="width:${Math.round(LV.x/LV.need*100)}%"></i></i></div></div>
 ${readyStrip()}
 <div class="home-grid">
  ${top?heroPlace(top,!!here):`<article class="card empty-state hero-place"><div class="es-ic">${icon('check')}</div><h2>فعلاً پیشنهاد تازه‌ای نداریم</h2><p>فردا دوباره سر بزن؛ تا اون موقع می‌تونی مأموریت‌ها رو انجام بدی یا وارد نبرد بشی.</p></article>`}
  ${playCard()}
  ${routeCard()}
  ${challengeCard()}
  ${q?`<article class="card quest-mini">${sectionH('مأموریت فعال',more('همه','go','data-to="city" data-sub="quests"'))}${questRow(q)}</article>`:''}
 </div>
 ${renderHomeSubBox()}
 ${cafeRestaurantsSection()}
 ${rec.length>1?`<section class="block">${sectionH('نزدیک تو',more('نقشه','go','data-to="city" data-sub="map"'),'بر اساس فاصله و علاقه‌هایت')}<div class="hscroll nearby">${rec.filter(r=>!top||r.p.id!==top.p.id).slice(0,8).map(r=>placeTile(r)).join('')}</div></section>`:''}
 <section class="block">${sectionH('تجربهٔ کاشفان',more('بیشتر','go','data-to="club" data-sub="feed"'))}<div class="hscroll feed-strip">${FEED.slice(0,5).map(f=>`<button class="fp" data-act="openPlace" data-id="${f.pl}"><img ${imgAttrs(A[f.img],{cssWidth:128})} alt=""><span><b>${PL[f.pl].n}</b><small>${esc(f.t)}</small><em>${esc(f.u)} — ${icon('heart')} ${fa(f.l)}</em></span></button>`).join('')}</div></section>
 <p class="foot-note">${icon('shield')}<span>موقع راه‌رفتن به گوشی نگاه نکن. وقتی رسیدی و ایستادی، حضورت رو ثبت کن.</span></p>
 </div>`;
}
function heroPlace(top,here){const p=top.p,r=placeRewards(p),d=dist(p);const first=!S.visits[p.id];
 return `<article class="card hero-place" style="--c:${CATS[p.cat].c}"><div class="hp-img">${p.img?`<img ${imgAttrs(A[p.img],{cssWidth:380,sizes:'(max-width: 700px) calc(100vw - 32px), 380px',priority:true})} alt="">`:`<div class="hp-ph">${icon(CATS[p.cat].ic)}</div>`}<span class="tag">${icon(here?'pin':'sparkle')} ${here?'همین‌جایی':visitedCount()?'پیشنهاد امروز':'قدم اول'}</span>${first?`<span class="tag chest-tag"><img ${imgAttrs(A.chest,{cssWidth:24,eager:true})} alt="">صندوق کشف</span>`:''}</div>
 <div class="hp-body"><div class="hp-tags">${catTag(p)}${top.why.map(w=>`<span class="why">${w}</span>`).join('')}</div><h2>${p.n}</h2><p>${p.d}</p>
 <div class="meta"><span>${icon('walk')} ${here?'رسیده‌ای':fmtDist(d)+' — حدود '+fa(walkMin(d))+' دقیقه پیاده'}</span></div>
 <div class="hp-rw"><small>پاداش ثبت حضور</small>${rewardChips({xp:r.xp,coins:r.coins,dp:r.dp})}</div>
 <div class="row">${here?`<button class="btn gold grow" data-act="checkin" data-id="${p.id}">${icon('pin')} ثبت حضور</button>`:`<button class="btn gold grow" data-act="openPlace" data-id="${p.id}">${icon('nav')} مسیر روی نقشه</button>`}<button class="btn ghost" data-act="placeInfo" data-id="${p.id}">درباره</button>${here?'':`<button class="icon-btn soft" data-act="nextRec" aria-label="پیشنهاد دیگر" title="پیشنهاد دیگر">${icon('refresh')}</button>`}</div></div></article>`}
function playCard(){const L=league();const lg=LEAGUES[L],nx=LEAGUES[L+1];const ready=S.chests.filter(c=>c&&(c.st==='ready'||(c.st==='open'&&c.end<=now()))).length;const opening=S.chests.find(c=>c&&c.st==='open'&&c.end>now());const first=S.combat.arena.played+S.combat.siege.played===0;
 return `<article class="card play-card" style="--lc:${lg.c}"><div class="pc-bg" style="background-image:${bgUrl(CA.arena,192)}"></div>
 <div class="pc-top"><div class="league"><img ${imgAttrs(A.trophy,{cssWidth:46,eager:true})} alt=""><span><small>لیگ ${fa(L+1)}</small><b>${lg.n}</b></span></div><div class="tro"><b>${fa(S.trophies)} <small>کاپ</small></b>${nx?progress(S.trophies-lg.min,nx.min-lg.min,'gold'):''}<small>${nx?fa(nx.min-S.trophies)+' کاپ تا «'+nx.n+'»':'بالاترین لیگ'}</small></div></div>
 <div class="pc-art" aria-hidden="true"><img class="u1" ${imgAttrs(CA.golem,{cssWidth:120})} alt=""><img class="u2" ${imgAttrs(CA.archer,{cssWidth:100})} alt=""><img class="u3" ${imgAttrs(CA.mage,{cssWidth:100})} alt=""></div>
 <div class="pc-cta"><button class="btn gold xl" data-act="battle" data-mode="arena">${icon('swords')} نبرد</button><button class="btn blue" data-act="battle" data-mode="siege">${icon('castle')} محاصره</button></div>
 <button class="pc-foot" data-act="go" data-to="battle">${first?`${icon('sparkle')} اولین نبردت با یک حریف ساده‌تره`:ready?`<img ${imgAttrs(A.chest,{cssWidth:24,eager:true})} alt=""> ${fa(ready)} صندوق آمادهٔ باز شدن`:opening?`<img ${imgAttrs(A.chest,{cssWidth:24,eager:true})} alt=""> صندوق بعدی: <b data-timer="${opening.end}">${fmtDur((opening.end-now())/1000)}</b>`:`${icon('cards')} دسته، کارت‌ها و صندوق‌ها`} ${icon('chevl')}</button></article>`}
function routeCard(){const st=todayRoute();if(!st.length)return'';const done=st.filter(visitedToday).length;const left=routeLen(st);
 return `<article class="card route-card">${sectionH('مسیر پیشنهادی امروز',`<button class="icon-btn soft" data-act="newRoute" aria-label="مسیر دیگر" title="مسیر دیگر">${icon('refresh')}</button>`,done>=st.length?'مسیر امروز رو کامل کردی!':fmtDist(left)+' پیاده‌روی — حدود '+fa(walkMin(left))+' دقیقه')}
 <ol class="route">${st.map((id,i)=>{const p=PL[id],v=visitedToday(id);return `<li class="${v?'done':''}"><span class="rn">${v?icon('check'):fa(i+1)}</span>${placeThumb(p,'sm')}<button class="rt" data-act="openPlace" data-id="${id}"><b>${p.n}</b><small>${CATS[p.cat].n}${!S.visits[id]?' — صندوق کشف':''}</small></button></li>`}).join('')}</ol>
 ${done<st.length?`<button class="btn teal wide" data-act="showRoute">${icon('route')} شروع مسیر</button>`:''}</article>`}
function challengeCard(){const n=S.day.claimed.length;return `<article class="card daily">${sectionH('چالش‌های امروز',`<span class="count">${fa(n)}/${fa(CHALS.length)}</span>`)}<div class="chal-list">${CHALS.map(c=>{const v=Math.min(c.v(),c.n),done=S.day.claimed.includes(c.id),ready=!done&&v>=c.n;return `<div class="chal ${done?'done':''} ${ready?'ready':''}"><span class="ci">${done?icon('check'):icon(c.ic)}</span><div class="chal-t"><b>${c.t}</b>${done?'':progress(v,c.n,ready?'gold':'')}</div>${done?`<small class="ok">انجام شد</small>`:ready?`<button class="btn gold sm" data-act="claimChal" data-id="${c.id}">دریافت</button>`:`<span class="mini-rw">${c.r.coins?IC.coin+fa(c.r.coins):IC.gem+fa(c.r.gems)}</span>`}</div>`}).join('')}</div></article>`}
function renderHomeSubBox(){
 const time=now();
 const businesses=PLACES.filter(p=>p.biz);
 const selected=businesses.find(p=>p.id===S.currentSubBizSid)||businesses[0];
 if(!selected)return '';
 const states=[selected,...businesses.filter(p=>p!==selected)].map(place=>({place,...getMenuSubState(place.id,time)}));
 const current=states.find(state=>state.active);
 const previous=states[0].expired?states[0]:states.filter(state=>state.expired)
  .sort((a,b)=>b.expired.end-a.expired.end)[0];
 const sid=(current||previous||states[0]).place.id;
 const refreshAt=Math.min(...states.flatMap(({active,upcoming})=>[active?.end??Infinity,upcoming[0]?.start??Infinity]));
 const heading=current?'پنل مدیریت کسب‌وکار':previous?'اشتراک کسب‌وکارت به پایان رسیده':'کسب‌وکارت را به اصفهان معرفی کن';
 const description=current?esc(current.place.n):previous?
  `با تمدید اشتراک «${esc(previous.place.n)}»، دوباره به پنل مدیریت دسترسی پیدا کن.`:
  'با منوی دیجیتال، کد QR و باشگاه مشتریان، کسب‌وکارت را به بازیکنان اصفهان معرفی کن.';
 return `<section class="sub-section-home block card home-merchant home-merchant--${current?'active':previous?'expired':'offer'}" aria-labelledby="homeMerchantTitle"${Number.isFinite(refreshAt)?` data-refresh-at="${refreshAt}"`:''}>
  <div class="home-merchant-head">
   <span class="home-merchant-icon" aria-hidden="true">${icon('store')}</span>
   <div class="home-merchant-copy"><h2 id="homeMerchantTitle">${heading}</h2><p>${description}</p></div>
   <button type="button" class="btn gold" data-act="${current?'openAdmin':'partner'}" data-sid="${sid}">${current?'ورود به پنل مدیریت':previous?'تمدید اشتراک':'همکاری با ما'}</button>
  </div>
  ${current?`<div class="home-merchant-validity"><b>اشتراکت فعاله${current.curPlan?' · '+esc(current.curPlan.name):''}</b>
   <small data-sub-end="${current.active.end}">${homeSubRemaining(current.active.end,time)}</small></div>
  <div class="home-merchant-actions">
   <button type="button" class="btn ghost" data-act="viewMenu" data-id="${sid}">${icon('book')} مشاهده منو</button>
   <button type="button" class="btn ghost" data-act="mQrPrint" data-sid="${sid}">${icon('qr')} استند QR</button>
   <button type="button" class="btn ghost" data-act="partner" data-sid="${sid}">${icon('gift')} مدیریت اشتراک</button>
  </div>`:''}
 </section>`;
}
function homeSubRemaining(end,time){
 const days=Math.floor((end-time)/864e5);
 return `زمان باقی‌مانده: ${days?fa(days)+' روز':fmtDur((end-time)/1000)}`;
}
function placeTile(r){const p=r.p;return `<button class="tile" data-act="openPlace" data-id="${p.id}" style="--c:${CATS[p.cat].c}">${placeThumb(p)}${!S.visits[p.id]?`<i class="tile-chest"><img ${imgAttrs(A.chest,{cssWidth:24})} alt="صندوق کشف"></i>`:''}<span class="tile-b"><b>${p.n}</b><small>${icon(CATS[p.cat].ic)} ${fmtDist(dist(p))}${r.why[0]?' — '+r.why[0]:''}</small></span></button>`}
function greetWord(){const hr=new Date().getHours();return hr<5?'شب بخیر':hr<12?'صبح بخیر':hr<17?'روز بخیر':hr<20?'عصر بخیر':'شب بخیر'}

/* ---------- onboarding ---------- */
function onboarding(step=0){const pick=new Set(S.interests);
 const ov=h(`<div class="onboard" role="dialog" aria-modal="true" aria-label="شروع"></div>`);document.body.appendChild(ov);
 const dots=n=>`<div class="ob-dots">${[0,1,2].map(i=>`<i class="${i===n?'on':''}"></i>`).join('')}</div>`;
 const draw=()=>{ov.dataset.step=step;ov.innerHTML=step===0?`<div class="ob-art" style="background-image:${bgUrl(A.key,Math.min(innerWidth,560))}"></div><div class="ob-card">${dots(0)}<span class="ob-k">${icon('dome')} اصفهان — شهر قابل بازی</span><h1>اصفهان رو کشف کن،<br><span>وارد بازی شو.</span></h1><p>مکان‌های شهر رو بگرد، مأموریت‌ها رو انجام بده و برای نبرد آماده شو. هر کشف برات پاداش داره و با گشت‌وگذار بیشتر، کارت‌های تازه باز می‌کنی.</p><button class="btn gold xl wide" data-ob="next">شروع کنیم ${icon('arrow')}</button><button class="link" data-ob="import">${icon('upload')} بازیابی پیشرفت ذخیره‌شده</button></div>`
 :step===1?`<div class="ob-card wide">${dots(1)}<h2>کمی از خودت بگو</h2><p class="muted">با توجه به انتخاب‌هات، مکان‌ها و مسیرهایی رو پیشنهاد می‌دیم که بیشتر به سلیقه‌ات می‌خورن.</p><label class="field"><span>دوست داری با چه اسمی صدات کنیم؟</span><input id="obName" maxlength="20" value="${esc(S.name)}" placeholder="مثلاً آرش" autocomplete="nickname"></label><span class="field-l">چه جاهایی رو بیشتر دوست داری؟ <small>هر تعداد گزینه خواستی انتخاب کن</small></span><div class="int-grid">${INTERESTS.map(i=>`<button class="int ${pick.has(i.k)?'on':''}" data-int="${i.k}" aria-pressed="${pick.has(i.k)}" style="--c:${CATS[i.k].c}"><span>${intArt(i.k)}</span><em>${i.n}</em><i>${icon('check')}</i></button>`).join('')}</div><button class="btn gold xl wide" data-ob="next">ادامه ${icon('arrow')}</button></div>`
 :`<div class="ob-card wide">${dots(2)}<h2>بازی این‌طوری پیش می‌ره</h2><ol class="ob-loop"><li><span class="s1">${icon('pin')}</span><div><b>۱. شهر رو کشف کن</b><small>روی نقشه یک مکان انتخاب کن و وقتی رسیدی، «ثبت حضور» رو بزن تا پاداش و صندوق کشف بگیری. بعضی مکان‌ها یک پرسش فرهنگی هم دارن.</small></div></li><li><span class="s2">${icon('castle')}</span><div><b>۲. پایگاهت رو بساز</b><small>با سکه ساختمان‌هات رو ارتقا بده. برای ارتقای تالار فرمانروا هم امتیاز کشف لازم داری؛ پس شهر رو بگرد!</small></div></li><li><span class="s3">${icon('swords')}</span><div><b>۳. وارد نبرد شو</b><small>با کارت‌هات در آوردگاه بجنگ یا به پایگاه حریف حمله کن؛ کاپ بگیر و به لیگ‌های بالاتر برس.</small></div></li></ol><p class="safety">${icon('shield')}<span>موقعیتت روی نقشه در این نسخهٔ نمایشی شبیه‌سازی می‌شه. بیرون از بازی، موقع راه رفتن برای ایمنی به گوشی نگاه نکن.</span></p><button class="btn gold xl wide" data-ob="done">بزن بریم ${icon('arrow')}</button></div>`};
 draw();requestAnimationFrame(()=>$('button,input',ov)?.focus());
 ov.addEventListener('click',e=>{const c=e.target.closest('[data-int]');if(c){const k=c.dataset.int;pick.has(k)?pick.delete(k):pick.add(k);c.classList.toggle('on');c.setAttribute('aria-pressed',pick.has(k));return}
  const b=e.target.closest('[data-ob]');if(!b)return;const a=b.dataset.ob;
  if(a==='import')return importSave();
  if(step===1){S.name=($('#obName',ov).value||'').trim().slice(0,20);S.interests=[...pick]}
  if(a==='next'){step++;draw();$('button,input',ov)?.focus()}
  if(a==='done'){S.onboarded=true;S.route=null;save();ov.remove();renderHUD();go('home');scheduleIdleBaseWarmup()}})}

/* ---------- quests ---------- */
const stepDone=s=>s.k==='visit'?(!!S.visits[s.pl]&&(!s.quiz||S.quiz[s.pl]!==undefined)):s.k==='walk'?S.walk>=s.n:s.k==='photo'?S.posts.filter(p=>p.st==='ok'&&p.img).length>=s.n:false;
const questUnlocked=q=>!q.lock||plLvl()>=q.lock;
const questComplete=q=>q.steps.every(stepDone);
function questReady(){return QUESTS.filter(q=>questUnlocked(q)&&!S.questClaim[q.id]&&questComplete(q)).length}
function activeQuest(){return QUESTS.filter(q=>questUnlocked(q)&&!S.questClaim[q.id]).sort((a,b)=>b.steps.filter(stepDone).length/b.steps.length-a.steps.filter(stepDone).length/a.steps.length)[0]}
function activeQuestTargets(){const t=[];QUESTS.forEach(q=>{if(!questUnlocked(q)||S.questClaim[q.id])return;const s=q.steps.find(x=>!stepDone(x)&&x.k==='visit');if(s)t.push(s.pl)});return t}
function questRow(q){const done=q.steps.filter(stepDone).length;const next=q.steps.find(s=>!stepDone(s));
 return `<div class="qrow"><img ${imgAttrs(A[q.img],{cssWidth:56,eager:true})} alt=""><div class="qr-b"><b>${q.t}</b>${progress(done,q.steps.length,'teal')}<small>${next?'قدم بعدی: '+next.t:'کامل شد؛ پاداش را بگیر'}</small></div>${!next&&!S.questClaim[q.id]?`<button class="btn gold sm" data-act="claimQuest" data-id="${q.id}">دریافت</button>`:next&&next.k==='visit'?`<button class="btn blue sm" data-act="openPlace" data-id="${next.pl}">${icon('nav')} برو</button>`:next&&next.k==='photo'?`<button class="btn blue sm" data-act="post">${icon('camera')} ثبت</button>`:''}</div>`}
function claimQuest(id){const q=QUESTS.find(x=>x.id===id);if(!q||S.questClaim[id]||!questComplete(q))return;S.questClaim[id]=1;const got=grant({xp:q.xp,gems:q.gems,dp:q.dp},true);sfx('win');
 modal({cls:'celebrate',body:`<div class="celebrate-img"><img ${imgAttrs(A[q.img],{cssWidth:180,eager:true})} alt=""></div><h2>مأموریت «${q.t}» کامل شد</h2>${rewardChips(got)}${q.real?`<p class="muted center">${icon('gift')} پاداش این مأموریت: ${q.real} (در نسخهٔ نمایشی، کد تخفیف واقعی صادر نمی‌شه)</p>`:''}`,actions:[{t:'عالی',cls:'gold',close:1}],onClose:rerender})}

/* ---------- city screen ---------- */
const MV={s:1,x:0,y:0,min:.3,ready:false};let mapFilter='all',selPlace=null,walking=null,showRoute=false;
function renderCity(){const el=$('#scr-city');const sub=SUB.city;
 if(!el.dataset.built){el.innerHTML=`<div class="city"><div class="city-top"></div><div class="city-body"></div></div>`;el.dataset.built=1}
 el.dataset.sub=sub;
 $('.city-top',el).innerHTML=seg('city',[['map','نقشه','map'],['quests','مأموریت‌ها','flag',questReady()>0],['local','همکاران محلی','store']],sub,'floating')+(sub==='map'?'<div class="map-filters hscroll" id="mapFilters"></div>':'');
 const body=$('.city-body',el);body.dataset.sub=sub;
 if(sub==='map'){if(!$('#mapWrap',body))buildMap(body);else{drawPins();placeCard()} fitMapSoon()}
 else{body.innerHTML=sub==='quests'?questsView():localView();el.scrollTop=0}
}
function questsView(){const list=QUESTS.map(q=>({q,lock:!questUnlocked(q),claimed:!!S.questClaim[q.id],done:q.steps.filter(stepDone).length})).sort((a,b)=>(a.claimed-b.claimed)||(a.lock-b.lock)||(b.done/b.q.steps.length-a.done/a.q.steps.length));
 return `<div class="wrap list-page">${sectionH('مأموریت‌های شهری','',`هر مأموریت تو را قدم‌به‌قدم به چند مکان مرتبط می‌برد. ${fa(Object.keys(S.questClaim).length)} از ${fa(QUESTS.length)} انجام شده.`)}<div class="quest-grid">${list.map(({q,lock,claimed,done})=>{const ready=!lock&&!claimed&&questComplete(q);
 return `<article class="card quest ${lock?'locked':''} ${claimed?'claimed':''} ${ready?'ready':''}"><div class="q-img"><img ${imgAttrs(A[q.img],{cssWidth:380,sizes:'(max-width: 700px) calc(100vw - 32px), 380px'})} alt="">${lock?`<span class="tag">${icon('lock')} نیازمند سطح ${fa(q.lock)} کاشف</span>`:claimed?`<span class="tag ok">${icon('check')} انجام شد</span>`:`<span class="tag">${fa(done)} از ${fa(q.steps.length)} قدم</span>`}</div><div class="q-body"><h3>${q.t}</h3><p>${q.story}</p>${lock?'':progress(done,q.steps.length,'teal')}<ol class="steps">${q.steps.map(s=>{const d=stepDone(s);return `<li class="${d?'done':''}"><span>${d?icon('check'):icon(s.k==='visit'?'pin':s.k==='walk'?'walk':'camera')}</span>${s.k==='visit'&&!lock&&!d?`<button class="link" data-act="openPlace" data-id="${s.pl}">${s.t}</button>`:s.k==='photo'&&!lock&&!d?`<button class="link" data-act="post">${s.t}</button>`:`<em>${s.t}</em>`}</li>`}).join('')}</ol><div class="q-foot">${rewardChips({xp:q.xp,gems:q.gems,dp:q.dp})}${ready?`<button class="btn gold wide" data-act="claimQuest" data-id="${q.id}">${icon('gift')} دریافت پاداش</button>`:''}</div>${q.real?`<small class="muted">${icon('gift')} پیشنهاد نمونهٔ همکاران: ${q.real}</small>`:''}</div></article>`}).join('')}</div></div>`}
function localView(){const biz=PLACES.filter(p=>p.biz);return `<div class="wrap list-page">${sectionH('همکاران محلی','',`کافه‌ها، رستوران‌ها و فروشگاه‌های همکار برای حضور تو پیشنهاد دارند. خرید هیچ‌وقت اجباری نیست.`)}
 <div class="card sponsor"><img ${imgAttrs(A.p_bazaar,{cssWidth:72})} alt=""><div><span class="ad-tag">تبلیغ</span><b>هفتهٔ صنایع‌دستی قیصریه</b><p>قلمکار، مس و مینا؛ بازدید از بازار قیصریه این هفته صندوق کشف دارد.</p><button class="btn ghost sm" data-act="openPlace" data-id="qeysarieh">${icon('pin')} نمایش روی نقشه</button></div></div>
 <div class="biz-grid">${biz.map(p=>{const o=OFFERS[p.id];const here=visitedToday(p.id),used=S.redeemed[p.id]===today();return `<article class="card biz" style="--c:${CATS[p.cat].c}"><div class="biz-h">${placeThumb(p,'sm')}<div><b>${p.n}</b><small>${CATS[p.cat].n} — ${fmtDist(dist(p))}</small></div><span class="partner">همکار</span></div><p>${p.d}</p><div class="offer">${icon('gift')}<div><b>${o.t}</b><small>${o.b}${o.grant&&bLvl('bazaar')>1?' — +'+fa((bazaarMul()-1)*100)+'٪ با بازارچه':''}</small></div></div>${used?`<button class="btn ghost wide" disabled>${icon('check')} امروز استفاده شد</button>`:here?`<button class="btn gold wide" data-act="redeem" data-id="${p.id}">دریافت پیشنهاد</button>`:`<button class="btn blue wide" data-act="openPlace" data-id="${p.id}">${icon('nav')} برو و ثبت حضور کن</button>`}<div class="row" style="margin-top:8px;gap:6px"><button class="btn ghost sm grow" data-act="viewMenu" data-id="${p.id}">${icon('book')} منوی دیجیتال</button><button class="btn ghost sm" data-act="manageMenu" data-id="${p.id}" title="مدیریت و اشتراک منو">${icon('settings')}</button></div></article>`}).join('')}</div>
 <p class="note">${icon('info')} پیشنهادهای همکار با برچسب «تبلیغ» مشخص شده‌اند و ترتیب نمایش مکان‌ها را تغییر نمی‌دهند. در این نسخهٔ نمایشی، کسب‌وکارها نمونه‌اند و تخفیف واقعی صادر نمی‌شود.</p>
 <div class="card partner-cta"><span class="pc-ic">${icon('store')}</span><div><b>کسب‌وکار محلی داری؟</b><p>با اشتراک منوی دیجیتال و کد QR اختصاصی، کسب‌وکارت رو به بازیکنان شهر معرفی کن.</p></div><button class="btn gold" data-act="partner">اشتراک و مدیریت منو</button></div></div>`}
function redeem(id){const o=OFFERS[id];if(!visitedToday(id))return toast('برای دریافت پیشنهاد، اول حضورت رو در همین مکان ثبت کن.','warn');if(S.redeemed[id]===today())return;S.redeemed[id]=today();
 if(o.buff)S.buffs.push({k:o.buff.k,m:o.buff.m,end:now()+o.buff.h*3600000,l:o.buff.l});
 const got=o.grant?grant({coins:Math.round(o.grant.coins*bazaarMul())},true):{};save();sfx('coin');
 modal({title:'پیشنهاد فعال شد',body:`<p><b>${o.t}</b></p><p>${o.b}</p>${got.coins?rewardChips(got):''}<p class="muted">در نسخهٔ نمایشی کد تخفیف واقعی صادر نمی‌شه؛ در نسخهٔ نهایی، فروشنده کد رو تأیید می‌کنه.</p>`,actions:[{t:'باشه',cls:'gold',close:1}],onClose:rerender})}

/* ---------- map ---------- */
function buildMap(body){body.innerHTML=`<div class="map-layout"><div class="map-wrap" id="mapWrap"><div class="map-stage" id="mapStage"><img class="map-img" ${imgAttrs(A.map,{cssWidth:768,sizes:'768px',eager:true})} alt="نقشهٔ مصور اصفهان" draggable="false"><svg class="map-route" id="mapRoute" viewBox="0 0 ${CITY.w} ${CITY.h}"></svg><svg class="map-plan" id="mapPlan" viewBox="0 0 ${CITY.w} ${CITY.h}"></svg><div id="pins"></div><div class="me-pin" id="meMarker" aria-label="موقعیت تو"><span><img ${imgAttrs(A.hero,{cssWidth:40,eager:true})} alt=""></span></div></div>
 
 <div class="map-ctrl"><button class="icon-btn" data-act="mapZoom" data-d="1" aria-label="بزرگ‌نمایی">${icon('plus')}</button><button class="icon-btn" data-act="mapZoom" data-d="-1" aria-label="کوچک‌نمایی">${icon('minus')}</button><button class="icon-btn" data-act="mapMe" aria-label="موقعیت من">${icon('locate')}</button><button class="icon-btn" data-act="toggleRoute" id="routeBtn" aria-label="مسیر پیشنهادی امروز" aria-pressed="false">${icon('route')}</button></div>
 <div class="sim-note">${icon('info')} موقعیت شبیه‌سازی‌شده</div>
 <div class="place-card" id="placeCard" hidden></div><div class="walk-ov" id="walkOv" hidden></div></div>
 <aside class="map-side" id="mapSide"></aside></div>`;
 bindMap();drawPins();placeCard();}
function filterChips(){const items=[['all','همه','compass'],...Object.entries(CATS).filter(([k])=>k!=='hidden'||plLvl()>=3).map(([k,c])=>[k,c.n,c.ic])];return items.map(([k,t,ic])=>`<button class="chip ${mapFilter===k?'on':''}" data-act="mapFilter" data-k="${k}" aria-pressed="${mapFilter===k}" style="--c:${k==='all'?'var(--primary)':CATS[k].c}">${icon(ic)}${t}</button>`).join('')}
function drawPins(){const pins=$('#pins');if(!pins)return;$('#mapFilters').innerHTML=filterChips();const qs=new Set(activeQuestTargets());const rt=showRoute?todayRoute():[];
 pins.innerHTML=PLACES.filter(p=>unlockedPlace(p)&&(mapFilter==='all'||p.cat===mapFilter||rt.includes(p.id))).map(p=>{const v=S.visits[p.id],c=CATS[p.cat],ri=rt.indexOf(p.id);return `<button class="pin ${v?'seen':''} ${visitedToday(p.id)?'today':''} ${qs.has(p.id)?'quest':''} ${selPlace===p.id?'sel':''} ${ri>=0?'in-route':''}" style="left:${p.x}px;top:${p.y}px;--c:${c.c}" data-act="pin" data-id="${p.id}" aria-label="${p.n}${v?'، کشف‌شده':''}"><span class="pin-h">${ri>=0?`<b>${fa(ri+1)}</b>`:icon(c.ic)}</span>${v?`<i class="pin-ok">${icon('check')}</i>`:!S.visits[p.id]&&qs.has(p.id)?`<i class="pin-q">${icon('flag')}</i>`:''}<em>${p.n}</em></button>`}).join('');
 const plan=$('#mapPlan');if(plan){if(rt.length){let pts=[S.me,...rt.map(id=>PL[id])];plan.innerHTML=`<polyline points="${pts.map(p=>p.x+','+p.y).join(' ')}"/>`}else plan.innerHTML=''}
 const rb=$('#routeBtn');if(rb){rb.classList.toggle('on',showRoute);rb.setAttribute('aria-pressed',showRoute)}
 drawMe();drawSide();drawPeek()}
function drawMe(){const m=$('#meMarker');if(m){m.style.left=S.me.x+'px';m.style.top=S.me.y+'px'}}
function sideItem(r){return `<button class="side-item ${selPlace===r.p.id?'on':''}" data-act="openPlace" data-id="${r.p.id}" style="--c:${CATS[r.p.cat].c}">${placeThumb(r.p,'sm')}<span><b>${r.p.n}</b><small>${fmtDist(dist(r.p))}${r.why[0]?' — '+r.why[0]:''}</small></span>${!S.visits[r.p.id]?`<i class="tiny-chest"><img ${imgAttrs(A.chest,{cssWidth:20})} alt="صندوق کشف"></i>`:S.visits[r.p.id]?`<i class="tiny-ok">${icon('check')}</i>`:''}</button>`}
function drawSide(){const side=$('#mapSide');if(!side)return;const rec=recommend().filter(r=>mapFilter==='all'||r.p.cat===mapFilter).slice(0,8);const rt=todayRoute();
 side.innerHTML=`<div class="side-stats"><span><b>${fa(visitedCount())}</b><small>از ${fa(PLACES.filter(unlockedPlace).length)} مکان کشف‌شده</small></span><span><b>${faD(S.walk/1000)}</b><small>کیلومتر پیاده</small></span></div>
 <div class="side-sec"><div class="sec-h"><h3>مسیر امروز</h3><button class="link" data-act="toggleRoute">${showRoute?'پنهان کن':'نمایش روی نقشه'}</button></div>${rt.map((id,i)=>`<button class="side-item ${visitedToday(id)?'done':''}" data-act="openPlace" data-id="${id}"><span class="rn">${visitedToday(id)?icon('check'):fa(i+1)}</span><span><b>${PL[id].n}</b><small>${CATS[PL[id].cat].n}</small></span></button>`).join('')}</div>
 <div class="side-sec"><h3>پیشنهادهای نزدیک</h3>${rec.length?rec.map(sideItem).join(''):'<p class="muted">مکان تازه‌ای برای کشف در این دسته باقی نمانده.</p>'}</div>`}
function drawPeek(){const pk=$('#mapPeek');if(!pk)return;const rec=recommend().filter(r=>mapFilter==='all'||r.p.cat===mapFilter).slice(0,8);pk.hidden=!!selPlace||!!walking;
 pk.innerHTML=rec.length?`<div class="hscroll">${rec.map(r=>`<button class="peek-it" data-act="openPlace" data-id="${r.p.id}" style="--c:${CATS[r.p.cat].c}">${placeThumb(r.p,'sm')}<span><b>${r.p.n}</b><small>${fmtDist(dist(r.p))}${!S.visits[r.p.id]?' — صندوق کشف':''}</small></span></button>`).join('')}</div>`:''}
function applyMV(){const st=$('#mapStage');if(!st)return;const w=$('#mapWrap');const W=w.clientWidth,H=w.clientHeight;const mw=CITY.w*MV.s,mh=CITY.h*MV.s;
 MV.x=mw<=W?(W-mw)/2:clamp(MV.x,W-mw,0);MV.y=mh<=H?(H-mh)/2:clamp(MV.y,H-mh,0);
 st.style.transform=`translate(${MV.x}px,${MV.y}px) scale(${MV.s})`;st.style.setProperty('--inv',1/MV.s);w.classList.toggle('labels',MV.s>=1.15)}
function fitMap(center){const w=$('#mapWrap');if(!w||!w.clientWidth)return;const W=w.clientWidth,H=w.clientHeight;MV.min=Math.min(W/CITY.w,H/CITY.h);if(!MV.ready){MV.s=clamp(Math.max(W/CITY.w,H/CITY.h)*(W<700?1.25:1),MV.min,2.4);MV.ready=true;center=center||S.me}if(center)centerOn(center);else applyMV()}
function fitMapSoon(){requestAnimationFrame(()=>fitMap())}
function centerOn(p,s){const w=$('#mapWrap');if(!w)return;if(s)MV.s=clamp(s,MV.min,2.4);const card=$('#placeCard');let off=0,cx=w.clientWidth/2;if(card&&!card.hidden){const side=innerHeight<=500&&innerWidth>innerHeight;if(side){const cb=card.getBoundingClientRect(),wb=w.getBoundingClientRect();const onRight=(cb.left+cb.width/2)>(wb.left+wb.width/2);cx=onRight?(w.clientWidth-card.offsetWidth)/2:(w.clientWidth+card.offsetWidth)/2}else if(innerWidth<700)off=card.offsetHeight}MV.x=cx-p.x*MV.s;MV.y=(w.clientHeight-off)/2-p.y*MV.s+(off?0:20);applyMV()}
function zoomAt(f,cx,cy){const w=$('#mapWrap');const r=w.getBoundingClientRect();cx=cx??r.width/2;cy=cy??r.height/2;const ns=clamp(MV.s*f,MV.min,2.4);const k=ns/MV.s;MV.x=cx-(cx-MV.x)*k;MV.y=cy-(cy-MV.y)*k;MV.s=ns;applyMV()}
let mapDragged=0;
function bindMap(){const w=$('#mapWrap');const pts=new Map();let start=null,pinch=null;
 w.addEventListener('pointerdown',e=>{if(e.target.closest('.place-card,.map-ctrl,.map-filters,.walk-ov,.map-peek'))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});start={x:e.clientX,y:e.clientY,mx:MV.x,my:MV.y,moved:false};if(pts.size===2){const[a,b]=[...pts.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),s:MV.s}}});
 w.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId)||!start)return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pts.size===2&&pinch){const[a,b]=[...pts.values()];const r=w.getBoundingClientRect();zoomAt(Math.hypot(a.x-b.x,a.y-b.y)/pinch.d*pinch.s/MV.s,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);start.moved=true;return}
  const dx=e.clientX-start.x,dy=e.clientY-start.y;if(!start.moved&&Math.hypot(dx,dy)<7)return;if(!start.moved){start.moved=true;try{w.setPointerCapture(e.pointerId)}catch(_){}};w.classList.add('dragging');MV.x=start.mx+dx;MV.y=start.my+dy;applyMV()});
 const end=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=null;if(!pts.size){if(start&&start.moved)mapDragged=now();start=null;w.classList.remove('dragging')}else{const p=[...pts.values()][0];start={x:p.x,y:p.y,mx:MV.x,my:MV.y,moved:true}}};
 w.addEventListener('pointerup',end);w.addEventListener('pointercancel',end);
 w.addEventListener('wheel',e=>{e.preventDefault();const r=w.getBoundingClientRect();zoomAt(e.deltaY<0?1.15:.87,e.clientX-r.left,e.clientY-r.top)},{passive:false});
 new ResizeObserver(()=>{if(TAB==='city'&&SUB.city==='map')fitMap()}).observe(w)}
function selectPlace(id,center=true){selPlace=id;if(TAB!=='city'||SUB.city!=='map'){SUB.city='map';go('city')}drawPins();placeCard();const p=PL[id];if(center&&p)requestAnimationFrame(()=>centerOn(p,Math.max(MV.s,innerWidth<700?1.15:1)))}
function placeCard(){const c=$('#placeCard');if(!c)return;const p=PL[selPlace];drawPeek();if(!p){c.hidden=true;return}c.hidden=false;const d=dist(p),here=d<=18,first=!S.visits[p.id],today_=visitedToday(p.id),r=placeRewards(p),cat=CATS[p.cat];
 c.style.setProperty('--c',cat.c);const quizOpen=QUIZ[p.id]&&S.quiz[p.id]===undefined;
 c.innerHTML=`<span class="grab" aria-hidden="true"></span><button class="icon-btn pc-x" data-act="closePlace" aria-label="بستن">${icon('close')}</button><div class="pc-main">${placeThumb(p,'pc-img')}<div class="pc-txt">${catTag(p)}${p.biz?'<span class="partner">همکار</span>':''}<h3>${p.n}</h3><span class="pc-d ${today_?'ok':here?'here':''}">${today_?`${icon('check')} امروز ثبت شد`:here?`${icon('pin')} رسیده‌ای! ثبت حضور کن`:`${icon('walk')} ${fmtDist(d)} — حدود ${fa(walkMin(d))} دقیقه پیاده`}</span></div></div>
 ${today_?(quizOpen||OFFERS[p.id]?`<p class="pc-hint">${quizOpen?'یک پرسش کوتاه دربارهٔ این مکان منتظرته.':'پیشنهاد همکار این مکان فعال است.'}</p>`:''):`<div class="pc-rw">${first?`<span class="first"><img ${imgAttrs(A.chest,{cssWidth:24,eager:true})} alt="">صندوق کشف</span>`:'<span class="again">بازدید دوباره</span>'}${rewardChips({xp:r.xp,coins:r.coins,dp:r.dp})}</div>`}
 <div class="pc-actions">${today_?`${quizOpen?`<button class="btn gold grow" data-act="quiz" data-id="${p.id}">${icon('book')} پرسش فرهنگی</button>`:''}${OFFERS[p.id]&&S.redeemed[p.id]!==today()?`<button class="btn gold grow" data-act="redeem" data-id="${p.id}">${icon('gift')} پیشنهاد همکار</button>`:''}<button class="btn ${quizOpen||OFFERS[p.id]?'ghost':'blue grow'}" data-act="post" data-id="${p.id}">${icon('camera')} ثبت تجربه</button>`:here?`<button class="btn gold grow" data-act="checkin" data-id="${p.id}">${icon('pin')} ثبت حضور</button>`:`<button class="btn gold grow" data-act="walk" data-id="${p.id}">${icon('nav')} برو اینجا</button>`}${p.biz?`<button class="btn ghost sm" data-act="viewMenu" data-id="${p.id}" title="مشاهده منوی دیجیتال">${icon('book')}</button>`:''}<button class="btn ghost" data-act="placeInfo" data-id="${p.id}">${icon('info')} درباره</button></div>`}
function placeInfo(id){const p=PL[id],cat=CATS[p.cat];const posts=[...S.posts.filter(x=>x.pl===id&&x.st==='ok'),...FEED.filter(f=>f.pl===id)];
 modal({title:p.n,wide:true,img:p.img?A[p.img]:'',body:`<p class="cat-line" style="--c:${cat.c}">${icon(cat.ic)} ${cat.n} — ${p.crowd>.7?'معمولاً شلوغ':p.crowd<.35?'معمولاً خلوت':'ازدحام متوسط'}</p><p>${p.d}</p><ul class="facts">${p.f.map(f=>`<li>${icon('sparkle')}${f}</li>`).join('')}</ul>${QUIZ[id]?`<div class="note">${icon('book')} برای باز شدن پرسش این مکان، اول حضورت رو ثبت کن.${S.quiz[id]!==undefined?' (پاسخ داده‌ای)':''}</div>`:''}${OFFERS[id]?`<div class="offer">${icon('gift')}<div><b>پیشنهاد همکار: ${OFFERS[id].t}</b><small>${OFFERS[id].b}</small></div></div>`:''}${p.biz?`<div class="card" style="margin-top:12px;padding:12px;display:flex;align-items:center;justify-content:space-between;gap:10px"><div><b>منوی دیجیتال ${p.n}</b><small class="muted" style="display:block">دیدن محصولات و قیمت‌ها و راه‌های تماس</small></div><button class="btn ghost sm" data-act="viewMenu" data-id="${p.id}">${icon('book')} مشاهده منو</button></div>`:''}${posts.length?`<h4>تجربه کاشفان</h4>${posts.slice(0,3).map(x=>`<div class="mini-post">${x.img?`<img ${imgAttrs(x.img.startsWith('data:')?x.img:A[x.img],{cssWidth:64,eager:true})} alt="">`:''}<div><b>${esc(x.u||S.name||'تو')}</b><p>${esc(x.t)}</p></div></div>`).join('')}`:''}`,actions:[visitedToday(id)?{t:'ثبت تجربه',cls:'blue',close:1,fn:()=>postForm(id)}:{t:dist(p)<=18?'ثبت حضور':'برو اینجا',cls:'gold',close:1,fn:()=>{selectPlace(id);dist(p)<=18?checkIn(id):walkTo(id)}},{t:'بستن',cls:'ghost',close:1}]})}
function walkTo(id){const p=PL[id];if(walking)return;const from={...S.me},d=dist(p);const dur=clamp(d/260,1.2,4.2)*1000;const ov=$('#walkOv');const t0=performance.now();
 const route=$('#mapRoute');route.innerHTML=`<line x1="${from.x}" y1="${from.y}" x2="${p.x}" y2="${p.y}"/>`;ov.hidden=false;
 walking={id,stop:false};drawPeek();let walked=0;
 const step=t=>{if(!walking)return;const k=clamp((t-t0)/dur,0,1);const e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;S.me={x:from.x+(p.x-from.x)*e,y:from.y+(p.y-from.y)*e};walked=d*e;drawMe();
  ov.innerHTML=`<span class="walker">${icon('walk')}</span><div><b>در راه ${p.n}</b><small>${fmtDist(walked)} از ${fmtDist(d)} — حرکت نمایشی</small>${progress(walked,d,'teal')}</div><button class="btn ghost sm" data-act="stopWalk">توقف</button>`;
  if(walking.stop||k>=1){const m=walked*CITY.mPerPx;S.walk+=m;S.day.walk+=m;walking=null;ov.hidden=true;route.innerHTML='';drawPeek();save();checkBadges();if(k>=1){S.me={x:p.x,y:p.y};buzz([30,40,30]);sfx('up');toast('رسیدی! حالا ثبت حضور کن.','ok')}drawPins();placeCard();updateDots();return}
  requestAnimationFrame(step)};
 requestAnimationFrame(step);if(!MV.ready)fitMap();}
function updateStreak(){const t=today();if(S.streak.last===t)return;const y=new Date();y.setDate(y.getDate()-1);const yd=y.getFullYear()+'-'+(y.getMonth()+1)+'-'+y.getDate();S.streak.n=S.streak.last===yd?S.streak.n+1:1;S.streak.last=t}
function checkIn(id){const p=PL[id];if(dist(p)>18)return toast('برای ثبت حضور باید در خود مکان باشی.','warn');if(visitedToday(id))return;rollDay();
 const r=placeRewards(p);const v=S.visits[id]||{n:0,first:now()};v.n++;v.last=now();S.visits[id]=v;S.day.visits.push(id);updateStreak();
 const got=grant({xp:r.xp,coins:r.coins,dp:r.dp},true);buzz([20,30,60]);
 const quizBtn=QUIZ[id]&&S.quiz[id]===undefined;
 const extra=`<div class="ci-extra">${rewardChips(got)}${got.lost?`<p class="warn-note">${fa(got.lost)} سکه به‌دلیل پر بودن خزانه ذخیره نشد.</p>`:''}${OFFERS[id]?`<p class="note">${icon('gift')} پیشنهاد همکار این مکان فعال شد؛ از بخش کسب‌وکارهای محلی دریافتش کن.</p>`:''}</div>`;
 if(r.first){const cr=rollChest('discovery');const cg=applyChest(cr);save();chestReveal('discovery',cr,cg,extra+(quizBtn?`<p class="muted center">${icon('book')} یک پرسش فرهنگی دربارهٔ ${p.n} منتظرت است.</p>`:''));
  const ov=$('#layer .overlay');if(ov)ov._onClose=()=>{rerender();if(quizBtn)quiz(id)}}
 else{sfx('coin');modal({title:'ثبت حضور در '+p.n,body:`<p>باز هم به اینجا سر زدی؛ خوشحالیم دوباره می‌بینیمت!</p>${extra}`,actions:[{t:quizBtn?'پرسش فرهنگی':'باشه',cls:'gold',close:1,fn:()=>quizBtn&&quiz(id)}],onClose:rerender})}
 save();drawPins();placeCard();updateDots()}
function quiz(id){const q=QUIZ[id];if(!q||S.quiz[id]!==undefined)return;
 const ov=modal({title:'پرسش فرهنگی',body:`<p class="q">${q.q}</p><div class="opts">${q.o.map((o,i)=>`<button class="opt" data-opt="${i}">${o}</button>`).join('')}</div><div class="q-res" hidden></div><p class="muted">پاسخ درست: ۵ امتیاز کشف و ۳ فیروزه. فقط یک بار می‌توانی پاسخ بدهی.</p>`});
 $('.opts',ov).addEventListener('click',e=>{const b=e.target.closest('[data-opt]');if(!b||S.quiz[id]!==undefined)return;const ok=+b.dataset.opt===q.a;S.quiz[id]=ok;
  $$('.opt',ov).forEach((x,i)=>{x.disabled=true;x.classList.toggle('right',i===q.a);if(x===b&&!ok)x.classList.add('wrong')});
  const res=$('.q-res',ov);res.hidden=false;res.innerHTML=`<b>${ok?'آفرین! درست بود.':'این بار نه.'}</b><p>${q.why}</p>`;
  if(ok){S.day.quiz++;grant({dp:5,gems:3})}else save();sfx(ok?'win':'err');
  const f=h(`<footer class="sheet-f"><button class="btn gold" data-close>ادامه</button></footer>`);$('.sheet',ov).appendChild(f);$('button',f).focus();placeCard()})}

/* ---------- base ---------- */
const TW=64,TH=32,GN=22,EXT=10,BASE_PEEK_H=96;
const iso=(x,y)=>({x:(x-y)*TW/2,y:(x+y)*TH/2});
let baseTrees=null;
let selectedBase=null,baseDrawerOpen=false,baseWarmTimer=null,basePeekSuppressClick=0;const baseFeedback=new Map();
function isMobileBaseDrawer(){return typeof window!=='undefined'&&window.innerWidth<1024&&!(window.innerHeight<=500&&window.innerWidth>window.innerHeight)}
function estimateBaseDims(v=$('#baseView')){
 let cw=v?.clientWidth||0,ch=v?.clientHeight||0;
 if(!cw||!ch){
  const vw=typeof window!=='undefined'?window.innerWidth||412:412,vh=typeof window!=='undefined'?window.innerHeight||844:844;
  const wide=vw>=1024,shortLand=vh<=500&&vw>vh;
  cw=wide?Math.max(320,vw-(vw<1280?540:648)):shortLand?Math.max(240,vw-404):vw;
  ch=wide?Math.max(320,vh-70):shortLand?Math.max(220,vh-52):Math.max(300,vh-124);
 }
 return{cw,ch}}
function estimateBaseUnit(v=$('#baseView')){if(BV.u>0)return BV.u;const{cw,ch}=estimateBaseDims(v),fit=Math.min(cw/(GN*TW+80),ch/(GN*TH+150)),z=BV.z===null?(cw<700?1.85:1.45):clamp(BV.z,.5,3.6);return fit*z}
function baseMapSpriteSpecs(){const u0=estimateBaseUnit(),specs=[{ref:A.tree,cssWidth:30}];BASE_LAYOUT.forEach(b=>{const art=baseBuildingVisual(b);specs.push({ref:art.src,cssWidth:art.w*u0})});return specs}
function warmBuildingModalArt(id){if(!S||!S.onboarded||!id)return;const b=BASE_LAYOUT.find(x=>x.id===id);if(!b||b.t==='hero'||b.t==='chest')return;const l=bLvl(id),specs=[{ref:buildingArt(id,l),cssWidth:128}];if(l<BT[b.t].max)specs.push({ref:buildingArt(id,l+1),cssWidth:128});warmImages(specs,1200)}
function warmBasePanelThumbs(){if(!S||!S.onboarded)return;const specs=BASE_LAYOUT.filter(b=>b.t!=='hero').map(b=>({ref:buildingArt(b.id),cssWidth:56}));const best=bestUpgrade();if(best){const l=bLvl(best.id);specs.push({ref:buildingArt(best.id,l),cssWidth:128});if(l<BT[best.t].max)specs.push({ref:buildingArt(best.id,l+1),cssWidth:128})}if(S.base?.build?.id){const bid=S.base.build.id,bt=typeOf(bid),bl=bLvl(bid);if(bt&&bl<BT[bt].max)specs.push({ref:buildingArt(bid,bl+1),cssWidth:128})}warmImages(specs,1500)}
function warmBaseSprites(includeThumbs=false){if(!S||!S.onboarded||activeCombat)return;if(typeof navigator!=='undefined'&&navigator.connection?.saveData&&TAB!=='base')return;warmImages(baseMapSpriteSpecs(),1400).then(()=>{if(includeThumbs&&!activeCombat)warmBasePanelThumbs()})}
function scheduleIdleBaseWarmup(){if(!S||!S.onboarded||baseWarmTimer)return;baseWarmTimer=setTimeout(()=>{baseWarmTimer=null;const idle=window.requestIdleCallback||(fn=>setTimeout(fn,400));idle(()=>{if(S&&S.onboarded&&!activeCombat&&!isChopOpen()&&TAB!=='base')warmBaseSprites(!isMobileBaseDrawer())})},3600)}
function setBaseDrawer(open){const next=!!open;baseDrawerOpen=next;const panel=$('#basePanel'),scrim=$('.base-drawer-scrim'),btn=$('.bp-peek'),lay=$('.base-layout');if(next)hydrateStaticImages($('#basePanelBody'));if(panel)panel.classList.toggle('is-open',next);if(lay)lay.classList.toggle('drawer-open',next);if(scrim)scrim.hidden=!next;if(btn)btn.setAttribute('aria-expanded',next?'true':'false')}
function clearBaseSelection(){selectedBase=null;$$('.bld.selected').forEach(e=>e.classList.remove('selected'));$('.base-pick')?.remove()}
function syncBaseArtStates(){const svg=$('.base-svg');if(!svg)return;const pending=[];svg.querySelectorAll('.bld.art-loading').forEach(g=>{const im=g.querySelector(':scope>image.building-art'),url=im?.getAttribute('href');if(!url||isImageReady(url)){g.classList.remove('art-loading');g.classList.add('art-ready');return}pending.push(loadDecodedImage(url).then(()=>{if(g.isConnected){g.classList.remove('art-loading');g.classList.add('art-ready')}}))});if(pending.length)Promise.allSettled(pending).then(()=>{if(TAB==='base'&&!activeCombat)warmBasePanelThumbs()});else if(TAB==='base'&&!activeCombat)warmBasePanelThumbs()}
function seeded(n){let s=n;return()=>{s=(s*9301+49297)%233280;return s/233280}}
function effectLine(id,l){const t=typeOf(id);
 return t==='th'?`سقف سطح ساختمان‌ها: ${fa(l)}`:t==='vault'?`ظرفیت ${fa(2000*l)} سکه`:t==='camp'?`${fa(240*l)} سکه در ساعت`:t==='mine'?`${fa(3*l)} فیروزه در ساعت`:t==='tower'?`جان برج‌های آوردگاه +${fa(2.5*(l-1))}٪`:t==='bazaar'?`پاداش سکهٔ پیشنهادها +${fa(15*(l-1))}٪`:t==='fountain'?`تجربهٔ همهٔ فعالیت‌ها +${fa(4*(l-1))}٪`:BT[t].eff}
function canUpgrade(id){const l=bLvl(id),t=typeOf(id);if(t==='chest'||t==='hero')return{ok:false,why:''};
 if(l>=BT[t].max)return{ok:false,why:'به بالاترین سطح رسیده‌ای'};if(t!=='th'&&l>=bLvl('th'))return{ok:false,why:'اول تالار فرمانروا را ارتقا بده'};
 if(t==='th'&&S.dp<TH_DP[l+1])return{ok:false,why:`${fa(TH_DP[l+1])} امتیاز کشف لازم است (${fa(S.dp)} داری)`,dp:1};
 if(S.base.build)return{ok:false,why:'سازنده در حال ساخت ساختمان دیگری است'};if(S.coins<upCost(id))return{ok:false,why:`${fa(upCost(id)-S.coins)} سکهٔ دیگر لازم است`,coins:1};return{ok:true}}
function bestUpgrade(){const c=BASE_LAYOUT.filter(b=>!['hero','chest'].includes(b.t)&&canUpgrade(b.id).ok).sort((a,b)=>(a.t==='th'?-1:0)-(b.t==='th'?-1:0)||upCost(a.id)-upCost(b.id));return c[0]}
function renderBase(){renderBaseCore();bindBase();renderBaseSelection();renderBaseFeedback();updateBaseBuild();syncBaseArtStates();if(!BV.u)requestAnimationFrame(bvApply)}

const BV={z:null,cx:0,cy:0,u:0,drag:false};
function baseBounds(){return{x0:iso(-EXT,GN+EXT).x,x1:iso(GN+EXT,-EXT).x,y0:iso(-EXT,-EXT).y-130,y1:iso(GN+EXT,GN+EXT).y+60}}
function bvApply(){const v=$('#baseView'),svg=v&&v.querySelector('.base-svg');if(!svg)return;const cw=v.clientWidth,ch=v.clientHeight;if(!cw||!ch)return;
 const fit=Math.min(cw/(GN*TW+80),ch/(GN*TH+150));
 if(BV.z===null){BV.z=cw<700?1.85:1.45;const c=iso(11,11),u0=fit*BV.z;BV.cx=c.x;BV.cy=c.y-20+(isMobileBaseDrawer()?(BASE_PEEK_H*.42)/Math.max(.2,u0):0)}
 BV.z=clamp(BV.z,.5,3.6);const u=fit*BV.z,vw=cw/u,vh=ch/u,b=baseBounds();BV.u=u;
 BV.cx=clamp(BV.cx,b.x0,b.x1);BV.cy=clamp(BV.cy,b.y0,b.y1);
 svg.setAttribute('viewBox',`${BV.cx-vw/2} ${BV.cy-vh/2} ${vw} ${vh}`);fitBaseTargets(svg,u);positionBaseOverlays();svg.querySelectorAll('.building-art[data-art]').forEach(im=>{const w=+im.dataset.w||64,curPx=+im.dataset.px||0,cand=pickCandidate(im.dataset.art,w*u,{preferCached:true}),res=cand.width>=300?'hi':'lo';if(curPx>=cand.width&&im.getAttribute('href'))return;if(im.getAttribute('href')===cand.url){im.dataset.px=String(cand.width);im.dataset.res=res;return}const artKey=im.dataset.art;im.dataset.px=String(cand.width);if(cand.ready||isImageReady(cand.url)){im.dataset.res=res;im.setAttribute('href',cand.url)}else loadDecodedImage(cand.url).then(()=>{if(im.isConnected&&im.dataset.art===artKey){im.dataset.res=res;im.setAttribute('href',cand.url)}})})}
function fitBaseTargets(svg,u){if(!u)return;
 svg.querySelectorAll('.bubble-hit').forEach(r=>{const z=Math.max(48,48/u);r.setAttribute('width',z);r.setAttribute('height',z);r.setAttribute('x',-z/2);r.setAttribute('y',17-z)});
 svg.querySelectorAll('.bub').forEach(b=>b.style.setProperty('--bk',String(Math.min(2.2,Math.max(1,40/(34*u))))));
 svg.querySelectorAll('.bld').forEach(g=>{const im=g.querySelector(':scope>image');if(!im)return;let bb;try{bb=im.getBBox()}catch(e){return}
  let r=g.querySelector(':scope>.bld-hit');const z=48/u;
  if(bb.width*u>=46&&bb.height*u>=46){if(r)r.remove();return}
  if(!r){r=document.createElementNS('http://www.w3.org/2000/svg','rect');r.setAttribute('class','bld-hit');r.setAttribute('fill','transparent');r.style.pointerEvents='all';g.insertBefore(r,g.firstChild)}
  const w=Math.max(bb.width,z),h=Math.max(bb.height,z);r.setAttribute('x',bb.x+bb.width/2-w/2);r.setAttribute('y',bb.y+bb.height/2-h/2);r.setAttribute('width',w);r.setAttribute('height',h);r.setAttribute('rx',10/u)})}
function bindBase(){const v=$('#baseView');if(!v)return;bvApply();
 const pts=new Map();let pinch=null,start=null;
 v.addEventListener('pointerdown',e=>{if(e.target.closest('.base-top,.base-actions,.base-zoom,.base-pick'))return;BV.drag=false;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pts.size===1)start={x:e.clientX,y:e.clientY};
  if(pts.size===2){const[a,b]=[...pts.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),z:BV.z};BV.drag=true}});
 v.addEventListener('pointermove',e=>{const o=pts.get(e.pointerId);if(!o)return;const n={x:e.clientX,y:e.clientY};
  if(pts.size===2&&pinch){pts.set(e.pointerId,n);const[a,b]=[...pts.values()];BV.z=pinch.z*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.d);bvApply();return}
  if(pts.size===1){if(!BV.drag&&Math.hypot(n.x-start.x,n.y-start.y)>6){BV.drag=true;try{v.setPointerCapture(e.pointerId)}catch(_){}}
   if(BV.drag){BV.cx-=(n.x-o.x)/BV.u;BV.cy-=(n.y-o.y)/BV.u;bvApply()}}
  pts.set(e.pointerId,n)});
 const up=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=null};
 v.addEventListener('pointerup',up);v.addEventListener('pointercancel',up);
 v.addEventListener('click',e=>{if(BV.drag){BV.drag=false;e.stopPropagation();e.preventDefault()}},true);
 v.addEventListener('wheel',e=>{e.preventDefault();BV.z*=e.deltaY<0?1.12:.89;bvApply()},{passive:false});
 v.querySelectorAll('[data-bz]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();const k=b.dataset.bz;if(k==='in')BV.z*=1.25;else if(k==='out')BV.z/=1.25;else BV.z=null;bvApply()}));
 const peek=$('.bp-peek');
 if(peek){
  let py0=null,pmoved=false;
  peek.addEventListener('pointerdown',e=>{if(e.button&&e.button!==0)return;py0=e.clientY;pmoved=false;try{peek.setPointerCapture(e.pointerId)}catch(_){}});
  peek.addEventListener('pointermove',e=>{if(py0===null)return;const dy=e.clientY-py0;if(Math.abs(dy)>8){pmoved=true;if(!baseDrawerOpen&&dy<0)hydrateStaticImages($('#basePanelBody'))}});
  peek.addEventListener('pointerup',e=>{if(py0===null)return;const dy=e.clientY-py0;py0=null;if(!pmoved)return;basePeekSuppressClick=now();if(dy<-18)setBaseDrawer(true);else if(dy>18)setBaseDrawer(false)});
  peek.addEventListener('pointercancel',()=>{py0=null;pmoved=false});
 }
 const pbody=$('#basePanelBody');
 if(pbody){
  let by0=null,bx0=null,atTop=false;
  pbody.addEventListener('touchstart',e=>{if(!baseDrawerOpen||e.touches.length!==1)return;atTop=pbody.scrollTop<=0;by0=e.touches[0].clientY;bx0=e.touches[0].clientX},{passive:true});
  pbody.addEventListener('touchmove',e=>{if(!atTop||by0===null||!baseDrawerOpen||e.touches.length!==1)return;const dy=e.touches[0].clientY-by0,dx=e.touches[0].clientX-bx0;if(dy>52&&Math.abs(dy)>Math.abs(dx)*1.5&&pbody.scrollTop<=0){by0=null;setBaseDrawer(false)}},{passive:true});
  pbody.addEventListener('touchend',()=>{by0=null;bx0=null;atTop=false},{passive:true});
 }}
window.addEventListener('resize',()=>{if(!isMobileBaseDrawer())hydrateStaticImages($('#basePanelBody'));if(typeof bvApply==='function')bvApply()});
function basePanelThumbAttrs(ref){
 if(isMobileBaseDrawer()&&!baseDrawerOpen)return `data-img="${ref}" data-css-w="56" data-eager width="384" height="384"`;
 return imgAttrs(ref,{cssWidth:56,eager:true})}
function renderBaseCore(){const el=$('#scr-base');const bd=S.base.build;
 if(!baseTrees){const r=seeded(7);baseTrees=[];for(let i=0;i<46;i++){const side=i%4,t=r()*GN;const d=r()*1.6;const p=side===0?[t,d]:side===1?[GN-d,t]:side===2?[t,GN-d]:[d,t];baseTrees.push(p)}
  for(let i=0,n=0;n<190&&i<2000;i++){const x=-EXT+.6+r()*(GN+2*EXT-1.2),y=-EXT+.6+r()*(GN+2*EXT-1.2);if(x>-.4&&x<GN+.4&&y>-.4&&y<GN+.4)continue;baseTrees.push([x,y]);n++}}
 const cs=stored('camp'),ms=stored('mine'),best=bestUpgrade();
 const upCount=BASE_LAYOUT.filter(b=>!['hero','chest'].includes(b.t)&&canUpgrade(b.id).ok).length;
 const chestReady=!dailyChestTaken();
 const peekBadge=bd?`<span class="bp-badge busy">${icon('hammer')} در حال ساخت</span>`:upCount>0?`<span class="bp-badge up">${icon('up')} ${fa(upCount)} آمادهٔ ارتقا</span>`:chestReady?`<span class="bp-badge ok">${icon('gift')} هدیه آماده</span>`:`<span class="bp-badge">${fa(BASE_LAYOUT.filter(b=>b.t!=='hero').length)} ساختمان</span>`;
 const peekSub=bd?`در حال ساخت: ${bName(bd.id)}`:best?`پیشنهاد: ${bName(best.id)} ← سطح ${fa(bLvl(best.id)+1)}`:'لمس کن یا به بالا بکش تا فهرست ساختمان‌ها باز شود';
 el.innerHTML=`<div class="base-layout ${baseDrawerOpen?'drawer-open':''}"><div class="base-view" id="baseView">${baseSVG()}
 <div class="base-top"><button type="button" class="chip-stat chip-btn ${bd?'busy':upCount?'can-up':''}" data-act="baseBuilderChip">${icon('hammer')} ${bd?(bd.end<=now()?'ساخت تمام شد':`${bName(bd.id)} — <b data-timer="${bd.end}">${fmtDur((bd.end-now())/1000)}</b>`):upCount?`سازنده آزاد · <b>${fa(upCount)} ارتقا</b>`:'سازنده آزاد است'}</button><button type="button" class="chip-stat chip-btn" data-act="building" data-id="vault" aria-label="خزانهٔ طلا: ${fa(S.coins)} از ${fa(vaultCap())} سکه">${IC.coin} <b>${fa(S.coins)}</b> / ${fa(vaultCap())}</button></div>
 <div class="base-zoom"><button data-bz="in" aria-label="بزرگ‌نمایی">${icon('plus')}</button><button data-bz="out" aria-label="کوچک‌نمایی">${icon('minus')}</button><button data-bz="center" aria-label="مرکز پایگاه">${icon('focus')}</button></div>
  <div class="base-actions"><button class="btn teal" data-act="collectAll" ${cs+ms<1?'disabled':''}><span class="ba-t">${icon('download')} جمع‌آوری</span>${cs+ms>=1?` <small>${cs?fa(cs)+' سکه':''}${cs&&ms?' — ':''}${ms?fa(ms)+' فیروزه':''}</small>`:''}</button><button class="btn ghost glass" data-act="daily" ${dailyChestTaken()?'disabled':''}>${icon('gift')} ${dailyChestTaken()?'فردا':'هدیه'}</button><button class="btn gold" data-act="battle" data-mode="siege">${icon('swords')} حمله</button></div></div>
 <div class="base-drawer-scrim" data-act="closeBaseDrawer" ${baseDrawerOpen?'':'hidden'} aria-hidden="true"></div>
 <aside class="base-panel ${baseDrawerOpen?'is-open':''}" id="basePanel" aria-label="ساختمان‌ها و ارتقای پایگاه">
  <button type="button" class="bp-peek" data-act="toggleBaseDrawer" aria-expanded="${baseDrawerOpen?'true':'false'}" aria-controls="basePanelBody"><span class="bp-grab" aria-hidden="true"></span><span class="bp-peek-row"><span class="bp-peek-ic" aria-hidden="true">${icon('castle')}</span><span class="bp-peek-txt"><b>پایگاه سطح ${fa(bLvl('th'))} · ساختمان‌ها</b><small>${peekSub}</small></span>${peekBadge}<span class="bp-chev" aria-hidden="true">${icon('chev')}</span></span></button>
  <div class="bp-body" id="basePanelBody"><div class="bp-h"><div class="bp-h-row"><h2>پایگاه سطح ${fa(bLvl('th'))}</h2>${peekBadge}</div><p>روی هر ساختمان بزن تا ببینی چه کاری انجام می‌ده و چطور می‌تونی ارتقاش بدی.</p></div>${thHint()}
  ${best&&!bd?`<button class="suggest" data-act="building" data-id="${best.id}"><img ${basePanelThumbAttrs(buildingArt(best.id))} alt=""><span><small>پیشنهاد ارتقا</small><b>${bName(best.id)} → سطح ${fa(bLvl(best.id)+1)}</b><em>${effectLine(best.id,bLvl(best.id)+1)}</em></span><i>${IC.coin}${fa(upCost(best.id))}</i></button>`:''}
  <div class="b-list">${BASE_LAYOUT.filter(b=>!['hero'].includes(b.t)).map(b=>{const c=canUpgrade(b.id),busy=bd&&bd.id===b.id;const st=busy?`<i class="st busy" data-timer="${bd.end}">${fmtDur((bd.end-now())/1000)}</i>`:b.t==='chest'?(dailyChestTaken()?'<i class="st">فردا</i>':'<i class="st ok">آماده</i>'):c.ok?`<i class="st up">${icon('up')} ارتقا</i>`:bLvl(b.id)>=BT[b.t].max?'<i class="st">حداکثر</i>':'';return `<button class="b-item ${busy?'busy':''} ${c.ok?'can':''}" data-act="building" data-id="${b.id}"><img ${basePanelThumbAttrs(buildingArt(b.id))} alt=""><span><b>${bName(b.id)}</b><small>${b.t==='chest'?'هر روز یک هدیهٔ رایگان':'سطح '+fa(bLvl(b.id))+' — '+effectLine(b.id,bLvl(b.id))}</small></span>${st}</button>`}).join('')}</div></div></aside></div>`}
function thHint(){const l=bLvl('th');if(l>=BT.th.max)return'';const need=TH_DP[l+1];const ok=S.dp>=need;return `<div class="th-hint ${ok?'ok':''}">${IC.hex}<div><b>${ok?`تالار آمادهٔ ارتقا به سطح کاشف ${fa(l+1)} است`:`برای تالار سطح ${fa(l+1)}: ${fa(S.dp)} از ${fa(need)} امتیاز کشف`}</b>${progress(S.dp,need,'purple')}<small>با ثبت حضور، جواب درست به پرسش فرهنگی و انتشار تجربهٔ تأییدشده امتیاز کشف می‌گیری.</small></div>${ok?'':`<button class="btn blue sm" data-act="go" data-to="city" data-sub="map">${icon('map')} کشف</button>`}</div>`}

function buildingArt(id,level=bLvl(id)){const t=typeOf(id),set=BUILDING_ART[t];if(!set)return 'art:'+BT[t].img;const lv=clamp(Math.floor(Number(level)||1),1,set.max);return 'bld:'+t+':'+lv}
function baseBuildingVisual(b){const T=BT[b.t],set=BUILDING_ART[b.t],baseW=T.s*TW*.86*T.w,bot=iso(b.gx+T.s,b.gy+T.s),ground=bot.y-T.s*3;
 if(set){const lv=clamp(bLvl(b.id),1,set.max);let w=baseW/set.widthFraction;
 // Keep the lowest watchtowers readable; later levels grow moderately, not from a miniature.
 if(b.t==='tower'){const height=T.s*TW*(1.15+.2*(lv-1)/(set.max-1));w=height/((376/384)-set.tops[lv-1])}
 // The pool sprite was drawn at a steeper elevation than the 2:1 ground grid.
 const imageH=w*(b.t==='fountain'?.72:1),y=ground-imageH*(376/384),top=y+imageH*set.tops[lv-1];return{w,imageH,y,top,hgt:ground-top,hit:set.hulls[lv-1],work:set.workPoints[lv-1],src:buildingArt(b.id)}}
 const im=IMGSZ[T.img]||[1,1],hgt=baseW*im[1]/im[0];return{w:baseW,imageH:hgt,y:ground-hgt,top:ground-hgt,hgt,src:A[T.img]}}

function baseSVG(){const P=(x,y)=>{const p=iso(x,y);return p.x+','+p.y};let g='';const u0=estimateBaseUnit();
 const A0=iso(-EXT,-EXT),B0=iso(GN+EXT,-EXT),C0=iso(GN+EXT,GN+EXT),D0=iso(-EXT,GN+EXT);
 g+=`<polygon points="${D0.x},${D0.y} ${C0.x},${C0.y} ${C0.x},${C0.y+34} ${D0.x},${D0.y+34}" fill="#3f6a2a"/><polygon points="${C0.x},${C0.y} ${B0.x},${B0.y} ${B0.x},${B0.y+34} ${C0.x},${C0.y+34}" fill="#2f5420"/>`;
 g+=`<polygon points="${P(-EXT,-EXT)} ${P(GN+EXT,-EXT)} ${P(GN+EXT,GN+EXT)} ${P(-EXT,GN+EXT)}" fill="#5a8a3c"/>`;
 for(let x=-EXT;x<GN+EXT;x++)for(let y=-EXT;y<GN+EXT;y++){if(x>=0&&x<GN&&y>=0&&y<GN)continue;if((x+y)%2===0)g+=`<polygon points="${P(x,y)} ${P(x+1,y)} ${P(x+1,y+1)} ${P(x,y+1)}" fill="#62934355"/>`}
 g+=`<polygon points="${P(0,0)} ${P(GN,0)} ${P(GN,GN)} ${P(0,GN)}" fill="#6fa04a" stroke="#8cbc63" stroke-width="4" stroke-linejoin="round"/>`;
 for(let x=0;x<GN;x++)for(let y=0;y<GN;y++)if((x+y)%2===0)g+=`<polygon points="${P(x,y)} ${P(x+1,y)} ${P(x+1,y+1)} ${P(x,y+1)}" fill="#79ab52"/>`;
 g+=`<polygon points="${P(3.5,3.5)} ${P(19.5,3.5)} ${P(19.5,19.5)} ${P(3.5,19.5)}" fill="#cdb48a" opacity=".55"/>`;
 g+=`<polygon points="${P(3.5,3.5)} ${P(19.5,3.5)} ${P(19.5,19.5)} ${P(3.5,19.5)}" fill="none" stroke="#a7834f" stroke-width="11" stroke-linejoin="round"/><polygon points="${P(3.5,3.5)} ${P(19.5,3.5)} ${P(19.5,19.5)} ${P(3.5,19.5)}" fill="none" stroke="#e8cf9c" stroke-width="5" stroke-dasharray="7 5" stroke-linejoin="round" transform="translate(0,-5)"/>`;
 const items=[];
 baseTrees.forEach(([x,y])=>items.push({d:x+y,svg:(()=>{const p=iso(x,y);return `<use href="#base-tree" x="${p.x-13}" y="${p.y-70}"/>`})()}));
 BASE_LAYOUT.forEach(b=>{const T=BT[b.t],s=T.s,c=iso(b.gx+s/2,b.gy+s/2),bot=iso(b.gx+s,b.gy+s);const art=baseBuildingVisual(b),w=art.w,hgt=art.hgt;const bd=S.base.build&&S.base.build.id===b.id;
  const bubble=bubbleFor(b);const hit=art.hit?art.hit.map(([x,y])=>`${c.x-w/2+x*w/384},${art.y+y*art.imageH/384}`).join(' '):null;
  const cand=pickCandidate(art.src,w*u0,{preferCached:true}),ready=cand.ready||isImageReady(cand.url),res=cand.width>=300?'hi':'lo';
  items.push({d:b.gx+b.gy+s*1.2,svg:`<g class="bld ${ready?'art-ready':'art-loading'} ${bd?'building':''} ${selectedBase===b.id?'selected':''}" data-act="selectBase" data-id="${b.id}" tabindex="0" role="button" aria-label="${T.n}، سطح ${fa(bLvl(b.id))}"><polygon class="foot" points="${P(b.gx,b.gy)} ${P(b.gx+s,b.gy)} ${P(b.gx+s,b.gy+s)} ${P(b.gx,b.gy+s)}"/>${hit?`<polygon class="building-hit" points="${hit}" fill="transparent"/>`:''}<image class="building-art" preserveAspectRatio="none" style="pointer-events:${hit?'none':'auto'}" href="${cand.url}" data-art="${art.src}" data-w="${w}" data-px="${cand.width}" data-res="${res}" x="${c.x-w/2}" y="${art.y}" width="${w}" height="${art.imageH}"/>${bd?constructionSVG(c,art):''}${b.t!=='hero'&&b.t!=='chest'?`<g class="lv" transform="translate(${c.x+w*.32},${bot.y-s*6})"><circle r="11"/><text y="4">${fa(bLvl(b.id))}</text></g>`:''}${bubble?`<g class="bub ${bubble.k}" data-act="baseBubble" data-id="${b.id}" tabindex="0" role="button" aria-label="${bubble.label}" transform="translate(${c.x+(b.t==='camp'?w*.15:0)},${bot.y-hgt-s*3-12})"><rect class="bubble-hit" x="-24" y="-31" width="48" height="48" rx="16"/><g class="bubble-face"><rect class="bubble-bg" x="-17" y="-24" width="34" height="30" rx="12"/><path class="bubble-tail" d="M-4 5L0 10L4 5"/><g class="bubble-icon">${bubble.svg}</g></g></g>`:''}</g>`})});
 items.sort((a,b)=>a.d-b.d).forEach(i=>g+=i.svg);
 if(S.base.build){const b=BASE_LAYOUT.find(b=>b.id===S.base.build.id);if(b){const T=BT[b.t],pt=iso(b.gx+T.s,b.gy+T.s);g+=`<g class="build-status" transform="translate(${pt.x},${pt.y+18})"><rect x="-77" y="-6" width="154" height="44" rx="12" fill="#203c40" fill-opacity=".94"/><text y="12" data-build-label></text><rect x="-64" y="22" width="128" height="7" rx="3.5" fill="#ffffff40"/><rect data-build-fill x="-64" y="22" width="0" height="7" rx="3.5" fill="#63dcc6"/></g>`}}
 const bvb=baseBounds();return `<svg class="base-svg" viewBox="${bvb.x0} ${bvb.y0} ${bvb.x1-bvb.x0} ${bvb.y1-bvb.y0}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="نمای پایگاه"><defs><image id="base-tree" href="${pickUrl(A.tree,30)}" width="26" height="75"/></defs>${g}</svg>`}
function upgradePreview(id){const t=typeOf(id),l=bLvl(id);if(!BT[t]||l>=BT[t].max||['hero','chest'].includes(t))return '';
 const metrics={th:['سقف سطح ساختمان‌ها',n=>n,''],vault:['ظرفیت خزانه',n=>2000*n,'سکه'],camp:['تولید سکه',n=>240*n,'در ساعت'],mine:['تولید فیروزه',n=>3*n,'در ساعت'],tower:['جان برج‌ها',n=>2.5*(n-1),'٪ افزایش'],bazaar:['پاداش پیشنهادها',n=>15*(n-1),'٪ افزایش'],fountain:['تجربهٔ فعالیت‌ها',n=>4*(n-1),'٪ افزایش']},m=metrics[t];
 return `<div class="upgrade-preview"><small>${m?m[0]:'اثر ارتقا'}</small>${m?`<bdi dir="ltr"><b>${fa(m[1](l))} → ${fa(m[1](l+1))}</b></bdi> ${m[2]}`:`${effectLine(id,l)} ← ${effectLine(id,l+1)}`}</div>`}
function selectBase(id){warmBuildingModalArt(id);if(selectedBase===id)return buildingSheet(id);selectedBase=id;$$('.bld').forEach(el=>el.classList.toggle('selected',el.dataset.id===id));renderBaseSelection()}
function renderBaseSelection(){const v=$('#baseView');if(!v)return;$('.base-pick',v)?.remove();const b=BASE_LAYOUT.find(b=>b.id===selectedBase);if(!b)return;const t=b.t,l=bLvl(b.id),maxed=l>=BT[t].max,c=canUpgrade(b.id),busy=S.base.build?.id===b.id,ready=['camp','mine'].includes(t)&&stored(t)>0;
 const special=t==='chest'||t==='hero';
 const subLine=special?`<div class="base-pick-sub"><small>${BT[t].eff}</small></div>`:`<div class="base-pick-sub"><small>سطح ${fa(l)} از ${fa(BT[t].max)}</small>${busy?'<span class="bp-tag busy">در حال ساخت</span>':c.ok?'<span class="bp-tag up">آمادهٔ ارتقا</span>':maxed?'<span class="bp-tag">حداکثر</span>':''}</div>`;
 const costRow=!special&&!maxed&&!busy?`<div class="base-pick-cost"><span>${IC.coin}<b class="${S.coins<upCost(b.id)?'bad':''}">${fa(upCost(b.id))}</b></span>${t==='th'?`<span>${IC.hex}<b class="${S.dp<TH_DP[l+1]?'bad':''}">${fa(TH_DP[l+1])}</b></span>`:''}</div>`:'';
 const acts=ready&&!busy?`<div class="base-pick-acts"><button class="btn teal" data-act="baseBubble" data-id="${b.id}">${icon('download')} جمع‌آوری (${fa(stored(t))})</button><button class="btn ${c.ok?'gold':'ghost'}" data-act="building" data-id="${b.id}">${icon('up')} جزئیات و ارتقا</button></div>`:`<div class="base-pick-acts"><button class="btn ${busy?'teal':t==='chest'?'teal':c.ok?'gold':'teal'}" data-act="building" data-id="${b.id}" ${t==='chest'&&dailyChestTaken()?'disabled':''}>${busy?'وضعیت ساخت':t==='chest'?(dailyChestTaken()?'فردا سر بزن':'دریافت هدیه'):t==='hero'?'مشاهدهٔ پروفایل':maxed?'مشاهدهٔ جزئیات':'جزئیات و ارتقا'}</button></div>`;
 v.insertAdjacentHTML('beforeend',`<section class="base-pick" data-anchor="${b.id}" aria-label="ساختمان انتخاب‌شده"><header><b>${bName(b.id)}</b><button data-act="clearBase" aria-label="بستن انتخاب">×</button></header>${subLine}${upgradePreview(b.id)}${costRow}${acts}</section>`);positionBaseOverlays()}
function baseAnchor(id){const b=BASE_LAYOUT.find(b=>b.id===id),svg=$('.base-svg');if(!b||!svg)return null;const T=BT[b.t],art=baseBuildingVisual(b),c=iso(b.gx+T.s/2,b.gy+T.s/2),bot=iso(b.gx+T.s,b.gy+T.s);const m=svg.getScreenCTM();if(!m)return null;const r=$('#baseView').getBoundingClientRect(),proj=(wx,wy)=>{const pt=svg.createSVGPoint();pt.x=wx;pt.y=wy;const s=pt.matrixTransform(m);return{x:s.x-r.left,y:s.y-r.top}};const topPt=proj(c.x,art.top),botPt=proj(bot.x,bot.y);return{x:topPt.x,y:topPt.y,botY:botPt.y,halfW:Math.max(24,art.w*.34*Math.abs(m.a||1))}}
function positionBaseOverlays(){const v=$('#baseView');if(!v)return;const cw=v.clientWidth,ch=v.clientHeight,bottomPad=(isMobileBaseDrawer()?BASE_PEEK_H:0)+76;$$('.base-pick,.base-feedback',v).forEach(el=>{const p=baseAnchor(el.dataset.anchor);if(!p)return;if(!el.classList.contains('base-pick')){el.style.left=Math.max(65,Math.min(cw-65,p.x))+'px';el.style.top=Math.max(62,p.y-8)+'px';return}const w=el.offsetWidth||248,h=el.offsetHeight||160,minTop=54,maxTop=Math.max(minTop,ch-h-bottomPad),rightX=p.x+p.halfW+12,leftX=p.x-p.halfW-w-12,canRight=rightX+w<=cw-12,canLeft=leftX>=12,aboveY=p.y-h-10,belowY=p.botY+10;let left,top;if(canRight||canLeft){left=canRight&&(!canLeft||cw-rightX>=leftX)?rightX:leftX;top=clamp((p.y+p.botY)/2-h/2,minTop,maxTop)}else if(aboveY>=minTop){left=clamp(p.x-w/2,12,Math.max(12,cw-w-12));top=Math.min(maxTop,aboveY)}else if(belowY<=maxTop){left=clamp(p.x-w/2,12,Math.max(12,cw-w-12));top=Math.max(minTop,belowY)}else{left=p.x>cw/2?12:Math.max(12,cw-w-12);top=minTop}el.style.left=left+'px';el.style.top=top+'px'})}
function showBaseFeedback(id,text){const stamp=now();baseFeedback.set(id,{text,stamp});renderBaseFeedback();setTimeout(()=>{if(baseFeedback.get(id)?.stamp===stamp){baseFeedback.delete(id);renderBaseFeedback()}},2400)}
function renderBaseFeedback(){const v=$('#baseView');if(!v)return;$$('.base-feedback',v).forEach(e=>e.remove());baseFeedback.forEach((f,id)=>{if(now()-f.stamp<2400)v.insertAdjacentHTML('beforeend',`<div class="base-feedback" role="status" data-anchor="${id}">${f.text}</div>`)});positionBaseOverlays()}
function collectAtBase(id){const type=typeOf(id);const amount=collect(type,true);if(amount>0){sfx('coin');rerender();showBaseFeedback(id,`+${fa(amount)} ${type==='camp'?'سکه':'فیروزه'}`)}else showBaseFeedback(id,type==='camp'&&S.coins>=vaultCap()?'خزانه پر است؛ برای نگه‌داشتن سکه‌های بیشتر، ارتقایش بده.':'هنوز چیزی برای جمع‌آوری آماده نشده.')}
function refreshBaseDynamic(){const v=$('#baseView');if(!v)return;const cs=stored('camp'),ms=stored('mine'),sum=cs+ms,btn=v.querySelector('[data-act="collectAll"]');if(btn){btn.disabled=sum<1;const sm=btn.querySelector('small');if(sum>=1){const txt=(cs?fa(cs)+' سکه':'')+(cs&&ms?' — ':'')+(ms?fa(ms)+' فیروزه':'');if(sm)sm.textContent=txt;else btn.insertAdjacentHTML('beforeend',' <small>'+txt+'</small>')}else sm?.remove()}for(const b of BASE_LAYOUT){if(!['camp','mine','chest'].includes(b.t))continue;const has=b.t==='chest'?!dailyChestTaken():stored(b.t)>=1,g=v.querySelector('.bld[data-id="'+b.id+'"]'),old=g?.querySelector('.bub');if(old&&!has){old.remove();continue}if(g&&!old&&has&&!S.base.build){const T=BT[b.t],art=baseBuildingVisual(b),c=iso(b.gx+T.s/2,b.gy+T.s/2),bot=iso(b.gx+T.s,b.gy+T.s),bu=bubbleFor(b);if(bu)g.insertAdjacentHTML('beforeend',`<g class="bub ${bu.k}" data-act="baseBubble" data-id="${b.id}" tabindex="0" role="button" aria-label="${bu.label}" transform="translate(${c.x+(b.t==='camp'?art.w*.15:0)},${bot.y-art.hgt-T.s*3-12})"><rect class="bubble-hit" x="-24" y="-31" width="48" height="48" rx="16"/><g class="bubble-face"><rect class="bubble-bg" x="-17" y="-24" width="34" height="30" rx="12"/><path class="bubble-tail" d="M-4 5L0 10L4 5"/><g class="bubble-icon">${bu.svg}</g></g></g>`);fitBaseTargets(v.querySelector('.base-svg'),BV.u)}}}
function updateBaseBuild(){const bd=S.base.build;if(!bd)return;const duration=Math.max(1,bd.end-(bd.start??(bd.end-upTime(bd.id)*1000))),pct=clamp((now()-(bd.start??(bd.end-duration)))/duration,0,1),fill=$('[data-build-fill]'),label=$('[data-build-label]');if(fill)fill.setAttribute('width',128*pct);if(label)label.textContent=fa(Math.floor(pct*100))+'٪ — '+fmtDur(Math.max(0,(bd.end-now())/1000))}
function constructionSVG(c,art){const hull=art.hit;if(!hull)return '';
 const ys=hull.map(p=>p[1]),minY=Math.min(...ys),maxY=Math.max(...ys),visibleW=(Math.max(...hull.map(p=>p[0]))-Math.min(...hull.map(p=>p[0])))*art.w/384;
 const toolScale=clamp(visibleW/170,.65,1.1);
 // Find the actual left/right silhouette at the working height, not the transparent canvas edge.
 const contact=(side,fraction)=>{if(art.work){const [px,py]=art.work[side<0?0:1];return{x:c.x-art.w/2+px*art.w/384,y:art.y+py*art.imageH/384}}const py=minY+(maxY-minY)*fraction,xs=[];hull.forEach((a,i)=>{const d=hull[(i+1)%hull.length];if((a[1]<=py&&d[1]>py)||(d[1]<=py&&a[1]>py))xs.push(a[0]+(py-a[1])*(d[0]-a[0])/(d[1]-a[1]))});const px=side<0?Math.min(...xs):Math.max(...xs);return{x:c.x-art.w/2+px*art.w/384,y:art.y+py*art.imageH/384}};
 const station=(side,fraction,delay)=>{const p=contact(side,fraction),flip=side<0?1:-1;return `<g class="work-station" data-side="${side}" data-contact-x="${p.x}" data-contact-y="${p.y}" transform="translate(${p.x},${p.y}) scale(${flip*toolScale},${toolScale})" style="--work-delay:${delay}s"><g class="work-dust"><circle cx="0" cy="0" r="5"/><circle cx="7" cy="-3" r="4"/><circle cx="-6" cy="-4" r="3.5"/><circle cx="3" cy="-9" r="3"/><circle cx="-3" cy="3" r="2.5"/></g><g transform="translate(-14,20)"><g class="work-tool"><rect x="-2.5" y="-23" width="5" height="25" rx="2" fill="#a66b36" stroke="#69472d" stroke-width="1"/><path d="M-7-29H9L12-25V-19H-7Z" fill="#91a8ae" stroke="#384f59" stroke-width="1.5" stroke-linejoin="round"/><path d="M-5-27H8" stroke="#e0edef" stroke-width="2" stroke-linecap="round"/></g></g></g>`};
 return `<g class="construction" aria-hidden="true">${station(-1,.68,0)}${station(1,.58,-.7)}</g>`}

function baseBubble(t){const id=t.dataset.id,type=typeOf(id);buzz(20);
 if(S.base.build&&S.base.build.id===id)return buildingSheet(id);
 if(type==='chest')return takeDaily();
 if(type==='camp'||type==='mine')collectAtBase(id);}

function bubbleFor(b){const bd=S.base.build;if(bd&&bd.id===b.id)return{k:'timer',label:'نمایش وضعیت ساخت‌وساز',svg:`<path transform="translate(-9,-19) scale(.75)" d="${ICONS.hammer}" fill="none" stroke="#236b78" stroke-width="2.4" stroke-linecap="round"/>`};
 if(b.t==='camp'&&stored('camp')>=1)return{k:'coin',label:'جمع‌آوری سکه‌های تولیدشده',svg:`<g transform="translate(-11,-20) scale(.55)">${IC.coin.replace('<svg viewBox="0 0 40 40">','').replace('</svg>','')}</g>`};
 if(b.t==='mine'&&stored('mine')>=1)return{k:'gem',label:'جمع‌آوری فیروزه‌های تولیدشده',svg:`<g transform="translate(-11,-20) scale(.55)">${IC.gem.replace('<svg viewBox="0 0 40 40">','').replace('</svg>','')}</g>`};
 if(b.t==='chest'&&!dailyChestTaken())return{k:'gift',label:'دریافت هدیهٔ روزانه',svg:`<path transform="translate(-9,-19) scale(.75)" d="${ICONS.gift}" fill="none" stroke="#236b78" stroke-width="2.4"/>`};return null}
function collect(k,quiet){const amt=stored(k);if(amt<1){if(!quiet)toast(k==='camp'?'هنوز سکه‌ای جمع نشده.':'هنوز فیروزه‌ای استخراج نشده.');return 0}
 if(k==='camp'){const room=vaultCap()-S.coins;if(room<=0){if(!quiet)toast('خزانه پر است؛ برای نگه‌داشتن سکه‌های بیشتر، ارتقایش بده.','warn');return 0}const take=Math.min(amt,room);S.base.collect.camp=now()-Math.round((amt-take)/campRate()*3600000);grant({coins:take},quiet);return take}
 S.base.collect.mine=now();grant({gems:amt},quiet);return amt}
function collectAll(){const c=collect('camp',true),g=collect('mine',true);if(c+g>0){sfx('coin');toast(rewardText({coins:c,gems:g}),'ok');rerender()}
 else if(TAB!=='base')toast('فعلاً چیزی برای جمع‌آوری نیست؛ کمی بعد برگرد.');
 if(TAB==='base'){const camp=BASE_LAYOUT.find(b=>b.t==='camp'),mine=BASE_LAYOUT.find(b=>b.t==='mine');if(camp&&(c||stored('camp')>0))showBaseFeedback(camp.id,c?`+${fa(c)} سکه`:'خزانه پر است؛ برای نگه‌داشتن سکه‌های بیشتر، ارتقایش بده.');if(mine&&g)showBaseFeedback(mine.id,`+${fa(g)} فیروزه`);if(!c&&!g&&stored('camp')<1&&camp)showBaseFeedback(camp.id,'هنوز چیزی برای جمع‌آوری آماده نشده.')}}
function buildingSheet(id){const t=typeOf(id),T=BT[t],l=bLvl(id),bd=S.base.build;
 if(t==='chest')return takeDaily();
 if(t==='hero')return go('club','me');
 warmBuildingModalArt(id);
 const c=canUpgrade(id),maxed=l>=T.max,busyHere=bd&&bd.id===id;
 const body=`<div class="bs-top"><img ${imgAttrs(buildingArt(id),{cssWidth:96,eager:true})} alt=""><div><span class="pill">سطح ${fa(l)} از ${fa(T.max)}</span><p>${T.eff}</p></div></div>
 ${!maxed?`<div class="bs-art-preview"><div><img ${imgAttrs(buildingArt(id),{cssWidth:128,eager:true})} alt=""><small>اکنون · سطح ${fa(l)}</small></div><span aria-hidden="true">←</span><div><img ${imgAttrs(buildingArt(id,l+1),{cssWidth:128,eager:true})} alt=""><small>پس از ارتقا · سطح ${fa(l+1)}</small></div></div>`:''}${upgradePreview(id)}
 ${t==='camp'?`<p class="store-line">${IC.coin} انبار: <b>${fa(stored('camp'))}</b> از ${fa(campCap())}</p>`:t==='mine'?`<p class="store-line">${IC.gem} انبار: <b>${fa(stored('mine'))}</b> از ${fa(mineCap())}</p>`:''}
 ${busyHere?`<div class="note">${icon('hammer')} در حال ساخت: <b data-timer="${bd.end}">${fmtDur((bd.end-now())/1000)}</b></div>`:maxed?'':`<div class="cost-row"><span>${IC.coin}<b class="${S.coins<upCost(id)?'bad':''}">${fa(upCost(id))}</b></span><span>${icon('clock')}<b>${fmtDur(upTime(id))}</b></span>${t==='th'?`<span>${IC.hex}<b class="${S.dp<TH_DP[l+1]?'bad':''}">${fa(TH_DP[l+1])}</b></span>`:''}</div>${c.ok?'':`<p class="why">${icon('info')} ${c.why}</p>`}`}`;
 const actions=[];
 if(t==='camp'||t==='mine')actions.push({t:'جمع‌آوری',cls:'teal',close:1,fn:()=>collectAtBase(id)});
 if(busyHere){const left=(bd.end-now())/1000;actions.push({t:`تمام کن — ${fa(gemsFor(left))} فیروزه`,cls:'gold',close:1,fn:()=>speedUp()})}
 else if(!maxed)actions.push({t:c.dp?'برو کشف کن':'ارتقا',cls:'gold',disabled:!c.ok&&!c.dp,close:1,fn:()=>c.dp?go('city','map'):upgrade(id)});
 modal({title:T.n,body,actions:[...actions,{t:'بستن',cls:'ghost',close:1}]})}
function upgrade(id){const c=canUpgrade(id);if(!c.ok){sfx('err');return toast(c.why,'warn')}S.coins-=upCost(id);S.base.build={id,start:now(),end:now()+upTime(id)*1000};baseDrawerOpen=false;selectedBase=id;save();sfx('up');renderHUD();rerender();toast('ساخت شروع شد: '+bName(id))}
function speedUp(){const bd=S.base.build;if(!bd)return;const g=gemsFor((bd.end-now())/1000);if(S.gems<g){sfx('err');return toast('فیروزه‌ات برای تموم‌کردن ساخت کافی نیست.','warn')}S.gems-=g;bd.end=now();tick()}
function finishBuild(){const bd=S.base.build;if(!bd||bd.end>now())return;const t=typeOf(bd.id);if(t==='camp'||t==='mine')collect(t,true);S.base.lv[bd.id]=bLvl(bd.id)+1;S.base.build=null;grant({xp:20+10*bLvl(bd.id)},true);save();sfx('win');toast(`${bName(bd.id)} به سطح کاشف ${fa(bLvl(bd.id))} رسید!`,'ok');checkBadges();rerender();renderHUD()}

/* ---------- battle lobby, cards, progression hooks ---------- */
let battleSub='play';
function renderBattle(){const el=$('#scr-battle');const L=league(),lg=LEAGUES[L],nx=LEAGUES[L+1];const st=S.combat;
 const avg=S.deck.reduce((s,k)=>s+CARDS[k].cost,0)/8;const ups=Object.keys(S.cards).filter(k=>S.cards[k].lvl<CARD_MAX&&S.cards[k].n>=(CARD_UP[S.cards[k].lvl]||0)).length;
 el.innerHTML=`<div class="wrap battle-lobby">
 <section class="arena-hero" style="--lc:${lg.c}"><div class="ah-bg" style="background-image:${bgUrl(CA.arena,192)}"></div>
  <div class="ah-league"><img ${imgAttrs(A.trophy,{cssWidth:64,eager:true})} alt=""><div><small>لیگ ${fa(L+1)} از ${fa(LEAGUES.length)}</small><b>${lg.n}</b></div><div class="ah-tro"><b>${fa(S.trophies)}</b><small>کاپ</small></div></div>
  ${nx?`<div class="ah-prog">${progress(S.trophies-lg.min,nx.min-lg.min,'gold')}<small>${fa(nx.min-S.trophies)} کاپ تا لیگ «${nx.n}» — بهترین: ${fa(S.best)}</small></div>`:`<div class="ah-prog"><small>در بالاترین لیگ هستی — بهترین: ${fa(S.best)}</small></div>`}
  <div class="modes">
   <article class="mode arena"><img ${imgAttrs(CA.golem,{cssWidth:72,eager:true})} alt=""><div><h3>آوردگاه</h3><p>نبرد کارتی سه‌دقیقه‌ای؛ برج‌های حریف را بگیر.</p></div><button class="btn gold xl" data-act="battle" data-mode="arena">${icon('swords')} نبرد</button></article>
   <article class="mode siege"><img ${imgAttrs(A.th,{cssWidth:72,eager:true})} alt=""><div><h3>محاصره</h3><p>به پایگاه حریف حمله کن و ستاره بگیر.</p></div><button class="btn blue xl" data-act="battle" data-mode="siege">${icon('castle')} حمله</button></article>
   <article class="mode chop"><img ${imgAttrs('chop:card',{cssWidth:72,eager:true})} alt=""><div><h3>چوب‌شکن</h3><p>با ضربهٔ چپ و راست تنهٔ درخت را بشکن؛ از شاخه‌ها فرار کن.</p></div><button class="btn gold xl" data-act="chop">${icon('bolt')} بازی</button></article>
  </div>
  <p class="fair">${icon('shield')} ${S.firstBattle?'اولین نبردت با یک حریف ساده‌تره.':`حریف هم‌سطح تو انتخاب می‌شود: کارت‌های حریف سطح ${fa(foeCardLvl())}، میانگین کارت‌های تو ${faD(S.deck.reduce((s,k)=>s+S.cards[k].lvl,0)/8)}.`} <button class="link" data-act="howPlay">${icon('help')} راهنما</button></p></section>
 <section class="card chest-card">${sectionH('صندوق‌ها','',`پیروزی = صندوق — کشف مکان تازه = صندوق کشف فوری`)}${chestSlots()}</section>
 <section class="card deck-card">${sectionH('دسته نبرد',`<span class="count">${icon('bolt')} میانگین ${faD(avg)}</span>`,ups?`${fa(ups)} کارت آماده ارتقاست`:'کارتی را لمس کن تا ارتقا بدهی یا جابه‌جا کنی.')}<div class="deck">${S.deck.map(k=>cardTile(k,true)).join('')}</div>
  <h3 class="sub-h">مجموعه <small>کارت‌های بیرون از دسته</small></h3><div class="deck coll">${Object.keys(CARDS).filter(k=>!S.deck.includes(k)).map(k=>S.cards[k]?cardTile(k,false):`<div class="ccard locked"><img ${imgAttrs(cardArt(k),{cssWidth:76})} alt=""><b>${CARDS[k].n}</b><small>${icon('lock')} با کشف مکان‌ها</small></div>`).join('')}</div></section>
 <section class="card record-card">${sectionH('کارنامه')}<div class="record"><div><b>${fa(st.arena.wins)}<small>/${fa(st.arena.played)}</small></b><span>برد آوردگاه</span></div><div><b>${fa(st.arena.crowns)}</b><span>تاج</span></div><div><b>${fa(st.siege.wins)}<small>/${fa(st.siege.played)}</small></b><span>برد محاصره</span></div><div><b>${fa(st.siege.stars)}</b><span>ستاره</span></div></div>
 <p class="chop-rec">${icon('bolt')} رکورد چوب‌شکن: <b>${fa((S.chop&&S.chop.best)||0)}</b> — <b>${fa((S.chop&&S.chop.played)||0)}</b> بار بازی</p>
 ${st.history.length?`<div class="hist">${st.history.slice(0,6).map(r=>`<div class="h-row ${r.result}"><span class="h-res">${r.result==='win'?'برد':r.result==='draw'?'مساوی':'باخت'}</span><b>${r.mode==='arena'?'آوردگاه':'محاصره'} — ${esc(r.foe||'')}</b><small>${r.friendly?'دوستانه':(r.tr>=0?'+':'−')+fa(Math.abs(r.tr||0))+' کاپ'}</small></div>`).join('')}</div>`:'<p class="muted">هنوز نبردی نکرده‌ای. اولین نبرد آسان است!</p>'}</section>
 </div>`}
function howPlay(){modal({title:'راهنمای بازی',body:`<div class="how"><h3>${icon('swords')} آوردگاه</h3><ul><li>اکسیر خودکار پر می‌شود؛ هر کارت هزینه‌ای دارد.</li><li>کارتت رو انتخاب کن و بعد محل استقرار نیرو رو در نیمهٔ زمین خودت لمس کن. طلسم‌ها رو می‌تونی هر جای میدان به‌کار ببری.</li><li>هر برج کناری یک تاج دارد؛ با نابود کردن برج وسط، سه تاج می‌گیری و برنده می‌شی.</li></ul><h3>${icon('castle')} محاصره</h3><ul><li>نیروت رو انتخاب کن و نقطه‌ای از حاشیهٔ سبز بیرون دیوار رو برای استقرار لمس کن.</li><li>برای هرکدام از این هدف‌ها یک ستاره می‌گیری: ۵۰٪ تخریب، نابودی تالار یا تخریب کامل پایگاه.</li></ul><h3>${icon('up')} قوی‌تر شدن</h3><ul><li>از صندوق‌ها کارت می‌گیری؛ با جمع‌کردن کارت‌های کافی و پرداخت سکه، آن‌ها را ارتقا بده.</li><li>با کشف هر مکان تازه یک صندوق کشف می‌گیری. وقتی تعداد مکان‌های کشف‌شده‌ات به ۲، ۴، ۷ و ۱۰ برسد، کارت تازه‌ای هم باز می‌کنی.</li></ul><h3>${icon('bolt')} چوب‌شکن</h3><ul><li>نیمهٔ چپ یا راست صفحه رو لمس کن (یا کلیدهای ← و → رو بزن) تا هیزم‌شکن به تنه ضربه بزنه.</li><li>حواست به شاخه‌ها باشه و با ضربه‌های پشت‌سرهم کمبو بساز؛ هر ضربه کمی به زمانت اضافه می‌کنه.</li><li>برای هر بازی سکه و تجربه می‌گیری؛ در هر روز، فقط پنج بازی اول جایزه دارند.</li></ul></div>`,actions:[{t:'فهمیدم',cls:'gold',close:1}]})}
function cardTile(k,inDeck){const c=CARDS[k],o=S.cards[k];const need=CARD_UP[o.lvl]||0;const can=o.lvl<CARD_MAX&&o.n>=need;
 return `<button class="ccard ${inDeck?'in':''} ${can?'can':''} ${['sentinel','spark','volley','heal'].includes(k)?'variant v-'+k:''}" data-act="card" data-k="${k}" aria-label="${c.n}، سطح ${fa(o.lvl)}"><span class="cost">${fa(c.cost)}</span><img ${imgAttrs(cardArt(k),{cssWidth:76,eager:inDeck})} alt=""><b>${c.n}</b><span class="lv">سطح ${fa(o.lvl)}</span>${o.lvl<CARD_MAX?`<span class="cprog">${progress(o.n,need,can?'gold':'teal')}<small>${fa(o.n)}/${fa(need)}</small></span>`:`<span class="cprog max">حداکثر</span>`}${can?`<i class="up-badge">${icon('up')}</i>`:''}</button>`}
function cardSheet(k){const c=CARDS[k],o=S.cards[k],m=1+.1*(o.lvl-1),m2=1+.1*o.lvl,need=CARD_UP[o.lvl]||0,cost=CARD_COST[o.lvl]||0,inDeck=S.deck.includes(k);const can=o.lvl<CARD_MAX&&o.n>=need;
 const stat=(n,v,v2)=>`<div><small>${n}</small><b>${fa(v)}</b>${o.lvl<CARD_MAX&&v2?`<em>+${fa(v2-v)}</em>`:''}</div>`;
 modal({title:c.n,body:`<div class="cs-top ${['sentinel','spark','volley','heal'].includes(k)?'variant v-'+k:''}"><img ${imgAttrs(cardArt(k),{cssWidth:120,eager:true})} alt=""><div><span class="pill">${c.role}</span><span class="pill">اکسیر ${fa(c.cost)}</span><span class="pill">سطح ${fa(o.lvl)}</span><p>${c.d}</p></div></div>
 <div class="cs-stats">${c.spell?(c.heal?stat('احیا',c.heal):stat('آسیب',c.dmg*m,c.dmg*m2))+stat('شعاع',c.radius):stat('جان',c.hp*m,c.hp*m2)+stat('ضربه',c.dmg*m,c.dmg*m2)+stat('برد',c.range)+stat('تعداد',c.count)}</div>
 ${o.lvl<CARD_MAX?`<div class="cs-up">${progress(o.n,need,can?'gold':'teal')}<small>${fa(o.n)} از ${fa(need)} کارت برای سطح ${fa(o.lvl+1)} — ${fa(cost)} سکه</small></div>`:'<p class="muted">این کارت در بالاترین سطح است.</p>'}
 ${!inDeck?`<h4>جایگزین کدام کارت شود؟</h4><div class="swap">${S.deck.map(d=>`<button class="swap-c" data-swap="${d}"><img ${imgAttrs(cardArt(d),{cssWidth:64,eager:true})} alt=""><small>${CARDS[d].n}</small></button>`).join('')}</div>`:''}`,
 actions:[...(o.lvl<CARD_MAX?[{t:`ارتقا — ${fa(cost)} سکه`,cls:'gold',disabled:!can||S.coins<cost,close:1,fn:()=>cardUp(k)}]:[])]});
 const ov=$('#layer .overlay');$$('[data-swap]',ov).forEach(b=>b.addEventListener('click',()=>{const i=S.deck.indexOf(b.dataset.swap);S.deck[i]=k;save();closeModal();sfx('tap');toast(c.n+' وارد دسته شد');rerender()}))}
function cardUp(k){const o=S.cards[k],need=CARD_UP[o.lvl],cost=CARD_COST[o.lvl];if(o.n<need||S.coins<cost)return toast('کارت یا سکهٔ کافی نداری؛ صندوق باز کن و سکه جمع کن، بعد دوباره امتحان کن.','warn');o.n-=need;S.coins-=cost;o.lvl++;grant({xp:10*o.lvl},true);save();sfx('up');toast(CARDS[k].n+' به سطح کاشف '+fa(o.lvl)+' رسید!','ok');rerender()}
function makeFoe(){const L=league();return{n:pick(PLAYERS.filter(n=>n!==S.name)),lvl:S.firstBattle?1:foeCardLvl(),league:L}}

/* ---------- چوب‌شکن mini-game (isolated in an iframe) ---------- */

const thL=()=>1+league();
function genOpp(){return{base:BASE_LAYOUT.map(b=>({...b}))}}
function combatEnded(r){const out={coins:0,xp:0,trophies:0,chest:null,note:''};const st=S.combat[r.mode];st.played++;if(r.result==='win')st.wins++;st[r.mode==='arena'?'crowns':'stars']+=r.score;
 if(r.friendly){out.xp=15}else{
  const L=league(),floor=LEAGUES[L].min;
  if(r.mode==='arena'){out.coins=r.result==='win'?90+30*r.score+10*L:r.result==='draw'?50:25;out.trophies=r.result==='win'?rint(26,32):r.result==='draw'?0:-rint(14,18)}
  else{out.coins=Math.round(r.loot*r.destruction/100/10)*10;out.trophies=r.result==='win'?r.score*9:-10}
  out.xp=r.result==='win'?40+r.score*10:15;
  if(out.trophies<0){const nt=Math.max(floor,S.trophies+out.trophies);out.trophies=nt-S.trophies;if(out.trophies===0&&r.result==='loss')out.note='در لیگ فعلی، کاپ تو کمتر از حد پایین لیگ نمی‌شود.'}
  S.trophies+=out.trophies;S.best=Math.max(S.best,S.trophies);
  if(r.result==='win'||(r.mode==='siege'&&r.score>=1)){S.winCount++;rollDay();S.day.wins++;const t=(r.mode==='siege'&&r.score===3)||S.winCount%4===0?'gold':'silver';if(addChest(t))out.chest=t;else out.note='همهٔ جایگاه‌های صندوق پر است. یکی را باز کن تا بتوانی صندوق دیگری بگیری.'}
  if(S.firstBattle)S.firstBattle=false;
  if(L!==league()&&league()>L)setTimeout(()=>toast('به لیگ «'+LEAGUES[league()].n+'» رسیدی!','ok'),600)}
 const got=grant({coins:out.coins,xp:out.xp},true);out.coins=got.coins||0;if(got.lost)out.note=(out.note?out.note+' ':'')+'بخشی از سکه‌ها به‌دلیل پر بودن خزانه ذخیره نشد.';
 S.combat.history.unshift({mode:r.mode,result:r.result,score:r.score,foe:r.foe.n,friendly:r.friendly,tr:out.trophies,t:now()});S.combat.history=S.combat.history.slice(0,20);save();checkBadges();return out}
function combatClosed(){renderHUD();rerender();updateDots()}

/* ---------- club: ranking, community, profile ---------- */

let rankMode='trophy';
function board(){const seed=seeded(42);const me={n:S.name||'تو',me:1,tr:S.trophies,dp:S.dp,lv:plLvl()};
 const others=PLAYERS.slice(0,11).map((n,i)=>({n,tr:Math.round(40+seed()*900+i*20),dp:Math.round(10+seed()*260),lv:2+Math.floor(seed()*9)}));
 return[...others,me].sort((a,b)=>rankMode==='trophy'?b.tr-a.tr:b.dp-a.dp)}
let currentClubSid='cafe1',currentSubBizSid='cafe1';
function copyText(txt,label='متن'){if(navigator.clipboard?.writeText){navigator.clipboard.writeText(txt).then(()=>toast(`${label} کپی شد.`,'ok')).catch(()=>toast(`${label}: ${txt}`,'info'))}else toast(`${label}: ${txt}`,'info')}
function genClubToken(sid='global'){
 const C=S.customerClub;const day=new Date().toLocaleDateString('en-CA');
 if((C.tokens||[]).some(t=>t.customer===C.customer&&t.day===day&&t.state==='confirmed'))return toast('خرید پاداش‌دار امروزت قبلاً ثبت شده است.','warn');
 let t=(C.tokens||[]).find(t=>t.customer===C.customer&&t.state==='issued'&&t.expires>now());
 if(t){toast('کد قبلی‌ات هنوز معتبره؛ همون رو به صندوقدار نشون بده.','ok');return rerender();}
 const bytes=new Uint8Array(4);crypto.getRandomValues(bytes);
 const code='JL'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
 const token={id:'POS-'+Math.random().toString(36).slice(2,10),code,sid,customer:C.customer,day,issuedAt:now(),expires:now()+5*60000,state:'issued'};
 C.tokens=(Array.isArray(C.tokens)?C.tokens:[]);C.tokens.push(token);save();toast('کد خرید آماده است؛ تا ۵ دقیقه می‌تونی برای ثبت خرید نشونش بدی.','ok');rerender();
}
function simConfirmClubToken(code,sid='global'){
 const C=S.customerClub;const token=(C.tokens||[]).find(x=>x.code===code);
 if(!token)return toast('کد خرید یافت نشد.','warn');
 if(token.state!=='issued')return toast('این کد قبلاً تأیید یا لغو شده است.','warn');
 if(token.expires<=now())return toast('مهلت استفاده از این کد منقضی شده است. کد تازه بگیر.','warn');
 const day=new Date().toLocaleDateString('en-CA');
 if((C.tokens||[]).some(x=>x.id!==token.id&&x.customer===token.customer&&x.day===day&&x.state==='confirmed'))return toast('خرید پاداش‌دار امروز قبلاً تأیید شده است.','warn');
 token.state='confirmed';token.confirmedAt=now();
 C.visits=Array.isArray(C.visits)?C.visits:[];
 C.visits.push({key:`${sid}:${day}:${token.customer}`,sid,at:now(),customer:token.customer,code:token.code});
 save();toast('خرید حضوری با موفقیت تأیید شد! شرایط پاداش فعال شد.','ok');rerender();
}
function redeemClubCoupon(){
 const C=S.customerClub;const hasPurchase=(C.tokens||[]).some(t=>t.state==='confirmed'&&t.customer===C.customer);
 const hasGame=(S.combat?.arena?.played>0||S.combat?.siege?.played>0||Object.keys(S.visits||{}).length>0);
 const hasCoins=(S.coins||0)>=600;
 if(!hasPurchase)return toast('حداقل ۱ خرید حضوری تأییدشده در کافه/فروشگاه لازم است.','warn');
 if(!hasGame)return toast('انجام حداقل یک بازی یا کشف مکان لازم است.','warn');
 if(!hasCoins)return toast('حداقل ۶۰۰ سکه بازی برای تبدیل به کوپن لازم است.','warn');
 S.coins-=600;const bytes=new Uint8Array(2);crypto.getRandomValues(bytes);
 const code='CP-JL'+Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
 C.coupons=Array.isArray(C.coupons)?C.coupons:[];
 C.coupons.push({id:'CP-'+Math.random().toString(36).slice(2,10),code,title:'کوپن تخفیف ۲۵٪ کافه و کسب‌وکار',pct:25,issuedAt:now(),expires:now()+7*864e5,used:false});
 save();toast('کوپن ۲۵٪ آماده شد؛ ۶۰۰ سکه از موجودی‌ات کم شد.','ok');rerender();
}
function customerClubView(){
 const C=S.customerClub,sid='global';
 const activeToken=(C.tokens||[]).find(t=>t.customer===C.customer&&t.state==='issued'&&t.expires>now());
 const confirmedTokens=(C.tokens||[]).filter(t=>t.customer===C.customer&&t.state==='confirmed');
 const myCoupons=(C.coupons||[]).filter(c=>!c.used&&c.expires>now());
 const hasPurchase=confirmedTokens.length>0;
 const hasGame=(S.combat?.arena?.played>0||S.combat?.siege?.played>0||Object.keys(S.visits||{}).length>0);
 const hasCoins=(S.coins||0)>=600;
 const canRedeem=hasPurchase&&hasGame&&hasCoins;
 const isReturning=confirmedTokens.length>1;
 return `<div class="club-feed" style="gap:16px">
  <section class="card" style="background:linear-gradient(135deg,var(--surface) 0%,var(--surface2) 100%);border:1px solid var(--line);padding:18px">
   <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;flex-wrap:wrap">
    <div>
     <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <span style="display:inline-flex;padding:4px;border-radius:8px;background:var(--gold-soft);color:var(--gold-ink)">${icon('gift')}</span>
      <h2 style="margin:0;font-size:1.15rem;font-weight:900">باشگاه مشتریان</h2>
     </div>
     <p class="muted" style="margin:0;font-size:.84rem">کد مشتری اختصاصی: <code style="font-family:monospace;font-weight:800;color:var(--teal2);direction:ltr;background:var(--surface3);padding:2px 8px;border-radius:6px">${esc(C.customer)}</code></p>
    </div>
    <span class="pill" style="background:var(--teal-soft);color:var(--teal2);font-weight:800;font-size:.78rem">عضویت باشگاهت فعاله</span>
   </div>
   <div class="row" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:10px;text-align:center">
    <div style="background:var(--surface);padding:10px;border-radius:10px;border:1px solid var(--line)">
     <span class="muted" style="font-size:.76rem;display:block">خریدهای ثبت‌شده</span>
     <strong style="font-size:1.3rem;color:var(--teal2);font-weight:900">${fa(confirmedTokens.length)}</strong>
    </div>
    <div style="background:var(--surface);padding:10px;border-radius:10px;border:1px solid var(--line)">
     <span class="muted" style="font-size:.76rem;display:block">کوپن‌های تخفیف</span>
     <strong style="font-size:1.3rem;color:var(--gold-ink);font-weight:900">${fa(myCoupons.length)}</strong>
    </div>
    <div style="background:var(--surface);padding:10px;border-radius:10px;border:1px solid var(--line)">
     <span class="muted" style="font-size:.76rem;display:block">سکه‌های بازی</span>
     <strong style="font-size:1.3rem;color:var(--gold-ink);font-weight:900">${fa(S.coins)}</strong>
    </div>
   </div>
  </section>

  <section class="card">
   ${sectionH('ثبت خرید حضوری', '', 'کد خریدت رو به صندوقدار هرکدام از کسب‌وکارهای همکار نشون بده.')}
   <div style="background:var(--surface2);border:1px dashed var(--line);border-radius:14px;padding:16px;text-align:center">
    <div style="display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:8px;flex-wrap:wrap">
     <b style="font-size:1rem;color:var(--text)">کد خرید همگانی باشگاه مشتریان</b>
     <span class="pill" style="font-size:.7rem;padding:2px 8px">معتبر در همهٔ همکاران</span>
     ${isReturning ? `<span class="pill" style="font-size:.7rem;padding:2px 8px;background:var(--gold-soft);color:var(--gold-ink);font-weight:800">مشتری بازگشتی</span>` : ''}
    </div>
    <p class="muted" style="font-size:.82rem;margin:0 0 14px;line-height:1.5">
     برای ثبت خرید حضوری، فاکتور لازم نیست؛ کدت رو به صندوقدار نشون بده تا خرید رو تأیید کنه.
    </p>
    ${activeToken ? `
     <div style="width:180px;height:180px;margin:12px auto;background:#fff;padding:8px;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.08);display:flex;align-items:center;justify-content:center">
      ${qrSvg(activeToken.code)}
     </div>
     <div style="margin:12px 0">
      <code style="font-family:monospace;font-size:1.6rem;font-weight:900;letter-spacing:3px;color:var(--teal2);direction:ltr;background:var(--surface);padding:6px 20px;border-radius:10px;border:1.5px solid var(--teal)">${esc(activeToken.code)}</code>
     </div>
     <p class="muted" style="font-size:.78rem;margin:0 0 14px">
      این کد تا ۵ دقیقه پس از صدور معتبره؛ ساعت ${new Date(activeToken.expires).toLocaleTimeString('fa-IR')} منقضی می‌شه.
     </p>
     <div class="row wrap-row" style="gap:10px;justify-content:center">
      <button class="btn ghost sm" data-act="copyClubToken" data-code="${esc(activeToken.code)}">${icon('copy')} کپی کد خرید</button>
      <button class="btn teal sm" data-act="simConfirmClubToken" data-code="${esc(activeToken.code)}" data-sid="${sid}">${icon('check')} شبیه‌سازی تأیید خرید توسط صندوقدار</button>
     </div>
    ` : `
     <div style="padding:16px 0">
      <p style="font-size:.86rem;color:var(--muted);margin-bottom:14px">
       بعد از خرید حضوری، دکمهٔ زیر رو بزن تا کدت رو به صندوقدار نشون بدی.
      </p>
      <button class="btn gold" data-act="genClubToken" data-sid="${sid}">
       ${icon('qr')} صدور کد یک‌بارمصرف خرید حضوری
      </button>
     </div>
    `}
    <div style="margin-top:14px;background:var(--surface);border-radius:10px;padding:12px;border:1px solid var(--line);text-align:start;display:flex;align-items:center;gap:10px">
     <div style="width:34px;height:34px;border-radius:8px;background:var(--teal-soft);color:var(--teal2);display:flex;align-items:center;justify-content:center;flex-shrink:0">
      ${icon('qr')}
     </div>
     <div style="font-size:.78rem;color:var(--muted);line-height:1.45">
      <b>اسکن استند کنار صندوق:</b> کد QR کنار صندوق رو اسکن کن تا به باشگاه مشتریان بپیوندی.
     </div>
    </div>
   </div>
  </section>

  <section class="card">
   ${sectionH('با سکه‌های بازی کوپن نمایشی بگیر', '', 'برای کوپن ۲۵٪، خرید حضوری ثبت‌شده داشته باش، یک بازی انجام بده یا مکانی رو کشف کن و دست‌کم ۶۰۰ سکه داشته باش.')}
   <div style="background:var(--surface2);border-radius:12px;padding:14px;margin-bottom:14px">
    <div style="display:flex;flex-direction:column;gap:8px;font-size:.84rem">
     <div style="display:flex;align-items:center;gap:8px;color:${hasPurchase?'var(--teal2)':'var(--muted)'}">
      <span>${hasPurchase ? '✓' : '✗'}</span>
      <span>یک خرید حضوری از کسب‌وکارهای همکار (${hasPurchase ? 'ثبت شده' : 'هنوز ثبت نشده'})</span>
     </div>
     <div style="display:flex;align-items:center;gap:8px;color:${hasGame?'var(--teal2)':'var(--muted)'}">
      <span>${hasGame ? '✓' : '✗'}</span>
      <span>یک بازی انجام بده یا مکانی رو کشف کن (${hasGame ? 'انجام دادی' : 'هنوز انجام ندادی'})</span>
     </div>
     <div style="display:flex;align-items:center;gap:8px;color:${hasCoins?'var(--teal2)':'var(--muted)'}">
      <span>${hasCoins ? '✓' : '✗'}</span>
      <span>دست‌کم ۶۰۰ سکه داشته باش (موجودی فعلی: ${fa(S.coins)} سکه)</span>
     </div>
    </div>
   </div>
   <button class="btn gold grow" data-act="redeemClubCoupon" style="width:100%;height:46px;justify-content:center" ${canRedeem?'':'disabled'}>
    ${icon('gift')} دریافت کوپن نمایشی ۲۵٪ (۶۰۰ سکه)
   </button>
   <p class="muted" style="font-size:.76rem;margin-top:8px;text-align:center">این کدها فقط نمایشی‌اند و در خرید واقعی اعتبار ندارند.</p>
   ${!canRedeem ? `<p class="muted" style="font-size:.76rem;margin-top:8px;text-align:center">هر سه شرط رو کامل کن تا کوپن بگیری.</p>` : ''}
  </section>

  ${myCoupons.length ? `
   <section class="card">
    ${sectionH('کوپن‌های تخفیفت', `<span class="pill active">${fa(myCoupons.length)} کوپن</span>`)}
    <div style="display:flex;flex-direction:column;gap:10px">
     ${myCoupons.map(cp=>`
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:var(--surface2);border:1px solid var(--teal);border-radius:10px;gap:8px;flex-wrap:wrap">
       <div>
        <b style="font-size:.92rem;display:block">${esc(cp.title)}</b>
        <small class="muted" style="font-size:.76rem">اعتبار تا ${new Date(cp.expires).toLocaleDateString('fa-IR')}</small>
       </div>
       <div style="display:flex;align-items:center;gap:8px">
        <code style="font-family:monospace;font-weight:900;font-size:1.05rem;color:var(--teal2);direction:ltr;background:var(--surface);padding:4px 10px;border-radius:6px;border:1px dashed var(--line)">${esc(cp.code)}</code>
        <button class="btn ghost sm" data-act="copyClubCoupon" data-code="${esc(cp.code)}">${icon('copy')} کپی</button>
       </div>
      </div>
     `).join('')}
    </div>
   </section>
  ` : ''}

  <section class="card">
   ${sectionH('سوابق خرید حضوری', '', 'خریدهایی که صندوقدار تأیید کرده.')}
   ${confirmedTokens.length ? `
    <div style="display:flex;flex-direction:column;gap:8px">
     ${confirmedTokens.slice().reverse().map(t=>`
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;background:var(--surface2);border-radius:10px;font-size:.85rem;gap:8px">
       <div>
        <b>${esc(PL[t.sid]?.n || t.sid)}</b>
        <small class="muted" style="display:block;font-size:.74rem">${new Date(t.confirmedAt || t.issuedAt).toLocaleString('fa-IR')} — کد: ${esc(t.code)}</small>
       </div>
       <span class="pill" style="background:var(--teal-soft);color:var(--teal2);font-weight:800;font-size:.72rem">✓ تأییدشده</span>
      </div>
     `).join('')}
    </div>
   ` : `
    <p class="muted" style="text-align:center;padding:18px 0;margin:0;font-size:.85rem">هنوز خرید حضوری‌ای برات ثبت نشده.</p>
   `}
  </section>
 </div>`;
}
let partnerHubTab='all';
function partnerHubView(){
 const bizPlaces=PLACES.filter(p=>p.biz);
 const curSid=(S&&S.currentSubBizSid)||'cafe1';
 const p=PL[curSid]||PLACES.find(x=>x.id===curSid)||bizPlaces[0]||PLACES[0];
 const subState=getMenuSubState(p.id);
 const active=subState.active;
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 const invoices=(M.invoices||[]).filter(i=>i.sid===p.id).sort((a,b)=>(b.created||0)-(a.created||0));

 const plansToDisplay=MENU_PLANS.filter(plan=>{
  if(partnerHubTab==='all')return true;
  if(partnerHubTab==='menu')return plan.id==='basic';
  if(partnerHubTab==='club')return plan.id==='pro';
  if(partnerHubTab==='gold')return plan.id==='plus';
  return true;
 });

 return `<div class="partner-hub-wrap">
  <div class="partner-store-bar">
   <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:200px">
    <span style="color:var(--teal);display:flex;align-items:center">${icon('store')}</span>
    <select id="partnerStoreSel">
     ${bizPlaces.map(b=>`<option value="${b.id}" ${b.id===p.id?'selected':''}>${esc(b.n)} (${CATS[b.cat]?.n||'همکار'})</option>`).join('')}
    </select>
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap">
    <button class="btn ghost sm" data-act="viewMenu" data-id="${p.id}">${icon('book')} مشاهده منو</button>
    <button class="btn ghost sm" data-act="mQrPrint" data-sid="${p.id}">${icon('qr')} استند QR</button>
   </div>
  </div>

  <div class="partner-status-box ${active?'active':''}">
   <div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
     <h3 style="margin:0;font-size:1.1rem">${active ? `اشتراک فعال: پلن ${esc(subState.curPlan?.name || 'حرفه‌ای')}` : `پنل همکاران ${esc(p.n)}`}</h3>
     <span class="pill" style="${active ? 'background:var(--teal);color:#fff' : 'background:var(--surface3);color:var(--muted)'};font-size:.74rem;font-weight:900">
      ${active ? '✓ فعال' : 'غیرفعال'}
     </span>
    </div>
    <p style="margin:0;font-size:.85rem;color:var(--muted);line-height:1.5">
     ${active ? `اشتراک این کسب‌وکار تا ${new Date(active.end).toLocaleDateString('fa-IR')} فعاله و دسترسی به منو، باشگاه مشتریان و پنل مدیریت رو داری.` : 'با فعال کردن اشتراک، این بخش هم برات باز می‌شه.'}
    </p>
   </div>
   <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
    ${active ? `
     <button class="btn gold" data-act="openAdmin" data-sid="${p.id}" style="min-height:42px">${icon('settings')} ورود به پنل مدیریت</button>
    ` : `
     <button class="btn gold" data-act="partnerQuickCheckout" data-plan="pro" data-sid="${p.id}" style="min-height:42px">${icon('gift')} فعال‌سازی پلن پیشنهادی (حرفه‌ای)</button>
    `}
   </div>
  </div>

  <div class="partner-tabs-seg" role="tablist">
   <button class="${partnerHubTab==='all'?'on':''}" data-act="setPartnerTab" data-ptab="all">همه</button>
   <button class="${partnerHubTab==='menu'?'on':''}" data-act="setPartnerTab" data-ptab="menu">منو</button>
   <button class="${partnerHubTab==='club'?'on':''}" data-act="setPartnerTab" data-ptab="club">باشگاه</button>
   <button class="${partnerHubTab==='gold'?'on':''}" data-act="setPartnerTab" data-ptab="gold">طلایی</button>
  </div>

  <div class="partner-cards-grid">
   ${plansToDisplay.map(plan=>{
    const isCur=active&&active.plan===plan.id;
    const isGold=plan.id==='plus';
    const isClub=plan.id==='pro';
    const badgeText=isGold?'طلایی VIP':isClub?'پیشنهاد ما':'پایه منو';
    return `<div class="partner-card-item ${isGold?'gold':isClub?'club':''} ${isCur?'active':''}">
     <span class="p-badge">${badgeText}</span>
     <div class="p-head">
      <h4>${esc(plan.name)}</h4>
      <small>${esc(plan.desc)}</small>
     </div>
     <div class="p-price">
      <b>${fa(plan.price)}</b>
      <small>تومان / ۳۰ روز</small>
     </div>
     ${isCur ? `
      <button class="btn ghost btn-action" data-act="openAdmin" data-sid="${p.id}">
       ${icon('settings')} ورود به پنل مدیریت
      </button>
     ` : `
      <button class="btn ${plan.pop?'gold':'teal'} btn-action" data-act="partnerQuickCheckout" data-plan="${plan.id}" data-sid="${p.id}">
       ${icon('gift')} فعال‌سازی اشتراک ${esc(plan.name)}
      </button>
     `}
     <ul class="p-features">
      ${plan.feats.map(([feat,inc])=>`
       <li class="${inc?'inc':'exc'}">
        ${inc?icon('check'):icon('close')}
        <span>${esc(feat)}</span>
       </li>
      `).join('')}
     </ul>
    </div>`;
   }).join('')}
  </div>

  ${invoices.length ? `
   <section class="card" style="margin-top:10px">
    ${sectionH('صورتحساب‌ها و فاکتورها', '', 'سوابق سفارش‌ها و پرداخت‌های اشتراک همکاران')}
    <div style="display:flex;flex-direction:column;gap:8px">
     ${invoices.map(inv=>`
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;background:var(--surface2);border-radius:12px;gap:8px;flex-wrap:wrap">
       <div>
        <b style="font-size:.9rem;display:block">${esc(inv.title)}</b>
        <small class="muted" style="font-size:.75rem">کد: ${esc(inv.id)} — ${new Date(inv.created||now()).toLocaleDateString('fa-IR')}</small>
       </div>
       <div style="display:flex;align-items:center;gap:10px">
        <span style="font-weight:900;font-size:.95rem">${fa(inv.amount)} تومان</span>
        ${inv.paid ? `
         <span class="pill" style="background:var(--teal-soft);color:var(--teal2)">✓ پرداخت آزمایشی ثبت شد</span>
        ` : inv.canceled ? `
         <span class="pill" style="background:var(--surface3);color:var(--muted)">لغوشده</span>
        ` : `
         <button class="btn gold sm" data-act="mPayInv" data-id="${inv.id}">پرداخت آزمایشی</button>
         <button class="btn ghost sm" data-act="mCancelInv" data-id="${inv.id}">لغو</button>
        `}
       </div>
      </div>
     `).join('')}
    </div>
   </section>
  ` : ''}
 </div>`;
}

function partnerQuickCheckout(planId, sid){
 const p=MENU_PLANS.find(x=>x.id===planId)||MENU_PLANS[1];
 const place=PL[sid]||PLACES.find(x=>x.id===sid)||PLACES[0];
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 M.periods||=[];M.invoices||=[];
 const activePeriods=M.periods.filter(x=>x.sid===sid&&x.end>now());
 const maxEnd=activePeriods.length?Math.max(...activePeriods.map(x=>x.end)):0;
 const start=Math.max(now(),maxEnd),end=start+30*864e5;

 modal({
  title: `فعال‌سازی پلن ${p.name} — ${place.n}`,
  body: `<div class="card" style="margin-bottom:12px;background:var(--surface2)">
   <div class="row" style="justify-content:space-between;align-items:center">
    <b>پلن ${esc(p.name)} (${esc(p.desc)})</b>
    <span class="pill" style="font-weight:900;color:var(--teal2)">${fa(p.price)} تومان</span>
   </div>
   <p style="margin:8px 0 0;font-size:.85rem;color:var(--muted)">دورهٔ ۳۰ روزه: از <b>${new Date(start).toLocaleDateString('fa-IR')}</b> تا <b>${new Date(end).toLocaleDateString('fa-IR')}</b></p>
  </div>
  <p style="font-size:.9rem;line-height:1.6">اشتراکت همون لحظه فعال می‌شه و پنل برات باز می‌شه.</p>
  <p class="muted" style="font-size:.8rem">${icon('info')} تراکنش مالی واقعی انجام نمی‌شود و محیط کاملاً آزمایشی است.</p>`,
  actions: [
   {
    t: 'تأیید پرداخت و فعال‌سازی فوری',
    cls: 'gold',
    close: 1,
    fn: ()=>{
     const inv={id:'INV-M'+Math.floor(100000+Math.random()*900000),sid,title:`اشتراک ۳۰ روزه — پلن ${p.name}`,plan:p.id,amount:p.price,days:30,paid:true,paidAt:now(),start,end,created:now()};
     M.invoices.push(inv);
     M.periods.push({sid,plan:p.id,start,end,invoice:inv.id});
     save();
     sfx('win');
     toast(`پلن ${p.name} برای ${place.n} فعال شد! در حال باز کردن پنل مدیریت...`,'ok');
     rerender();
     setTimeout(()=>{
      openEmbeddedAdminPanel(sid);
     }, 400);
    }
   },
   { t: 'انصراف', cls: 'ghost', close: 1 }
  ]
 });
}

function renderClub(){const el=$('#scr-club');const sub=SUB.club==='rank'?'rank':SUB.club==='customer'?'customer':'feed';
 el.innerHTML=`<div class="wrap club"><div class="club-top">${seg('club',[['feed','تجربه‌ها','camera'],['rank','رتبه‌بندی و دوستان','trophy'],['customer','باشگاه مشتریان','gift']],sub)}</div>${sub==='rank'?rankView():sub==='customer'?customerClubView():communityView()}</div>`}
function renderPartner(){const el=$('#scr-partner');if(!el)return;
 el.innerHTML=`<div class="wrap partner-page"><div class="sec-h wrap-h" style="margin-bottom:14px"><div><h2>پنل و اشتراک همکاران</h2><p>خرید پلن، مدیریت منو و باشگاه کسب‌وکار شما در یک صفحهٔ کامل و مجزا</p></div><div class="head-actions"><button class="btn ghost sm" data-act="goHome">${icon('arrow')} بازگشت به خانه</button></div></div>${partnerHubView()}</div>`}
function rankView(){const b=board();
 return `<div class="club-grid"><section class="card">${sectionH('جدول برترین‌ها',`<div class="mini-seg"><button class="${rankMode==='trophy'?'on':''}" data-act="rankMode" data-k="trophy">کاپ</button><button class="${rankMode==='dp'?'on':''}" data-act="rankMode" data-k="dp">کشف</button></div>`,rankMode==='trophy'?'نمونهٔ نمایشی — بر اساس کاپ نبردها':'نمونهٔ نمایشی — فقط امتیاز کشف حضوری؛ پیروزی‌ها حساب نمی‌شوند')}
 <ol class="board">${b.map((x,i)=>`<li class="${x.me?'me':''} ${i<3?'top'+(i+1):''}"><span class="rk">${fa(i+1)}</span><span class="av">${esc(x.n).slice(0,1)}</span><span class="bn"><b>${esc(x.n)}${x.me?' (تو)':''}</b><small>سطح ${fa(x.lv)}</small></span><strong>${rankMode==='trophy'?trophyIcon()+fa(x.tr):IC.hex+fa(x.dp)}</strong></li>`).join('')}</ol>
 <p class="muted">${icon('info')} بازیکنان این جدول نمونه‌اند؛ رتبه‌بندی آنلاین در نسخهٔ سروری فعال می‌شود.</p></section>
 <section class="card">${sectionH('دوستان','','نمونهٔ نمایشی — نبرد دوستانه کاپ کم و زیاد نمی‌کند')}${FRIENDS.map(f=>`<div class="friend"><span class="av ${f.on?'on':''}">${f.n.slice(0,1)}</span><div><b>${f.n}</b><small>سطح ${fa(f.lv)} — ${fa(f.tr)} کاپ — ${f.on?'آنلاین':'آفلاین'}</small></div><button class="btn ghost sm" data-act="friendly" data-n="${f.n}" data-lv="${f.lv}">${icon('swords')} نبرد</button></div>`).join('')}
 <div class="soon"><span>${icon('users')}</span><div><b>گروه‌ها و رقابت تیمی</b><small>به‌زودی: گروه کاشفان، مأموریت مشترک و لیگ تیمی محله‌ها.</small></div></div></section></div>`}
function communityView(){const mine=S.posts.slice().reverse();
 return `<div class="club-feed"><section class="card share"><span class="sh-ic">${icon('camera')}</span><div><h2>تجربه‌ات را به اشتراک بگذار</h2><p>عکس و چند خط از مکانی که دیده‌ای بفرست. پس از بررسی منتشر می‌شود و ۵ امتیاز کشف می‌گیری.</p></div><button class="btn gold" data-act="post">${icon('camera')} ثبت تجربه</button></section>
 ${mine.length?`<section class="card">${sectionH('ارسال‌های تو','','در نسخهٔ نمایشی، بررسی پس از حدود ۲۰ ثانیه شبیه‌سازی می‌شود.')}${mine.map(p=>`<div class="my-post">${p.img?`<img ${imgAttrs(p.img,{cssWidth:64})} alt="">`:`<span class="ph">${icon('book')}</span>`}<div><b>${PL[p.pl].n}</b><p>${esc(p.t)}</p></div><span class="status ${p.st}">${p.st==='ok'?'منتشر شد':p.st==='rej'?'رد شد':'در انتظار بررسی'}</span></div>`).join('')}</section>`:''}
 <section class="feed">${[...S.posts.filter(p=>p.st==='ok').map(p=>({u:S.name||'تو',pl:p.pl,src:p.img,t:p.t,l:0,mine:1,id:p.id})),...FEED.map((f,i)=>({...f,src:A[f.img],id:'f'+i}))].map(f=>`<article class="post card">${f.src?`<div class="post-img"><img ${imgAttrs(f.src,{cssWidth:380})} alt=""></div>`:''}<div class="post-b"><div class="post-u"><span class="av">${esc(f.u).slice(0,1)}</span><b>${esc(f.u)}</b></div><p>${esc(f.t)}</p><div class="post-f"><button class="link" data-act="openPlace" data-id="${f.pl}">${icon('pin')}${PL[f.pl].n}</button>${f.mine?'<span class="muted">تجربهٔ تو</span>':`<button class="like ${S.likes[f.id]?'on':''}" data-act="like" data-id="${f.id}" aria-pressed="${!!S.likes[f.id]}" aria-label="پسندیدن">${icon('heart')} ${fa(f.l+(S.likes[f.id]?1:0))}</button>`}</div></div></article>`).join('')}</section></div>`}
function renderMe(){const el=$('#scr-me');const L=lvlInfo();const st=S.combat;
 el.innerHTML=`<div class="wrap me-page"><section class="card profile"><div class="pf-top"><span class="avatar big"><img ${imgAttrs(A.hero,{cssWidth:72,eager:true})} alt=""><i class="lvl">${fa(L.l)}</i></span><div class="pf-n"><h2>${esc(S.name||'کاشف')}</h2><small>سطح ${fa(L.l)} — ${fa(L.x)} از ${fa(L.need)} تجربه تا سطح بعد</small>${progress(L.x,L.need,'teal')}</div><button class="btn ghost sm" data-act="editProfile">ویرایش</button></div>
 <div class="pf-stats"><div><b>${fa(visitedCount())}</b><small>مکان کشف‌شده</small></div><div><b>${faD(S.walk/1000)}</b><small>کیلومتر پیاده</small></div><div><b>${fa(Object.values(S.quiz).filter(Boolean).length)}</b><small>پاسخ درست</small></div><div><b>${fa(st.arena.wins+st.siege.wins)}</b><small>پیروزی</small></div></div>
 <div class="pf-int"><small>علاقه‌ها</small><div class="chips">${S.interests.length?S.interests.map(k=>`<span class="chip on" style="--c:${CATS[k].c}"><b class="chip-art">${intArt(k)}</b>${INTERESTS.find(i=>i.k===k).n}</span>`).join(''):'<span class="muted">انتخاب نشده؛ با «ویرایش» انتخاب کن تا پیشنهادها دقیق‌تر شوند.</span>'}</div></div></section>
 <section class="card settings">${sectionH('تنظیمات')}
  <div class="set-row"><span>${icon('sun')} ظاهر</span>${seg('theme',[['light','روشن','sun'],['dark','تیره','moon'],['auto','خودکار','']],S.theme,'small')}</div>
  ${toggle('big','متن بزرگ‌تر',icon('type'))}${toggle('sound','صدا',icon('sound'))}${toggle('vibe','لرزش',icon('bolt'))}${toggle('motion','انیمیشن‌ها',icon('sparkle'))}
  <div class="set-row col"><span>${icon('download')} ذخیره و پشتیبان</span><p class="muted">پیشرفت فقط در همین مرورگر ذخیره می‌شود. برای حفظ آن، فایل پشتیبان بگیر.</p><div class="row wrap-row"><button class="btn ghost sm" data-act="export">${icon('download')} خروجی پشتیبان</button><button class="btn ghost sm" data-act="import">${icon('upload')} بازیابی</button><button class="btn ghost sm danger" data-act="reset">${icon('trash')} شروع دوباره</button></div></div></section>
 <section class="card">${sectionH('نشان‌ها',`<span class="count">${fa(S.badges.length)}/${fa(BADGES.length)}</span>`)}<div class="badges">${BADGES.map(b=>`<div class="badge ${S.badges.includes(b.id)?'on':''}"><span>${icon(b.ic)}</span><b>${b.t}</b><small>${b.d}</small></div>`).join('')}</div></section>
 <section class="card">${sectionH('شهرها','','بعد از اصفهان، شهرهای دیگر با همین ساختار اضافه می‌شوند.')}<div class="cities">${CITIES.map(c=>`<div class="city-c ${c.on?'on':''}"><span>${icon(c.on?'pin':'lock')}</span><b>${c.n}</b><small>${c.on?'فعال':'به‌زودی'}</small></div>`).join('')}</div></section>
 <section class="card about">${sectionH('دربارهٔ این نسخه')}<p>«اصفهان، شهر قابل بازی» تو رو به کشف شهر، انجام مأموریت و تجربه‌های مشترک دعوت می‌کنه. بازی قراره بهانه‌ای برای بیرون رفتن و دیدن شهر باشه، نه جایگزینش.</p><ul class="facts">${['موقعیت مکانی و مسیرها در این نسخه شبیه‌سازی می‌شوند؛ بازی به GPS واقعی وصل نیست.','حریف‌ها را هوش مصنوعی کنترل می‌کند؛ جدول برترین‌ها و فهرست دوستان فعلاً نمونه‌اند.','بررسی تجربه‌ها در این نسخه به‌صورت خودکار شبیه‌سازی می‌شود؛ در نسخهٔ نهایی ناظر انسانی آن‌ها را بررسی می‌کند.','کسب‌وکارها و پیشنهادها نمونه‌اند؛ پرداخت و تخفیف واقعی در دسترس نیست.'].map(t=>`<li>${icon('info')}${t}</li>`).join('')}</ul><button class="link" data-act="replayIntro">${icon('help')} دیدن دوبارهٔ معرفی</button></section></div>`}
const toggle=(k,t,ic='')=>`<label class="tgl"><span>${ic}${t}</span><input type="checkbox" data-set="${k}" ${S[k]?'checked':''}><i></i></label>`;
function editProfile(){const pick=new Set(S.interests);const ov=modal({title:'ویرایش پروفایل',body:`<label class="field"><span>نام کاشف</span><input id="pfName" maxlength="20" value="${esc(S.name)}"></label><span class="field-l">علاقه‌ها</span><div class="chips">${INTERESTS.map(i=>`<button class="chip ${pick.has(i.k)?'on':''}" data-int="${i.k}" aria-pressed="${pick.has(i.k)}" style="--c:${CATS[i.k].c}"><b class="chip-art">${intArt(i.k)}</b>${i.n}</button>`).join('')}</div>`,actions:[{t:'ذخیره',cls:'gold',fn:()=>{S.name=$('#pfName').value.trim().slice(0,20);S.interests=[...pick];closeModal();save();renderHUD();rerender()}}]});
 $('.chips',ov).addEventListener('click',e=>{const c=e.target.closest('[data-int]');if(!c)return;const k=c.dataset.int;pick.has(k)?pick.delete(k):pick.add(k);c.classList.toggle('on');c.setAttribute('aria-pressed',pick.has(k))})}
function postForm(pre){const opts=Object.keys(S.visits).filter(id=>PL[id]);if(!opts.length)return modal({title:'ثبت تجربه',body:`<p>برای ثبت تجربه، اول در یکی از مکان‌ها حضورت رو ثبت کن. بعد می‌تونی تجربه‌ات رو دربارهٔ همون‌جا بنویسی.</p>`,actions:[{t:'رفتن به نقشه',cls:'gold',close:1,fn:()=>go('city','map')}]});
 let img=null;const ov=modal({title:'ثبت تجربه',body:`<label class="field"><span>مکان</span><select id="poPl">${opts.map(id=>`<option value="${id}" ${id===pre?'selected':''}>${PL[id].n}</option>`).join('')}</select></label><label class="field"><span>تجربه‌ات در چند خط</span><textarea id="poT" maxlength="220" rows="3" placeholder="مثلاً از زمان مناسب بازدید بگو یا نکته‌ای برای دیگران بنویس…"></textarea></label><label class="file-in"><input type="file" id="poF" accept="image/*"><span>${icon('camera')} افزودن عکس (اختیاری)</span><img id="poPrev" alt="" hidden></label><p class="muted">${icon('shield')} محتوا پیش از انتشار بررسی می‌شه. لطفاً اطلاعات شخصی یا تصویر چهرهٔ دیگران رو منتشر نکن.</p>`,actions:[{t:'ارسال برای بررسی',cls:'gold',fn:()=>{const t=$('#poT').value.trim();if(t.length<8)return toast('یکم بیشتر بنویس؛ تجربه‌ات باید دست‌کم ۸ حرف داشته باشه.','warn');S.posts.push({id:'p'+now(),pl:$('#poPl').value,t,img,ts:now(),st:'wait',rev:now()+20000});save();closeModal();sfx('up');toast('ارسال شد؛ در انتظار بررسی.','ok');rerender()}}]});
 $('#poF',ov).addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');const k=Math.min(1,520/Math.max(im.width,im.height));c.width=im.width*k;c.height=im.height*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);img=c.toDataURL('image/jpeg',.72);const p=$('#poPrev',ov);p.src=img;p.hidden=false};im.src=r.result};r.readAsDataURL(f)})}
function reviewPosts(){let ch=false;S.posts.forEach(p=>{if(p.st==='wait'&&p.rev<=now()){ch=true;p.st=/https?:|www\./i.test(p.t)?'rej':'ok';if(p.st==='ok'){grant({dp:5,xp:20},true);toast('تجربه‌ات دربارهٔ '+PL[p.pl].n+' منتشر شد — ۵ امتیاز کشف','ok')}else toast('تجربه‌ات منتشر نشد، چون لینک داشت. لینک‌ها رو حذف کن و دوباره بفرست.','warn')}});if(ch){save();checkBadges();if(TAB==='club')rerender()}}
function exportSave(){const blob=new Blob([JSON.stringify({app:'isfahan-cityplay',v:10,at:new Date().toISOString(),state:S})],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='isfahan-cityplay-backup.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);toast('فایل پشتیبان ساخته شد.','ok')}
function importSave(){const i=document.createElement('input');i.type='file';i.accept='application/json,.json';i.onchange=()=>{const f=i.files[0];if(!f)return;if(f.size>10*1024*1024)return toast('فایل پشتیبان باید کوچک‌تر از ۱۰ مگابایت باشد.','warn');const r=new FileReader();r.onload=()=>{try{const d=JSON.parse(r.result);const st=d&&d.state;if(!st||typeof st!=='object'||![9,10].includes(st.v))throw 0;['xp','coins','gems','dp','trophies'].forEach(k=>{if(!Number.isFinite(st[k])||st[k]<0)throw 0});
 modal({title:'بازیابی پشتیبان',body:`<p>پیشرفت فعلی با این فایل جایگزین بشه؟ این نسخه ${fa(st.coins)} سکه و ${fa(Object.keys(st.visits||{}).length)} مکان کشف‌شده داره.</p>`,actions:[{t:'جایگزین کن',cls:'gold',close:1,fn:()=>{setState(st);save();location.reload()}},{t:'انصراف',close:1}]})}catch(e){toast('این فایل پشتیبان معتبر نیست یا با نسخهٔ فعلی بازی سازگار نیست. فایل دیگه‌ای رو امتحان کن.','warn')}};r.readAsText(f)};i.click()}
function resetAll(){modal({title:'شروع دوباره',body:'<p>با شروع دوباره، همهٔ پیشرفتت در این مرورگر پاک می‌شه. اگه می‌خوای نگهش داری، اول از «خروجی پشتیبان» استفاده کن.</p>',actions:[{t:'پاک کن و از نو',cls:'danger',close:1,fn:()=>hardReset()},{t:'انصراف',close:1}]})}
function resInfo(k){const m={coins:['سکه',IC.coin,`سکه‌ها رو برای ارتقای ساختمان‌ها و کارت‌هات خرج کن. با نبرد، تولید کاروانسرا و بازدید از مکان‌ها سکه می‌گیری. ظرفیت خزانه: ${fa(vaultCap())}.`],gems:['فیروزه',IC.gem,'با فیروزه می‌تونی صندوق‌ها رو فوری باز کنی یا زمان ساخت رو کوتاه کنی. از معدن، مأموریت‌ها، پرسش‌های فرهنگی و نشان‌ها هم فیروزه می‌گیری.'],dp:['امتیاز کشف',IC.hex,`امتیاز کشف با ثبت حضور، پاسخ درست به پرسش‌های فرهنگی و انتشار تجربه به دست می‌آد. خرجش نمی‌کنی؛ برای ارتقای تالار فرمانروا لازمه. امتیاز لازم برای سطح بعد: ${fa(TH_DP[Math.min(8,bLvl('th')+1)])}.`]}[k];
 modal({title:m[0],body:`<div class="res-info">${m[1]}<b>${fa(S[k])}</b></div><p>${m[2]}</p>`,actions:[{t:'باشه',cls:'gold',close:1}]})}

/* ---------- QR Code pure JS generator ---------- */

/* ---------- QR print & menu link ---------- */
function qrPrint(sid){
 const p=PL[sid]||PLACES.find(x=>x.id===sid);if(!p)return;
 const url=menuUrl(sid);const w=window.open("","_blank");
 if(!w)return toast("برای چاپ، اجازهٔ باز شدن پنجرهٔ جدید رو به مرورگرت بده.","warn");
 w.document.write(`<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><title>استند منوی دیجیتال ${esc(p.n)}</title><style>body{font-family:IsfahanSans,Tahoma,sans-serif;margin:0;background:#f8f9fa;display:flex;flex-direction:column;align-items:center;min-height:100vh;padding:24px 16px;box-sizing:border-box}.nav-bar{width:100%;max-width:9.2cm;display:flex;justify-content:space-between;gap:10px;margin-bottom:16px}.nav-btn{background:#fff;border:1.5px solid #cbd5e1;padding:8px 14px;border-radius:12px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer;color:#1e293b;text-decoration:none;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 6px rgba(0,0,0,.04);transition:all .15s}.nav-btn:hover{background:#f1f5f9;border-color:#0e9c93;color:#0e9c93}.c{width:100%;max-width:9.2cm;border:2.5px solid #0e9c93;border-radius:24px;padding:32px 24px;text-align:center;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.08);box-sizing:border-box}.c h1{margin:0 0 6px;font-size:24px;color:#1d2738}.c p{margin:0 0 20px;color:#5d6878;font-size:13.5px;line-height:1.6}.c svg{width:6.2cm;height:6.2cm;max-width:100%;margin:0 auto;display:block}.c b{display:block;margin-top:16px;color:#0e9c93;font-size:16px}.c small{display:block;margin-top:6px;color:#8c95a3;font-size:11px;direction:ltr;word-break:break-all}@media print{body{padding:0;background:#fff;display:block}.no-print{display:none !important}.c{box-shadow:none;border-color:#000;margin:0 auto;page-break-inside:avoid}}</style></head><body><div class="nav-bar no-print"><button class="nav-btn" onclick="if(window.opener&&!window.opener.closed){window.opener.focus();window.close();}else{location.href='${menuUrl(sid)}';}">← بازگشت به صفحه قبل</button><button class="nav-btn" onclick="if(window.opener&&!window.opener.closed){try{window.opener.focus();window.opener.location.hash='';if(window.opener.IsfahanApp)window.opener.IsfahanApp.go('home');}catch(e){}window.close();}else{location.href='${location.href.split("#")[0]}';}">بازگشت به خانه 🏠</button></div><div class="c"><h1>${esc(p.n)}</h1><p>برای دیدن منو و قیمت‌های به‌روز، کد زیر رو با دوربین گوشی اسکن کن.</p>${qrSvg(url)}<b>منوی دیجیتال اصفهان</b><small>${esc(url)}</small></div><script>setTimeout(()=>window.print(),400);<\/script></body></html>`);
 w.document.close();
}
const menuUrl=sid=>location.href.split('#')[0]+'#menu/'+sid;

/* ---------- subscription engine ---------- */
function getMenuSubState(sid,time=now()){
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 M.periods||=[];M.invoices||=[];
 const periods=M.periods.filter(p=>p.sid===sid);
 const active=periods.find(p=>p.start<=time&&p.end>time);
 const upcoming=periods.filter(p=>p.start>time).sort((a,b)=>a.start-b.start);
 const expired=periods.reduce((latest,p)=>p.end<=time&&(!latest||p.end>latest.end)?p:latest,null);
 const pendingInv=M.invoices.find(i=>i.sid===sid&&!i.paid&&!i.canceled);
 const curPlan=active?MENU_PLANS.find(p=>p.id===active.plan):null;
 return {active,upcoming,expired,pendingInv,curPlan};
}
function chooseMenuPlan(planId,sid){
 const p=MENU_PLANS.find(x=>x.id===planId);if(!p)return;
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 M.invoices||=[];
 if(M.invoices.some(i=>i.sid===sid&&!i.paid&&!i.canceled))return toast('یک صورتحساب باز دارید؛ ابتدا آن را پرداخت یا لغو کنید.','warn');
 const place=PL[sid]||PLACES.find(x=>x.id===sid);
 modal({title:`انتخاب اشتراک پلن ${p.name}`,body:`<div class="card" style="margin-bottom:12px;background:var(--surface2)"><div class="row" style="justify-content:space-between;align-items:center"><b>پلن ${esc(p.name)} — ۳۰ روزه</b><span class="pill">${fa(p.price)} تومان</span></div><p style="margin:8px 0 0;font-size:.88rem;color:var(--muted)">شروع حضور دیجیتال برای ${esc(place?.n||'کسب‌وکار')} — بدون تمدید خودکار و بدون جریمه انصراف.</p></div><p>با تأییدت، صورتحساب ۳۰روزه ثبت می‌شه. بعد می‌تونی پرداخت آزمایشی رو انجام بدی و اشتراکت رو فعال کنی.</p><p class="muted" style="font-size:.84rem">${icon('info')} این فقط یک شبیه‌ساز آزمایشی است؛ هیچ مبلغی از حسابت کم نمی‌شه.</p>`,actions:[{t:'ثبت صورتحساب منو',cls:'gold',close:1,fn:()=>{if(M.invoices.some(i=>i.sid===sid&&!i.paid&&!i.canceled))return;const inv={id:'INV-M'+Math.floor(100000+Math.random()*900000),sid,title:`اشتراک ۳۰ روزه منوی دیجیتال — پلن ${p.name}`,plan:p.id,amount:p.price,days:30,paid:false,created:now()};M.invoices.push(inv);save();toast('صورتحساب منو صادر شد؛ آماده پرداخت آزمایشی.','ok');openMenuSubscriptionHub(sid,'plan')}},{t:'انصراف',cls:'ghost',close:1}]});
}
function payMenuInvoice(invoiceId){
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 M.periods||=[];M.invoices||=[];
 const inv=M.invoices.find(x=>x.id===invoiceId);if(!inv||inv.paid||inv.canceled)return;
 const sid=inv.sid,activePeriods=M.periods.filter(p=>p.sid===sid&&p.end>now());
 const maxEnd=activePeriods.length?Math.max(...activePeriods.map(p=>p.end)):0;
 const start=Math.max(now(),maxEnd),end=start+(inv.days||30)*864e5;
 modal({title:'پرداخت آزمایشی صورتحساب',body:`<div class="card" style="margin-bottom:12px;background:var(--surface2)"><div class="row" style="justify-content:space-between"><b>${esc(inv.title)}</b><span class="pill" style="font-weight:900;color:var(--teal2)">${fa(inv.amount)} تومان</span></div><p style="margin:8px 0 0;font-size:.86rem;color:var(--muted)">دورهٔ فعال‌سازی: از <b>${new Date(start).toLocaleDateString('fa-IR')}</b> تا <b>${new Date(end).toLocaleDateString('fa-IR')}</b> (${fa(inv.days||30)} روز)</p></div><p>با انتخاب دکمهٔ زیر، پرداخت آزمایشی ثبت می‌شود و اشتراک منوی دیجیتال فعال خواهد شد.</p><p class="muted" style="font-size:.84rem">${icon('info')} تراکنش مالی واقعی انجام نمی‌شود.</p>`,actions:[{t:'تأیید پرداخت آزمایشی',cls:'gold',close:1,fn:()=>{if(inv.paid||inv.canceled)return;inv.paid=true;inv.paidAt=now();inv.start=start;inv.end=end;M.periods.push({sid,plan:inv.plan,start,end,invoice:inv.id});save();sfx('coin');toast('پرداخت آزمایشی با موفقیت ثبت شد و اشتراک منو فعال شد.','ok');openMenuSubscriptionHub(sid,'plan')}},{t:'انصراف',cls:'ghost',close:1}]});
}
function cancelMenuInvoice(invoiceId){
 const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
 const inv=M.invoices?.find(x=>x.id===invoiceId);if(!inv||inv.paid||inv.canceled)return;
 modal({title:'لغو صورتحساب منو',body:'<p>آیا از لغو این صورتحساب اطمینان دارید؟ دوره‌های فعال قبلی دست‌نخورده باقی می‌مانند.</p>',actions:[{t:'لغو صورتحساب',cls:'danger',close:1,fn:()=>{inv.canceled=true;inv.canceledAt=now();save();toast('صورتحساب منو لغو شد.');openMenuSubscriptionHub(inv.sid,'plan')}},{t:'انصراف',cls:'ghost',close:1}]});
}

/* ---------- product catalog management ---------- */
function getProducts(sid){
 S.menuProducts||={};
 if(!Array.isArray(S.menuProducts[sid]))S.menuProducts[sid]=JSON.parse(JSON.stringify(DEFAULT_MENU_PRODUCTS[sid]||[]));
 return S.menuProducts[sid];
}
function toggleProductAvail(sid,pid){
 const prods=getProducts(sid),p=prods.find(x=>x.id===pid);if(!p)return;
 p.avail=p.avail===0?1:0;save();
 toast(p.avail?'محصول موجود شد.':'محصول ناموجود شد.');
 openMenuSubscriptionHub(sid,'products');
}
function updateProductPrice(sid,pid,newPrice){
 const prods=getProducts(sid),p=prods.find(x=>x.id===pid);if(!p)return;
 const num=parseInt(String(newPrice).replace(/[^\d]/g,''),10);
 if(num>0&&num!==p.price){p.price=num;save();toast('قیمت جدید محصول ذخیره شد.','ok')}
}
function openProductEditor(sid,pid){
 const prods=getProducts(sid),existing=pid?prods.find(x=>x.id===pid):null;
 const sections=[...new Set(prods.map(x=>x.sec).filter(Boolean))];let photoData=existing?.img||'';
 const bodyHtml=`<form id="prodEditForm" class="form-grid" data-prevent-submit>
  <div style="display:flex;gap:14px;align-items:center;margin-bottom:8px">
   <div class="prod-th" style="width:72px;height:72px;border:1px solid var(--line);border-radius:14px;overflow:hidden"><img id="prodPrevImg" ${imgAttrs(photoData||A.p_bazaar,{cssWidth:72,eager:true})} style="width:100%;height:100%;object-fit:cover" alt=""></div>
   <div><label class="btn ghost sm" style="cursor:pointer">${icon('camera')} انتخاب تصویر<input type="file" id="prodImgInput" accept="image/*" style="display:none"></label><small class="muted" style="display:block;margin-top:4px">تصویر به‌صورت خودکار فشرده می‌شود</small></div>
  </div>
  <div><label>نام محصول *</label><input type="text" id="prodTitle" value="${esc(existing?.title||'')}" required placeholder="مثال: دبل اسپرسو"></div>
  <div class="row" style="gap:10px"><div style="flex:1"><label>قیمت (تومان) *</label><input type="number" id="prodPrice" value="${existing?.price||''}" required placeholder="مثال: 65000"></div><div style="flex:1"><label>قیمت قبل (اختیاری)</label><input type="number" id="prodOldPrice" value="${existing?.old||''}" placeholder="برای تخفیف"></div></div>
  <div><label>دسته منو</label><input type="text" id="prodSec" list="secList" value="${esc(existing?.sec||(sections[0]||'اصلی'))}" placeholder="انتخاب یا تایپ دسته"><datalist id="secList">${sections.map(s=>`<option value="${esc(s)}">`).join('')}</datalist></div>
  <div><label>توضیحات و ترکیبات</label><textarea id="prodDesc" rows="3" placeholder="توضیح طعم، مواد اولیه یا جزئیات">${esc(existing?.desc||'')}</textarea></div>
  <label class="check-line" style="margin-top:6px"><input type="checkbox" id="prodAvail" ${existing?(existing.avail!==0?'checked':''):'checked'}><span>محصول در حال حاضر موجود است</span></label>
 </form>`;
 const m=modal({title:existing?'ویرایش محصول':'افزودن محصول جدید',body:bodyHtml,actions:[{t:'ذخیره محصول',cls:'gold',close:1,fn:()=>{const form=$('#prodEditForm');if(!form)return;const title=$('#prodTitle',form)?.value?.trim();const price=parseInt($('#prodPrice',form)?.value||'0',10);const old=parseInt($('#prodOldPrice',form)?.value||'0',10);const sec=$('#prodSec',form)?.value?.trim()||'عمومی';const desc=$('#prodDesc',form)?.value?.trim()||'';const avail=$('#prodAvail',form)?.checked?1:0;if(!title)return toast('نام محصول الزامی است.','warn');if(price<=0)return toast('قیمت باید بیشتر از صفر باشد.','warn');if(existing){existing.title=title;existing.price=price;if(old>0)existing.old=old;else delete existing.old;existing.sec=sec;existing.desc=desc;existing.avail=avail;if(photoData)existing.img=photoData}else{prods.unshift({id:'p_'+sid+'_'+Date.now().toString(36),title,price,...(old>0?{old}:{}),sec,desc,avail,...(photoData?{img:photoData}:{})})}save();toast('اطلاعات محصول ذخیره شد.','ok');openMenuSubscriptionHub(sid,'products')}},...(existing?[{t:'حذف محصول',cls:'danger',close:1,fn:()=>{const idx=prods.findIndex(x=>x.id===pid);if(idx!==-1){prods.splice(idx,1);save();toast('محصول از منو حذف شد.');openMenuSubscriptionHub(sid,'products')}}}]:[]),{t:'انصراف',cls:'ghost',close:1}]});
 const fileIn=$('#prodImgInput',m);fileIn?.addEventListener('change',()=>{const file=fileIn.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=e=>{const img=new Image();img.onload=()=>{const canvas=document.createElement('canvas');const max=640;let w=img.width,h=img.height;if(w>max||h>max){if(w>h){h=Math.round(h*max/w);w=max}else{w=Math.round(w*max/h);h=max}}canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,w,h);photoData=canvas.toDataURL('image/jpeg',0.82);const prev=$('#prodPrevImg',m);if(prev)prev.src=photoData};img.src=e.target.result};reader.readAsDataURL(file)});
}

/* ---------- appearance & templates ---------- */
function getMenuConfig(sid){
 S.menuConfig||={};
 const m=STORE_META[sid]||{};
 S.menuConfig[sid]=Object.assign({tpl:'modern',acc:'#0e9c93',phone:m.phone||'',hours:m.hours||'',address:m.address||''},S.menuConfig[sid]||{});
 return S.menuConfig[sid];
}
function setMenuTemplate(sid,tpl){const cfg=getMenuConfig(sid);cfg.tpl=tpl;save();openMenuSubscriptionHub(sid,'qr')}
function setMenuAccent(sid,acc){const cfg=getMenuConfig(sid);cfg.acc=acc;save();openMenuSubscriptionHub(sid,'qr')}

/* ---------- customer digital menu view ---------- */
let currentMenuSecFilter='all',currentMenuSearchText='';
function closeDigitalMenu(){
 const ov=$('#digitalMenuOverlay');
 if(ov){ov.remove();document.body.style.overflow=''}
 if(location.hash.startsWith('#menu/'))history.replaceState(null,'',location.pathname+location.search);
}
function openDigitalMenu(sid){
 const place=PL[sid]||PLACES.find(x=>x.id===sid);if(!place)return;
 const cfg=getMenuConfig(sid),prods=getProducts(sid);
 const meta=STORE_META[sid]||{phone:'031-32214589',address:place.d,hours:'۹ تا ۲۳'};
 const storePhone=cfg.phone||meta.phone||'031-32214589';
 const storeAddress=cfg.address||meta.address||place.d;
 const storeHours=cfg.hours||meta.hours||'۹ تا ۲۳';
 const subState=getMenuSubState(sid);
 currentMenuSecFilter='all';currentMenuSearchText='';
 closeModal(true);
 closeDigitalMenu();
 document.body.style.overflow='hidden';

 const sections=['all',...new Set(prods.map(x=>x.sec).filter(Boolean))];

 const el=h(`<div id="digitalMenuOverlay" class="dm-fullscreen-overlay t-${cfg.tpl}" style="--acc:${cfg.acc}" role="dialog" aria-modal="true" aria-label="منوی دیجیتال ${esc(place.n)}">
  <header class="dm-fs-header">
   <div style="display:flex;align-items:center;gap:8px">
    <button class="btn ghost sm" id="dmCloseFsBtn" style="gap:6px">${icon('arrow')} بازگشت</button>
   </div>
   <div style="display:flex;gap:6px;align-items:center">
    <a href="tel:${storePhone}" class="btn ghost sm" title="تماس تلفنی">${icon('phone')} <span class="hide-sm">تماس</span></a>
    <button class="btn ghost sm" data-act="shareMenu" data-id="${sid}" title="اشتراک‌گذاری منو">${icon('share')}</button>
    <button class="btn ghost sm" data-act="mQrPrint" data-sid="${sid}" title="استند QR">${icon('qr')}</button>
    <button class="btn teal sm" data-act="manageMenu" data-id="${sid}" title="پنل مدیریت منو">${icon('settings')} <span class="hide-xs">مدیریت</span></button>
   </div>
  </header>
  <div class="dm-fs-body">
   <div class="dm-head-cover" style="height:190px">
    <img ${imgAttrs(place.img?(A[place.img]||place.img):A.p_bazaar,{cssWidth:400,eager:true})} alt="">
    <div class="dm-head-shade"></div>
    <div class="dm-head-info" style="bottom:14px;inset-inline:20px">
     <div style="display:flex;gap:8px;margin-bottom:6px">
      <span class="pill" style="background:var(--teal);color:#fff;font-weight:900;font-size:.74rem">${subState.active?'همکار رسمی اصفهان':'نسخه آزمایشی'}</span>
      <span class="pill" style="background:rgba(255,255,255,.2);color:#fff;font-size:.74rem">${CATS[place.cat]?.n||'کسب‌وکار'}</span>
     </div>
     <h1 style="font-size:1.6rem;margin:0 0 4px">${esc(place.n)}</h1>
     <p style="margin:0;font-size:.88rem;opacity:.95">${esc(storeAddress)} — ساعت کار: ${esc(storeHours)}</p>
    </div>
   </div>
   <div style="padding:16px 16px 8px;display:flex;flex-direction:column;gap:12px;background:var(--surface);border-bottom:1px solid var(--line)">
    <div class="dm-search" style="margin:0">
     ${icon('compass')}
     <input type="search" id="dmFsSearchInput" placeholder="جستجو در محصولات، طعم‌ها و ترکیبات منو…" value="">
    </div>
    <div class="seg" id="dmFsSecSeg" style="overflow-x:auto;padding-bottom:2px">
     ${sections.map(s=>`<button class="seg-b ${s==='all'?'on':''}" data-dm-sec="${esc(s)}">${s==='all'?'همه دسته‌ها':esc(s)}</button>`).join('')}
    </div>
   </div>
   <div id="dmFsItemsContainer"></div>
   <footer style="margin-top:auto;padding:24px 16px;text-align:center;border-top:1px solid var(--line);background:var(--surface2)">
    <p class="muted" style="font-size:.85rem;margin:0 0 10px">${esc(place.n)} — ارائه‌شده در بستر شهر قابل بازی اصفهان</p>
    <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">
     <button class="btn ghost sm" data-act="mQrPrint" data-sid="${sid}">${icon('printer')} چاپ استند QR</button>
     <button class="btn ghost sm" data-act="mQrDl" data-sid="${sid}">${icon('download')} دانلود کد QR</button>
     <button class="btn ghost sm" data-act="manageMenu" data-id="${sid}">${icon('settings')} پنل همکاران و اشتراک</button>
    </div>
   </footer>
  </div>
 </div>`);

 document.body.appendChild(el);

 const renderItems=()=>{
  const filtered=prods.filter(p=>{
   const matchSec=currentMenuSecFilter==='all'||p.sec===currentMenuSecFilter;
   const q=currentMenuSearchText.trim().toLowerCase();
   const matchQuery=!q||p.title.toLowerCase().includes(q)||(p.desc&&p.desc.toLowerCase().includes(q));
   return matchSec&&matchQuery;
  });
  const container=$('#dmFsItemsContainer',el);if(!container)return;
  if(filtered.length===0){
   container.innerHTML=`<div class="empty-state" style="padding:48px 16px;text-align:center"><p class="muted">محصولی با این جستجو پیدا نشد.</p></div>`;
   return;
  }
  container.innerHTML=`<div class="dm-catalog-grid">${filtered.map(item=>`<article class="card dm-item ${item.avail===0?'na':''}" data-dm-pid="${item.id}">
   <div class="dm-item-th">
    <img ${imgAttrs(item.img||(place.img?(A[place.img]||place.img):A.p_bazaar),{cssWidth:72})} alt="">
   </div>
   <div class="dm-item-content">
    <div class="dm-item-top">
     <h3 class="dm-item-title">${esc(item.title)}</h3>
     ${item.pop?`<span class="pill dm-item-badge">محبوب</span>`:''}
    </div>
    <p class="dm-item-desc">${esc(item.desc||'')}</p>
    <div class="dm-item-foot">
     <div class="dm-item-pricing">
      ${item.old?`<span class="dm-item-old">${fa(item.old)}</span>`:''}
      <span class="dm-item-price">${fa(item.price)} <small>تومان</small></span>
     </div>
     <div class="dm-item-action">
      ${item.avail===0?`<span class="pill na">ناموجود</span>`:`<span class="btn ghost sm">مشاهده</span>`}
     </div>
    </div>
   </div>
  </article>`).join('')}</div>`;
  $$('[data-dm-pid]',container).forEach(card=>{card.addEventListener('click',()=>openProductDetailModal(sid,card.dataset.dmPid))});
 };

 renderItems();

 $('#dmCloseFsBtn',el)?.addEventListener('click',closeDigitalMenu);
 $('#dmFsSearchInput',el)?.addEventListener('input',e=>{
  currentMenuSearchText=e.target.value;
  renderItems();
 });
 $$('#dmFsSecSeg [data-dm-sec]',el).forEach(btn=>{
  btn.addEventListener('click',()=>{
   currentMenuSecFilter=btn.dataset.dmSec;
   $$('#dmFsSecSeg [data-dm-sec]',el).forEach(b=>b.classList.toggle('on',b.dataset.dmSec===currentMenuSecFilter));
   renderItems();
  });
 });
}
function openProductDetailModal(sid,pid){
 const prods=getProducts(sid),p=prods.find(x=>x.id===pid);const place=PL[sid]||PLACES.find(x=>x.id===sid);if(!p)return;
 modal({title:p.title,img:p.img||(place.img?(A[place.img]||place.img):A.p_bazaar),body:`<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px"><span class="pill">${esc(p.sec||'عمومی')}</span><div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap">${p.old?`<span style="text-decoration:line-through;color:var(--faint);font-size:.9rem">${fa(p.old)}</span>`:''}<b style="font-size:1.3rem;color:var(--teal2)">${fa(p.price)} تومان</b></div></div><p style="line-height:1.8;font-size:.95rem">${esc(p.desc||'توضیحی برای این محصول ثبت نشده.')}</p><div class="card" style="margin-top:14px;background:var(--surface2)"><div class="row wrap-row" style="justify-content:space-between;align-items:center;gap:6px"><small class="muted">کسب‌وکار: ${esc(place?.n||'')}</small><span class="pill" style="font-size:.76rem">${p.avail!==0?'موجود':'فعلاً ناموجود'}</span></div></div>`,actions:[{t:'بازگشت به منو',cls:'gold',close:1}]});
}
function openAdminLaunchModal(sid='cafe1'){
 const place=PL[sid]||PLACES.find(x=>x.id===sid)||PLACES.find(x=>x.biz)||PLACES[0];
 const curSid=place.id;
 const prods=getProducts(curSid);
 const subState=getMenuSubState(curSid);
 const catName=CATS[place.cat]?.n||'کسب‌وکار';
 const active=subState.active;
 const meta=STORE_META[curSid]||{};
 const cfg=getMenuConfig(curSid);
 const hours=cfg.hours||meta.hours||place.h||'۹ تا ۲۳:۳۰';
 modal({
  title:`مدیریت منوی ${esc(place.n)}`,
  img:place.img?(A[place.img]||place.img):A.p_bazaar,
  body:`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px"><span class="pill">${esc(catName)}</span><span class="pill" style="background:${active?'var(--teal-soft)':'var(--surface3)'};color:${active?'var(--teal2)':'var(--muted)'}">${active?'اشتراک فعال':'نیازمند فعال‌سازی'}</span></div><p style="line-height:1.8;font-size:.95rem">${esc(place.d||'پنل مدیریت منوی دیجیتال و تنظیمات اشتراک و کد QR.')}</p><div class="card" style="margin-top:14px;background:var(--surface2);display:flex;flex-direction:column;gap:8px"><div class="row" style="justify-content:space-between;align-items:center"><small class="muted">تعداد محصولات منو:</small><b>${fa(prods.length)} محصول</b></div><div class="row" style="justify-content:space-between;align-items:center"><small class="muted">ساعات کاری:</small><span>${esc(hours)}</span></div><div class="row" style="justify-content:space-between;align-items:center"><small class="muted">وضعیت اشتراک:</small><span>${active?`اعتبار تا ${new Date(active.end).toLocaleDateString('fa-IR')}`:'بدون اشتراک فعال'}</span></div></div>`,
  actions:[
   active
     ? {t:'ورود به پنل مدیریت',cls:'gold',close:1,fn:()=>openEmbeddedAdminPanel(curSid)}
     : {t:'خرید و فعال‌سازی اشتراک',cls:'gold',close:1,fn:()=>openMenuSubscriptionHub(curSid,'plan')},
   {t:'مشاهده منوی دیجیتال',cls:'ghost',close:1,fn:()=>openDigitalMenu(curSid)},
   {t:'انصراف',cls:'ghost',close:1}
  ]
 });
}


function renderMenu(){
 const el=$('#scr-menu');if(!el)return;
 const biz=PLACES.filter(p=>p.biz);
 el.innerHTML=`<div class="wrap" style="padding-top:14px">
  <div class="sec-h wrap-h" style="margin-bottom:16px">
   <div>
    <h2>منوی دیجیتال کافه‌ها و رستوران‌های اصفهان</h2>
    <p>منوی دیجیتال کافه‌ها و رستوران‌های شهر رو ببین و قیمت‌ها رو بررسی کن؛ کسب‌وکارهای همکار رو هم روی نقشه پیدا کن.</p>
   </div>
   <div class="head-actions">
    <button class="btn ghost sm" data-act="goHome" style="gap:4px">${icon('arrow')} بازگشت به خانه</button>
    <button class="btn ghost sm" data-act="partner" style="gap:6px">${icon('settings')} ورود همکاران</button>
   </div>
  </div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr));gap:16px">
   ${biz.map(p=>{
    const c=CATS[p.cat];
    const sub=getMenuSubState(p.id);
    const prods=getProducts(p.id);
    const meta=STORE_META[p.id]||{};
    return `<article class="card" style="display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--line);background:var(--surface)">
     <div style="display:flex;gap:12px;align-items:center">
      <div style="width:60px;height:60px;border-radius:14px;overflow:hidden;flex:none;background:var(--surface2);border:1px solid var(--line)">
       <img ${imgAttrs(p.img?(A[p.img]||p.img):A.p_bazaar,{cssWidth:60})} style="width:100%;height:100%;object-fit:cover" alt="">
      </div>
      <div style="flex:1;min-width:0">
       <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
        <span class="pill" style="font-size:.7rem;padding:2px 8px;--c:${c.c}">${icon(c.ic)} ${c.n}</span>
        ${sub.active?`<span class="pill" style="font-size:.68rem;background:var(--teal-soft);color:var(--teal2);font-weight:900">اشتراک فعال</span>`:''}
       </div>
       <h3 style="margin:4px 0 2px;font-size:1.05rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.n)}</h3>
       <small class="muted" style="display:block;font-size:.76rem">${meta.hours||esc(p.d)}</small>
      </div>
     </div>
     <p style="margin:0;font-size:.84rem;color:var(--muted);line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.d)}</p>
     <div style="display:flex;justify-content:space-between;align-items:center;font-size:.78rem;color:var(--muted);border-top:1px dashed var(--line);padding-top:10px">
      <span>${icon('list')} ${fa(prods.length)} محصول</span>
      <span>${icon('walk')} ${fmtDist(dist(p))}</span>
     </div>
     <div class="row" style="gap:8px;margin-top:2px">
      <button class="btn gold sm grow" data-act="viewMenu" data-id="${p.id}">${icon('book')} مشاهده منو</button>
      <button class="btn ghost sm" data-act="manageMenu" data-id="${p.id}" title="مدیریت این کسب‌وکار">${icon('settings')} مدیریت</button>
     </div>
    </article>`;
   }).join('')}
  </div>
 </div>`;
}

/* ---------- merchant menu & subscription hub ---------- */
function openMenuSubscriptionHub(sid='cafe1',tab='plan'){
 const p=PL[sid]||PLACES.find(x=>x.id===sid)||PLACES.find(x=>x.biz);const curSid=p.id;
 const subState=getMenuSubState(curSid),cfg=getMenuConfig(curSid),prods=getProducts(curSid);
 const bizPlaces=PLACES.filter(x=>x.biz),url=menuUrl(curSid);
 const renderTabContent=()=>{
  if(tab==='plan'){
   const active=subState.active,upcoming=subState.upcoming,curPlan=subState.curPlan;
   const M=S.menuSubscription||={periods:[],invoices:[],version:'MENU-1.0'};
   const invoices=(M.invoices||[]).filter(i=>i.sid===curSid).sort((a,b)=>(b.created||0)-(a.created||0));
   return `<div class="m9-status-box">
    <div class="m9-status-ic">${icon('store')}</div>
    <div class="m9-status-body">
     <div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px"><h3>${curPlan?`پلن ${esc(curPlan.name)}`:'هنوز اشتراک فعالی ندارید'}</h3><span class="m9-state ${active?'active':''}">${active?'فعال (نمونه)':'فعال نشده'}</span></div>
     <p>${active?`اعتبار دوره فعلی تا <b>${new Date(active.end).toLocaleDateString('fa-IR')}</b>؛ بدون تمدید خودکار.`:'یک اشتراک ۳۰ روزه انتخاب کنید تا منوی دیجیتال و لینک اختصاصی فوراً فعال شود.'}</p>
     ${upcoming.length?`<div style="margin-top:8px;font-size:.82rem;color:var(--teal2)">${icon('check')} دورهٔ بعدی در صف: پلن ${MENU_PLANS.find(x=>x.id===upcoming[0].plan)?.name||upcoming[0].plan} از ${new Date(upcoming[0].start).toLocaleDateString('fa-IR')} تا ${new Date(upcoming[0].end).toLocaleDateString('fa-IR')}</div>`:''}
    </div>
   </div>
   <div style="margin-top:16px">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><div><b style="font-size:1.05rem">پلن‌های اشتراک منوی دیجیتال</b><small class="muted" style="display:block">دوره‌های ۳۰روزه، بدون قرارداد بلندمدت یا هزینهٔ راه‌اندازی</small></div></div>
    <div class="m9-plans">${MENU_PLANS.map(plan=>{const isCur=active&&active.plan===plan.id;return `<div class="m9-plan ${plan.pop?'recommended':''}">${plan.pop?`<span class="m9-plan-ribbon">پیشنهاد ما</span>`:''}<div class="m9-plan-h"><small>${esc(plan.desc)}</small><h3>${esc(plan.name)}</h3></div><div class="m9-plan-price"><b>${fa(plan.price)} <small style="font-size:.85rem;font-weight:400">تومان</small></b><span>برای ۳۰ روز</span></div><button class="btn ${plan.pop?'gold':'ghost'} wide" data-act="mChoosePlan" data-plan="${plan.id}" data-sid="${curSid}">${isCur?'تمدید برای دوره بعد':`انتخاب پلن ${plan.name}`}</button>${isCur?`<div class="m9-plan-cur">${icon('check')} پلن فعلی این کسب‌وکار</div>`:''}<ul>${plan.feats.map(([feat,inc])=>`<li class="${inc?'inc':'exc'}">${inc?icon('check'):icon('close')}<span>${esc(feat)}</span></li>`).join('')}</ul></div>`}).join('')}</div>
   </div>
   <div style="margin-top:20px">
    <b>صورتحساب‌های منوی دیجیتال</b>
    <div class="m9-invoices">${invoices.length===0?`<div class="empty-state" style="padding:18px;text-align:center;background:var(--surface2);border-radius:14px"><p class="muted" style="margin:0">هنوز صورتحسابی برای این کسب‌وکار صادر نشده است.</p></div>`:''}${invoices.map(inv=>`<div class="m9-inv"><div class="m9-inv-info"><b>${esc(inv.title)}</b><small>شماره: ${esc(inv.id)} — تاریخ: ${new Date(inv.created||now()).toLocaleDateString('fa-IR')}</small></div><div class="m9-inv-amt">${fa(inv.amount)} تومان</div><div>${inv.paid?`<span class="pill" style="background:var(--teal-soft);color:var(--teal2)">${icon('check')} پرداخت آزمایشی ثبت شد</span>`:inv.canceled?`<span class="pill" style="background:var(--surface3);color:var(--muted)">لغوشده</span>`:`<div class="m9-inv-acts"><button class="btn gold sm" data-act="mPayInv" data-id="${inv.id}">پرداخت آزمایشی</button><button class="btn ghost sm" data-act="mCancelInv" data-id="${inv.id}">لغو</button></div>`}</div></div>`).join('')}</div>
   </div>
   <p class="note" style="margin-top:16px">${icon('info')} این بخش آزمایشی است؛ می‌تونی بدون پرداخت واقعی، روند ثبت و فعال‌سازی اشتراک رو امتحان کنی.</p>`;
  }
  if(tab==='products'){
   return `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px"><div><b>محصولات منو (${fa(prods.length)} محصول)</b><small class="muted" style="display:block">تغییر سریع قیمت و وضعیت موجودی، یا ویرایش کامل هر محصول</small></div><button class="btn gold sm" data-act="mAddProd" data-sid="${curSid}">${icon('plus')} افزودن محصول جدید</button></div>
   <div style="overflow-x:auto;background:var(--surface2);border:1px solid var(--line);border-radius:14px">
    <table class="prod-table"><thead><tr><th>تصویر</th><th>نام و مشخصات</th><th>دسته منو</th><th>قیمت (تومان)</th><th>موجودی</th><th>عملیات</th></tr></thead><tbody>${prods.map(item=>`<tr class="${item.avail===0?'na':''}"><td><div class="prod-th"><img ${imgAttrs(item.img||(p.img?(A[p.img]||p.img):A.p_bazaar),{cssWidth:64})} alt=""></div></td><td><b>${esc(item.title)}</b><small style="display:block;color:var(--muted);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.desc||'')}</small></td><td><span class="pill" style="font-size:.76rem">${esc(item.sec||'عمومی')}</span></td><td><input class="price-in" type="text" value="${fa(item.price)}" data-sid="${curSid}" data-pid="${item.id}" title="قیمت جدید را وارد کرده و Enter یا کلیک بیرون بزنید"></td><td><label class="check-line" style="margin:0;font-size:.82rem"><input type="checkbox" ${item.avail!==0?'checked':''} data-act="mQuickAvail" data-sid="${curSid}" data-pid="${item.id}"><span>${item.avail!==0?'موجود':'ناموجود'}</span></label></td><td><button class="btn ghost sm" data-act="mEditProd" data-sid="${curSid}" data-pid="${item.id}" title="ویرایش کامل">${icon('edit')}</button></td></tr>`).join('')}</tbody></table>
   </div>`;
  }
  if(tab==='theme'){
   const swatches=['#0e9c93','#1f5faf','#f2a516','#cf3f33','#7a4bd1','#283648'];
   return `<div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px">
    <div style="flex:1;min-width:280px">
     <b>قالب منوی دیجیتال</b>
     <div class="tpls">
      <div class="tpl ${cfg.tpl==='modern'?'on':''}" data-act="mSetTpl" data-sid="${curSid}" data-tpl="modern"><div class="pv" style="background:#fff;border:1px solid #e1e7ec"><i style="background:var(--teal);width:60%"></i><i style="background:#e1e7ec;width:80%"></i><i style="background:#e1e7ec;width:40%"></i></div><small>مدرن</small></div>
      <div class="tpl ${cfg.tpl==='classic'?'on':''}" data-act="mSetTpl" data-sid="${curSid}" data-tpl="classic"><div class="pv" style="background:#fdfbf7;border:1px solid #ebd9c5"><i style="background:#c35400;width:60%"></i><i style="background:#ebd9c5;width:80%"></i><i style="background:#ebd9c5;width:40%"></i></div><small>کلاسیک</small></div>
      <div class="tpl ${cfg.tpl==='dark'?'on':''}" data-act="mSetTpl" data-sid="${curSid}" data-tpl="dark"><div class="pv" style="background:#121820;border:1px solid #233142"><i style="background:#7ff3e6;width:60%"></i><i style="background:#233142;width:80%"></i><i style="background:#233142;width:40%"></i></div><small>تیره</small></div>
     </div>
     <b>رنگ شاخص منو</b>
     <div class="swatches">${swatches.map(c=>`<button class="sw ${cfg.acc===c?'on':''}" style="background:${c}" data-act="mSetAcc" data-sid="${curSid}" data-color="${c}" aria-label="رنگ ${c}"></button>`).join('')}</div>
     <div style="margin-top:16px">
      <button class="btn gold sm wide" data-act="viewMenu" data-id="${curSid}">${icon('book')} دیدن منو در صفحهٔ کامل</button>
     </div>
    </div>
    <div style="flex:1;min-width:260px">
     <div style="text-align:center;margin-bottom:6px"><b style="font-size:.9rem">پیش‌نمایش منو روی گوشی مشتری</b></div>
     <div class="phone-preview">
      <div class="dm-view t-${cfg.tpl}" style="--acc:${cfg.acc};font-size:.82rem">
       <div class="dm-head-cover" style="height:100px"><img ${imgAttrs(p.img?(A[p.img]||p.img):A.p_bazaar,{cssWidth:380,eager:true})} alt=""><div class="dm-head-shade"></div><div class="dm-head-info" style="bottom:6px;inset-inline:8px"><h1 style="font-size:1.05rem">${esc(p.n)}</h1><p style="font-size:.7rem">${esc(p.d)}</p></div></div>
       <div class="dm-items" style="padding:8px;gap:6px;max-height:320px;overflow-y:auto">${prods.slice(0,4).map(item=>`<div class="dm-item" style="padding:6px;gap:8px"><div class="dm-item-th" style="width:48px;height:48px"><img ${imgAttrs(item.img||(p.img?(A[p.img]||p.img):A.p_bazaar),{cssWidth:48})} alt=""></div><div class="dm-item-content"><h3 style="font-size:.85rem">${esc(item.title)}</h3><div class="dm-item-foot" style="padding-top:2px"><span class="dm-item-price" style="font-size:.82rem">${fa(item.price)} ت</span><span class="pill" style="font-size:.65rem">${item.avail!==0?'موجود':'ناموجود'}</span></div></div></div>`).join('')}</div>
      </div>
     </div>
    </div>
   </div>`;
  }
  if(tab==='qr'){
   return `<div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px">
    <div style="flex:1;min-width:280px">
     <b>کد QR و لینک اختصاصی</b>
     <div class="qr-box" style="margin-top:8px">
      <div class="qr-stage">${qrSvg(url,cfg.acc||'#14202B')}</div>
      <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:8px">
       <div class="link-box"><code>${esc(url)}</code><button class="btn ghost sm" data-act="mCopyLink" data-url="${esc(url)}">${icon('copy')} کپی</button></div>
       <div class="row" style="gap:6px"><button class="btn ghost sm grow" data-act="mQrDl" data-sid="${curSid}">${icon('download')} دانلود PNG</button><button class="btn ghost sm grow" data-act="mQrPrint" data-sid="${curSid}">${icon('printer')} چاپ استند QR</button></div>
       <button class="btn gold sm wide" data-act="viewMenu" data-id="${curSid}">${icon('book')} دیدن منو در صفحهٔ کامل</button>
      </div>
     </div>
    </div>
    <div style="flex:1;min-width:260px">
     <div style="text-align:center;margin-bottom:6px"><b style="font-size:.9rem">پیش‌نمایش منو روی گوشی مشتری</b></div>
     <div class="phone-preview">
      <div class="dm-view t-${cfg.tpl}" style="--acc:${cfg.acc};font-size:.82rem">
       <div class="dm-head-cover" style="height:100px"><img ${imgAttrs(p.img?(A[p.img]||p.img):A.p_bazaar,{cssWidth:380,eager:true})} alt=""><div class="dm-head-shade"></div><div class="dm-head-info" style="bottom:6px;inset-inline:8px"><h1 style="font-size:1.05rem">${esc(p.n)}</h1><p style="font-size:.7rem">${esc(p.d)}</p></div></div>
       <div class="dm-items" style="padding:8px;gap:6px;max-height:320px;overflow-y:auto">${prods.slice(0,4).map(item=>`<div class="dm-item" style="padding:6px;gap:8px"><div class="dm-item-th" style="width:48px;height:48px"><img ${imgAttrs(item.img||(p.img?(A[p.img]||p.img):A.p_bazaar),{cssWidth:48})} alt=""></div><div class="dm-item-content"><h3 style="font-size:.85rem">${esc(item.title)}</h3><div class="dm-item-foot" style="padding-top:2px"><span class="dm-item-price" style="font-size:.82rem">${fa(item.price)} ت</span><span class="pill" style="font-size:.65rem">${item.avail!==0?'موجود':'ناموجود'}</span></div></div></div>`).join('')}</div>
      </div>
     </div>
    </div>
   </div>`;
  }
  return '';
 };
 const bodyHtml=`<div class="menu-hub">
  <div class="m-store-select"><label for="hubStoreSel" style="font-size:.88rem;color:var(--muted);white-space:nowrap">${icon('store')} کسب‌وکار همکار:</label><select id="hubStoreSel">${bizPlaces.map(b=>`<option value="${b.id}" ${b.id===curSid?'selected':''}>${b.n} (${CATS[b.cat].n})</option>`).join('')}</select><button class="btn ghost sm" data-act="viewMenu" data-id="${curSid}">${icon('book')} مشاهده منو</button><button class="btn ghost sm" data-act="manageMenu" data-id="${curSid}">${icon('settings')} پنل همکاران</button></div>
  <div class="seg" id="hubTabSeg"><button class="seg-b ${tab==='plan'?'on':''}" data-hub-tab="plan">${icon('gift')} اشتراک منو</button><button class="seg-b ${tab==='products'?'on':''}" data-hub-tab="products">${icon('list')} محصولات و قیمت‌ها</button><button class="seg-b ${tab==='theme'?'on':''}" data-hub-tab="theme">${icon('sparkle')} قالب</button><button class="seg-b ${tab==='qr'?'on':''}" data-hub-tab="qr">${icon('qr')} کد QR اختصاصی</button></div>
  <div id="hubContentArea">${renderTabContent()}</div>
 </div>`;
 const m=modal({title:`پنل مدیریت منوی دیجیتال — ${p.n}`,body:bodyHtml,cls:'menu-sheet',wide:true,actions:[{t:'بستن پنل',cls:'ghost',close:1}]});
 const storeSel=$('#hubStoreSel',m);storeSel?.addEventListener('change',()=>{openMenuSubscriptionHub(storeSel.value,tab)});
 $$('#hubTabSeg [data-hub-tab]',m).forEach(btn=>{btn.addEventListener('click',()=>{openMenuSubscriptionHub(curSid,btn.dataset.hubTab)})});
 const priceInputs=$$('.price-in',m);priceInputs.forEach(inp=>{const doUpdate=()=>updateProductPrice(inp.dataset.sid,inp.dataset.pid,inp.value);inp.addEventListener('blur',doUpdate);inp.addEventListener('keydown',e=>{if(e.key==='Enter')inp.blur()})});
}

let combatEnginePromise = null;
let combatStarting = false;
function loadCombatEngine() {
  if (!combatEnginePromise) {
    combatEnginePromise = import("../features/combat/index.js").then(m => m.createCombatEngine({
      $, $$, A, BT, BUILDING_ART, CA, CARDS, CHEST_T, IC, LEAGUES, S,
      SIEGE_GENERIC_RUIN, SIEGE_RUINS, arenaBuildingLevel, bLvl, buildingArt, cardArt, clamp,
      clearActiveCombat: () => { activeCombat = null; },
      combatClosed, combatEnded, crownRow, esc, fa, genOpp, h, icon, rnd, save, sfx,
      starRow, startBattle, thL, trophyIcon, typeOf
    }));
  }
  return combatEnginePromise;
}
function warmCombatEngine() { loadCombatEngine().catch(() => { combatEnginePromise = null; }); }
async function startBattle(mode, o = {}) {
  if (activeCombat || combatStarting) return;
  closeModal(true);
  combatStarting = true;
  try {
    $('#toasts').replaceChildren();
    const engine = await loadCombatEngine();
    const L = league(), first = S.firstBattle && !o.friendly;
    const foe = o.foe || makeFoe();
    const opts = { friendly: !!o.friendly, foe, towerMul: towerMul(), armyBonus: Math.floor((bLvl('th') - 1) / 2), factor: first ? .85 : 1 + .04 * L, level: first || S.trophies < 80 ? 'easy' : S.trophies >= 900 ? 'hard' : 'normal', foeDeck: shuf([...Object.keys(CARDS)]).slice(0, 8) };
    // Warm only sprites visible on the opening frame at the exact width CombatSession will draw them
    // (capped at 1.1s); remaining units/ruins stream in on demand or during idle time.
    const { critical, deferred } = engine.combatWarmupSpec(mode, opts);
    await warmImages(critical, 1100);
    if (!activeCombat) {
      activeCombat = new engine.CombatSession(mode, opts);
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 900));
      idle(() => warmImages(deferred, 1500));
    }
  } catch (err) {
    combatEnginePromise = null;
    console.error('Combat load failed', err);
    toast('بارگذاری بخش نبرد انجام نشد؛ اتصال را بررسی کن و دوباره تلاش کن.', 'warn');
  } finally {
    combatStarting = false;
  }
}

configureStore({
  beforeReset: () => { activeCombat = null; },
  onSaveError: message => toast(message, 'warn')
});
initChopController({
  get S() { return S; },
  getActiveCombat: () => activeCombat,
  getTab: () => TAB,
  closeModal, sfx, grant, save, toast, rerender
});
initAdminController({
  $, h, icon, PL, PLACES, CATS,
  get S() { return S; },
  getMenuSubState, toast, go, closeModal, closeDigitalMenu,
  load, applyPrefs, renderHUD, rerender, openDigitalMenu
});
// Minimal public bridge for print/opener windows (replaces accidental classic-script globals).
window.IsfahanApp = Object.freeze({ go, toast });
document.addEventListener('pointerover', e => {
  if (e.target.closest?.('[data-tab="battle"]')) warmCombatEngine();
  else if (e.target.closest?.('[data-tab="base"],[data-to="base"]')) warmBaseSprites(true);
  else {
    const bld = e.target.closest?.('#scr-base [data-id]');
    if (bld?.dataset?.id) warmBuildingModalArt(bld.dataset.id);
  }
}, { passive: true });
document.addEventListener('pointerdown', e => {
  if (e.target.closest?.('[data-tab="base"],[data-to="base"]')) warmBaseSprites(true);
}, { passive: true });
document.addEventListener('focusin', e => {
  if (e.target.closest?.('[data-tab="base"],[data-to="base"]')) warmBaseSprites(true);
});
document.addEventListener('submit', e => { if (e.target.matches?.('[data-prevent-submit]')) e.preventDefault(); });

/* ---------- actions ---------- */
const ACT={selectBase:t=>selectBase(t.dataset.id),clearBase:()=>clearBaseSelection(),toggleBaseDrawer:()=>{if(now()-basePeekSuppressClick<260)return;setBaseDrawer(!baseDrawerOpen)},closeBaseDrawer:()=>setBaseDrawer(false),baseBuilderChip:()=>{if(S.base.build)return buildingSheet(S.base.build.id);if(isMobileBaseDrawer())return setBaseDrawer(!baseDrawerOpen);const best=bestUpgrade();if(best)return buildingSheet(best.id);$('#basePanel')?.scrollIntoView?.({behavior:'smooth'})},baseBubble:t=>baseBubble(t),go:t=>go(t.dataset.to,t.dataset.sub),sub:t=>{const n=t.dataset.tabname;if(n==='theme'){S.theme=t.dataset.sub;save();applyPrefs();return rerender()}SUB[n]=t.dataset.sub;rerender();if(n==='city'&&t.dataset.sub==='map')fitMapSoon()},
 nextRec:()=>{S.recSkip=(S.recSkip||0)+1;save();rerender()},newRoute:()=>{buildRoute(((S.route&&S.route.seed)||0)+1);rerender()},showRoute:()=>{showRoute=true;const st=todayRoute();const nx=st.find(id=>!visitedToday(id));SUB.city='map';go('city');if(nx)selectPlace(nx)},toggleRoute:()=>{showRoute=!showRoute;drawPins();if(showRoute){const nx=todayRoute().find(id=>!visitedToday(id));if(nx)selectPlace(nx)}},
 howPlay:()=>howPlay(),replayIntro:()=>onboarding(0),
 openPlace:t=>selectPlace(t.dataset.id),pin:t=>{if(now()-mapDragged<180)return;selectPlace(t.dataset.id,false)},closePlace:()=>{selPlace=null;drawPins();placeCard()},
 walk:t=>walkTo(t.dataset.id),stopWalk:()=>{if(walking)walking.stop=true},checkin:t=>checkIn(t.dataset.id),quiz:t=>quiz(t.dataset.id),placeInfo:t=>placeInfo(t.dataset.id),
 mapZoom:t=>zoomAt(+t.dataset.d>0?1.3:.77),mapMe:()=>centerOn(S.me),mapFilter:t=>{mapFilter=t.dataset.k;drawPins()},
 claimChal:t=>claimChal(t.dataset.id),claimQuest:t=>claimQuest(t.dataset.id),redeem:t=>redeem(t.dataset.id),
 openMenu:()=>go('menu'),goHome:()=>go('home'),openAdmin:t=>{const sid=t?.dataset?.id||t?.dataset?.sid||'cafe1';openEmbeddedAdminPanel(sid);},
 partner:t=>{const sid=t?.dataset?.id||t?.dataset?.sid||'cafe1';if(S)S.currentSubBizSid=sid;currentSubBizSid=sid;save();go('partner');},
 setPartnerTab:t=>{partnerHubTab=t.dataset.ptab||'all';rerender();},
 partnerQuickCheckout:t=>partnerQuickCheckout(t.dataset.plan,t.dataset.sid),
 viewMenu:t=>openDigitalMenu(t.dataset.id),
 manageMenu:t=>{const sid=t?.dataset?.id||t?.dataset?.sid||'cafe1';if(S)S.currentSubBizSid=sid;currentSubBizSid=sid;save();go('partner');},
 'open-dm-catalog':()=>{const sec=$('.cafes-showcase');if(sec)sec.scrollIntoView({behavior:'smooth'});else go('city','local');},
 mChoosePlan:t=>chooseMenuPlan(t.dataset.plan,t.dataset.sid),
 mPayInv:t=>payMenuInvoice(t.dataset.id),
 mCancelInv:t=>cancelMenuInvoice(t.dataset.id),
 mAddProd:t=>openProductEditor(t.dataset.sid),
 mEditProd:t=>openProductEditor(t.dataset.sid,t.dataset.pid),
 mQuickAvail:t=>toggleProductAvail(t.dataset.sid,t.dataset.pid),
 mSetTpl:t=>setMenuTemplate(t.dataset.sid,t.dataset.tpl),
 mSetAcc:t=>setMenuAccent(t.dataset.sid,t.dataset.color),
 mCopyLink:t=>{if(navigator.clipboard?.writeText){navigator.clipboard.writeText(t.dataset.url);toast('لینک منوی دیجیتال در کلیپ‌بورد کپی شد.','ok')}else toast('لینک: '+t.dataset.url)},
 mQrDl:t=>qrPng(menuUrl(t.dataset.sid),`menu-${t.dataset.sid}-qr.png`),
 mQrPrint:t=>qrPrint(t.dataset.sid),
 shareMenu:t=>{const sid=t.dataset.id,p=PL[sid]||PLACES.find(x=>x.id===sid),url=menuUrl(sid);if(navigator.share)navigator.share({title:`منوی دیجیتال ${p?.n||''}`,text:`منوی دیجیتال ${p?.n||''} در پلتفرم شهر اصفهان`,url}).catch(()=>{});else if(navigator.clipboard?.writeText){navigator.clipboard.writeText(url);toast('لینک منوی دیجیتال کپی شد.','ok')}else toast('لینک منو: '+url)},
 chop:()=>openChop(),chest:t=>chestAct(+t.dataset.i),battle:t=>startBattle(t.dataset.mode),friendly:t=>startBattle('arena',{friendly:true,foe:{n:t.dataset.n,lvl:clamp(Math.round(+t.dataset.lv/2),1,6),league:league()}}),
 card:t=>cardSheet(t.dataset.k),building:t=>buildingSheet(t.dataset.id),collectAll:()=>collectAll(),daily:()=>takeDaily(),
 rankMode:t=>{rankMode=t.dataset.k;rerender()},like:t=>{S.likes[t.dataset.id]=!S.likes[t.dataset.id];save();rerender()},post:t=>postForm(t.dataset.id),
 changeClubSid:t=>{currentClubSid=t.dataset.sid;rerender()},
 changeSubBiz:t=>{const sid=t.dataset.sid||'cafe1';if(S)S.currentSubBizSid=sid;currentSubBizSid=sid;save();rerender();},
 genClubToken:t=>genClubToken(t.dataset.sid),
 copyClubToken:t=>copyText(t.dataset.code,'کد یک‌بارمصرف خرید'),
 simConfirmClubToken:t=>simConfirmClubToken(t.dataset.code,t.dataset.sid),
 redeemClubCoupon:()=>redeemClubCoupon(),
 copyClubCoupon:t=>copyText(t.dataset.code,'کد تخفیف'),
 editProfile,export:exportSave,import:importSave,reset:resetAll,settings:()=>go('club','me'),resInfo:t=>resInfo(t.dataset.k),notifs:()=>openNotifs()};
document.addEventListener('click',e=>{const tab=e.target.closest('[data-tab]:not(body)');if(tab){sfx('tap');return go(tab.dataset.tab)}const t=e.target.closest('[data-act]');if(!t||t.disabled)return;if(t.closest('#layer')&&!t.closest('.sheet'))return;const f=ACT[t.dataset.act];if(f){if(t.dataset.act!=='pin')sfx('tap');f(t,e)}});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-act]')){e.preventDefault();ACT[e.target.dataset.act](e.target)}});
document.addEventListener('change',e=>{const sel=e.target.closest('#partnerStoreSel');if(sel){const sid=sel.value||'cafe1';if(S)S.currentSubBizSid=sid;currentSubBizSid=sid;save();rerender();return}const s=e.target.closest('[data-set]');if(s){S[s.dataset.set]=s.checked;save();applyPrefs()}});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>S&&applyPrefs());

/* ---------- tick ---------- */
let _lastDotKey='';
function tick(){if(RESETTING_FN()||document.hidden)return;if(TAB==='base')updateBaseBuild();const d=S.day.d;rollDay();if(d!==S.day.d&&TAB==='home')rerender();
 if(S.base.build&&S.base.build.end<=now())finishBuild();
 S.chests.forEach(c=>{if(c&&c.st==='open'&&c.end<=now()){c.st='ready';save();if(!activeCombat){toast(CHEST_T[c.t].n+' آماده است!','ok');if(TAB==='battle'||TAB==='home')rerender()}}});
 const nb=S.buffs.length;S.buffs=S.buffs.filter(b=>b.end>now());if(nb!==S.buffs.length)save();
 reviewPosts();
 if(TAB==='home'){
  const section=$('#scr-home .home-merchant'),time=now();
  if(section&&+section.dataset.refreshAt<=time)section.outerHTML=renderHomeSubBox();
  const remaining=$('#scr-home [data-sub-end]');
  if(remaining){
   const label=homeSubRemaining(+remaining.dataset.subEnd,time);
   if(remaining.textContent!==label)remaining.textContent=label;
  }
 }
 [$(`#scr-${TAB}`),$('#layer'),$('#digitalMenuOverlay')].filter(Boolean).forEach(root=>$$('[data-timer]',root).forEach(el=>{el.textContent=fmtDur((+el.dataset.timer-now())/1000)}));
 updateDots();}
registerUpdateGuard('combat',()=>!!activeCombat||combatStarting);
registerUpdateGuard('chop-open',()=>isChopOpen());
registerUpdateGuard('admin-open',()=>isAdminPanelOpen());
registerUpdateGuard('onboarding',()=>!S||!S.onboarded||!!document.querySelector('.onboard'));
registerUpdateGuard('walking',()=>!!walking);
registerUpdateGuard('dialog-fields',()=>!!document.querySelector('#layer .overlay input:not([type="checkbox"]):not([type="radio"]), #layer .overlay textarea'));
window.addEventListener('isfahan:before-silent-reload',()=>{if(!S||!S.onboarded||activeCombat)return;try{save();sessionStorage.setItem('isfahan.update.resume',JSON.stringify({tab:TAB,sub:SUB[TAB],selPlace,scroll:$('#scr-'+TAB)?.scrollTop||0,at:Date.now()}))}catch(e){}});
async function boot(){await avifReady;const _t=document.getElementById('toasts');if(_t)_t.addEventListener('click',()=>[..._t.children].forEach(c=>c._kill&&c._kill()));load();applyPrefs();shell();updateBell();if(S.onboarded){renderHUD();go('home');try{const r=JSON.parse(sessionStorage.getItem('isfahan.update.resume')||'null');sessionStorage.removeItem('isfahan.update.resume');if(r&&Date.now()-r.at<30000&&RENDER[r.tab]){if(r.sub&&SUB[r.tab]!==undefined)SUB[r.tab]=r.sub;if(r.selPlace&&PL[r.selPlace])selPlace=r.selPlace;go(r.tab,r.sub);const scr=$('#scr-'+r.tab);if(scr&&r.scroll){const restore=()=>{scr.scrollTop=r.scroll};restore();requestAnimationFrame(()=>requestAnimationFrame(restore));setTimeout(restore,350)}}}catch(e){}scheduleIdleBaseWarmup()}else{TAB='home';seoUpdate('home')}initAutoUpdate({page:'app'});setInterval(tick,1000);
 if(!S.onboarded)onboarding();else if(S.migrated){delete S.migrated;save();toast('پیشرفت نسخهٔ قبلی منتقل شد.','ok')}
 if(!S.onboarded&&S.migrated)delete S.migrated;
 setInterval(()=>{if(TAB==='base'&&!activeCombat&&!BV.drag)refreshBaseDynamic()},5000);
 const checkHash=()=>{
  const m=location.hash.match(/^#menu\/([a-zA-Z0-9_-]+)/);
  if(m&&(PL[m[1]]||PLACES.some(x=>x.id===m[1])))return openDigitalMenu(m[1]);
  const mClub=location.hash.match(/^#club(?:\?sid=([a-zA-Z0-9_-]+))?/);
  if(mClub){
   if(mClub[1]&&(PL[mClub[1]]||PLACES.some(x=>x.id===mClub[1])))currentClubSid=mClub[1];
   SUB.club='customer';
   go('club');
  }
 };
 window.addEventListener('hashchange',checkHash);checkHash();
 window.addEventListener('storage',e=>{if(RESETTING_FN())return;if(e.key===KEY){load();applyPrefs();renderHUD();if($('#digitalMenuOverlay')){const m=location.hash.match(/^#menu\/([a-zA-Z0-9_-]+)/);if(m)openDigitalMenu(m[1])}else if(TAB==='home')rerender()}});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();


