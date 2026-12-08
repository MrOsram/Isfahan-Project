import { CITY, INTERESTS, PL, BADGE_IDS } from "../data/content.js";
import { BASE_LAYOUT, BT, CARDS, CARD_MAX, START_CARDS, CHEST_T, dpFor } from "../data/rules.js";
import { DEFAULT_MENU_PRODUCTS, DEFAULT_MENU_CONFIG } from "../shared/menu-catalog.js";
import { now, today, clamp } from "../shared/utils.js";
import { KEY, OLD_KEY, LEGACY_KEY } from "./store-keys.js";

export { KEY, OLD_KEY };
export let S=null;
const hooks={ beforeReset:null, onSaveError:null };
export function configureStore(next={}){ Object.assign(hooks,next); }

export function fresh(){
 const cards={};[...START_CARDS].forEach(k=>cards[k]={lvl:1,n:0});
 return {v:10,name:'',interests:[],onboarded:false,created:now(),xp:0,coins:500,gems:30,dp:0,trophies:0,best:0,
  cards,deck:[...START_CARDS],chests:[{t:'silver',st:'locked'},null,null,null],winCount:0,
  base:{lv:{th:1,vault:1,camp:1,mine:1,tw1:1,tw2:1,bazaar:1,fountain:1,chest:1,hero:1},build:null,collect:{camp:now(),mine:now()},dailyChest:''},
  visits:{},me:{...CITY.start},walk:0,quiz:{},questClaim:{},day:{d:today(),visits:[],walk:0,wins:0,quiz:0,claimed:[]},
  streak:{n:0,last:''},posts:[],likes:{},buffs:[],redeemed:{},badges:[],
  combat:{arena:{played:0,wins:0,crowns:0},siege:{played:0,wins:0,stars:0},history:[]},
  menuSubscription:{periods:[],invoices:[],version:'MENU-1.0'},
  menuProducts:JSON.parse(JSON.stringify(DEFAULT_MENU_PRODUCTS)),
  menuConfig: Object.fromEntries(Object.entries(DEFAULT_MENU_CONFIG).map(([k, v]) => [k, { ...v }])),
  customerClub:{since:now(),version:'JL-COOP-7.1',customer:'CUST-'+Math.floor(1000+Math.random()*9000),members:{},tokens:[],visits:[],coupons:[]},
  notifs:[],
  sound:true,vibe:true,motion:true,theme:'light',big:false,route:null,recSkip:0,city:'isfahan',firstBattle:true,currentSubBizSid:'cafe1',chop:{played:0,best:0}};
}
export function rollDay(){if(S.day.d!==today()){S.day={d:today(),visits:[],walk:0,wins:0,quiz:0,claimed:[]};const y=new Date();y.setDate(y.getDate()-1);const yd=y.getFullYear()+'-'+(y.getMonth()+1)+'-'+y.getDate();if(S.streak.last!==today()&&S.streak.last!==yd)S.streak.n=0}}
let RESETTING=false;
export const isResetting=()=>RESETTING;
export function setState(next){S=normalize(next);return S;}
export function hardReset(){RESETTING=true;try{hooks.beforeReset?.()}catch(e){}try{[KEY,OLD_KEY,LEGACY_KEY].forEach(k=>localStorage.removeItem(k));Object.keys(localStorage).filter(k=>/^isfahan\./.test(k)).forEach(k=>localStorage.removeItem(k));sessionStorage.clear()}catch(e){}location.replace(location.pathname+location.search)}
export function save(){if(RESETTING)return;try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){hooks.onSaveError?.('پیشرفتت ذخیره نشد؛ فضای مرورگر را بررسی کن و مطمئن شو ذخیره‌سازی فعال است.')}}
export function load(){
 let d=null;try{d=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){}
 if(!d){try{d=JSON.parse(localStorage.getItem(OLD_KEY)||'null');if(d&&d.v===9)S=null}catch(e){d=null}}
 if(d&&(d.v===9||d.v===10)){const was=d.v;S=normalize(d);S.v=10;if(was===9){S.migrated=true}}else{S=fresh();migrateOld()}
 rollDay();
}
export function normalize(d){
 const f=fresh(),obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},num=(x,v=0)=>Number.isFinite(x)?Math.max(0,x):v;
 d=obj(d);const o={...f,...d};
 for(const k of ['xp','coins','gems','dp','trophies','best','walk','winCount'])o[k]=Math.min(k==='walk'?1e9:1e7,num(o[k],f[k]));
 o.name=String(o.name||'').slice(0,20);o.best=Math.max(o.best,o.trophies);o.city=CITY.id;
 o.interests=Array.isArray(d.interests)?[...new Set(d.interests)].filter(k=>INTERESTS.some(i=>i.k===k)):[];
 o.base={...f.base,...obj(d.base)};o.base.lv={...f.base.lv,...obj(o.base.lv)};
 BASE_LAYOUT.forEach(b=>o.base.lv[b.id]=clamp(Math.floor(num(o.base.lv[b.id],1)),1,BT[b.t].max||1));
 o.base.collect={...f.base.collect,...obj(o.base.collect)};for(const k of ['camp','mine'])o.base.collect[k]=Math.min(now(),num(o.base.collect[k],now()));
 if(!o.base.build||!BASE_LAYOUT.some(b=>b.id===o.base.build.id)||!Number.isFinite(o.base.build.end))o.base.build=null;
 o.day={...f.day,...obj(d.day)};o.day.visits=(Array.isArray(o.day.visits)?o.day.visits:[]).filter(k=>PL[k]);o.day.claimed=Array.isArray(o.day.claimed)?o.day.claimed:[];
 for(const k of ['walk','wins','quiz'])o.day[k]=num(o.day[k]);
 o.combat={...f.combat,...obj(d.combat)};for(const m of ['arena','siege']){o.combat[m]={...f.combat[m],...obj(o.combat[m])};for(const k of Object.keys(f.combat[m]))o.combat[m][k]=num(o.combat[m][k]);}
 o.combat.history=(Array.isArray(o.combat.history)?o.combat.history:[]).filter(x=>x&&['arena','siege'].includes(x.mode)&&['win','loss','draw'].includes(x.result)).slice(0,20);
 o.cards={...f.cards,...obj(d.cards)};Object.keys(o.cards).forEach(k=>{if(!CARDS[k])delete o.cards[k];else{const c=obj(o.cards[k]);o.cards[k]={lvl:clamp(Math.floor(num(c.lvl,1)),1,CARD_MAX),n:Math.floor(num(c.n))}}});
 if(!Array.isArray(o.deck)||o.deck.length!==8||new Set(o.deck).size!==8||!o.deck.every(k=>o.cards[k]))o.deck=[...START_CARDS];
 o.chests=(Array.isArray(o.chests)&&o.chests.length===4?o.chests:f.chests).map(c=>c&&CHEST_T[c.t]&&['locked','open','ready'].includes(c.st)?{t:c.t,st:c.st,end:num(c.end)}:null);
 for(const k of ['visits','quiz','questClaim','likes','redeemed'])o[k]=obj(o[k]);Object.keys(o.visits).forEach(k=>{if(!PL[k]||!o.visits[k])delete o.visits[k]});
 o.me={x:clamp(num(obj(o.me).x,CITY.start.x),0,CITY.w),y:clamp(num(obj(o.me).y,CITY.start.y),0,CITY.h)};
 o.streak={...f.streak,...obj(o.streak)};o.streak.n=num(o.streak.n);
 o.posts=(Array.isArray(o.posts)?o.posts:[]).filter(p=>p&&PL[p.pl]&&typeof p.t==='string'&&['wait','ok','rej'].includes(p.st)).map(p=>({...p,t:p.t.slice(0,220),img:typeof p.img==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(p.img)?p.img:null}));
 o.buffs=(Array.isArray(o.buffs)?o.buffs:[]).filter(b=>b&&['xp','tower'].includes(b.k)&&Number.isFinite(b.m)&&b.m>0&&Number.isFinite(b.end));
 o.badges=(Array.isArray(o.badges)?o.badges:[]).filter(k=>BADGE_IDS.includes(k));
 o.notifs=(Array.isArray(o.notifs)?o.notifs:[]).filter(n=>n&&typeof n.t==='string'&&n.t.trim()&&Number.isFinite(n.at))
  .map(n=>({t:n.t.slice(0,300),k:['ok','warn','error','info'].includes(n.k)?n.k:'info',at:n.at,read:!!n.read})).slice(0,40);
 o.menuSubscription=obj(d.menuSubscription);
 o.menuSubscription.periods=Array.isArray(o.menuSubscription.periods)?o.menuSubscription.periods:[];
 o.menuSubscription.invoices=Array.isArray(o.menuSubscription.invoices)?o.menuSubscription.invoices:[];
 o.menuProducts=obj(d.menuProducts);
 for(const sid of ['cafe1','cafe2','food1','shop1']){if(!Array.isArray(o.menuProducts[sid]))o.menuProducts[sid]=JSON.parse(JSON.stringify(DEFAULT_MENU_PRODUCTS[sid]||[]))}
 o.menuConfig=obj(d.menuConfig);
 for(const sid of Object.keys(DEFAULT_MENU_CONFIG)){o.menuConfig[sid]={...DEFAULT_MENU_CONFIG[sid],...obj(o.menuConfig[sid])}}
 o.currentSubBizSid=(typeof d.currentSubBizSid==='string'&&d.currentSubBizSid)?d.currentSubBizSid:'cafe1';
 o.customerClub=obj(d.customerClub);
 o.customerClub.since=o.customerClub.since||now();
 o.customerClub.version='JL-COOP-7.1';
 o.customerClub.customer=o.customerClub.customer||('CUST-'+Math.floor(1000+Math.random()*9000));
 o.customerClub.members=obj(o.customerClub.members);
 o.customerClub.tokens=Array.isArray(o.customerClub.tokens)?o.customerClub.tokens:[];
 o.customerClub.visits=Array.isArray(o.customerClub.visits)?o.customerClub.visits:[];
 o.customerClub.coupons=Array.isArray(o.customerClub.coupons)?o.customerClub.coupons:[];
 o.theme=['light','dark','auto'].includes(d.theme)?d.theme:'light';o.big=!!d.big;o.recSkip=Math.floor(num(d.recSkip))%50;o.v=10;
 o.route=d.route&&typeof d.route==='object'&&typeof d.route.d==='string'&&Array.isArray(d.route.stops)&&d.route.stops.length&&d.route.stops.every(k=>PL[k])?{d:d.route.d,stops:d.route.stops.slice(0,4),seed:Math.floor(num(d.route.seed))%50}:null;return o;
}
export function migrateOld(){try{const o=JSON.parse(localStorage.getItem(LEGACY_KEY)||'null');if(!o||typeof o!=='object')return;
 if(Number.isFinite(o.xp))S.xp=Math.max(0,o.xp);if(Number.isFinite(o.gold))S.coins=clamp(o.gold,0,4000);if(Number.isFinite(o.gems))S.gems=clamp(o.gems,0,9999);
 if(Number.isFinite(o.walk))S.walk=Math.max(0,o.walk);if(Number.isFinite(o.trophies))S.trophies=S.best=Math.max(0,o.trophies);
 if(o.visited&&typeof o.visited==='object')Object.keys(o.visited).forEach(id=>{if(PL[id]){S.visits[id]={n:1,first:now(),last:0};S.dp+=dpFor(PL[id],true)}});
 if(o.name)S.name=String(o.name).slice(0,24);S.migrated=true;S.onboarded=!!o.name;}catch(e){}}


