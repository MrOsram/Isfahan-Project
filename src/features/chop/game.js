import "./styles.css";
import { avifReady, hydrateStaticImages } from "../../shared/image.js";
import { initAutoUpdate, registerUpdateGuard } from "../../shared/updater.js";

// Resolve AVIF support in memory, then set srcset/sizes before src (no preload-scanner double fetch).
avifReady.then(() => hydrateStaticImages(document));

'use strict';
/* Game engine */
const GameEngine = (() => {
  const FURY_BREAKS_LOG = false, FREEZE_SHIELD = false;
  let e = null;
  function rand() {
    e.rng = (e.rng + 0x6D2B79F5) >>> 0;
    let t = e.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function fresh() {
    let branch = 0;
    if (rand() < .58) branch = rand() < .5 ? -1 : 1;
    if (e.segments.length > 0 && e.segments[e.segments.length - 1].branch !== 0) branch = 0;
    const r = rand();
    let hp = 1;
    if (r < .05) hp = 3; else if (r < .14) hp = 2;
    let power = '';
    if (rand() < .075) power = ['freeze', 'double', 'time', 'fury'][Math.floor(rand() * 4)];
    const s = { branch, hp, maxHp: hp };
    if (power) s.power = power;
    return s;
  }
  const safeUntil = () => (FREEZE_SHIELD && e.freezeUntil > e.furyUntil) ? e.freezeUntil : e.furyUntil;
  function end(reason) { e.playing = false; e.gameOver = true; e.reason = reason; if (e.time < 0) e.time = 0 }
  function say(msg, now) { e.message = msg; e.messageUntil = now + 900 }
  function advance(now) {
    if (now < e.lastTick) return;
    let decay = now - e.lastTick;
    if (e.lastTick < e.freezeUntil) decay = now <= e.freezeUntil ? 0 : now - e.freezeUntil;
    e.time -= decay; e.lastTick = now;
    if (e.time <= 0 && e.playing) end('زمانت تموم شد!');
  }
  function start(seed, elapsed) {
    e = { rng: seed >>> 0, score: 0, actions: 0, side: -1, combo: 1, time: 5200 - elapsed, maxTime: 6500, playing: true, gameOver: false,
      reason: '', message: '', segments: [], replay: [], lastInput: 0, lastHit: 0, lastTick: elapsed, doubleUntil: 0, freezeUntil: 0, furyUntil: 0, messageUntil: 0 };
    for (let i = 0; i < 12; i++) e.segments.push(fresh());
    e.segments[0].branch = 0; e.segments[1].branch = 0;
    if (e.time <= 0) end('زمانت تموم شد!');
    return snapshot();
  }
  function hit(side, now, automated) {
    if (!e.playing) return;
    if (side !== -1 && side !== 1) return;
    if (now < e.lastInput || (!automated && e.lastInput > 0 && now - e.lastInput < 25)) return;
    advance(now);
    if (!e.playing) return;
    e.lastInput = now; e.side = side; e.actions++;
    e.replay.push([side, now]);
    const seg = e.segments[0];
    if (seg.branch === side && now >= safeUntil()) { end('شاخه غافلگیرت کرد!'); return }
    if (FURY_BREAKS_LOG && now < e.furyUntil) seg.hp = 0; else seg.hp--;
    if (seg.hp <= 0) {
      const mult = now < e.doubleUntil ? 2 : 1;
      e.score += seg.maxHp * 10 * mult;
      if (e.lastHit > 0 && now - e.lastHit < 420) { if (e.combo < 9) e.combo++ } else e.combo = 1;
      e.lastHit = now;
      e.time = Math.min(e.maxTime, e.time + 145);
      switch (seg.power) {
        case 'freeze': e.freezeUntil = now + 3200; say('❄️ توقف زمان', now); break;
        case 'double': e.doubleUntil = now + 4500; say('×۲ امتیاز', now); break;
        case 'time': e.time = Math.min(e.maxTime, e.time + 2600); say('⏱ زمان اضافه', now); break;
        case 'fury': e.furyUntil = now + 1800; say('🔥 حالت خشم', now); break;
      }
      e.segments.shift(); e.segments.push(fresh());
      if (e.segments[0].branch === side && now >= safeUntil()) end('شاخه غافلگیرت کرد!');
    }
  }
  function tick(now) {
    if (!e.playing) return;
    advance(now);
    if (e.playing && now < e.furyUntil && now - e.lastHit >= 115) hit(e.side, now, true);
  }
  function snapshot() {
    let t = Math.round(e.time); if (t < 0) t = 0;
    return { score: e.score, actions: e.actions, side: e.side, time: t, maxTime: e.maxTime, combo: e.combo,
      segments: e.segments.map(s => ({ ...s })), replay: e.replay, playing: e.playing, gameOver: e.gameOver, reason: e.reason,
      message: e.lastTick >= e.messageUntil ? '' : e.message, messageUntil: e.messageUntil, lastInput: e.lastInput,
      furyUntil: e.furyUntil, doubleUntil: e.doubleUntil, freezeUntil: e.freezeUntil };
  }
  return {
    gameStart: (seed, elapsed) => start(seed, elapsed),
    gameHit: (side, now) => { if (e) hit(side, now, false); return snapshot() },
    gameTick: now => { if (e) tick(now); return snapshot() }
  };
})();
const { gameStart, gameHit, gameTick } = GameEngine;



const tg = window.Telegram?.WebApp;
try {
  tg?.ready();
  tg?.expand();
  tg?.disableVerticalSwipes?.();      // a fast tap/swipe must not minimise the Mini App mid-game
  tg?.setHeaderColor?.('#070c15');
  tg?.setBackgroundColor?.('#070c15');
} catch {}

const $ = s => document.querySelector(s);
const tapHint = $('#tapHint');
const boards = $('.boards'), stage = $('#gameStage'), karateMan = $('#karateMan'), karateKick = $('#karateKick');
const ui = {
  score: $('#score'), best: $('#best'), combo: $('#combo'), time: $('#timeBar'),
  start: $('#startCard'), over: $('#gameOver'), final: $('#finalScore'), rank: $('#rankText'),
  connection: $('#connectionState'), startError: $('#startError')
};
const FA_FMT = new Intl.NumberFormat('fa-IR');
const faCache = new Map();
const fa = n => { n = Number(n); let v = faCache.get(n); if (v === undefined) { v = FA_FMT.format(n); if (faCache.size > 500) faCache.clear(); faCache.set(n, v) } return v };

/* Day / night follows the clock of the player's own phone (local time, local time zone). */
const DAY_FROM = 6, NIGHT_FROM = 18;            // 06:00–17:59 = day, otherwise night
function applyDayNight() {
  const h = new Date().getHours();
  const t = h >= DAY_FROM && h < NIGHT_FROM ? 'day' : 'night';
  if (document.body.dataset.time !== t) document.body.dataset.time = t;
}
applyDayNight();
setInterval(applyDayNight, 20000);

/* localStorage can throw (private mode / blocked storage) — never let that kill the script */
const store = {
  get(k, d = '') { try { return localStorage.getItem(k) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem(k, v) } catch {} }
};

let state = null, raf = 0, sessionStartedPerf = 0, renderedKey = '';
let soundEnabled = store.get('chopSound') !== 'off', audioCtx = null;
let profile = null;
let leaderboardSeq = 0;
let newBestFlag = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));


