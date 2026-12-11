// Bootstrap: UI screens, input (swipes / double tap / keyboard), main loop, persistence.
import { World } from './world.js';
import { Game } from './game.js';
import { loadCharacters } from './characters.js';
import { loadPBR } from './pbr.js';
import { QUALITY, stepDown } from './quality.js';
import { GameAudio } from './audio.js';
import { api, telegramInit } from './api.js';
import { initAntiShot, setWatermark } from './antishot.js';
import { PIG_PRICE, DEBUG, SPEED } from './config.js';

const $ = (id) => document.getElementById(id);
const store = {
  get nick() { return localStorage.getItem('zr_nick') || ''; }, set nick(v) { localStorage.setItem('zr_nick', v); },
  get coins() { return +localStorage.getItem('zr_coins') || 0; }, set coins(v) { localStorage.setItem('zr_coins', v); },
  get pigs() { return +localStorage.getItem('zr_pigs') || 0; }, set pigs(v) { localStorage.setItem('zr_pigs', v); },
  get best() { return +localStorage.getItem('zr_best') || 0; }, set best(v) { localStorage.setItem('zr_best', v); },
};
const tgUser = telegramInit();
if (tgUser && !store.nick) store.nick = (tgUser.username || tgUser.firstName || '').slice(0, 16);

const screens = ['menu', 'over', 'board', 'help', 'shield', 'loading'];
function show(id) { for (const s of screens) $(s).classList.toggle('hidden', s !== id); }

const audio = new GameAudio();
let world, game;
let bannerTimer, bubbleState = null;

const ui = {
  banner(title, sub = '', ms = 1400) {
    const b = $('banner'); b.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    b.classList.remove('hidden'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
  },
  bubble(text, obj, ms) { const el = $('bubble'); el.textContent = text; el.classList.remove('hidden'); bubbleState = { obj, until: performance.now() + ms }; },
  setLocation(name) { $('hud-loc').textContent = name; },
  _lastD: -1, _lastC: -1,
  hud(g) {
    const d = Math.floor(g.dist); if (d !== this._lastD) { $('dist').textContent = d.toLocaleString('uk-UA'); this._lastD = d; }
    if (g.coinCount !== this._lastC) { $('hud-coins').textContent = g.coinCount; this._lastC = g.coinCount; }
    const pu = [];
    if (g.pigT > 0) pu.push(['🐖', g.pigT / 30]); if (g.eagleT > 0) pu.push(['🦅', g.eagleT / 5]); if (g.fogT > 0) pu.push(['🌫️', g.fogT / 6]);
    const html = pu.map(([i, k]) => `<div class="pu">${i}<span class="bar"><i style="width:${(k * 100).toFixed(0)}%"></i></span></div>`).join('');
    if (html !== this._pu) { $('powerups').innerHTML = html; this._pu = html; }
    const showPig = store.pigs > 0 && g.pigT <= 0;
    $('btn-pig').classList.toggle('hidden', !showPig); $('pig-count').textContent = store.pigs;
  },
  tryPig() {
    if (store.pigs <= 0) { this.banner('Немає свині', 'купи в меню', 900); return; }
    if (game.mountPig()) { store.pigs = store.pigs - 1; }
  },
  caught() { $('fade').style.opacity = '1'; setTimeout(() => $('caught-text').classList.remove('hidden'), 500); },
  async gameOver(g) {
    $('hud').classList.add('hidden');
    const dist = Math.floor(g.dist);
    store.coins = store.coins + g.coinCount;
    const testRun = !!(DEBUG.startDist || DEBUG.god || DEBUG.autoplay || DEBUG.timeScale !== 1);
    const newBest = !testRun && dist > store.best; if (newBest) store.best = dist;
    $('over-dist').textContent = dist.toLocaleString('uk-UA'); $('over-coins').textContent = g.coinCount; $('over-best').textContent = store.best.toLocaleString('uk-UA');
    $('over-msg').textContent = newBest ? 'Новий особистий рекорд!' : '';
    setTimeout(() => { show('over'); $('fade').style.opacity = '0'; $('caught-text').classList.add('hidden'); audio.menuMusic(); }, 300);
    if (testRun) { $('over-msg').textContent = 'Тестовий забіг — не зараховано'; return; }
    if (!g.runId || !store.nick) { $('over-msg').textContent += store.nick ? ' (офлайн — не надіслано)' : ' Введи нікнейм, щоб потрапити в рекорди.'; return; }
    try {
      const r = await api.submit({ runId: g.runId, nick: store.nick, distance: dist, coins: g.coinCount, durationMs: Math.round((g.runT + 3) * 1000) });
      $('over-msg').textContent = (newBest ? 'Новий рекорд! ' : '') + `Місце в таблиці: #${r.rank}`;
    } catch (e) { $('over-msg').textContent += ' Не вдалося надіслати рекорд.'; console.warn('submit failed', e); }
  },
};

function refreshMenu() {
  $('nick').value = store.nick; $('menu-coins').textContent = store.coins; $('menu-pigs').textContent = store.pigs;
  $('menu-best').textContent = store.best.toLocaleString('uk-UA'); $('pig-price').textContent = PIG_PRICE;
  $('btn-buy').disabled = store.coins < PIG_PRICE; $('btn-mute').textContent = audio.muted ? '🔇' : '🔊';
  setWatermark(`${store.nick || 'гість'} · Не встиг!`);
}

let starting = false;
async function play() {
  audio.unlock(); audio.stopMusic(0.8); starting = true; setTimeout(() => { starting = false; }, 4000); // menu loop fades out; the run track starts after the intro
  const nick = $('nick').value.trim().slice(0, 16);
  if (nick && nick.length < 2) { $('menu-msg').textContent = 'Нікнейм: від 2 до 16 символів'; return; }
  store.nick = nick; setWatermark(`${nick || 'гість'} · Не встиг!`);
  $('menu-msg').textContent = '';
  let runId = null;
  try { runId = (await Promise.race([api.startRun(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3500))])).runId; } catch (e) { console.warn('offline run', e); }
  show(null); $('hud').classList.remove('hidden'); ui._lastC = -1;
  game.start(runId);
}

