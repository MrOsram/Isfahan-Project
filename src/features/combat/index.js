import { imgAttrs, pickUrl, acquireImage } from "../../shared/image.js";

/*
 * Lazily loaded battle simulation (arena + siege).
 * Dependencies are injected once at battle start so this chunk stays out of the critical path
 * and has no circular module evaluation or TDZ hazards.
 */
export function createCombatEngine(deps) {
  const { $, $$, A, BT, BUILDING_ART, CA, CARDS, CHEST_T, IC, LEAGUES, S, SIEGE_GENERIC_RUIN, SIEGE_RUINS, arenaBuildingLevel, bLvl, buildingArt, cardArt, clamp, clearActiveCombat, combatClosed, combatEnded, crownRow, esc, fa, genOpp, h, icon, rnd, save, sfx, starRow, startBattle, thL, trophyIcon, typeOf } = deps;
  const arenaBuildingLevelBound = (foe, team, id) => arenaBuildingLevel(foe, team, id, bLvl);
const SIEGE_WILD_TREES=(()=>{let a=12345;const r=()=>(a=(a*16807)%2147483647)/2147483647;const o=[];for(let i=0;i<260&&o.length<55;i++){const x=-9.5+r()*40.5,y=-9.5+r()*40.5;if(x>-5&&x<27&&y>-5&&y<27)continue;o.push([x,y])}return o})();
const TREES=Array.from({length:44},(_,i)=>i<22?[i,0]:[21,i-22]).concat(Array.from({length:44},(_,i)=>i<22?[0,i]:[i-22,21]));
const ARMY=[{k:"guard",n:12},{k:"archer",n:8},{k:"golem",n:3},{k:"mage",n:4}];
const COMBAT_CACHE={};
function combatImage(key,cssWidth=96){const url=pickUrl(CA[key]||A[key]||key,cssWidth);if(!COMBAT_CACHE[url])COMBAT_CACHE[url]=acquireImage(url);return COMBAT_CACHE[url]}
const arenaCssW=()=>Math.min(innerWidth||412,600);
const towerCssFor=(cssW)=>Math.max(48,Math.ceil(96*cssW/600));
const siegeScale=()=>(Math.min(innerWidth||412,960)/960)*(innerWidth<=760?1.95:1.5);
function siegeArtWidth(t,s,level){const set=BUILDING_ART[t];if(t==='tower')return s*42*(1.15+.2*(level-1)/(set.max-1))/((376/384)-set.tops[level-1]);return s*42*.86*BT[t].w/set.widthFraction}
// BUILDING_ART hulls are authored in 384x384 space; scale source crop to the loaded sprite's real width.
function cropScale(im){return im.naturalWidth?im.naturalWidth/384:1}
function arenaBuildingSprite(t,foe){const id=t.king?'th':t.x<300?'tw1':'tw2',level=arenaBuildingLevelBound(foe,t.team,id),set=BUILDING_ART[typeOf(id)],hull=set.hulls[level-1],xs=hull.map(p=>p[0]),ys=hull.map(p=>p[1]),sx=Math.min(...xs),sy=Math.min(...ys),sw=Math.max(...xs)-sx+1,sh=Math.max(...ys)-sy+1,scale=Math.min((t.king?92:78)/sw,(t.king?120:112)/sh);return{src:buildingArt(id,level),level,sx,sy,sw,sh,w:sw*scale,h:sh*scale}}
class CombatSession {
  constructor(mode, opts = {}) {
    this.mode = mode;
    this.opts = opts;
    this.friendly = !!opts.friendly;
    this.foe = opts.foe || { n: "حریف", lvl: 1, league: 0 };
    this.foeLvl = this.foe.lvl;
    this.W = mode === "arena" ? 600 : 960;
    this.H = mode === "arena" ? 900 : 760;
    this.time = 0;
    this.limit = mode === "arena" ? 180 : 150;
    this.level = opts.level || "normal";
    this.factor = opts.factor || 1;
    this.uid = 0;
    this.units = [];
    this.towers = [];
    this.shots = [];
    this.effects = [];
    this.selected = null;
    this.paused = false;
    this.over = false;
    this.cursor = { x: this.W / 2, y: this.mode === "arena" ? 680 : 640 };
    if (mode === "siege") this.cursor = this.iso(10, 20.5);
    this.pointer = null;
    this.tickUI = 0;
    this.zoom = mode === "siege" ? (innerWidth <= 760 ? 1.95 : 1.5) : 1;
    this.pan = { x: 0, y: 0 };
    this.pointers = new Map();
    this.dragged = false;
    if (mode === "arena") this.initArena();
    else this.initSiege();
    const arena = mode === "arena";
    this.root = h(`<section class="battle ${arena ? "is-arena" : "is-siege"}" id="battle" role="application" aria-label="${arena ? "آوردگاه" : "محاصرهٔ پایگاه"}">
<header class="b-top">
  <div class="b-foe"><span class="b-av" style="--c:${LEAGUES[this.foe.league].c}">${esc(this.foe.n).slice(0, 1)}</span><div><b>${esc(this.foe.n)}</b><small>${this.friendly ? "نبرد دوستانه — بدون تغییر کاپ" : LEAGUES[this.foe.league].n + " — کارت سطح " + fa(this.foeLvl)}</small></div></div>
  <div class="b-clock" id="combatClock" aria-label="زمان باقی‌مانده">${this.formatTime(this.limit)}</div>
  <button class="b-icon" data-combat-action="pause" aria-label="توقف">${icon("pause")}</button>
</header>
<div class="b-score"><span class="b-team foe"><i></i><b id="enemyCombatScore"></b></span><span class="b-phase" id="combatPhase"></span><span class="b-team me"><b id="allyCombatScore"></b><i></i></span></div>
<div class="b-field" id="combatField"><canvas id="combatCanvas" tabindex="0" role="img" aria-label="میدان نبرد؛ کارت یا نیرو رو انتخاب کن و بعد جای استقرارش رو لمس کن"></canvas><div class="b-toast hide" id="fieldToast" role="status"></div>${arena ? "" : `<div class="b-zoom"><button data-combat-action="zoomin" aria-label="بزرگ‌نمایی">${icon("plus")}</button><button data-combat-action="zoomout" aria-label="کوچک‌نمایی">${icon("minus")}</button><button data-combat-action="center" aria-label="مرکز میدان">${icon("focus")}</button></div>`}</div>
<footer class="b-tray"><div class="b-hint" id="combatInstruction"></div><div class="b-hand" id="combatHand"></div><div class="b-meter" id="combatMeterRow"></div><div class="sr-only" id="combatLive" aria-live="polite"></div></footer>
<div class="b-modal hide" id="combatModal"></div>
</section>`);
    document.body.appendChild(this.root);
    document.body.classList.add("in-battle");
    this.canvas = $("#combatCanvas", this.root);
    this.ctx = this.canvas.getContext("2d");
    this.field = $("#combatField", this.root);
    this.renderHand();
    this.renderUI();
    this.bind();
    this.resize();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.field);
    this.keyHandler = (e) => this.key(e);
    document.addEventListener("keydown", this.keyHandler);
    this.visibility = () => { if (document.hidden && !this.over && !this.paused) this.pause(); };
    document.addEventListener("visibilitychange", this.visibility);
    this.last = performance.now();
    const loop = (t) => {
      if (!document.contains(this.root)) return;
      const dt = Math.min(0.045, (t - this.last) / 1000);
      this.last = t;
      if (!this.paused && !this.over) {
        this.time += dt;
        this.mode === "arena" ? this.updateArena(dt) : this.updateSiege(dt);
        this.updateCommon(dt);
        if (this.time >= this.limit) this.timeExpired();
        this.tickUI += dt;
        if (this.tickUI > 0.12) { this.tickUI = 0; this.renderUI(); }
      }
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    this.canvas.focus({preventScroll:true});
    this.notify(arena ? "کارتت رو انتخاب کن و بعد برای استقرار، جایی از نیمهٔ زمین خودت رو لمس کن." : "نیروت رو انتخاب کن و بعد نقطه‌ای از نوار سبز بیرون دیوارها رو لمس کن.", 3600);
  }
  mul(team, k) {
    if (team === 1) return 1 + 0.1 * (this.foeLvl - 1);
    const c = S.cards[k];
    return 1 + 0.1 * ((c ? c.lvl : 1) - 1);
  }
  renderHand() {
    const keys = this.mode === "arena" ? this.hand : ARMY.map((x) => x.k);
    $("#combatHand", this.root).innerHTML = keys.map((k, i) => {
      const c = CARDS[k], empty = this.mode === "siege" && this.reserves[i] <= 0;
      const badge = this.mode === "arena" ? `<span class="cost">${fa(c.cost)}</span>` : `<span class="cost army">×${fa(this.reserves[i])}</span>`;
      return `<button class="b-card ${this.selected === i ? "sel" : ""} ${empty ? "out" : ""}" data-hand="${i}" aria-pressed="${this.selected === i}" aria-label="${c.n}" ${empty ? "disabled" : ""}>${badge}<img ${imgAttrs(cardArt(k),{cssWidth:56,eager:true})} alt=""><b>${c.n}</b><span class="lv">${fa((S.cards[k] || { lvl: 1 }).lvl)}</span></button>`;
    }).join("");
  }
  renderUI() {
    if (!this.root || this.over) return;
    const clock = $("#combatClock", this.root);
    clock.textContent = this.formatTime(this.limit - this.time);
    clock.classList.toggle("urgent", this.limit - this.time < 30);
    if (this.mode === "arena") {
      $("#allyCombatScore", this.root).innerHTML = crownRow(this.crowns(0));
      $("#enemyCombatScore", this.root).innerHTML = crownRow(this.crowns(1));
      $("#combatPhase", this.root).textContent = this.overtime ? "مرگ ناگهانی" : this.time >= 90 ? "اکسیر ×۲" : "";
      const m = this.mana[0];
      $("#combatMeterRow", this.root).innerHTML = `<span class="b-next" title="کارت بعدی"><small>بعدی</small><img ${imgAttrs(cardArt(this.queue[0]),{cssWidth:28,eager:true})} alt="${CARDS[this.queue[0]].n}"></span><div class="elixir"><i style="width:${m * 10}%"></i>${Array.from({ length: 9 }, (_, i) => `<s style="right:${(i + 1) * 10}%"></s>`).join("")}<b>${fa(Math.floor(m))}</b></div>`;
      $$("[data-hand]", this.root).forEach((el, i) => el.classList.toggle("poor", m < CARDS[this.hand[i]].cost));
    } else {
      const pct = this.destruction(), st = this.siegeStars();
      $("#allyCombatScore", this.root).innerHTML = `${starRow(st)} <span>${fa(pct)}٪</span>`;
      $("#enemyCombatScore", this.root).textContent = fa(this.buildings.filter((b) => b.hp > 0).length) + " ساختمان";
      $("#combatPhase", this.root).textContent = "";
      const left = this.reserves.reduce((a, b) => a + b, 0), alive = this.units.filter((u) => u.team === 0 && u.hp > 0).length;
      $("#combatMeterRow", this.root).innerHTML = `<div class="destroy"><i style="width:${pct}%"></i><b>${fa(pct)}٪ تخریب</b></div><span class="b-army">${fa(left)} ذخیره — ${fa(alive)} در میدان</span>`;
    }
    let text = this.mode === "arena" ? "اول کارتت رو انتخاب کن" : "اول نیروت رو انتخاب کن";
    if (this.selected !== null) {
      const k = this.mode === "arena" ? this.hand[this.selected] : ARMY[this.selected].k;
      text = CARDS[k].n + " — " + (this.mode === "arena" ? (CARDS[k].spell ? "می‌تونی هر جای میدان رو هدف بگیری" : "روی نیمهٔ زمین خودت بزن") : "بیرون دیوارها بزن");
    }
    $("#combatInstruction", this.root).textContent = text;
  }
  pause(help = false) {
    if (this.over) return;
    this.paused = true;
    this.modal = $("#combatModal", this.root);
    this.modal.classList.remove("hide");
    const arena = this.mode === "arena";
    this.modal.innerHTML = `<div class="b-dialog" role="dialog" aria-modal="true" aria-label="توقف"><h2>${help ? "راهنما" : "نبرد متوقف شد"}</h2><ul class="b-rules">${arena ? "<li>اکسیرت خودبه‌خود پر می‌شه و هر کارت مقداری ازش مصرف می‌کنه.</li><li>نیروهات رو در نیمهٔ زمین خودت بذار؛ طلسم‌ها رو می‌تونی هر جای میدان به‌کار ببری.</li><li>برج‌های کناری هرکدوم یک تاج دارن. برج وسط حریف رو خراب کنی، سه تاج می‌گیری و برنده می‌شی.</li><li>در ۹۰ ثانیهٔ پایانی، اکسیرت دو برابر سریع‌تر پر می‌شه.</li>" : "<li>نیروهات رو در نوار سبز بیرون دیوارها بذار.</li><li>برای هرکدوم از این هدف‌ها یک ستاره می‌گیری: ۵۰٪ تخریب، نابودی تالار یا تخریب کامل پایگاه.</li><li>غول رو جلوتر بفرست و کماندارها و جادوگر رو پشت سرش نگه دار.</li><li>برای جابه‌جایی میدان بکش؛ برای بزرگ‌نمایی یا کوچک‌نمایی از دو انگشت استفاده کن.</li>"}</ul><button class="btn gold wide" data-combat-action="resume">ادامه نبرد</button><div class="b-dialog-row"><button class="btn ghost" data-combat-action="sound">صدا: ${S.sound ? "روشن" : "خاموش"}</button><button class="btn ghost danger" data-combat-action="end">انصراف از نبرد</button></div></div>`;
    setTimeout(() => $('[data-combat-action="resume"]', this.modal)?.focus(), 20);
  }
  finish(reason) {
    if (this.over) return;
    this.over = true;
    this.paused = false;
    let score, result, sub;
    if (this.mode === "arena") {
      score = this.crowns(0);
      const other = this.crowns(1);
      if (reason === "end") result = "loss";
      else if (this.towers.find((t) => t.team === 1 && t.king).hp <= 0) result = "win";
      else if (this.towers.find((t) => t.team === 0 && t.king).hp <= 0) result = "loss";
      else if (score !== other) result = score > other ? "win" : "loss";
      else {
        const a = this.towers.filter((t) => t.team === 0).reduce((s, t) => s + Math.max(0, t.hp) / t.maxHp, 0),
          b = this.towers.filter((t) => t.team === 1).reduce((s, t) => s + Math.max(0, t.hp) / t.maxHp, 0);
        result = Math.abs(a - b) < 0.015 ? "draw" : a > b ? "win" : "loss";
      }
      sub = reason === "end" ? "از نبرد انصراف دادی." : fa(score) + " تاج در برابر " + fa(other) + " تاج";
    } else {
      score = this.siegeStars();
      result = score > 0 ? "win" : "loss";
      sub = fa(this.destruction()) + "٪ تخریب";
    }
    const r = combatEnded({ mode: this.mode, result, score, destruction: this.mode === "siege" ? this.destruction() : 0, loot: this.loot || 0, friendly: this.friendly, foe: this.foe, reason });
    this.modal = $("#combatModal", this.root);
    this.modal.classList.add("hide");
    if(this.mode === "arena")this.root.dataset.arenaResult=result;
    const title = result === "win" ? "پیروزی!" : result === "draw" ? "مساوی" : "شکست";
    this.modal.innerHTML = `<div class="b-dialog result ${result}" role="dialog" aria-modal="true" aria-label="نتیجهٔ نبرد"><div class="r-badge">${this.mode === "arena" ? crownRow(score, true) : starRow(score, true)}</div><h2>${title}</h2><p>${sub}</p><div class="r-rewards">${r.coins ? `<span>${IC.coin}<b>+${fa(r.coins)}</b></span>` : ""}<span>${IC.xp}<b>+${fa(r.xp)}</b></span>${this.friendly ? "" : `<span>${trophyIcon()}<b>${r.trophies >= 0 ? "+" : "−"}${fa(Math.abs(r.trophies))}</b></span>`}</div>${r.chest ? `<div class="r-chest"><img ${imgAttrs(A.chest,{cssWidth:48,eager:true})} alt=""><span><b>${CHEST_T[r.chest].n}</b> به جایگاه صندوق‌ها اضافه شد.</span></div>` : ""}${r.note ? `<p class="r-note">${r.note}</p>` : ""}<button class="btn gold wide" data-combat-action="again">نبرد دوباره</button><button class="btn ghost wide" data-combat-action="home">بازگشت</button></div>`;
    const presentResult=()=>{if(!document.contains(this.root))return;this.modal.classList.remove("hide");this.modal.classList.add('result-enter');this.resultFocusTimer=setTimeout(()=>$('[data-combat-action="again"]',this.modal)?.focus({preventScroll:true}),550);sfx(result === "win" ? "win" : "lose")};
    if(this.mode==='siege'){this.siegeEnding={start:performance.now(),score,percent:this.destruction()};this.renderUI();$('#combatInstruction',this.root).textContent='محاصره تموم شد';}
    this.resultTimer=setTimeout(presentResult,this.mode==='arena'?2500:3200);
  }
  close() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.noticeTimer);
    clearTimeout(this.resultTimer);
    clearTimeout(this.resultFocusTimer);
    this.observer?.disconnect();
    document.removeEventListener("keydown", this.keyHandler);
    document.removeEventListener("visibilitychange", this.visibility);
    this.root.remove();
    document.body.classList.remove("in-battle");
    clearActiveCombat();
    combatClosed(this.mode);
  }

  id() {
    return "c" + ++this.uid;
  }
  formatTime(s) {
    s = Math.max(0, Math.ceil(s));
    return (
      fa(Math.floor(s / 60)) +
      ":" +
      String(s % 60)
        .padStart(2, "0")
        .replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d])
    );
  }
  resize() {
    const r = this.field.getBoundingClientRect();
    if (this.mode === "siege")
      this.H = (this.W * r.height) / Math.max(1, r.width);
    const scale = Math.max(0.1, Math.min(r.width / this.W, r.height / this.H));
    this.cssW = this.W * scale;
    this.cssH = this.H * scale;
    this.canvas.style.width = this.cssW + "px";
    this.canvas.style.height = this.cssH + "px";
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.renderScale = this.canvas.width / this.W;
  }
  bind() {
    this.root.addEventListener("click", (e) => {
      const a = e.target.closest("[data-combat-action]");
      if (a) {
        const k = a.dataset.combatAction;
        if (k === "pause") this.pause();
        if (k === "resume") this.resume();
        if (k === "end") this.finish("end");
        if (k === "home") this.close();
        if (k === "again") {
          const m = this.mode;
          this.close();
          startBattle(m, { friendly: this.friendly });
        }
        if (k === "help") this.pause(true);
        if (k === "sound") {
          S.sound = !S.sound;
          save();
          a.textContent = S.sound ? "صدا: روشن" : "صدا: خاموش";
        }
        if (k === "zoomin") {
          this.zoom = clamp(this.zoom + 0.2, 0.7, 3.6);
        }
        if (k === "zoomout") {
          this.zoom = clamp(this.zoom - 0.2, 0.7, 3.6);
        }
        if (k === "center") {
          this.pan = { x: 0, y: 0 };
          this.zoom = innerWidth <= 760 ? 2.0 : 1.55;
        }
        return;
      }
      const b = e.target.closest("[data-hand]");
      if (b && !this.paused && !this.over) {
        this.selected =
          this.selected === +b.dataset.hand ? null : +b.dataset.hand;
        this.renderHand();
        this.renderUI();
        sfx("tap");
      }
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.canvas.focus({ preventScroll: true });
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pointer = this.pos(e);
      this.pointerStart = { x: e.clientX, y: e.clientY };
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      if (this.pointers.size === 1) this.dragged = false;
      if (this.mode === "siege" && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom };
        this.dragged = true;
      }
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.mode === "siege" && this.pointers.size === 2 && this.pinch) {
          const [a, b] = [...this.pointers.values()];
          this.zoom = clamp(
            (this.pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) /
              Math.max(1, this.pinch.d),
            0.7,
            3.6,
          );
          this.dragged = true;
        } else if (this.mode === "siege" && this.pointer) {
          const d = Math.hypot(
            e.clientX - this.pointerStart.x,
            e.clientY - this.pointerStart.y,
          );
          if (d > 6 || this.dragged) {
            const r = this.canvas.getBoundingClientRect();
            this.pan.x += ((e.clientX - this.lastPointer.x) / r.width) * this.W;
            this.pan.y +=
              ((e.clientY - this.lastPointer.y) / r.height) * this.H;
            this.pan.x = clamp(this.pan.x, -900, 900);
            this.pan.y = clamp(this.pan.y, -900, 900);
            this.dragged = true;
          }
        }
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
      this.cursor = this.pos(e);
    });
    this.canvas.addEventListener("pointerup", (e) => {
      const wasTap =
        this.pointer &&
        !this.dragged &&
        this.pointers.size === 1 &&
        Math.hypot(
          e.clientX - this.pointerStart.x,
          e.clientY - this.pointerStart.y,
        ) < 18;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (!this.pointers.size) this.pointer = null;
      if (wasTap) {
        this.cursor = this.pos(e);
        this.deploy(this.cursor.x, this.cursor.y);
      }
    });
    this.canvas.addEventListener("pointercancel", (e) => {
      this.pointers.delete(e.pointerId);
      this.pointer = null;
      this.pinch = null;
    });
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.mode !== "siege") return;
        e.preventDefault();
        this.zoom = clamp(this.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.7, 3.6);
      },
      { passive: false },
    );
  }
  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * this.W,
      y = ((e.clientY - r.top) / r.height) * this.H;
    if (this.mode === "siege") {
      x = (x - this.W / 2 - this.pan.x) / this.zoom + 480;
      y = (y - this.H / 2 - this.pan.y) / this.zoom + 386;
    }
    return { x, y };
  }
  key(e) {
    if (
      !document.contains(this.root) ||
      e.target.closest("input,select,textarea")
    )
      return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!this.over) this.paused ? this.resume() : this.pause();
      return;
    }
    if (this.paused || this.over) {
      if (e.key === "Tab") {
        const b = $$("button", this.modal).filter(
          (x) => x.getClientRects().length,
        );
        if (!b.length) return;
        const i = b.indexOf(document.activeElement);
        e.preventDefault();
        b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
      }
      return;
    }
    if (this.over) return;
    if (/^[1-4]$/.test(e.key)) {
      this.selected = +e.key - 1;
      this.renderHand();
      this.renderUI();
      e.preventDefault();
    }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const step = this.mode === "arena" ? 25 : 35;
      this.cursor.x = clamp(
        this.cursor.x +
          (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0),
        20,
        this.W - 20,
      );
      this.cursor.y = clamp(
        this.cursor.y +
          (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0),
        20,
        this.H - 20,
      );
      this.canvas.focus({ preventScroll: true });
    }
    if (
      (e.key === "Enter" || e.key === " ") &&
      document.activeElement === this.canvas
    ) {
      e.preventDefault();
      this.deploy(this.cursor.x, this.cursor.y);
    }
  }
  notify(text, ms = 2200) {
    const el = $("#fieldToast", this.root);
    if (!el) return;
    clearTimeout(this.noticeTimer);
    el.textContent = text;
    el.classList.remove("hide");
    $("#combatLive", this.root).textContent = text;
    this.noticeTimer = setTimeout(() => el.classList.add("hide"), ms);
  }
  resume() {
    if (this.over) return;
    this.paused = false;
    $("#combatModal", this.root).classList.add("hide");
    this.last = performance.now();
    this.canvas.focus({ preventScroll: true });
  }
  timeExpired() {
    if (this.over) return;
    if (
      this.mode === "arena" &&
      !this.overtime &&
      this.crowns(0) === this.crowns(1)
    ) {
      this.overtime = true;
      this.limit += 60;
      this.notify("مرگ ناگهانی! هر کس زودتر یک تاج بگیره، برنده می‌شه.", 3000);
      return;
    }
    this.finish("time");
  }
  updateCommon(dt) {
    for (const s of this.shots) {
      if (s.done) continue;
      s.life -= dt;
      const tx = s.target.x,
        ty = s.target.y,
        d = Math.hypot(tx - s.x, ty - s.y),
        v = s.speed * dt;
      if (d < v || s.life <= 0) {
        if (s.target.hp > 0) {
          this.hurt(s.target, s.dmg);
          if (s.splash)
            this.areaDamage(
              s.team,
              s.target.x,
              s.target.y,
              s.splash,
              s.dmg * 0.45,
              s.target.id,
            );
        }
        s.done = true;
        this.effects.push({
          x: tx,
          y: ty,
          t: 0.25,
          max: 0.25,
          r: this.mode === "arena" ? 24 : 0.4,
          type: "hit",
          team: s.team,
        });
      } else {
        s.x += ((tx - s.x) / d) * v;
        s.y += ((ty - s.y) / d) * v;
      }
    }
    this.shots = this.shots.filter((s) => !s.done);
    this.effects.forEach((e) => (e.t -= dt));
    this.effects = this.effects.filter((e) => e.t > 0);
    this.units = this.units.filter((u) => u.hp > 0);
    if (this.shots.length > 220) this.shots = this.shots.slice(-220);
  }
  hurt(target, dmg) {
    if (target.hp <= 0) return;
    target.hp = Math.max(0, target.hp - dmg);
    target.hit = 0.2;
    if (target.hp <= 0) {
      this.effects.push({
        x: target.x,
        y: target.y,
        r: this.mode === "arena" ? 45 : 1,
        t: 0.65,
        max: 0.65,
        type: "burst",
        team: target.team,
      });
      if (target.kind === "tower" || target.kind === "building") sfx("boom");
    }
  }
  areaDamage(team, x, y, r, dmg, except) {
    const list =
      this.mode === "arena"
        ? [...this.units, ...this.towers]
        : [...this.units, ...this.buildings];
    list.forEach((t) => {
      if (
        t.team !== team &&
        t.hp > 0 &&
        t.id !== except &&
        Math.hypot(t.x - x, t.y - y) < r
      )
        this.hurt(t, dmg);
    });
  }
  fire(attacker, target, dmg, splash = 0) {
    attacker.flash = 0.18;
    if (attacker.range > (this.mode === "arena" ? 70 : 2)) {
      this.shots.push({
        x: attacker.x,
        y: attacker.y,
        target,
        dmg,
        team: attacker.team,
        speed: this.mode === "arena" ? 380 : 12,
        splash,
        life: 2,
        done: false,
      });
    } else {
      this.hurt(target, dmg);
      if (splash)
        this.areaDamage(
          attacker.team,
          target.x,
          target.y,
          splash,
          dmg * 0.5,
          target.id,
        );
    }
  }
  initArena() {
    this.hand = S.deck.slice(0, 4);
    this.queue = S.deck.slice(4);
    this.mana = [5, 5];
    this.aiHand = (this.opts.foeDeck || ["guard", "archer", "golem", "mage", "meteor", "scouts", "frost", "ballista"]).slice(0, 4);
    this.aiQueue = (this.opts.foeDeck || ["guard", "archer", "golem", "mage", "meteor", "scouts", "frost", "ballista"]).slice(4);
    this.aiWait = 2;
    this.overtime = false;
    for (const team of [0, 1])
      for (const [i, x, y, king] of [
        [0, 150, team === 0 ? 682 : 213, false],
        [1, 450, team === 0 ? 682 : 213, false],
        [2, 300, team === 0 ? 779 : 124, true],
      ]) {
        const hp = (king ? 3200 : 1900) * (team === 1 ? this.factor : this.opts.towerMul || 1);
        this.towers.push({
          id: this.id(),
          kind: "tower",
          team,
          x,
          y,
          king,
          hp,
          maxHp: hp,
          dmg: (king ? 74 : 65) * (team === 1 ? this.factor : 1),
          range: king ? 175 : 185,
          rate: king ? 1.05 : 0.95,
          cd: 0.3,
          freeze: 0,
          hit: 0,
          flash: 0,
          radius: king ? 38 : 32,
          art: king ? "th" : "tower",
        });
      }
  }
  crowns(team) {
    const other = 1 - team;
    if (this.towers.find((t) => t.team === other && t.king).hp <= 0) return 3;
    return this.towers.filter((t) => t.team === other && !t.king && t.hp <= 0)
      .length;
  }
  spawnArena(k, team, x, y) {
    const c = CARDS[k];
    for (let i = 0; i < c.count; i++) {
      const angle = (i / Math.max(1, c.count)) * Math.PI * 2;
      const spread = c.count > 1 ? 19 : 0;
      this.units.push({
        id: this.id(),
        kind: "unit",
        k,
        team,
        x: clamp(x + Math.cos(angle) * spread, 35, 565),
        y: clamp(y + Math.sin(angle) * spread, 45, 850),
        hp: c.hp * this.mul(team, k),
        maxHp: c.hp * this.mul(team, k),
        dmg: c.dmg * this.mul(team, k),
        rate: c.rate,
        cd: 0.25,
        speed: c.speed,
        range: c.range,
        splash: c.splash || 0,
        buildings: c.buildings,
        radius: k === "golem" ? 25 : 16,
        freeze: 0,
        hit: 0,
        flash: 0,
        walk: Math.random() * 4,
        lane: x < 300 ? 150 : 450,
      });
      this.resolveArenaTowerOverlap(this.units[this.units.length-1]);
    }
  }
  spell(k, team, x, y) {
    const c = CARDS[k],
      targets = [...this.units, ...this.towers];
    targets.forEach((t) => {
      if (t.hp <= 0 || Math.hypot(t.x - x, t.y - y) > c.radius) return;
      if (c.heal) {
        if (t.team === team && t.kind === "unit")
          t.hp = Math.min(t.maxHp, t.hp + c.heal);
        return;
      }
      if (t.team === team) return;
      if (c.dmg) this.hurt(t, c.dmg * this.mul(team, k) * (t.kind === "tower" ? 0.4 : 1));
      if (c.freeze)
        t.freeze = Math.max(
          t.freeze,
          t.kind === "tower" ? c.freeze * 0.8 : c.freeze,
        );
    });
    this.effects.push({
      x,
      y,
      r: c.radius,
      t: c.freeze ? 1.2 : 0.7,
      max: c.freeze ? 1.2 : 0.7,
      type: c.heal ? "heal" : c.freeze ? "frost" : "spell",
      team,
      art: c.art,
    });
    sfx(k === "meteor" ? "boom" : "up");
  }
  arenaMinY(x) {
    const left = x < 300;
    const open = this.towers.some(
      (t) => t.team === 1 && !t.king && t.x < 300 === left && t.hp <= 0,
    );
    return open ? 300 : 478;
  }
  deploy(x, y) {
    if (this.over || this.paused) return;
    if (this.selected === null)
      return this.notify("اول کارت یا نیرویی رو انتخاب کن.");
    if (this.mode === "arena") {
      const k = this.hand[this.selected],
        c = CARDS[k];
      if (this.mana[0] < c.cost)
        return this.notify("اکسیرت کمه؛ کمی صبر کن تا دوباره پر بشه.");
      if (x < 30 || x > 570 || y < 45 || y > 850)
        return this.notify("هدف رو داخل میدان انتخاب کن.");
      if (!c.spell) {
        if (y < this.arenaMinY(x))
          return this.notify(
            "نیروها فقط در نیمهٔ زمین خودت مستقر می‌شن؛ با نابودی برج حریف، مسیر روبه‌روش باز می‌شه.",
          );
        if (y < 490 && Math.min(Math.abs(x - 150), Math.abs(x - 450)) > 34)
          return this.notify("روی رودخونه نمی‌تونی نیرو بذاری؛ روی پل یا کنار رودخونه بزن.");
      }
      if (this.units.filter((u) => u.team === 0).length >= 65)
        return this.notify("میدان شلوغه؛ کمی صبر کن و دوباره برای استقرار نیرو تلاش کن.");
      this.mana[0] -= c.cost;
      if (c.spell) this.spell(k, 0, x, y);
      else {
        this.spawnArena(k, 0, x, y);
        this.effects.push({
          x,
          y,
          r: 28,
          t: 0.5,
          max: 0.5,
          type: "spawn",
          team: 0,
        });
      }
      this.hand[this.selected] = this.queue.shift();
      this.queue.push(k);
      this.selected = null;
      sfx("tap");
    } else {
      if (this.reserves[this.selected] <= 0)
        return this.notify("از این نیرو چیزی باقی نمونده؛ نیروی دیگه‌ای انتخاب کن.");
      const p = this.uniso(x, y);
      if (p.x < -10 || p.y < -10 || p.x > 32 || p.y > 32)
        return this.notify("نیرو رو روی بخش سبزرنگ میدان بذار.");
      if (p.x >= 3 && p.x <= 19 && p.y >= 3 && p.y <= 19)
        return this.notify("نیروها رو فقط در نوار سبز بیرون دیوارها می‌تونی مستقر کنی.");
      p.x = clamp(p.x, 0.5, 21.5);
      p.y = clamp(p.y, 0.5, 21.5);
      const k = ARMY[this.selected].k;
      this.reserves[this.selected]--;
      this.spawnSiege(k, 0, p.x, p.y);
      this.effects.push({
        x: p.x,
        y: p.y,
        r: 0.8,
        t: 0.5,
        max: 0.5,
        type: "spawn",
        team: 0,
      });
      sfx("tap");
    }
    this.renderHand();
    this.renderUI();
  }
  updateArena(dt) {
    const rate = this.time >= 90 || this.overtime ? 1.15 : 0.58;
    this.mana[0] = Math.min(10, this.mana[0] + dt * rate);
    this.mana[1] = Math.min(
      10,
      this.mana[1] + dt * rate * (this.level === "easy" ? 0.85 : 1),
    );
    this.aiWait -= dt;
    if (this.aiWait <= 0) {
      this.arenaAI();
      this.aiWait =
        this.level === "easy" ? 2.3 : this.level === "hard" ? 1 : 1.5;
    }
    for (const t of this.towers) {
      t.hit = Math.max(0, t.hit - dt);
      t.flash = Math.max(0, t.flash - dt);
      t.freeze = Math.max(0, t.freeze - dt);
      if (t.hp <= 0 || t.freeze > 0) continue;
      t.cd -= dt;
      if (
        t.king &&
        t.hp === t.maxHp &&
        !this.towers.some((v) => v.team === t.team && !v.king && v.hp <= 0)
      )
        continue;
      const target = this.units
        .filter(
          (u) =>
            u.team !== t.team &&
            u.hp > 0 &&
            Math.hypot(u.x - t.x, u.y - t.y) < t.range,
        )
        .sort(
          (a, b) =>
            Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y),
        )[0];
      if (target && t.cd <= 0) {
        this.fire(t, target, t.dmg);
        t.cd = t.rate;
      }
    }
    const list = [...this.units];
    for (const u of list) {
      u.hit = Math.max(0, u.hit - dt);
      u.flash = Math.max(0, u.flash - dt);
      u.freeze = Math.max(0, u.freeze - dt);
      if (u.hp <= 0 || u.freeze > 0) continue;
      u.cd -= dt;
      u.walk += dt * u.speed * 0.08;
      const enemies = this.units.filter(
        (t) =>
          t.team !== u.team &&
          t.hp > 0 &&
          Math.hypot(t.x - u.x, t.y - u.y) < 170,
      );
      let target = !u.buildings
        ? enemies.sort(
            (a, b) =>
              Math.hypot(a.x - u.x, a.y - u.y) -
              Math.hypot(b.x - u.x, b.y - u.y),
          )[0]
        : null;
      if (!target) {
        const towers = this.towers.filter((t) => t.team !== u.team && t.hp > 0);
        target = towers.sort(
          (a, b) =>
            Math.hypot(a.x - u.x, a.y - u.y) +
            (a.king ? 70 : 0) -
            (Math.hypot(b.x - u.x, b.y - u.y) + (b.king ? 70 : 0)),
        )[0];
      }
      if (!target) continue;
      const dist = Math.hypot(target.x - u.x, target.y - u.y);
      if (dist <= u.range + (target.radius || 16)) {
        if (u.cd <= 0) {
          this.fire(u, target, u.dmg, u.splash);
          u.cd = u.rate;
        }
      } else {
        let tx = target.x,
          ty = target.y;
        const opposite =
          (u.y < 440 && target.y > 460) || (u.y > 460 && target.y < 440);
        if (opposite) {
          const bridge = u.lane;
          tx = bridge;
          ty = u.y > 450 ? 405 : 495;
          if (Math.abs(u.x - bridge) > 35 && Math.abs(u.y - 450) < 95)
            ty = u.y > 450 ? 530 : 370;
        }
        this.moveArena(u, tx, ty, dt);
      }
    }
    for (const a of this.units)
      for (const b of this.units) {
        if (a === b || a.team !== b.team || a.hp <= 0 || b.hp <= 0) continue;
        const dx = a.x - b.x,
          dy = a.y - b.y,
          d = Math.hypot(dx, dy);
        if (d > 0 && d < 21) {
          a.x += (dx / d) * dt * 14;
          a.y += (dy / d) * dt * 14;
        }
      }
    // Crowd separation must not push units back inside a tower.
    for(const u of this.units)if(u.hp>0)this.resolveArenaTowerOverlap(u);
    if (this.towers.some((t) => t.king && t.hp <= 0)) this.finish("king");
    else if (this.overtime && this.crowns(0) !== this.crowns(1))
      this.finish("overtime");
  }
  arenaTowerClearance(u,t){return (t.radius||32)+Math.min(12,(u.radius||16)*.6)}
  resolveArenaTowerOverlap(u){for(const t of this.towers){if(t.hp<=0)continue;const r=this.arenaTowerClearance(u,t),dx=u.x-t.x,dy=u.y-t.y,d=Math.hypot(dx,dy);if(d>=r)continue;const nx=d>.001?dx/d:0,ny=d>.001?dy/d:(u.team===0?1:-1);u.x=clamp(t.x+nx*(r+.05),32,568);u.y=clamp(t.y+ny*(r+.05),40,855)}}
  moveArena(u,tx,ty,dt){const dx=tx-u.x,dy=ty-u.y,d=Math.hypot(dx,dy);if(d<1)return;const step=u.speed*dt;let nx=u.x+dx/d*step,ny=u.y+dy/d*step;
    // Follow the edge of a live tower rather than walking through its footprint.
    for(const t of this.towers){if(t.hp<=0)continue;const r=this.arenaTowerClearance(u,t);if(Math.hypot(nx-t.x,ny-t.y)>=r)continue;const ox=u.x-t.x,oy=u.y-t.y,od=Math.hypot(ox,oy),rx=od>.001?ox/od:0,ry=od>.001?oy/od:(u.team===0?1:-1);let tangentX=-ry,tangentY=rx;const toward=tangentX*dx+tangentY*dy;if(toward<0||(Math.abs(toward)<.001&&u.x>t.x)){tangentX=-tangentX;tangentY=-tangentY}nx=u.x+tangentX*step;ny=u.y+tangentY*step}
    if(ny>426&&ny<474&&Math.min(Math.abs(nx-150),Math.abs(nx-450))>34){u.x+=Math.sign(u.lane-u.x)*step;this.resolveArenaTowerOverlap(u);return}
    u.x=clamp(nx,32,568);u.y=clamp(ny,40,855);this.resolveArenaTowerOverlap(u);
  }
  arenaAI() {
    if (this.over || this.units.filter((u) => u.team === 1).length >= 60)
      return;
    const affordable = this.aiHand
      .map((k, i) => ({ k, i }))
      .filter((v) => CARDS[v.k].cost <= this.mana[1]);
    if (!affordable.length) return;
    const threats = this.units.filter(
      (u) => u.team === 0 && u.y < 465 && u.hp > 0,
    );
    const average = threats.length
      ? {
          x: threats.reduce((s, u) => s + u.x, 0) / threats.length,
          y: threats.reduce((s, u) => s + u.y, 0) / threats.length,
        }
      : null;
    let choice;
    if (threats.length >= 3)
      choice = affordable.find((v) =>
        ["meteor", "mage", "frost"].includes(v.k),
      );
    if (!choice && threats.some((u) => CARDS[u.k].buildings))
      choice = affordable.find((v) => ["scouts", "guard"].includes(v.k));
    if (!choice)
      choice = affordable[Math.floor(Math.random() * affordable.length)];
    const c = CARDS[choice.k];
    let x, y;
    if (c.spell) {
      if (c.heal) {
        const wounded = this.units.filter(
          (u) => u.team === 1 && u.hp < u.maxHp * 0.65,
        )[0];
        if (!wounded) return;
        x = wounded.x;
        y = wounded.y;
      } else if (average) {
        x = average.x;
        y = average.y;
      } else {
        const tower = this.towers
          .filter((t) => t.team === 0 && t.hp > 0 && !t.king)
          .sort((a, b) => a.hp - b.hp)[0];
        if (this.mana[1] < 8) return;
        if (!tower) return;
        x = tower.x;
        y = tower.y;
      }
      this.spell(choice.k, 1, x, y);
    } else {
      const weak = this.towers
        .filter((t) => t.team === 0 && !t.king && t.hp > 0)
        .sort((a, b) => a.hp - b.hp)[0];
      const lane = average
        ? average.x < 300
          ? 150
          : 450
        : weak
          ? weak.x
          : Math.random() < 0.5
            ? 150
            : 450;
      x = lane + rnd(-22, 22);
      y = average ? clamp(average.y - 65, 235, 390) : c.buildings ? 315 : 250;
      this.spawnArena(choice.k, 1, x, y);
    }
    this.mana[1] -= c.cost;
    this.aiHand[choice.i] = this.aiQueue.shift();
    this.aiQueue.push(choice.k);
  }
  initSiege() {
    this.reserves = ARMY.map((a) => a.n + (this.opts.armyBonus || 0));
    this.loot = Math.round((450 + thL() * 220) * this.factor);
    this.garrisonTimer = 9;
    this.walls = [];
    this.buildings = [];
    const base = genOpp().base.filter((b) => !["hero", "chest"].includes(b.t));
    for (const b of base) {
      const s = BT[b.t].s,
        hp =
          ({
            th: 2200,
            tower: 1250,
            vault: 1100,
            camp: 1150,
            mine: 950,
            bazaar: 850,
            fountain: 650,
          }[b.t] || 900) * this.factor;
      this.buildings.push({
        ...b,
        id: this.id(),
        sourceId: b.id,
        kind: "building",
        team: 1,
        x: b.gx + s / 2,
        y: b.gy + s / 2,
        hp,
        maxHp: hp,
        s,
        dmg: 68 * this.factor,
        range: b.t === "tower" ? 6.8 : 0,
        rate: 1,
        cd: Math.random(),
        hit: 0,
        flash: 0,
      });
    }
    const used = new Set();
    for (let i = 3; i <= 19; i++)
      for (const [x, y] of [
        [i, 3],
        [i, 19],
        [3, i],
        [19, i],
      ]) {
        if (
          (x === 19 && y >= 10 && y <= 11) ||
          (y === 19 && x >= 10 && x <= 11)
        )
          continue;
        const key = x + "," + y;
        if (used.has(key)) continue;
        used.add(key);
        this.walls.push({
          id: this.id(),
          kind: "wall",
          team: 1,
          x: x + 0.5,
          y: y + 0.5,
          gx: x,
          gy: y,
          hp: 310 * this.factor,
          maxHp: 310 * this.factor,
          hit: 0,
        });
      }
  }
  iso(x, y) {
    return { x: 480 + (x - y) * 21, y: 155 + (x + y) * 10.5 };
  }
  uniso(x, y) {
    const a = (x - 480) / 21,
      b = (y - 155) / 10.5;
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }
  spawnSiege(k, team, x, y) {
    const c = CARDS[k];
    const count = team === 1 ? 1 : c.count;
    for (let i = 0; i < count; i++)
      this.units.push({
        id: this.id(),
        kind: "unit",
        k,
        team,
        x: clamp(x + rnd(-0.12, 0.12), 0.3, 21.7),
        y: clamp(y + rnd(-0.12, 0.12), 0.3, 21.7),
        hp: c.hp * (team === 1 ? 0.65 : this.mul(0, k)),
        maxHp: c.hp * (team === 1 ? 0.65 : this.mul(0, k)),
        dmg: c.dmg * (team === 1 ? 0.7 : this.mul(0, k)),
        rate: c.rate,
        cd: 0.2,
        speed: c.speed / 53,
        range: c.range / 42,
        splash: (c.splash || 0) / 42,
        buildings: c.buildings,
        hit: 0,
        freeze: 0,
        flash: 0,
        walk: rnd(0, 5),
        path: [],
        repath: 0,
        targetId: null,
      });
  }
  destruction() {
    return Math.round(
      (100 * this.buildings.filter((b) => b.hp <= 0).length) /
        this.buildings.length,
    );
  }
  siegeStars() {
    return (
      (this.destruction() >= 50 ? 1 : 0) +
      (this.buildings.find((b) => b.t === "th").hp <= 0 ? 1 : 0) +
      (this.destruction() >= 100 ? 1 : 0)
    );
  }
  updateSiege(dt) {
    this.garrisonTimer -= dt;
    const camp = this.buildings.find((b) => b.t === "camp");
    if (
      camp?.hp > 0 &&
      this.garrisonTimer <= 0 &&
      this.units.filter((u) => u.team === 1).length < 4
    ) {
      this.spawnSiege("guard", 1, camp.x, camp.y + camp.s / 2 + 0.6);
      this.garrisonTimer = 13;
    }
    for (const b of this.buildings) {
      b.hit = Math.max(0, b.hit - dt);
      b.flash = Math.max(0, b.flash - dt);
      if (b.hp <= 0 || !b.range) continue;
      b.cd -= dt;
      const target = this.units
        .filter(
          (u) =>
            u.team === 0 &&
            u.hp > 0 &&
            Math.hypot(u.x - b.x, u.y - b.y) < b.range,
        )
        .sort(
          (a, c) =>
            Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y),
        )[0];
      if (target && b.cd <= 0) {
        this.fire(b, target, b.dmg);
        b.cd = b.rate;
      }
    }
    for (const u of this.units) {
      u.hit = Math.max(0, u.hit - dt);
      u.flash = Math.max(0, u.flash - dt);
      u.repath -= dt;
      u.walk += dt * u.speed * 3;
      u.cd -= dt;
      if (u.hp <= 0) continue;
      this.resolveSiegeBuildingOverlap(u);
      let target;
      if (u.team === 1) {
        target = this.units
          .filter((t) => t.team === 0 && t.hp > 0)
          .sort(
            (a, b) =>
              Math.hypot(a.x - u.x, a.y - u.y) -
              Math.hypot(b.x - u.x, b.y - u.y),
          )[0];
        if (target) {
          const d = Math.hypot(target.x - u.x, target.y - u.y);
          if (d < u.range + 0.3) {
            if (u.cd <= 0) {
              this.fire(u, target, u.dmg);
              u.cd = u.rate;
            }
          } else this.moveSiegeToward(u, target, dt);
        }
        continue;
      }
      const threats = !u.buildings
        ? this.units.filter(
            (t) =>
              t.team === 1 &&
              t.hp > 0 &&
              Math.hypot(t.x - u.x, t.y - u.y) < 3.3,
          )
        : [];
      target = threats.sort(
        (a, b) =>
          Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y),
      )[0];
      if (!target) {
        target = this.buildings
          .filter((t) => t.hp > 0)
          .sort(
            (a, b) =>
              Math.hypot(a.x - u.x, a.y - u.y) -
              (u.buildings && a.t === "tower" ? 1.5 : 0) -
              (Math.hypot(b.x - u.x, b.y - u.y) -
                (u.buildings && b.t === "tower" ? 1.5 : 0)),
          )[0];
      }
      if (!target) continue;
      const dist = Math.hypot(target.x - u.x, target.y - u.y),
        reach = u.range + (target.s ? target.s * 0.55 : 0.3);
      if (dist <= reach) {
        if (u.cd <= 0) {
          this.fire(u, target, u.dmg, u.splash);
          u.cd = u.rate;
        }
        continue;
      }
      if (u.targetId !== target.id || u.repath <= 0 || !u.path.length) {
        u.path = this.siegePath(u, target);
        u.targetId = target.id;
        u.repath = 2.2;
      }
      const step = u.path[0];
      if (step) {
        const wall = this.walls.find(
          (w) => w.hp > 0 && w.gx === step.x && w.gy === step.y,
        );
        if (
          wall &&
          Math.hypot(wall.x - u.x, wall.y - u.y) <= Math.max(1.3, u.range)
        ) {
          if (u.cd <= 0) {
            this.fire(u, wall, u.dmg);
            u.cd = u.rate;
          }
          continue;
        }
        const d = Math.hypot(step.x + 0.5 - u.x, step.y + 0.5 - u.y);
        if (d < 0.13) u.path.shift();
        else this.moveSiegeDirect(u, step.x + 0.5, step.y + 0.5, dt);
      } else this.moveSiegeDirect(u, target.x, target.y, dt);
    }
    if (this.buildings.every((b) => b.hp <= 0)) this.finish("complete");
    else if (
      this.reserves.every((v) => v <= 0) &&
      !this.units.some((u) => u.team === 0 && u.hp > 0)
    )
      this.finish("army");
  }
  siegeBuildingAt(x,y,padding=.25){
    return this.buildings.find(b=>b.hp>0&&x>b.gx-padding&&x<b.gx+b.s+padding&&y>b.gy-padding&&y<b.gy+b.s+padding);
  }
  resolveSiegeBuildingOverlap(u){
    const b=this.siegeBuildingAt(u.x,u.y);if(!b)return;
    const pad=.26,candidates=[{x:b.gx-pad,y:u.y},{x:b.gx+b.s+pad,y:u.y},{x:u.x,y:b.gy-pad},{x:u.x,y:b.gy+b.s+pad}];
    const free=candidates.filter(p=>!this.siegeBuildingAt(p.x,p.y)).sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y))[0];
    if(free){u.x=free.x;u.y=free.y;u.path=[];u.repath=0;}
  }
  moveSiegeToward(u,target,dt){
    if(u.targetId!==target.id||u.repath<=0||!u.path.length){u.path=this.siegePath(u,target);u.targetId=target.id;u.repath=2.2;}
    const step=u.path[0];if(!step)return;
    if(Math.hypot(step.x+.5-u.x,step.y+.5-u.y)<.13)u.path.shift();
    else this.moveSiegeDirect(u,step.x+.5,step.y+.5,dt);
  }
  moveSiegeDirect(u, x, y, dt) {
    this.resolveSiegeBuildingOverlap(u);
    const d = Math.hypot(x - u.x, y - u.y);
    if (d < 0.02) return;
    const step = Math.min(d, u.speed * dt),
      nx = u.x + ((x - u.x) / d) * step,
      ny = u.y + ((y - u.y) / d) * step;
    const w =
      u.team === 0
        ? this.walls.find(
            (w) =>
              w.hp > 0 && Math.floor(nx) === w.gx && Math.floor(ny) === w.gy,
          )
        : null;
    if (w) {
      if (u.cd <= 0) {
        this.fire(u, w, u.dmg);
        u.cd = u.rate;
      }
      return;
    }
    // Check the full segment so large steps cannot tunnel through a building.
    for(let i=1,n=Math.max(1,Math.ceil(step/.08));i<=n;i++){
      if(this.siegeBuildingAt(u.x+(nx-u.x)*i/n,u.y+(ny-u.y)*i/n)){u.path=[];u.repath=0;return;}
    }
    u.x = nx;
    u.y = ny;
  }
  siegePath(u, target) {
    const start = {
      x: clamp(Math.floor(u.x), 0, 21),
      y: clamp(Math.floor(u.y), 0, 21),
    };
    const blocked = new Set();
    for (const b of this.buildings)
      if (b.hp > 0)
        for (let x = b.gx; x < b.gx + b.s; x++)
          for (let y = b.gy; y < b.gy + b.s; y++) blocked.add(x + "," + y);
    const wallset = new Set(
      this.walls.filter((w) => w.hp > 0).map((w) => w.gx + "," + w.gy),
    );
    const key = (x, y) => x + "," + y;
    const heuristic = (x, y) =>
      Math.max(
        0,
        Math.abs(x + 0.5 - target.x) +
          Math.abs(y + 0.5 - target.y) -
          (target.s ? target.s * .55 : .3) -
          u.range,
      );
    const queue = [{ ...start, g: 0, f: heuristic(start.x, start.y) }],
      came = new Map(),
      cost = new Map([[key(start.x, start.y), 0]]);
    let end = null,
      count = 0;
    while (queue.length && count++ < 520) {
      queue.sort((a, b) => a.f - b.f);
      const c = queue.shift(),
        ck = key(c.x, c.y);
      if (
        Math.hypot(c.x + 0.5 - target.x, c.y + 0.5 - target.y) <
        u.range + (target.s ? target.s * .55 : .3)
      && !this.siegeBuildingAt(c.x+.5,c.y+.5)) {
        end = ck;
        break;
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = c.x + dx,
          y = c.y + dy,
          k = key(x, y);
        if (x < 0 || x > 21 || y < 0 || y > 21 || blocked.has(k)) continue;
        const g = c.g + (wallset.has(k) ? 5 : 1);
        if (g >= (cost.get(k) ?? Infinity)) continue;
        cost.set(k, g);
        came.set(k, ck);
        queue.push({ x, y, g, f: g + heuristic(x, y) });
      }
    }
    if (!end) return [];
    const path = [];
    while (end !== key(start.x, start.y) && path.length < 80) {
      const [x, y] = end.split(",").map(Number);
      path.unshift({ x, y });
      end = came.get(end);
      if (!end) break;
    }
    return path;
  }
  /* Rendering: real generated artwork, tactical overlays and simulation primitives. */
  draw() {
    const c = this.ctx;
    c.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    if (this.mode === "arena") this.drawArena(c);
    else {
      c.fillStyle = "#254e3b";
      c.fillRect(0, 0, this.W, this.H);
      c.save();
      c.translate(this.W / 2 + this.pan.x, this.H / 2 + this.pan.y);
      c.scale(this.zoom, this.zoom);
      c.translate(-480, -386);
      this.drawSiege(c);
      c.restore();
      this.drawSiegeEnding(c);
    }
  }
  worldToCss() {
    return ((this.cssW || 412) / this.W) * (this.mode === "siege" ? this.zoom : 1);
  }
  image(c, key, x, y, w, h, alpha = 1) {
    const im = combatImage(key, Math.max(16, w * this.worldToCss()));
    if (!im.complete || !im.naturalWidth) return;
    c.save();
    c.globalAlpha = alpha;
    c.drawImage(im, x - w / 2, y - h, w, h);
    c.restore();
  }
  hpBar(c, x, y, hp, max, w = 52, team = 0) {
    if (hp <= 0) return;
    c.fillStyle = "#112a25dd";
    this.round(c, x - w / 2, y, w, 7, 3);
    c.fill();
    c.fillStyle = team === 0 ? "#8fe2f1" : "#f2a58b";
    this.round(
      c,
      x - w / 2 + 1,
      y + 1,
      Math.max(0, ((w - 2) * hp) / max),
      5,
      2,
    );
    c.fill();
  }
  round(c, x, y, w, h, r = 4) {
    c.beginPath();
    c.roundRect(x, y, Math.max(0, w), h, r);
  }
  circle(c, x, y, r, fill, stroke) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 2;
      c.stroke();
    }
  }
  arenaBgImage() {
    return combatImage("arena", arenaCssW());
  }
  towerCssWidth() {
    return towerCssFor(arenaCssW());
  }
  drawArena(c) {
    const bg = this.arenaBgImage();
    if (bg.complete && bg.naturalWidth) c.drawImage(bg, 0, 0, this.W, this.H);
    else {
      c.fillStyle = "#718f48";
      c.fillRect(0, 0, this.W, this.H);
    }
    const visual=this.arenaVisualFrame();
    this.drawArenaRiver(c,visual);
    if (
      this.selected !== null &&
      !CARDS[this.hand[this.selected]].spell &&
      !this.over
    ) {
      c.fillStyle = "#163f6033";
      c.fillRect(42, 487, 516, 360);
      c.strokeStyle = "#8de3f199";
      c.lineWidth = 2;
      c.setLineDash([7, 7]);
      c.strokeRect(43, 487, 514, 359);
      c.setLineDash([]);
    }
    const entities=[...this.towers.map(t=>({tower:t,y:t.y})),...this.units.filter(u=>u.hp>0).map(u=>({unit:u,y:u.y}))].sort((a,b)=>a.y-b.y);
    for(const e of entities){if(e.tower)this.drawArenaTower(c,e.tower,visual);else this.drawUnit(c,e.unit,e.unit.x,e.unit.y,false)}
    this.drawShots(c, false);
    this.drawEffects(c, false);
    this.drawCursor(c, false);
    this.drawArenaCeremony(c,visual);
  }
  drawArenaTower(c,t,visual){
      const art = arenaBuildingSprite(t, this.foe),w = art.w,h = art.h;
      if (t.hp <= 0) {
        this.drawArenaCollapse(c,t,art,visual);
        return;
      }
      this.circle(
        c,
        t.x,
        t.y,
        32,
        t.team === 0 ? "#367b9777" : "#b2574277",
        t.team === 0 ? "#a0e7f2" : "#f0a887",
      );
      const shake = t.hit > 0 ? Math.sin(t.hit * 90) * 2 : 0;
      const im = combatImage(art.src, this.towerCssWidth());
      if(im.complete&&im.naturalWidth){const k=cropScale(im);c.drawImage(im,art.sx*k,art.sy*k,art.sw*k,art.sh*k,t.x+shake-w/2,t.y+12-h,w,h)}
      if (t.freeze > 0)
        this.circle(c, t.x, t.y - 25, 43, "#a6eaff44", "#cff6ff");
      this.hpBar(
        c,
        t.x,
        Math.max(36, t.y - h + 4),
        t.hp,
        t.maxHp,
        t.king ? 78 : 64,
        t.team,
      );
      c.fillStyle = t.team === 0 ? "#e1fbff" : "#ffded1";
      const hpFs = Math.max(18, 14 / (this.cssW / this.W));
      c.font = "bold " + hpFs + "px IsfahanSans";
      c.textAlign = "center";
      c.shadowColor = "#17382f";
      c.shadowBlur = 3;
      c.fillText(fa(Math.ceil(t.hp)), t.x, Math.max(hpFs + 4, t.y - h - 6));
      c.shadowBlur = 0;
      if (t.flash > 0) this.circle(c, t.x, t.y - 62, 10, "#fff3b8aa");
  }
  arenaVisualFrame(){const now=performance.now();if(!this.arenaVisual)this.arenaVisual={last:now,age:0,falls:new Map()};const v=this.arenaVisual,dt=clamp((now-v.last)/1000,0,.05);v.last=now;if(!this.paused||this.over)v.age+=dt;v.motion=!!S.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches;return v}
  drawArenaRiver(c,v){const segments=[[0,128],[185,412],[474,600]],bg=this.arenaBgImage();
    c.save();c.beginPath();for(const [a,b] of segments)c.rect(a,442,b-a,20);c.clip();
    if(v.motion){
      // Scroll a water-only sample, never a sample containing bridges or banks.
      if(bg.complete&&bg.naturalWidth){const sx=bg.naturalWidth/600,sy=bg.naturalHeight/900,offset=(v.age*18)%180;c.globalAlpha=.62;for(let x=-180;x<780;x+=180)c.drawImage(bg,205*sx,445*sy,175*sx,15*sy,x+offset,442,180,20);c.globalAlpha=1}
      c.lineWidth=1.6;c.setLineDash([20,33]);c.lineDashOffset=-v.age*15;for(let row=0;row<3;row++){c.strokeStyle=`rgba(211,255,243,${.3+row*.035})`;c.beginPath();for(let x=-40;x<640;x+=4){const y=445+row*7+Math.sin(x*.05-v.age*1.1+row)*1.2;if(x===-40)c.moveTo(x,y);else c.lineTo(x,y)}c.stroke()}c.setLineDash([]);
      for(let i=0;i<8;i++){const x=(i*83+v.age*11)%620-10,y=446+(i%3)*6,a=Math.max(0,Math.sin(v.age*.8+i*1.9))*.5;c.strokeStyle=`rgba(245,255,250,${a})`;c.beginPath();c.moveTo(x-7,y);c.lineTo(x+7,y);c.stroke()}}
    for(const edge of [128,185,412,474]){const g=c.createLinearGradient(edge-10,0,edge+10,0);g.addColorStop(0,'#153b3800');g.addColorStop(.5,'#153b3870');g.addColorStop(1,'#153b3800');c.fillStyle=g;c.fillRect(edge-10,441,20,22)}c.restore();
  }
  drawArenaCollapse(c,t,art,v){if(!v.falls.has(t.id))v.falls.set(t.id,v.age);const elapsed=v.age-v.falls.get(t.id),p=v.motion?clamp(elapsed/.45,0,1):1,im=combatImage(art.src,this.towerCssWidth()),ruin=combatImage(t.king?'ruin:ruler-hall':'ruin:watchtower',this.towerCssWidth()),x=t.x,y=t.y+12,w=art.w,h=art.h,rw=Math.max(t.king?85:70,w*1.05);
    c.save();if(ruin.complete&&ruin.naturalWidth){const rh=rw*ruin.naturalHeight/ruin.naturalWidth;c.globalAlpha=v.motion?Math.min(1,p*2):1;c.drawImage(ruin,x-rw/2,y-rh*.7,rw,rh);c.globalAlpha=1}
    // Fade the complete building into its dedicated rubble; never leave a sliced facade behind.
    if(p<1&&im.complete&&im.naturalWidth){c.globalAlpha=1-p;c.save();c.translate(x,y+p*12);c.rotate((t.x<300?-1:1)*p*.09);const k=cropScale(im);c.drawImage(im,art.sx*k,art.sy*k,art.sw*k,art.sh*k,-w/2,-h,w,h);c.restore();c.globalAlpha=1}
    if(v.motion&&elapsed<1.3){const q=elapsed/1.3;c.fillStyle=`rgba(214,195,160,${.72*(1-q)})`;for(let i=0;i<10;i++){const a=i*2.39;c.beginPath();c.ellipse(x+Math.cos(a)*w*(.1+q*.55),y-10-q*28+Math.sin(a)*9,9+q*12,7+q*9,0,0,Math.PI*2);c.fill()}
      c.fillStyle=t.king?'#b89762':'#9d9683';for(let i=0;i<5;i++){const a=i*2.39;c.fillRect(x+Math.cos(a)*q*w*.6,y-18-Math.sin(q*Math.PI)*18+Math.sin(a)*8,4,4)}}c.restore();
  }
  drawArenaCeremony(c,v){const result=this.root.dataset.arenaResult;
    if(this.over&&result){const color=result==='win'?'65,162,208':result==='loss'?'210,105,95':'169,182,196',y=result==='loss'?110:790,g=c.createRadialGradient(300,y,30,300,y,390);g.addColorStop(0,`rgba(${color},.24)`);g.addColorStop(1,`rgba(${color},0)`);c.save();c.fillStyle=g;c.fillRect(0,0,this.W,this.H);c.restore();return}
    if(this.over||v.age>=2.2)return;const alpha=v.motion?Math.min(1,(2.2-v.age)/.35):1,slide=v.motion?Math.max(0,1-v.age/.32)*65:0;c.save();c.globalAlpha=alpha;
    const panel=(team,name)=>{const left=team===0,dx=left?-slide:slide,x=left?24:316;c.save();c.translate(dx,0);const g=c.createLinearGradient(x,340,x+260,500);g.addColorStop(0,left?'#235d90f2':'#914346f2');g.addColorStop(1,'#102539fa');c.fillStyle=g;c.beginPath();c.moveTo(x,342);c.lineTo(x+235,342);c.lineTo(x+260,422);c.lineTo(x+235,502);c.lineTo(x,502);c.closePath();c.fill();c.strokeStyle=left?'#72d1eb':'#e8a49b';c.lineWidth=2;c.stroke();
      const cx=x+115;c.fillStyle='#0d2136';c.beginPath();c.moveTo(cx-23,365);c.lineTo(cx+23,365);c.lineTo(cx+20,403);c.lineTo(cx,417);c.lineTo(cx-20,403);c.closePath();c.fill();c.stroke();c.fillStyle=left?'#a6e8fb':'#ffd0ba';c.fillRect(cx-13,381,26,18);for(let i=0;i<3;i++)c.fillRect(cx-13+i*10,375,6,10);c.textAlign='center';c.font='bold 25px IsfahanSans';c.fillStyle='#fff3d9';c.fillText(String(name).slice(0,16),cx,456,210);c.font='14px IsfahanSans';c.fillStyle=left?'#a6e8fb':'#ffd0ba';c.fillText(left?'مدافع پایگاه':'حریف آوردگاه',cx,483);c.restore()};
    panel(0,S.name||'کاشف');panel(1,this.foe.n||'حریف');c.fillStyle='#18263c';c.strokeStyle='#f1c46e';c.lineWidth=3;c.beginPath();c.moveTo(300,378);c.lineTo(338,422);c.lineTo(300,466);c.lineTo(262,422);c.closePath();c.fill();c.stroke();c.textAlign='center';c.fillStyle='#ffe2a0';c.font='900 27px sans-serif';c.fillText('VS',300,432);c.font='bold 20px IsfahanSans';c.fillStyle='#ffe2a0';c.fillText('آوردگاه اصفهان',300,325);c.restore();
  }
  siegeVisualFrame(){
    const v=this.arenaVisualFrame();
    if(!v.arrivals)v.arrivals=new Map();
    for(const u of this.units)if(!v.arrivals.has(u.id))v.arrivals.set(u.id,{time:v.age,x:u.x,y:u.y,team:u.team});
    return v;
  }
  siegeBuildingArt(e){
    const id=e.sourceId,level=arenaBuildingLevelBound(this.foe,1,id),set=BUILDING_ART[e.t];
    const w=siegeArtWidth(e.t,e.s,level);
    const h=w*(e.t==='fountain'?.72:1),foot=this.iso(e.gx+e.s,e.gy+e.s),bottom=foot.y-e.s*3;
    return {src:buildingArt(id,level),level,w,h,x:foot.x,y:bottom-h*376/384,top:bottom-h*(376/384-set.tops[level-1])};
  }
  drawSiegeArrivals(c,v){
    for(const [id,a] of v.arrivals){
      const age=v.age-a.time,duration=v.motion?1.05:.28;
      if(age>duration)continue;
      const p=this.iso(a.x,a.y),t=v.motion?age/duration:.25;
      c.save();c.globalAlpha=(1-t)*.95;c.strokeStyle=a.team?'#f3b08d':'#d1ffed';c.lineWidth=3;
      c.beginPath();c.ellipse(p.x,p.y,15+20*t,7+10*t,0,0,Math.PI*2);c.stroke();
      c.globalAlpha*=.5;c.lineWidth=1;c.beginPath();c.ellipse(p.x,p.y,19+20*t,9+10*t,0,0,Math.PI*2);c.stroke();c.restore();
      this.drawSiegeDust(c,p.x,p.y,v.motion?t:.2,34);
    }
  }
  drawSiegeDust(c,x,y,t,size,smoke=false){
    if(t<0||t>1)return;
    c.save();
    for(let i=0;i<10;i++){
      const a=i*2.399,r=size*(.15+t*.8),px=x+Math.cos(a)*r,py=y+Math.sin(a)*r*.35-t*(smoke?24:9);
      c.globalAlpha=(1-t)*(smoke?.48:.7);c.fillStyle=smoke&&i%3===0?'#858379':'#dbc9a1';
      c.beginPath();c.ellipse(px,py,(3+t*7)*(size/30),(2+t*5)*(size/30),0,0,Math.PI*2);c.fill();
    }c.restore();
  }
  drawSiegeRuins(c,e,v){
    if(!v.falls.has(e.id))v.falls.set(e.id,v.age);
    const age=v.age-v.falls.get(e.id),p=this.iso(e.x,e.y),src='assets/combat/siege-ruins/'+SIEGE_RUINS[e.t]+'.webp',art=this.siegeBuildingArt(e),w=art.w,h=art.h,bottom=art.y+art.h;
    const detailed=art.level===BUILDING_ART[e.t].max;
    if(detailed)this.image(c,src,art.x,bottom,w,h);
    else {
      const im=combatImage(SIEGE_GENERIC_RUIN,e.s*36*this.worldToCss()),rw=e.s*42*.9,rh=im.naturalWidth?rw*im.naturalHeight/im.naturalWidth:rw*.45;
      this.image(c,SIEGE_GENERIC_RUIN,p.x,p.y+e.s*7.5,rw,rh);
    }
    if(detailed&&e.t==='fountain'&&v.motion){
      // The broken fountain keeps running; only water moves, never the ruin.
      c.save();c.strokeStyle='#c8ffff';c.lineWidth=1.4;
      for(let i=0;i<4;i++){const t=(v.age*.7+i/4)%1,x=p.x+Math.sin(t*Math.PI)*w*.13*(i%2?1:-1),y=bottom-h*.53+t*t*h*.25;c.globalAlpha=(1-t)*.8;c.beginPath();c.moveTo(x,y);c.lineTo(x,y+2);c.stroke();}c.restore();
    }
    if(v.motion)this.drawSiegeDust(c,p.x,p.y,age/1.3,e.s*11,true);
    if(v.motion&&age<.4){const a=this.siegeBuildingArt(e);this.image(c,a.src,a.x,a.y+a.h+age*18,a.w,a.h*(1-age*.3),1-age/.4);}
  }
  drawSiegeEnding(c){
    if(!this.siegeEnding)return;
    const e=this.siegeEnding,t=(performance.now()-e.start)/1000,motion=!!S.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    c.save();c.globalAlpha=motion?clamp(t/.4,0,1):1;c.fillStyle='#10251fbb';c.fillRect(0,0,this.W,this.H);
    const size=Math.min(64,this.W*.075),cy=this.H*.44;
    c.textAlign='center';c.textBaseline='middle';
    for(let i=0;i<3;i++){const q=motion?clamp((t-.25-i*.48)/.35,0,1):1;c.save();c.translate(this.W/2+(i-1)*size*1.45,cy);c.scale(.75+.25*q,.75+.25*q);c.font=`${size}px sans-serif`;c.fillStyle=i<e.score?'#f4d078':'#6d7972';c.globalAlpha*=q;c.fillText('★',0,0);c.restore();}
    const q=motion?clamp((t-1.65)/.5,0,1):1;c.globalAlpha*=q;c.fillStyle='#fff0d4';c.font='bold 28px sans-serif';c.fillText(fa(e.percent)+'٪ تخریب',this.W/2,cy+size*1.25);c.restore();
  }
  drawSiege(c) {
    const visual=this.siegeVisualFrame();
    c.fillStyle = "#254e3b";
    c.fillRect(-200, -200, 1360, 1160);
    const ground = (x, y, s = 1) => {
      const a = this.iso(x, y),
        b = this.iso(x + s, y),
        d = this.iso(x, y + s),
        e = this.iso(x + s, y + s);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(e.x, e.y);
      c.lineTo(d.x, d.y);
      c.closePath();
    };
    for (let x = -10; x < 32; x++)
      for (let y = -10; y < 32; y++) {
        ground(x, y);
        const wild = x < 0 || y < 0 || x > 21 || y > 21;
        const outer = x < 3 || y < 3 || x > 19 || y > 19;
        c.fillStyle = wild
          ? (x + y) % 2
            ? "#5f8546"
            : "#66904b"
          : outer
          ? (x + y) % 2
            ? "#729450"
            : "#789b54"
          : (x + y) % 2
            ? "#8fac63"
            : "#97b56b";
        c.fill();
        if ((outer || wild) && this.selected !== null) {
          c.fillStyle = "#a9df6533";
          c.fill();
        }
      }
    c.save();
    ground(0, 0, 22);
    c.strokeStyle = "#b2cb7c";
    c.lineWidth = 3;
    c.stroke();
    c.restore();
    for (const b of this.buildings) {
      ground(b.gx - 0.05, b.gy - 0.05, b.s + 0.1);
      c.fillStyle = b.hp > 0 ? "#c8ac75" : "#857c58";
      c.fill();
      c.strokeStyle = "#a08855";
      c.lineWidth = 1;
      c.stroke();
    }
    const entities = [
      ...this.walls.map((w) => ({ ...w, render: "wall", depth: w.x + w.y })),
      ...this.buildings.map((b) => ({
        ...b,
        render: "building",
        depth: b.x + b.y + b.s * 0.4,
      })),
      ...this.units.map((u) => ({ ...u, render: "unit", depth: u.x + u.y })),
      ...SIEGE_WILD_TREES.map(([x, y]) => ({ x, y, render: "tree", depth: x + y + 1 })),
      ...TREES.filter(
        ([x, y],i) => (x === 0 || y === 0 || x === 21 || y === 21) && i % 9 === 0,
      ).map(([x, y]) => ({
        x: x + 0.5,
        y: y + 0.5,
        render: "tree",
        depth: x + y + 1,
      })),
    ].sort((a, b) => a.depth - b.depth);
    for (const e of entities) {
      const p = this.iso(e.x, e.y);
      if (e.render === "tree") {
        this.image(c, "tree", p.x, p.y + 10, 41, 90);
        continue;
      }
      if (e.render === "wall") {
        if (e.hp <= 0) {
          this.drawRubble(c, p.x, p.y, 8);
          continue;
        }
        this.drawWall(c, e);
        continue;
      }
      if (e.render === "unit") {
        this.drawUnit(c, e, p.x, p.y, true);
        continue;
      }
      if (e.hp <= 0) {this.drawSiegeRuins(c,e,visual);continue;}
      const art=this.siegeBuildingArt(e);
      this.image(c,art.src,art.x+(e.hit>0?Math.sin(e.hit*80)*2:0),art.y+art.h,art.w,art.h);
      this.hpBar(c,art.x,art.top-3,e.hp,e.maxHp,Math.max(36,e.s*23),1);
      if(e.flash>0)this.circle(c,art.x,art.top+12,8,'#fff1b2bb');
    }
    this.drawShots(c, true);
    this.drawEffects(c, true);
    this.drawSiegeArrivals(c,visual);
    this.drawCursor(c, true);
  }
  drawWall(c, w) {
    const a = this.iso(w.gx, w.gy),
      b = this.iso(w.gx + 1, w.gy),
      d = this.iso(w.gx, w.gy + 1),
      e = this.iso(w.gx + 1, w.gy + 1),
      hh = 17;
    const poly = (pts, color) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fillStyle = color;
      c.fill();
      c.strokeStyle = "#81603b";
      c.lineWidth = 0.7;
      c.stroke();
    };
    poly(
      [
        [d.x, d.y - hh],
        [e.x, e.y - hh],
        [e.x, e.y],
        [d.x, d.y],
      ],
      "#c4a16b",
    );
    poly(
      [
        [e.x, e.y - hh],
        [b.x, b.y - hh],
        [b.x, b.y],
        [e.x, e.y],
      ],
      "#a88450",
    );
    poly(
      [
        [a.x, a.y - hh],
        [b.x, b.y - hh],
        [e.x, e.y - hh],
        [d.x, d.y - hh],
      ],
      "#ead29f",
    );
    if (w.hp < w.maxHp * 0.6) {
      c.strokeStyle = "#756345";
      c.beginPath();
      c.moveTo(e.x, e.y - hh);
      c.lineTo(e.x - 4, e.y - hh * 0.5);
      c.lineTo(e.x, e.y);
      c.stroke();
    }
  }
  drawRubble(c, x, y, r) {
    c.save();
    c.fillStyle = "#4a483d66";
    c.beginPath();
    c.ellipse(x, y + 4, r * 1.1, r * 0.45, 0, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 5; i++) {
      const ox = Math.cos(i * 2.1) * r * 0.7,
        oy = Math.sin(i * 2.1) * r * 0.3;
      c.fillStyle = i % 2 ? "#a69c7a" : "#c5b68c";
      this.round(c, x + ox - r * 0.18, y + oy - r * 0.2, r * 0.4, r * 0.3, 2);
      c.fill();
    }
    c.restore();
  }
  drawUnit(c, u, x, y, siege) {
    if (u.hp <= 0) return;
    const large = ["golem", "ballista", "sentinel"].includes(u.k),
      w = siege ? (large ? 48 : 34) : large ? 64 : 46,
      im = combatImage(CARDS[u.k].art, Math.max(16, w * this.worldToCss())),
      h = im.naturalWidth ? (w * im.naturalHeight) / im.naturalWidth : w * 1.2;
    const bob = Math.sin(u.walk) * 1.2;
    const color = u.team === 0 ? "#92e2f6" : "#f6a58d";
    c.save();
    c.fillStyle = u.team === 0 ? "#245b7b9c" : "#9c413d99";
    c.beginPath();
    c.ellipse(x, y + 2, w * 0.36, w * 0.15, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = siege ? 1.2 : 2;
    c.stroke();
    if (u.freeze > 0) {
      c.shadowColor = "#d2faff";
      c.shadowBlur = 14;
    }
    if (u.hit > 0) {
      c.globalAlpha = 0.75;
    }
    this.image(
      c,
      CARDS[u.k].art,
      x + (u.flash > 0 ? Math.sin(u.flash * 40) * 2 : 0),
      y + bob,
      w,
      h,
    );
    if (u.hp < u.maxHp)
      this.hpBar(c, x, y - h - 6, u.hp, u.maxHp, siege ? 28 : 38, u.team);
    else {
      this.circle(c, x, y - h - 4, siege ? 2 : 3, color);
    }
    c.restore();
  }
  drawShots(c, siege) {
    for (const s of this.shots) {
      const p = siege ? this.iso(s.x, s.y) : { x: s.x, y: s.y };
      this.circle(
        c,
        p.x,
        p.y - (siege ? 15 : 25),
        siege ? 3 : 5,
        s.team === 0 ? "#b6f4ff" : "#ffd2a2",
      );
      this.circle(
        c,
        p.x,
        p.y - (siege ? 15 : 25),
        siege ? 5 : 8,
        s.team === 0 ? "#8bd8ff44" : "#ffc46a44",
      );
    }
  }
  drawEffects(c, siege) {
    for (const e of this.effects) {
      const p = siege ? this.iso(e.x, e.y) : e,
        progress = 1 - e.t / e.max,
        r = siege ? e.r * 22 : e.r;
      c.save();
      c.globalAlpha = (1 - progress) * 0.8;
      const color =
        e.type === "heal"
          ? "#b8f794"
          : e.type === "frost"
            ? "#bceeff"
            : e.type === "spell"
              ? "#ffce7c"
              : e.type === "spawn"
                ? e.team === 0
                  ? "#a5edff"
                  : "#ffb399"
                : "#ffe29b";
      this.circle(c, p.x, p.y, r * (0.4 + progress * 0.7), color + "33", color);
      if (e.type === "spell" || e.type === "frost" || e.type === "heal")
        this.image(
          c,
          e.art || "frost",
          p.x,
          p.y + 10,
          r * 0.8,
          r * 0.95,
          1 - progress,
        );
      c.restore();
    }
  }
  drawCursor(c, siege) {
    if (this.selected === null || this.paused || this.over) return;
    const p = this.cursor;
    if (!p) return;
    if (siege) {
      const t = this.uniso(p.x, p.y);
      const ok =
        t.x >= -10 &&
        t.x < 32 &&
        t.y >= -10 &&
        t.y < 32 &&
        (t.x < 3 || t.x > 19 || t.y < 3 || t.y > 19);
      this.circle(c, p.x, p.y, 15, null, ok ? "#d2f2a0" : "#ff9886");
    } else {
      const card = CARDS[this.hand[this.selected]],
        ok =
          card.spell ||
          (p.y >= this.arenaMinY(p.x) &&
            (p.y >= 490 || Math.min(Math.abs(p.x - 150), Math.abs(p.x - 450)) <= 34));
      this.circle(
        c,
        p.x,
        p.y,
        card.spell ? card.radius : 25,
        ok ? "#e8f8ff17" : "#ff777733",
        ok ? "#e2f6ff" : "#ff9886",
      );
    }
  }
}
  function combatWarmupSpec(mode, opts = {}) {
    const critical = [];
    const deferred = [...S.deck.map((k) => ({ ref: cardArt(k), cssWidth: 56 }))];
    const foe = opts.foe || { lvl: 1 };
    const levelOf = (team, id) => arenaBuildingLevelBound(foe, team, id);
    if (mode === "arena") {
      critical.push({ ref: CA.arena, cssWidth: arenaCssW() });
      for (const team of [0, 1]) {
        for (const id of ["th", "tw1", "tw2"]) {
          critical.push({ ref: buildingArt(id, levelOf(team, id)), cssWidth: towerCssFor(arenaCssW()) });
        }
      }
      deferred.push({ ref: "ruin:watchtower", cssWidth: towerCssFor(arenaCssW()) }, { ref: "ruin:ruler-hall", cssWidth: towerCssFor(arenaCssW()) });
    } else {
      const scale = siegeScale();
      deferred.push({ ref: SIEGE_GENERIC_RUIN, cssWidth: 60 }, { ref: "art:tree", cssWidth: 41 * scale });
      for (const b of genOpp().base.filter((x) => BUILDING_ART[x.t])) {
        const lv = levelOf(1, b.id);
        const artW = siegeArtWidth(b.t, BT[b.t].s, lv);
        critical.push({ ref: buildingArt(b.id, lv), cssWidth: Math.max(16, artW * scale) });
        if (lv === BUILDING_ART[b.t].max) deferred.push({ ref: "ruin:" + SIEGE_RUINS[b.t], cssWidth: Math.max(16, artW * scale) });
      }
    }
    return { critical, deferred };
  }
  return { CombatSession, combatWarmupSpec };
}
