'use strict';
// Endless deterministic terrain + pickup / decor layout (pure functions of x, per map seed)
(function (HC) {
  function hash(i, s) { // int -> [0,1)
    let h = (i * 374761393 + s * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  HC.hash = hash;
  function vnoise(x, s) { // smooth value noise in [-1,1], C2 (quintic)
    const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10);
    const a = hash(i, s) * 2 - 1, b = hash(i + 1, s) * 2 - 1;
    return a + (b - a) * u;
  }

  class Terrain {
    constructor(map) {
      this.map = map; this.seed = map.seed; this.featCache = new Map();
      this.buildPickups();
    }
    // ---------- sharp features (cliffs, ledges, rubble, craters, ramps) ----------
    // Deterministic per 64 m slot; every feature is height-neutral at both ends (no cumulative drift),
    // edges are aligned to the 0.5 m physics sampling grid so faces render crisp.
    feat(i) {
      let f = this.featCache.get(i); if (f !== undefined) return f;
      f = null; const m = this.map, F = m.feat, S = 64, x0 = i * S;
      if (F && x0 >= 64) {
        const r = (k) => hash(i * 13 + k, this.seed * 3 + 501);
        if (r(1) < F.p) {
          const w = F.w, tot = Object.values(w).reduce((a, b) => a + b, 0); let pick = r(2) * tot, kind = null;
          for (const k in w) { pick -= w[k]; if (pick <= 0) { kind = k; break; } }
          kind = kind || Object.keys(w)[0];
          for (let tryK = 0; tryK < 6 && !f; tryK++) {
          const d = this.diff(x0), c = Math.round((x0 + 4 + tryK * 5 + r(3) * 3) * 2) / 2, sc = F.scale || 1;
          if (kind === 'drop') f = { kind, c, D: (1.5 + r(4) * 1.6 + d * 0.9) * sc, kick: r(5) < 0.5 ? 0.3 : 0 };
          else if (kind === 'ledges') { const n = 2 + Math.floor(r(4) * 2), st = []; let at = 0, hh = 0;
            for (let k = 0; k < n; k++) { const hk = (0.32 + r(10 + k) * 0.2 + d * 0.08) * sc; st.push([at, hh, hh + hk]); hh += hk; at += 2.5 + Math.round(r(20 + k) * 3) ; }
            f = { kind, c, st, top: hh, len: at + 4 + Math.round(r(6) * 4), down: r(7) < 0.55 }; }
          else if (kind === 'rubble') { const b = []; let u = 0; while (u < 9) { const wdt = 0.8 + Math.round(r(30 + b.length) * 3) * 0.5; b.push([u, wdt, (0.14 + r(50 + b.length) * 0.18) * sc]); u += wdt; } f = { kind, c, b, len: u }; }
          else if (kind === 'jag') f = { kind, c, len: 12 + Math.round(r(4) * 8), a: (0.22 + r(5) * 0.22) * sc, s: Math.floor(r(6) * 1000) };
          else if (kind === 'crater') f = { kind, c: c + 12, R: 7 + r(4) * 8, dep: 1.4 + r(5) * 2.2 + d * 0.6, rim: 0.7 + r(6) * 1.0 };
          else if (kind === 'ramp') f = { kind, c, H: 2.4 + r(4) * 2.6 + d * 0.8, L: 9 + Math.round(r(5) * 6) };
          // only on moderate base terrain: a jagged face or a drop on top of a steep hill is unfair (and on ice, undrivable)
          if (f) { const lim = m.moon ? 0.7 : (m.snow ? 0.42 : 0.55), a = f.c - (f.R || 0) - 4, b = f.c + (f.R || 0) + 30; let mx = 0;
            for (let x = a; x <= b; x += 1) mx = Math.max(mx, Math.abs(this.rawBase(x + 0.5) - this.rawBase(x - 0.5)));
            if (mx > lim) f = null; }
          }
        }
      }
      this.featCache.set(i, f); return f;
    }
    featAt(x) { // offset (m) + rocky flag of the feature covering x
      const i = Math.floor(x / 64); let y = 0, rock = false;
      for (const j of [i - 1, i]) { const f = this.feat(j); if (!f) continue; const o = this.featOff(f, x - f.c); if (o) { y += o[0]; rock = rock || o[1]; } }
      return [y, rock];
    }
    featOff(f, u) {
      const ss = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
      if (f.kind === 'drop') { // kicker lip → near-vertical rock face → landing ramp → long gentle climb back
        const D = f.D, L = 22 + D * 4;
        if (u < -3.5 || u > 5 + L) return null;
        if (u < 0) return f.kick ? [f.kick * Math.sin(Math.PI * (u + 3.5) / 3.5) ** 2, false] : null;
        if (u <= 1) return [-0.62 * D * Math.min(1, u / 1), true];
        if (u <= 5) return [-0.62 * D - 0.38 * D * ss((u - 1) / 4) , u < 1.6];
        return [-D * (1 - ss((u - 5) / L)), false];
      }
      if (f.kind === 'ledges') { // stepped rock ledges up, plateau, then a cliff down or a gentle descent
        const st = f.st, top = f.top, end = f.len, back = f.down ? 4 : 18;
        if (u < 0 || u > end + back) return null;
        if (u > end) { const t = (u - end) / back; return f.down ? (t < 0.25 ? [top * (1 - t / 0.25 * 0.7), true] : [top * 0.3 * (1 - ss((t - 0.25) / 0.75)), false]) : [top * (1 - ss(t)), false]; }
        let y = 0, rock = false;
        for (const [a, h0, h1] of st) { if (u >= a + 0.5) y = h1; else if (u >= a) { y = h0 + (h1 - h0) * (u - a) / 0.5; rock = true; } }
        return [y, rock];
      }
      if (f.kind === 'rubble') {
        if (u < 0 || u > f.len) return null;
        for (const [a, w, h] of f.b) if (u >= a && u <= a + w) { const t = (u - a) / w; return [h * (1 - Math.abs(t * 2 - 1)), true]; }
        return [0, true];
      }
      if (f.kind === 'jag') {
        if (u < 0 || u > f.len) return null;
        const env = Math.sin(Math.PI * u / f.len), k = Math.floor(u / 0.5), t = (u - k * 0.5) / 0.5;
        const a = hash(k, f.s) * 2 - 1, b = hash(k + 1, f.s) * 2 - 1;
        return [f.a * env * (a + (b - a) * t), true];
      }
      if (f.kind === 'crater') {
        const R = f.R, au = Math.abs(u); if (au > R + 6) return null;
        const bowl = au < R ? -f.dep * (1 - (au / R) ** 2) ** 2 : 0, rim = f.rim * Math.exp(-(((au - R) / 2.0) ** 2));
        return [bowl + rim - f.rim * Math.exp(-9), au > R - 1.5 && au < R + 1];
      }
      if (f.kind === 'ramp') { // long concave kicker, lip, landing slope
        const H = f.H, L = f.L;
        if (u < 0 || u > L + 18) return null;
        if (u <= L) { const t = u / L; return [H * t * t, false]; }
        if (u <= L + 1) return [H * (1 - 0.55 * (u - L)), true];
        return [H * 0.45 * (1 - ss((u - L - 1) / 17)), false];
      }
      return null;
    }
    rockyAt(x) { return this.featAt(x)[1]; }
    // difficulty ramp: 0 at start -> grows with distance
    diff(x) { return Math.min(1.6, Math.max(0, x) * this.map.grow); }
    raw(x) { return this.rawBase(x) + (this.map.feat ? this.featAt(x)[0] : 0); }
    rawBase(x) {
      const m = this.map; let y = 0; const d = this.diff(x);
      for (let k = 0; k < m.oct.length; k++) {
        const [a, w] = m.oct[k];
        const amp = a * (1 + d * (k === 0 ? 0.9 : 1.3));
        y += amp * vnoise(x / w, this.seed * 7 + k * 101);
      }
      if (m.quarry) { // terraced ledges (smooth risers)
        const t = vnoise(x / 26, this.seed + 999) * 3.0, k = Math.floor(t), f = t - k;
        const e = Math.min(1, Math.max(0, (f - 0.2) / 0.6)), st = e * e * (3 - 2 * e);
        y += (k + st) * 0.7;
      }
      return y;
    }
    h(x) {
      // flat start pad, blended into the noise
      const s = 12, e = 40;
      const base = this.raw(s);
      if (x <= s) return base;
      const r = this.raw(x);
      if (x >= e) return r;
      const t = (x - s) / (e - s), u = t * t * (3 - 2 * t);
      return base + (r - base) * u;
    }
    // smoothed sampled height (quarry steps need softening for the chain)
    hs(x) {
      return this.h(x);
    }
    slope(x) { return (this.hs(x + 0.25) - this.hs(x - 0.25)) / 0.5; }

    buildPickups() {
      // generated lazily in blocks of 200 m
      this.coins = []; this.fuels = []; this.signs = []; this.decor = []; this.genTo = 0;
      this.nextFuel = 110; this.fuelN = 0;
    }
    ensure(xMax) {
      while (this.genTo < xMax) {
        const x0 = this.genTo, x1 = x0 + 200; this.genTo = x1;
        // distance signs every 100 m
        for (let d = Math.ceil(Math.max(1, x0) / 100) * 100; d < x1; d += 100) this.signs.push({ x: d + 6, d });
        // fuel: canisters get rarer
        while (this.nextFuel < x1) {
          let fx = this.nextFuel; for (let k = 0; k < 80 && (Math.abs(this.slope(fx)) > 0.7 || (this.map.feat && this.rockyAt(fx))); k++) fx += 0.5;
          this.fuels.push({ x: fx, got: false });
          this.fuelN++;
          this.nextFuel += 150 + this.fuelN * 32 + hash(this.fuelN, this.seed + 5) * 60;
        }
        // coin groups
        let x = Math.max(x0, 22);
        let gi = Math.floor(x0 / 7);
        while (x < x1) {
          gi++;
          const r = hash(gi, this.seed + 17), r2 = hash(gi, this.seed + 31);
          const n = 4 + Math.floor(r * 5);
          const big = x / 1000;
          const val = r2 < 0.06 + Math.min(0.12, big * 0.03) ? 100 : (r2 < 0.32 + Math.min(0.2, big * 0.05) ? 25 : 5);
          for (let i = 0; i < n; i++) {
            const cx = x + i * 1.35;
            if (this.fuels.some(f => Math.abs(f.x - cx) < 3)) continue;
            this.coins.push({ x: cx, y: this.hs(cx) + 1.25, v: val, got: false });
          }
          x += n * 1.35 + 22 + r * 40;
        }
        // background decor sitting on the terrain line (drawn behind the ground)
        let dx = x0 + 4; let di = Math.floor(x0);
        while (dx < x1) {
          di++;
          const rr = hash(di, this.seed + 71);
          const kinds = this.map.decor;
          const k = kinds[Math.floor(hash(di, this.seed + 73) * kinds.length)];
          if (Math.abs(this.slope(dx)) < 0.55) this.decor.push({ x: dx, k, s: 0.8 + hash(di, this.seed + 79) * 0.5, flip: rr < 0.5 });
          dx += 7 + rr * 18;
        }
      }
    }
  }
  HC.Terrain = Terrain;
})(window.HC);