let bestMem = null;
const bestLocal = () => bestMem ??= (Number(store.get('chopBest', 0)) || 0);
const setBestLocal = v => { bestMem = v; store.set('chopBest', v) };
const engineNow = () => Math.max(0, Math.round(performance.now() - sessionStartedPerf));
/* Taps are stamped with the moment the finger/key actually landed (event.timeStamp), not the moment the handler got to run,
   so a busy frame no longer shifts the hit later. Never earlier than the newest time already given to the engine. */
let lastEngineT = 0;
function tapTime(ev) {
  const n = performance.now(), t = ev?.timeStamp;
  return Number.isFinite(t) && t > n - 250 && t <= n ? t : n;     // only trust plausible values (some old WebViews use epoch ms)
}
/* Telegram-native dialogs when available (window.confirm/alert are unreliable inside Mini Apps) */
const tgAtLeast = v => { try { return !!tg?.isVersionAtLeast?.(v) } catch { return false } };
/* Full-screen Mini App from the first screen on (Bot API 8.0+); older clients keep the expanded sheet set up above. */
const goFullscreen = () => { try { if (tg?.initData && tg.requestFullscreen && tgAtLeast('8.0') && !tg.isFullscreen) tg.requestFullscreen() } catch {} };
goFullscreen();
function ask(message) {
  return new Promise(resolve => {
    if (tg?.showConfirm && tgAtLeast('6.2')) { try { tg.showConfirm(message, resolve); return } catch {} }
    resolve(confirm(message));
  });
}
function notify(message) {
  if (tg?.showAlert && tgAtLeast('6.2')) { try { tg.showAlert(message); return } catch {} }
  alert(message);
}
const openLink = url => (tg?.openTelegramLink ? tg.openTelegramLink(url) : window.open(url, '_blank'));
const haptic = (kind, type) => { try { tg?.HapticFeedback?.[kind]?.(type) } catch {} };

