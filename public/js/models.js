// Procedural props, vehicles and scenery (original, smooth low-poly). Characters are CC0 glTF models: see characters.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { M, vyshyvankaTex, stripeTex, signTex, canvasTex, addOutline, smoothGeo } from './materials.js';
import { pbr, triplanar } from './pbr.js';
import { QUALITY } from './quality.js';

// v4 surface materials (CC0 Poly Haven scans, see CREDITS.txt), created lazily after loadPBR()
const TM = {}; const tm = (k, f) => TM[k] || (TM[k] = f());
const WOOD = (c = 0xa07a58) => tm('wood' + c, () => triplanar('sleeper', { scale: 0.45, color: c, rough: 0.9 }));
const PLASTER = (c) => tm('pl' + c, () => triplanar('plaster', { scale: 0.32, color: c, rough: 0.95 }));
const TILES = (c) => tm('tiles' + c, () => triplanar('roof', { scale: 0.55, color: c, rough: 0.8 }));
const STONE = (c = 0xffffff, sc = 0.35) => tm('st' + c + sc, () => triplanar('stone', { scale: sc, color: c, rough: 0.95 }));
const CONCRETE = (c = 0xd8d8d8) => tm('co' + c, () => triplanar('concrete', { scale: 0.28, color: c, rough: 0.9 }));
const BARK = (c = 0xb09a88) => tm('bark' + c, () => triplanar('bark', { scale: 1.6, color: c, rough: 1 }));
// car paint / glass: clearcoat physical materials on med/high, standard on low
const PAINT = (c, map = null) => tm('paint' + c + (map ? map.uuid : ''), () => QUALITY.name === 'low' ? M(c, { map, rough: 0.4 })
  : new THREE.MeshPhysicalMaterial({ color: c, map, roughness: 0.38, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 }));
const GLASS = () => tm('glass', () => QUALITY.name === 'low' ? M(0x16242c, { rough: 0.06, metal: 0.8 })
  : new THREE.MeshPhysicalMaterial({ color: 0x0f1c24, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, reflectivity: 1 }));

