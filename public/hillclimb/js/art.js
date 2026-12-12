'use strict';
// All graphics are drawn in code (original art): vehicles, driver, wheels, pickups, decor, terrain textures, parallax layers.
(function (HC) {
  const PX = HC.PX, INK = '#1d1410';
  function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
  HC.cv = cv;
  function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }
  HC.rnd = rnd;
  // sprite canvas in metre units; origin (ox,oy) metres from the top-left
  function sprite(wm, hm, ox, oy, px, draw) {
    px = px || PX;
    const c = cv(wm * px, hm * px), g = c.getContext('2d');
    g.setTransform(px, 0, 0, px, ox * px, oy * px);
    g.lineJoin = 'round'; g.lineCap = 'round';
    draw(g);
    return { c, ox, oy, px, w: wm, h: hm };
  }
  HC.sprite = sprite;
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  HC.rr = rr;
  function fs(g, fill, lw, ink) { g.fillStyle = fill; g.fill(); if (lw) { g.lineWidth = lw; g.strokeStyle = ink || INK; g.stroke(); } }
  function lg(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => gr.addColorStop(s[0] !== undefined && typeof s !== 'string' ? s[0] : i / (stops.length - 1), typeof s === 'string' ? s : s[1])); return gr; }
  function circ(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }
  function tube(g, pts, w, col, hi) {
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.lineWidth = w + 0.05; g.strokeStyle = INK; g.stroke();
    g.lineWidth = w; g.strokeStyle = col; g.stroke();
    if (hi) { g.lineWidth = w * 0.3; g.strokeStyle = hi; g.stroke(); }
  }
  // vyshyvanka cross-stitch band
  function embroidery(g, x, y, w, h, bg, c1, c2) {
    g.save(); rr(g, x, y, w, h, 0.02); g.fillStyle = bg; g.fill(); g.clip();
    const st = h / 7;
    for (let i = 0; i * st < w + st; i++) {
      for (let j = 0; j < 7; j++) {
        const cx = (i % 8) - 4, cy = j - 3, d = Math.abs(cx) + Math.abs(cy);
        let col = null;
        if (d === 3) col = c1; else if (d === 1) col = c2; else if (d === 0) col = c1;
        if (j === 0 || j === 6) col = (i % 2) ? c2 : null;
        if (col) { g.fillStyle = col; g.fillRect(x + i * st + st * 0.12, y + j * st + st * 0.12, st * 0.76, st * 0.76); }
      }
    }
    g.restore();
    rr(g, x, y, w, h, 0.02); g.lineWidth = 0.025; g.strokeStyle = 'rgba(40,20,10,0.6)'; g.stroke();
  }

  // ---------------- driver ----------------
  const DRV_SPLIT = { split: true };
  // painted driver: two PNG layers (torso incl. gripping hand, head). Per-vehicle placement in chassis canvas coords (y down):
  // c = collar (neck join) point, s = metres per torso-PNG pixel, rot = torso tilt (radians, clockwise on screen).
  HC.DRV = {
    jeep:    { c: [-0.40, -0.80], s: 0.0023, rot: 0 },
    viz:     { c: [-0.10, -0.88], s: 0.0023, rot: 0 },
    tractor: { c: [-0.72, -1.06], s: 0.0023, rot: 0 },
    moto:    { c: [-0.15, -0.95], s: 0.0021, rot: -0.12 },
  };
  HC.DRV_N = [118, 22];        // collar anchor in driver_body.png (px)
  HC.DRV_HEAD_A = [79, 262];   // neck anchor in driver_head.png (px)
  HC.DRV_HEAD_K = 0.75;        // head px -> body px scale ratio
  HC.drv = { ready: false, head: new Image(), body: new Image() };
  (function () {
    const D = HC.drv; let n = 0;
    const done = () => {
      if (++n < 2) return;
      D.ready = true;
      try {
        if (window.__hc && window.__hc.R) window.__hc.R.vehCache = {}; // rebuild vehicle sprites in the split (driver-less) form
        if (HC.ui) { HC.ui.vp = {}; const m = document.getElementById('menu'); if (HC.ui.render && m && !m.classList.contains('hidden')) HC.ui.render(); }
      } catch (e) { console.error(e); }
    };
    D.head.onload = D.body.onload = done;
    D.head.onerror = D.body.onerror = () => console.warn('driver sprite failed to load; using vector driver');
    D.head.src = 'img/driver_head.png?v=1'; D.body.src = 'img/driver_body.png?v=1';
  })();
  // draws head (behind) + torso in chassis canvas coords (origin = chassis, y down, 1 unit = 1 m). hx,hy: head spring offset (y up), tilt: head rotation (CCW)
  HC.drawDriver = function (g, id, hx, hy, tilt) {
    const D = HC.drv, P = HC.DRV[id]; if (!D.ready || !P) return;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const N = HC.DRV_N, A = HC.DRV_HEAD_A, hk = P.s * HC.DRV_HEAD_K;
    g.save(); g.translate(P.c[0] + hx, P.c[1] - Math.min(hy, 0.04)); g.rotate(-tilt); g.scale(hk, hk); g.drawImage(D.head, -A[0], -A[1]); g.restore();
    g.save(); g.translate(P.c[0], P.c[1]); g.rotate(P.rot - hx * 0.4); g.scale(P.s, P.s); g.drawImage(D.body, -N[0], -N[1]); g.restore();
  };
  // p: {hip:[x,y], sh:[x,y], hand:[x,y], knee, foot, legs:boolean}
  function driverTorso(g, p) {
    if (HC._noDriver) return; // adventure: driver has stepped out
    const [hx, hy] = p.hip, [sx, sy] = p.sh;
    if (p.legs) {
      tube(g, [p.hip, p.knee, p.foot], 0.17, '#2c3442', 'rgba(255,255,255,0.12)');
      rr(g, p.foot[0] - 0.08, p.foot[1] - 0.06, 0.26, 0.13, 0.05); fs(g, '#1c1612', 0.03);
    }
    // painted driver sprites: the torso + head are drawn at full resolution by HC.drawDriver between the "back" and "front" body layers
    if (HC._drvMode === 'back') throw DRV_SPLIT;
    if (HC._drvMode === 'front') { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); return; }
    // torso (shirt) + keptar vest
    g.beginPath();
    g.moveTo(hx - 0.16, hy + 0.04); g.lineTo(sx - 0.17, sy); g.quadraticCurveTo(sx, sy - 0.1, sx + 0.17, sy);
    g.lineTo(hx + 0.18, hy + 0.04); g.closePath();
    fs(g, lg(g, sx, sy, hx, hy, ['#ffffff', '#e8e1d2']), 0.045);
    g.beginPath(); g.moveTo(hx - 0.15, hy + 0.02); g.lineTo(sx - 0.15, sy + 0.04); g.lineTo(sx - 0.02, sy + 0.02); g.lineTo(hx + 0.0, hy + 0.02); g.closePath();
    fs(g, lg(g, sx, sy, hx, hy, ['#b5432a', '#7c2615']), 0.03);
    // vest ornaments
    g.fillStyle = '#f2c14e'; for (let k = 0; k < 4; k++) { const t = 0.2 + k * 0.2; circ(g, sx - 0.11 + (hx - sx) * t, sy + 0.04 + (hy - sy) * t, 0.022); g.fill(); }
    g.fillStyle = '#2b6e3b'; for (let k = 0; k < 3; k++) { const t = 0.3 + k * 0.2; circ(g, sx - 0.06 + (hx - sx) * t, sy + 0.04 + (hy - sy) * t, 0.016); g.fill(); }
    // collar embroidery
    g.fillStyle = '#c4161c'; for (let k = 0; k < 5; k++) g.fillRect(sx + 0.03 + k * 0.022, sy + 0.0 + (k % 2) * 0.02, 0.018, 0.018);
    // arm
    const ex = (sx + p.hand[0]) / 2 + 0.02, ey = (sy + p.hand[1]) / 2 + 0.12;
    tube(g, [[sx + 0.03, sy + 0.06], [ex, ey], p.hand], 0.13, '#f7f3ea');
    g.fillStyle = '#c4161c'; circ(g, p.hand[0] - 0.06, p.hand[1] + 0.01, 0.05); g.fill();
    circ(g, p.hand[0], p.hand[1], 0.07); fs(g, '#f2c39b', 0.03);
  }
  // head sprite, origin = neck base; faces right
  HC.makeHead = function () {
    return sprite(0.9, 0.95, 0.42, 0.72, PX, (g) => {
      // neck
      rr(g, -0.06, -0.14, 0.13, 0.17, 0.04); fs(g, '#e9b48a', 0.035);
      const cy = -0.3;
      // hair back
      g.beginPath(); g.arc(-0.06, cy, 0.25, Math.PI * 0.55, Math.PI * 1.35); fs(g, '#3a2616', 0.04);
      // face
      circ(g, 0.0, cy, 0.24); fs(g, lg(g, -0.2, cy - 0.2, 0.2, cy + 0.2, ['#ffd8b5', '#f0b48a']), 0.045);
      // ear
      g.beginPath(); g.ellipse(-0.11, cy + 0.02, 0.05, 0.07, 0, 0, Math.PI * 2); fs(g, '#eaa985', 0.03);
      // cheek
      g.fillStyle = 'rgba(235,95,80,0.35)'; circ(g, 0.1, cy + 0.08, 0.06); g.fill();
      // eye
      g.beginPath(); g.ellipse(0.11, cy - 0.04, 0.065, 0.08, 0, 0, Math.PI * 2); fs(g, '#fff', 0.025);
      circ(g, 0.135, cy - 0.035, 0.035); g.fillStyle = '#2a1a10'; g.fill();
      circ(g, 0.145, cy - 0.05, 0.012); g.fillStyle = '#fff'; g.fill();
      // brow
      g.beginPath(); g.moveTo(0.05, cy - 0.14); g.quadraticCurveTo(0.12, cy - 0.17, 0.18, cy - 0.13); g.lineWidth = 0.03; g.strokeStyle = '#2a1a10'; g.stroke();
      // nose
      g.beginPath(); g.ellipse(0.225, cy + 0.02, 0.06, 0.05, 0.2, 0, Math.PI * 2); fs(g, '#f3a882', 0.03);
      // Hutsul moustache
      g.beginPath(); g.moveTo(0.22, cy + 0.07);
      g.bezierCurveTo(0.12, cy + 0.06, 0.06, cy + 0.12, 0.02, cy + 0.07);
      g.bezierCurveTo(0.06, cy + 0.17, 0.18, cy + 0.15, 0.22, cy + 0.11);
      g.bezierCurveTo(0.27, cy + 0.15, 0.34, cy + 0.12, 0.33, cy + 0.06);
      g.bezierCurveTo(0.3, cy + 0.1, 0.26, cy + 0.06, 0.22, cy + 0.07); fs(g, '#2b1a0e', 0.02);
      // kresania hat: brim, crown, bead band, feather
      g.save(); g.translate(0, cy - 0.16); g.rotate(-0.12);
      g.beginPath(); g.ellipse(0, 0.02, 0.33, 0.06, 0, 0, Math.PI * 2); fs(g, '#1e1b1a', 0.035);
      g.beginPath(); g.moveTo(-0.19, 0.02); g.lineTo(-0.16, -0.17); g.quadraticCurveTo(0, -0.21, 0.16, -0.17); g.lineTo(0.19, 0.02); g.closePath();
      fs(g, lg(g, -0.2, -0.2, 0.2, 0, ['#3b3633', '#141211']), 0.035);
      g.fillStyle = '#d42a1c'; g.fillRect(-0.18, -0.06, 0.36, 0.05);
      const bc = ['#f2c14e', '#2b9a4a', '#2b6bd6', '#ffffff'];
      for (let k = 0; k < 9; k++) { g.fillStyle = bc[k % 4]; circ(g, -0.16 + k * 0.04, -0.035, 0.013); g.fill(); }
      // feather + kytytsia (pompon)
      g.beginPath(); g.moveTo(-0.15, -0.07); g.quadraticCurveTo(-0.32, -0.3, -0.38, -0.42); g.quadraticCurveTo(-0.26, -0.3, -0.12, -0.12);
      fs(g, lg(g, -0.38, -0.42, -0.12, -0.07, ['#2b6bd6', '#f2c14e', '#c4161c']), 0.02);
      circ(g, -0.18, -0.08, 0.04); fs(g, '#c4161c', 0.02);
      g.restore();
    });
  };

  // ---------------- wheels ----------------
  HC.makeWheel = function (type, r) {
    const R = r + 0.04;
    return sprite(R * 2, R * 2, R, R, PX, (g) => {
      if (type === 'wood') {
        circ(g, 0, 0, r); fs(g, '#3b3330', 0.05);
        circ(g, 0, 0, r - 0.06); fs(g, lg(g, 0, -r, 0, r, ['#c98d4d', '#8b5a2b']), 0.035);
        circ(g, 0, 0, r - 0.15); fs(g, '#5b3a1f', 0.03);
        for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; tube(g, [[Math.cos(a) * 0.08, Math.sin(a) * 0.08], [Math.cos(a) * (r - 0.13), Math.sin(a) * (r - 0.13)]], 0.05, '#b47a3e'); }
        circ(g, 0, 0, 0.11); fs(g, lg(g, -0.1, -0.1, 0.1, 0.1, ['#9a9a9a', '#4a4a4a']), 0.03);
        for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.fillStyle = '#222'; circ(g, Math.cos(a) * (r - 0.03), Math.sin(a) * (r - 0.03), 0.015); g.fill(); }
        return;
      }
      const lugs = type === 'tractor' ? 14 : (type === 'moto' ? 22 : 18);
      // tread
      g.fillStyle = '#1e1e1e';
      for (let k = 0; k < lugs; k++) {
        const a = k * Math.PI * 2 / lugs; g.save(); g.rotate(a);
        if (type === 'tractor') { g.beginPath(); g.moveTo(r - 0.06, -0.09); g.lineTo(r + 0.05, -0.05); g.lineTo(r + 0.05, 0.05); g.lineTo(r - 0.06, 0.09); g.closePath(); fs(g, '#222', 0.03); }
        else { rr(g, r - 0.05, -0.045, 0.085, 0.09, 0.02); fs(g, '#242424', 0.02); }
        g.restore();
      }
      circ(g, 0, 0, r); fs(g, '#2b2b2b', 0.045);
      const rg = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); rg.addColorStop(0, '#4a4a4a'); rg.addColorStop(1, '#1a1a1a');
      circ(g, 0, 0, r - 0.03); g.fillStyle = rg; g.fill();
      // sidewall ring
      g.beginPath(); g.arc(0, 0, r - 0.09, Math.PI * 1.1, Math.PI * 1.6); g.lineWidth = 0.025; g.strokeStyle = 'rgba(255,255,255,0.18)'; g.stroke();
      const rimR = type === 'moto' ? r - 0.07 : r * (type === 'tractor' ? 0.6 : 0.62);
      const chrome = g.createRadialGradient(-rimR * 0.4, -rimR * 0.4, rimR * 0.05, 0, 0, rimR);
      if (type === 'tractor') { chrome.addColorStop(0, '#fff3a6'); chrome.addColorStop(0.6, '#f2c230'); chrome.addColorStop(1, '#b8860b'); }
      else { chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(0.45, '#d4dae0'); chrome.addColorStop(0.8, '#8c96a0'); chrome.addColorStop(1, '#5d6670'); }
      if (type === 'moto') {
        circ(g, 0, 0, rimR); g.lineWidth = 0.05; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.035; g.strokeStyle = '#c9d1d8'; g.stroke();
        g.lineWidth = 0.012; g.strokeStyle = '#d8dee4';
        for (let k = 0; k < 18; k++) { const a = k * Math.PI / 9; g.beginPath(); g.moveTo(Math.cos(a + 0.4) * 0.05, Math.sin(a + 0.4) * 0.05); g.lineTo(Math.cos(a) * rimR, Math.sin(a) * rimR); g.stroke(); }
        circ(g, 0, 0, 0.07); fs(g, chrome, 0.03);
        return;
      }
      circ(g, 0, 0, rimR); fs(g, chrome, 0.04);
      circ(g, 0, 0, rimR * 0.78); g.lineWidth = 0.02; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
      // holes / spokes
      for (let k = 0; k < 5; k++) {
        const a = k * Math.PI * 2 / 5; g.save(); g.rotate(a);
        g.beginPath(); g.ellipse(rimR * 0.52, 0, rimR * 0.2, rimR * 0.14, 0, 0, Math.PI * 2);
        fs(g, type === 'tractor' ? '#7a5a08' : '#39424c', 0.02);
        g.restore();
      }
      circ(g, 0, 0, rimR * 0.28); fs(g, type === 'tractor' ? '#e0b020' : '#eef2f5', 0.025);
      for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5 + 0.6; circ(g, Math.cos(a) * rimR * 0.17, Math.sin(a) * rimR * 0.17, 0.018); g.fillStyle = '#555'; g.fill(); }
      // specular
      g.beginPath(); g.arc(0, 0, rimR * 0.9, Math.PI * 1.15, Math.PI * 1.45); g.lineWidth = 0.03; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke();
    });
  };

  // ---------------- vehicle bodies (canvas coords, y down, origin = chassis origin) ----------------
  const BODY = {};
  BODY.jeep = (g) => {
    // antenna + spare + roll bar + underbody (behind)
    g.lineWidth = 0.03; g.strokeStyle = INK; g.beginPath(); g.moveTo(-1.42, -0.3); g.quadraticCurveTo(-1.55, -1.0, -1.78, -1.7); g.stroke();
    circ(g, -1.78, -1.72, 0.055); fs(g, '#e0261b', 0.025);
    circ(g, -1.72, -0.12, 0.37); fs(g, '#262626', 0.045); circ(g, -1.72, -0.12, 0.21); fs(g, '#b9c1c8', 0.03); circ(g, -1.72, -0.12, 0.07); fs(g, '#d42a1c', 0.02);
    rr(g, -1.45, 0.12, 2.95, 0.16, 0.05); fs(g, '#2a2a2a', 0.04);
    tube(g, [[-1.32, -0.25], [-1.2, -1.02], [-0.86, -1.06], [-0.76, -0.25]], 0.09, '#3a3f45', 'rgba(255,255,255,0.35)');
    // seat back
    rr(g, -0.7, -0.75, 0.16, 0.52, 0.06); fs(g, '#3b2a20', 0.04);
    driverTorso(g, { hip: [-0.33, -0.33], sh: [-0.3, -0.72], hand: [0.18, -0.55] });
    // steering wheel
    g.save(); g.translate(0.24, -0.52); g.rotate(-0.5); g.beginPath(); g.ellipse(0, 0, 0.05, 0.17, 0, 0, Math.PI * 2); g.lineWidth = 0.09; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.05; g.strokeStyle = '#333'; g.stroke(); g.restore();
    tube(g, [[0.24, -0.52], [0.45, -0.3]], 0.05, '#444');
    // tub
    g.beginPath();
    g.moveTo(-1.62, -0.3); g.lineTo(0.5, -0.3); g.lineTo(0.64, -0.36);
    g.quadraticCurveTo(1.2, -0.36, 1.52, -0.25); g.quadraticCurveTo(1.68, -0.2, 1.68, -0.02); g.lineTo(1.68, 0.17);
    g.quadraticCurveTo(1.68, 0.25, 1.6, 0.25);
    g.arc(1.06, 0.52, 0.62, -0.45, -2.69, true);
    g.lineTo(-0.47, 0.25);
    g.arc(-1.02, 0.52, 0.62, -0.45, -2.69, true);
    g.lineTo(-1.62, 0.25); g.closePath();
    const body = lg(g, 0, -0.36, 0, 0.3, [[0, '#ff6a45'], [0.35, '#e8321f'], [1, '#8f1510']]);
    g.save(); g.fillStyle = body; g.fill(); g.clip();
    // panel shading + highlight
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(-1.62, -0.34, 3.3, 0.07);
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(-1.62, 0.08, 3.3, 0.3);
    embroidery(g, -1.5, -0.2, 1.9, 0.14, '#f6ecd6', '#c4161c', '#1d1410');
    // door gap + hood vents
    g.strokeStyle = 'rgba(40,0,0,0.55)'; g.lineWidth = 0.025;
    g.beginPath(); g.moveTo(0.42, -0.3); g.lineTo(0.42, 0.2); g.stroke();
    for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(0.85 + k * 0.12, -0.3); g.lineTo(0.8 + k * 0.12, -0.2); g.stroke(); }
    g.restore();
    g.lineWidth = 0.055; g.strokeStyle = INK; g.stroke();
    // wheel arch flares
    g.lineWidth = 0.09; g.strokeStyle = '#2a2a2a';
    g.beginPath(); g.arc(1.06, 0.52, 0.66, -0.4, -2.74, true); g.stroke();
    g.beginPath(); g.arc(-1.02, 0.52, 0.66, -0.4, -2.74, true); g.stroke();
    // bumpers, lights, exhaust
    rr(g, 1.55, 0.06, 0.24, 0.16, 0.05); fs(g, '#3a3a3a', 0.04);
    rr(g, -1.78, 0.06, 0.22, 0.16, 0.05); fs(g, '#3a3a3a', 0.04);
    circ(g, 1.6, -0.12, 0.085); fs(g, g.createRadialGradient(1.62, -0.14, 0.01, 1.6, -0.12, 0.09), 0.03);
    { const hl = g.createRadialGradient(1.62, -0.14, 0.01, 1.6, -0.12, 0.09); hl.addColorStop(0, '#fffde8'); hl.addColorStop(1, '#ffc22e'); circ(g, 1.6, -0.12, 0.085); fs(g, hl, 0.03); }
    rr(g, -1.66, -0.24, 0.07, 0.12, 0.02); fs(g, '#ff8c1a', 0.02);
    tube(g, [[-1.5, 0.26], [-1.75, 0.27]], 0.06, '#8a8f95', 'rgba(255,255,255,0.4)');
    // windscreen
    g.beginPath(); g.moveTo(0.52, -0.33); g.lineTo(0.3, -0.98); g.lineTo(0.2, -0.98); g.lineTo(0.4, -0.33); g.closePath();
    g.fillStyle = 'rgba(170,220,255,0.45)'; g.fill();
    tube(g, [[0.52, -0.33], [0.3, -1.0]], 0.055, '#3a3f45', 'rgba(255,255,255,0.3)');
  };
  BODY.viz = (g) => {
    // hay in the back
    g.beginPath(); g.moveTo(-1.6, -0.4); g.quadraticCurveTo(-1.55, -1.0, -1.05, -0.95); g.quadraticCurveTo(-0.7, -0.92, -0.55, -0.4); g.closePath();
    fs(g, lg(g, 0, -1, 0, -0.4, ['#f6d65e', '#c99a2a']), 0.045);
    g.strokeStyle = 'rgba(120,80,10,0.6)'; g.lineWidth = 0.02;
    for (let k = 0; k < 12; k++) { g.beginPath(); const x = -1.5 + k * 0.08; g.moveTo(x, -0.45); g.quadraticCurveTo(x + 0.05, -0.7, x - 0.03, -0.9 + Math.abs(k - 6) * 0.02); g.stroke(); }
    // engine + chimney
    tube(g, [[1.25, -0.4], [1.25, -1.0]], 0.1, '#55595e', 'rgba(255,255,255,0.3)');
    rr(g, 1.15, -1.08, 0.2, 0.1, 0.03); fs(g, '#3a3d40', 0.035);
    rr(g, 0.72, -0.52, 0.72, 0.52, 0.08); fs(g, lg(g, 0, -0.5, 0, 0, ['#4fa35a', '#2d6b36']), 0.05);
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 5; k++) g.fillRect(0.8 + k * 0.11, -0.42, 0.05, 0.3);
    circ(g, 0.82, -0.2, 0.17); fs(g, '#9aa1a8', 0.04); circ(g, 0.82, -0.2, 0.05); fs(g, '#444', 0.02);
    // bench + driver with legs
    rr(g, -0.42, -0.42, 0.5, 0.1, 0.03); fs(g, '#7a4a22', 0.035);
    driverTorso(g, { hip: [-0.12, -0.42], sh: [-0.06, -0.82], hand: [0.5, -0.62], knee: [0.28, -0.45], foot: [0.35, -0.12], legs: true });
    tube(g, [[0.5, -0.62], [0.8, -0.45]], 0.05, '#3a3a3a');
    // wooden box
    g.beginPath(); g.moveTo(-1.62, -0.45); g.lineTo(0.72, -0.45); g.lineTo(0.72, 0.2); g.lineTo(-1.5, 0.2); g.closePath();
    g.save(); g.fillStyle = lg(g, 0, -0.45, 0, 0.2, ['#d69a5a', '#9a6131']); g.fill(); g.clip();
    g.strokeStyle = 'rgba(60,30,10,0.6)'; g.lineWidth = 0.025;
    for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(-1.7, -0.45 + k * 0.22); g.lineTo(0.8, -0.45 + k * 0.22); g.stroke(); }
    g.strokeStyle = 'rgba(80,40,10,0.25)'; g.lineWidth = 0.012;
    for (let k = 0; k < 30; k++) { const y = -0.42 + (k % 9) * 0.07; g.beginPath(); g.moveTo(-1.6 + k * 0.08, y); g.lineTo(-1.3 + k * 0.08, y + 0.01); g.stroke(); }
    // painted Hutsul flowers
    const fl = (x, y, c) => { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.fillStyle = c; circ(g, x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05, 0.035); g.fill(); } g.fillStyle = '#f2c14e'; circ(g, x, y, 0.03); g.fill(); };
    fl(-1.1, -0.13, '#c4161c'); fl(-0.6, -0.13, '#2b6bd6'); fl(-0.1, -0.13, '#c4161c'); fl(0.4, -0.13, '#2b9a4a');
    g.restore();
    g.lineWidth = 0.055; g.strokeStyle = INK; g.stroke();
    // iron corner straps
    g.fillStyle = '#3a3a3a'; [-1.55, 0.62].forEach(x => { rr(g, x, -0.47, 0.08, 0.68, 0.02); fs(g, '#3d3d3d', 0.03); });
    rr(g, -1.6, 0.16, 2.3, 0.1, 0.03); fs(g, '#5a3a1e', 0.035);
    tube(g, [[0.72, 0.15], [1.45, 0.05]], 0.07, '#4a4a4a');
  };
  BODY.tractor = (g) => {
    // exhaust
    tube(g, [[0.98, -0.5], [0.98, -1.38]], 0.1, '#55595e', 'rgba(255,255,255,0.35)');
    rr(g, 0.9, -1.47, 0.17, 0.1, 0.03); fs(g, '#2e3135', 0.035);
    // cabin frame (behind driver)
    tube(g, [[-1.08, -0.3], [-1.08, -1.72]], 0.09, '#2f7d2c', 'rgba(255,255,255,0.3)');
    rr(g, -1.28, -1.84, 1.48, 0.13, 0.05); fs(g, lg(g, 0, -1.84, 0, -1.7, ['#5bc456', '#2f7d2c']), 0.045);
    // seat + driver
    rr(g, -0.85, -0.95, 0.14, 0.5, 0.05); fs(g, '#2a2a2a', 0.04);
    driverTorso(g, { hip: [-0.6, -0.5], sh: [-0.55, -0.95], hand: [-0.12, -0.8], knee: [-0.15, -0.5], foot: [-0.05, -0.2], legs: true });
    g.save(); g.translate(-0.1, -0.86); g.rotate(-0.9); g.beginPath(); g.ellipse(0, 0, 0.05, 0.16, 0, 0, Math.PI * 2); g.lineWidth = 0.09; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.05; g.strokeStyle = '#333'; g.stroke(); g.restore();
    tube(g, [[-0.1, -0.86], [0.1, -0.5]], 0.05, '#444');
    // front cabin post
    tube(g, [[0.12, -0.5], [0.12, -1.72]], 0.08, '#2f7d2c', 'rgba(255,255,255,0.3)');
    // rear mudguard
    g.beginPath(); g.arc(-0.85, 0.38, 0.92, Math.PI * 1.03, Math.PI * 1.97); g.arc(-0.85, 0.38, 0.78 + 0.02, Math.PI * 1.97, Math.PI * 1.03, true); g.closePath();
    fs(g, lg(g, 0, -0.6, 0, 0.3, ['#5bc456', '#2a7027']), 0.05);
    // hood / body
    g.beginPath(); g.moveTo(-0.05, -0.55); g.lineTo(1.45, -0.6); g.quadraticCurveTo(1.68, -0.6, 1.7, -0.4); g.lineTo(1.72, 0.2); g.lineTo(1.6, 0.25);
    g.arc(1.18, 0.62, 0.52, -0.6, -2.5, true); g.lineTo(0.3, 0.3); g.lineTo(-0.05, 0.3); g.closePath();
    g.save(); g.fillStyle = lg(g, 0, -0.6, 0, 0.3, [[0, '#6fd86a'], [0.4, '#36a032'], [1, '#1f5e1d']]); g.fill(); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-0.1, -0.62, 1.9, 0.07);
    g.fillStyle = '#f2c230'; g.fillRect(-0.1, -0.2, 1.9, 0.06);
    g.fillStyle = 'rgba(0,0,0,0.3)'; for (let k = 0; k < 6; k++) g.fillRect(0.2 + k * 0.14, -0.45, 0.06, 0.18);
    g.restore(); g.lineWidth = 0.055; g.strokeStyle = INK; g.stroke();
    // grille + light
    rr(g, 1.62, -0.42, 0.14, 0.5, 0.04); fs(g, lg(g, 1.6, 0, 1.78, 0, ['#e8edf0', '#8a949c']), 0.035);
    { const hl = g.createRadialGradient(1.5, -0.42, 0.01, 1.5, -0.4, 0.08); hl.addColorStop(0, '#fffde8'); hl.addColorStop(1, '#ffc22e'); circ(g, 1.5, -0.4, 0.075); fs(g, hl, 0.03); }
    // chassis rails + front weights
    rr(g, -0.2, 0.18, 1.8, 0.14, 0.04); fs(g, '#2d2d2d', 0.04);
    for (let k = 0; k < 4; k++) { rr(g, 1.72, -0.15 + k * 0.1, 0.12, 0.09, 0.02); fs(g, '#3a3a3a', 0.025); }
  };
  BODY.moto = (g) => {
    // rear fender + exhaust
    g.beginPath(); g.arc(-0.82, 0.42, 0.55, Math.PI * 1.1, Math.PI * 1.7); g.lineWidth = 0.14; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.09; g.strokeStyle = '#c3221a'; g.stroke();
    tube(g, [[-0.2, 0.1], [-0.6, 0.18], [-1.15, 0.05]], 0.1, '#bfc6cc', 'rgba(255,255,255,0.7)');
    // frame
    tube(g, [[-0.82, 0.42], [-0.2, -0.05], [0.5, -0.5]], 0.08, '#2a2a2a');
    tube(g, [[-0.82, 0.42], [-0.6, -0.35]], 0.06, '#2a2a2a');
    // engine
    rr(g, -0.32, -0.12, 0.6, 0.38, 0.08); fs(g, lg(g, 0, -0.1, 0, 0.26, ['#c9cfd4', '#6b7378']), 0.045);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.02; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(-0.28 + k * 0.14, -0.1); g.lineTo(-0.28 + k * 0.14, 0.22); g.stroke(); }
    // seat
    rr(g, -0.9, -0.5, 0.75, 0.14, 0.06); fs(g, '#222', 0.04);
    // driver with legs
    driverTorso(g, { hip: [-0.38, -0.5], sh: [-0.12, -0.9], hand: [0.4, -0.72], knee: [0.12, -0.38], foot: [0.0, -0.02], legs: true });
    // tank
    g.beginPath(); g.moveTo(-0.15, -0.38); g.quadraticCurveTo(-0.1, -0.62, 0.2, -0.62); g.quadraticCurveTo(0.45, -0.6, 0.48, -0.42); g.lineTo(0.3, -0.25); g.lineTo(-0.1, -0.25); g.closePath();
    fs(g, lg(g, 0, -0.62, 0, -0.25, ['#ff6a45', '#c3221a', '#7a120c']), 0.05);
    g.save(); g.clip(); embroidery(g, -0.12, -0.48, 0.6, 0.09, '#f6ecd6', '#c4161c', '#1d1410'); g.restore();
    // fork, handlebar, light
    tube(g, [[0.9, 0.42], [0.52, -0.68]], 0.08, '#d4dae0', 'rgba(255,255,255,0.8)');
    tube(g, [[0.52, -0.68], [0.36, -0.78]], 0.06, '#2a2a2a');
    { const hl = g.createRadialGradient(0.7, -0.5, 0.01, 0.68, -0.48, 0.11); hl.addColorStop(0, '#fffde8'); hl.addColorStop(1, '#ffc22e'); g.beginPath(); g.ellipse(0.68, -0.47, 0.09, 0.11, 0.3, 0, Math.PI * 2); fs(g, hl, 0.035); }
    g.beginPath(); g.arc(0.9, 0.42, 0.53, Math.PI * 1.25, Math.PI * 1.75); g.lineWidth = 0.12; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.075; g.strokeStyle = '#c3221a'; g.stroke();
  };
  // exhaust outlets (canvas coords)
  HC.EXHAUST = { jeep: [-1.78, 0.27], viz: [1.25, -1.08], tractor: [0.98, -1.47], moto: [-1.17, 0.05] };
  HC.WHEELTYPE = { jeep: 'chrome', viz: 'wood', tractor: 'tractor', moto: 'moto' };
  HC.makeBody = (id, empty) => {
    if (!empty && HC.drv.ready) { // split into the layers behind and in front of the (separately drawn) driver
      const mk = (mode) => sprite(4.0, 2.8, 2.0, 2.0, PX, (g) => { HC._drvMode = mode; try { BODY[id](g); } catch (e) { if (e !== DRV_SPLIT) throw e; } finally { HC._drvMode = null; } });
      const back = mk('back'); back.front = mk('front'); return back;
    }
    HC._noDriver = !!empty; try { return sprite(4.0, 2.8, 2.0, 2.0, PX, BODY[id]); } finally { HC._noDriver = false; }
  };

  // ---------------- pickups / props ----------------
  HC.makeCoin = (v) => sprite(1.0, 1.0, 0.5, 0.5, 128, (g) => {
    const pal = v === 100 ? ['#fff6b0', '#ffc81e', '#c47a00', '#8a4f00'] : v === 25 ? ['#fff4c4', '#f6c33b', '#b8860b', '#7a5200'] : ['#ffe0b8', '#e8954c', '#a6521c', '#6b3010'];
    const r = v === 100 ? 0.45 : 0.4;
    circ(g, 0, 0, r); const gr = g.createRadialGradient(-r * 0.4, -r * 0.4, r * 0.1, 0, 0, r); gr.addColorStop(0, pal[0]); gr.addColorStop(0.55, pal[1]); gr.addColorStop(1, pal[2]); fs(g, gr, 0.05, pal[3]);
    circ(g, 0, 0, r * 0.76); g.lineWidth = 0.035; g.strokeStyle = pal[2]; g.stroke();
    g.font = `900 ${v === 100 ? 0.36 : 0.42}px Arial Black, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 0.06; g.strokeStyle = pal[3]; g.strokeText(String(v), 0, 0.02); g.fillStyle = '#fffbe6'; g.fillText(String(v), 0, 0.02);
    g.beginPath(); g.arc(0, 0, r * 0.88, Math.PI * 1.1, Math.PI * 1.5); g.lineWidth = 0.04; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke();
  });
  HC.makeCanister = () => sprite(1.0, 1.2, 0.5, 0.6, 128, (g) => {
    tube(g, [[-0.2, -0.47], [0.12, -0.47]], 0.08, '#c4161c');
    g.beginPath(); g.moveTo(-0.36, -0.38); g.lineTo(0.2, -0.38); g.lineTo(0.36, -0.24); g.lineTo(0.36, 0.42); g.quadraticCurveTo(0.36, 0.48, 0.3, 0.48); g.lineTo(-0.3, 0.48); g.quadraticCurveTo(-0.36, 0.48, -0.36, 0.42); g.closePath();
    fs(g, lg(g, -0.36, 0, 0.36, 0, ['#ff5a45', '#e3241b', '#a3120c']), 0.055);
    g.beginPath(); g.moveTo(-0.24, -0.22); g.lineTo(0.24, 0.36); g.moveTo(0.24, -0.22); g.lineTo(-0.24, 0.36); g.lineWidth = 0.07; g.strokeStyle = 'rgba(120,0,0,0.6)'; g.stroke();
    rr(g, 0.16, -0.5, 0.14, 0.12, 0.03); fs(g, '#f2c230', 0.035);
    g.fillStyle = 'rgba(255,255,255,0.35)'; rr(g, -0.3, -0.3, 0.08, 0.7, 0.04); g.fill();
  });
  HC.makeSign = (d) => sprite(1.6, 2.0, 0.8, 1.9, 96, (g) => {
    tube(g, [[0, 0], [0, -1.3]], 0.12, '#8b5a2b');
    rr(g, -0.72, -1.82, 1.44, 0.62, 0.08); fs(g, lg(g, 0, -1.8, 0, -1.2, ['#d9a466', '#a8703a']), 0.05);
    g.strokeStyle = 'rgba(80,40,10,0.35)'; g.lineWidth = 0.02; g.beginPath(); g.moveTo(-0.7, -1.5); g.lineTo(0.7, -1.5); g.stroke();
    g.font = '900 0.38px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 0.08; g.strokeStyle = '#3d2410'; g.strokeText(d + ' м', 0, -1.5); g.fillStyle = '#fff6df'; g.fillText(d + ' м', 0, -1.5);
  });
  HC.makeFlag = (label, col) => sprite(2.2, 3.4, 0.2, 3.3, 96, (g) => {
    tube(g, [[0, 0], [0, -3.1]], 0.07, '#d4dae0');
    g.beginPath(); g.moveTo(0.04, -3.1); g.quadraticCurveTo(0.8, -3.25, 1.7, -3.05); g.lineTo(1.7, -2.45); g.quadraticCurveTo(0.8, -2.6, 0.04, -2.45); g.closePath();
    g.save(); g.clip(); g.fillStyle = col[0]; g.fillRect(0, -3.3, 2, 0.55); g.fillStyle = col[1]; g.fillRect(0, -2.78, 2, 0.5); g.restore();
    g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke();
    g.font = '900 0.3px Arial Black, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.lineWidth = 0.07; g.strokeStyle = INK; g.strokeText(label, 0.15, -2.25); g.fillStyle = '#fff'; g.fillText(label, 0.15, -2.25);
  });

  // ---------------- decor (behind the ground, anchored at base) ----------------
  const DECOR = {
    fir: (g, m) => { tube(g, [[0, 0.3], [0, -0.6]], 0.18, '#5a3a1e'); for (let k = 0; k < 4; k++) { const y = -0.4 - k * 0.85, w = 1.35 - k * 0.27; g.beginPath(); g.moveTo(-w, y); g.lineTo(0, y - 1.35); g.lineTo(w, y); g.closePath(); fs(g, lg(g, -w, 0, w, 0, ['#3f8f3c', m.tree, '#123a1b']), 0.06); } },
    snowfir: (g) => { tube(g, [[0, 0.3], [0, -0.6]], 0.18, '#5a3a1e'); for (let k = 0; k < 4; k++) { const y = -0.4 - k * 0.85, w = 1.35 - k * 0.27; g.beginPath(); g.moveTo(-w, y); g.lineTo(0, y - 1.35); g.lineTo(w, y); g.closePath(); fs(g, lg(g, -w, 0, w, 0, ['#3c6e4c', '#24452f', '#142a1d']), 0.06); g.beginPath(); g.moveTo(-w * 0.95, y - 0.02); g.quadraticCurveTo(-w * 0.3, y - 0.45, 0, y - 1.3); g.quadraticCurveTo(w * 0.1, y - 0.5, w * 0.5, y - 0.2); g.quadraticCurveTo(w * 0.2, y - 0.08, -w * 0.95, y - 0.02); fs(g, '#f4f8fc'); } },
    hay: (g) => { tube(g, [[0, 0.2], [0, -3.0]], 0.08, '#6b4a26'); g.beginPath(); g.moveTo(-1.1, 0.1); g.quadraticCurveTo(-1.2, -1.6, 0, -2.6); g.quadraticCurveTo(1.2, -1.6, 1.1, 0.1); g.closePath(); fs(g, lg(g, -1, 0, 1, 0, ['#f0cf62', '#d1a43a', '#a87a22']), 0.06); g.strokeStyle = 'rgba(110,70,10,0.5)'; g.lineWidth = 0.03; for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(-0.9 + k * 0.25, 0); g.quadraticCurveTo(-0.6 + k * 0.18, -1.2, 0, -2.4); g.stroke(); } },
    fence: (g) => { for (let k = 0; k < 6; k++) { rr(g, -1.6 + k * 0.62, -1.3 - (k % 2) * 0.1, 0.14, 1.5, 0.05); fs(g, '#8b5a2b', 0.045); } for (let r = 0; r < 3; r++) { g.beginPath(); for (let x = -1.7; x <= 1.9; x += 0.31) g.lineTo(x, -0.35 - r * 0.32 + ((Math.round(x / 0.31) + r) % 2 ? 0.08 : -0.06)); g.lineWidth = 0.12; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.07; g.strokeStyle = '#a87b45'; g.stroke(); } },
    sheep: (g) => { tube(g, [[-0.35, 0], [-0.35, -0.4]], 0.09, '#222'); tube(g, [[0.35, 0], [0.35, -0.4]], 0.09, '#222'); g.beginPath(); for (let k = 0; k < 9; k++) { const a = k * Math.PI * 2 / 9; g.moveTo(Math.cos(a) * 0.5 + 0.2, -0.75 + Math.sin(a) * 0.3); g.arc(Math.cos(a) * 0.5, -0.75 + Math.sin(a) * 0.3, 0.2, 0, Math.PI * 2); } fs(g, '#f4f1ea', 0.04); g.beginPath(); g.ellipse(0.62, -0.85, 0.17, 0.13, 0.3, 0, Math.PI * 2); fs(g, '#2a2a2a', 0.03); },
    house: (g) => {
      rr(g, -1.8, -2.1, 3.6, 2.2, 0.05); g.save(); g.fillStyle = lg(g, 0, -2.1, 0, 0, ['#b07a43', '#7d4f26']); g.fill(); g.clip();
      g.strokeStyle = 'rgba(50,25,8,0.6)'; g.lineWidth = 0.05; for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(-1.9, -2.1 + k * 0.28); g.lineTo(1.9, -2.1 + k * 0.28); g.stroke(); } g.restore();
      g.lineWidth = 0.06; g.strokeStyle = INK; g.stroke();
      rr(g, -1.1, -1.55, 0.7, 0.7, 0.05); fs(g, '#ffe8a3', 0.05); g.beginPath(); g.moveTo(-0.75, -1.55); g.lineTo(-0.75, -0.85); g.moveTo(-1.1, -1.2); g.lineTo(-0.4, -1.2); g.lineWidth = 0.05; g.stroke();
      rr(g, -1.2, -1.62, 0.9, 0.1, 0.03); fs(g, '#c4161c', 0.03);
      rr(g, 0.4, -1.5, 0.7, 1.5, 0.05); fs(g, '#5a3518', 0.05);
      g.beginPath(); g.moveTo(-2.3, -2.05); g.lineTo(-0.9, -3.9); g.lineTo(0.9, -3.9); g.lineTo(2.3, -2.05); g.closePath(); fs(g, lg(g, 0, -3.9, 0, -2, ['#6b4a30', '#3d2716']), 0.06);
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.03; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(-2.3 + k * 0.28, -2.05 - k * 0.37); g.lineTo(2.3 - k * 0.28, -2.05 - k * 0.37); g.stroke(); }
      tube(g, [[1.1, -3.4], [1.1, -4.3]], 0.25, '#8a8a8a');
    },
    sunflower: (g) => { tube(g, [[0, 0], [0.1, -2.2]], 0.07, '#3c7f1a'); g.beginPath(); g.ellipse(0.3, -1.2, 0.3, 0.12, -0.5, 0, Math.PI * 2); fs(g, '#4a9a2a', 0.03); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.beginPath(); g.ellipse(0.1 + Math.cos(a) * 0.3, -2.3 + Math.sin(a) * 0.3, 0.2, 0.08, a, 0, Math.PI * 2); fs(g, '#ffcc1a', 0.025); } circ(g, 0.1, -2.3, 0.22); fs(g, '#5a3518', 0.03); },
    well: (g) => { rr(g, -0.7, -1.0, 1.4, 1.0, 0.05); fs(g, '#9a9a90', 0.05); tube(g, [[-0.6, -1], [-0.6, -2.1]], 0.1, '#6b4a26'); tube(g, [[0.6, -1], [0.6, -2.1]], 0.1, '#6b4a26'); g.beginPath(); g.moveTo(-1, -2); g.lineTo(0, -2.7); g.lineTo(1, -2); g.closePath(); fs(g, '#5a3518', 0.05); },
    snowman: (g) => { circ(g, 0, -0.55, 0.6); fs(g, '#fafcff', 0.05); circ(g, 0, -1.4, 0.42); fs(g, '#fafcff', 0.05); circ(g, 0, -2.0, 0.3); fs(g, '#fafcff', 0.05); g.beginPath(); g.moveTo(0.1, -2.0); g.lineTo(0.5, -1.95); g.lineTo(0.1, -1.9); fs(g, '#ff8c1a', 0.02); rr(g, -0.28, -2.55, 0.56, 0.3, 0.03); fs(g, '#222', 0.03); g.fillStyle = '#222'; circ(g, 0.08, -2.08, 0.04); g.fill(); },
    cabin: (g) => { rr(g, -1.6, -1.8, 3.2, 1.8, 0.05); fs(g, lg(g, 0, -1.8, 0, 0, ['#8a5a2e', '#5a3518']), 0.06); rr(g, -0.5, -1.3, 0.7, 0.6, 0.05); fs(g, '#ffd36b', 0.05); g.beginPath(); g.moveTo(-2.0, -1.7); g.lineTo(0, -3.1); g.lineTo(2.0, -1.7); g.closePath(); fs(g, '#5a3a24', 0.06); g.beginPath(); g.moveTo(-2.05, -1.72); g.lineTo(0, -3.15); g.lineTo(2.05, -1.72); g.lineTo(1.6, -1.95); g.lineTo(0, -2.85); g.lineTo(-1.6, -1.95); g.closePath(); fs(g, '#f6f9fc', 0.04); },
    rock: (g) => { g.beginPath(); g.moveTo(-1.2, 0.1); g.lineTo(-1.0, -0.7); g.lineTo(-0.3, -1.2); g.lineTo(0.5, -1.05); g.lineTo(1.2, -0.4); g.lineTo(1.3, 0.1); g.closePath(); fs(g, lg(g, -1, -1, 1, 0, ['#b3a796', '#857866', '#5c5245']), 0.06); g.beginPath(); g.moveTo(-0.3, -1.2); g.lineTo(-0.1, -0.5); g.lineTo(0.5, -1.05); g.lineWidth = 0.04; g.strokeStyle = 'rgba(0,0,0,0.3)'; g.stroke(); },
    crane: (g) => { rr(g, -1.4, -1.1, 2.0, 0.9, 0.1); fs(g, '#f2b01e', 0.06); rr(g, -1.6, -0.3, 2.4, 0.35, 0.15); fs(g, '#333', 0.05); rr(g, -0.9, -2.0, 0.9, 0.9, 0.05); fs(g, '#f2b01e', 0.06); rr(g, -0.8, -1.9, 0.5, 0.5, 0.03); fs(g, '#9ed2f0', 0.03); tube(g, [[0.4, -1.0], [1.7, -2.4], [2.4, -1.0]], 0.16, '#f2b01e'); g.beginPath(); g.moveTo(2.1, -1.0); g.lineTo(2.8, -0.9); g.lineTo(2.5, -0.4); g.closePath(); fs(g, '#666', 0.05); },
    moonrock: (g) => { g.beginPath(); g.moveTo(-1.1, 0.1); g.lineTo(-0.9, -0.55); g.lineTo(-0.2, -0.95); g.lineTo(0.6, -0.8); g.lineTo(1.15, -0.25); g.lineTo(1.2, 0.1); g.closePath(); fs(g, lg(g, -1, -1, 1, 0, ['#c9cbd1', '#8d8f96', '#5d5f66']), 0.06);
      for (const [x, y, r] of [[-0.35, -0.45, 0.16], [0.35, -0.4, 0.11], [0.05, -0.75, 0.07]]) { g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(40,40,50,0.35)'; g.fill(); } },
    uaflag: (g) => { tube(g, [[0, 0.2], [0, -3.2]], 0.07, '#d9dbe0'); rr(g, 0.04, -3.15, 1.5, 0.5, 0.03); fs(g, '#0057b7', 0.04); rr(g, 0.04, -2.65, 1.5, 0.5, 0.03); fs(g, '#ffd700', 0.04);
      tube(g, [[0.04, -3.15], [1.56, -3.15]], 0.05, '#d9dbe0'); g.beginPath(); g.ellipse(0, 0.12, 0.45, 0.1, 0, 0, Math.PI * 2); g.fillStyle = 'rgba(30,30,40,0.3)'; g.fill(); },
    lander: (g) => { for (const sx of [-1, 1]) tube(g, [[sx * 0.55, -0.9], [sx * 1.15, 0.05]], 0.08, '#c9a227'); for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 1.15, 0.05, 0.22, 0.07, 0, 0, Math.PI * 2); fs(g, '#d8d8d8', 0.03); }
      g.beginPath(); g.moveTo(-0.8, -0.7); g.lineTo(0.8, -0.7); g.lineTo(0.7, -1.4); g.lineTo(-0.7, -1.4); g.closePath(); fs(g, lg(g, 0, -1.4, 0, -0.7, ['#f2d36b', '#b8860b']), 0.05);
      g.beginPath(); g.moveTo(-0.55, -1.4); g.lineTo(0.55, -1.4); g.lineTo(0.42, -2.2); g.lineTo(-0.42, -2.2); g.closePath(); fs(g, lg(g, -0.5, 0, 0.5, 0, ['#f4f5f7', '#a8acb4']), 0.05);
      rr(g, -0.22, -2.05, 0.44, 0.3, 0.05); fs(g, '#28324a', 0.03); rr(g, -0.5, -1.25, 0.32, 0.2, 0.03); fs(g, '#0057b7', 0.02); rr(g, -0.5, -1.05, 0.32, 0.2, 0.03); fs(g, '#ffd700', 0.02);
      tube(g, [[0.25, -2.2], [0.45, -2.75]], 0.04, '#d9dbe0'); circ(g, 0.45, -2.78, 0.07); fs(g, '#ff4a3a', 0.02); },
    antenna: (g) => { tube(g, [[0, 0.1], [0, -1.6]], 0.09, '#9a9ea8'); g.beginPath(); g.ellipse(0.15, -1.9, 0.75, 0.32, -0.6, 0, Math.PI * 2); fs(g, lg(g, -0.6, -2.2, 0.6, -1.6, ['#f4f5f7', '#9a9ea8']), 0.05); tube(g, [[0.15, -1.9], [0.55, -2.4]], 0.03, '#555'); circ(g, 0.57, -2.43, 0.06); fs(g, '#7fd3ff', 0.02); },
    cone: (g) => { g.beginPath(); g.moveTo(-0.3, 0); g.lineTo(0, -0.9); g.lineTo(0.3, 0); g.closePath(); fs(g, '#ff7a1a', 0.04); g.fillStyle = '#fff'; g.fillRect(-0.15, -0.5, 0.3, 0.12); },
  };
  HC.makeDecor = (k, m) => sprite(6, 5, 3, 4.6, 48, (g) => DECOR[k](g, m));

  // ---------------- terrain textures ----------------
  HC.makeSoil = (m) => {
    const N = 256, c = cv(N, N), g = c.getContext('2d'), R = rnd(m.seed * 13 + 7);
    g.fillStyle = m.soil; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 1400; i++) { g.fillStyle = R() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'; g.fillRect(R() * N, R() * N, 2 + R() * 3, 2 + R() * 3); }
    const stones = [];
    for (let i = 0; i < 26; i++) stones.push([R() * N, R() * N, 5 + R() * (m.quarry ? 18 : 13), R() * 0.8 + 0.6, R() * Math.PI]);
    for (const [x, y, r, e, a] of stones) for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const X = x + ox, Y = y + oy; if (X < -r * 2 || X > N + r * 2 || Y < -r * 2 || Y > N + r * 2) continue;
      g.beginPath(); g.ellipse(X, Y, r, r * e, a, 0, Math.PI * 2); g.fillStyle = m.stone; g.fill();
      g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
      g.beginPath(); g.ellipse(X - r * 0.25, Y - r * 0.25 * e, r * 0.45, r * 0.3 * e, a, 0, Math.PI * 2); g.fillStyle = m.stoneHi; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
    }
    return c;
  };
  HC.makeTuft = (m, seed) => sprite(1.2, 0.8, 0.6, 0.6, 64, (g) => {
    const R = rnd(seed);
    if (m.snow) { g.beginPath(); g.ellipse(0, 0, 0.45, 0.16, 0, Math.PI, Math.PI * 2); fs(g, '#ffffff'); return; }
    if (m.quarry) { g.beginPath(); g.ellipse(0, 0.02, 0.22, 0.14, 0, Math.PI, Math.PI * 2); fs(g, '#8d7e64', 0.04); return; }
    if (m.moon) { const r = 0.1 + R() * 0.14; g.beginPath(); g.ellipse(0, 0.04, r * 1.4, r * 0.7, 0, Math.PI, Math.PI * 2); fs(g, '#b4b6bd', 0.03, '#45474d'); return; }
    for (let k = 0; k < 7; k++) {
      const x = (k - 3) * 0.07 + (R() - 0.5) * 0.05, h = 0.25 + R() * 0.3, lean = (R() - 0.5) * 0.3 + (k - 3) * 0.05;
      g.beginPath(); g.moveTo(x - 0.045, 0.05); g.quadraticCurveTo(x + lean * 0.5, -h * 0.5, x + lean, -h); g.quadraticCurveTo(x + lean * 0.3, -h * 0.4, x + 0.045, 0.05); g.closePath();
      fs(g, k % 2 ? m.grass[1] : m.grass[2], 0.025, '#1f4a12');
    }
    if (R() < 0.35) { const fc = ['#ffffff', '#f2c14e', '#d43ad1', '#c4161c'][Math.floor(R() * 4)]; circ(g, 0.12, -0.4, 0.06); fs(g, fc, 0.02); }
  });

  // ---------------- parallax ----------------
  const TW = 2048;
  function ridge(R, n, amp, base, H) { // periodic ridge function over TW
    const comps = []; for (let k = 0; k < n; k++) { const f = [1, 2, 3, 5, 7, 11, 17, 23][k]; comps.push([f, amp / Math.pow(f, 0.85) * (0.6 + R() * 0.8), R() * Math.PI * 2]); }
    return (x) => { let y = base; for (const [f, a, p] of comps) y -= a * Math.sin(x / TW * Math.PI * 2 * f + p); return y; };
  }
  function fill(g, fn, H, col) { g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= TW; x += 8) g.lineTo(x, fn(x)); g.lineTo(TW, H); g.closePath(); g.fillStyle = col; g.fill(); }
  function silFir(g, x, y, s, col, snow) { g.beginPath(); g.moveTo(x - s * 0.35, y); g.lineTo(x, y - s * 1.4); g.lineTo(x + s * 0.35, y); g.closePath(); g.fillStyle = col; g.fill(); if (snow) { g.beginPath(); g.moveTo(x - s * 0.12, y - s * 0.95); g.lineTo(x, y - s * 1.4); g.lineTo(x + s * 0.12, y - s * 0.95); g.closePath(); g.fillStyle = '#f2f6fb'; g.fill(); } }
  function church(g, x, y, s, wood, roof) {
    g.fillStyle = wood; g.fillRect(x - s * 0.6, y - s * 0.7, s * 1.2, s * 0.7);
    g.fillStyle = roof; g.beginPath(); g.moveTo(x - s * 0.8, y - s * 0.6); g.lineTo(x, y - s * 1.05); g.lineTo(x + s * 0.8, y - s * 0.6); g.fill();
    // tiered Gothic-style wooden tower (Zakarpattia)
    g.fillStyle = wood; g.fillRect(x - s * 0.22, y - s * 1.5, s * 0.44, s * 0.9);
    g.fillStyle = roof; g.beginPath(); g.moveTo(x - s * 0.35, y - s * 1.4); g.lineTo(x, y - s * 1.65); g.lineTo(x + s * 0.35, y - s * 1.4); g.fill();
    g.beginPath(); g.moveTo(x - s * 0.16, y - s * 1.6); g.lineTo(x, y - s * 2.5); g.lineTo(x + s * 0.16, y - s * 1.6); g.fill();
    g.strokeStyle = roof; g.lineWidth = Math.max(1, s * 0.04); g.beginPath(); g.moveTo(x, y - s * 2.5); g.lineTo(x, y - s * 2.75); g.moveTo(x - s * 0.08, y - s * 2.65); g.lineTo(x + s * 0.08, y - s * 2.65); g.stroke();
  }
  function hut(g, x, y, s, wall, roof, win) {
    g.fillStyle = wall; g.fillRect(x - s * 0.5, y - s * 0.55, s, s * 0.55);
    g.fillStyle = roof; g.beginPath(); g.moveTo(x - s * 0.68, y - s * 0.5); g.lineTo(x - s * 0.2, y - s * 1.0); g.lineTo(x + s * 0.2, y - s * 1.0); g.lineTo(x + s * 0.68, y - s * 0.5); g.fill();
    if (win) { g.fillStyle = win; g.fillRect(x - s * 0.3, y - s * 0.4, s * 0.18, s * 0.16); g.fillRect(x + s * 0.1, y - s * 0.4, s * 0.18, s * 0.16); }
  }
  function moonLayers(m) { // grey lunar ranges with crater pocks, no trees
    const R = rnd(m.seed * 31 + 3), layers = [];
    const pocks = (g, r, n, H, col) => { for (let i = 0; i < n; i++) { const x = R() * TW, y = r(x) + 14 + R() * (H - r(x) - 20) * 0.5, w = 10 + R() * 26; g.beginPath(); g.ellipse(x, y, w, w * 0.28, 0, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.beginPath(); g.ellipse(x, y - w * 0.06, w * 0.8, w * 0.18, 0, Math.PI, Math.PI * 2); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.stroke(); } };
    { const H = 620, c = cv(TW, H), g = c.getContext('2d'), r1 = ridge(R, 8, 110, 430, H);
      fill(g, r1, H, lg(g, 0, 150, 0, H, ['#5d6172', '#2c2f3c'])); g.save(); g.beginPath(); for (let x = 0; x <= TW; x += 8) g.lineTo(x, r1(x)); for (let x = TW; x >= 0; x -= 8) g.lineTo(x, r1(x) + 18); g.closePath(); g.fillStyle = 'rgba(220,225,240,0.35)'; g.fill(); g.restore();
      layers.push({ c, par: 0.07, yFrac: 0.62, hFrac: 0.62, base: '#2c2f3c' }); }
    { const H = 420, c = cv(TW, H), g = c.getContext('2d'), r = ridge(R, 6, 60, 230, H);
      fill(g, r, H, lg(g, 0, 120, 0, H, ['#7b7e89', '#4c4f5a'])); pocks(g, r, 40, H, 'rgba(30,32,42,0.35)');
      layers.push({ c, par: 0.25, yFrac: 0.78, hFrac: 0.42, base: '#4c4f5a' }); }
    { const H = 360, c = cv(TW, H), g = c.getContext('2d'), r = ridge(R, 5, 60, 160, H);
      fill(g, r, H, lg(g, 0, 90, 0, H, [m.hill1, m.hill2])); pocks(g, r, 30, H, 'rgba(35,37,45,0.4)');
      layers.push({ c, par: 0.45, yFrac: 0.92, hFrac: 0.4, base: m.hill2 }); }
    return layers;
  }
  // starfield + Earth (with a tiny Carpathian arc, as seen from the Moon) for the Moon sky
  HC.makeStars = (seed) => { const R = rnd(seed), c = cv(1024, 512), g = c.getContext('2d');
    for (let i = 0; i < 420; i++) { const x = R() * 1024, y = R() * 512, r = R() < 0.92 ? 0.6 + R() * 0.9 : 1.4 + R() * 1.2; g.globalAlpha = 0.35 + R() * 0.65; g.fillStyle = R() < 0.15 ? '#ffe9c4' : (R() < 0.2 ? '#cfe0ff' : '#ffffff'); circ(g, x, y, r); g.fill(); }
    g.globalAlpha = 0.07; for (let i = 0; i < 30; i++) { circ(g, 300 + i * 18 + R() * 60, 120 + i * 8 + R() * 60, 30 + R() * 40); g.fillStyle = '#b9c6ff'; g.fill(); } g.globalAlpha = 1; return c; };
  HC.makeEarth = () => { const N = 256, c = cv(N, N), g = c.getContext('2d'), r = N * 0.36, cx = N / 2, cy = N / 2;
    const glow = g.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.35); glow.addColorStop(0, 'rgba(120,180,255,0.55)'); glow.addColorStop(1, 'rgba(120,180,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, N, N);
    g.save(); circ(g, cx, cy, r); g.clip();
    g.fillStyle = lg(g, cx - r, cy - r, cx + r, cy + r, ['#5fb4ff', '#1f6fd1', '#0d3b85']); g.fillRect(0, 0, N, N);
    // Europe-ish landmass, Ukraine highlighted, Carpathian arc in the west of it
    g.fillStyle = '#5c9a3c'; g.beginPath(); g.moveTo(cx - r * 0.9, cy - r * 0.35); g.bezierCurveTo(cx - r * 0.4, cy - r * 0.75, cx + r * 0.5, cy - r * 0.7, cx + r * 0.95, cy - r * 0.3); g.lineTo(cx + r, cy + r * 0.15); g.bezierCurveTo(cx + r * 0.4, cy + r * 0.05, cx + r * 0.1, cy + r * 0.35, cx - r * 0.2, cy + r * 0.3); g.bezierCurveTo(cx - r * 0.5, cy + r * 0.2, cx - r * 0.7, cy + r * 0.05, cx - r * 0.9, cy - r * 0.35); g.fill();
    g.fillStyle = '#c9b56a'; g.beginPath(); g.ellipse(cx + r * 0.45, cy + r * 0.55, r * 0.5, r * 0.22, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffd700'; g.globalAlpha = 0.85; g.beginPath(); g.moveTo(cx - r * 0.05, cy - r * 0.32); g.bezierCurveTo(cx + r * 0.2, cy - r * 0.42, cx + r * 0.55, cy - r * 0.36, cx + r * 0.62, cy - r * 0.2); g.bezierCurveTo(cx + r * 0.5, cy - r * 0.02, cx + r * 0.2, cy - r * 0.02, cx, cy - r * 0.08); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = '#3d5a2a'; g.lineWidth = N * 0.022; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - r * 0.2, cy - r * 0.36); g.quadraticCurveTo(cx - r * 0.02, cy - r * 0.28, cx - r * 0.06, cy - r * 0.08); g.stroke();
    g.fillStyle = '#ffffff'; for (const [a, b] of [[-0.16, -0.34], [-0.06, -0.27], [-0.04, -0.16]]) { g.beginPath(); g.moveTo(cx + r * a - 3, cy + r * b + 2); g.lineTo(cx + r * a, cy + r * b - 4); g.lineTo(cx + r * a + 3, cy + r * b + 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(cx - r * 0.6 + i * r * 0.22, cy + r * (0.1 + (i % 3) * 0.18) - r * 0.6 * (i % 2), r * 0.22, r * 0.06, -0.3, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(cx, cy - r * 0.95, r * 0.5, r * 0.12, 0, 0, Math.PI * 2); g.fill();
    const sh = g.createLinearGradient(cx - r, 0, cx + r, 0); sh.addColorStop(0, 'rgba(0,0,15,0)'); sh.addColorStop(0.62, 'rgba(0,0,15,0.05)'); sh.addColorStop(1, 'rgba(0,0,15,0.78)'); g.fillStyle = sh; g.fillRect(0, 0, N, N);
    g.restore(); return c; };
  HC.makeLayers = (m) => {
    if (m.moon) return moonLayers(m);
    const R = rnd(m.seed * 31 + 3), layers = [];
    // far mountains (two ranges + snow caps)
    { const H = 620, c = cv(TW, H), g = c.getContext('2d');
      const r1 = ridge(R, 8, 210, 330, H), r2 = ridge(R, 7, 150, 400, H);
      const hz = g.createLinearGradient(0, 80, 0, H); hz.addColorStop(0, m.mount[0]); hz.addColorStop(1, '#dfeaf5');
      g.globalAlpha = 0.55; fill(g, r1, H, hz); g.globalAlpha = 1;
      // snow caps on the far range
      g.save(); g.beginPath(); for (let x = 0; x <= TW; x += 8) g.lineTo(x, r1(x)); for (let x = TW; x >= 0; x -= 8) g.lineTo(x, Math.max(r1(x), Math.min(r1(x) + 40, 235 + 25 * Math.sin(x / 50)))); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill(); g.restore();
      const hz2 = g.createLinearGradient(0, 200, 0, H); hz2.addColorStop(0, m.mount[0]); hz2.addColorStop(1, '#c8d9ea');
      fill(g, r2, H, hz2);
      if (m.snow) { g.save(); g.beginPath(); for (let x = 0; x <= TW; x += 8) g.lineTo(x, r2(x)); for (let x = TW; x >= 0; x -= 8) g.lineTo(x, r2(x) + 30 + 10 * Math.sin(x / 33)); g.closePath(); g.fillStyle = '#f7fbff'; g.fill(); g.restore(); }
      layers.push({ c, par: 0.07, yFrac: 0.62, hFrac: 0.62, base: m.mount[0] });
    }
    // mid hills: forest, churches, huts
    { const H = 420, c = cv(TW, H), g = c.getContext('2d');
      const r = ridge(R, 6, 90, 200, H);
      fill(g, r, H, lg(g, 0, 100, 0, H, [m.hill2, m.hill1]));
      g.globalAlpha = 0.25; fill(g, (x) => r(x) + 6, H, '#ffffff'); g.globalAlpha = 1; fill(g, (x) => r(x) + 10, H, lg(g, 0, 100, 0, H, [m.hill2, m.hill1]));
      const treeCol = m.snow ? '#3d5e4a' : (m.quarry ? '#6d6a4c' : '#2f6d35');
      for (let x = 0; x < TW; x += 9 + R() * 22) { const y = r(x) + 12 + R() * 40; if (R() < (m.quarry ? 0.3 : 0.85)) silFir(g, x, y, 20 + R() * 16, treeCol, m.snow); }
      const nCh = m.id === 'village' ? 3 : 1;
      for (let i = 0; i < nCh; i++) { const x = 300 + i * 650 + R() * 200; church(g, x, r(x) + 40, 46, m.snow ? '#5a4030' : '#6e4a2c', m.snow ? '#e8eef5' : '#3b2a1e'); }
      for (let i = 0; i < (m.id === 'village' ? 9 : 3); i++) { const x = R() * TW; hut(g, x, r(x) + 36 + R() * 20, 26, '#a5753f', m.snow ? '#f0f4f9' : '#5a3a24', '#ffe6a0'); }
      layers.push({ c, par: 0.25, yFrac: 0.78, hFrac: 0.42, base: m.hill1 });
    }
    // near hills
    { const H = 360, c = cv(TW, H), g = c.getContext('2d');
      const r = ridge(R, 5, 70, 150, H);
      fill(g, r, H, lg(g, 0, 80, 0, H, [m.hill1, m.hill2]));
      for (let x = 0; x < TW; x += 14 + R() * 40) { const y = r(x) + 8 + R() * 30; const s = 30 + R() * 22; if (m.quarry) { g.fillStyle = 'rgba(90,80,65,0.6)'; g.beginPath(); g.ellipse(x, y, s * 0.6, s * 0.3, 0, Math.PI, 0); g.fill(); } else silFir(g, x, y, s, m.snow ? '#2b4b38' : '#245a2c', m.snow); }
      if (m.id === 'village' || m.id === 'polonyna') for (let i = 0; i < 4; i++) { const x = R() * TW; hut(g, x, r(x) + 28, 40, '#b07a43', '#4d321f', '#ffe6a0'); }
      layers.push({ c, par: 0.45, yFrac: 0.92, hFrac: 0.4, base: m.hill2 });
    }
    return layers;
  };
  HC.makeCloud = (seed) => { const R = rnd(seed), c = cv(360, 160), g = c.getContext('2d');
    const blobs = []; for (let i = 0; i < 7; i++) blobs.push([70 + i * 36 + R() * 20, 100 - Math.sin(i / 6 * Math.PI) * 40 - R() * 15, 34 + R() * 26]);
    g.fillStyle = 'rgba(150,180,210,0.5)'; for (const [x, y, r] of blobs) { circ(g, x, y + 10, r); g.fill(); }
    g.fillStyle = '#ffffff'; for (const [x, y, r] of blobs) { circ(g, x, y, r); g.fill(); }
    return c; };
})(window.HC);