function setConnection(text, mode = '') { ui.connection.textContent = text; ui.connection.className = mode }

function enterGameMode() {
  document.body.classList.add('game-active');
  try {
    tg?.BackButton?.show();
    goFullscreen();
  } catch {}
}
function exitGameMode() {
  document.body.classList.remove('game-active');
  try {
    tg?.BackButton?.hide();
  } catch {}
}
tg?.BackButton?.onClick(async () => {
  if (!inputLive()) return;
  if (await ask('می‌خوای این دور رو تموم کنی؟ نتیجه و جایزه بر اساس امتیازی که تا الان گرفتی حساب می‌شه.') && inputLive()) finish('بازی متوقف شد');
});

function tone(freq = 220, duration = .05, type = 'sine', volume = .035) {
  if (!soundEnabled) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(t + duration);
  } catch {}
}



function setStartError(msg) { ui.startError.textContent = msg }
function newSeed() { try { return crypto.getRandomValues(new Uint32Array(1))[0] || 1 } catch { return (Math.random() * 4294967296) >>> 0 || 1 } }

/* ---------- start screen → countdown → round ----------
   The lobby is the resting state: no engine, no requestAnimationFrame, so the timer cannot move and nothing is
   posted to the parent (a round still only reports itself through finish()). A round begins from startRound(). */
const countdownEl = $('#countdown'), countNum = $('#countNum'), startBtn = $('#startBtn');
const gameScene = stage.querySelector('.game-scene'), fxEls = () => stage.querySelectorAll('.fx');
/* One screen at a time. A round may only be started from the lobby — never straight off the result card, and never
   twice from one gesture — which is why the screen (and not a loose "is the card hidden?" check) gates startRound(). */
const SCREEN = { LOBBY: 'lobby', COUNTDOWN: 'countdown', ROUND: 'round', OVER: 'over' };
let screen = SCREEN.LOBBY, counting = false, countTimer = 0;
/* Player input is only live inside a round that has actually begun. The countdown seeds the engine
   (state.playing is already true so the tower stands behind 3→2→1), so state.playing alone cannot tell
   the countdown from live play — every input path must consult the screen, and hit() enforces this
   itself so no pathway can slip past the listeners. */
const inputLive = () => screen === SCREEN.ROUND && !counting && !!state?.playing;

function clearBoard() {                          // wipe round visuals without touching the engine
  renderedKey = ''; ending = false; stage.classList.remove('ko', 'fury', 'frozen'); effectsKey = ''; effectsEl.innerHTML = '';
  setPowerMessage('');
  lastScore = 0; lastCombo = 1; hudScore = hudBest = hudCombo = hudFrac = -1; hudLow = hudHot = null;
  karateMan.getAnimations().forEach(a => a.cancel()); karateKick.getAnimations().forEach(a => a.cancel());
  cancelAnimationFrame(raf); raf = 0;
  lastEngineT = 0;
  timerStarted = false;
  ui.over.classList.add('hidden');
  tapHint.classList.add('hidden');
}

function showLobby() {                           // fresh start screen; the engine is not created at all here
  counting = false; clearTimeout(countTimer);
  screen = SCREEN.LOBBY;
  state = null;
  clearBoard();
  document.body.classList.remove('game-active', 'counting');
  countdownEl.classList.add('hidden');
  ui.start.classList.remove('hidden', 'leaving');
  applyDayNight();
  updateHud(); renderScene();
}

function beginRound(seed) {                      // the only place a round starts: clock is anchored here
  screen = SCREEN.ROUND;
  timerStarted = true;
  sessionStartedPerf = performance.now();
  state = gameStart(seed, 0);
  lastEngineT = 0;
  ui.over.classList.add('hidden');
  applyDayNight();
  tapHint.classList.remove('hidden');
  enterGameMode();
  cancelAnimationFrame(raf);
  tone(440, .08, 'triangle');
  updateHud(); renderScene();
  raf = requestAnimationFrame(loop);
}

