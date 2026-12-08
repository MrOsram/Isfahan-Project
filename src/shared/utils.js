import { CITY } from "../data/content.js";

const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const h=html=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild};
const fa=n=>Math.round(n).toLocaleString('fa-IR');
const faD=(n,d=1)=>(+n).toFixed(d).replace(/\.0+$/,'').replace('.','٫').replace(/\d/g,x=>'۰۱۲۳۴۵۶۷۸۹'[x]);
const faK=n=>n>=10000?faD(n/1000,1)+' هزار':fa(n);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rnd=(a,b)=>a+Math.random()*(b-a);
const rint=(a,b)=>Math.floor(rnd(a,b+1));
const pick=a=>a[Math.floor(Math.random()*a.length)];
let _nowLast=0;try{const _p=+localStorage.getItem('isf_ts')||0;if(_p&&_p<Date.now()+864e5)_nowLast=_p}catch(e){}
const now=()=>{const t=Date.now();if(t>=_nowLast){if(t-_nowLast>5000){try{localStorage.setItem('isf_ts',String(t))}catch(e){}}_nowLast=t}return _nowLast};
function shuf(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()};
function fmtDur(sec){sec=Math.max(0,Math.ceil(sec));const hh=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;if(hh)return fa(hh)+' ساعت'+(m?' و '+fa(m)+' دقیقه':'');if(m)return fa(m)+':'+String(s).padStart(2,'0').replace(/\d/g,x=>'۰۱۲۳۴۵۶۷۸۹'[x]);return fa(s)+' ثانیه'}
function fmtDist(px){const m=px*CITY.mPerPx;return m<1000?fa(Math.round(m/10)*10)+' متر':faD(m/1000)+' کیلومتر'}
const walkMin=px=>Math.max(1,Math.round(px*CITY.mPerPx/80));
export { $, $$, h, fa, faD, faK, esc, clamp, rnd, rint, pick, now, shuf, today, fmtDur, fmtDist, walkMin };
export const sameOrigin = (event) => location.protocol === "file:" || event.origin === location.origin;
export const messageTargetOrigin = () => location.protocol === "file:" ? "*" : location.origin;
