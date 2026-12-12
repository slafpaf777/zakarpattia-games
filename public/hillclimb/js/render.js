'use strict';
// Canvas renderer: sky, parallax, decor, terrain (textured soil + grass edge + tufts), pickups, vehicle, particles, HUD.
(function (HC) {
  const TEX = 64; // soil pattern pixels per metre
  const TAU = Math.PI * 2;
  class Renderer {
    constructor(canvas) {
      this.cv = canvas; this.g = canvas.getContext('2d', { alpha: false });
      this.mapCache = {}; this.vehCache = {}; this.signCache = new Map();
      this.coinSp = { 5: HC.makeCoin(5), 25: HC.makeCoin(25), 100: HC.makeCoin(100) };
      this.canSp = HC.makeCanister(); this.head = HC.makeHead();
      this.clouds = [HC.makeCloud(3), HC.makeCloud(8), HC.makeCloud(21)];
      this.resize();
    }
    resize() {
      const dpr = this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = this.W = window.innerWidth, H = this.H = window.innerHeight;
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
      this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
      this.u = Math.max(0.75, Math.min(1.7, Math.min(H / 390, W / 700)));
      this.dialCache = null; this.skyGrad = null;
    }
    mapAssets(m) {
      let a = this.mapCache[m.id];
      if (!a) {
        const soil = HC.makeSoil(m);
        a = this.mapCache[m.id] = {
          layers: HC.makeLayers(m), soil, pat: this.g.createPattern(soil, 'repeat'),
          tufts: [1, 2, 3, 4].map(k => HC.makeTuft(m, m.seed * 10 + k)), decor: {},
        };
        for (const k of new Set(m.decor)) a.decor[k] = HC.makeDecor(k, m);
        a.best = HC.makeFlag('Рекорд', ['#2b6bd6', '#f2c230']);
      }
      return a;
    }
    vehAssets(id) {
      let a = this.vehCache[id];
      if (!a) { const v = HC.vehicle(id); a = this.vehCache[id] = { body: HC.makeBody(id), wheels: v.wheels.map(w => HC.makeWheel(HC.WHEELTYPE[id], w.r)) }; }
      return a;
    }
    sign(d) { let s = this.signCache.get(d); if (!s) { s = HC.makeSign(d); this.signCache.set(d, s); } return s; }

    // world -> screen
    setCam(cam) { this.cam = cam; this.s = Math.min(this.H, this.W * 0.62) / cam.viewH; }
    sx(x) { return (x - this.cam.x) * this.s + this.W / 2; }
    sy(y) { return this.H / 2 - (y - this.cam.y) * this.s; }
    spr(sp, x, y, ang, scale, alpha) { // sprite at world pos, ang radians (CCW, y-up)
      const g = this.g, k = this.s * (scale || 1) / sp.px;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.translate(this.sx(x), this.sy(y)); if (ang) g.rotate(-ang); g.scale(k, k);
      if (alpha !== undefined) g.globalAlpha = alpha;
      g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
      if (alpha !== undefined) g.globalAlpha = 1;
    }

    drawBack(G, A, time) { // sky, sun, clouds, parallax hills (shared by driving and on-foot views)
      // parallax uses a FIXED reference scale (px per metre at base zoom), so layer offsets depend only on camera world x/y —
      // never on the speed-dependent zoom (that made mountains slide backwards when the car slowed down).
      const g = this.g, W = this.W, H = this.H, m = G.map, cam = G.cam, s = Math.min(H, W * 0.62) / 7.6, dpr = this.dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // sky
      if (!this.skyGrad || this.skyMap !== m.id) { const sg = g.createLinearGradient(0, 0, 0, H); sg.addColorStop(0, m.sky[0]); sg.addColorStop(0.55, m.sky[1]); sg.addColorStop(1, m.sky[2]); this.skyGrad = sg; this.skyMap = m.id; }
      g.fillStyle = this.skyGrad; g.fillRect(0, 0, W, H);
      if (m.moon) { // stars + Earth instead of sun and clouds
        if (!this.stars) { this.stars = HC.makeStars(7); this.earth = HC.makeEarth(); }
        const sw = this.stars.width * (H / 512) * 1.1, sh2 = H * 1.1; let x0 = -((cam.x * s * 0.015) % sw); if (x0 > 0) x0 -= sw;
        for (let x = x0; x < W; x += sw) g.drawImage(this.stars, x, -cam.yRel * s * 0.01 - H * 0.05, sw + 1, sh2);
        const ez = H * 0.27; g.drawImage(this.earth, W * 0.6 - ez / 2, H * 0.03 - Math.max(-H * 0.05, Math.min(H * 0.05, cam.yRel * s * 0.01)), ez, ez);
      } else this.drawSun(g, W, H, cam, s, time);
      for (const L of A.layers) {
        const lh = H * L.hFrac, k = lh / L.c.height, lw = L.c.width * k;
        const top = H * L.yFrac - lh + Math.max(-H * 0.2, Math.min(H * 0.25, cam.yRel * s * L.par * 0.6));
        let x0 = -((cam.x * s * L.par) % lw); if (x0 > 0) x0 -= lw;
        for (let x = x0; x < W; x += lw) g.drawImage(L.c, x, top, lw + 1, lh);
        if (top + lh < H) { g.fillStyle = L.base; g.fillRect(0, top + lh - 1, W, H - top - lh + 1); }
      }
    }
    drawSun(g, W, H, cam, s, time) {
      // sun glow
      const sxp = W * 0.8, syp = H * 0.16, sr = H * 0.5;
      const sun = g.createRadialGradient(sxp, syp, 0, sxp, syp, sr); sun.addColorStop(0, 'rgba(255,253,230,0.95)'); sun.addColorStop(0.08, 'rgba(255,250,215,0.85)'); sun.addColorStop(0.1, 'rgba(255,244,200,0.35)'); sun.addColorStop(1, 'rgba(255,244,200,0)');
      g.fillStyle = sun; g.fillRect(sxp - sr, 0, sr * 2, syp + sr);
      // clouds
      const cw = 3200 * (H / 400);
      for (let i = 0; i < 5; i++) {
        const c = this.clouds[i % 3]; if (!c) continue; const k = (0.45 + (i % 3) * 0.15) * H / 400;
        let x = (i * 700 * H / 400 - cam.x * s * 0.03 - time * 6 * (1 + i * 0.2)) % cw; if (x < -400 * k) x += cw;
        g.globalAlpha = 0.9; g.drawImage(c, x, H * (0.06 + (i * 0.07) % 0.22) - cam.yRel * s * 0.02, c.width * k, c.height * k); g.globalAlpha = 1;
      }
    }
    draw(G, time) {
      if (G.adv && G.adv.footActive) { HC.drawFoot(this, G, time); HC.drawIris(this, G); return; }
      const g = this.g, W = this.W, H = this.H, m = G.map, A = this.mapAssets(m), cam = G.cam;
      this.setCam(cam);
      const s = this.s, dpr = this.dpr;
      this.drawBack(G, A, time);
      // atmospheric haze at horizon
      const xl = cam.x - W / 2 / s - 2, xr = cam.x + W / 2 / s + 2;
      // decor behind the ground
      for (const d of G.terrain.decor) {
        if (d.x < xl - 4 || d.x > xr + 4) continue;
        const sp = A.decor[d.k]; if (!sp) continue;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const k = s * d.s / sp.px; g.translate(this.sx(d.x), this.sy(G.terrain.hs(d.x) - 0.2)); g.scale(d.flip ? -k : k, k);
        g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
      }
      // distance signs & record flag
      for (const sg of G.terrain.signs) if (sg.x > xl - 2 && sg.x < xr + 2) this.spr(this.sign(sg.d), sg.x, G.terrain.hs(sg.x) - 0.15);
      if (G.best > 20) { const bx = G.startX + G.best; if (bx > xl - 3 && bx < xr + 3) this.spr(A.best, bx, G.terrain.hs(bx) - 0.15); }
      // ---- terrain ----
      this.drawTerrain(G, A, xl, xr);
      // ---- pickups ----
      for (const f of G.terrain.fuels) if (!f.got && f.x > xl - 1 && f.x < xr + 1) { const y = G.terrain.hs(f.x) + 0.75 + Math.sin(time * 3 + f.x) * 0.08; this.spr(this.canSp, f.x, y, Math.sin(time * 2 + f.x) * 0.08, 1.15); }
      for (const c of G.terrain.coins) {
        if (c.got || c.x < xl - 1 || c.x > xr + 1) continue;
        const sp = this.coinSp[c.v], sc = Math.abs(Math.cos(time * 2.4 + c.x * 0.4));
        g.setTransform(dpr, 0, 0, dpr, 0, 0); const k = s / sp.px * (c.v === 100 ? 1.2 : 1);
        g.translate(this.sx(c.x), this.sy(c.y)); g.scale(k * Math.max(0.12, sc), k); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
      }
      if (G.adv) HC.advDriveBack(this, G, time);
      // ---- particles (smoke behind) ----
      this.drawParticles(G, 'smoke');
      // ---- vehicle ----
      if (G.car) this.drawCar(G);
      if (G.adv) HC.advDriveFront(this, G, time);
      this.drawParticles(G, 'dirt');
      this.drawParticles(G, 'spark');
      this.drawFloats(G);
      if (m.snow) this.drawSnow(G, time);
      if (G.state !== 'menu') this.drawHUD(G, time);
      if (G.adv) HC.drawIris(this, G);
    }
    drawFloats(G) {
      const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
      // floating world texts
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const t of G.floats) {
        const a = Math.min(1, (t.life) / 0.4); g.globalAlpha = a;
        const fsz = (t.big ? 26 : 18) * this.u; g.font = `900 ${fsz}px system-ui, -apple-system, Arial, sans-serif`;
        const x = t.screen ? W / 2 : this.sx(t.x), y = t.screen ? H * 0.3 - (1.6 - t.life) * 20 * this.u : this.sy(t.y);
        g.lineWidth = 5 * this.u; g.strokeStyle = 'rgba(30,15,5,0.9)'; g.strokeText(t.text, x, y); g.fillStyle = t.col || '#fff'; g.fillText(t.text, x, y);
      }
      g.globalAlpha = 1;
    }

    drawTerrain(G, A, xl, xr) {
      const g = this.g, s = this.s, dpr = this.dpr, T = G.terrain, m = G.map;
      const x0 = Math.floor(xl * 2) / 2, x1 = Math.ceil(xr * 2) / 2;
      const k = s / TEX;
      g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (this.W / 2 - this.cam.x * s), dpr * (this.H / 2 + this.cam.y * s));
      const pts = []; for (let x = x0; x <= x1 + 1e-6; x += 0.5) pts.push([x * TEX, -T.hs(x) * TEX]);
      const bottom = -(this.cam.y - this.H / s) * TEX;
      const path = new Path2D(); path.moveTo(pts[0][0], bottom); for (const p of pts) path.lineTo(p[0], p[1]); path.lineTo(pts[pts.length - 1][0], bottom); path.closePath();
      const top = new Path2D(); pts.forEach((p, i) => i ? top.lineTo(p[0], p[1]) : top.moveTo(p[0], p[1]));
      g.fillStyle = A.pat; g.fill(path);
      g.save(); g.clip(path);
      // depth shading: darker deeper down (gradient in screen space via a translucent band stack)
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 4.2 * TEX; g.stroke(top);
      g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1.8 * TEX; g.stroke(top);
      g.strokeStyle = m.soilDark; g.globalAlpha = 0.55; g.lineWidth = 1.25 * TEX; g.stroke(top); g.globalAlpha = 1;
      g.strokeStyle = m.grass[0]; g.lineWidth = 0.95 * TEX; g.stroke(top);
      // rocky faces: steep cliff segments and rubble/jagged features get bare rock instead of grass
      const rockF = (i) => { const sl = Math.abs(pts[i + 1][1] - pts[i][1]) / (0.5 * TEX); return sl > 1.2 || (m.feat && T.rockyAt(x0 + i * 0.5 + 0.25)); };
      const rockP = new Path2D(), grassP = new Path2D(); let anyRock = false, prevR = null;
      for (let i = 0; i < pts.length - 1; i++) {
        const r = rockF(i), P = r ? rockP : grassP; if (r) anyRock = true;
        if (r !== prevR) P.moveTo(pts[i][0], pts[i][1]); P.lineTo(pts[i + 1][0], pts[i + 1][1]); prevR = r;
      }
      if (anyRock) {
        const rc = m.snow ? ['#3e3a44', '#77727e', '#d9d4dd'] : m.quarry ? ['#4e3e30', '#8a735a', '#e2d2b6'] : m.moon ? ['#3a3c42', '#76787f', '#d0d2d8'] : ['#463c34', '#7d6e5e', '#cdbda4'];
        g.lineJoin = 'miter'; g.lineCap = 'round';
        g.strokeStyle = rc[0]; g.lineWidth = 3.0 * TEX; g.stroke(rockP);
        g.strokeStyle = rc[1]; g.lineWidth = 1.9 * TEX; g.stroke(rockP);
        g.save(); g.setLineDash([0.5 * TEX, 0.35 * TEX]); g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 0.07 * TEX;
        for (const dy of [0.35, 0.75, 1.1]) { g.save(); g.translate(0.15 * TEX, dy * TEX); g.stroke(rockP); g.restore(); } g.restore();
        g.strokeStyle = rc[2]; g.lineWidth = 0.3 * TEX; g.stroke(rockP);
      }
      g.restore();
      // grass / snow / gravel edge (not on bare rock faces: those get a thin gravel rim, grass ends in a lip at the cliff top)
      const gw = m.snow ? 0.62 : 0.5;
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = m.snow ? '#8fa9c6' : (m.quarry ? '#5d4d3e' : (m.moon ? '#3a3c42' : '#1f4a12')); g.lineWidth = (gw + 0.1) * TEX; g.stroke(grassP);
      g.strokeStyle = m.grass[1]; g.lineWidth = gw * TEX; g.stroke(grassP);
      g.save(); g.translate(0, -0.1 * TEX); g.strokeStyle = m.grass[2]; g.lineWidth = gw * 0.38 * TEX; g.stroke(grassP); g.restore();
      if (anyRock) { g.strokeStyle = 'rgba(25,15,8,0.55)'; g.lineWidth = 0.12 * TEX; g.stroke(rockP); }
      // tufts / snow lumps / pebbles
      for (let x = x0; x <= x1; x += 0.5) {
        const h = HC.hash(Math.round(x * 2), G.map.seed + 3);
        if (h > (m.quarry ? 0.2 : 0.4)) continue;
        if (Math.abs(T.slope(x)) > 1.0 || (m.feat && T.rockyAt(x))) continue;
        const sp = A.tufts[Math.floor(h * 40) % 4];
        const y = T.hs(x), a = Math.atan(T.slope(x));
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(this.sx(x), this.sy(y + 0.18)); g.rotate(-a);
        const kk = s / sp.px * (0.5 + h * 0.6); g.scale(kk, kk); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
      }
    }

    drawCar(G) {
      const g = this.g, c = G.car, dpr = this.dpr, s = this.s, VA = this.vehAssets(c.id), v = c.def;
      const ca = Math.cos(c.a), sa = Math.sin(c.a);
      const toW = (lx, ly) => [c.x + lx * ca - ly * sa, c.y + lx * sa + ly * ca];
      // soft ground shadow
      { const gy = G.terrain.hs(c.x), hgt = Math.max(0, c.y - gy - 0.6), a = Math.max(0, 0.32 - hgt * 0.06);
        if (a > 0.01) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); g.translate(this.sx(c.x), this.sy(gy)); g.rotate(-Math.atan(G.terrain.slope(c.x)));
          g.scale(1, 0.18); const r = 1.9 * s * (1 + hgt * 0.1), sg = g.createRadialGradient(0, 0, 0, 0, 0, r); sg.addColorStop(0, `rgba(20,10,0,${a})`); sg.addColorStop(1, 'rgba(20,10,0,0)');
          g.fillStyle = sg; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.restore(); } }
      // suspension struts
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = 'round';
      c.wheels.forEach((w, i) => {
        const wd = v.wheels[i], top = toW(wd.x * 0.92, wd.y + 0.62);
        const x0 = this.sx(top[0]), y0 = this.sy(top[1]), x1 = this.sx(w.x), y1 = this.sy(w.y);
        g.lineWidth = 0.16 * s; g.strokeStyle = '#1d1410'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        g.lineWidth = 0.1 * s; g.strokeStyle = '#6a7178'; g.stroke();
        // spring coil
        const n = 7, dx = (x1 - x0) / n, dy = (y1 - y0) / n, L = Math.hypot(dx, dy) || 1, px = -dy / L * 0.1 * s, py = dx / L * 0.1 * s;
        g.beginPath(); g.moveTo(x0, y0); for (let k = 1; k < n; k++) g.lineTo(x0 + dx * k + px * (k % 2 ? 1 : -1), y0 + dy * k + py * (k % 2 ? 1 : -1)); g.lineTo(x1, y1);
        g.lineWidth = 0.055 * s; g.strokeStyle = '#f2c230'; g.stroke();
      });
      // body
      if (c.empty && !VA.empty) VA.empty = HC.makeBody(c.id, true);
      if (!c.empty && VA.body.front) { // painted driver: body-back layer, head + torso (full-res), body-front layer (tub, wheel, windscreen)
        this.spr(VA.body, c.x, c.y, c.a);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(this.sx(c.x), this.sy(c.y)); g.rotate(-c.a); g.scale(s, s);
        HC.drawDriver(g, c.id, c.headOff[0], c.headOff[1], c.headOff[0] * 1.4 + (G.dead ? 0.5 : 0));
        this.spr(VA.body.front, c.x, c.y, c.a);
      } else {
        this.spr(c.empty ? VA.empty : VA.body, c.x, c.y, c.a);
        // head (spring-bobbing), origin = neck base (vector fallback while the painted sprites load)
        const nb = toW(v.head.x + c.headOff[0], v.head.y - 0.3 + c.headOff[1]);
        if (!c.empty) this.spr(this.head, nb[0], nb[1], c.a + c.headOff[0] * 1.4 + (G.dead ? 0.5 : 0), 1.12);
      }
      // wheels
      c.wheels.forEach((w, i) => this.spr(VA.wheels[i], w.x, w.y, w.a));
    }

    drawParticles(G, type) {
      const g = this.g, dpr = this.dpr, s = this.s;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const p of G.parts) {
        if (p.type !== type) continue;
        const a = p.life / p.max, x = this.sx(p.x), y = this.sy(p.y);
        if (type === 'smoke') { g.globalAlpha = a * 0.45; g.fillStyle = p.col; g.beginPath(); g.arc(x, y, p.size * s * (1.6 - a), 0, TAU); g.fill(); }
        else if (type === 'dirt') { g.globalAlpha = Math.min(1, a * 2); g.fillStyle = p.col; g.beginPath(); g.arc(x, y, p.size * s, 0, TAU); g.fill(); }
        else { g.globalAlpha = a; g.fillStyle = p.col; g.save(); g.translate(x, y); g.rotate(p.life * 6); const r = p.size * s; g.beginPath(); for (let k = 0; k < 8; k++) { const rr = k % 2 ? r * 0.35 : r; g.lineTo(Math.cos(k * Math.PI / 4) * rr, Math.sin(k * Math.PI / 4) * rr); } g.closePath(); g.fill(); g.restore(); }
      }
      g.globalAlpha = 1;
    }
    drawSnow(G, time) {
      const g = this.g, W = this.W, H = this.H; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 70; i++) {
        const sp = 20 + (i % 7) * 9, x = ((HC.hash(i, 5) * W * 1.3 - G.cam.x * this.s * (0.3 + (i % 5) * 0.12) + Math.sin(time + i) * 20) % (W * 1.3) + W * 1.3) % (W * 1.3) - W * 0.15;
        const y = ((HC.hash(i, 9) * H + time * sp * this.u) % (H + 20)) - 10; const r = (1 + (i % 3)) * this.u;
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
    }

    // ---------------- HUD ----------------
    text(t, x, y, size, col, align, base) {
      const g = this.g; g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
      g.textAlign = align || 'left'; g.textBaseline = base || 'middle'; g.lineJoin = 'round';
      g.lineWidth = Math.max(3, size * 0.22); g.strokeStyle = 'rgba(25,12,4,0.92)'; g.strokeText(t, x, y); g.fillStyle = col || '#fff'; g.fillText(t, x, y);
    }
    bar(x, y, w, h, frac, cols) {
      const g = this.g; HC.rr(g, x, y, w, h, h / 2); g.fillStyle = 'rgba(20,10,5,0.75)'; g.fill(); g.lineWidth = 2.5 * this.u; g.strokeStyle = '#1d1410'; g.stroke();
      if (frac > 0.005) { const fw = Math.max(h, (w - 4 * this.u) * frac); HC.rr(g, x + 2 * this.u, y + 2 * this.u, fw, h - 4 * this.u, (h - 4 * this.u) / 2);
        const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, cols[0]); gr.addColorStop(1, cols[1]); g.fillStyle = gr; g.fill();
        HC.rr(g, x + 5 * this.u, y + 3.5 * this.u, Math.max(0, fw - 6 * this.u), (h - 4 * this.u) * 0.32, 3 * this.u); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fill(); }
    }
    drawHUD(G, time) {
      const g = this.g, W = this.W, H = this.H, u = this.u, dpr = this.dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const pad = 12 * u + (G.safe ? G.safe.l : 0);
      // fuel
      const low = G.fuel < 0.22, blink = low && Math.floor(time * 4) % 2 === 0;
      const ck = 34 * u / this.canSp.px / 1.0; g.save(); g.translate(pad + 17 * u, 12 * u + 20 * u); g.scale(ck, ck); if (blink) g.globalAlpha = 0.35; g.drawImage(this.canSp.c, -this.canSp.ox * this.canSp.px, -this.canSp.oy * this.canSp.px); g.restore(); g.globalAlpha = 1;
      const fc = G.fuel > 0.5 ? ['#a8ff5a', '#3aa01e'] : G.fuel > 0.22 ? ['#ffe45a', '#d29a10'] : ['#ff7a5a', '#c4161c'];
      this.bar(pad + 40 * u, 21 * u, 150 * u, 20 * u, Math.max(0, G.fuel), fc);
      if (low) this.text('МАЛО ПАЛЬНОГО!', pad + 115 * u, 54 * u, 12 * u, blink ? '#ff6b5a' : '#ffd0c8', 'center');
      // coins
      const cs = this.coinSp[25], kc = 30 * u / cs.px / 0.8; g.save(); g.translate(pad + 17 * u, (low ? 82 : 66) * u); g.scale(kc, kc); g.drawImage(cs.c, -cs.ox * cs.px, -cs.oy * cs.px); g.restore();
      this.text(HC.fmt(HC.save.coins), pad + 40 * u, (low ? 82 : 66) * u, 22 * u, '#ffe27a');
      // distance + progress to record (top centre)
      const dist = Math.max(0, G.dist), bw = Math.min(260 * u, W * 0.3), bx = W / 2 - bw / 2;
      this.text(HC.fmt(dist) + ' м', W / 2, 22 * u, 26 * u, '#ffffff', 'center');
      const goal = G.best > 0 ? Math.max(G.best, dist) : (Math.floor(dist / 250) + 1) * 250;
      this.bar(bx, 40 * u, bw, 12 * u, Math.min(1, dist / goal), ['#7fd3ff', '#2b6bd6']);
      if (G.best > 0) { const fx = bx + bw * Math.min(1, G.best / Math.max(G.best, dist)); g.fillStyle = '#f2c230'; g.strokeStyle = '#1d1410'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(fx, 36 * u); g.lineTo(fx, 56 * u); g.stroke(); g.beginPath(); g.moveTo(fx, 36 * u); g.lineTo(fx + 12 * u, 40 * u); g.lineTo(fx, 44 * u); g.closePath(); g.fill(); g.stroke(); }
      if (G.airT > HC.AIR_MIN && !G.dead) { // live air-time coin counter
        const n = Math.round(G.airPend), pul = 1 + Math.min(0.35, G.airT * 0.04) + Math.sin(time * 14) * 0.03, fs = 19 * u * pul, ty = 74 * u;
        const t1 = 'Політ ' + G.airT.toFixed(1) + ' с ', t2 = '+' + HC.fmt(n);
        g.font = `900 ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`; const w1 = g.measureText(t1).width, w2 = g.measureText(t2).width, x0 = W / 2 - (w1 + w2 + fs * 1.1) / 2;
        this.text(t1, x0, ty, fs, '#bfe8ff', 'left');
        const cs2 = this.coinSp[25], kc2 = fs * 1.0 / cs2.px; g.save(); g.translate(x0 + w1 + fs * 0.5, ty); g.scale(kc2, kc2); g.drawImage(cs2.c, -cs2.ox * cs2.px, -cs2.oy * cs2.px); g.restore();
        this.text(t2, x0 + w1 + fs * 1.1, ty, fs, '#ffe27a', 'left');
      }
      // record + pause (top right)
      const pr = 22 * u, px = W - pad - pr - (G.safe ? G.safe.r : 0), py = 12 * u + pr;
      g.beginPath(); g.arc(px, py, pr, 0, TAU); const pg = g.createLinearGradient(0, py - pr, 0, py + pr); pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#b9c4cc'); g.fillStyle = pg; g.fill(); g.lineWidth = 3 * u; g.strokeStyle = '#1d1410'; g.stroke();
      g.fillStyle = '#2b2b2b'; HC.rr(g, px - 8 * u, py - 9 * u, 6 * u, 18 * u, 2 * u); g.fill(); HC.rr(g, px + 2 * u, py - 9 * u, 6 * u, 18 * u, 2 * u); g.fill();
      this.pauseRect = [px - pr - 8 * u, py - pr - 8 * u, pr * 2 + 16 * u, pr * 2 + 16 * u];
      const rx = px - pr - 12 * u;
      this.text(G.best > 0 ? 'Рекорд ' + HC.fmt(G.best) + ' м' : 'Рекорду ще нема', rx, 22 * u, 15 * u, '#ffe27a', 'right');
      this.text(G.map.name, rx, 44 * u, 12 * u, '#e6f2ff', 'right');
      // pedals
      this.pedal(G, 'brake'); this.pedal(G, 'gas');
      this.dials(G);
      if (G.adv) HC.advDriveHUD(this, G, time);
    }
    pedalRect(which) {
      const u = this.u, W = this.W, H = this.H, w = 92 * u, h = 124 * u, m = 14 * u;
      return which === 'brake' ? [m + (window.__safeL || 0), H - h - m, w, h] : [W - w - m - (window.__safeR || 0), H - h - m, w, h];
    }
    pedal(G, which) {
      const g = this.g, u = this.u, [x, y, w, h] = this.pedalRect(which), on = which === 'gas' ? G.input.gas : G.input.brake;
      g.save(); g.translate(x + w / 2, y + h); g.scale(1, on ? 0.94 : 1); g.translate(-w / 2, -h);
      if (on) { g.shadowColor = which === 'gas' ? 'rgba(120,255,90,0.8)' : 'rgba(255,90,70,0.8)'; g.shadowBlur = 16 * u; }
      HC.rr(g, 0, 0, w, h, 14 * u); const mg = g.createLinearGradient(0, 0, w, h); mg.addColorStop(0, '#f4f7f9'); mg.addColorStop(0.45, '#a9b4bc'); mg.addColorStop(0.55, '#c9d2d8'); mg.addColorStop(1, '#6f7a83');
      g.fillStyle = mg; g.fill(); g.shadowBlur = 0; g.lineWidth = 3.5 * u; g.strokeStyle = '#1d1410'; g.stroke();
      HC.rr(g, 8 * u, 8 * u, w - 16 * u, h - 42 * u, 9 * u); g.fillStyle = '#2b2e31'; g.fill();
      for (let k = 0; k < 6; k++) { HC.rr(g, 13 * u, 14 * u + k * ((h - 58 * u) / 6), w - 26 * u, 7 * u, 3.5 * u); g.fillStyle = '#4a5056'; g.fill(); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(15 * u, 14 * u + k * ((h - 58 * u) / 6), w - 30 * u, 2 * u); }
      this.text(which === 'gas' ? 'ГАЗ' : 'ГАЛЬМО', w / 2, h - 17 * u, (which === 'gas' ? 17 : 14) * u, which === 'gas' ? '#b6ff7a' : '#ffb0a0', 'center');
      if (on) { HC.rr(g, 0, 0, w, h, 14 * u); g.fillStyle = 'rgba(0,0,0,0.15)'; g.fill(); }
      g.restore();
    }
    dialFace(label, max, red, step) {
      const u = this.u, R = 44 * u, sz = Math.ceil((R + 6 * u) * 2), c = HC.cv(sz * this.dpr, sz * this.dpr), g = c.getContext('2d');
      g.scale(this.dpr, this.dpr); g.translate(sz / 2, sz / 2);
      g.beginPath(); g.arc(0, 0, R, 0, TAU); const bg = g.createRadialGradient(-R * 0.3, -R * 0.4, R * 0.1, 0, 0, R); bg.addColorStop(0, '#3b4148'); bg.addColorStop(1, '#14171a'); g.fillStyle = bg; g.fill();
      g.lineWidth = 5 * u; const rim = g.createLinearGradient(0, -R, 0, R); rim.addColorStop(0, '#f4f7f9'); rim.addColorStop(1, '#6f7a83'); g.strokeStyle = rim; g.stroke();
      g.beginPath(); g.arc(0, 0, R + 2.5 * u, 0, TAU); g.lineWidth = 2 * u; g.strokeStyle = '#1d1410'; g.stroke();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      if (red) { g.beginPath(); g.arc(0, 0, R * 0.8, a0 + (a1 - a0) * red, a1); g.lineWidth = 6 * u; g.strokeStyle = '#e3241b'; g.stroke(); }
      for (let v = 0; v <= max; v += step / 2) {
        const a = a0 + (a1 - a0) * v / max, major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
        g.beginPath(); g.moveTo(Math.cos(a) * R * (major ? 0.68 : 0.76), Math.sin(a) * R * (major ? 0.68 : 0.76)); g.lineTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86);
        g.lineWidth = (major ? 2.5 : 1.2) * u; g.strokeStyle = '#f0f0f0'; g.stroke();
        if (major) { g.font = `800 ${9 * u}px system-ui, Arial`; g.fillStyle = '#e8e8e8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5); }
      }
      g.font = `800 ${7 * u}px system-ui, Arial`; g.fillStyle = '#9fd3ff'; g.textAlign = 'center'; g.fillText(label, 0, R * 0.8);
      return { c, sz };
    }
    dials(G) {
      const g = this.g, u = this.u, W = this.W, H = this.H;
      if (!this.dialCache) this.dialCache = [this.dialFace('ОБЕРТИ', 8, 0.78, 1), this.dialFace('КМ/ГОД', 120, 0, 20)];
      const vals = [G.rpm * 8, Math.min(120, Math.abs(G.speed) * 3.6)], maxs = [8, 120];
      const cy = H - 52 * u;
      [W / 2 - 52 * u, W / 2 + 52 * u].forEach((cx, i) => {
        const d = this.dialCache[i]; g.drawImage(d.c, cx - d.sz / 2, cy - d.sz / 2, d.sz, d.sz);
        const a = Math.PI * 0.75 + Math.PI * 1.5 * Math.min(1, vals[i] / maxs[i]), R = 44 * u;
        g.beginPath(); g.moveTo(cx - Math.cos(a) * 8 * u, cy - Math.sin(a) * 8 * u); g.lineTo(cx + Math.cos(a) * R * 0.82, cy + Math.sin(a) * R * 0.82);
        g.lineWidth = 3.5 * u; g.strokeStyle = '#ff5a3c'; g.lineCap = 'round'; g.stroke();
        g.beginPath(); g.arc(cx, cy, 5 * u, 0, TAU); g.fillStyle = '#d4dae0'; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = '#1d1410'; g.stroke();
      });
      this.text(String(Math.round(vals[1])), W / 2 + 52 * u, cy + 21 * u, 12 * u, '#fff', 'center');
    }
  }
  HC.Renderer = Renderer;
})(window.HC);
