// Material + texture helpers. v3 look: soft physically-based shading (MeshStandardMaterial) under
// ACES tone mapping + our own warm "Carpathian afternoon" grade. No curved horizon, no ink outlines.
import * as THREE from 'three';

export const CURVE = { k: 0, start: 10 }; // flat world (the old bent-horizon trick was removed in v3)
const cache = new Map();
export function curve(mat) { return mat; } // kept for API compatibility

// Standard material. Options: map, emissive/ei, transparent/opacity, side, rough, metal, flat.
export function M(color, o = {}) {
  const key = color + JSON.stringify({ ...o, map: o.map ? o.map.uuid : null });
  if (cache.has(key) && !o.unique) return cache.get(key);
  const mat = new THREE.MeshStandardMaterial({ color, map: o.map || null, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1,
    roughness: o.rough ?? 0.82, metalness: o.metal ?? 0, transparent: !!o.transparent, opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide, depthWrite: o.depthWrite ?? true, flatShading: !!o.flat, vertexColors: !!o.vc });
  if (!o.unique) cache.set(key, mat);
  return mat;
}
// Outlines were part of the old anime look; kept as no-ops so older call sites stay valid.
export function outlineMat() { return null; }
export function addOutline(root) { return root; }
export function setOutlinesVisible() {}

export function canvasTex(w, h, draw, { repeat = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

// Vyshyvanka (embroidered shirt): white linen with red/black cross-stitch bands.
export const vyshyvankaTex = (() => {
  let t; return () => t || (t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, w, h);
    const stitch = (x, y, s, col) => { g.fillStyle = col; g.fillRect(x, y, s, s); };
    const band = (y0) => {
      for (let x = 0; x < w; x += 16) for (let i = 0; i < 4; i++) {
        stitch(x + 8 - i * 2, y0 + i * 2, 2, '#c4161c'); stitch(x + 8 + i * 2, y0 + i * 2, 2, '#c4161c');
        stitch(x + 8 - i * 2, y0 + 14 - i * 2, 2, '#c4161c'); stitch(x + 8 + i * 2, y0 + 14 - i * 2, 2, '#c4161c');
        stitch(x + 7, y0 + 7, 2, '#111');
      }
      g.fillStyle = '#111'; g.fillRect(0, y0 - 3, w, 1.5); g.fillRect(0, y0 + 18, w, 1.5);
    };
    band(30); band(170);
    for (let x = 118; x < 138; x += 4) for (let y = 60; y < 160; y += 4) if ((x + y) % 8 === 0) stitch(x, y, 2, '#c4161c');
  }));
})();

export const multicamTex = (() => {
  let t; return () => t || (t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6b7048'; g.fillRect(0, 0, w, h);
    const cols = ['#4c5233', '#878a5e', '#3d3f2a', '#9a9369'];
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 60; i++) { g.fillStyle = cols[i % 4]; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 4 + rnd() * 10, 3 + rnd() * 6, rnd() * 3, 0, 7); g.fill(); }
  }, { repeat: [2, 2] }));
})();

export const stripeTex = (() => {
  const m = {}; return (a, b, n = 6) => m[a + b + n] || (m[a + b + n] = canvasTex(64, 64, (g, w, h) => {
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * w / n, 0, w / n + 1, h); }
  }));
})();

export function signTex(text, { bg = '#1f5fae', fg = '#fff', w = 512, h = 128, font = 'bold 72px sans-serif', border = '#fff' } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  });
}

// Greyscale detail textures (tinted by the material colour) for grass and gravel ballast.
export function noiseTex(kind) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, w, h);
    let s = kind === 'grass' ? 11 : 23; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    if (kind === 'grass') {
      for (let i = 0; i < 1400; i++) { const v = 205 + r() * 50 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.2; const x = r() * w, y = r() * h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 3 - r() * 5); g.stroke(); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.2})`; g.beginPath(); g.arc(r() * w, r() * h, 6 + r() * 16, 0, 7); g.fill(); }
    } else {
      for (let i = 0; i < 4200; i++) { const v = 190 + r() * 65 | 0; g.fillStyle = `rgb(${v},${v - 3},${v - 6})`; g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 2.6, 1 + r() * 2, r() * 3, 0, 7); g.fill(); }
    }
  }, { repeat: kind === 'grass' ? [40, 3] : [3, 8] });
}

// Soft radial glow sprite texture (fake bloom halos for sun, lamps, pickups)
export const glowTex = (() => { let t; return () => t || (t = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,250,220,.65)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h); })); })();
export function glowSprite(color = 0xfff2c0, size = 1, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  s.scale.setScalar(size); return s;
}
// Anime cumulus cloud texture: crisp white top, lavender-blue shaded base.
export function cloudTex(seed = 1) {
  return canvasTex(512, 256, (g, w, h) => {
    let s = seed * 9301 + 49297; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const puffs = []; const n = 9 + (seed % 4);
    for (let i = 0; i < n; i++) { const x = 70 + (i / (n - 1)) * (w - 140) + (r() - 0.5) * 30; const rad = 40 + r() * 55 * Math.sin(Math.PI * (0.15 + 0.7 * i / (n - 1))) + 20; puffs.push([x, h - 60 - rad * 0.55 - r() * 25, rad]); }
    puffs.push([w / 2, h - 125, 85]);
    const base = h - 40;
    // shadow layer (shifted down) then lit layer
    g.fillStyle = '#b9c4ee'; for (const [x, y, rad] of puffs) { g.beginPath(); g.arc(x, y + 10, rad, 0, 7); g.fill(); }
    g.fillRect(60, base - 50, w - 120, 50);
    const lit = g.createLinearGradient(0, 30, 0, base); lit.addColorStop(0, '#ffffff'); lit.addColorStop(0.7, '#fbfcff'); lit.addColorStop(1, '#dfe6ff');
    g.fillStyle = lit; for (const [x, y, rad] of puffs) { g.beginPath(); g.arc(x, y - 4, rad * 0.93, 0, 7); g.fill(); }
    // flat bottom edge
    g.globalCompositeOperation = 'destination-out'; g.fillRect(0, base, w, h - base); g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(160,172,230,.55)'; g.fillRect(60, base - 8, w - 120, 8);
  });
}

// Smooth (welded) vertex normals for split-vertex/flat geometry: averages face normals of coincident positions.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
export function smoothGeo(g) {
  const pos = g.attributes.position, cnt = pos.count, idx = g.index, tri = idx ? idx.count : cnt;
  const key = new Int32Array(cnt), map = new Map(); let k = 0;
  for (let i = 0; i < cnt; i++) { const h = `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
    let v = map.get(h); if (v === undefined) { v = k++; map.set(h, v); } key[i] = v; }
  const acc = new Float32Array(k * 3);
  for (let t = 0; t < tri; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    _a.fromBufferAttribute(pos, i0); _b.fromBufferAttribute(pos, i1); _c.fromBufferAttribute(pos, i2);
    _n.subVectors(_c, _b).cross(_a.sub(_b));
    for (const i of [i0, i1, i2]) { const q = key[i] * 3; acc[q] += _n.x; acc[q + 1] += _n.y; acc[q + 2] += _n.z; }
  }
  const out = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) { const q = key[i] * 3; _n.set(acc[q], acc[q + 1], acc[q + 2]).normalize(); out[i * 3] = _n.x; out[i * 3 + 1] = _n.y; out[i * 3 + 2] = _n.z; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
}