function pause() { if (game && (game.state === 'run' || game.state === 'intro')) { game.prevState = game.state; game.state = 'paused'; audio.suspend(); show('shield'); } }
function resume() { if (game.state === 'paused') { game.state = game.prevState; audio.resume(); show(null); } }

async function openBoard() {
  show('board'); const tb = $('board-rows'); tb.innerHTML = '<tr><td colspan="3">Завантаження…</td></tr>';
  try {
    const { rows } = await api.leaderboard(50);
    const me = store.nick.toLowerCase();
    tb.innerHTML = rows.length ? '' : '<tr><td colspan="3">Поки що порожньо — будь першим!</td></tr>';
    rows.forEach((r, i) => { const tr = document.createElement('tr'); if (r.nick.toLowerCase() === me) tr.className = 'me';
      const medal = ['🥇', '🥈', '🥉'][i] || (i + 1);
      tr.innerHTML = `<td>${medal}</td><td></td><td>${r.distance.toLocaleString('uk-UA')} м</td>`; tr.children[1].textContent = r.nick; tb.appendChild(tr); });
  } catch { tb.innerHTML = '<tr><td colspan="3">Сервер рекордів недоступний</td></tr>'; }
}

// first tap/click anywhere unlocks audio (iOS needs a real gesture) and starts the quiet menu loop
function menuMusicOnGesture() {
  const go = (e) => { audio.unlock(); if (e.target && e.target.closest && e.target.closest('#btn-play,#btn-again')) return;
    if (game && !starting && (game.state === 'menu' || game.state === 'over')) audio.menuMusic(); };
  for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, go, { passive: true });
}
function bindUI() {
  menuMusicOnGesture();
  $('btn-play').onclick = play; $('btn-again').onclick = () => { show('menu'); refreshMenu(); play(); };
  $('btn-over-menu').onclick = () => { game.state = 'menu'; game.resetIdle(); show('menu'); refreshMenu(); };
  $('btn-board').onclick = openBoard; $('btn-over-board').onclick = openBoard;
  $('btn-board-close').onclick = () => { show(game.state === 'over' ? 'over' : 'menu'); refreshMenu(); };
  $('btn-help').onclick = () => show('help'); $('btn-help-close').onclick = () => show('menu');
  $('btn-mute').onclick = () => { audio.unlock(); audio.setMuted(!audio.muted); refreshMenu(); };
  $('btn-buy').onclick = () => { audio.unlock(); if (store.coins >= PIG_PRICE) { store.coins = store.coins - PIG_PRICE; store.pigs = store.pigs + 1; audio.sfx('oink'); $('menu-msg').textContent = 'Свиню куплено! Подвійний тап під час забігу.'; } refreshMenu(); };
  $('nick').addEventListener('change', () => { const v = $('nick').value.trim().slice(0, 16); store.nick = v; refreshMenu(); });
  $('btn-pause').addEventListener('touchstart', e => { e.stopPropagation(); }, { passive: true });
  $('btn-pause').onclick = (e) => { e.stopPropagation(); pause(); };
  $('btn-pig').addEventListener('touchstart', e => { e.stopPropagation(); e.preventDefault(); ui.tryPig(); }, { passive: false });
  $('btn-pig').onclick = (e) => { e.stopPropagation(); ui.tryPig(); };
  $('shield').addEventListener('click', () => { audio.unlock(); resume(); });
}