function startRound(origin) {
  /* The countdown answers an explicit request and nothing else: the lobby's Start button (or Enter/Space on the
     lobby), or the result card's own Retry button. A stray tap on the play area or on the HUD never reaches here. */
  if (counting) return;
  if (screen === SCREEN.ROUND) return;                       // a round is running
  if (screen === SCREEN.OVER && origin !== 'retry') return;  // result card: only its Retry button counts
  if (screen !== SCREEN.LOBBY && screen !== SCREEN.OVER) return;
  screen = SCREEN.COUNTDOWN;
  counting = true;
  const seed = newSeed();
  clearBoard();
  state = gameStart(seed, 0);                    // drawn once so the tower is already standing behind the countdown;
  updateHud(); renderScene();                    // it is never ticked, so no time is consumed
  gameScene.classList.add('reveal');             // played once, on the first countdown of the session
  enterGameMode();
  document.body.classList.add('counting');
  tone(520, .06, 'triangle');
  ui.start.classList.add('leaving');
  setTimeout(() => ui.start.classList.add('hidden'), REDUCED_MOTION ? 0 : 260);
  countdownEl.classList.remove('hidden');
  const steps = [3, 2, 1];
  const step = () => {
    const n = steps.shift();
    if (n === undefined) {
      countdownEl.classList.add('hidden');
      document.body.classList.remove('counting');
      counting = false;
      countTimer = 0;
      gameScene.classList.remove('reveal'); fxEls().forEach(n => n.remove());
      beginRound(seed);                          // same seed → the tower does not jump when play starts
      return;
    }
    countNum.textContent = fa(n);
    countNum.classList.remove('tick'); void countNum.offsetWidth; countNum.classList.add('tick');
    tone(660, .05, 'sine', .03);
    countTimer = setTimeout(step, REDUCED_MOTION ? 420 : 620);
  };
  step();
}

