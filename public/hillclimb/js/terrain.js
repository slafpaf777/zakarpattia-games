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
      this.map = map; this.seed = map.seed;
      this.buildPickups();
    }
    // difficulty ramp: 0 at start -> grows with distance
    diff(x) { return Math.min(1.6, Math.max(0, x) * this.map.grow); }
    raw(x) {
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
          this.fuels.push({ x: this.nextFuel, got: false });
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