function bindInput() {
  const app = $('app'); let sx = 0, sy = 0, st = 0, swiped = false, lastTap = 0;
  const playing = () => game && game.state === 'run';
  app.addEventListener('touchstart', e => {
    audio.unlock();
    if (!playing() && game.state !== 'intro') return;
    const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; st = performance.now(); swiped = false;
    if (e.target === $('game') || e.target === app) e.preventDefault();
  }, { passive: false });
  app.addEventListener('touchmove', e => {
    if (!playing()) return; e.preventDefault();
    if (swiped) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 26) { swiped = true; game.input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); }
  }, { passive: false });
  app.addEventListener('touchend', e => {
    if (!playing()) return;
    if (!swiped && performance.now() - st < 250) { const now = performance.now(); if (now - lastTap < 320) { game.input('pig'); lastTap = 0; } else lastTap = now; }
  }, { passive: false });
  // desktop testing: mouse drag + double click + keyboard
  let mdown = null;
  app.addEventListener('mousedown', e => { if (playing()) mdown = { x: e.clientX, y: e.clientY }; });
  app.addEventListener('mouseup', e => { if (!mdown || !playing()) return; const dx = e.clientX - mdown.x, dy = e.clientY - mdown.y; mdown = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 30) game.input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); });
  app.addEventListener('dblclick', () => { if (playing()) game.input('pig'); });
  window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement) { if (e.key === 'Enter' && game.state === 'menu') play(); return; }
    const map = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ' ': 'up', ArrowDown: 'down', s: 'down', p: 'pig', Shift: 'pig' };
    if (map[e.key]) { e.preventDefault(); game.input(map[e.key]); }
    if (e.key === 'Escape') game.state === 'paused' ? resume() : pause();
  });
  // iOS: block pinch / double-tap zoom
  document.addEventListener('gesturestart', e => e.preventDefault());
  let lastEnd = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - lastEnd < 300 && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLButtonElement)) e.preventDefault(); lastEnd = n; }, { passive: false });
}

// Subtle wind streaks at high speed (low-res 2D overlay).
const SL = { cv: null, g: null, w: 0, h: 0, lines: [] };
function speedLines(k) {
  if (!SL.cv) { SL.cv = $('speedlines'); SL.g = SL.cv.getContext('2d'); }
  const w = Math.round(innerWidth * 0.75), h = Math.round(innerHeight * 0.75);
  if (SL.w !== w || SL.h !== h) { SL.cv.width = SL.w = w; SL.cv.height = SL.h = h; }
  const g = SL.g;
  if (k <= 0.01) { if (SL.dirty) { g.clearRect(0, 0, w, h); SL.dirty = false; } return; }
  g.clearRect(0, 0, w, h); SL.dirty = true;
  const cx = w / 2, cy = h * 0.5, R = Math.hypot(w, h) * 0.6, n = Math.round(8 + 22 * k);
  g.fillStyle = `rgba(255,248,235,${0.12 + 0.2 * k})`;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, inner = R * (0.5 + Math.random() * 0.28 - k * 0.12), wid = 0.004 + Math.random() * 0.01;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    g.lineTo(cx + Math.cos(a - wid) * R, cy + Math.sin(a - wid) * R); g.lineTo(cx + Math.cos(a + wid) * R, cy + Math.sin(a + wid) * R); g.closePath(); g.fill();
  }
}

