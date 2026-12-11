'use strict';
// «Пригода» — hybrid adventure mode: ~25–30 s driving segment → stop point (gate) → Hutsul gets out → Mario-style
// on-foot platforming segment (ledges, ladders, moving platforms, crates, mushrooms, enemies) → boss → back in the car.
// The driving part reuses the untouched classic physics (HC.Physics); this file only adds cutscene control on top of it.
(function (HC) {
  const DT = HC.DT;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  // ---- on-foot tuning ----
  const RUN = 6.4, ACC_G = 38, ACC_A = 24, DEC_G = 34, DEC_ICE = 9, CUT_DUMMY = 0;
  let GRAV = 32, JUMP_V = 12.6, FALL_MAX = 20; const CUT = 0.45, COYOTE = 0.1, BUFFER = 0.13;
  const SMALL = { w: 0.62, h: 1.45 }, BIG = { w: 0.72, h: 1.8 };
  const WARN = 1.3; // molfar lightning / meteor telegraph (was 0.9)
  const BOSS_DUR = 13; // arena fight length (was 16)
  // gate arrival: coast, then soft ramped braking (m/s², m/s³)
  const ARRIVE_COAST = 1.0, ARRIVE_DEC = 3.0, ARRIVE_DEC_MAX = 3.5, ARRIVE_JERK = 4;
  // distance before the stop point where the arrival cutscene starts: 1 s coast + braking distance + margin (≥ 35 m)
  HC.arriveDist = (vx) => { const v = Math.max(0, vx); return Math.max(35, v * ARRIVE_COAST + v * v / (2 * ARRIVE_DEC) + 8 + v * 0.4); };

  HC.ADV = {
    boss: { polonyna: 'molfar', village: 'tck', winter: 'avalanche', quarry: 'excavator', moon: 'meteor' },
    bossName: { meteor: 'Метеоритний дощ', molfar: 'Мольфар', tck: 'Бус ТЦК', avalanche: 'Лавина', excavator: 'Скажений екскаватор' },
    bossWin: { meteor: 'Метеорити вщухли!', molfar: 'Мольфар відступив!', tck: 'Бус ТЦК застряг у багнюці!', avalanche: 'Утік від лавини!', excavator: 'Екскаватор зламався!' },
    enemy: { polonyna: 'ram', village: 'goose', winter: 'snowman', quarry: 'beetle', moon: 'beetle' },
    stop: { polonyna: 'Міст розвалився — далі пішки!', village: 'Шлагбаум! Ґазда йде пішки', winter: 'Дорогу замело — далі пішки!', quarry: 'Вибухові роботи — далі пішки!', moon: 'Кратер на дорозі — далі пішки!' },
    REWARD: 500, WARN: 1.3,
  };

  const ov = (a, b) => a.x - a.w / 2 < b.x + b.w - 1e-6 && a.x + a.w / 2 > b.x + 1e-6 && a.y < b.y + b.h - 1e-6 && a.y + a.h > b.y + 1e-6;
  // centred box (x = centre) vs centred box
  const ovC = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y < b.y + b.h && a.y + a.h > b.y;

  // ================= level generator =================
  function buildLevel(map, seg) {
    const R = HC.rnd(map.seed * 131 + seg * 977 + 7);
    const L = { solids: [], plats: [], ladders: [], crates: [], coins: [], items: [], enemies: [], hazards: [], decor: [], signs: [], cps: [], hints: [], deathY: -7, map, seg };
    let x = -14, gy = 0;
    const ground = (len, kind) => {
      const last = L.solids[L.solids.length - 1];
      if (last && last.kind === 'ground' && !kind && Math.abs(last.x + last.w - x) < 1e-6 && Math.abs(last.y + last.h - gy) < 1e-6) last.w += len;
      else L.solids.push({ x, y: gy - 14, w: len, h: 14, kind: kind || 'ground' });
      x += len;
    };
    const coinRow = (x0, y0, n, dx) => { for (let i = 0; i < n; i++) L.coins.push({ x: x0 + i * dx, y: y0, v: 5 }); };
    const coinArc = (x0, y0, n, dx, hh) => { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; L.coins.push({ x: x0 + i * dx, y: y0 + Math.sin(t * Math.PI) * hh, v: 5 }); } };
    const cp = () => L.cps.push({ x: x + 1.4, y: gy });
    const ekind = HC.ADV.enemy[map.id];
    const enemy = (x0, x1, y) => L.enemies.push({ kind: ekind, x: (x0 + x1) / 2, y, x0, x1, dir: R() < 0.5 ? -1 : 1, v: ekind === 'goose' ? 1.9 : ekind === 'snowman' ? 1.1 : 1.4, w: 0.68, h: ekind === 'beetle' ? 0.48 : 0.68, alive: true, sq: 0, ph: R() * 6, mode: 'patrol', mt: 0 });
    const descend = (hgt) => { const n = Math.max(1, Math.round(hgt / 1.05)); for (let i = 0; i < n; i++) { gy -= hgt / n; ground(1.7); } };
    const P = {
      start() { ground(14); cp(); ground(13); L.car = { x: 3.2, y: gy }; L.signs.push({ x: 10.5, y: gy, text: 'Пішки →' }); coinRow(7, gy + 0.9, 3, 1.1); },
      crates(item) {
        cp(); const x0 = x; ground(15);
        const cy = gy + 2.9; [['coin', 0], [item, 1], ['coin', 2]].forEach(([c, i]) => L.crates.push({ x: x0 + 4.5 + i, y: cy, w: 1, h: 1, crate: true, content: c, used: false, bump: 0 }));
        L.hints.push({ x: x0 + 1.5, key: 'crate', text: 'Вдар скриню головою знизу!' });
        coinArc(x0 + 9, gy + 1.4, 4, 1, 0.8); enemy(x0 + 10.5, x0 + 14, gy);
      },
      enemies() {
        cp(); const x0 = x; ground(17);
        enemy(x0 + 5.6, x0 + 8.4, gy); enemy(x0 + 11.6, x0 + 16, gy);
        L.hazards.push({ x: x0 + 9.2, y: gy, w: 0.62, h: 0.6, alive: true });
        coinArc(x0 + 7.9, gy + 2.1, 4, 0.9, 1.0);
        L.hints.push({ x: x0 + 1.5, key: 'stomp', text: 'Стрибай ворогам на голову!' });
        L.hints.push({ x: x0 + 6.5, key: 'amanita', text: 'Мухомор отруйний — перестрибни!' });
      },
      gap() { cp(); ground(3); const w = Math.min(3.7, 2.6 + R() * 0.7 + seg * 0.1); coinArc(x - 0.4, gy + 1.7, 4, (w + 0.8) / 3, 1.3); x += w; ground(5); },
      wall() {
        cp(); ground(4.5); L.hints.push({ x: x - 4, key: 'grab', text: 'Стрибни до краю — Ґазда вхопиться!' });
        gy += 3.2; ground(7); coinRow(x - 6, gy + 0.9, 5, 1.1); descend(3.2); ground(2);
      },
      ladder() {
        cp(); ground(3.2); const ph = 5.2;
        L.ladders.push({ x: x + 0.35, y: gy, w: 0.85, h: ph });
        L.solids.push({ x: x + 1.25, y: gy, w: 5.2, h: ph, kind: 'rock' });
        coinRow(x + 2.2, gy + ph + 0.9, 4, 1.05); L.coins.push({ x: x + 0.78, y: gy + 3.2, v: 25 });
        L.hints.push({ x: x - 2.5, key: 'ladder', text: '▲ — лізти драбиною' });
        ground(9.5);
      },
      floaters() {
        cp(); ground(3); const y1 = gy + 1.2;
        L.plats.push({ x: x + 1.0, y: y1, w: 2.4 });
        L.plats.push({ x: x + 4.6, y: gy + 2.0, w: 2.4, mv: true, ox: x + 4.6, oy: gy + 2.0, ax: 1.7, ay: 0, sp: 1.15, ph: 0, dx: 0, dy: 0 });
        L.plats.push({ x: x + 9.3, y: gy + 1.4, w: 2.4 });
        coinRow(x + 1.6, y1 + 1.0, 2, 1.2); coinRow(x + 5.2, gy + 3.0, 2, 1.2); coinRow(x + 9.9, gy + 2.4, 2, 1.2);
        x += 13; ground(4.5);
      },
      lift() {
        cp(); ground(3); const lo = gy + 0.7, hi = gy + 4.6;
        L.plats.push({ x: x + 0.2, y: lo, w: 2.3, mv: true, ox: x + 0.2, oy: (lo + hi) / 2, ax: 0, ay: (hi - lo) / 2, sp: 1.0, ph: -Math.PI / 2, dx: 0, dy: 0 });
        ground(2.7); gy += 4.2; ground(8); coinRow(x - 7, gy + 0.9, 6, 1.1); descend(4.2); ground(2);
      },
      stairs() {
        cp(); ground(2.5); for (let i = 0; i < 4; i++) { gy += 1; ground(1.6); }
        ground(3.5); L.hazards.push({ x: x - 1.8, y: gy, w: 0.62, h: 0.6, alive: true }); coinArc(x - 3.2, gy + 1.6, 3, 0.9, 0.9);
        for (let i = 0; i < 4; i++) { gy -= 1; ground(1.6); } ground(2.5);
      },
      arena(kind) {
        cp(); const x0 = x; ground(33);
        L.plats.push({ x: x0 + 7, y: gy + 2.4, w: 3 }, { x: x0 + 14.8, y: gy + 3.5, w: 3 }, { x: x0 + 22.5, y: gy + 2.4, w: 3 });
        L.arena = { x0, x1: x0 + 33, gy, kind, state: 'idle', t: 0, dur: BOSS_DUR, strikes: [], boulders: [], next: 1.6, wind: 0, cyc: 0 };
        L.items.push({ type: 'porcini', x: x0 + 1.6, y: gy, w: 0.7, h: 0.7, vx: 0, vy: 0, emerge: 1, alive: true, still: true }); // guaranteed mushroom before the boss
        L.barrier = { x: x0 + 32.4, y: gy, w: 0.6, h: 9, kind: 'barrier', on: true, fade: 1 };
        L.solids.push(L.barrier);
      },
      end() { cp(); ground(7); L.lever = { x: x, y: gy, pulled: false, t: 0 }; L.endX = x; ground(12); L.hut = { x: x - 5, y: gy }; },
    };
    const bk = HC.ADV.boss[map.id];
    P.start();
    P.crates(seg % 2 === 1 ? 'porcini' : 'banosh');
    if (seg === 1) ['enemies', 'wall', 'gap', 'ladder', 'floaters'].forEach(k => P[k]());
    else {
      const pool = ['enemies', 'gap', 'wall', 'ladder', 'floaters', 'lift', 'stairs'];
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      pool.slice(0, 5).forEach(k => P[k]());
    }
    if (bk === 'avalanche') { L.aval = { trigger: L.cps[2].x + 2, on: false, done: false, x: 0, t: 0 }; L.items.push({ type: 'porcini', x: L.cps[2].x + 0.6, y: L.cps[2].y, w: 0.7, h: 0.7, vx: 0, vy: 0, emerge: 1, alive: true, still: true }); }
    if (bk === 'molfar' || bk === 'excavator' || bk === 'meteor') P.arena(bk);
    P.end();
    L.len = x;
    // background decor along wide ground blocks
    let di = 0;
    for (const s of L.solids) {
      if (s.kind !== 'ground' || s.w < 4) continue;
      for (let dx = s.x + 2 + R() * 3; dx < s.x + s.w - 2; dx += 5 + R() * 8) {
        di++; const kinds = map.decor, k = kinds[Math.floor(R() * kinds.length)];
        if (L.arena && dx > L.arena.x0 - 1 && dx < L.arena.x1 + 8) continue;
        if (L.lever && Math.abs(dx - L.lever.x) < 3) continue;
        L.decor.push({ x: dx, y: s.y + s.h, k, s: 0.55 + R() * 0.25, flip: R() < 0.5 });
      }
    }
    return L;
  }
  HC.buildLevel = buildLevel;

  // ================= Adventure controller =================
  class Adventure {
    constructor(G) {
      this.G = G; this.phase = 'drive'; this.seg = 1; this.hearts = 3; this.bosses = 0; this.segsDone = 0;
      this.segT = 0; this.segLen = 25 + Math.random() * 3; this.gate = null; this.gates = []; this.van = null; this.vanDone = false;
      this.fade = null; this.walker = null; this.F = null; this.hintsSeen = {};
      this.bossKind = HC.ADV.boss[G.map.id];
      G.floats.push({ text: 'Пригода! Ділянка 1', screen: true, big: true, life: 1.8, col: '#ffd23a' });
    }
    get footActive() { return this.phase === 'foot'; }
    float(text, col, big) { this.G.floats.push({ text, screen: true, big: big !== false, life: 1.7, col: col || '#ffe27a' }); }
    wfloat(text, x, y, col) { this.G.floats.push({ text, x, y, life: 0.9, vy: 2.2, col: col || '#fff3b0' }); }
    addCoins(v) { this.G.runCoins += v; HC.save.coins += v; }
    reward(v, text) { this.G.bonus += v; HC.save.coins += v; this.G.audio.win(); this.float(text + ' +' + v, '#ffe27a'); }

    // real-time tick (both worlds): fade transitions
    tick(dtr) {
      const f = this.fade; if (!f) return;
      f.t += dtr;
      if (!f.fired && f.t >= f.dur) { f.fired = true; f.mid(); }
      if (f.t >= f.dur * 2 + 0.05) this.fade = null;
    }
    startFade(mid, cx, cy) { this.fade = { t: 0, dur: 0.45, fired: false, mid, cx, cy }; }
    irisAmount() { const f = this.fade; if (!f) return 0; return f.t < f.dur ? f.t / f.dur : Math.max(0, 1 - (f.t - f.dur) / f.dur); }

    // ---------------- driving-world logic (after classic stepRun) ----------------
    stepDrive(dt) {
      const G = this.G; if (G.state !== 'play' || G.dead) return;
      const ch = G.ph.chassis, p = ch.getPosition(), v = ch.getLinearVelocity();
      if (this.phase === 'drive') {
        this.segT += dt;
        if (this.bossKind === 'tck') this.stepVan(dt, p, v);
        if (!this.gate && this.segT >= this.segLen && !(this.van && this.van.on)) this.placeGate(p.x, v.x);
        if (this.gate && p.x > this.gate.x - 3.4 - HC.arriveDist(v.x)) {
          // coast first (no motor, no brake), then a soft ramped deceleration — never locked wheels (they flipped the car)
          this.phase = 'arrive'; this.arriveT = 0; this.stillT = 0; this.decel = 0; G.noCrash = true;
          G.ctrlOverride = { gas: false, brake: false };
          this.float(HC.ADV.stop[G.map.id], '#ffd0a0');
        }
      } else if (this.phase === 'arrive') {
        this.arriveT += dt;
        const T = G.terrain, stopX = this.gate.x - 3.4, rem = stopX - p.x;
        const grounded = G.ph.wheels.every(w => w.ground), steep = Math.abs(T.slope(p.x)) > 0.35;
        const ang = ch.getAngle(), rel = ang - Math.atan(T.slope(p.x));
        if (this.arriveT > ARRIVE_COAST && grounded && !steep && v.x > 0.05) {
          // target speed profile for a stop at stopX with ARRIVE_DEC, decel ramps up smoothly (no step)
          const want = Math.sqrt(2 * ARRIVE_DEC * Math.max(0, rem));
          const need = rem > 0.3 ? clamp((v.x * v.x - want * want) / (2 * rem) + 0.4, 0, ARRIVE_DEC_MAX) : ARRIVE_DEC_MAX;
          this.decel = Math.min(need, this.decel + ARRIVE_JERK * dt);
          if (v.x > want || rem < 0.3) {
            const nv = Math.max(0, v.x - this.decel * dt);
            ch.setLinearVelocity(planck.Vec2(nv, v.y));
            for (const w of G.ph.wheels) { const wv = w.b.getLinearVelocity(); w.b.setLinearVelocity(planck.Vec2(wv.x - (v.x - nv), wv.y)); w.b.setAngularVelocity(-(wv.x - (v.x - nv)) / w.r); }
          }
        } else this.decel = Math.max(0, this.decel - ARRIVE_JERK * dt);
        // anti nose-over: clamp pitch rate and tilt relative to the ground
        let av = ch.getAngularVelocity(); av = clamp(av, -1.2, 1.2);
        if ((rel < -0.4 && av < 0) || (rel > 0.5 && av > 0)) av *= 0.3;
        ch.setAngularVelocity(av);
        // parking brake only once practically stopped
        if (Math.abs(v.x) < 0.6 && grounded) G.ctrlOverride.hold = true;
        if (Math.abs(v.x) < 0.5 && Math.abs(v.y) < 0.8) this.stillT += dt; else this.stillT = 0;
        if (this.stillT > 0.35 || this.arriveT > 15) this.exitCar();
      } else if (this.phase === 'exit' || this.phase === 'board') this.stepWalker(dt);
      if (this.van) this.stepVanFx(dt);
    }
    placeGate(cx, vx) {
      const T = this.G.terrain; let best = null;
      for (let x = Math.ceil(cx + HC.arriveDist(vx) + 12); x < cx + HC.arriveDist(vx) + 200; x += 1) {
        let mx = 0; for (let k = -9; k <= 5; k += 1) mx = Math.max(mx, Math.abs(T.slope(x + k)));
        if (mx < 0.24) { best = x; break; }
        if (best === null || mx < best.m) best = { x, m: mx };
      }
      const gx = typeof best === 'number' ? best : best.x;
      this.gate = { x: gx, open: 0, kind: this.G.map.id }; this.gates.push(this.gate);
    }
    exitCar() {
      const G = this.G, c = G.car, v = G.vdef;
      this.phase = 'exit'; c.empty = true; G.ctrlOverride = { gas: false, brake: false, hold: true }; G.audio.engineStop(); G.audio.door();
      const ca = Math.cos(c.a), sa = Math.sin(c.a), hx = c.x + v.head.x * ca - (v.head.y - 0.9) * sa;
      this.walker = { x: hx, y: G.terrain.hs(hx), vy: 3.5, air: true, dir: 1, ph: 0, t: 0, target: this.gate.x - 0.6 };
    }
    stepWalker(dt) {
      const w = this.walker, T = this.G.terrain; if (!w) return;
      w.t += dt;
      if (w.air) { w.vy -= 22 * dt; w.y += w.vy * dt; const gy = T.hs(w.x); w.x += w.dir * 1.2 * dt; if (w.y <= gy && w.vy < 0) { w.y = gy; w.air = false; } }
      else {
        const d = w.target - w.x;
        if (Math.abs(d) > 0.08) { const sp = 4.2 * Math.sign(d); w.x += sp * dt; w.ph += Math.abs(sp) * dt * 2.6; w.dir = Math.sign(d); w.moving = true; }
        else w.moving = false;
        w.y = T.hs(w.x);
      }
      if (this.phase === 'exit' && !w.air && (Math.abs(w.target - w.x) < 1.4 || w.t > 1.8) && !this.fade) {
        const R = this.G.R; this.startFade(() => this.enterFoot(), R.sx(w.x), R.sy(w.y + 0.8));
      }
      if (this.phase === 'board') {
        this.gate.open = Math.min(1, this.gate.open + dt * 1.2);
        if (!w.air && Math.abs(w.target - w.x) < 0.1 && !w.hop) { w.hop = true; w.vy = 4; w.air = true; w.dir = -1; }
        if (w.hop && !w.air) w.done = true;
        if (w.hop && (w.vy < 0 && w.t > 0.2) && w.y < this.G.car.y + 0.4) w.done = true;
        if (w.done) this.resumeDrive();
      }
    }
    resumeDrive() {
      const G = this.G; this.walker = null; G.car.empty = false; G.ctrlOverride = null; G.noCrash = false;
      this.phase = 'drive'; this.segT = 0; this.segLen = 25 + Math.random() * 4; this.gate.open = 1; this.gate = null;
      this.seg++; this.vanDone = false; this.van = null;
      G.audio.engineStart(G.vdef.id); G.audio.door();
      this.float('Вперед! Ділянка ' + this.seg, '#b6ff7a');
    }

    // ---------------- ТЦК van chase (village boss, while driving) ----------------
    stepVan(dt, p, v) {
      const G = this.G, T = G.terrain;
      if (!this.van && !this.vanDone && this.segT > 4) {
        this.van = { on: true, x: p.x - 24, v: Math.max(7, v.x), t: 0, papers: [], next: 2.5, y: T.hs(p.x - 24) + 0.95, a: 0, wa: 0, avg: Math.max(6, v.x), gap: 20 };
        this.float('БОС: Бус ТЦК! Тікай 14 секунд!', '#ff8a6a'); G.audio.boss(); G.audio.siren(true);
      }
      const V = this.van; if (!V || !V.on) return;
      V.t += dt; V.avg = lerp(V.avg, Math.max(0, v.x), 1 - Math.exp(-dt / 2.5));
      const carRear = p.x - 1.7, front = V.x + 1.8; V.gap = carRear - front;
      const target = lerp(13, 3.2, Math.min(1, V.t / 11));
      V.v = clamp(V.avg + (V.gap - target) * 0.55, 6.5, 17);
      V.x += V.v * dt;
      V.next -= dt;
      if (V.next <= 0 && V.gap < 16) { V.next = 1.9 + Math.random() * 0.8; V.papers.push({ x: V.x + 0.6, y: V.y + 1.3, vx: V.v + 5 + Math.random() * 3, vy: 5.5 + Math.random() * 2, a: 0, life: 3, ground: false }); G.audio.whoosh(); }
      V.inv = Math.max(0, (V.inv || 0) - dt);
      if (V.gap < 0.25 && V.inv <= 0) { // caught: costs a heart, the van falls back; only the last heart ends the run
        this.hearts--; G.audio.hurt(); G.cam.shake = 0.4;
        if (this.hearts <= 0) { this.hearts = 0; G.dead = true; G.deadKind = 'caught'; G.deadReason = 'Бус ТЦК тебе наздогнав!'; G.audio.siren(false); G.audio.crash(); G.cam.shake = 0.5; V.on = false; V.caught = true; return; }
        V.x -= 14; V.inv = 2; V.t = Math.max(0, V.t - 2); this.float('Повістка вручена! −1 ❤  Залишилось: ' + this.hearts, '#ff8a6a');
      }
      if (V.t >= 14.5) { V.on = false; V.stuck = true; this.vanDone = true; G.audio.siren(false); this.bosses++; this.reward(HC.ADV.REWARD - 100, HC.ADV.bossWin.tck); }
    }
    stepVanFx(dt) { // van visuals + papers (also after the chase ends)
      const V = this.van, G = this.G, T = G.terrain;
      if (!V.on && !V.caught) { V.v = Math.max(0, V.v - 9 * dt); V.x += V.v * dt; }
      const ty = T.hs(V.x) + 0.95; V.y = lerp(V.y, ty, 0.5); V.a = lerp(V.a, Math.atan(T.slope(V.x)), 0.2); V.wa -= V.v * dt / 0.42;
      if (Math.random() < 0.25 && V.v > 1) G.parts.push({ type: 'smoke', x: V.x - 1.8, y: V.y - 0.3, vx: -1, vy: 0.6, life: 0.8, max: 0.8, size: 0.14, col: '#8a8a8a', g: 0.5 });
      const c = G.car, hx = c.x + (G.vdef.head.x) * Math.cos(c.a) - G.vdef.head.y * Math.sin(c.a), hy = c.y + G.vdef.head.x * Math.sin(c.a) + G.vdef.head.y * Math.cos(c.a);
      for (const pp of V.papers) {
        pp.life -= dt; if (pp.ground) continue;
        pp.vy -= 10 * dt; pp.x += pp.vx * dt; pp.y += pp.vy * dt; pp.a += dt * 7;
        if (pp.y < T.hs(pp.x) + 0.08) { pp.ground = true; pp.y = T.hs(pp.x) + 0.08; }
        if (!pp.hit && !G.dead && (pp.x - hx) ** 2 + (pp.y - hy) ** 2 < 0.7) {
          pp.hit = true; pp.life = 0; G.fuel = Math.max(0.02, G.fuel - 0.15); G.audio.hurt();
          G.floats.push({ text: 'Повістка! −15% пального', x: hx, y: hy + 0.8, life: 1.2, vy: 1.6, col: '#ff8a6a' });
        }
      }
      V.papers = V.papers.filter(pp => pp.life > 0);
      if (!V.on && V.x < c.x - 60) this.van = V.caught ? V : null;
    }

    // ---------------- switching worlds ----------------
    enterFoot() {
      const G = this.G;
      this.driveCam = Object.assign({}, G.cam);
      const L = buildLevel(G.map, this.seg);
      const lowG = G.map.moon; GRAV = lowG ? 32 * 0.5 : 32; JUMP_V = lowG ? 12.6 * 0.8 : 12.6; FALL_MAX = lowG ? 13 : 20; // floaty Moon jumps
      const h = { x: L.car.x + 1.2, y: L.car.y, vx: 0, vy: 0, w: SMALL.w, h: SMALL.h, big: false, face: 1, st: 'normal', ground: true, on: null, coy: 0, buf: 0, inv: 0, star: 0, grabCD: 0, ph: 0, cph: 0, jumping: false, hitWall: 0, grow: 0, tHang: 0, lastGY: L.car.y };
      this.F = { L, hero: h, t: 0, cp: L.cps[0], jPrev: false, done: false, doneT: 0, grabs: 0, stomps: 0, jumps: 0, items: 0, respawnT: 0 };
      this.phase = 'foot'; G.parts.length = 0;
      G.cam = { x: h.x + 2, y: h.y + 2.2, viewH: 8.6, yRel: 0, shake: 0 };
      this.footCamera(1, true);
      this.float('Ділянка ' + this.seg + ' — пішки!', '#b6ff7a');
      if (!this.hintsSeen.move) { this.hintsSeen.move = true; G.floats.push({ text: '◀ ▶ — іти, СТРИБОК — стрибати', screen: true, big: false, life: 2.6, col: '#ffffff' }); }
    }
    leaveFoot() {
      const G = this.G; this.F = null; this.phase = 'board'; G.parts.length = 0;
      G.cam = this.driveCam || G.cam; this.segsDone++;
      G.fuel = 1; G.outT = 0;
      const gx = this.gate.x;
      const tx = G.car.x + G.vdef.head.x + 0.2, wx = Math.min(gx - 0.4, tx + 5); // after the fade the hero appears a few steps from the car (the car can stop well short of the gate)
      this.walker = { x: wx, y: G.terrain.hs(wx), vy: 0, air: false, dir: -1, ph: 0, t: 0, target: tx };
      this.float('Шлагбаум відкрито! Повний бак!', '#b6ff7a');
      G.audio.lever();
    }

    // ---------------- on-foot simulation ----------------
    solids() { const L = this.F.L; return L.solids.filter(s => s.on !== false).concat(L.crates); }
    moveX(b, dx, sol) {
      b.x += dx; b.hitWall = 0;
      for (const s of sol) {
        if (!ov(b, s)) continue;
        if (dx > 0) { b.x = s.x - b.w / 2 - 1e-4; b.hitWall = 1; } else if (dx < 0) { b.x = s.x + s.w + b.w / 2 + 1e-4; b.hitWall = -1; }
        else { const cxs = s.x + s.w / 2; b.x = b.x < cxs ? s.x - b.w / 2 - 1e-4 : s.x + s.w + b.w / 2 + 1e-4; }
        b.vx = 0;
      }
    }
    moveY(b, dy, sol, prevY, down) {
      const L = this.F.L; b.y += dy; b.ground = false; b.on = null; b.headHit = null;
      for (const s of sol) {
        if (!ov(b, s)) continue;
        if (dy <= 0) { b.y = s.y + s.h; b.ground = true; b.on = s; b.vy = 0; }
        else { b.y = s.y - b.h - 1e-4; b.vy = 0; b.headHit = s; }
      }
      if (dy <= 0) {
        const tops = L.plats.map(p => ({ x: p.x, w: p.w, y: p.y, p }));
        if (!down) for (const l of L.ladders) tops.push({ x: l.x - 0.12, w: l.w + 0.24, y: l.y + l.h, lad: l });
        for (const t of tops) {
          if (b.x + b.w / 2 <= t.x + 0.04 || b.x - b.w / 2 >= t.x + t.w - 0.04) continue;
          if (prevY >= t.y - 0.06 && b.y < t.y) { b.y = t.y; b.ground = true; b.on = t.p || t; b.vy = 0; }
        }
      }
    }
    ladderAt(h) { return this.F.L.ladders.find(l => Math.abs(h.x - (l.x + l.w / 2)) < l.w / 2 + 0.12 && h.y < l.y + l.h + 0.08 && h.y + h.h > l.y); }
    setBig(on) {
      const h = this.F.hero, sz = on ? BIG : SMALL; h.big = on; h.w = sz.w; h.h = sz.h; h.grow = 0.6;
      if (on) { const sol = this.solids(); if (sol.some(s => ov(h, s))) { h.h = SMALL.h; h.big = false; h.w = SMALL.w; } }
    }
    hurt() {
      const F = this.F, h = F.hero, G = this.G;
      if (h.inv > 0 || h.star > 0 || G.dead || h.st === 'dead') return;
      if (h.big) { this.setBig(false); h.inv = 1.8; G.audio.shrink(); G.cam.shake = 0.2; this.wfloat('Ой!', h.x, h.y + 2, '#ff8a6a'); return; }
      this.loseLife('Ґазда більше не може йти…');
    }
    knock(e) { // side contact with a regular enemy: knockback + short invulnerability; a heart only if small
      const F = this.F, h = F.hero, G = this.G;
      if (h.inv > 0 || h.star > 0 || G.dead || h.st === 'dead') return;
      const d = h.x >= e.x ? 1 : -1;
      h.st = 'normal'; h.vx = 6 * d; h.vy = 6; h.ground = false; h.jumping = false; h.knockT = 0.35; h.inv = 1.5; G.cam.shake = 0.22;
      if (e.mode === 'charge') { e.mode = 'rest'; e.mt = 0.9; }
      if (h.big) { this.setBig(false); h.inv = 1.5; G.audio.shrink(); this.wfloat('Ой!', h.x, h.y + 2, '#ff8a6a'); return; }
      this.hearts--; G.audio.hurt();
      if (this.hearts <= 0) { this.hearts = 0; h.st = 'dead'; h.vy = 11; h.vx = 0; G.dead = true; G.deadKind = 'foot'; G.deadReason = 'Ґазда більше не може йти…'; G.deadT = 0; return; }
      this.float('−1 ❤  Залишилось: ' + this.hearts, '#ff8a6a');
    }
    bossHit(fromX) { // boss damage: one heart (or shrink), knockback, 2 s blinking invulnerability; no checkpoint respawn mid-fight
      const F = this.F, h = F.hero, G = this.G;
      if (h.inv > 0 || h.star > 0 || G.dead || h.st === 'dead') return;
      const d = h.x >= fromX ? 1 : -1;
      h.st = 'normal'; h.vx = 6 * d; h.vy = 7; h.ground = false; h.jumping = false; h.knockT = 0.35; h.inv = 2; G.cam.shake = 0.3; F.bossHits = (F.bossHits || 0) + 1;
      if (h.big) { this.setBig(false); h.inv = 2; G.audio.shrink(); this.wfloat('Ой!', h.x, h.y + 2, '#ff8a6a'); return; }
      this.hearts--; G.audio.hurt();
      if (this.hearts <= 0) { this.hearts = 0; h.st = 'dead'; h.vy = 11; h.vx = 0; G.dead = true; G.deadKind = 'foot'; G.deadReason = 'Бос переміг Ґазду…'; G.deadT = 0; return; }
      this.float('−1 ❤  Залишилось: ' + this.hearts, '#ff8a6a');
    }
    loseLife(msg) {
      const F = this.F, h = F.hero, G = this.G;
      this.hearts--; G.audio.hurt(); G.cam.shake = 0.35;
      h.st = 'dead'; h.vy = 11; h.vx = 0; F.respawnT = 1.1;
      if (this.hearts <= 0) { G.dead = true; G.deadKind = 'foot'; G.deadReason = msg; G.deadT = 0; this.hearts = 0; }
      else this.float('−1 ❤  Залишилось: ' + this.hearts, '#ff8a6a');
    }
    respawn() {
      const F = this.F, h = F.hero;
      for (const e of F.L.enemies) { // keep the respawn point clear (≥ 4 m) of enemies
        if (!e.alive || Math.abs(e.x - F.cp.x) >= 4 || Math.abs(e.y - F.cp.y) > 3) continue;
        const far = Math.abs(e.x0 - F.cp.x) > Math.abs(e.x1 - F.cp.x) ? e.x0 : e.x1; e.x = far; e.dir = far > F.cp.x ? 1 : -1; e.mode = 'patrol';
        if (Math.abs(e.x - F.cp.x) < 4) { e.x0 = Math.max(e.x0, F.cp.x + 4); if (e.x0 > e.x1) e.x1 = e.x0; e.x = e.x0; }
      }
      h.x = F.cp.x; h.y = F.cp.y + 0.02; h.vx = h.vy = 0; h.st = 'normal'; h.inv = 3; h.knockT = 0; h.big = false; h.w = SMALL.w; h.h = SMALL.h; h.lastGY = F.cp.y;
      if (F.L.aval && F.L.aval.on) F.L.aval.x = Math.min(F.L.aval.x, h.x - 14);
      this.footCamera(1, true);
    }
    hitCrate(c) {
      const F = this.F, G = this.G; c.bump = 0.18;
      if (c.used) { G.audio.thud(0.2); return; }
      c.used = true;
      if (c.content === 'coin') { this.addCoins(25); G.audio.coin(25); this.wfloat('+25', c.x + 0.5, c.y + 1.6, '#ffd23a'); F.L.items.push({ type: 'popcoin', x: c.x + 0.5, y: c.y + 1, vy: 9, t: 0, w: 0.6, h: 0.6 }); }
      else { F.L.items.push({ type: c.content, x: c.x + 0.5, y: c.y + 0.3, w: 0.7, h: 0.7, vx: 0, vy: 0, emerge: 0, crateTop: c.y + c.h, alive: true }); G.audio.sprout(); }
    }
    pickItem(it) {
      const F = this.F, h = F.hero, G = this.G; it.alive = false; F.items++;
      if (it.type === 'porcini') {
        if (!h.big) { this.setBig(true); this.float('Білий гриб! Ґазда виріс!', '#fff3b0'); }
        else { this.hearts = Math.min(5, this.hearts + 1); this.float('Білий гриб! +1 ❤', '#ff9ab0'); }
        G.audio.powerup();
      } else if (it.type === 'banosh') { h.star = 9; this.float('Бануш! Ти непереможний!', '#ffd23a'); G.audio.star(); }
      G.bonus += 50; HC.save.coins += 50;
    }

    stepFoot(dt) {
      const G = this.G, F = this.F; if (!F) return;
      const L = F.L, h = F.hero, I = G.input;
      F.t += dt;
      for (const p of L.plats) if (p.mv) { const nx = p.ox + p.ax * Math.sin(F.t * p.sp + p.ph), ny = p.oy + p.ay * Math.sin(F.t * p.sp + p.ph); p.dx = nx - p.x; p.dy = ny - p.y; p.x = nx; p.y = ny; }
      for (const c of L.crates) c.bump = Math.max(0, c.bump - dt);
      this.stepEnemies(dt);
      if (h.st === 'dead') {
        h.vy -= GRAV * 0.8 * dt; h.y += h.vy * dt; F.respawnT -= dt;
        if (F.respawnT <= 0 && !G.dead) this.respawn();
        return;
      }
      if (F.done) { F.doneT += dt; h.vx *= 0.8; if (F.doneT > 0.7 && !this.fade) this.startFade(() => this.leaveFoot(), G.R.sx(h.x), G.R.sy(h.y + 1)); return; }
      const sol = this.solids();
      const left = I.left, right = I.right, down = I.down;
      const lad = this.ladderAt(h);
      const up = I.up;
      const jumpIn = I.jump || (I.kU && !lad && h.st === 'normal');
      const jp = jumpIn && !F.jPrev; F.jPrev = jumpIn;
      if (jp) h.buf = BUFFER; else h.buf -= dt;
      h.inv -= dt; h.star -= dt; h.coy -= dt; h.grabCD -= dt; h.grow = Math.max(0, h.grow - dt);
      h.knockT = Math.max(0, (h.knockT || 0) - dt);
      const dir = h.knockT > 0 ? 0 : (right ? 1 : 0) - (left ? 1 : 0);
      const prevY = h.y;
      if (h.st === 'normal') {
        if (h.on && h.on.mv) { h.x += h.on.dx; h.y += h.on.dy; }
        if (dir) h.face = dir;
        const ice = !!L.map.snow, acc = h.ground ? ACC_G : ACC_A, dec = h.ground ? (ice ? DEC_ICE : DEC_G) : 5;
        if (dir) { h.vx += dir * acc * dt * (h.vx * dir < 0 ? 1.7 : 1); h.vx = clamp(h.vx, -RUN, RUN); }
        else if (!(h.knockT > 0)) { const d = dec * dt; h.vx = Math.abs(h.vx) <= d ? 0 : h.vx - Math.sign(h.vx) * d; }
        // ladders
        if (lad && ((up && h.y < lad.y + lad.h - 0.05) || (down && h.ground && Math.abs(h.y - (lad.y + lad.h)) < 0.1))) {
          h.st = 'climb'; h.lad = lad; h.vx = 0; h.vy = 0; if (down) h.y -= 0.06; h.buf = 0;
        } else {
          if (h.buf > 0 && (h.ground || h.coy > 0)) {
            h.vy = JUMP_V + Math.abs(h.vx) * 0.1; h.ground = false; h.coy = 0; h.buf = 0; h.jumping = true; h.on = null; F.jumps++;
            G.audio.jump(h.big); this.dust(h.x, h.y, 5);
          }
          if (!jumpIn && h.jumping && h.vy > 0) { h.vy *= CUT; h.jumping = false; }
          if (h.vy <= 0) h.jumping = false;
          h.vy = Math.max(-FALL_MAX, h.vy - GRAV * dt * (h.vy < 0 ? 1.15 : 1));
          const wasG = h.ground, py = h.y;
          this.moveX(h, h.vx * dt, sol);
          this.moveY(h, h.vy * dt, sol, py, down);
          if (h.headHit && h.headHit.crate) this.hitCrate(h.headHit);
          else if (h.headHit) G.audio.thud(0.12);
          if (h.ground) { h.coy = COYOTE; h.lastGY = h.y; if (!wasG && prevY - h.y > 0.02) { G.audio.step(0.12); this.dust(h.x, h.y, 3); } }
          if (!h.ground && h.grabCD <= 0 && h.vy < 2.5) this.tryGrab(dir, sol);
          h.ph += Math.abs(h.vx) * dt * 2.7;
          if (h.ground && Math.abs(h.vx) > 1 && Math.floor(h.ph / Math.PI) !== Math.floor((h.ph - Math.abs(h.vx) * dt * 2.7) / Math.PI)) G.audio.step(0.05);
        }
      } else if (h.st === 'climb') {
        const l = h.lad; h.x = lerp(h.x, l.x + l.w / 2, 0.3);
        const v = (up ? 1 : 0) - (down ? 1 : 0); h.vy = v * 3.8; h.vx = 0; h.y += h.vy * dt; h.cph += Math.abs(v) * dt * 8;
        if (v && Math.floor(h.cph / 2) !== Math.floor((h.cph - dt * 8) / 2)) G.audio.step(0.06);
        if (h.y >= l.y + l.h) { h.y = l.y + l.h; h.st = 'normal'; h.ground = true; h.vy = 0; }
        else if (h.y <= l.y && down) { h.y = l.y; h.st = 'normal'; }
        else if (jp) { h.st = 'normal'; h.vy = JUMP_V * 0.75; h.jumping = true; h.vx = dir * 3; F.jumps++; G.audio.jump(h.big); }
        else if (dir && !up && !down) { h.st = 'normal'; h.vx = dir * 2.5; h.face = dir; }
        else if (!this.ladderAt(h)) h.st = 'normal';
      } else if (h.st === 'hang') {
        const hg = h.hang; h.tHang += dt;
        const toward = hg.side > 0 ? right : left, away = hg.side > 0 ? left : right;
        if (jp || ((up || toward) && h.tHang > 0.16)) { h.st = 'climbUp'; h.cu = { t: 0, x0: h.x, y0: h.y, x1: hg.tx, y1: hg.top }; G.audio.climb(); }
        else if (down || away) { h.st = 'normal'; h.grabCD = 0.35; h.vy = 0; }
      } else if (h.st === 'climbUp') {
        const cu = h.cu; cu.t += dt / 0.34;
        const t = Math.min(1, cu.t), ty = Math.min(1, t / 0.6), tx = clamp((t - 0.35) / 0.65, 0, 1);
        h.y = lerp(cu.y0, cu.y1, ty * ty * (3 - 2 * ty)); h.x = lerp(cu.x0, cu.x1, tx * tx * (3 - 2 * tx));
        if (t >= 1) { h.st = 'normal'; h.ground = true; h.vy = 0; h.vx = 0; h.y = cu.y1; h.lastGY = h.y; }
      }
      // checkpoints, hints
      for (const c of L.cps) if (h.x > c.x && c.x > F.cp.x && h.ground && Math.abs(h.y - c.y) < 0.2) F.cp = c;
      for (const ht of L.hints) if (!this.hintsSeen[ht.key] && h.x > ht.x) { this.hintsSeen[ht.key] = true; G.floats.push({ text: ht.text, screen: true, big: false, life: 2.4, col: '#ffffff' }); }
      // coins
      const hb = { x: h.x, y: h.y, w: h.w, h: h.h };
      for (const c of L.coins) {
        if (c.got || Math.abs(c.x - h.x) > 1.2) continue;
        if (Math.abs(c.x - h.x) < h.w / 2 + 0.3 && c.y > h.y - 0.3 && c.y < h.y + h.h + 0.3) {
          c.got = true; this.addCoins(c.v); G.audio.coin(c.v); G.burst(c.x, c.y, 6, '#fff1a0', 'spark', 0.1);
          if (c.v > 5) this.wfloat('+' + c.v, c.x, c.y + 0.5, '#ffd23a');
        }
      }
      this.stepItems(dt, sol, hb);
      // enemies / hazards vs hero
      for (const e of L.enemies) {
        if (!e.alive || h.st === 'dead') continue;
        if (!ovC(hb, e)) continue;
        if (h.star > 0) { this.killEnemy(e, true); continue; }
        if (h.vy < 0 && prevY >= e.y + e.h * 0.45) { this.killEnemy(e); h.vy = jumpIn ? 14 : 10; h.jumping = jumpIn; h.y = e.y + e.h; F.stomps++; continue; }
        this.knock(e);
      }
      for (const z of L.hazards) {
        if (!z.alive || h.st === 'dead' || !ovC(hb, z)) continue;
        if (h.star > 0) { z.alive = false; G.audio.stomp(); G.burst(z.x, z.y + 0.3, 10, '#ff5a4a', 'spark', 0.12); continue; }
        this.hurt();
      }
      if (h.star > 0 && Math.random() < 0.5) G.parts.push({ type: 'spark', x: h.x + (Math.random() - 0.5) * h.w * 1.5, y: h.y + Math.random() * h.h, vx: 0, vy: 0.5, life: 0.4, max: 0.5, size: 0.09, col: ['#ffd23a', '#fff', '#ff8a3c'][Math.floor(Math.random() * 3)], g: 0 });
      // bosses
      if (L.arena) this.stepArena(dt, L.arena, h);
      if (L.aval) this.stepAval(dt, L.aval, h);
      // end lever
      if (L.lever && !L.lever.pulled && Math.abs(h.x - L.lever.x) < 0.9 && h.st === 'normal') {
        L.lever.pulled = true; F.done = true; G.audio.lever();
        if (L.aval && L.aval.on && !L.aval.done) { L.aval.done = true; this.bosses++; this.reward(HC.ADV.REWARD, HC.ADV.bossWin.avalanche); }
        else this.float('Шлагбаум відкривається!', '#b6ff7a');
      }
      if (L.lever && L.lever.pulled) L.lever.t = Math.min(1, L.lever.t + dt * 3);
      // fell into a pit
      if (h.y < L.deathY && h.st !== 'dead') this.loseLife('Упав у прірву!');
    }
    tryGrab(dir, sol) {
      const h = this.F.hero;
      for (const s of sol) {
        if (s.crate || s.kind === 'barrier') continue;
        const top = s.y + s.h, ht = h.y + h.h;
        if (ht < top - 0.12 || ht > top + 0.62 || top - h.y < 0.7) continue;
        let side = 0;
        if (Math.abs((h.x + h.w / 2) - s.x) < 0.1 && (dir > 0 || h.hitWall > 0)) side = 1;
        else if (Math.abs((h.x - h.w / 2) - (s.x + s.w)) < 0.1 && (dir < 0 || h.hitWall < 0)) side = -1;
        if (!side) continue;
        const probe = { x: side > 0 ? s.x + h.w / 2 + 0.06 : s.x + s.w - h.w / 2 - 0.06, y: top + 0.02, w: h.w, h: h.h };
        if (sol.some(o => o !== s && ov(probe, o))) continue;
        h.st = 'hang'; h.tHang = 0; h.hang = { s, side, top, tx: probe.x }; h.face = side;
        h.y = top - h.h + 0.08; h.x = side > 0 ? s.x - h.w / 2 - 0.01 : s.x + s.w + h.w / 2 + 0.01; h.vx = h.vy = 0;
        this.F.grabs++; this.G.audio.grab(); return true;
      }
      return false;
    }
    killEnemy(e, star) {
      e.alive = false; e.sq = 0; e.star = !!star; this.addCoins(10); this.G.audio.stomp();
      this.wfloat('+10', e.x, e.y + 1.4, '#fff3b0'); this.G.burst(e.x, e.y + 0.5, 8, '#ffffff', 'spark', 0.1);
    }
    stepEnemies(dt) {
      const F = this.F, h = F.hero;
      for (const e of F.L.enemies) {
        if (!e.alive) { e.sq += dt; continue; }
        if (e.kind === 'ram') { // patrol → sees the hero → paws the ground 0.7 s ("!" + snort) → straight charge → rests
          e.mt -= dt;
          if (e.mode === 'patrol') {
            const dx = h.x - e.x;
            if (h.st !== 'dead' && h.inv <= 0 && Math.abs(dx) < 6 && Math.abs(h.y - e.y) < 1.2 && Math.sign(dx) === e.dir && e.mt <= 0) { e.mode = 'paw'; e.mt = 0.7; this.G.audio.snort(); }
          } else if (e.mode === 'paw') { e.ph += dt * 9; if (e.mt <= 0) e.mode = 'charge'; continue; }
          else if (e.mode === 'charge') {
            e.x += e.dir * 5.2 * dt; e.ph += dt * 26;
            if (e.x <= e.x0 || e.x >= e.x1) { e.x = clamp(e.x, e.x0, e.x1); e.mode = 'rest'; e.mt = 0.9; }
            continue;
          } else if (e.mode === 'rest') { if (e.mt <= 0) { e.mode = 'patrol'; e.dir = -e.dir; e.mt = 0.6; } continue; }
        }
        e.x += e.dir * e.v * dt; e.ph += dt * e.v * 5;
        if (e.x < e.x0) { e.x = e.x0; e.dir = 1; } if (e.x > e.x1) { e.x = e.x1; e.dir = -1; }
      }
    }
    stepItems(dt, sol, hb) {
      const F = this.F, L = F.L;
      for (const it of L.items) {
        if (it.type === 'popcoin') { it.t += dt; it.vy -= 30 * dt; it.y += it.vy * dt; if (it.t > 0.55) it.dead = true; continue; }
        if (!it.alive) continue;
        if (it.emerge < 1) { it.emerge = Math.min(1, it.emerge + dt / 0.6); it.y = it.crateTop - it.h + it.emerge * it.h + 0.01; if (it.emerge >= 1) it.vx = it.type === 'banosh' ? 2.6 : 2.0; continue; }
        if (it.still) { if (ovC(hb, it)) this.pickItem(it); continue; }
        it.vy = Math.max(-16, it.vy - GRAV * 0.8 * dt);
        const py = it.y; const vx0 = it.vx;
        this.moveX(it, it.vx * dt, sol); if (it.hitWall) it.vx = -vx0;
        this.moveY(it, it.vy * dt, sol, py, false);
        if (it.ground && it.type === 'banosh') it.vy = 8;
        if (it.y < L.deathY) it.alive = false;
        if (ovC(hb, it)) this.pickItem(it);
      }
      L.items = L.items.filter(it => !it.dead && it.alive !== false);
    }
    dust(x, y, n) { const G = this.G, col = G.map.dust; for (let i = 0; i < n; i++) G.parts.push({ type: 'dirt', x: x + (Math.random() - 0.5) * 0.5, y: y + 0.05, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 2, life: 0.4 + Math.random() * 0.3, max: 0.7, size: 0.05 + Math.random() * 0.05, col: col[i % 3], g: -10 }); }

    // ---- foot bosses ----
    stepArena(dt, A, h) {
      const G = this.G, F = this.F;
      if (A.state === 'idle' && h.x > A.x0 + 3 && h.st !== 'dead') {
        A.state = 'fight'; A.t = 0; G.audio.boss(); G.cam.shake = 0.3;
        this.float('БОС: ' + HC.ADV.bossName[A.kind] + '! Протримайся ' + A.dur + ' с', '#ff8a6a');
        if (A.kind === 'molfar' || A.kind === 'meteor') A.m = { x: A.x0 + 24, y: A.gy + 6.4, charge: 0 };
        if (A.kind === 'excavator') A.ex = { x: A.x1 + 3.2, y: A.gy + 1.6, arm: 0 };
      }
      if (A.state === 'fight') {
        A.t += dt;
        if (A.kind === 'molfar' || A.kind === 'meteor') this.stepMolfar(dt, A, h); else this.stepExcavator(dt, A, h);
        if (A.t >= A.dur) {
          A.state = 'done'; F.L.barrier.on = false; this.bosses++;
          A.strikes.length = 0; this.reward(HC.ADV.REWARD, HC.ADV.bossWin[A.kind]); G.cam.shake = 0.25;
        }
      }
      if (A.state === 'done') {
        F.L.barrier.fade = Math.max(0, F.L.barrier.fade - dt * 1.5);
        for (const b of A.boulders) b.fade = (b.fade === undefined ? 1 : b.fade) - dt * 2;
        A.boulders = A.boulders.filter(b => b.fade > 0);
        if (A.m) { A.m.y += dt * 3; }
      }
      if (A.kind === 'excavator' && A.state !== 'idle') this.stepBoulders(dt, A, h);
    }
    stepMolfar(dt, A, h) {
      const G = this.G, m = A.m;
      const mx = clamp(h.x + 3 * Math.sin(A.t * 0.7), A.x0 + 3, A.x1 - 3);
      m.x = lerp(m.x, mx, 1 - Math.exp(-dt * 1.3)); m.y = A.gy + 6.4 + Math.sin(A.t * 2) * 0.25;
      A.next -= dt; m.charge = Math.max(0, m.charge - dt);
      if (A.next <= 0 && A.t < A.dur - WARN) {
        // fair: aim at where the hero IS (tiny lead), long telegraph, and an extra strike at most every other cycle, ≥ 3 m away
        const late = A.t > A.dur * 0.5; A.next = late ? 1.4 : 1.9; m.charge = WARN; A.cyc++;
        const mx0 = clamp(h.x + clamp(h.vx * 0.15, -0.15, 0.15), A.x0 + 1, A.x1 - 1.5);
        A.strikes.push({ x: mx0, t: 0, seed: Math.random() * 1000 });
        if (late && A.cyc % 2 === 0) { let ex = null; for (let k = 0; k < 8 && ex === null; k++) { const c = A.x0 + 2 + Math.random() * (A.x1 - A.x0 - 4); if (Math.abs(c - mx0) >= 3) ex = c; } if (ex !== null) A.strikes.push({ x: ex, t: 0, seed: Math.random() * 1000 }); }
        G.audio.charge();
      }
      for (const s of A.strikes) {
        s.t += dt;
        if (s.t >= WARN && !s.fired) { s.fired = true; G.audio.thunder(); G.cam.shake = Math.max(G.cam.shake, 0.22); G.burst(s.x, A.gy + 0.1, 12, A.kind === 'meteor' ? '#ffb060' : '#fff6a0', 'spark', 0.14); }
        if (s.fired && s.t < WARN + 0.22 && Math.abs(h.x - s.x) < 0.6 && h.st !== 'dead') this.bossHit(s.x);
      }
      A.strikes = A.strikes.filter(s => s.t < WARN + 0.45);
    }
    stepExcavator(dt, A, h) {
      const G = this.G, e = A.ex;
      A.next -= dt;
      if (A.next <= 0 && A.wind <= 0 && A.t < A.dur - 1) { A.wind = 0.9; }
      if (A.wind > 0) {
        A.wind -= dt; e.arm = 1 - A.wind / 0.9;
        if (A.wind <= 0) {
          const late = A.t > A.dur * 0.5, big = late && Math.random() < 0.35;
          A.next = late ? 1.6 : 2.1; e.arm = 0;
          const r = big ? 0.7 : 0.5 + Math.random() * 0.12;
          A.boulders.push({ x: A.x1 - 0.6, y: A.gy + 4.6, vx: -(3.8 + Math.random() * 3.4) * 0.85, vy: big ? 7.5 : 3 + Math.random() * 3, r, rot: 0, bounce: big ? 0.55 : 0.4 });
          G.audio.whoosh();
        }
      }
    }
    stepBoulders(dt, A, h) {
      const G = this.G, hb = { x: h.x, y: h.y, w: h.w, h: h.h };
      for (const b of A.boulders) {
        b.vy -= 20 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot -= b.vx / b.r * dt;
        if (b.y - b.r < A.gy) { b.y = A.gy + b.r; if (b.vy < -2.5) { b.vy = -b.vy * b.bounce; G.audio.thud(Math.min(0.4, b.r * 0.5)); G.cam.shake = Math.max(G.cam.shake, 0.08); this.dust(b.x, A.gy, 4); } else b.vy = 0; }
        if (A.state === 'done' || h.st === 'dead' || b.hit) continue;
        const cx = clamp(b.x, h.x - h.w / 2, h.x + h.w / 2), cy = clamp(b.y, h.y, h.y + h.h);
        if ((cx - b.x) ** 2 + (cy - b.y) ** 2 < (b.r * 0.82) ** 2) {
          if (h.star > 0) { b.hit = true; b.fade = 0.01; G.burst(b.x, b.y, 12, '#cdb89a', 'spark', 0.14); G.audio.stomp(); }
          else if (h.vy < 0 && h.y > b.y + b.r * 0.4) { h.vy = 11; h.jumping = false; G.audio.stomp(); }
          else this.bossHit(b.x);
        }
      }
      A.boulders = A.boulders.filter(b => b.x > A.x0 - 3 && (b.fade === undefined || b.fade > 0));
    }
    stepAval(dt, V, h) {
      const G = this.G;
      if (V.done) { V.x -= dt * 2; return; }
      if (!V.on && h.x > V.trigger) { V.on = true; V.t = 0; V.x = h.x - 18; this.float('ЛАВИНА! Тікай до важеля!', '#bfe8ff'); G.audio.boss(); G.audio.rumble(true); G.cam.shake = 0.4; }
      if (!V.on) return;
      V.t += dt; const v = Math.min(5.2, 3.8 + V.t * 0.04);
      V.x += v * dt; V.x = Math.max(V.x, h.x - 16);
      if (h.st !== 'dead' && h.x - h.w / 2 < V.x + 0.3) {
        if (h.inv <= 0 && h.star <= 0) { this.bossHit(V.x - 5); V.x = h.x - 9; }
      }
      G.audio.rumbleLevel(clamp(1 - (h.x - V.x) / 22, 0.15, 1));
      if (Math.random() < 0.6) G.parts.push({ type: 'smoke', x: V.x + Math.random() * 0.8, y: Math.random() * 6, vx: v * 0.8, vy: Math.random(), life: 0.8, max: 0.8, size: 0.35, col: '#ffffff', g: 0 });
    }

    footCamera(dtr, snap) {
      const G = this.G, F = this.F, R = G.R, h = F.hero, cam = G.cam;
      const ar = F.L.arena, sky = ar && ar.state === 'fight' && (ar.kind === 'molfar' || ar.kind === 'meteor') && h.x > ar.x0 - 2 && h.x < ar.x1 + 2;
      F.camUp = lerp(F.camUp || 0, sky ? 2.2 : 0, snap ? 1 : 1 - Math.exp(-dtr * 2)); // sky boss fight: lift + zoom out so the cloud stays in view
      cam.viewH = 7.8 + 3.8 * (F.camUp / 2.2); const s = Math.min(R.H, R.W * 0.62) / cam.viewH, halfW = R.W / 2 / s;
      const lt = h.face * 1.6 + h.vx * 0.15; F.lookX = snap ? lt : lerp(F.lookX || 0, lt, 1 - Math.exp(-dtr * 2.5)); if (Math.abs(F.lookX - lt) < 0.004) F.lookX = lt;
      let tx = h.x + F.lookX;
      tx = clamp(tx, -12 + halfW, F.L.len - halfW);
      let gy = h.lastGY; if (h.y > gy + 2.6) gy = h.y - 2.6; if (h.y < gy) gy = h.y;
      if (h.st === 'dead') gy = cam.y - cam.viewH * 0.13;
      const ty = Math.max(gy + cam.viewH * 0.13 + F.camUp, F.L.deathY + cam.viewH * 0.5 - 1.5);
      const k = snap ? 1 : 1 - Math.exp(-dtr * 6), ky = snap ? 1 : 1 - Math.exp(-dtr * 3.5);
      cam.x = lerp(cam.x, tx, k); cam.y = lerp(cam.y, ty, ky); if (Math.abs(cam.x - tx) < 0.004) cam.x = tx; if (Math.abs(cam.y - ty) < 0.004) cam.y = ty;
      cam.yRel = cam.y - 3;
    }
    // ---------- debug / test helpers ----------
    debugGate() { if (this.phase !== 'drive') return; this.segT = this.segLen; }
    debugFoot() { if (this.phase === 'foot') return; if (!this.gate) { const p = this.G.ph.chassis.getPosition(); this.placeGate(p.x, 0); } this.G.ctrlOverride = { gas: false, brake: false, hold: true }; this.enterFoot(); }
    debugTo(piece) { // teleport hero to a named feature for tests / screenshots
      const F = this.F; if (!F) return null; const L = F.L, h = F.hero;
      let x = null, y = 0;
      if (piece === 'wall') { const s = L.solids.find((s, i) => i > 0 && s.kind === 'ground' && s.y + s.h - (L.solids[i - 1].y + L.solids[i - 1].h) > 3); if (s) { x = s.x - 1.6; y = L.solids[L.solids.indexOf(s) - 1].y + L.solids[L.solids.indexOf(s) - 1].h; } }
      if (piece === 'crate') { const c = L.crates.find(c => c.content !== 'coin' && !c.used); if (c) { x = c.x + 0.5; y = c.y - 2.9; } }
      if (piece === 'ladder') { const l = L.ladders[0]; if (l) { x = l.x + l.w / 2; y = l.y; } }
      if (piece === 'arena' && L.arena) { x = L.arena.x0 + 1.5; y = L.arena.gy; }
      if (piece === 'lever' && L.lever) { x = L.lever.x - 3; y = L.lever.y; }
      if (piece === 'enemy') { const e = L.enemies.find(e => e.alive); if (e) { x = e.x0 - 2.5; y = e.y; } }
      if (x === null) return null;
      h.x = x; h.y = y + 0.01; h.vx = h.vy = 0; h.st = 'normal'; h.lastGY = y;
      for (const c of L.cps) if (c.x <= x + 0.5) F.cp = c;
      this.footCamera(1, true); return { x, y };
    }
  }
  HC.Adventure = Adventure;
})(window.HC);