const G = {}; // geometry cache
const geo = (key, make) => G[key] || (G[key] = make());
const cap = (r, l) => geo(`cap${r}_${l}`, () => new THREE.CapsuleGeometry(r, l, 5, 12));
const sph = (r, ws = 16, hs = 12) => geo(`sph${r}_${ws}`, () => new THREE.SphereGeometry(r, ws, hs));
const rbox = (w, h, d, r = 0.1, s = 3) => geo(`rb${w}_${h}_${d}_${r}_${s}`, () => new RoundedBoxGeometry(w, h, d, s, r));
const cyl = (rt, rb, h, s = 16) => geo(`cy${rt}_${rb}_${h}_${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));

export function mesh(g, m, { cast = true, receive = false } = {}) {
  const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; return o;
}
function at(o, x, y, z) { o.position.set(x, y, z); return o; }

export function makeFogPuff(opacity = 0.75) {
  const g = new THREE.Group(); const m = M(0xeef4ff, { transparent: true, opacity, rough: 1, emissive: 0x8fb4ff, ei: 0.25, depthWrite: false });
  [[0, 0, 0, 0.45], [0.38, -0.05, 0.1, 0.33], [-0.36, -0.08, 0, 0.34], [0.12, 0.25, 0.05, 0.3], [-0.15, 0.2, -0.1, 0.28]].forEach(([x, y, z, r]) => {
    const s = mesh(sph(r, 14, 10), m, { cast: false }); at(s, x, y, z); g.add(s);
  });
  return g;
}

export function makeCoin() {
  const g = geo('coin', () => { const c = new THREE.CylinderGeometry(0.34, 0.34, 0.09, 24); c.rotateX(Math.PI / 2); return c; });
  const o = mesh(g, M(0xffc933, { metal: 0.7, rough: 0.28, emissive: 0x7a4a00, ei: 0.45 }), { cast: false });
  const rim = mesh(geo('coinrim', () => new THREE.TorusGeometry(0.33, 0.04, 8, 24)), M(0xe5a812, { metal: 0.8, rough: 0.3, emissive: 0x5a3300, ei: 0.4 }), { cast: false });
  o.add(rim); addOutline(o, 0.012); return o;
}

// ---------------- Vehicles ----------------
const trainTex = () => canvasTex(512, 128, (g, w, h) => {
  g.fillStyle = '#1fae5e'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd21f'; g.fillRect(0, h * 0.78, w, h * 0.08);
  g.fillStyle = '#c8302c'; g.fillRect(0, h * 0.86, w, h * 0.04);
  for (let x = 20; x < w - 30; x += 52) { g.fillStyle = '#20343a'; if (g.roundRect) { g.beginPath(); g.roundRect(x, h * 0.25, 38, h * 0.32, 6); g.fill(); } else g.fillRect(x, h * 0.25, 38, h * 0.32);
    g.fillStyle = 'rgba(160,220,255,.35)'; g.fillRect(x + 4, h * 0.27, 10, h * 0.28); }
  g.fillStyle = '#245f3e'; g.fillRect(w * 0.48, h * 0.18, 26, h * 0.6);
});
let _trainTex;
const trainProfile = (w, h, r) => { // rounded carriage cross-section (x: width, y: height)
  const s = new THREE.Shape(); const hw = w / 2;
  s.moveTo(-hw + 0.12, 0); s.lineTo(hw - 0.12, 0); s.quadraticCurveTo(hw, 0, hw, 0.15);
  s.lineTo(hw, h - r); s.quadraticCurveTo(hw, h, hw - r, h + 0.05); s.lineTo(-hw + r, h + 0.05); s.quadraticCurveTo(-hw, h, -hw, h - r);
  s.lineTo(-hw, 0.15); s.quadraticCurveTo(-hw, 0, -hw + 0.12, 0); return s; };
export function makeTrainCar({ front = true, length = 13 } = {}) {
  const g = new THREE.Group();
  _trainTex = _trainTex || trainTex();
  const side = PAINT(0xffffff, _trainTex);
  const bodyGeo = geo('trainBody' + length, () => { const e = new THREE.ExtrudeGeometry(trainProfile(2.3, 2.95, 0.55), { depth: length, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.1, bevelSegments: 3, curveSegments: 10 });
    e.translate(0, 0, -length / 2); // UVs: map side texture along the length
    const uv = e.attributes.uv, pos = e.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getZ(i) + length / 2) / length, pos.getY(i) / 3.0); return e; });
  const body = mesh(bodyGeo, side, { cast: true }); body.position.y = 1.05; g.add(body);
  const roofGeo = geo('trainRoof' + length, () => { const c = new THREE.CapsuleGeometry(0.38, length - 1.6, 4, 12); c.rotateX(Math.PI / 2); c.scale(2.0, 0.55, 1); return c; });
  const roof = mesh(roofGeo, M(0x8d969b, { metal: 0.3, rough: 0.5 })); roof.position.y = 4.05; g.add(roof);
  const panto = mesh(geo('panto', () => new THREE.TorusGeometry(0.5, 0.03, 6, 16, Math.PI)), M(0x30353a, { metal: 0.6 })); panto.position.set(0, 4.25, -length * 0.25); panto.rotation.y = Math.PI / 2; g.add(panto);
  const under = mesh(rbox(1.9, 0.5, length - 1.4, 0.18), M(0x26292c)); under.position.y = 0.72; g.add(under);
  const steel = M(0x2a2d30, { metal: 0.8, rough: 0.45 }), grime = M(0x3a3632, { rough: 0.85, metal: 0.3 });
  // continuous tinted window band (real reflections instead of painted windows) + door frames + roof gear
  for (const sx of [-1, 1]) {
    const band = mesh(rbox(0.05, 0.92, length - 1.4, 0.03), GLASS(), { cast: false }); at(band, sx * 1.19, 2.27, 0); g.add(band);
    for (const z of [-length * 0.22, length * 0.22]) { const d = mesh(rbox(0.06, 2.15, 1.25, 0.04), M(0x1c6e42, { rough: 0.5 })); at(d, sx * 1.2, 1.95, z); g.add(d);
      const dg = mesh(rbox(0.07, 0.8, 0.9, 0.03), GLASS(), { cast: false }); at(dg, sx * 1.21, 2.35, z); g.add(dg); }
  }
  for (const z of [-length * 0.3, 0, length * 0.3]) { const b = mesh(rbox(1.2, 0.5, 1.6, 0.06), grime); at(b, (z ? 0.3 : -0.35), 0.62, z); g.add(b); } // under-floor equipment
  for (const z of [-length / 2 + 2, length / 2 - 2]) { // bogies: frame, springs, wheelsets
    const fr = mesh(rbox(2.0, 0.32, 2.9, 0.06), steel); at(fr, 0, 0.62, z); g.add(fr);
    for (const dz of [-0.75, 0.75]) for (const x of [-0.75, 0.75]) {
      const w = mesh(cyl(0.42, 0.42, 0.16, 20), M(0x1d1f22, { metal: 0.85, rough: 0.35 })); w.rotation.z = Math.PI / 2; at(w, x, 0.45, z + dz); g.add(w);
      const sp = mesh(cyl(0.11, 0.11, 0.32, 10), M(0xb0402a, { metal: 0.4, rough: 0.6 })); at(sp, x * 1.32, 0.86, z + dz * 0.5); g.add(sp); }
    const ax = mesh(cyl(0.07, 0.07, 1.7, 8), steel); ax.rotation.z = Math.PI / 2; at(ax, 0, 0.45, z - 0.75); g.add(ax); const ax2 = ax.clone(); ax2.position.z = z + 0.75; g.add(ax2);
  }
  for (const z of [-length * 0.32, length * 0.05]) { const ac = mesh(rbox(1.3, 0.28, 2.2, 0.1), M(0x9aa1a6, { metal: 0.5, rough: 0.45 })); at(ac, 0, 4.25, z); g.add(ac); }
  if (front) { // rounded cab nose facing +z (towards the player)
    const z = length / 2 + 0.1;
    const nose = mesh(geo('trainNose', () => { const sgeo = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2); sgeo.rotateX(Math.PI / 2); sgeo.scale(1.16, 1.5, 0.55); return sgeo; }), PAINT(0xf2c230));
    at(nose, 0, 2.55, z); g.add(nose);
    const lower = mesh(rbox(2.3, 1.2, 0.5, 0.2), PAINT(0xf2c230)); at(lower, 0, 1.65, z + 0.1); g.add(lower);
    const glass = mesh(geo('trainGlass', () => { const sgeo = new THREE.SphereGeometry(1, 24, 10, -0.75, 1.5, 0.95, 0.5); sgeo.rotateX(Math.PI / 2); sgeo.scale(1.18, 1.52, 0.57); return sgeo; }), GLASS());
    at(glass, 0, 2.5, z + 0.01); g.add(glass);
    const stripe = mesh(rbox(2.34, 0.28, 0.2, 0.08), PAINT(0xc8302c)); at(stripe, 0, 1.55, z + 0.33); g.add(stripe);
    const buf = mesh(rbox(1.7, 0.35, 0.5, 0.08), M(0x222426, { metal: 0.6, rough: 0.5 })); at(buf, 0, 0.95, z + 0.35); g.add(buf); // coupler / skirt
    for (const x of [-0.72, 0.72]) { const l = mesh(sph(0.12, 12, 10), M(0xfff6d0, { emissive: 0xfff2b0, ei: 2.2 }), { cast: false }); at(l, x, 1.95, z + 0.36); g.add(l); }
    const num = mesh(geo('trainNum', () => new THREE.PlaneGeometry(0.9, 0.22)), M(0xffffff, { map: signTex('ЕР9-777', { bg: '#1b1b1b', fg: '#ffd84a', font: 'bold 70px sans-serif', border: '#1b1b1b' }) }), { cast: false });
    at(num, 0, 3.75, z + 0.42); num.rotation.x = -0.35; g.add(num);
  }
  g.userData.length = length;
  return g;
}

export function makeVan() {
  const g = new THREE.Group();
  const white = M(0xf4f7ff, { rim: true }), glass = M(0x23406a);
  const body = mesh(rbox(2.1, 2.1, 4.8, 0.35, 4), white); body.position.y = 1.45; g.add(body);
  const hood = mesh(rbox(2.0, 0.9, 1.2, 0.3), white); at(hood, 0, 0.95, -2.7); g.add(hood);
  const ws = mesh(rbox(1.85, 0.8, 0.1, 0.05), glass); at(ws, 0, 2.05, -2.42); ws.rotation.x = -0.35; g.add(ws);
  for (const s of [-1, 1]) {
    const win = mesh(rbox(0.06, 0.6, 3.4, 0.05), glass); at(win, s * 1.06, 2.0, 0.3); g.add(win);
    for (const z of [-2.1, 1.6]) { const w = mesh(cyl(0.42, 0.42, 0.3, 18), M(0x1b1b1b)); w.rotation.z = Math.PI / 2; at(w, s * 0.95, 0.42, z); g.add(w);
      const hub = mesh(cyl(0.2, 0.2, 0.32, 12), M(0x9aa0a6, { metal: 0.8, rough: 0.3 })); hub.rotation.z = Math.PI / 2; at(hub, s * 0.95, 0.42, z); g.add(hub); }
  }
  const stripe = mesh(rbox(2.14, 0.18, 4.6, 0.05), M(0x5a7a3a)); stripe.position.y = 1.25; g.add(stripe);
  for (const x of [-0.7, 0.7]) { const l = mesh(sph(0.14, 10, 8), M(0xfff6d0, { emissive: 0xffffff, ei: 1 }), { cast: false }); at(l, x, 1.0, -3.3); g.add(l); }
  // sliding side door on +x side (dark opening behind it)
  const opening = mesh(rbox(0.05, 1.5, 1.3, 0.02), M(0x050505), { cast: false }); at(opening, 1.06, 1.35, 0.4); g.add(opening);
  const door = mesh(rbox(0.08, 1.55, 1.35, 0.04), white); at(door, 1.1, 1.35, 0.4); g.add(door);
  g.userData.door = door;
  addOutline(g, 0.02);
  return g;
}

// ---------------- Obstacles ----------------
export function makeObstacle(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'barrier': { // station: low yellow-black barrier (jump)
      const bar = mesh(rbox(1.9, 0.32, 0.18, 0.08), M(0xffffff, { map: stripeTex('#f2c230', '#1b1b1b', 8) })); bar.position.y = 0.7; g.add(bar);
      for (const s of [-1, 1]) { const p = mesh(rbox(0.14, 0.75, 0.14, 0.05), M(0x5b6166, { metal: 0.5, rough: 0.4 })); at(p, s * 0.85, 0.37, 0); g.add(p);
        const f = mesh(rbox(0.4, 0.06, 0.4, 0.03), M(0x3b4045)); at(f, s * 0.85, 0.03, 0); g.add(f); }
      break; }
    case 'luggage': { // station: luggage cart (jump)
      const base = mesh(rbox(1.5, 0.12, 1.0, 0.05), M(0x4d5a63, { metal: 0.5 })); base.position.y = 0.3; g.add(base);
      const cols = [0x9b3b2f, 0x2c5f8a, 0xd6a13a];
      [[-0.4, 0.55, 0, 0.6, 0.45, 0.8], [0.35, 0.53, 0.05, 0.6, 0.4, 0.7], [-0.1, 0.85, 0, 0.5, 0.25, 0.6]].forEach(([x, y, z, w, h, d], i) => {
        const s = mesh(rbox(w, h, d, 0.08), M(cols[i])); at(s, x, y, z); g.add(s); });
      for (const x of [-0.6, 0.6]) for (const z of [-0.4, 0.4]) { const w = mesh(cyl(0.12, 0.12, 0.08, 12), M(0x1b1b1b)); w.rotation.z = Math.PI / 2; at(w, x, 0.13, z); g.add(w); }
      break; }
    case 'boom': { // station: overhead boom with warning sign (slide)
      const bar = mesh(rbox(2.3, 0.28, 0.2, 0.1), M(0xffffff, { map: stripeTex('#e53935', '#ffffff', 8) })); bar.position.y = 1.65; g.add(bar);
      const sign = mesh(rbox(1.3, 0.5, 0.06, 0.04), M(0xffffff, { map: signTex('ОБЕРЕЖНО', { bg: '#e53935', font: 'bold 80px sans-serif' }) })); sign.position.y = 2.15; g.add(sign);
      for (const s of [-1, 1]) { const p = mesh(cyl(0.07, 0.07, 2.4, 10), M(0x6b737a, { metal: 0.6, rough: 0.4 })); at(p, s * 1.1, 1.2, 0); g.add(p); }
      break; }
    case 'hay': { // village: hay bale (jump)
      const bale = mesh(geo('hay', () => { const c = new THREE.CylinderGeometry(0.5, 0.5, 1.6, 20); c.rotateZ(Math.PI / 2); return c; }), M(0xffcf4a));
      bale.position.y = 0.5; g.add(bale);
      for (const x of [-0.5, 0.5]) { const band = mesh(geo('hayband', () => { const c = new THREE.TorusGeometry(0.5, 0.025, 6, 20); c.rotateY(Math.PI / 2); return c; }), M(0x9c6b2a)); at(band, x, 0.5, 0); g.add(band); }
      break; }
    case 'fence': { // village: wooden fence/пліт (jump)
      const wood = M(0x8a5a32, { rough: 0.9 });
      for (let i = 0; i < 7; i++) { const p = mesh(rbox(0.16, 0.85 + (i % 2) * 0.08, 0.08, 0.035, 1), wood); at(p, -0.84 + i * 0.28, 0.45, 0); g.add(p); }
      for (const y of [0.3, 0.65]) { const r = mesh(rbox(2.0, 0.09, 0.07, 0.03, 1), M(0x6e4424)); at(r, 0, y, 0.07); g.add(r); }
      break; }
    case 'laundry': { // village: clothesline with laundry (slide)
      for (const s of [-1, 1]) { const p = mesh(cyl(0.06, 0.07, 2.5, 8), M(0x7a5434)); at(p, s * 1.1, 1.25, 0); g.add(p); }
      const line = mesh(cyl(0.012, 0.012, 2.2, 4), M(0xdddddd), { cast: false }); line.rotation.z = Math.PI / 2; line.position.y = 2.3; g.add(line);
      const mats = [M(0xffffff, { map: vyshyvankaTex(), side: THREE.DoubleSide }), M(0x3d7bd6, { side: THREE.DoubleSide }), M(0xd8322f, { side: THREE.DoubleSide })];
      [-0.65, 0, 0.62].forEach((x, i) => { const c = mesh(rbox(0.55, 0.75, 0.04, 0.02), mats[i]); at(c, x, 1.9, 0); c.rotation.z = (i - 1) * 0.06; g.add(c); });
      break; }
    case 'cart': { // village: hay cart / віз (block)
      const wood = M(0x7d5230, { rough: 0.9 });
      const bed = mesh(rbox(1.8, 0.35, 3.4, 0.08), wood); bed.position.y = 0.95; g.add(bed);
      const hay = mesh(sph(1, 18, 12), M(0xffd04f)); hay.scale.set(0.95, 0.75, 1.75); hay.position.y = 1.6; g.add(hay);
      for (const s of [-1, 1]) for (const z of [-1.1, 1.1]) { const w = mesh(geo('cartwheel', () => { const t = new THREE.TorusGeometry(0.5, 0.07, 8, 18); t.rotateY(Math.PI / 2); return t; }), M(0x4a2f1a)); at(w, s * 0.95, 0.55, z); g.add(w);
        const hub = mesh(cyl(0.1, 0.1, 0.16, 8), M(0x4a2f1a)); hub.rotation.z = Math.PI / 2; at(hub, s * 0.95, 0.55, z); g.add(hub); }
      const shaft = mesh(cyl(0.05, 0.05, 1.6, 6), wood); shaft.rotation.x = Math.PI / 2 - 0.15; at(shaft, 0, 0.75, 2.4); g.add(shaft);
      g.userData.length = 3.6; break; }
    case 'log': { // polonyna: log (jump)
      const l = mesh(geo('log', () => { const c = new THREE.CylinderGeometry(0.38, 0.42, 2.0, 14); c.rotateZ(Math.PI / 2); return c; }), M(0x7b5131, { rough: 1 }));
      l.position.y = 0.4; g.add(l);
      for (const s of [-1, 1]) { const e = mesh(geo('logend', () => { const c = new THREE.CircleGeometry(0.39, 14); return c; }), M(0xd8b080), { cast: false }); at(e, s * 1.005, 0.4, 0); e.rotation.y = s * Math.PI / 2; g.add(e); }
      break; }
    case 'trunk': { // polonyna: fallen fir on stumps (slide)
      const t = mesh(geo('trunk', () => { const c = new THREE.CylinderGeometry(0.22, 0.28, 2.6, 12); c.rotateZ(Math.PI / 2); return c; }), M(0x6a4528, { rough: 1 }));
      t.position.y = 1.75; g.add(t);
      for (const s of [-1, 1]) { const st = mesh(cyl(0.32, 0.38, 1.6, 12), M(0x5a3a22, { rough: 1 })); at(st, s * 1.15, 0.8, 0); g.add(st); }
      for (let i = 0; i < 4; i++) { const b = mesh(geo('needles', () => new THREE.ConeGeometry(0.3, 0.7, 8)), M(0x2f6b3a)); at(b, -0.8 + i * 0.55, 2.05, 0); b.rotation.z = Math.PI / 2 * (i % 2 ? 1 : -1) * 0.3; g.add(b); }
      break; }
    case 'pit': { // washed-out track: a dark hole with broken sleepers and warning posts (jump over it)
      const tex = tm('pitTex', () => canvasTex(256, 256, (g2, w, h) => {
        let sd = 4; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; g2.clearRect(0, 0, w, h);
        g2.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.283, rr = 0.42 + r() * 0.07; const x = w / 2 + Math.cos(a) * w * rr, y = h / 2 + Math.sin(a) * h * rr; i ? g2.lineTo(x, y) : g2.moveTo(x, y); } g2.closePath();
        const gr = g2.createRadialGradient(w / 2, h / 2, 5, w / 2, h / 2, w * 0.47); gr.addColorStop(0, '#000000'); gr.addColorStop(0.72, '#060504'); gr.addColorStop(0.86, '#3a2c1f'); gr.addColorStop(0.95, '#9a8466'); gr.addColorStop(1, '#c8b694'); // light gravel rim -> reads against dark sleepers
        g2.fillStyle = gr; g2.fill();
        for (let i = 0; i < 40; i++) { const a = r() * 6.283, d = w * (0.38 + r() * 0.1); g2.fillStyle = `rgba(${90 + r() * 60 | 0},${80 + r() * 50 | 0},${70 + r() * 40 | 0},0.9)`; g2.beginPath(); g2.arc(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 2 + r() * 5, 0, 7); g2.fill(); }
      }));
      const hole = mesh(geo('pitHole', () => { const p2 = new THREE.PlaneGeometry(2.6, 3.0); p2.rotateX(-Math.PI / 2); return p2; }), tm('pitMat', () => new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 })), { cast: false, receive: true });
      hole.position.y = 0.2; g.add(hole);
      const plank = WOOD(0x7a6450);
      [[-0.55, 1.15, 0.5, -0.35], [0.6, -1.2, -0.45, 0.4], [0.1, 1.3, 0.2, 0.25]].forEach(([x, z, ry, rx]) => { const pl = mesh(rbox(1.3, 0.12, 0.24, 0.03), plank); at(pl, x, 0.12, z); pl.rotation.set(rx, ry, 0); g.add(pl); });
      const dirt = M(0x7a6248, { rough: 1 }), rail = M(0x6b5a4c, { metal: 0.6, rough: 0.5 });
      for (const sx of [-1, 1]) { const mo = mesh(sph(1, 14, 8), dirt); mo.scale.set(0.38, 0.26, 1.05); at(mo, sx * 1.32, 0.05, 0); g.add(mo); // spoil heaps
        for (const ez of [-1, 1]) { const st = mesh(rbox(0.08, 0.1, 0.9, 0.02), rail); at(st, sx * 0.76, 0.32, ez * 1.35); st.rotation.x = ez * 0.55; g.add(st); } } // torn rail ends
      const stripe = M(0xffffff, { map: stripeTex('#e53935', '#ffffff', 6) });
      for (const sx of [-1.2, 1.2]) { const p2 = mesh(cyl(0.05, 0.05, 0.8, 8), stripe); at(p2, sx, 0.4, 1.35); g.add(p2); }
      const tape = mesh(rbox(2.4, 0.06, 0.02, 0.01), stripe, { cast: false }); at(tape, 0, 0.3, 1.35); g.add(tape);
      break; }
    case 'stog': { // polonyna: haystack on pole (block)
      const pole = mesh(cyl(0.05, 0.05, 3.6, 6), M(0x5a3a22)); pole.position.y = 1.8; g.add(pole);
      const st = mesh(geo('stog', () => { const p = []; for (let i = 0; i <= 12; i++) { const t = i / 12; p.push(new THREE.Vector2(Math.sin(t * Math.PI) * 1.05 * (1 - t * 0.35) + 0.02, t * 3.0)); } return new THREE.LatheGeometry(p, 20); }), M(0xf2c14e));
      g.add(st); g.userData.length = 2.0; break; }
  }
  return g;
}

// ---------------- Scenery ----------------
function jitter(g, amt, seed = 1) { // organic vertex noise (keeps shapes smooth, not boxy)
  const p = g.attributes.position; let st = seed * 7919;
  const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const map = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!map.has(k)) map.set(k, [(r() - 0.5) * amt, (r() - 0.5) * amt, (r() - 0.5) * amt]); const d = map.get(k);
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]); }
  return smoothGeo(g);
}
// needle branch / leaf cluster textures (procedural, alpha cut-out cards)
let _needle, _leaf;
const needleTex = () => _needle || (_needle = canvasTex(256, 128, (g, w, h) => {
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.clearRect(0, 0, w, h); g.lineCap = 'round';
  const stem = (x0, y0, x1, y1, n, len, wdt) => { g.strokeStyle = '#3b2a1c'; g.lineWidth = wdt; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = len * (1 - t * 0.7);
      for (const sd of [-1, 1]) { const c = 40 + r() * 50 | 0; g.strokeStyle = `rgb(${c * 0.45 | 0},${c + 25},${c * 0.6 | 0})`; g.lineWidth = 1.3 + r();
        const a = Math.atan2(y1 - y0, x1 - x0) + sd * (0.9 + r() * 0.5); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l + 3); g.stroke(); } } };
  stem(4, h / 2, w - 6, h / 2 + 6, 70, 30, 3);
  for (let k = 0; k < 7; k++) { const t = 0.12 + k * 0.12, x = 4 + (w - 10) * t, y = h / 2 + 6 * t, sd = k % 2 ? -1 : 1;
    stem(x, y, x + (w - x) * 0.45, y + sd * (h * 0.36) * (1 - t * 0.6), 26, 18 * (1 - t * 0.5), 1.6); }
}));
const leafTex = () => _leaf || (_leaf = canvasTex(128, 128, (g, w, h) => {
  let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; g.clearRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 52, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
    const c = 70 + r() * 70 | 0; g.fillStyle = `rgb(${c * 0.55 | 0},${c + 30},${c * 0.35 | 0})`;
    g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, 7 + r() * 4, 3.5 + r() * 2, 0, 0, 7); g.fill(); g.restore(); }
}));
const cardMat = (k, tex, color) => tm(k, () => { const t = tex(); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.92, color }); });
// radial drooping branch cards around a trunk; normals bent outward+up for soft, volumetric shading
function spruceCards(seed) {
  let st = seed * 7919 + 1; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const pos = [], nor = [], uv = [], tiers = 11;
  for (let i = 0; i < tiers; i++) { const t = i / (tiers - 1), y = 1.0 + t * 3.6, L = 1.45 * (1 - t) + 0.25, n = Math.round(7 - t * 3);
    for (let j = 0; j < n; j++) { const a = (j / n) * 6.28 + r() * 0.6 + i * 0.7, droop = 0.35 + r() * 0.25, w = L * 0.55;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx; // outward and perpendicular
      const tipx = dx * L, tipy = -Math.sin(droop) * L, tipz = dz * L;
      const P = [[px * w * 0.25, 0.05, pz * w * 0.25], [-px * w * 0.25, 0.05, -pz * w * 0.25], [tipx - px * w / 2, tipy, tipz - pz * w / 2], [tipx + px * w / 2, tipy, tipz + pz * w / 2]];
      const N = new THREE.Vector3(dx, 1.1, dz).normalize();
      for (const k of [0, 1, 2, 0, 2, 3]) { const p = P[k]; pos.push(p[0], p[1] + y, p[2]); nor.push(N.x, N.y, N.z); uv.push(k < 2 ? 0 : 1, k === 0 || k === 3 ? 0.9 : 0.1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function leafCards(seed, n = 34) { // quads scattered over a unit sphere with spherical normals
  let st = seed * 104729 + 7; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const pos = [], nor = [], uv = [], up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), a1 = new THREE.Vector3(), a2 = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.set(r() * 2 - 1, r() * 1.6 - 0.6, r() * 2 - 1).normalize(); const c = v.clone().multiplyScalar(0.75 + r() * 0.25), s = 0.75 + r() * 0.35;
    a1.crossVectors(v, up).normalize(); if (a1.lengthSq() < 0.01) a1.set(1, 0, 0); a2.crossVectors(v, a1).normalize(); a1.applyAxisAngle(v, r() * 6.28); a2.crossVectors(v, a1).normalize();
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => c.clone().addScaledVector(a1, x * s / 2).addScaledVector(a2, y * s / 2));
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(P[k].x, P[k].y, P[k].z); nor.push(v.x, v.y, v.z); uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
export function makeFir(h = 4, seed = 1) { // Carpathian spruce: dark core + drooping needle-branch cards
  const g = new THREE.Group(); const trunk = mesh(cyl(0.07, 0.2, 4.6, 7), BARK()); trunk.position.y = 2.3; g.add(trunk);
  const core = mesh(geo('sprCore', () => { const c = new THREE.ConeGeometry(0.85, 3.9, 9, 1, true); c.translate(0, 2.75, 0); return c; }), M(0x1a3322, { rough: 1 })); g.add(core);
  const cards = mesh(geo('sprCards' + (seed % 3), () => spruceCards(seed % 3 + 1)), cardMat('needle', needleTex, 0xbcc8b0)); g.add(cards);
  g.scale.setScalar(h / 4.8); return g;
}
export function makeTree(h = 4) { // beech / walnut: leaf-card crowns around dark cores
  const g = new THREE.Group(); const trunk = mesh(cyl(0.12, 0.22, 2.2, 8), BARK(0xc0b0a0)); trunk.position.y = 1.1; g.add(trunk);
  const br = mesh(cyl(0.05, 0.09, 1.4, 6), BARK(0xc0b0a0)); br.position.set(0.35, 2.3, 0); br.rotation.z = -0.6; g.add(br);
  const core = M(0x2a4a22, { rough: 1 }), leaf = cardMat('leaf', leafTex, 0xd6e2c0);
  [[0, 2.6, 0, 1.15], [0.75, 2.25, 0.2, 0.85], [-0.7, 2.35, -0.1, 0.85], [0.15, 3.25, 0.1, 0.85], [-0.2, 2.1, 0.6, 0.75]].forEach(([x, y, z, r], i) => {
    const c = mesh(geo('crownC', () => new THREE.IcosahedronGeometry(0.72, 1)), core); c.scale.setScalar(r); at(c, x, y, z); g.add(c);
    const s = mesh(geo('crownL' + i, () => leafCards(i + 3)), leaf); s.scale.setScalar(r * 1.05); at(s, x, y, z); g.add(s); });
  g.scale.setScalar(h / 4); return g;
}
export function makeGrove(seed = 1) { // a clump of spruces for the mid-distance
  const g = new THREE.Group(); let st = seed * 104729; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 7; i++) { const f = makeFir(10 + r() * 9, i); f.position.set((r() - 0.5) * 16, 0, (r() - 0.5) * 16); f.rotation.y = r() * 6; g.add(f); }
  return g;
}

// ---------------- Tunnel (every 5 km) ----------------
export const TUNNEL = { W: 15.5, H: 7.6, SEG: 20 };
export function makeTunnelPortal() { // stone portal set into a forested hillside
  const g = new THREE.Group();
  const { W, H } = TUNNEL;
  const arch = new THREE.Shape(); arch.moveTo(-W / 2 - 3, 0); arch.lineTo(W / 2 + 3, 0); arch.lineTo(W / 2 + 3, H + 3); arch.lineTo(-W / 2 - 3, H + 3); arch.lineTo(-W / 2 - 3, 0);
  const hole = new THREE.Path(); hole.moveTo(-W / 2, 0); hole.lineTo(-W / 2, H - W / 2 * 0.55); hole.absellipse(0, H - W / 2 * 0.55, W / 2, W / 2 * 0.55, Math.PI, 0, true); hole.lineTo(W / 2, 0); hole.lineTo(-W / 2, 0); arch.holes.push(hole);
  const face = mesh(new THREE.ExtrudeGeometry(arch, { depth: 1.2, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2, curveSegments: 24 }), STONE(0xd8d2c8, 0.32));
  face.geometry.scale(1, 1, 1); face.position.z = -0.6; g.add(face);
  const key = mesh(rbox(1.4, 1.2, 1.5, 0.15), STONE(0xb8b0a4, 0.6)); at(key, 0, H + 0.2, 0.2); g.add(key);
  const sign = mesh(geo('tunSign', () => new THREE.PlaneGeometry(4.6, 0.9)), M(0xffffff, { map: signTex('БЕСКИДСЬКИЙ', { bg: '#20324a', font: 'bold 64px sans-serif' }) }), { cast: false });
  at(sign, 0, H + 1.9, 0.8); g.add(sign);
  // hillside masses around (not in front of) the opening: smooth jittered domes
  const hm = tm('hill', () => triplanar('grass', { scale: 0.12, color: 0x9ab07a, rough: 1 }));
  const dome = geo('tunHill', () => jitter(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 5));
  [[-25, -1, -22, 14, 15, 22], [25, -1, -22, 14, 13, 22], [0, H + 2.2, -24, 16, 7, 24]].forEach(([x, y, z, sx, sy, sz]) => { const d = mesh(dome, hm); d.scale.set(sx, sy, sz); d.position.set(x, y, z); g.add(d); });
  for (let i = 0; i < 14; i++) { const f = makeFir(7 + (i % 4) * 1.6); const a = -1.4 + i * 0.215; f.position.set(Math.sin(a) * 21, H + 3 + Math.cos(a * 2) * 2, -9 - Math.cos(a) * 7); g.add(f); }
  return g;
}
export function makeTunnelSegment() { // 20 m of vaulted tube interior with wall lamps
  const g = new THREE.Group();
  const { W, H, SEG } = TUNNEL;
  const prof = []; const n = 18; // inner profile (walls + elliptic vault)
  prof.push(new THREE.Vector2(W / 2, 0)); prof.push(new THREE.Vector2(W / 2, H - W / 2 * 0.55));
  for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI; prof.push(new THREE.Vector2(Math.cos(a) * W / 2, H - W / 2 * 0.55 + Math.sin(a) * W / 2 * 0.55)); }
  prof.push(new THREE.Vector2(-W / 2, 0));
  const pos = [], uv = [], idx = [];
  let arc = 0; for (let i = 0; i < prof.length; i++) { if (i) arc += prof[i].distanceTo(prof[i - 1]); for (const z of [SEG / 2, -SEG / 2]) { pos.push(prof[i].x, prof[i].y, z); uv.push(arc / 2.5, z > 0 ? 0 : SEG / 2.5); } }
  for (let i = 0; i < prof.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
  const tubeMat = tm('tube', () => { const m = pbr('stone', { repeat: [1, 1], color: 0xc8c0b4, normal: 1.4, env: 0.4 }); m.side = THREE.DoubleSide; return m; });
  const tube = mesh(tg, tubeMat, { cast: false, receive: false }); g.add(tube);
  for (const s of [-1, 1]) for (const z of [-5, 5]) {
    const lamp = mesh(geo('tunLamp', () => new THREE.CapsuleGeometry(0.12, 0.5, 4, 8)), M(0xfff1c8, { emissive: 0xffd890, ei: 3 }), { cast: false });
    lamp.rotation.z = Math.PI / 2; at(lamp, s * (W / 2 - 0.15), 3.6, z); g.add(lamp);
  }
  const cable = mesh(cyl(0.04, 0.04, SEG, 5), M(0x202020), { cast: false }); cable.rotation.x = Math.PI / 2; at(cable, -W / 2 + 0.2, 4.4, 0); g.add(cable);
  return g;
}

export function makeHouse(seed = 0) {
  const g = new THREE.Group();
  const walls = [0xfff8ea, 0xfff0c9, 0xeaf4ff][seed % 3], roofC = [0xd8402f, 0x3c63c8, 0x8a4a2a][seed % 3];
  const wall = mesh(rbox(4, 2.6, 5, 0.12), PLASTER(walls)); wall.position.y = 1.3; g.add(wall);
  const plinth = mesh(rbox(4.1, 0.5, 5.1, 0.05), STONE(0xc8c0b0, 0.7)); plinth.position.y = 0.2; g.add(plinth);
  const roof = mesh(geo('roof', () => { const s = new THREE.Shape(); s.moveTo(-2.5, 0); s.lineTo(0, 2.4); s.lineTo(2.5, 0); s.lineTo(-2.5, 0);
    const e = new THREE.ExtrudeGeometry(s, { depth: 5.6, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }); e.translate(0, 0, -2.8); return e; }), TILES([0xffffff, 0x8aa0e8, 0xb89070][seed % 3]));
  roof.position.y = 2.6; roof.rotation.y = 0; g.add(roof);
  const frame = M([0x2b6cb0, 0x2f8a57, 0xc0392b][seed % 3]);
  for (const z of [-1.3, 1.3]) {
    const w = mesh(rbox(0.1, 0.9, 0.9, 0.04), M(0x9fd0f0, { rough: 0.1, metal: 0.3 })); at(w, 2.02, 1.5, z); g.add(w);
    const f = mesh(rbox(0.08, 1.1, 1.1, 0.04), frame); at(f, 2.0, 1.5, z); g.add(f);
    const w2 = w.clone(); w2.position.x = -2.02; g.add(w2); const f2 = f.clone(); f2.position.x = -2.0; g.add(f2);
  }
  const chim = mesh(rbox(0.5, 1.2, 0.5, 0.05), STONE(0xe0d8cc, 0.9)); at(chim, 0.9, 4.3, 1.2); g.add(chim);
  return g;
}
export function makeChurch() { // wooden Carpathian church
  const g = new THREE.Group(); const wood = WOOD(0x9a6c48), roof = tm('shingle', () => triplanar('sleeper', { scale: 1.1, color: 0x5a4434, rough: 0.95 }));
  const base = mesh(rbox(4, 3, 6, 0.1), wood); base.position.y = 1.5; g.add(base);
  const tower = mesh(rbox(2.4, 3, 2.4, 0.08), wood); tower.position.set(0, 4, 1.5); g.add(tower);
  const sp = mesh(geo('spire', () => new THREE.ConeGeometry(1.7, 3.8, 4)), roof); sp.rotation.y = Math.PI / 4; sp.position.set(0, 7.4, 1.5); g.add(sp);
  const r = mesh(geo('chroof', () => new THREE.ConeGeometry(3.4, 2.4, 4)), roof); r.rotation.y = Math.PI / 4; r.scale.z = 1.4; r.position.set(0, 4.2, -1.4); g.add(r);
  const cross = mesh(rbox(0.1, 1, 0.1, 0.03), M(0xd8b437, { metal: 0.7 })); cross.position.set(0, 9.7, 1.5); g.add(cross);
  const cb = mesh(rbox(0.5, 0.1, 0.1, 0.03), M(0xd8b437, { metal: 0.7 })); cb.position.set(0, 9.8, 1.5); g.add(cb);
  return g;
}
export function makeStogSmall() { const o = makeObstacle('stog'); o.scale.setScalar(0.9); return o; }
export function makeKolyba() {
  const g = new THREE.Group(); const wood = WOOD(0xa87a52);
  const w = mesh(rbox(3, 1.8, 3, 0.1), wood); w.position.y = 0.9; g.add(w);
  const r = mesh(geo('kroof', () => new THREE.ConeGeometry(2.6, 2.4, 6)), tm('shingle', () => triplanar('sleeper', { scale: 1.1, color: 0x5a4434, rough: 0.95 }))); r.position.y = 3.0; g.add(r);
  const d = mesh(rbox(0.06, 1.2, 0.7, 0.03), M(0x3a2414)); at(d, 1.52, 0.6, 0); g.add(d);
  return g;
}
export function makePlatformSet() { // station platform + canopy on the side, 20 m long piece
  const g = new THREE.Group();
  const plat = mesh(rbox(3.2, 0.9, 20, 0.08), CONCRETE(0xe2e2e2), { receive: true, cast: false }); plat.position.y = 0.45; g.add(plat);
  const edge = mesh(rbox(0.25, 0.04, 20, 0.02), M(0xf2d230), { cast: false }); at(edge, -1.45, 0.92, 0); g.add(edge);
  const roof = mesh(rbox(3.6, 0.18, 20.2, 0.08), M(0x1aa58a)); roof.position.set(0.2, 4.2, 0); g.add(roof);
  for (const z of [-7, 0, 7]) {
    const p = mesh(cyl(0.12, 0.12, 3.3, 10), M(0x3d6e59, { metal: 0.3 })); at(p, 0.5, 2.5, z); g.add(p);
    const lamp = mesh(sph(0.16, 10, 8), M(0xfff1c0, { emissive: 0xffe08a, ei: 0.8 }), { cast: false }); at(lamp, -0.4, 4.0, z); g.add(lamp);
  }
  const bench = new THREE.Group(); const seat = mesh(rbox(0.5, 0.08, 1.8, 0.03), M(0x9a5b2e)); seat.position.y = 1.35; bench.add(seat);
  const back = mesh(rbox(0.08, 0.45, 1.8, 0.03), M(0x9a5b2e)); at(back, 0.25, 1.62, 0); bench.add(back);
  for (const z of [-0.7, 0.7]) { const l = mesh(rbox(0.4, 0.45, 0.08, 0.02), M(0x333333)); at(l, 0, 1.12, z); bench.add(l); }
  bench.position.set(0.6, 0, 3.5); g.add(bench);
  return g;
}
export function makeStationBuilding() {
  const g = new THREE.Group();
  const main = mesh(rbox(9, 6, 16, 0.2), PLASTER(0xffe2a8)); main.position.y = 3; g.add(main);
  const roof = mesh(rbox(9.6, 0.6, 16.6, 0.2), M(0x7a3b2a)); roof.position.y = 6.2; g.add(roof);
  const tower = mesh(rbox(3.5, 4, 3.5, 0.15), PLASTER(0xf4dcb0)); tower.position.set(0, 8.2, 0); g.add(tower);
  const tr = mesh(geo('stroof', () => new THREE.ConeGeometry(2.8, 2.6, 4)), TILES(0xd09080)); tr.rotation.y = Math.PI / 4; tr.position.set(0, 11.5, 0); g.add(tr);
  const clock = mesh(cyl(0.9, 0.9, 0.1, 24), M(0xffffff)); clock.rotation.z = Math.PI / 2; clock.position.set(-1.8, 8.5, 0); g.add(clock);
  const sign = mesh(geo('stsign', () => new THREE.PlaneGeometry(7, 1.3)), M(0xffffff, { map: signTex('МУКАЧЕВО', { bg: '#1f4f8f', font: 'bold 84px sans-serif' }) }), { cast: false });
  sign.rotation.y = -Math.PI / 2; sign.position.set(-4.56, 4.8, 0); g.add(sign);
  for (let z = -6; z <= 6; z += 3) { const w = mesh(rbox(0.1, 2.2, 1.4, 0.05), M(0x2b4c66, { rough: 0.15, metal: 0.4 })); at(w, -4.52, 2.2, z); g.add(w); }
  return g;
}
export function makeLamp() {
  const g = new THREE.Group(); const p = mesh(cyl(0.07, 0.1, 4.5, 8), M(0x3b4045, { metal: 0.5 })); p.position.y = 2.25; g.add(p);
  const arm = mesh(rbox(0.9, 0.08, 0.08, 0.03), M(0x3b4045)); at(arm, -0.4, 4.45, 0); g.add(arm);
  const l = mesh(sph(0.18, 10, 8), M(0xfff1c0, { emissive: 0xffe08a, ei: 0.8 }), { cast: false }); at(l, -0.8, 4.35, 0); g.add(l);
  return g;
}
export function makeSunflowers() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Group(); const st = mesh(cyl(0.03, 0.04, 1.6, 5), M(0x4d8a2e)); st.position.y = 0.8; s.add(st);
    const head = mesh(cyl(0.28, 0.28, 0.08, 14), M(0xf6c21c)); head.rotation.x = Math.PI / 2 - 0.3; head.position.y = 1.65; s.add(head);
    const c = mesh(cyl(0.13, 0.13, 0.1, 10), M(0x5a3a1a)); c.rotation.x = Math.PI / 2 - 0.3; c.position.set(0, 1.65, 0.03); s.add(c);
    s.position.set((i % 3) * 0.6 - 0.6, 0, Math.floor(i / 3) * 0.7); s.rotation.y = Math.PI / 2; g.add(s);
  }
  return g;
}
export function makeWell() { // журавель
  const g = new THREE.Group(); const wood = WOOD(0xa07a58);
  const box = mesh(rbox(1.2, 0.9, 1.2, 0.08), wood); box.position.y = 0.45; g.add(box);
  const post = mesh(cyl(0.1, 0.12, 3.2, 8), wood); post.position.set(-1.2, 1.6, 0); g.add(post);
  const beam = mesh(cyl(0.06, 0.06, 5, 6), wood); beam.rotation.z = 1.1; beam.position.set(-1.0, 3.0, 0); g.add(beam);
  return g;
}