function loop() {
  let last = performance.now(), frames = 0, acc = 0, tuned = false;
  const tick = (now) => {
    requestAnimationFrame(tick);
    let dt = (now - last) / 1000; last = now; if (dt > 0.05) dt = 0.05; if (dt <= 0) return; dt *= DEBUG.timeScale;
    game.update(dt);
    if (bubbleState) {
      if (now > bubbleState.until || game.state !== 'run') { $('bubble').classList.add('hidden'); bubbleState = null; }
      else { const p = game.screenPos(bubbleState.obj.userData.bab || bubbleState.obj, 2.05); const el = $('bubble'); el.style.left = Math.max(90, Math.min(innerWidth - 90, p.x)) + 'px'; el.style.top = Math.max(120, p.y) + 'px'; }
    }
    world.render(game.state === 'run' ? Math.max(0, (game.speed - SPEED.v0) / (SPEED.vmax - SPEED.v0)) : 0);
    speedLines(game.speedLines());
    // adaptive quality: if the real (unscaled) frame rate stays under ~40 fps for 3 s while running, step one tier down
    const real = Math.min(0.1, (now - (tick.prev || now)) / 1000); tick.prev = now;
    if (game.state === 'run' && !DEBUG.noAdapt) { frames++; acc += real; if (acc >= 3) { const fps = frames / acc; frames = 0; acc = 0;
      if (fps < 40 && stepDown()) { world.applyQuality(); console.info('quality ->', QUALITY.name, fps.toFixed(1) + 'fps'); } } } else { frames = 0; acc = 0; }
  };
  requestAnimationFrame(tick);
}

async function boot() {
  try {
    world = new World($('game'));
  } catch (e) {
    $('loading').querySelector('h2').textContent = 'WebGL недоступний на цьому пристрої'; console.error(e); return;
  }
  // v6 loading bar: monotonic, % label, downloads run in parallel, last 8% = building/compiling the scene
  const bar = $('load-bar'), lbl = $('load-pct'), stage = $('load-stage'); let shown = 0;
  const pct = (k) => { k = Math.max(shown, Math.min(1, k)); shown = k; if (bar) bar.style.width = (3 + k * 97).toFixed(1) + '%'; if (lbl) lbl.textContent = Math.round(k * 100) + '%'; };
  const setStage = (t) => { if (stage) stage.textContent = t; };
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  try {
    let a = 0, b = 0, c = 0; const upd = () => pct((a * 0.62 + b * 0.08 + c * 0.22));
    const chars = loadCharacters((k) => { a = k; upd(); });
    await loadPBR((k) => { c = k; upd(); });
    setStage('Будуємо вокзал і гори…'); await frame();
    world.build();
    await Promise.all([chars, world.loadSky().then(() => { b = 1; upd(); })]);
    setStage('Готуємо шейдери…'); pct(0.94); await frame();
  } catch (e) {
    $('loading').querySelector('h2').textContent = 'Не вдалося завантажити гру. Онови сторінку.'; console.error(e); return;
  }
  game = new Game(world, audio, ui);
  window.__game = game; // debug/test handle
  world.renderer.compile(world.scene, world.camera); pct(1);
  bindUI(); bindInput(); refreshMenu();
  initAntiShot({ onHide: pause });
  addEventListener('resize', () => world.resize());
  if (window.visualViewport) visualViewport.addEventListener('resize', () => world.resize());
  show('menu'); loop();
  if (DEBUG.autoplay) setTimeout(play, 300);
}
boot();
