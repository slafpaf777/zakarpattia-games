// Obstacle pattern planner (v5, "harder"). Pure logic, no three.js, so the same code runs in the game and in the
// Node passability checker (tests/patterns_check.mjs). Positions are world z (player at z=0, objects come from -z).
// Every pattern is built so that at least one lane/action sequence passes it with human-feasible timing; the
// checker brute-forces that claim with the real hero physics.
export const KINDS = {
  station:  { jump: ['barrier', 'luggage'], slide: ['boom'], block: ['train'], pit: ['pit'], mover: 'train' },
  village:  { jump: ['hay', 'fence'], slide: ['laundry'], block: ['cart'], pit: ['pit'], mover: 'cart' },
  polonyna: { jump: ['log'], slide: ['trunk'], block: ['stog'], pit: ['pit'], mover: 'rollinglog' },
};
export const TYPE_OF = { barrier: 'jump', luggage: 'jump', hay: 'jump', fence: 'jump', log: 'jump', rollinglog: 'jump', pit: 'jump',
  boom: 'slide', laundry: 'slide', trunk: 'slide', train: 'block', cart: 'block', stog: 'block' };
export const HALF = { train: 6.7, cart: 1.8, stog: 1.0, pit: 1.25, rollinglog: 0.45, boom: 0.2, laundry: 0.2, trunk: 0.25 };
export const HEIGHT = { train: 4.4, cart: 2.6, stog: 3.0 };      // blocks: hero must be above this (never possible) -> change lane
export const CLEAR = { pit: 0.3 };                              // jump-type: hero feet must be above this (default 0.8)
export const halfOf = (k) => HALF[k] ?? (TYPE_OF[k] === 'jump' ? 0.35 : 0.2);

// Physics shared by game + checker
export const PHYS = {
  jumpV: 12.6, gUp: 42, gDown: 58,     // apex ≈ 1.89 m, airtime ≈ 0.56 s
  fastFallV: -26,                      // swipe down in the air
  slideT: 0.62, laneK: 24,             // slide duration (s); lane-switch damping (1/s)
  jumpBuffer: 0.14,                    // swipe-up up to 0.14 s before landing still jumps
};

