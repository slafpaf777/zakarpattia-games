'use strict';
// «Пригода» art: the driver on foot, enemies, mushrooms, banosh, crates, gates, ТЦК van, Мольфар, excavator, avalanche,
// on-foot level renderer, HUDs, touch controls and the iris transition. Same cartoon language as art.js: thick ink outlines + gradients.
(function (HC) {
  const INK = '#1d1410', TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // world transform in metres, y-down, origin at world (x,y)
  function W(R, x, y, k, flip, ang) {
    const g = R.g, s = R.s * (k || 1); g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    g.translate(R.sx(x), R.sy(y)); if (ang) g.rotate(-ang); g.scale(flip ? -s : s, s); g.lineJoin = 'round'; g.lineCap = 'round';
    return g;
  }
  const circ = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
  const fs = (g, fill, lw) => { g.fillStyle = fill; g.fill(); if (lw) { g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); } };
  const lg = (g, x0, y0, x1, y1, cols) => { const gr = g.createLinearGradient(x0, y0, x1, y1); cols.forEach((c, i) => gr.addColorStop(i / (cols.length - 1), c)); return gr; };
  const tube = (g, pts, w, col, hi) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.lineWidth = w + 0.06; g.strokeStyle = INK; g.stroke(); g.lineWidth = w; g.strokeStyle = col; g.stroke(); if (hi) { g.lineWidth = w * 0.3; g.strokeStyle = hi; g.stroke(); } };
  const rr = (g, x, y, w, h, r) => HC.rr(g, x, y, w, h, r);

  // ================= modern driver on foot (same painted character as behind the wheel) =================
  // P: {face, st, ph, cph, vx, vy, k, t, tHang, cu}
  // Outfit from the driver's reference: beige knitted vest over a blue-and-white striped telnyashka, dark cargo trousers,
  // black belt and boots; the head is the real img/driver_head.png sprite (grey flat cap, moustache, neck tattoo).
  const STRIPE_W = '#e9edf0', STRIPE_B = '#2f5d8c', PANTS = '#2b2f36', PANTS_D = '#1f2228';
  // striped telnyashka sleeve along a polyline: ink outline, white base, blue bands across the limb
  function stripedLimb(g, pts, w) {
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.lineWidth = w + 0.055; g.strokeStyle = INK; g.stroke();
    g.lineWidth = w; g.strokeStyle = STRIPE_W; g.stroke();
    g.save(); g.lineWidth = w; g.strokeStyle = STRIPE_B;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0); if (L < 1e-4) continue;
      const ux = (x1 - x0) / L, uy = (y1 - y0) / L, nx = -uy, ny = ux, step = 0.062;
      for (let d = step * 0.5; d < L; d += step) {
        const cx = x0 + ux * d, cy = y0 + uy * d;
        g.beginPath(); g.moveTo(cx - nx * w * 0.5, cy - ny * w * 0.5); g.lineTo(cx + nx * w * 0.5, cy + ny * w * 0.5); g.lineWidth = 0.028; g.stroke();
      }
    }
    g.restore();
    // soft shading on the lower edge
    g.save(); g.globalAlpha = 0.18; g.lineWidth = w * 0.28; g.strokeStyle = '#1d2a3a'; g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1] + w * 0.3) : g.moveTo(p[0], p[1] + w * 0.3)); g.stroke(); g.restore();
  }
  function fallbackHead(g) { // while driver_head.png is still loading: modern grey flat cap + moustache (no folkloric hat)
    rr(g, -0.06, -0.1, 0.12, 0.14, 0.04); fs(g, '#e9a878', 0.03);
    circ(g, 0.0, -0.27, 0.2); fs(g, lg(g, -0.2, -0.45, 0.2, -0.1, ['#f2b98c', '#d9956a']), 0.035);
    g.beginPath(); g.ellipse(0.13, -0.19, 0.1, 0.03, -0.1, 0, TAU); fs(g, '#6b4426', 0.015);
    g.fillStyle = '#2a1a10'; circ(g, 0.1, -0.3, 0.025); g.fill();
    g.beginPath(); g.ellipse(-0.01, -0.43, 0.25, 0.13, 0, Math.PI, TAU); g.lineTo(0.3, -0.41); g.closePath(); fs(g, lg(g, 0, -0.56, 0, -0.4, ['#8a8178', '#5b554e']), 0.035);
    g.beginPath(); g.ellipse(0.2, -0.41, 0.14, 0.035, 0.1, 0, TAU); fs(g, '#5b554e', 0.025);
  }
  HC.drawHutsul = function (R, x, y, P) {
    const k = P.k || 1, g = W(R, x, y, k, P.face < 0, 0), t = P.t || 0, st = P.st;
    const air = st === 'normal' && !P.ground, run = st === 'normal' && P.ground && Math.abs(P.vx) > 0.4;
    let bob = 0, lean = 0;
    const legs = [[0, 0.05], [0, 0.05]], arms = [[0.2, 0.3], [-0.1, 0.3]]; // [angle from down (+ = forward), bend]
    if (run) {
      const ph = P.ph; bob = Math.abs(Math.sin(ph)) * 0.05; lean = clamp(Math.abs(P.vx) * 0.025, 0, 0.16);
      for (let i = 0; i < 2; i++) { const q = ph + i * Math.PI; legs[i] = [Math.sin(q) * 0.75, 0.15 + 0.95 * (0.5 + 0.5 * Math.sin(q - 1.6))]; arms[i] = [-Math.sin(q) * 0.85, 0.9]; }
    } else if (air) {
      if (P.vy > 0) { legs[1] = [0.75, 1.25]; legs[0] = [-0.35, 0.55]; arms[1] = [2.6, 0.2]; arms[0] = [-0.7, 0.5]; }
      else { legs[1] = [0.35, 0.45]; legs[0] = [-0.2, 0.9]; arms[1] = [1.7, 0.3]; arms[0] = [1.3, 0.4]; }
    } else if (st === 'climb') {
      const c = P.cph || 0; legs[0] = [0.55 + Math.sin(c) * 0.35, 1.2]; legs[1] = [0.55 - Math.sin(c) * 0.35, 1.2]; arms[0] = [2.7 + Math.sin(c) * 0.3, 0.3]; arms[1] = [2.7 - Math.sin(c) * 0.3, 0.3];
    } else if (st === 'hang' || st === 'climbUp') {
      const sw = Math.sin(t * 3) * 0.1; legs[0] = [0.1 + sw, 0.2]; legs[1] = [0.25 + sw, 0.35]; arms[0] = [2.95, 0.05]; arms[1] = [3.0, 0.05];
      if (st === 'climbUp') { const u = P.cu ? Math.min(1, P.cu.t) : 0; legs[1] = [0.9 * u, 1.3 * u]; arms[0] = arms[1] = [3.0 - u * 1.6, 0.5 * u]; lean = u * 0.25; }
    } else if (st === 'dead') { legs[0] = [0.6, 0.4]; legs[1] = [-0.6, 0.4]; arms[0] = [2.3, 0]; arms[1] = [-2.3, 0]; }
    else { bob = Math.sin(t * 2.2) * 0.012; legs[0] = [-0.08, 0.05]; legs[1] = [0.1, 0.08]; arms[0] = [-0.12, 0.22]; arms[1] = [0.1, 0.2]; }
    g.rotate(lean);
    const hipY = -0.64 - bob, shY = -1.06 - bob, L1 = 0.31, L2 = 0.31, A1 = 0.25, A2 = 0.24;
    const leg = (i, col) => {
      const [a, b] = legs[i], hx = i ? 0.04 : -0.04, kx = hx + Math.sin(a) * L1, ky = hipY + Math.cos(a) * L1, fx = kx + Math.sin(a - b) * L2, fy = ky + Math.cos(a - b) * L2;
      tube(g, [[hx, hipY], [kx, ky], [fx, fy]], 0.16, col, i ? 'rgba(255,255,255,0.10)' : null);
      // cargo pocket on the thigh (outer side)
      const tx = hx + (kx - hx) * 0.5, ty = hipY + (ky - hipY) * 0.5;
      g.save(); g.translate(tx, ty); g.rotate(-a); rr(g, -0.075, -0.06, 0.12, 0.13, 0.02); g.fillStyle = i ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)'; g.fill(); g.lineWidth = 0.018; g.strokeStyle = 'rgba(10,10,12,0.7)'; g.stroke(); g.restore();
      // black boot with a light sole line
      g.save(); g.translate(fx, fy); g.rotate(a - b);
      rr(g, -0.1, -0.09, 0.27, 0.15, 0.045); fs(g, lg(g, 0, -0.09, 0, 0.06, ['#2e2a28', '#14110f']), 0.035);
      g.fillStyle = '#4a4540'; g.fillRect(-0.09, 0.035, 0.25, 0.02);
      g.strokeStyle = 'rgba(200,190,170,0.55)'; g.lineWidth = 0.014; g.beginPath(); g.moveTo(-0.04, -0.07); g.lineTo(-0.02, -0.01); g.moveTo(0.0, -0.07); g.lineTo(0.02, -0.01); g.stroke();
      g.restore();
    };
    const arm = (i) => {
      const [a, b] = arms[i], sx = i ? 0.15 : -0.12, sy = shY + 0.08, ex = sx + Math.sin(a) * A1, ey = sy + Math.cos(a) * A1, hx = ex + Math.sin(a + b) * A2, hy = ey + Math.cos(a + b) * A2;
      stripedLimb(g, [[sx, sy], [ex, ey], [hx, hy]], 0.125);
      // wrist tattoo band on the front arm + hand
      if (i === 1) { g.save(); g.strokeStyle = '#2b2b33'; g.lineWidth = 0.022; const wx = ex + (hx - ex) * 0.78, wy = ey + (hy - ey) * 0.78; g.beginPath(); g.arc(wx, wy, 0.05, 0, TAU); g.stroke(); g.restore(); }
      circ(g, hx, hy, 0.066); fs(g, '#e8a97e', 0.03);
    };
    arm(0); leg(0, PANTS_D);
    leg(1, PANTS);
    // hips / trousers top under the belt
    rr(g, -0.18, hipY - 0.04, 0.36, 0.14, 0.04); fs(g, PANTS, 0.04);
    // torso: beige knitted vest over the striped telnyashka
    const vest = () => { g.beginPath(); g.moveTo(-0.19, hipY + 0.02); g.lineTo(-0.21, shY + 0.07); g.quadraticCurveTo(-0.2, shY - 0.03, -0.1, shY - 0.04); g.lineTo(0.1, shY - 0.04); g.quadraticCurveTo(0.2, shY - 0.03, 0.21, shY + 0.07); g.lineTo(0.19, hipY + 0.02); g.closePath(); };
    vest(); fs(g, lg(g, -0.2, shY, 0.2, hipY, ['#d9a878', '#c08c5c', '#9c6a40']), 0.045);
    // V-neck opening showing the striped shirt
    g.save(); vest(); g.clip();
    g.beginPath(); g.moveTo(-0.07, shY - 0.05); g.lineTo(0.0, shY + 0.17); g.lineTo(0.09, shY - 0.05); g.closePath(); fs(g, STRIPE_W, 0.025);
    g.strokeStyle = STRIPE_B; g.lineWidth = 0.018; for (let q = 0; q < 3; q++) { const yy = shY + 0.0 + q * 0.05; g.beginPath(); g.moveTo(-0.06 + q * 0.012, yy); g.lineTo(0.08 - q * 0.012, yy); g.stroke(); }
    // knit ribbing: vertical cable lines
    g.lineWidth = 0.016;
    for (let q = 0; q < 7; q++) { const xx = -0.18 + q * 0.058; g.strokeStyle = q % 2 ? 'rgba(90,55,25,0.35)' : 'rgba(255,225,190,0.35)'; g.beginPath(); g.moveTo(xx, shY + (xx > -0.08 && xx < 0.1 ? 0.12 : 0.02)); g.lineTo(xx + 0.005, hipY - 0.02); g.stroke(); }
    // side shading
    g.fillStyle = 'rgba(60,35,15,0.22)'; g.fillRect(-0.22, shY - 0.06, 0.07, 0.6); g.fillStyle = 'rgba(255,235,210,0.18)'; g.fillRect(0.1, shY - 0.06, 0.05, 0.6);
    // bottom ribbed hem
    g.fillStyle = 'rgba(80,50,25,0.35)'; g.fillRect(-0.22, hipY - 0.03, 0.44, 0.05);
    g.restore();
    // wide black belt with a metal buckle (over vest hem)
    rr(g, -0.2, hipY - 0.035, 0.4, 0.1, 0.02); fs(g, lg(g, 0, hipY - 0.035, 0, hipY + 0.065, ['#3a3a3e', '#17171a']), 0.03);
    rr(g, 0.0, hipY - 0.045, 0.09, 0.12, 0.015); fs(g, '#b9bcc2', 0.022); g.fillStyle = '#3a3a3e'; g.fillRect(0.035, hipY - 0.02, 0.02, 0.07);
    // head: painted driver sprite (origin = neck anchor), bobs with the body, tilts a little against the lean / in the air
    const D = HC.drv;
    g.save(); g.translate(0.02, shY + 0.0); g.rotate(st === 'dead' ? 0.3 : -lean * 0.4 + (air ? -0.06 : 0) + (run ? Math.sin(P.ph * 2) * 0.025 : 0));
    if (D && D.ready) {
      const hk = 0.00195; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.scale(hk, hk); g.drawImage(D.head, -HC.DRV_HEAD_A[0], -HC.DRV_HEAD_A[1]);
    } else fallbackHead(g);
    g.restore();
    arm(1);
  };
  // ================= small sprites =================
  let SP = null;
  function sprites() {
    if (SP) return SP; SP = {};
    SP.porcini = HC.sprite(0.9, 0.9, 0.45, 0.88, 128, (g) => {
      g.beginPath(); g.moveTo(-0.2, -0.02); g.quadraticCurveTo(-0.27, -0.3, -0.15, -0.45); g.lineTo(0.15, -0.45); g.quadraticCurveTo(0.27, -0.3, 0.2, -0.02); g.quadraticCurveTo(0, 0.03, -0.2, -0.02); g.closePath();
      fs(g, lg(g, -0.2, 0, 0.2, 0, ['#fff7e4', '#e9d6ae', '#cbb184']), 0.04);
      g.fillStyle = '#2a1a10'; circ(g, -0.07, -0.25, 0.035); g.fill(); circ(g, 0.07, -0.25, 0.035); g.fill(); g.fillStyle = '#fff'; circ(g, -0.06, -0.26, 0.012); g.fill(); circ(g, 0.08, -0.26, 0.012); g.fill();
      g.fillStyle = 'rgba(235,95,80,0.4)'; circ(g, -0.13, -0.18, 0.035); g.fill(); circ(g, 0.13, -0.18, 0.035); g.fill();
      g.beginPath(); g.moveTo(-0.4, -0.4); g.quadraticCurveTo(-0.42, -0.78, 0, -0.8); g.quadraticCurveTo(0.42, -0.78, 0.4, -0.4); g.quadraticCurveTo(0, -0.33, -0.4, -0.4); g.closePath();
      fs(g, lg(g, 0, -0.8, 0, -0.38, ['#b46a32', '#8a4b22', '#5c2e12']), 0.045);
      g.beginPath(); g.ellipse(-0.14, -0.66, 0.12, 0.05, -0.4, 0, TAU); g.fillStyle = 'rgba(255,230,190,0.45)'; g.fill();
    });
    SP.amanita = HC.sprite(0.8, 0.8, 0.4, 0.78, 128, (g) => {
      g.beginPath(); g.moveTo(-0.11, 0); g.lineTo(-0.09, -0.36); g.lineTo(0.09, -0.36); g.lineTo(0.11, 0); g.closePath(); fs(g, lg(g, -0.1, 0, 0.1, 0, ['#ffffff', '#dcd6cc']), 0.035);
      g.beginPath(); g.ellipse(0, -0.22, 0.15, 0.04, 0, 0, TAU); fs(g, '#f4f0ea', 0.025);
      // angry eyes on the stem
      g.fillStyle = '#2a1a10'; circ(g, -0.045, -0.12, 0.022); g.fill(); circ(g, 0.045, -0.12, 0.022); g.fill();
      g.beginPath(); g.moveTo(-0.08, -0.17); g.lineTo(-0.02, -0.14); g.moveTo(0.08, -0.17); g.lineTo(0.02, -0.14); g.lineWidth = 0.02; g.strokeStyle = '#2a1a10'; g.stroke();
      g.beginPath(); g.moveTo(-0.36, -0.32); g.quadraticCurveTo(-0.36, -0.7, 0, -0.71); g.quadraticCurveTo(0.36, -0.7, 0.36, -0.32); g.quadraticCurveTo(0, -0.27, -0.36, -0.32); g.closePath();
      fs(g, lg(g, 0, -0.71, 0, -0.3, ['#ff5a40', '#e3241b', '#9e1009']), 0.04);
      g.fillStyle = '#fff'; [[-0.2, -0.45, 0.05], [0.02, -0.6, 0.06], [0.2, -0.43, 0.045], [-0.07, -0.4, 0.035], [0.15, -0.6, 0.035], [-0.2, -0.6, 0.03]].forEach(([a, b, r]) => { circ(g, a, b, r); g.fill(); });
    });
    SP.banosh = HC.sprite(1.0, 1.0, 0.5, 0.92, 128, (g) => {
      g.beginPath(); g.arc(0, -0.5, 0.36, Math.PI * 1.05, Math.PI * 1.95); g.lineWidth = 0.08; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.04; g.strokeStyle = '#6a6a6a'; g.stroke();
      g.beginPath(); g.moveTo(-0.36, -0.36); g.quadraticCurveTo(-0.46, -0.32, -0.38, -0.12); g.quadraticCurveTo(-0.3, 0.02, 0, 0.02); g.quadraticCurveTo(0.3, 0.02, 0.38, -0.12); g.quadraticCurveTo(0.46, -0.32, 0.36, -0.36); g.closePath();
      fs(g, lg(g, -0.4, 0, 0.4, 0, ['#3a3a3a', '#1c1c1c', '#4a4a4a']), 0.045);
      g.beginPath(); g.ellipse(0, -0.37, 0.39, 0.07, 0, 0, TAU); fs(g, '#2a2a2a', 0.04);
      g.beginPath(); g.moveTo(-0.33, -0.38); g.quadraticCurveTo(-0.2, -0.66, 0, -0.64); g.quadraticCurveTo(0.2, -0.66, 0.33, -0.38); g.closePath(); fs(g, lg(g, 0, -0.66, 0, -0.38, ['#fff1a0', '#ffd23a', '#e09a10']), 0.035);
      g.fillStyle = '#ffffff'; [[-0.12, -0.5], [0.05, -0.57], [0.15, -0.47], [-0.02, -0.46], [0.22, -0.42], [-0.22, -0.43]].forEach(([a, b]) => { rr(g, a - 0.03, b - 0.025, 0.06, 0.05, 0.015); g.fill(); });
      g.fillStyle = '#c4161c'; g.fillRect(-0.3, -0.24, 0.6, 0.05); g.fillStyle = '#f2c14e'; for (let i = 0; i < 6; i++) g.fillRect(-0.27 + i * 0.1, -0.23, 0.04, 0.03);
    });
    const crate = (used) => HC.sprite(1.08, 1.08, 0.04, 1.04, 96, (g) => {
      rr(g, 0, -1, 1, 1, 0.08); fs(g, used ? lg(g, 0, -1, 0, 0, ['#8d7a66', '#5e4e3e']) : lg(g, 0, -1, 0, 0, ['#e3a862', '#b97a3e', '#8d5528']), 0.06);
      g.strokeStyle = used ? 'rgba(0,0,0,0.25)' : 'rgba(90,50,20,0.55)'; g.lineWidth = 0.025; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0.06, -1 + i * 0.25); g.lineTo(0.94, -1 + i * 0.25); g.stroke(); }
      rr(g, 0.06, -0.94, 0.88, 0.88, 0.05); g.lineWidth = 0.035; g.strokeStyle = used ? '#4a3e32' : '#6e3d17'; g.stroke();
      g.fillStyle = used ? '#3e342a' : '#5a3215'; [[0.13, -0.87], [0.87, -0.87], [0.13, -0.13], [0.87, -0.13]].forEach(([a, b]) => { circ(g, a, b, 0.04); g.fill(); });
      if (used) return;
      // embroidered band + golden sun rosette
      g.fillStyle = '#f6ecd6'; g.fillRect(0.08, -0.6, 0.84, 0.2);
      for (let i = 0; i < 11; i++) { g.fillStyle = i % 2 ? '#c4161c' : '#1d1410'; g.fillRect(0.1 + i * 0.075, -0.56 + (i % 2) * 0.05, 0.05, 0.05); }
      g.save(); g.translate(0.5, -0.5);
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -0.08); g.lineTo(0.06, -0.26); g.lineTo(0, -0.33); g.lineTo(-0.06, -0.26); g.closePath(); fs(g, '#ffd23a', 0.025); }
      circ(g, 0, 0, 0.12); fs(g, lg(g, -0.1, -0.1, 0.1, 0.1, ['#fff4c4', '#f2b705']), 0.03); g.fillStyle = '#c4161c'; circ(g, 0, 0, 0.045); g.fill(); g.restore();
    });
    SP.crate = crate(false); SP.crateUsed = crate(true);
    return SP;
  }
  function drawSp(R, sp, x, y, k, flip, ang, alpha) { const g = W(R, x, y, k, flip, ang); const q = 1 / sp.px; g.scale(q, q); if (alpha !== undefined) g.globalAlpha = alpha; g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px); g.globalAlpha = 1; }

  // ================= enemies =================
  function drawEnemy(R, e, t) {
    const sq = e.alive ? 1 : Math.max(0.25, 1 - e.sq * 6), fade = e.alive ? 1 : Math.max(0, 1 - (e.sq - 0.35) * 3);
    if (fade <= 0) return;
    const paw = e.alive && e.mode === 'paw', chg = e.alive && e.mode === 'charge';
    const g = W(R, e.x + (paw ? Math.sin(t * 40) * 0.025 : 0), e.y, 1, e.dir < 0); g.scale(1, sq); g.globalAlpha = fade;
    if (chg) g.rotate(0.12);
    if (paw) { // charge telegraph: red "!" above the ram
      g.save(); g.scale(e.dir < 0 ? -1 : 1, 1); const by = -1.25 - Math.abs(Math.sin(t * 10)) * 0.08;
      g.font = '900 0.62px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 0.12; g.strokeStyle = INK; g.strokeText('!', 0, by); g.fillStyle = '#ff3b2a'; g.fillText('!', 0, by); g.restore();
      g.fillStyle = 'rgba(230,230,230,0.7)'; circ(g, 0.65 + Math.sin(t * 12) * 0.05, -0.55, 0.06 + Math.abs(Math.sin(t * 8)) * 0.04); g.fill();
    }
    const ph = e.ph, w = Math.sin(ph);
    if (e.kind === 'ram') {
      for (let i = 0; i < 4; i++) { const lx = -0.28 + i * 0.18, a = Math.sin(ph + i * 1.6) * 0.3; tube(g, [[lx, -0.32], [lx + Math.sin(a) * 0.3, -0.02]], 0.07, '#3a2a22'); }
      const wool = [[-0.25, -0.55, 0.2], [0, -0.62, 0.22], [0.22, -0.52, 0.18], [-0.12, -0.4, 0.2], [0.12, -0.38, 0.19], [-0.32, -0.42, 0.15]];
      g.fillStyle = INK; wool.forEach(([a, b, r]) => { circ(g, a, b, r + 0.035); g.fill(); });
      wool.forEach(([a, b, r]) => { circ(g, a, b, r); g.fillStyle = '#f4efe2'; g.fill(); });
      g.fillStyle = 'rgba(255,255,255,0.7)'; circ(g, -0.05, -0.7, 0.08); g.fill();
      g.beginPath(); g.ellipse(0.42, -0.6, 0.17, 0.13, 0.3, 0, TAU); fs(g, '#4a3a32', 0.035);
      g.beginPath(); g.arc(0.33, -0.66, 0.11, -0.5, Math.PI * 1.4); g.lineWidth = 0.09; g.strokeStyle = INK; g.stroke(); g.lineWidth = 0.06; g.strokeStyle = '#d9b47a'; g.stroke();
      circ(g, 0.47, -0.64, 0.04); fs(g, '#fff', 0.015); g.fillStyle = '#c4161c'; circ(g, 0.48, -0.64, 0.02); g.fill();
      g.beginPath(); g.moveTo(0.4, -0.71); g.lineTo(0.53, -0.67); g.lineWidth = 0.025; g.strokeStyle = INK; g.stroke();
    } else if (e.kind === 'goose') {
      for (let i = 0; i < 2; i++) { const a = Math.sin(ph + i * Math.PI) * 0.35; tube(g, [[-0.02 + i * 0.1, -0.3], [-0.02 + i * 0.1 + Math.sin(a) * 0.28, -0.03]], 0.05, '#f08a1a'); g.beginPath(); g.ellipse(0.05 + i * 0.1 + Math.sin(a) * 0.28, -0.02, 0.09, 0.03, 0, 0, TAU); fs(g, '#f08a1a', 0.02); }
      g.beginPath(); g.ellipse(-0.05, -0.45, 0.36, 0.22, -0.1, 0, TAU); fs(g, lg(g, 0, -0.67, 0, -0.23, ['#ffffff', '#dfe4ea']), 0.04);
      g.beginPath(); g.moveTo(-0.38, -0.5); g.lineTo(-0.52, -0.62); g.lineTo(-0.4, -0.42); g.closePath(); fs(g, '#e8ecf0', 0.03);
      g.beginPath(); g.ellipse(-0.1, -0.47, 0.18, 0.1, -0.2, 0, TAU); g.fillStyle = 'rgba(150,160,175,0.35)'; g.fill();
      const nx = 0.28 + w * 0.03; tube(g, [[0.22, -0.5], [0.32, -0.72], [nx, -0.9]], 0.12, '#ffffff');
      circ(g, nx + 0.02, -0.95, 0.11); fs(g, '#ffffff', 0.035);
      const open = Math.abs(Math.sin(t * 6 + e.x)) * 0.05;
      g.beginPath(); g.moveTo(nx + 0.1, -0.98); g.lineTo(nx + 0.3, -0.95 - open); g.lineTo(nx + 0.1, -0.92); g.closePath(); fs(g, '#f08a1a', 0.025);
      g.beginPath(); g.moveTo(nx + 0.1, -0.92); g.lineTo(nx + 0.27, -0.9 + open); g.lineTo(nx + 0.1, -0.89); g.closePath(); fs(g, '#d96a0a', 0.02);
      g.fillStyle = INK; circ(g, nx + 0.05, -0.98, 0.022); g.fill(); g.beginPath(); g.moveTo(nx - 0.03, -1.05); g.lineTo(nx + 0.1, -1.01); g.lineWidth = 0.03; g.strokeStyle = INK; g.stroke();
    } else if (e.kind === 'snowman') {
      const sl = Math.sin(ph * 0.5) * 0.04;
      circ(g, 0, -0.33, 0.33); fs(g, lg(g, -0.2, -0.6, 0.2, 0, ['#ffffff', '#cfdff0']), 0.04);
      circ(g, sl, -0.83, 0.23); fs(g, lg(g, -0.2, -1.05, 0.2, -0.6, ['#ffffff', '#d4e2f2']), 0.04);
      tube(g, [[-0.15, -0.6], [-0.42, -0.75 + w * 0.08], [-0.52, -0.9 + w * 0.1]], 0.035, '#6a4a2a'); tube(g, [[0.17, -0.6], [0.45, -0.78 - w * 0.08], [0.56, -0.9]], 0.035, '#6a4a2a');
      rr(g, -0.22 + sl, -0.66, 0.44, 0.08, 0.03); fs(g, '#c4161c', 0.025); rr(g, -0.12 + sl, -0.66, 0.09, 0.22, 0.03); fs(g, '#c4161c', 0.025);
      g.fillStyle = INK; circ(g, 0.04 + sl, -0.88, 0.03); g.fill(); circ(g, 0.14 + sl, -0.88, 0.03); g.fill();
      g.beginPath(); g.moveTo(-0.01 + sl, -0.97); g.lineTo(0.08 + sl, -0.93); g.moveTo(0.19 + sl, -0.97); g.lineTo(0.11 + sl, -0.93); g.lineWidth = 0.03; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(0.1 + sl, -0.82); g.lineTo(0.38 + sl, -0.79); g.lineTo(0.1 + sl, -0.76); g.closePath(); fs(g, '#f08a1a', 0.025);
      g.beginPath(); g.moveTo(-0.14 + sl, -1.02); g.lineTo(-0.11 + sl, -1.22); g.lineTo(0.15 + sl, -1.22); g.lineTo(0.18 + sl, -1.02); g.closePath(); fs(g, '#5a6a7a', 0.03);
      g.fillStyle = INK; for (let i = 0; i < 3; i++) { circ(g, 0.06, -0.42 + i * 0.12, 0.03); g.fill(); }
    } else { // beetle: stone shell with glowing eyes
      for (let i = 0; i < 3; i++) for (let s = -1; s <= 1; s += 2) { const lx = -0.2 + i * 0.2, a = Math.sin(ph * 1.5 + i + s) * 0.25; tube(g, [[lx, -0.18], [lx + 0.1 * s + a * 0.2, -0.08], [lx + 0.15 * s + a * 0.3, -0.01]], 0.035, '#2a221c'); }
      g.beginPath(); g.moveTo(-0.45, -0.12); g.quadraticCurveTo(-0.42, -0.62, 0.05, -0.62); g.quadraticCurveTo(0.42, -0.6, 0.45, -0.14); g.closePath(); fs(g, lg(g, 0, -0.62, 0, -0.1, ['#a89a8a', '#6f6254', '#4a4038']), 0.045);
      g.beginPath(); g.moveTo(-0.15, -0.6); g.lineTo(-0.05, -0.42); g.lineTo(-0.18, -0.25); g.moveTo(0.15, -0.55); g.lineTo(0.22, -0.35); g.lineWidth = 0.025; g.strokeStyle = 'rgba(30,20,10,0.6)'; g.stroke();
      g.fillStyle = '#6b8a3a'; circ(g, -0.25, -0.5, 0.06); g.fill(); circ(g, -0.18, -0.55, 0.045); g.fill();
      g.beginPath(); g.ellipse(0.43, -0.2, 0.13, 0.11, 0, 0, TAU); fs(g, '#3a322c', 0.035);
      g.fillStyle = '#ffb020'; circ(g, 0.47, -0.24, 0.035); g.fill(); g.fillStyle = '#fff6c0'; circ(g, 0.475, -0.245, 0.013); g.fill();
      g.beginPath(); g.moveTo(0.53, -0.14); g.quadraticCurveTo(0.65, -0.12, 0.62, -0.04); g.lineWidth = 0.03; g.strokeStyle = INK; g.stroke();
    }
    g.globalAlpha = 1;
  }

  // ================= level props =================
  function theme(m) {
    if (m.snow) return { plank: ['#e6f4ff', '#a9d2f0', '#6fa4cf'], plankInk: '#3b6a90', ladder: '#8a6040', rock: ['#9aa8b8', '#6b7888'] };
    if (m.quarry) return { plank: ['#ffd84a', '#f2b705', '#a87a00'], plankInk: INK, ladder: '#8c96a0', rock: ['#b9a98a', '#7d6b55'] };
    return { plank: ['#e0a764', '#b97a3e', '#7d4a1f'], plankInk: INK, ladder: '#a8703a', rock: ['#9b8a74', '#6a5a48'] };
  }
  function drawBlock(R, A, m, s, edgeL, edgeR) {
    // soil/rock body (map soil pattern), ink outline, grass/snow/gravel cap with drips
    const g = R.g, sc = R.s, dpr = R.dpr, TEX = 64, k = sc / TEX;
    const top = s.y + s.h, bot = Math.max(s.y, R.cam.y - R.H / sc);
    g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (R.W / 2 - R.cam.x * sc), dpr * (R.H / 2 + R.cam.y * sc));
    const X = s.x * TEX, Y = -top * TEX, Wd = s.w * TEX, Hd = (top - bot) * TEX + 4;
    g.beginPath(); g.rect(X, Y, Wd, Hd); g.fillStyle = A.pat; g.fill();
    g.save(); g.clip();
    if (s.kind === 'rock') { g.fillStyle = 'rgba(70,60,50,0.28)'; g.fillRect(X, Y, Wd, Hd); g.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i < s.h; i++) g.fillRect(X + ((i * 37) % Math.max(1, Wd - 40)), Y + i * TEX + 20, 34, 6); }
    const dg = g.createLinearGradient(0, Y, 0, Y + 3 * TEX); dg.addColorStop(0, 'rgba(0,0,0,0)'); dg.addColorStop(1, 'rgba(0,0,0,0.28)'); g.fillStyle = dg; g.fillRect(X, Y, Wd, Hd);
    g.fillStyle = 'rgba(255,255,255,0.10)'; if (edgeL) g.fillRect(X, Y, 0.12 * TEX, Hd); g.fillStyle = 'rgba(0,0,0,0.16)'; if (edgeR) g.fillRect(X + Wd - 0.14 * TEX, Y, 0.14 * TEX, Hd);
    g.restore();
    g.lineWidth = 0.07 * TEX; g.strokeStyle = INK; g.beginPath();
    if (edgeL) { g.moveTo(X, Y + Hd); g.lineTo(X, Y); } else g.moveTo(X, Y);
    g.lineTo(X + Wd, Y); if (edgeR) g.lineTo(X + Wd, Y + Hd); g.stroke();
    // cap
    const capH = (m.snow ? 0.34 : 0.28) * TEX, c0 = m.snow ? '#8fa9c6' : (m.quarry ? '#5d4d3e' : '#1f4a12');
    const x0 = X - (edgeL ? 0.08 * TEX : 0), x1 = X + Wd + (edgeR ? 0.08 * TEX : 0);
    g.beginPath(); g.moveTo(x0, Y - 0.05 * TEX);
    g.lineTo(x1, Y - 0.05 * TEX); g.lineTo(x1, Y + capH * 0.7);
    const n = Math.max(2, Math.round(s.w * 2.2)), step = (x1 - x0) / n;
    for (let i = n; i > 0; i--) { const xa = x0 + i * step, xb = xa - step; g.quadraticCurveTo((xa + xb) / 2, Y + capH * (1.25 + ((i * 7) % 3) * 0.12), xb, Y + capH * 0.7); }
    g.closePath(); g.fillStyle = c0; g.fill();
    g.save(); g.translate(0, -0.06 * TEX); g.fillStyle = m.grass[1]; g.fill(); g.restore();
    g.fillStyle = m.grass[2]; rr(g, x0 + 0.1 * TEX, Y - 0.06 * TEX, x1 - x0 - 0.2 * TEX, 0.09 * TEX, 0.04 * TEX); g.fill();
    g.lineWidth = 0.05 * TEX; g.strokeStyle = INK; g.beginPath(); g.moveTo(x0, Y - 0.06 * TEX); g.lineTo(x1, Y - 0.06 * TEX); g.stroke();
    if (m.snow) { g.fillStyle = '#e8f4ff'; for (let i = 0; i < s.w * 1.3; i++) { const ix = X + (i + 0.5) * TEX / 1.3, ih = (0.18 + ((i * 13) % 5) * 0.05) * TEX; g.beginPath(); g.moveTo(ix - 0.06 * TEX, Y + capH * 0.8); g.lineTo(ix, Y + capH * 0.8 + ih); g.lineTo(ix + 0.06 * TEX, Y + capH * 0.8); g.closePath(); g.fill(); g.lineWidth = 0.02 * TEX; g.strokeStyle = '#7f9ab8'; g.stroke(); } }
    // tufts on top
    for (let x = s.x + 0.4; x < s.x + s.w - 0.3; x += 0.55) {
      const h = HC.hash(Math.round(x * 4), m.seed + 9); if (h > (m.quarry ? 0.22 : 0.45)) continue;
      const sp = A.tufts[Math.floor(h * 40) % 4]; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(R.sx(x), R.sy(top + 0.1)); const kk = sc / sp.px * (0.45 + h * 0.5); g.scale(kk, kk); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
    }
  }
  function drawPlat(R, m, p, t) {
    const T = theme(m), g = W(R, p.x, p.y, 1), w = p.w, th = 0.42;
    if (p.mv) { // chains / ropes going up
      g.lineWidth = 0.04; g.strokeStyle = m.quarry ? '#555' : '#8a6a40'; g.setLineDash([0.08, 0.06]); g.beginPath(); g.moveTo(0.25, 0); g.lineTo(0.25, -8); g.moveTo(w - 0.25, 0); g.lineTo(w - 0.25, -8); g.stroke(); g.setLineDash([]);
    }
    rr(g, 0, -0.03, w, th, 0.1); fs(g, lg(g, 0, 0, 0, th, T.plank), 0.06);
    if (m.quarry) { g.save(); rr(g, 0.05, th * 0.55, w - 0.1, th * 0.3, 0.04); g.clip(); for (let i = -1; i < w * 4; i++) { g.beginPath(); g.moveTo(i * 0.25, th); g.lineTo(i * 0.25 + 0.12, th); g.lineTo(i * 0.25 + 0.27, 0); g.lineTo(i * 0.25 + 0.15, 0); g.closePath(); g.fillStyle = INK; g.fill(); } g.restore(); }
    else if (m.snow) { g.fillStyle = 'rgba(255,255,255,0.7)'; rr(g, 0.12, 0.04, w * 0.5, 0.07, 0.03); g.fill(); g.fillStyle = 'rgba(255,255,255,0.4)'; rr(g, w * 0.65, 0.05, w * 0.2, 0.05, 0.02); g.fill(); }
    else { g.strokeStyle = 'rgba(70,35,10,0.6)'; g.lineWidth = 0.025; g.beginPath(); g.moveTo(0.1, th * 0.5); g.lineTo(w - 0.1, th * 0.5); g.stroke(); for (let x = 0.5; x < w; x += 0.8) { g.beginPath(); g.moveTo(x, 0.02); g.lineTo(x, th - 0.04); g.stroke(); } g.fillStyle = '#d4dae0'; for (let x = 0.2; x < w; x += 0.8) { circ(g, x, 0.1, 0.03); g.fill(); circ(g, x, th - 0.12, 0.03); g.fill(); } }
    g.fillStyle = 'rgba(255,255,255,0.35)'; rr(g, 0.08, 0.01, w - 0.16, 0.06, 0.03); g.fill();
    if (!m.snow && !m.quarry) { g.fillStyle = m.grass[1]; rr(g, -0.03, -0.08, w + 0.06, 0.12, 0.05); fs(g, m.grass[1], 0.035); }
  }
  function drawLadder(R, m, l) {
    const T = theme(m), g = W(R, l.x, l.y + l.h, 1), w = l.w, h = l.h;
    tube(g, [[0.1, -0.15], [0.1, h]], 0.1, T.ladder, 'rgba(255,255,255,0.25)'); tube(g, [[w - 0.1, -0.15], [w - 0.1, h]], 0.1, T.ladder, 'rgba(255,255,255,0.25)');
    for (let y = 0.25; y < h; y += 0.42) tube(g, [[0.12, y], [w - 0.12, y]], 0.07, T.ladder);
    if (m.snow) { g.fillStyle = '#fff'; rr(g, 0, -0.22, 0.2, 0.1, 0.05); g.fill(); rr(g, w - 0.2, -0.22, 0.2, 0.1, 0.05); g.fill(); }
  }
  function drawSign(R, x, y, text) {
    const g = W(R, x, y, 1); tube(g, [[0, 0], [0, -1.3]], 0.12, '#8a5a2b');
    g.beginPath(); g.moveTo(-0.7, -1.75); g.lineTo(0.55, -1.75); g.lineTo(0.85, -1.5); g.lineTo(0.55, -1.25); g.lineTo(-0.7, -1.25); g.closePath(); fs(g, lg(g, 0, -1.75, 0, -1.25, ['#e3a862', '#b97a3e']), 0.05);
    g.font = '900 0.26px system-ui, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a1e0a'; g.fillText(text, 0.0, -1.5);
  }
  function drawLever(R, lv, t) {
    const g = W(R, lv.x, lv.y, 1);
    // control box + board
    rr(g, -0.4, -0.9, 0.8, 0.9, 0.08); fs(g, lg(g, 0, -0.9, 0, 0, ['#ffd84a', '#d99a00']), 0.05);
    g.fillStyle = INK; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-0.4 + i * 0.25, -0.15); g.lineTo(-0.28 + i * 0.25, -0.15); g.lineTo(-0.4 + i * 0.25 + 0.2, -0.0); g.lineTo(-0.52 + i * 0.25 + 0.2, -0.0); g.closePath(); g.fill(); }
    const a = -0.7 + lv.t * 1.4 + (lv.pulled ? 0 : Math.sin(t * 4) * 0.06);
    g.save(); g.translate(0, -0.85); g.rotate(a); tube(g, [[0, 0], [0, -0.75]], 0.08, '#c9d1d8', '#fff'); circ(g, 0, -0.8, 0.13); fs(g, '#e3241b', 0.04); g.restore();
    tube(g, [[0.9, 0], [0.9, -2.2]], 0.1, '#8a5a2b');
    rr(g, 0.25, -2.75, 1.6, 0.6, 0.08); fs(g, '#f6ecd6', 0.05); g.font = '900 0.2px system-ui, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#c4161c'; g.fillText('ШЛАГБАУМ', 1.05, -2.56); g.fillStyle = '#1d1410'; g.fillText('↑ відкрити', 1.05, -2.33);
    if (!lv.pulled) { const b = Math.sin(t * 5) * 0.08; g.beginPath(); g.moveTo(-0.15, -2.1 + b); g.lineTo(0.15, -2.1 + b); g.lineTo(0, -1.85 + b); g.closePath(); fs(g, '#ffd23a', 0.035); }
  }
  function drawCarParked(R, G, x, y) {
    const VA = R.vehAssets(G.vdef.id), v = G.vdef; if (!VA.empty) VA.empty = HC.makeBody(G.vdef.id, true);
    const cy = y - v.wheels[0].y + v.wheels[0].r - 0.04;
    R.spr(VA.empty, x, cy, 0); v.wheels.forEach((w, i) => R.spr(VA.wheels[i], x + w.x, cy + w.y, 0));
  }

  // ================= bosses =================
  function drawMolfar(R, A, t) {
    const m = A.m; if (!m) return; const g = W(R, m.x, m.y, 1.25), al = A.state === 'done' ? Math.max(0, 1 - (m.y - A.gy - 6.4) / 3) : 1; g.globalAlpha = al;
    // storm cloud
    const blobs = [[-1.1, 0.2, 0.55], [-0.5, 0.0, 0.7], [0.3, 0.05, 0.65], [1.0, 0.25, 0.5], [0, 0.4, 0.6], [-0.8, 0.45, 0.45], [0.8, 0.5, 0.45]];
    g.fillStyle = INK; blobs.forEach(([a, b, r]) => { circ(g, a, b, r + 0.05); g.fill(); });
    blobs.forEach(([a, b, r]) => { circ(g, a, b, r); g.fillStyle = '#5a6478'; g.fill(); });
    blobs.forEach(([a, b, r]) => { circ(g, a - r * 0.2, b - r * 0.25, r * 0.6); g.fillStyle = '#7a849a'; g.fill(); });
    // figure: dark cloak, white beard, kresania hat, staff with glowing top
    const ch = m.charge > 0, bob = Math.sin(t * 2) * 0.04;
    g.translate(0, -0.15 + bob);
    g.beginPath(); g.moveTo(-0.45, 0); g.lineTo(-0.28, -1.3); g.quadraticCurveTo(0, -1.45, 0.28, -1.3); g.lineTo(0.45, 0); g.closePath(); fs(g, lg(g, 0, -1.4, 0, 0, ['#2a2f4a', '#141726']), 0.05);
    g.fillStyle = '#f2c14e'; for (let i = 0; i < 6; i++) { circ(g, -0.25 + (i % 3) * 0.25, -0.35 - Math.floor(i / 3) * 0.4, 0.035); g.fill(); }
    g.beginPath(); g.moveTo(-0.28, -0.25); g.lineTo(0.28, -0.25); g.lineWidth = 0.08; g.strokeStyle = '#c4161c'; g.stroke();
    circ(g, 0, -1.55, 0.24); fs(g, '#f0c09a', 0.045);
    g.beginPath(); g.moveTo(-0.2, -1.5); g.quadraticCurveTo(-0.22, -1.0, 0, -0.85); g.quadraticCurveTo(0.22, -1.0, 0.2, -1.5); g.quadraticCurveTo(0, -1.38, -0.2, -1.5); g.closePath(); fs(g, '#f4f4f4', 0.035);
    g.fillStyle = ch ? '#7fe0ff' : INK; circ(g, -0.08, -1.6, 0.035); g.fill(); circ(g, 0.08, -1.6, 0.035); g.fill();
    g.beginPath(); g.moveTo(-0.16, -1.69); g.lineTo(-0.03, -1.65); g.moveTo(0.16, -1.69); g.lineTo(0.03, -1.65); g.lineWidth = 0.05; g.strokeStyle = '#eee'; g.stroke();
    g.beginPath(); g.ellipse(0, -1.74, 0.34, 0.06, 0, 0, TAU); fs(g, '#1e1b1a', 0.035); g.beginPath(); g.moveTo(-0.18, -1.74); g.lineTo(-0.15, -1.95); g.lineTo(0.15, -1.95); g.lineTo(0.18, -1.74); g.closePath(); fs(g, '#2a2626', 0.035);
    g.fillStyle = '#c4161c'; g.fillRect(-0.17, -1.82, 0.34, 0.05);
    const sa = ch ? -1.05 : -0.2; g.save(); g.translate(0.45, ch ? -1.05 : -0.8); g.rotate(sa); tube(g, [[0, 0.7], [0, -1.0]], 0.07, '#6a4a2a'); tube(g, [[-0.03, 0.1], [-0.3, -0.05]], 0.1, '#2a2f4a');
    const gl = g.createRadialGradient(0, -1.1, 0, 0, -1.1, ch ? 0.45 : 0.25); gl.addColorStop(0, 'rgba(220,250,255,1)'); gl.addColorStop(0.4, 'rgba(120,210,255,0.8)'); gl.addColorStop(1, 'rgba(120,210,255,0)'); g.fillStyle = gl; circ(g, 0, -1.1, ch ? 0.45 : 0.25); g.fill(); g.restore();
    g.globalAlpha = 1;
  }
  function drawStrikes(R, A, t) {
    for (const s of A.strikes) {
      if (s.t < HC.ADV.WARN) { // telegraph on the ground
        const k = s.t / HC.ADV.WARN, g = W(R, s.x, A.gy, 1); const pulse = 0.5 + 0.5 * Math.sin(t * 30);
        g.beginPath(); g.ellipse(0, 0, 0.8, 0.24, 0, 0, TAU); g.fillStyle = `rgba(140,230,255,${0.4 + k * 0.5 * pulse})`; g.shadowColor = '#bfefff'; g.shadowBlur = 0.6 * R.s * (0.5 + pulse); g.fill(); g.lineWidth = 0.07; g.strokeStyle = `rgba(240,252,255,${0.6 + k * 0.4})`; g.stroke(); g.shadowBlur = 0;
        g.globalAlpha = k * 0.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -12); g.lineWidth = 0.05 + k * 0.08; g.strokeStyle = '#bfefff'; g.setLineDash([0.3, 0.25]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.font = '900 0.6px system-ui, Arial'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 0.1; g.strokeText('!', 0, -0.4); g.fillText('!', 0, -0.4);
      } else {
        const g = W(R, s.x, A.gy, 1), a = Math.max(0, 1 - (s.t - HC.ADV.WARN) / 0.45), rnd = HC.rnd(Math.floor(s.seed + s.t * 25));
        const pts = [[0, 0]]; for (let y = -0.8; y > -12; y -= 0.8) pts.push([(rnd() - 0.5) * 0.9, y]);
        const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
        g.globalAlpha = a; path(); g.lineWidth = 0.7; g.strokeStyle = 'rgba(120,210,255,0.35)'; g.stroke(); path(); g.lineWidth = 0.28; g.strokeStyle = '#bfefff'; g.stroke(); path(); g.lineWidth = 0.1; g.strokeStyle = '#ffffff'; g.stroke();
        const gl = g.createRadialGradient(0, 0, 0, 0, 0, 1.6); gl.addColorStop(0, 'rgba(255,255,255,0.9)'); gl.addColorStop(1, 'rgba(150,220,255,0)'); g.fillStyle = gl; g.beginPath(); g.ellipse(0, 0, 1.6, 0.6, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
      }
    }
  }
  function drawMeteors(R, A, t) { // Moon boss: telegraphed meteor impacts (same timing as the Molfar strikes)
    for (const s of A.strikes) {
      if (s.t < HC.ADV.WARN) {
        const k = s.t / HC.ADV.WARN, pulse = 0.5 + 0.5 * Math.sin(t * 30); let g = W(R, s.x, A.gy, 1);
        g.beginPath(); g.ellipse(0, 0, 0.95, 0.24, 0, 0, TAU); g.fillStyle = `rgba(255,120,40,${0.2 + k * 0.45 * pulse})`; g.fill(); g.lineWidth = 0.05; g.strokeStyle = `rgba(255,220,150,${0.5 + k * 0.5})`; g.stroke();
        g.font = '900 0.6px system-ui, Arial'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 0.1; g.strokeText('!', 0, -0.4); g.fillText('!', 0, -0.4);
        const mx = s.x + (1 - k) * 7, my = A.gy + 0.4 + (1 - k) * 13; g = W(R, mx, my, 1);
        g.globalAlpha = 0.8; g.beginPath(); g.moveTo(-0.3, -0.2); g.lineTo(2.6, -3.6); g.lineTo(0.35, 0.25); g.closePath(); const tl = g.createLinearGradient(0, 0, 2.4, -3.4); tl.addColorStop(0, 'rgba(255,200,90,0.9)'); tl.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = tl; g.fill(); g.globalAlpha = 1;
        g.save(); g.rotate(t * 5 + s.seed); g.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r = 0.42 + ((i * 37 + Math.floor(s.seed)) % 5) * 0.04; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); fs(g, lg(g, -0.4, -0.4, 0.4, 0.4, ['#ffcf7a', '#a0522d', '#4a2a1a']), 0.05); g.restore();
      } else {
        const g = W(R, s.x, A.gy, 1), a = Math.max(0, 1 - (s.t - HC.ADV.WARN) / 0.45);
        g.globalAlpha = a; const gl = g.createRadialGradient(0, -0.3, 0, 0, -0.3, 2.0); gl.addColorStop(0, 'rgba(255,250,220,0.95)'); gl.addColorStop(0.4, 'rgba(255,150,60,0.7)'); gl.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = gl; g.beginPath(); g.ellipse(0, -0.3, 2.0, 1.2, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
      }
    }
  }
  function drawExcavator(R, A, t) {
    const e = A.ex || { x: A.x1 + 3.2, y: A.gy + 1.6, arm: 0 }, broken = A.state === 'done';
    // raised rock ledge it stands on (background)
    let g = W(R, e.x - 0.5, A.gy, 1);
    g.beginPath(); g.moveTo(-3.5, 0); g.lineTo(-3.0, -1.6); g.lineTo(4.5, -1.7); g.lineTo(5, 0); g.closePath(); fs(g, lg(g, 0, -1.7, 0, 0, ['#b9a98a', '#7d6b55']), 0.06);
    g = W(R, e.x, e.y, 1);
    // tracks
    rr(g, -2.0, -0.55, 3.6, 0.6, 0.3); fs(g, '#2b2b2b', 0.06); for (let i = 0; i < 5; i++) { circ(g, -1.7 + i * 0.75, -0.25, 0.2); fs(g, '#6a6a6a', 0.03); }
    // body + cab
    rr(g, -1.9, -1.55, 3.3, 1.05, 0.12); fs(g, lg(g, 0, -1.55, 0, -0.5, ['#ffd84a', '#f2b705', '#b88600']), 0.06);
    rr(g, -0.1, -2.8, 1.4, 1.3, 0.12); fs(g, lg(g, 0, -2.8, 0, -1.5, ['#ffd84a', '#e0a800']), 0.06);
    rr(g, 0.05, -2.65, 1.1, 0.8, 0.06); fs(g, lg(g, 0, -2.65, 0, -1.85, ['#bfe8ff', '#5c95c4']), 0.04);
    // angry eyes in the window
    g.fillStyle = broken ? '#555' : '#ff3a1a'; g.beginPath(); g.moveTo(0.25, -2.35); g.lineTo(0.55, -2.25); g.lineTo(0.25, -2.15); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0.95, -2.35); g.lineTo(0.65, -2.25); g.lineTo(0.95, -2.15); g.closePath(); g.fill();
    g.fillStyle = INK; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(-1.85 + i * 0.5, -0.95); g.lineTo(-1.6 + i * 0.5, -0.95); g.lineTo(-1.45 + i * 0.5, -0.75); g.lineTo(-1.7 + i * 0.5, -0.75); g.closePath(); g.fill(); }
    // boom + stick + bucket (swings forward when throwing)
    const arm = broken ? -0.6 : e.arm;
    const bx = -0.6, by = -1.5, a1 = -2.2 + arm * 0.9, L1 = 2.6, ex = bx + Math.cos(a1) * L1, ey = by + Math.sin(a1) * L1, a2 = a1 + 1.9 - arm * 1.2, L2 = 1.8, kx = ex + Math.cos(a2) * L2, ky = ey + Math.sin(a2) * L2;
    tube(g, [[bx, by], [ex, ey]], 0.32, '#f2b705', 'rgba(255,255,255,0.3)'); tube(g, [[ex, ey], [kx, ky]], 0.24, '#e0a800', 'rgba(255,255,255,0.3)');
    g.save(); g.translate(kx, ky); g.rotate(a2 + 0.6); g.beginPath(); g.moveTo(0, -0.3); g.lineTo(0.7, -0.35); g.lineTo(0.6, 0.35); g.lineTo(0, 0.3); g.closePath(); fs(g, '#8c96a0', 0.05); for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(0.62, -0.25 + i * 0.25); g.lineTo(0.85, -0.2 + i * 0.25); g.lineWidth = 0.07; g.strokeStyle = INK; g.stroke(); }
    if (!broken && A.wind > 0) { circ(g, 0.35, 0, 0.42); fs(g, lg(g, 0, -0.4, 0, 0.4, ['#cdb89a', '#7d6b55']), 0.05); }
    g.restore();
    if (broken && Math.random() < 0.3) R._G.parts.push({ type: 'smoke', x: e.x + 0.6, y: e.y + 2.9, vx: 0.3, vy: 1.2, life: 1.2, max: 1.2, size: 0.3, col: '#4a4a4a', g: 0.3 });
  }
  function drawBoulder(R, b) {
    const g = W(R, b.x, b.y, 1, false, b.rot); if (b.fade !== undefined) g.globalAlpha = Math.max(0, Math.min(1, b.fade));
    g.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = b.r * (0.88 + ((i * 37) % 5) * 0.04); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath();
    fs(g, lg(g, -b.r, -b.r, b.r, b.r, ['#d9c8aa', '#9b876c', '#5e4d3c']), 0.06);
    g.beginPath(); g.moveTo(-b.r * 0.3, -b.r * 0.5); g.lineTo(0, 0); g.lineTo(b.r * 0.4, -b.r * 0.1); g.lineWidth = 0.035; g.strokeStyle = 'rgba(40,25,10,0.6)'; g.stroke();
    g.globalAlpha = 1;
  }
  function drawAval(R, V, t, gy) {
    const g = W(R, V.x, 0, 1), top = -10, bot = 8; const a = V.done ? Math.max(0, 1 + (V.x - (V.dx0 || V.x))) : 1; g.globalAlpha = a;
    g.beginPath(); g.moveTo(-40, bot);
    for (let y = bot; y >= top; y -= 0.5) g.lineTo(Math.sin(y * 1.3 + t * 5) * 0.35 + Math.sin(y * 0.4 - t * 2) * 0.5, y);
    g.lineTo(-40, top); g.closePath(); fs(g, lg(g, -6, 0, 0, 0, ['#9fbad8', '#e6f2ff', '#ffffff']), 0.08);
    for (let i = 0; i < 9; i++) { const y = top + 1 + i * 2, x = -0.4 + Math.sin(t * 4 + i * 2) * 0.4, r = 0.6 + (i % 3) * 0.25; circ(g, x, y, r); fs(g, '#ffffff', 0.05); circ(g, x + 0.15, y + 0.15, r * 0.6); g.fillStyle = 'rgba(160,190,220,0.45)'; g.fill(); }
    // debris (logs, a fir) tumbling inside
    for (let i = 0; i < 3; i++) { g.save(); g.translate(-1.6 - i * 1.4, -1 - i * 2.2); g.rotate(t * (2 + i) + i); tube(g, [[-0.5, 0], [0.5, 0]], 0.18, '#7a4a22'); g.restore(); }
    g.globalAlpha = 1;
  }
  function drawBarrier(R, m, b, A, t) {
    if (b.fade <= 0) return; const g = W(R, b.x + b.w / 2, b.y, 1); g.globalAlpha = b.fade;
    if (A.kind === 'molfar') { // magic fog wall
      for (let i = 0; i < 9; i++) { const y = -0.4 - i * 0.9, x = Math.sin(t * 2 + i) * 0.2, r = 0.55 + (i % 2) * 0.2; circ(g, x, y, r); g.fillStyle = 'rgba(150,120,230,0.55)'; g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 6; i++) { circ(g, Math.sin(t * 3 + i * 2) * 0.4, -((t * 1.5 + i * 1.3) % 8), 0.06); g.fill(); }
    } else { // rock pile
      [[0, -0.5, 0.6], [-0.2, -1.4, 0.55], [0.15, -2.2, 0.5], [-0.1, -2.9, 0.4], [0.1, -3.5, 0.35]].forEach(([x, y, r]) => { g.beginPath(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85); } g.closePath(); fs(g, lg(g, 0, y - r, 0, y + r, ['#cdb89a', '#7d6b55']), 0.05); });
      g.fillStyle = '#f2b705'; rr(g, -0.7, -1.9, 1.4, 0.25, 0.05); g.fill(); g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke();
    }
    g.globalAlpha = 1;
  }
  function drawHut(R, m, x, y) {
    const g = W(R, x, y, 1);
    rr(g, -1.6, -2.0, 3.2, 2.0, 0.06); fs(g, lg(g, 0, -2, 0, 0, ['#c98d4d', '#8b5a2b']), 0.06);
    g.strokeStyle = 'rgba(60,30,10,0.5)'; g.lineWidth = 0.03; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(-1.55, -i * 0.33); g.lineTo(1.55, -i * 0.33); g.stroke(); }
    g.beginPath(); g.moveTo(-2.0, -1.9); g.lineTo(0, -3.4); g.lineTo(2.0, -1.9); g.closePath(); fs(g, m.snow ? '#eef4fa' : '#5a3a24', 0.06);
    rr(g, 0.4, -1.4, 0.7, 0.6, 0.04); fs(g, '#ffe6a0', 0.04); g.beginPath(); g.moveTo(0.75, -1.4); g.lineTo(0.75, -0.8); g.moveTo(0.4, -1.1); g.lineTo(1.1, -1.1); g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke();
    rr(g, -1.1, -1.4, 0.65, 1.4, 0.04); fs(g, '#6e4a2c', 0.04);
  }

  // ================= on-foot level renderer =================
  HC.drawFoot = function (R, G, time) {
    const A = G.adv, F = A.F, L = F.L, m = G.map, MA = R.mapAssets(m), g = R.g, SPs = sprites(); R._G = G;
    R.setCam(G.cam); const s = R.s;
    R.drawBack(G, MA, time);
    const xl = G.cam.x - R.W / 2 / s - 2, xr = G.cam.x + R.W / 2 / s + 2, vis = (x0, x1) => x1 > xl && x0 < xr;
    // depth mist at the bottom of pits
    g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); const my = R.sy(-1.5); if (my < R.H) { const mg = g.createLinearGradient(0, my, 0, R.H); mg.addColorStop(0, 'rgba(40,50,70,0)'); mg.addColorStop(1, 'rgba(25,30,45,0.55)'); g.fillStyle = mg; g.fillRect(0, my, R.W, R.H - my); }
    // background decor standing on the ground line
    for (const d of L.decor) {
      if (d.x < xl - 4 || d.x > xr + 4) continue; const sp = MA.decor[d.k]; if (!sp) continue;
      g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); const k = s * d.s / sp.px; g.translate(R.sx(d.x), R.sy(d.y - 0.1)); g.scale(d.flip ? -k : k, k); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
    }
    if (L.hut && vis(L.hut.x - 3, L.hut.x + 3)) drawHut(R, m, L.hut.x, L.hut.y);
    if (L.arena && L.arena.kind === 'excavator' && vis(L.arena.x1 - 6, L.arena.x1 + 10)) drawExcavator(R, L.arena, time);
    if (L.car && vis(L.car.x - 3, L.car.x + 3)) drawCarParked(R, G, L.car.x, L.car.y);
    for (const sg of L.signs) if (vis(sg.x - 1, sg.x + 1)) drawSign(R, sg.x, sg.y, sg.text);
    // solids
    const sol = L.solids;
    for (let i = 0; i < sol.length; i++) {
      const b = sol[i]; if (b.kind === 'barrier' || !vis(b.x, b.x + b.w)) continue;
      const prev = sol[i - 1], next = sol[i + 1], top = b.y + b.h;
      const eL = b.kind === 'rock' || !prev || prev.kind !== 'ground' || Math.abs(prev.x + prev.w - b.x) > 1e-3 || prev.y + prev.h < top - 1e-3;
      const eR = b.kind === 'rock' || !next || next.kind !== 'ground' || Math.abs(next.x - (b.x + b.w)) > 1e-3 || next.y + next.h < top - 1e-3;
      drawBlock(R, MA, m, b, eL, eR);
    }
    for (const l of L.ladders) if (vis(l.x, l.x + l.w)) drawLadder(R, m, l);
    for (const p of L.plats) if (vis(p.x, p.x + p.w)) drawPlat(R, m, p, time);
    if (L.barrier && L.arena && vis(L.barrier.x - 1, L.barrier.x + 1)) drawBarrier(R, m, L.barrier, L.arena, time);
    // items emerging from crates are drawn behind them
    for (const it of L.items) if (it.type !== 'popcoin' && it.emerge < 1) drawSp(R, SPs[it.type], it.x, it.y, 0.85);
    for (const c of L.crates) if (vis(c.x, c.x + 1)) drawSp(R, c.used ? SPs.crateUsed : SPs.crate, c.x, c.y + Math.sin(Math.min(1, c.bump / 0.18) * Math.PI) * 0.22, 1);
    if (L.lever && vis(L.lever.x - 1, L.lever.x + 3)) drawLever(R, L.lever, time);
    // coins
    for (const c of L.coins) {
      if (c.got || c.x < xl || c.x > xr) continue; const sp = R.coinSp[c.v], sc = Math.abs(Math.cos(time * 2.4 + c.x * 0.4));
      g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); const k = s / sp.px * (c.v >= 25 ? 0.85 : 0.7); g.translate(R.sx(c.x), R.sy(c.y)); g.scale(k * Math.max(0.12, sc), k); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px);
    }
    for (const it of L.items) {
      if (it.type === 'popcoin') { const sp = R.coinSp[25]; g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0); const k = s / sp.px * 0.7; g.translate(R.sx(it.x), R.sy(it.y)); g.scale(k * Math.abs(Math.cos(it.t * 14)), k); g.drawImage(sp.c, -sp.ox * sp.px, -sp.oy * sp.px); continue; }
      if (it.emerge < 1) continue;
      if (it.type === 'banosh') { const gg = W(R, it.x, it.y + 0.4, 1); gg.rotate(time * 1.5); gg.fillStyle = 'rgba(255,220,90,0.35)'; for (let i = 0; i < 8; i++) { gg.rotate(Math.PI / 4); gg.beginPath(); gg.moveTo(0, 0); gg.lineTo(-0.12, -0.75); gg.lineTo(0.12, -0.75); gg.closePath(); gg.fill(); } }
      drawSp(R, SPs[it.type], it.x, it.y, 0.85, it.vx < 0);
      if (it.type === 'banosh') { const gg = W(R, it.x, it.y + 0.75, 1); gg.globalAlpha = 0.6; gg.lineWidth = 0.05; gg.strokeStyle = '#fff'; for (let i = -1; i <= 1; i++) { gg.beginPath(); gg.moveTo(i * 0.15, 0); gg.quadraticCurveTo(i * 0.15 + Math.sin(time * 4 + i) * 0.1, -0.2, i * 0.15, -0.4); gg.stroke(); } gg.globalAlpha = 1; }
    }
    for (const z of L.hazards) if (z.alive && vis(z.x - 1, z.x + 1)) drawSp(R, SPs.amanita, z.x, z.y, 1, false, Math.sin(time * 3 + z.x) * 0.05);
    for (const e of L.enemies) if (vis(e.x - 1, e.x + 1)) drawEnemy(R, e, time);
    if (L.arena && L.arena.kind === 'molfar') { drawStrikes(R, L.arena, time); }
    if (L.arena && L.arena.kind === 'meteor') drawMeteors(R, L.arena, time);
    // hero
    const h = F.hero;
    if (h.star > 0) { const gg = W(R, h.x, h.y + h.h * 0.5, 1), gr = gg.createRadialGradient(0, 0, 0, 0, 0, 1.4); gr.addColorStop(0, `hsla(${(time * 400) % 360},100%,70%,0.55)`); gr.addColorStop(1, 'rgba(255,220,90,0)'); gg.fillStyle = gr; circ(gg, 0, 0, 1.4); gg.fill(); }
    const blink = h.inv > 0 && Math.floor(time * 14) % 2 === 0;
    if (!blink) { const gs = h.grow > 0 ? (h.big ? 1.24 - Math.floor(h.grow * 12) % 2 * 0.18 : 1 + Math.floor(h.grow * 12) % 2 * 0.18) : (h.big ? 1.24 : 1); HC.drawHutsul(R, h.x, h.y, { face: h.face, st: h.st, ph: h.ph, cph: h.cph, vx: h.vx, vy: h.vy, ground: h.ground, k: gs, t: time, cu: h.cu }); }
    if (L.arena && L.arena.kind === 'molfar' && L.arena.state !== 'idle') drawMolfar(R, L.arena, time);
    if (L.arena && L.arena.kind === 'excavator') for (const b of L.arena.boulders) drawBoulder(R, b);
    if (L.aval && L.aval.on && L.aval.x > xl - 2) drawAval(R, L.aval, time);
    R.drawParticles(G, 'smoke'); R.drawParticles(G, 'dirt'); R.drawParticles(G, 'spark');
    R.drawFloats(G);
    if (m.snow) R.drawSnow(G, time);
    if (G.state !== 'menu') HC.drawFootHUD(R, G, time);
  };

  // ================= HUDs + controls =================
  function heart(g, x, y, r, full) {
    g.beginPath(); g.moveTo(x, y + r * 0.9); g.bezierCurveTo(x - r * 1.6, y - r * 0.1, x - r * 0.9, y - r * 1.3, x, y - r * 0.45); g.bezierCurveTo(x + r * 0.9, y - r * 1.3, x + r * 1.6, y - r * 0.1, x, y + r * 0.9); g.closePath();
    const gr = g.createLinearGradient(0, y - r, 0, y + r); gr.addColorStop(0, full ? '#ff7a8a' : '#6a5a5a'); gr.addColorStop(1, full ? '#c4161c' : '#3a3030'); g.fillStyle = gr; g.fill(); g.lineWidth = Math.max(2, r * 0.22); g.strokeStyle = INK; g.stroke();
    if (full) { g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(x - r * 0.45, y - r * 0.35, r * 0.22, r * 0.14, -0.6, 0, TAU); g.fill(); }
  }
  function hearts(R, A, x, y) { const g = R.g, u = R.u, n = Math.max(3, A.hearts); for (let i = 0; i < n; i++) heart(g, x + i * 24 * u, y, 9 * u, i < A.hearts); }
  function bossBar(R, title, frac, col) {
    const u = R.u, W = R.W, bw = Math.min(300 * u, W * 0.36), bx = W / 2 - bw / 2, y = 78 * u;
    R.text(title, W / 2, y - 10 * u, 14 * u, '#ffd0c8', 'center'); R.bar(bx, y, bw, 14 * u, clamp(frac, 0, 1), col || ['#ff9a6a', '#c4161c']);
  }
  HC.advDriveHUD = function (R, G, time) {
    const A = G.adv, u = R.u, pad = 12 * u + (G.safe ? G.safe.l : 0), low = G.fuel < 0.22;
    hearts(R, A, pad + 12 * u, (low ? 106 : 92) * u);
    const W = R.W;
    if (A.phase === 'drive') {
      const left = Math.max(0, Math.ceil(A.segLen - A.segT));
      R.text(A.gate ? 'Попереду зупинка!' : 'Ділянка ' + A.seg + ' · до зупинки ' + left + ' с', W / 2, 66 * u, 13 * u, A.gate ? '#ffd0a0' : '#d8f0ff', 'center');
    }
    const V = A.van;
    if (V && V.on) {
      bossBar(R, 'БУС ТЦК! Тікай: ' + Math.ceil(18 - V.t) + ' с', 1 - V.t / 18);
      const gp = Math.max(0, V.gap), g = R.g, y = R.H * 0.42, x = pad + 6 * u, warn = gp < 5 && Math.floor(time * 6) % 2 === 0;
      HC.rr(g, x, y - 15 * u, 96 * u, 30 * u, 10 * u); g.fillStyle = warn ? 'rgba(196,22,28,0.85)' : 'rgba(20,10,5,0.7)'; g.fill(); g.lineWidth = 2.5 * u; g.strokeStyle = INK; g.stroke();
      R.text('🚐 ' + gp.toFixed(0) + ' м', x + 48 * u, y, 15 * u, '#ffffff', 'center');
    }
  };
  // control layout (CSS px)
  function ctrlRects(R) {
    const u = R.u, W = R.W, H = R.H, pl = 14 * u + (window.__safeL || 0), pr = 14 * u + (window.__safeR || 0);
    return {
      left: [pl + 44 * u, H - 54 * u, 38 * u], right: [pl + 134 * u, H - 54 * u, 38 * u],
      jump: [W - pr - 56 * u, H - 62 * u, 48 * u], up: [W - pr - 150 * u, H - 96 * u, 27 * u], down: [W - pr - 150 * u, H - 36 * u, 24 * u],
    };
  }
  HC.footZone = function (R, x, y) {
    const pr = R.pauseRect; if (pr && x >= pr[0] && x <= pr[0] + pr[2] && y >= pr[1] && y <= pr[1] + pr[3]) return 'pause';
    const C = ctrlRects(R), W = R.W;
    if (x < W * 0.42) { if (y < R.H * 0.3) return null; return x < (C.left[0] + C.right[0]) / 2 ? 'left' : 'right'; }
    if (x > W * 0.55) {
      for (const k of ['up', 'down']) { const c = C[k]; if (Math.hypot(x - c[0], y - c[1]) < c[2] + 10 * R.u) return k; }
      if (y < R.H * 0.3) return null;
      return 'jump';
    }
    return null;
  };
  function button(R, c, label, on, col, sub, dim) {
    const g = R.g, u = R.u, [x, y, r] = c;
    g.save(); g.globalAlpha = dim ? 0.45 : 0.92;
    if (on) { g.shadowColor = 'rgba(255,240,150,0.9)'; g.shadowBlur = 16 * u; }
    g.beginPath(); g.arc(x, y + (on ? 2 * u : 0), r, 0, TAU); const gr = g.createLinearGradient(0, y - r, 0, y + r); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr; g.fill();
    g.shadowBlur = 0; g.lineWidth = 3.5 * u; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(x, y - r * 0.08 + (on ? 2 * u : 0), r * 0.78, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(255,255,255,0.45)'; g.stroke();
    R.text(label, x, y + (sub ? -5 * u : 0) + (on ? 2 * u : 0), r * (sub ? 0.62 : 0.8), '#ffffff', 'center');
    if (sub) R.text(sub, x, y + r * 0.42 + (on ? 2 * u : 0), r * 0.27, '#ffffff', 'center');
    g.restore();
  }
  HC.drawFootHUD = function (R, G, time) {
    const g = R.g, u = R.u, W = R.W, A = G.adv, F = A.F, L = F.L, h = F.hero, I = G.input, dpr = R.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pad = 12 * u + (G.safe ? G.safe.l : 0);
    hearts(R, A, pad + 12 * u, 24 * u);
    const cs = R.coinSp[25], kc = 30 * u / cs.px / 0.8; g.save(); g.translate(pad + 17 * u, 56 * u); g.scale(kc, kc); g.drawImage(cs.c, -cs.ox * cs.px, -cs.oy * cs.px); g.restore();
    R.text(HC.fmt(HC.save.coins), pad + 40 * u, 56 * u, 22 * u, '#ffe27a');
    if (h.big) R.text('Великий', pad + 6 * u, 84 * u, 12 * u, '#fff3b0');
    if (h.star > 0) { R.text('Бануш', pad + 6 * u, 102 * u, 12 * u, '#ffd23a'); R.bar(pad + 56 * u, 96 * u, 80 * u, 11 * u, h.star / 9, ['#fff1a0', '#e09a10']); }
    // title + progress
    R.text('Ділянка ' + A.seg + ' · пішки', W / 2, 20 * u, 18 * u, '#ffffff', 'center');
    const bw = Math.min(240 * u, W * 0.28), bx = W / 2 - bw / 2;
    R.bar(bx, 34 * u, bw, 11 * u, clamp(h.x / (L.endX || L.len), 0, 1), ['#b6ff7a', '#3aa01e']);
    const Ar = L.arena;
    if (Ar && Ar.state === 'fight') bossBar(R, HC.ADV.bossName[Ar.kind] + ' · протримайся ' + Math.ceil(Ar.dur - Ar.t) + ' с', 1 - Ar.t / Ar.dur);
    if (L.aval && L.aval.on && !L.aval.done) bossBar(R, 'ЛАВИНА! Біжи до важеля: ' + Math.max(0, Math.round(h.x - L.aval.x)) + ' м', clamp((h.x - L.aval.x) / 16, 0, 1), ['#e6f2ff', '#6fa4cf']);
    // pause button
    const pr = 22 * u, px = W - 12 * u - pr - (G.safe ? G.safe.r : 0), py = 12 * u + pr;
    g.beginPath(); g.arc(px, py, pr, 0, TAU); const pg = g.createLinearGradient(0, py - pr, 0, py + pr); pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#b9c4cc'); g.fillStyle = pg; g.fill(); g.lineWidth = 3 * u; g.strokeStyle = INK; g.stroke();
    g.fillStyle = '#2b2b2b'; HC.rr(g, px - 8 * u, py - 9 * u, 6 * u, 18 * u, 2 * u); g.fill(); HC.rr(g, px + 2 * u, py - 9 * u, 6 * u, 18 * u, 2 * u); g.fill();
    R.pauseRect = [px - pr - 8 * u, py - pr - 8 * u, pr * 2 + 16 * u, pr * 2 + 16 * u];
    R.text(G.map.name, px - pr - 12 * u, 22 * u, 13 * u, '#e6f2ff', 'right');
    // controls
    const C = ctrlRects(R), nearLad = !!A.ladderAt(h) || h.st === 'climb' || h.st === 'hang';
    button(R, C.left, '◀', I.left, ['#ffffff', '#9aa6b0']); button(R, C.right, '▶', I.right, ['#ffffff', '#9aa6b0']);
    button(R, C.jump, '⤒', I.jump, ['#a8ff5a', '#2a8a12'], 'СТРИБОК');
    button(R, C.up, '▲', I.up, ['#ffe27a', '#d29a10'], null, !nearLad); button(R, C.down, '▼', I.down, ['#ffe27a', '#d29a10'], null, !nearLad);
  };

  // ================= driving-world adventure objects =================
  function drawGate(R, G, gt, t) {
    const m = G.map, T = G.terrain, y = T.hs(gt.x), g = W(R, gt.x, y, 1);
    // booth
    const wall = m.quarry ? ['#ffd84a', '#d99a00'] : m.snow ? ['#c98d4d', '#8b5a2b'] : m.id === 'village' ? ['#f6f6f6', '#c9d1d8'] : ['#c98d4d', '#8b5a2b'];
    rr(g, 1.0, -2.3, 1.5, 2.3, 0.08); fs(g, lg(g, 0, -2.3, 0, 0, wall), 0.06);
    rr(g, 1.25, -1.9, 1.0, 0.7, 0.05); fs(g, lg(g, 0, -1.9, 0, -1.2, ['#bfe8ff', '#5c95c4']), 0.04);
    g.beginPath(); g.moveTo(0.85, -2.25); g.lineTo(1.75, -2.85); g.lineTo(2.65, -2.25); g.closePath(); fs(g, m.snow ? '#ffffff' : (m.id === 'village' ? '#c4161c' : '#5a3a24'), 0.05);
    if (m.snow) { g.beginPath(); g.ellipse(-0.6, 0.05, 2.6, 0.9, 0, Math.PI, TAU); fs(g, lg(g, 0, -0.9, 0, 0, ['#ffffff', '#cfe0f0']), 0.06); }
    if (m.quarry) for (let i = 0; i < 3; i++) { const cx = -2.4 + i * 0.8; g.beginPath(); g.moveTo(cx - 0.2, 0); g.lineTo(cx, -0.6); g.lineTo(cx + 0.2, 0); g.closePath(); fs(g, '#ff7a1a', 0.035); g.fillStyle = '#fff'; g.fillRect(cx - 0.08, -0.35, 0.16, 0.08); }
    if (m.id === 'polonyna') { g.beginPath(); g.moveTo(-3, 0.05); g.lineTo(-1.2, 0.05); g.lineTo(-1.5, 0.6); g.lineTo(-2.6, 0.6); g.closePath(); fs(g, '#3a2616', 0.04); for (let i = 0; i < 3; i++) { g.save(); g.translate(-2.5 + i * 0.5, -0.1); g.rotate(0.3 * (i - 1)); rr(g, -0.25, -0.06, 0.5, 0.12, 0.03); fs(g, '#a8703a', 0.03); g.restore(); } }
    // post + barrier arm
    rr(g, 0.55, -1.25, 0.32, 1.25, 0.06); fs(g, '#6a7178', 0.05);
    const a = -gt.open * 1.35; g.save(); g.translate(0.71, -1.05); g.rotate(a);
    rr(g, -4.2, -0.1, 4.4, 0.2, 0.08); fs(g, '#ffffff', 0.05); g.save(); rr(g, -4.2, -0.1, 4.4, 0.2, 0.08); g.clip(); for (let i = 0; i < 6; i++) { g.fillStyle = m.quarry ? INK : '#e3241b'; g.fillRect(-4.2 + i * 0.75, -0.12, 0.38, 0.24); } g.restore();
    if (gt.open < 1) { circ(g, -4.0, 0, 0.09); g.fillStyle = Math.floor(t * 3) % 2 ? '#ff3a1a' : '#ffd23a'; g.fill(); }
    g.restore();
    // sign
    tube(g, [[-0.4, 0], [-0.4, -1.8]], 0.08, '#6a7178');
    circ(g, -0.4, -2.05, 0.38); fs(g, '#ffffff', 0.05); circ(g, -0.4, -2.05, 0.3); g.lineWidth = 0.1; g.strokeStyle = '#e3241b'; g.stroke();
    g.font = '900 0.2px system-ui, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText('СТОП', -0.4, -2.04);
  }
  function drawVan(R, G, V, t) {
    const g = W(R, V.x, V.y, 1, false, V.a);
    rr(g, -1.85, -0.95, 3.7, 1.3, 0.35); fs(g, lg(g, 0, -0.95, 0, 0.35, ['#7d8c4e', '#5d6b3a', '#3e4a25']), 0.06);
    g.beginPath(); g.moveTo(1.35, -0.92); g.quadraticCurveTo(1.85, -0.9, 1.88, -0.2); g.lineTo(1.3, -0.2); g.closePath(); fs(g, lg(g, 0, -0.9, 0, -0.2, ['#bfe8ff', '#5c95c4']), 0.04);
    rr(g, 0.35, -0.82, 0.8, 0.5, 0.08); fs(g, lg(g, 0, -0.82, 0, -0.3, ['#bfe8ff', '#5c95c4']), 0.04);
    rr(g, -0.75, -0.82, 0.8, 0.5, 0.08); fs(g, lg(g, 0, -0.82, 0, -0.3, ['#9fc8e8', '#4c7fa8']), 0.04);
    // officer with peaked cap in the front window
    circ(g, 0.8, -0.5, 0.17); fs(g, '#f0c09a', 0.03); g.beginPath(); g.ellipse(0.8, -0.66, 0.22, 0.07, 0, 0, TAU); fs(g, '#4a5a2a', 0.03); rr(g, 0.64, -0.82, 0.32, 0.15, 0.05); fs(g, '#5d6b3a', 0.03);
    g.fillStyle = INK; circ(g, 0.88, -0.52, 0.025); g.fill(); g.beginPath(); g.moveTo(0.82, -0.6); g.lineTo(0.95, -0.57); g.lineWidth = 0.025; g.strokeStyle = INK; g.stroke();
    g.font = '900 0.34px system-ui, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 0.06; g.strokeStyle = INK; g.strokeText('ТЦК', -0.6, -0.02); g.fillStyle = '#ffffff'; g.fillText('ТЦК', -0.6, -0.02);
    rr(g, -0.35, -1.12, 0.7, 0.18, 0.06); fs(g, '#2a2a2a', 0.03);
    const on = V.on && Math.floor(t * 6) % 2; circ(g, -0.18, -1.05, 0.1); g.fillStyle = on ? '#3a8aff' : '#183a70'; g.fill(); circ(g, 0.18, -1.05, 0.1); g.fillStyle = on ? '#4a1010' : '#ff3a3a'; g.fill();
    if (V.on) { const gl = g.createRadialGradient(0, -1.05, 0, 0, -1.05, 1.2); gl.addColorStop(0, on ? 'rgba(80,150,255,0.45)' : 'rgba(255,60,60,0.45)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; circ(g, 0, -1.05, 1.2); g.fill(); }
    [-1.1, 1.15].forEach((wx) => { g.save(); g.translate(wx, 0.38); g.rotate(-V.wa); circ(g, 0, 0, 0.42); fs(g, '#222', 0.05); circ(g, 0, 0, 0.2); fs(g, '#8c96a0', 0.03); g.beginPath(); g.moveTo(-0.2, 0); g.lineTo(0.2, 0); g.lineWidth = 0.04; g.strokeStyle = INK; g.stroke(); g.restore(); });
    if (V.stuck) { g.fillStyle = 'rgba(80,50,20,0.85)'; g.beginPath(); g.ellipse(0, 0.75, 2.4, 0.35, 0, 0, TAU); g.fill(); }
  }
  function drawPaper(R, p) {
    const g = W(R, p.x, p.y, 1, false, p.a); g.globalAlpha = Math.min(1, p.life);
    rr(g, -0.22, -0.14, 0.44, 0.28, 0.03); fs(g, '#fffdf2', 0.035); g.beginPath(); g.moveTo(-0.2, -0.12); g.lineTo(0, 0.02); g.lineTo(0.2, -0.12); g.lineWidth = 0.025; g.strokeStyle = '#8a8a8a'; g.stroke();
    circ(g, 0.1, 0.05, 0.06); g.fillStyle = '#c4161c'; g.fill(); g.globalAlpha = 1;
  }
  HC.advDriveBack = function (R, G, time) {
    const A = G.adv, xl = G.cam.x - R.W / 2 / R.s - 6, xr = G.cam.x + R.W / 2 / R.s + 6;
    for (const gt of A.gates) if (gt.x > xl && gt.x < xr) drawGate(R, G, gt, time);
    if (A.van && A.van.x > xl - 3 && A.van.x < xr + 3) drawVan(R, G, A.van, time);
  };
  HC.advDriveFront = function (R, G, time) {
    const A = G.adv, w = A.walker;
    if (w) HC.drawHutsul(R, w.x, w.y, { face: w.dir, st: 'normal', ph: w.ph, vx: w.moving ? 3 * w.dir : 0, vy: w.vy, ground: !w.air, k: 1, t: time });
    if (A.van) for (const p of A.van.papers) drawPaper(R, p);
  };
  HC.drawIris = function (R, G) {
    const A = G.adv; if (!A) return; const k = A.irisAmount(); if (k <= 0) return;
    const g = R.g, f = A.fade; g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    const cx = f.fired ? R.W * 0.4 : (f.cx || R.W / 2), cy = f.fired ? R.H * 0.55 : (f.cy || R.H / 2), rad = Math.hypot(R.W, R.H) * (1 - k);
    g.beginPath(); g.rect(0, 0, R.W, R.H); g.arc(cx, cy, Math.max(0, rad), 0, TAU, true); g.fillStyle = '#120a06'; g.fill('evenodd');
    if (k > 0.97) { R.text(A.phase === 'foot' || !f.fired ? 'Пішки!' : 'За кермо!', R.W / 2, R.H / 2, 30 * R.u, '#ffd23a', 'center'); }
  };
})(window.HC);
