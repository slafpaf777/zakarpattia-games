'use strict';
// Game loop: fixed-timestep physics, run logic (fuel, pickups, flips/air bonuses, crash), camera, particles, input.
(function (HC) {
  const DT = HC.DT, TAU = Math.PI * 2;
  const CRASH = ['Ой-йой! Ґазда приклався головою!', 'Капелюх цілий, а голова — не дуже!', 'Бабця ж казала: не жени!', 'Приземлився на маківку!', 'Отакої! Перевірив дорогу головою.'];
  const lerp = (a, b, t) => a + (b - a) * t;

  class Game {
    constructor(canvas) {
      this.R = new HC.Renderer(canvas); this.audio = new HC.Audio();
      this.input = { gas: false, brake: false, kGas: false, kBrake: false, ptr: new Map(), left: false, right: false, jump: false, up: false, down: false, kL: false, kR: false, kU: false, kD: false, kJ: false };
      this.mode = 'classic'; this.adv = null; this.ctrlOverride = null;
      this.parts = []; this.floats = []; this.state = 'boot'; this.time = 0; this.acc = 0;
      this.safe = { l: 0, r: 0 };
      this.bindInput(canvas);
      window.addEventListener('resize', () => { this.R.resize(); this.readSafe(); });
      this.readSafe();
      document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'play') this.pause(); this.audio.suspend(); } else this.audio.resume(); });
    }
    readSafe() { const el = document.getElementById('safe'); if (!el) return; const cs = getComputedStyle(el); this.safe.l = parseFloat(cs.paddingLeft) || 0; this.safe.r = parseFloat(cs.paddingRight) || 0; window.__safeL = this.safe.l; window.__safeR = this.safe.r; }

    load(mapId, vehId) {
      this.map = HC.map(mapId); this.vdef = HC.vehicle(vehId);
      this.terrain = new HC.Terrain(this.map); this.terrain.ensure(400);
      const lv = {}; HC.UPGRADES.forEach(u => lv[u.id] = HC.upLvl(vehId, u.id)); this.lv = lv;
      this.ph = new HC.Physics(this.terrain, this.vdef, lv, this.map);
      this.startX = this.ph.chassis.getPosition().x; this.y0 = this.ph.chassis.getPosition().y;
      this.best = HC.best(mapId, vehId);
      this.parts.length = 0; this.floats.length = 0;
      this.fuel = 1; this.dist = 0; this.runCoins = 0; this.bonus = 0; this.dead = false; this.deadT = 0; this.outT = 0; this.flipT = 0;
      this.airT = 0; this.airPend = 0; this.bankT = 0; this.bankAmt = 0; this.airCoins = 0; this.airRot = 0; this.wheelieT = 0; this.rpm = 0; this.speed = 0; this.smokeT = 0; this.lowBeep = 0; this.maxAir = 0; this.flips = 0;
      this.coinIdx = 0; this.fuelIdx = 0;
      this.car = { id: vehId, def: this.vdef, x: 0, y: 0, a: 0, wheels: this.ph.wheels.map(() => ({ x: 0, y: 0, a: 0 })), headOff: [0, 0], hv: [0, 0], empty: false };
      this.prev = null; this.snap(); this.prev = this.cur; this.interp(1);
      this.cam = { x: this.car.x, y: this.car.y, viewH: 7.2, yRel: 0, shake: 0 };
      this.lastV = { x: 0, y: 0 };
    }
    snap() {
      const ch = this.ph.chassis, p = ch.getPosition();
      this.prev = this.cur;
      this.cur = { x: p.x, y: p.y, a: ch.getAngle(), w: this.ph.wheels.map(w => { const q = w.b.getPosition(); return [q.x, q.y, w.b.getAngle()]; }) };
    }
    interp(t) {
      const a = this.prev || this.cur, b = this.cur, c = this.car;
      c.x = lerp(a.x, b.x, t); c.y = lerp(a.y, b.y, t); c.a = lerp(a.a, b.a, t);
      b.w.forEach((w, i) => { const pw = a.w[i]; c.wheels[i].x = lerp(pw[0], w[0], t); c.wheels[i].y = lerp(pw[1], w[1], t); c.wheels[i].a = lerp(pw[2], w[2], t); });
    }
    menu(mapId, vehId) { this.adv = null; this.mode = 'classic'; this.ctrlOverride = null; this.noCrash = false; this.load(mapId, vehId); this.state = 'menu'; this.audio.engineStop(); this.audio.play('menu'); }
    start(mapId, vehId, mode) {
      this.adv = null; this.ctrlOverride = null; this.noCrash = false; this.mode = mode === 'adv' ? 'adv' : 'classic';
      this.load(mapId, vehId); this.state = 'play'; this.acc = 0;
      this.audio.unlock(); this.audio.engineStart(vehId); this.audio.play('run');
      if (HC.online) HC.online.startRun();
      this.floats.push({ text: 'Вперед! Тисни ГАЗ', screen: true, big: true, life: 1.6, col: '#b6ff7a' });
      if (this.mode === 'adv') this.adv = new HC.Adventure(this);
    }
    pause() { if (this.state !== 'play') return; this.state = 'pause'; this.audio.engineUpdate(0, 0, false); HC.ui && HC.ui.showPause(); }
    resume() { if (this.state !== 'pause') return; this.state = 'play'; this.acc = 0; this.lastT = performance.now(); }

    // ---------------- input ----------------
    bindInput(cv) {
      const I = this.input;
      const zone = (x, y) => {
        const pr = this.R.pauseRect; if (this.state === 'play' && pr && x >= pr[0] && x <= pr[0] + pr[2] && y >= pr[1] && y <= pr[1] + pr[3]) return 'pause';
        if (this.adv && this.adv.footActive) return HC.footZone(this.R, x, y);
        return x < this.R.W / 2 ? 'brake' : 'gas';
      };
      const upd = () => {
        let g = I.kGas, b = I.kBrake, l = I.kL, r = I.kR, j = I.kJ, u = I.kU, d = I.kD;
        for (const z of I.ptr.values()) { if (z === 'gas') g = true; if (z === 'brake') b = true; if (z === 'left') l = true; if (z === 'right') r = true; if (z === 'jump') j = true; if (z === 'up') u = true; if (z === 'down') d = true; }
        I.gas = g; I.brake = b; I.left = l; I.right = r; I.jump = j; I.up = u; I.down = d;
      };
      this.updInput = upd;
      cv.addEventListener('pointerdown', (e) => {
        e.preventDefault(); this.audio.unlock();
        if (this.state !== 'play') return;
        const z = zone(e.clientX, e.clientY);
        if (z === 'pause') { this.pause(); return; }
        if (!z) return;
        I.ptr.set(e.pointerId, z); upd();
        try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      });
      cv.addEventListener('pointermove', (e) => { if (!I.ptr.has(e.pointerId)) return; const z = zone(e.clientX, e.clientY); if (z !== 'pause') { if (z) I.ptr.set(e.pointerId, z); else I.ptr.delete(e.pointerId); upd(); } });
      const end = (e) => { I.ptr.delete(e.pointerId); upd(); };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('lostpointercapture', end);
      ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu'].forEach(ev => cv.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
      document.addEventListener('gesturestart', (e) => e.preventDefault());
      const key = (e, down) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        const k = e.key;
        // on-foot keys (adventure); the classic gas/brake mapping below is unchanged
        if (k === 'ArrowLeft' || k === 'a' || k === 'A') I.kL = down;
        if (k === 'ArrowRight' || k === 'd' || k === 'D') I.kR = down;
        if (k === 'ArrowUp' || k === 'w' || k === 'W') I.kU = down;
        if (k === 'ArrowDown' || k === 's' || k === 'S') I.kD = down;
        if (k === ' ' || k === 'z' || k === 'Z' || k === 'x' || k === 'X' || k === 'k' || k === 'K') { I.kJ = down; e.preventDefault(); }
        if (k === 'ArrowRight' || k === 'd' || k === 'D' || k === 'ArrowUp' || k === 'w') { I.kGas = down; e.preventDefault(); }
        else if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowDown' || k === 's') { I.kBrake = down; e.preventDefault(); }
        else if (down && (k === 'Escape' || k === 'p' || k === 'P')) { if (this.state === 'play') this.pause(); else if (this.state === 'pause') HC.ui.hidePause(); }
        upd();
      };
      window.addEventListener('keydown', (e) => key(e, true)); window.addEventListener('keyup', (e) => key(e, false));
      window.addEventListener('blur', () => { I.kGas = I.kBrake = I.kL = I.kR = I.kU = I.kD = I.kJ = false; I.ptr.clear(); upd(); });
    }

    // ---------------- simulation ----------------
    stepRun() {
      const ph = this.ph, ch = ph.chassis, I = this.ctrlOverride || this.input, alive = !this.dead && this.state === 'play';
      const hasFuel = this.fuel > 0;
      const gas = alive && I.gas && hasFuel, brake = alive && I.brake;
      ph.control(gas, brake, hasFuel && alive);
      if (this.ctrlOverride && this.ctrlOverride.hold) for (const j of ph.joints) { j.enableMotor(true); j.setMotorSpeed(0); j.setMaxMotorTorque(ph.torque * 4); } // adventure cutscene parking brake
      ph.step(DT); this.snap();
      const p = ch.getPosition(), v = ch.getLinearVelocity(), ang = ch.getAngle();
      this.speed = v.x; const sp = Math.hypot(v.x, v.y);
      this.terrain.ensure(p.x + 160);
      if (this.state === 'play') this.dist = Math.max(this.dist, p.x - this.startX);
      // head spring (driver bobs with acceleration)
      const ax = (v.x - this.lastV.x) / DT, ay = (v.y - this.lastV.y) / DT; this.lastV = { x: v.x, y: v.y };
      const ca = Math.cos(-ang), sa = Math.sin(-ang), lx = ax * ca - ay * sa, ly = ax * sa + ay * ca;
      const H = this.car.headOff, HV = this.car.hv;
      const tx = Math.max(-0.12, Math.min(0.12, -lx * 0.004)), ty = Math.max(-0.08, Math.min(0.08, -ly * 0.003));
      HV[0] += ((tx - H[0]) * 220 - HV[0] * 14) * DT; HV[1] += ((ty - H[1]) * 260 - HV[1] * 14) * DT;
      H[0] += HV[0] * DT; H[1] += HV[1] * DT;
      // rpm
      let wmax = 0; ph.wheels.forEach(w => { if (w.drive > 0) wmax = Math.max(wmax, Math.abs(w.b.getAngularVelocity())); });
      const rt = Math.min(1, wmax / ph.maxSpeed * 0.95 + (gas ? 0.18 : 0.06) * (alive && hasFuel ? 1 : 0));
      this.rpm = lerp(this.rpm, rt, 0.12);
      if (!alive) return;
      // fuel
      const lvF = this.lv.fuel;
      this.fuel -= DT * (0.009 + 0.018 * (gas ? 1 : 0)) * this.vdef.fuelUse / (1 + 0.16 * lvF);
      if (this.fuel < 0) this.fuel = 0;
      if (this.fuel < 0.22 && this.fuel > 0) { this.lowBeep -= DT; if (this.lowBeep <= 0) { this.audio.lowFuel(); this.lowBeep = 1.6; } }
      // pickups
      const pts = [[p.x, p.y], ...ph.wheels.map(w => { const q = w.b.getPosition(); return [q.x, q.y]; })];
      const cs = this.terrain.coins;
      while (this.coinIdx < cs.length && cs[this.coinIdx].x < p.x - 6) this.coinIdx++;
      for (let i = this.coinIdx; i < cs.length && cs[i].x < p.x + 6; i++) {
        const c = cs[i]; if (c.got) continue;
        if (pts.some(q => (q[0] - c.x) ** 2 + (q[1] - c.y) ** 2 < 1.3)) {
          c.got = true; this.runCoins += c.v; HC.save.coins += c.v; this.audio.coin(c.v);
          this.floats.push({ text: '+' + c.v, x: c.x, y: c.y + 0.6, life: 0.9, vy: 2.2, col: c.v >= 100 ? '#ffd23a' : '#fff3b0' });
          this.burst(c.x, c.y, 8, '#fff1a0', 'spark', 0.12);
        }
      }
      for (const f of this.terrain.fuels) {
        if (f.got || Math.abs(f.x - p.x) > 4) continue;
        const fy = this.terrain.hs(f.x) + 0.75;
        if (pts.some(q => (q[0] - f.x) ** 2 + (q[1] - fy) ** 2 < 2.0)) {
          f.got = true; this.fuel = 1; this.audio.fuel();
          this.floats.push({ text: 'ПАЛЬНЕ!', x: f.x, y: fy + 1, life: 1.1, vy: 1.6, col: '#ff8a6a' });
          this.burst(f.x, fy, 12, '#ffcf6a', 'spark', 0.14);
        }
      }
      // air time / flips / wheelie. Air-time coins (HCR-style): pay continuously while all wheels are off the ground,
      // accelerating with time (≈30 + 40·t coins/s), banked shortly after landing; a crash before banking loses them.
      const anyWheel = ph.wheels.some(w => w.ground), airborne = !anyWheel && !ph.chassisGround;
      if (airborne) {
        if (this.bankT > 0) this.bankAir();
        this.airT += DT; this.airRot += ang - (this.prevAng === undefined ? ang : this.prevAng);
        this.airPend += Math.min(HC.AIR_MAX_RATE, HC.AIR_RATE0 + HC.AIR_RATE1 * this.airT) * DT;
      } else {
        if (this.airT > 0) {
          if (this.airT > 0.35) {
            const flips = Math.floor((Math.abs(this.airRot) + 0.75) / TAU);
            const vy = Math.abs(this.lastLandVy || 0); this.audio.land(vy);
            if (flips > 0) { const b = 300 * flips * (flips + 1) / 2; this.addBonus((this.airRot > 0 ? 'Сальто назад' : 'Сальто вперед') + (flips > 1 ? ' ×' + flips : '') + '! +' + b, b); this.flips += flips; }
            this.maxAir = Math.max(this.maxAir, this.airT);
          }
          if (this.airT >= HC.AIR_MIN && this.airPend >= 1) { this.bankT = 0.3; this.bankAirT = this.airT; this.bankAmt = Math.round(this.airPend); }
          this.airPend = 0;
        }
        this.airT = 0; this.airRot = 0;
        if (this.bankT > 0) { this.bankT -= DT; if (this.bankT <= 0 && !ph.headHit) this.bankAir(); }
      }
      this.lastLandVy = v.y; this.prevAng = ang;
      const rear = ph.wheels[0].ground, front = ph.wheels[1].ground;
      if (rear && !front && !ph.chassisGround && v.x > 2) this.wheelieT += DT;
      else { if (this.wheelieT > 1.3) { const b = Math.round(this.wheelieT * 30); this.addBonus('Віллі ' + this.wheelieT.toFixed(1) + ' с! +' + b, b); } this.wheelieT = 0; }
      // particles: dirt from driven wheels, exhaust smoke
      ph.wheels.forEach((w, i) => {
        if (!w.ground || w.drive <= 0) return;
        const om = -w.b.getAngularVelocity() * w.r, slip = Math.abs(om - v.x);
        const rate = (gas || brake) ? Math.min(1, 0.15 + slip * 0.12 + sp * 0.02) : sp * 0.01;
        if (Math.random() < rate) {
          const q = w.b.getPosition(), dir = Math.sign(om || 1), col = this.map.dust[Math.floor(Math.random() * 3)];
          this.parts.push({ type: 'dirt', x: q.x - dir * w.r * 0.6, y: q.y - w.r * 0.85, vx: -dir * (1.5 + Math.random() * 3) + v.x * 0.3, vy: 1.5 + Math.random() * 3.5, life: 0.7 + Math.random() * 0.5, max: 1.2, size: 0.05 + Math.random() * 0.09, col, g: -14 * (this.map.gravity || 1) });
        }
      });
      this.smokeT -= DT;
      if (this.smokeT <= 0 && hasFuel) {
        this.smokeT = gas ? 0.05 : 0.14;
        const e = HC.EXHAUST[this.vdef.id], c1 = Math.cos(ang), s1 = Math.sin(ang), ex = e[0], ey = -e[1];
        this.parts.push({ type: 'smoke', x: p.x + ex * c1 - ey * s1, y: p.y + ex * s1 + ey * c1, vx: v.x * 0.6 - 0.6 * c1 + (Math.random() - 0.5) * 0.3, vy: v.y * 0.6 + 0.7, life: 0.9, max: 0.9, size: 0.12 + (gas ? 0.08 : 0), col: this.vdef.id === 'tractor' ? '#5a5a5a' : '#9a9a9a', g: 0.6 });
      }
      // end conditions
      if (this.noCrash) { ph.headHit = false; this.flipT = 0; } // adventure gate cutscene: never die while the game is driving
      if (ph.headHit) {
        this.loseAir();
        this.dead = true; this.deadReason = CRASH[Math.floor(Math.random() * CRASH.length)]; this.deadKind = 'crash';
        this.audio.crash(); this.cam.shake = 0.5; this.burst(p.x, p.y + 1, 16, '#ffffff', 'spark', 0.18);
        this.floats.push({ text: 'БАЦ!', screen: true, big: true, life: 1.4, col: '#ff6b5a' });
        return;
      }
      if (this.fuel <= 0) {
        this.outT += DT * (sp < 0.5 ? 1 : 0.15);
        if (this.outT > 1.6) { this.dead = true; this.deadKind = 'fuel'; this.deadReason = 'Пальне скінчилося!'; this.deadT = 1.0; }
      }
      const up = Math.cos(ang);
      if (up < -0.2 && sp < 0.8 && (ph.chassisGround || anyWheel)) { this.flipT += DT; if (this.flipT > 2.2) { this.dead = true; this.deadKind = 'flip'; this.deadReason = 'Перекинувся! Колеса дивляться в небо.'; this.deadT = 0.6; } }
      else this.flipT = 0;
    }
    bankAir() { // landing confirmed (no head crash right after touchdown) -> pay the flight
      const b = this.bankAmt || 0; this.bankT = 0; this.bankAmt = 0; if (b <= 0) return;
      this.airCoins += b; this.addBonus('Політ ' + this.bankAirT.toFixed(1) + ' с! +' + HC.fmt(b), b);
    }
    loseAir() { const b = Math.round(this.airPend) + (this.bankAmt || 0); this.airPend = 0; this.bankAmt = 0; this.bankT = 0; this.airT = 0; if (b >= 5) this.floats.push({ text: 'Політ зірвано! −' + HC.fmt(b), screen: true, big: false, life: 1.4, col: '#ff8a6a' }); }
    addBonus(text, b) { this.bonus += b; HC.save.coins += b; this.audio.bonus(); this.floats.push({ text, screen: true, big: true, life: 1.6, col: '#ffe27a' }); }
    burst(x, y, n, col, type, size) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = 1 + Math.random() * 3; this.parts.push({ type, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1, life: 0.5 + Math.random() * 0.4, max: 0.9, size: size * (0.6 + Math.random() * 0.6), col, g: -4 }); } }

    finish() {
      if (this.state !== 'play') return;
      this.state = 'result'; this.audio.engineStop(); this.audio.play('menu');
      const m = this.map.id, v = this.vdef.id, d = Math.floor(this.dist);
      if (HC.online) this.submitP = HC.online.submit(m, this.mode, d);
      if (this.adv) {
        const A = this.adv; this.audio.siren(false); this.audio.rumble(false);
        const ab = HC.save.advBest || (HC.save.advBest = {}), pb = ab[m] || 0, rec = d > pb; if (rec) ab[m] = d;
        HC.save.total = (HC.save.total || 0) + d; HC.persist();
        HC.ui && HC.ui.showResult({ reason: this.deadReason, kind: this.deadKind, dist: d, best: Math.max(pb, d), record: rec && pb > 0, firstRecord: rec, coins: this.runCoins, bonus: this.bonus, flips: this.flips, air: this.maxAir, adv: { segs: A.segsDone, bosses: A.bosses, seg: A.seg } });
        return;
      }
      const prevBest = HC.best(m, v), rec = d > prevBest;
      if (rec) { HC.save.best[m] = HC.save.best[m] || {}; HC.save.best[m][v] = d; }
      HC.save.total = (HC.save.total || 0) + d; HC.persist();
      HC.ui && HC.ui.showResult({ reason: this.deadReason, kind: this.deadKind, dist: d, best: Math.max(prevBest, d), record: rec && prevBest > 0, firstRecord: rec, coins: this.runCoins, bonus: this.bonus, flips: this.flips, air: this.maxAir });
    }

    // ---------------- frame ----------------
    frame(now) {
      const dtr = Math.min(0.1, Math.max(0, (now - (this.lastT || now)) / 1000)); this.lastT = now;
      if (!this.ph) return;
      if (this.adv) this.adv.tick(dtr);
      if (this.adv && this.adv.footActive) { this.frameFoot(dtr); return; }
      if (this.state === 'play' || this.state === 'menu') {
        this.acc += dtr; let n = 0;
        while (this.acc >= DT && n < 5) { this.stepRun(); if (this.adv) this.adv.stepDrive(DT); this.acc -= DT; n++; this.updParts(DT); }
        if (n === 5) this.acc = 0;
        if (this.dead && this.state === 'play') { this.deadT += dtr; if (this.deadT > 1.9) this.finish(); }
        this.time += dtr;
      }
      this.interp(this.state === 'play' || this.state === 'menu' ? Math.min(1, this.acc / DT) : 1);
      // engine sound
      if (this.state === 'play') this.audio.engineUpdate(this.rpm, (this.ctrlOverride || this.input).gas && this.fuel > 0 && !this.dead ? 1 : 0, !this.dead && this.fuel > 0, this.speed);
      // camera
      const R = this.R, c = this.car, cam = this.cam, k = 1 - Math.exp(-dtr * 6);
      if (this.state === 'menu') {
        cam.viewH = lerp(cam.viewH, 7.2, k); const s = Math.min(R.H, R.W * 0.62) / cam.viewH;
        cam.x = lerp(cam.x, c.x, k); cam.y = lerp(cam.y, c.y + 0.35, k);
      } else {
        const v = this.ph.chassis.getLinearVelocity(), spd = Math.hypot(v.x, v.y);
        const hAir = this.map.moon ? Math.max(0, c.y - this.terrain.hs(c.x) - 1.5) : 0; // Moon: zoom out on long, high flights
        const vh = 7.6 + (spd < 0.15 ? 0 : Math.min(spd, 24) * 0.14) + Math.min(7, hAir * 0.45); cam.viewH = lerp(cam.viewH, vh, 1 - Math.exp(-dtr * 1.5)); if (Math.abs(cam.viewH - vh) < 0.002) cam.viewH = vh;
        const s = Math.min(R.H, R.W * 0.62) / cam.viewH;
        const tx = c.x + (R.W * 0.5 - R.W * 0.36) / s + Math.max(-2, Math.min(4, v.x * 0.22));
        const ahead = this.terrain.hs(c.x + 7 + Math.max(0, v.x) * 0.3) + 1.2, ty = Math.max(lerp(c.y, ahead, 0.4) + cam.viewH * 0.03, c.y - cam.viewH * 0.28); // keep a high-flying car in view
        cam.x = lerp(cam.x, tx, 1 - Math.exp(-dtr * 7)); cam.y = lerp(cam.y, ty, 1 - Math.exp(-dtr * 4));
        // settle exactly once close (no endless sub-pixel drift when the vehicle has stopped)
        if (Math.abs(cam.x - tx) < 0.004) cam.x = tx; if (Math.abs(cam.y - ty) < 0.004) cam.y = ty;
      }
      cam.yRel = cam.y - this.y0;
      const shake = cam.shake; if (shake > 0) cam.shake = Math.max(0, shake - dtr);
      const saved = [cam.x, cam.y]; if (shake > 0) { cam.x += (Math.random() - 0.5) * shake * 0.6; cam.y += (Math.random() - 0.5) * shake * 0.6; }
      for (const f of this.floats) { f.life -= dtr; if (!f.screen) f.y += (f.vy || 0) * dtr; }
      this.floats = this.floats.filter(f => f.life > 0);
      R.draw(this, this.time);
      cam.x = saved[0]; cam.y = saved[1];
    }
    frameFoot(dtr) { // adventure on-foot segment: fixed-step platformer + its own camera
      const A = this.adv;
      if (this.state === 'play') {
        this.acc += dtr; let n = 0;
        while (this.acc >= DT && n < 5 && A.footActive) { A.stepFoot(DT); this.updParts(DT); this.acc -= DT; n++; }
        if (n === 5) this.acc = 0;
        if (this.dead) { this.deadT += dtr; if (this.deadT > 1.9) this.finish(); }
        this.time += dtr;
      }
      if (!A.footActive) return;
      A.footCamera(dtr);
      const cam = this.cam, shake = cam.shake; if (shake > 0) cam.shake = Math.max(0, shake - dtr);
      const saved = [cam.x, cam.y]; if (shake > 0) { cam.x += (Math.random() - 0.5) * shake * 0.6; cam.y += (Math.random() - 0.5) * shake * 0.6; }
      for (const f of this.floats) { f.life -= dtr; if (!f.screen) f.y += (f.vy || 0) * dtr; }
      this.floats = this.floats.filter(f => f.life > 0);
      this.R.draw(this, this.time);
      cam.x = saved[0]; cam.y = saved[1];
    }
    updParts(dt) {
      for (const p of this.parts) { p.life -= dt; p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.type === 'smoke') { p.vx *= 0.97; } }
      if (this.parts.length > 320) this.parts.splice(0, this.parts.length - 320);
      this.parts = this.parts.filter(p => p.life > 0);
    }
  }
  HC.Game = Game;
})(window.HC);