const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffle = (r, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// minimum spacing (m) between two consecutive "decision points" at speed v
export const spacing = (v, t = 0.62) => Math.max(9, v * t);

// Plan one row. live: current obstacles [{lane,type,kind,z,half,vz}]; returns {items, coins, extent, name}
// items: {kind, lane, z, vz}; z = centre at spawn time. extent: how far (m) behind spawnZ the row reaches.
export function planRow(r, { loc, v, v0, vmax, spawnZ, live = [], noMover = false }) {
  const K = KINDS[loc], d = Math.max(0, Math.min(1, (v - v0) / (vmax - v0)));
  const W = [
    ['single', 0.10 - 0.05 * d], ['double', 0.20], ['wall', 0.12 + 0.04 * d], ['long', 0.11],
    ['jumpSwitch', 0.13 + 0.05 * d], ['zigzag', 0.09 + 0.06 * d], ['pits', 0.09], ['mover', 0.11 + 0.06 * d],
  ];
  let tot = W.reduce((s, w) => s + w[1], 0), x = r() * tot, name = 'double';
  for (const [n, w] of W) { if ((x -= w) <= 0) { name = n; break; } }
  if (name === 'mover') { const m = noMover ? null : planMover(r, K, v, spawnZ, live); if (m) return m; name = 'double'; }
  const L = shuffle(r, [0, 1, 2]), items = [], coins = [], z = spawnZ;
  const add = (kind, lane, zc, vz = 0) => { items.push({ kind, lane, z: zc, vz }); return zc - halfOf(kind); };
  const front = (kind, zf) => zf - halfOf(kind); // centre for an object whose near end is at zf
  const anyNonBlock = () => pick(r, ['jump', 'jump', 'slide', 'pit']);
  const kindOf = (t) => pick(r, K[t]);
  let far = z;
  switch (name) {
    case 'single': {
      const t = pick(r, ['jump', 'slide', 'block', 'pit']), k = kindOf(t);
      far = Math.min(far, add(k, L[0], front(k, z)));
      coins.push({ lane: L[1], z: z + 4, n: 6 });
      break; }
    case 'double': { // two lanes taken (any types, at most one forced action), one free
      for (const i of [0, 1]) { const t = pick(r, ['jump', 'block', 'slide', 'block', 'pit']), k = kindOf(t); far = Math.min(far, add(k, L[i], front(k, z))); }
      coins.push({ lane: L[2], z: z + 4, n: 7 });
      break; }
    case 'wall': { // every lane needs an action; mixed jump / slide so you must read each lane
      for (const l of L) { const t = anyNonBlock(), k = kindOf(t); far = Math.min(far, add(k, l, front(k, z))); }
      coins.push({ lane: L[0], z: z + 4.8, n: 5, arc: true });
      break; }
    case 'long': { // long block (train / cart / stog) + action obstacle in a second lane
      const k = kindOf('block');
      let e = add(k, L[0], front(k, z));
      if (k === 'train' && r() < 0.5) e = add(k, L[0], e - 0.2 - halfOf(k)); // two coupled cars
      far = Math.min(far, e);
      const t2 = anyNonBlock(), k2 = kindOf(t2); add(k2, L[1], front(k2, z - 6 - r() * 6));
      coins.push({ lane: L[2], z: z + 4, n: 8 });
      break; }
    case 'jumpSwitch': { // row A: jump/slide | block | jump/slide ; row B: block on both outer lanes -> jump then switch to the middle
      const kb = kindOf('block'), mid = L[0], sides = [L[1], L[2]];
      for (const s of sides) { const k = kindOf(anyNonBlock()); add(k, s, front(k, z)); }
      const eb = add(kb, mid, front(kb, z));
      const z2 = Math.min(eb, z - 2) - spacing(v, 0.7);
      for (const s of sides) { const k = kindOf('block'); far = Math.min(far, add(k, s, front(k, z2))); }
      if (r() < 0.5 + 0.4 * d) { const k = kindOf(anyNonBlock()); add(k, mid, front(k, z2)); } // and an action in the free lane too
      coins.push({ lane: mid, z: z2 + spacing(v, 0.7) - 2, n: 4 });
      break; }
    case 'zigzag': { // blocks in two lanes, then the other two lanes: forces a double lane change
      const k1 = kindOf('block'), free1 = L[0], free2 = r() < 0.5 ? L[1] : L[2];
      let e = z; for (const l of [0, 1, 2]) if (l !== free1) e = Math.min(e, add(k1, l, front(k1, z)));
      const z2 = e - spacing(v, Math.abs(free1 - free2) === 2 ? 0.8 : 0.65);
      for (const l of [0, 1, 2]) if (l !== free2) { const k = kindOf('block'); far = Math.min(far, add(k, l, front(k, z2))); }
      coins.push({ lane: free1, z: z + 4, n: 4 });
      break; }
    case 'pits': { // washed-out track: pits in two lanes, the third has a block or slide
      const kp = kindOf('pit'); add(kp, L[0], front(kp, z)); add(kp, L[1], front(kp, z - (r() < 0.5 ? 0 : spacing(v, 0.55))));
      const t = pick(r, ['block', 'slide', 'none']); if (t !== 'none') { const k = kindOf(t); add(k, L[2], front(k, z)); }
      far = Math.min(...items.map((it) => it.z - halfOf(it.kind)));
      coins.push({ lane: L[0], z: z + 4.8, n: 5, arc: true });
      break; }
  }
  far = Math.min(far, ...items.map((it) => it.z - halfOf(it.kind)));
  return { items, coins, extent: spawnZ - far, name };
}

// Oncoming mover (train / runaway cart / rolling log). It travels faster than the world, so it must not catch up
// with anything already in its lane, and while it passes the hero another lane must be free of blocks.
function planMover(r, K, v, spawnZ, live) {
  const kind = K.mover, type = TYPE_OF[kind], half = halfOf(kind);
  const vz = kind === 'train' ? 7 + r() * 5 : kind === 'cart' ? 5 + r() * 3 : 6 + r() * 3;
  const zc = spawnZ - half, vr = v + vz;
  // static-equivalent window during which the mover overlaps the hero (+ reaction margins)
  const tA = (-(zc + half)) / vr, tB = (-(zc - half)) / vr;
  const w0 = -v * tA + v * 0.7, w1 = -v * tB - v * 0.7;
  for (const lane of shuffle(r, [0, 1, 2])) {
    // nothing in this lane may be caught up before it is behind the camera (z > 6)
    if (live.some((o) => { if (o.lane !== lane) return false; const g = (o.z - o.half) - (zc + half); if (g < 0) return true;
      return (o.z - o.half) + v * g / vz < 6; })) continue;
    const others = [0, 1, 2].filter((l) => l !== lane);
    const okOther = others.some((l) => !live.some((o) => o.lane === l && o.type === 'block' && o.z + o.half > w1 && o.z - o.half < w0));
    if (!okOther) continue;
    return { items: [{ kind, lane, z: zc, vz }], coins: [], extent: 4, name: 'mover', mover: true };
  }
  return null;
}

// gap (m) to the next row at speed v (old v4: 20 + 0.55 v + U(0,10))
export function rowGap(r, v) { return Math.max(spacing(v, 0.62), 10 + 0.4 * v) + r() * (3 + v * 0.12); }

// Pre-fill the visible stretch at run start (so it is hard from the first second). Calls spawn(row) per row and
// returns the distance to travel before the next regular spawn at spawnZ.
export function prefill(r, { loc, v, v0, vmax, spawnZ, from = -70, live = [] }, spawn) {
  let zA = from;
  while (zA > spawnZ) {
    const row = planRow(r, { loc, v, v0, vmax, spawnZ: zA, live, noMover: true });
    spawn(row); for (const it of row.items) live.push({ lane: it.lane, type: TYPE_OF[it.kind], kind: it.kind, z: it.z, half: halfOf(it.kind), vz: 0 });
    zA -= row.extent + rowGap(r, v);
  }
  return spawnZ - zA;
}