/* ---------- feedback effects (purely visual; the engine/server never see them) ---------- */
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
let ending = false;
const CHIP_COLORS = ['#c9823c', '#9d5c27', '#e1a05a', '#7e3d00'];
const sceneEl = stage.querySelector('.game-scene');
function fxNode(cls, css) {
  const n = document.createElement('i'); n.className = 'fx ' + cls;
  Object.assign(n.style, css); sceneEl.appendChild(n); return n;
}
function relRect(el) {                          // rect relative to the scene
  const a = el.getBoundingClientRect(), b = sceneEl.getBoundingClientRect();
  return { left: a.left - b.left, top: a.top - b.top, width: a.width, height: a.height };
}
function chips(side, y, n = 7, tree = relRect(boards)) {
  const x = side < 0 ? tree.left : tree.left + tree.width;   // the trunk face the player hits
  for (let i = 0; i < n; i++) {
    const c = fxNode('chip', { left: x + 'px', top: y + 'px', background: CHIP_COLORS[i % CHIP_COLORS.length] });
    const dx = side * (10 + Math.random() * 46), up = 14 + Math.random() * 38, r = (Math.random() - .5) * 540;
    c.animate([
      { transform: 'translate(0,0) rotate(0)', opacity: 1 },
      { transform: `translate(${dx * .6}px,${-up}px) rotate(${r / 2}deg)`, opacity: 1, offset: .45 },
      { transform: `translate(${dx}px,${up * 1.2}px) rotate(${r}deg)`, opacity: 0 }
    ], { duration: 360 + Math.random() * 160, easing: 'ease-out' }).onfinish = () => c.remove();
  }
}
function flyLog(seg, side, r = relRect(seg)) {   // the chopped segment is knocked off, away from the player
  const L = seg.cloneNode(true);
  L.className += ' fx log';
  Object.assign(L.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', position: 'absolute' });
  sceneEl.appendChild(L);
  L.animate([
    { transform: 'translate(0,0) rotate(0)', opacity: 1 },
    { transform: `translate(${-side * 150}px,-70px) rotate(${-side * 200}deg)`, opacity: 0 }
  ], { duration: 420, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => L.remove();
}
function dropTower(h) {                         // everything above the chopped segment falls one step
  const seg = h || boards.firstElementChild?.getBoundingClientRect().height || 56;
  boards.querySelectorAll('.board').forEach(b => b.animate(
    [{ transform: `translateY(${-seg}px)` }, { transform: 'translateY(0)' }], { duration: 90, easing: 'cubic-bezier(.3,0,.6,1)' }));
}
function wobbleTower(side) {                    // multi-hit block: it takes the blow but stays
  boards.animate([
    { transform: 'translateX(-50%)' }, { transform: `translateX(calc(-50% + ${-side * 5}px))` }, { transform: 'translateX(-50%)' }
  ], { duration: 110, easing: 'ease-out' });
}
function hitEffects(prev, next) {
  if (REDUCED_MOTION) return;
  const side = next.side || prev.side || -1;
  if (next.gameOver && /شاخه/.test(next.reason || '')) return;       // handled by the KO sequence
  const seg0 = boards.firstElementChild;
  const sr = seg0 ? relRect(seg0) : null, tr = relRect(boards);   // measure everything first, then touch the DOM (no forced reflow per tap)
  chips(side, sr ? sr.top + sr.height * .45 : 0, 7, tr);
  if (next.score > prev.score) { if (seg0) flyLog(seg0, side, sr); requestAnimationFrame(() => dropTower(sr?.height)); }
  else wobbleTower(side);
}
function koSequence(side) {                     // the player is hit by the branch: flash, knock back, impact burst
  stage.classList.add('ko');
  const el = karateKick.classList.contains('hidden') ? karateMan : karateKick;
  const flip = side > 0 ? 'scaleX(-1) ' : '';
  const seg0 = boards.firstElementChild;
  if (!REDUCED_MOTION) {
    el.animate([
      { transform: flip + 'translate(0,0) rotate(0)', filter: 'brightness(2.2) sepia(1) saturate(6) hue-rotate(-35deg)', offset: 0 },
      { transform: flip + 'translate(-14px,-26px) rotate(-10deg)', filter: 'brightness(1.4) sepia(1) saturate(5) hue-rotate(-35deg)', offset: .25 },
      { transform: flip + 'translate(-70px,40px) rotate(-85deg)', filter: 'none', opacity: .0, offset: 1 }
    ], { duration: 700, easing: 'ease-in', fill: 'forwards' });
    if (seg0) {
      const r = relRect(seg0), tree = relRect(boards);
      const n = fxNode('impact', { left: (side < 0 ? tree.left - 6 : tree.left + tree.width + 6) + 'px', top: (r.top + r.height * .4) + 'px' });
      n.textContent = '💥';
      n.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 1, offset: .4 },
        { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 600, easing: 'ease-out' }).onfinish = () => n.remove();
    }
  }
}
function commit(next) {                         // single entry point for engine snapshots during play
  const prev = state; state = next;
  if (prev && next.actions > prev.actions) hitEffects(prev, next);
  if (prev && next.playing) timerStarted = true; // real play has begun (see updateHud)
}

function hit(side, ev) {
  if (!inputLive()) return;                    // countdown/lobby/result card: no gameplay action may enter the engine
  tapHint.classList.add('hidden');
  const before = state.actions, t = Math.max(lastEngineT, Math.round(tapTime(ev) - sessionStartedPerf));
  lastEngineT = t;
  commit(gameHit(side, t));
  if (state.actions > before) {                // a tap the engine rejected (too fast / after game over) gives no sound or vibration
    tone(165, .035, 'square', .025);
    haptic('impactOccurred', 'light');
  }
  updateHud(); renderScene();
  if (state.gameOver) finish(state.reason);
}

function finish(reason) {
  if (!state || ending || !ui.over.classList.contains('hidden')) return;
  const branchDeath = /شاخه/.test(reason || '');
  screen = SCREEN.OVER;                          // engine loop stops here; only Retry may leave this screen
  counting = false; clearTimeout(countTimer); countTimer = 0;
  state.playing = false;
  tapHint.classList.add('hidden');
  cancelAnimationFrame(raf); raf = 0;
  tone(90, .35, 'sawtooth', .045);
  haptic('notificationOccurred', 'error');
  const prevBest = Math.max(bestLocal(), profile?.score || 0);
  newBestFlag = (state.score || 0) > prevBest;
  setBestLocal(Math.max(bestLocal(), state.score || 0));
  resultCard({ chips: false, badge: false, retry: false, text: '' });
  updateHud();
  saveLocal();
  const showResult = () => {
    stage.classList.remove('ko', 'fury', 'frozen'); effectsEl.innerHTML = ''; effectsKey = '';
    setPowerMessage('');
    exitGameMode();
    ui.final.textContent = fa(state.score || 0);
    $('#endTitle').textContent = reason || 'پایان بازی';
    ui.over.classList.remove('hidden');
    ending = false;
    try { parent !== window && parent.postMessage({ chop: 'over', score: state.score || 0 }, location.protocol === 'file:' ? '*' : location.origin) } catch {}
  };
  if (!branchDeath) return showResult();
  ending = true;
  koSequence(state.side);
  stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake');
  setTimeout(() => stage.classList.remove('shake'), 400);
  setTimeout(showResult, REDUCED_MOTION ? 150 : 750);
}

let lastCombo = 1, lastScore = 0;
function pop(el) { if (REDUCED_MOTION) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop') }
let hudScore = -1, hudBest = -1, hudCombo = -1, hudFrac = -1, hudLow = null, hudHot = null;
let timerStarted = false;                       // false = the bar shows the full round length that is about to start
function updateHud() {
  const sc = state?.score || 0, cb = state?.combo || 1;
  if (sc > lastScore) pop(ui.score.parentElement);
  if (cb > lastCombo && cb > 1) pop(ui.combo.parentElement);
  lastScore = sc; lastCombo = cb;
  const hot = cb >= 4;
  if (hot !== hudHot) { hudHot = hot; ui.combo.parentElement.classList.toggle('hot', hot) }
  if (sc !== hudScore) { hudScore = sc; ui.score.textContent = fa(sc) }
  const best = Math.max(bestLocal(), profile?.score || 0, sc);
  if (best !== hudBest) { hudBest = best; ui.best.textContent = fa(best) }
  if (cb !== hudCombo) { hudCombo = cb; ui.combo.textContent = '×' + fa(cb) }
  if (!timerStarted && !state?.playing) {       // lobby / countdown: draw the full bar, not an empty one
    if (hudFrac !== 1) { hudFrac = 1; ui.time.style.transform = 'scaleX(1)' }
    if (hudLow !== false) { hudLow = false; ui.time.parentElement.classList.remove('low') }
    return;
  }
  const frac = Math.min(1, Math.max(0, (state?.time || 0) / (state?.maxTime || 1)));
  if (Math.abs(frac - hudFrac) > .002 || frac === 0 || frac === 1) { hudFrac = frac; ui.time.style.transform = `scaleX(${frac})` }
  const low = !!state?.playing && frac < .22;
  if (low !== hudLow) { hudLow = low; ui.time.parentElement.classList.toggle('low', low) }
}

const POWER_ICON = { freeze: '❄️', double: '×۲', time: '⏱', fury: '🔥' };
const EFFECTS = [['fury', '🔥', 'خشم', 'furyUntil', 1800], ['double', '×۲', 'امتیاز', 'doubleUntil', 4500], ['freeze', '❄️', 'توقف', 'freezeUntil', 3200]];
const effectsEl = $('#effects'), powerMessageEl = $('#powerMessage');
let effectsKey = '';
/* The transient power message (engine `say()` → snapshot.message) is written into its own node inside the power column
   instead of being appended loose under the stage, where it used to sit on top of the chip row. The engine's message
   timing is untouched: this only decides where the text is painted. */
function setPowerMessage(text) {
  if (powerMessageEl.textContent === text) return;
  powerMessageEl.textContent = text;
  powerMessageEl.classList.toggle('on', !!text);
}
function renderEffects(et) {                    // active power-ups: a chip with a draining bar, plus a fire aura during Fury
  const active = state?.playing ? EFFECTS.filter(e => (state[e[3]] || 0) > et) : [];
  stage.classList.toggle('fury', active.some(e => e[0] === 'fury'));
  stage.classList.toggle('frozen', active.some(e => e[0] === 'freeze'));
  const key = active.map(e => e[0]).join();
  if (key !== effectsKey) {
    effectsKey = key;
    effectsEl.innerHTML = active.map(e => `<span class="fx-chip ${e[0]}"><b>${e[1]}</b>${e[2]}<i></i></span>`).join('');
  }
  active.forEach((e, i) => {
    const bar = effectsEl.children[i]?.lastElementChild;
    if (bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, (state[e[3]] - et) / e[4]))})`;
  });
}

function renderScene() {
  if (!state) { boards.innerHTML = ''; renderedKey = ''; return }
  const et = engineNow();                       // ALL engine timestamps (lastInput, messageUntil) use this clock
  const segs = state.segments.slice(0, 12);
  const key = segs.map(x => `${x.branch}:${x.hp}:${x.maxHp}:${x.power || ''}`).join('|');
  if (key !== renderedKey) {                    // rebuild the tower only when it actually changed
    renderedKey = key;
    boards.innerHTML = segs.map(s => {
      const side = s.branch < 0 ? 'left' : s.branch > 0 ? 'right' : 'none';
      const hp = s.maxHp > 1 ? `<span class="block-label">×${fa(s.hp)}</span>` : '';
      const power = s.power ? `<span class="power">${POWER_ICON[s.power] || ''}</span>` : '';
      return `<div class="board ${side}"><i class="ring"></i>${hp}${power}</div>`;
    }).join('');
  }
  const right = state.side > 0;
  const kicking = state.playing && state.actions > 0 && et - (state.lastInput || 0) < 105;
  karateMan.classList.toggle('right', right); karateKick.classList.toggle('right', right);
  karateMan.classList.toggle('hidden', kicking); karateKick.classList.toggle('hidden', !kicking);
  karateKick.classList.toggle('kick', kicking);
  renderEffects(et);
  setPowerMessage(state.message && state.messageUntil > et ? state.message : '');
}

function loop() {
  if (!state?.playing) return;
  lastEngineT = Math.max(lastEngineT, engineNow());
  commit(gameTick(lastEngineT));
  updateHud(); renderScene();
  if (state.gameOver) return finish(state.reason);
  raf = requestAnimationFrame(loop);
}



function resultCard({ chips, badge, retry, text }) {
  if (chips !== undefined) $('#rankChips').classList.toggle('hidden', !chips);
  if (badge !== undefined) $('#newBest').classList.toggle('hidden', !badge);
  if (text !== undefined) ui.rank.textContent = text;
}


/* ---------- local scores (this device only) ---------- */
function loadScores() { try { const a = JSON.parse(store.get('gameScores', '[]')); return Array.isArray(a) ? a : [] } catch { return [] } }
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() };
function saveLocal() {
  const sc = state?.score || 0, now = Date.now();
  const all = loadScores();
  const today = all.filter(x => dayKey(x.t) === dayKey(now));
  const rankIn = list => 1 + list.filter(x => x.s > sc).length;
  if (sc > 0) { all.push({ s: sc, t: now }); all.sort((x, y) => y.s - x.s || x.t - y.t); store.set('gameScores', JSON.stringify(all.slice(0, 200))) }
  $('#dailyRank').textContent = sc > 0 ? fa(rankIn(today)) : '-';
  $('#allRank').textContent = sc > 0 ? fa(rankIn(loadScores().length > 0 ? all.filter(x => !(x.s === sc && x.t === now)) : [])) : '-';
  resultCard({ chips: sc > 0, badge: newBestFlag && sc > 0, text: '' });
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c])) }


/* The result card's only way out is its own Retry button, which goes straight back into a countdown. */
$('#retryBtn').onclick = () => startRound('retry');
startBtn.onclick = () => startRound();

/* Taps are taken from `click`, i.e. a complete press-and-release, so a gesture that turns into a scroll or a swipe
   never fires a hit; the stage handler only taps while a round is actually running. */
stage.addEventListener('click', e => {
  if (!e.isTrusted || !inputLive()) return;
  if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('button, a, dialog')) return;
  const r = stage.getBoundingClientRect();
  hit(e.clientX - r.left < r.width / 2 ? -1 : 1, e);
});
addEventListener('keydown', e => {
  if (!e.isTrusted || e.repeat || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if ((k === 'enter' || k === ' ') && !counting && screen === SCREEN.LOBBY) {   // keyboard start belongs to the lobby
    e.preventDefault(); startRound();
    return;
  }
  if (!inputLive()) return;
  if (k === 'arrowleft' || k === 'a') hit(-1, e);
  if (k === 'arrowright' || k === 'd') hit(1, e);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (inputLive()) finish('بازی متوقف شد') }
  else applyDayNight();
});
// Inside the app iframe, defer reload to the parent (parent waits until .chop-ov closes).
registerUpdateGuard('chop-playing', () => window.parent !== window || !!state?.playing || !!ending || counting || !!document.querySelector('dialog[open]'));
initAutoUpdate({ page: 'chop' });
document.getElementById('splash')?.remove();
showLobby();
