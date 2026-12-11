// Passability checker: generates whole runs with the real planner + speed model and brute-forces whether a
// human-feasible input sequence exists (actions >= 0.2 s apart, 30 Hz decisions) that never touches an obstacle.
// usage: node tests/patterns_check.mjs [runs=40] [metres=7000]
import { planRow, rowGap, prefill, PHYS, TYPE_OF, HEIGHT, CLEAR, halfOf } from '../public/js/patterns.js';
const SPEED = JSON.parse(process.env.SPEED || 'null') || (await import('../public/js/speed.js')).SPEED;
const RUNS = +process.argv[2] || 40, METRES = +process.argv[3] || 7000, SPAWN_Z = -165, DT = 1 / 30, CD = Math.round(0.2 / DT);
const LOCS = ['station', 'village', 'polonyna'];
let seed = 1; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const stats = { rows: 0, byName: {}, fails: 0, frames: 0, maxStates: 0 };
const fails = [];
for (let run = 0; run < RUNS; run++) {
  seed = 1000 + run * 7919;
  let t = 0, dist = 0, next = 0, obs = [], states = [{ lane: 1, prev: -1, pt: 0, y: 0, vy: 0, sl: 0, cd: 0 }], log = [];
  next = prefill(rng, { loc: 'station', v: SPEED.v0, v0: SPEED.v0, vmax: SPEED.vmax, spawnZ: SPAWN_Z }, (row) => { for (const it of row.items) obs.push({ ...it, type: TYPE_OF[it.kind], half: halfOf(it.kind) }); stats.rows++; });
  while (dist < METRES) {
    const v = Math.min(SPEED.vmax, SPEED.v0 + SPEED.accel * t), dz = v * DT;
    t += DT; dist += dz;
    if (dist >= next) {
      const loc = LOCS[Math.floor(dist / 3000) % 3];
      const live = obs.map((o) => ({ lane: o.lane, type: o.type, kind: o.kind, z: o.z, half: o.half, vz: o.vz }));
      const row = planRow(rng, { loc, v, v0: SPEED.v0, vmax: SPEED.vmax, spawnZ: SPAWN_Z, live });
      for (const it of row.items) obs.push({ ...it, type: TYPE_OF[it.kind], half: halfOf(it.kind) });
      next = dist + row.extent + rowGap(rng, v); stats.rows++; stats.byName[row.name] = (stats.byName[row.name] || 0) + 1;
      log.push(`${dist.toFixed(0)}m v=${v.toFixed(1)} ${row.name} ` + row.items.map((i) => `${i.kind}@L${i.lane}z${i.z.toFixed(0)}${i.vz ? 'v' + i.vz.toFixed(0) : ''}`).join(' ')); if (log.length > 6) log.shift();
    }
    for (const o of obs) o.z += dz + (o.vz || 0) * DT;
    obs = obs.filter((o) => o.z - o.half < 14);
    const blockAt = (lane) => obs.some((o) => o.type === 'block' && o.lane === lane && Math.abs(o.z) < o.half + 0.6);
    const hits = (lane, s) => obs.some((o) => {
      if (o.lane !== lane || Math.abs(o.z) > o.half + 0.35) return false;
      if (o.type === 'jump') return s.y < (CLEAR[o.kind] ?? 0.8);
      if (o.type === 'slide') return s.sl <= 0 && s.y < 2.6;
      return s.y < (HEIGHT[o.kind] || 0);
    });
    const nextStates = new Map();
    const push = (s) => {
      // physics step
      const g = s.vy > 0 ? PHYS.gUp : PHYS.gDown;
      let vy = s.vy, y = s.y; if (y > 0 || vy > 0) { vy -= g * DT; y += vy * DT; if (y <= 0) { y = 0; vy = 0; } }
      const n = { ...s, y, vy, sl: Math.max(0, s.sl - DT), cd: Math.max(0, s.cd - 1), pt: Math.max(0, s.pt - 1) };
      if (hits(n.lane, n) || (n.pt > 0 && n.prev >= 0 && hits(n.prev, n))) return;
      const key = `${n.lane}|${n.pt ? n.prev : -1}|${n.y.toFixed(2)}|${n.vy.toFixed(1)}`;
      const list = nextStates.get(key) || [];
      if (list.some((o) => o.sl >= n.sl && o.cd <= n.cd)) return;
      nextStates.set(key, list.filter((o) => !(n.sl >= o.sl && n.cd <= o.cd)).concat([n]));
    };
    for (const s of states) {
      push(s);
      if (s.cd > 0) continue;
      for (const dl of [-1, 1]) { const nl = s.lane + dl; if (nl < 0 || nl > 2 || blockAt(nl)) continue; push({ ...s, lane: nl, prev: s.lane, pt: 2, cd: CD }); }
      if (s.y < 0.05 || s.sl > 0) push({ ...s, sl: 0, vy: PHYS.jumpV, y: Math.max(s.y, 0.01), cd: CD });
      push({ ...s, vy: s.y > 0.05 ? PHYS.fastFallV : s.vy, sl: PHYS.slideT, cd: CD });
    }
    states = [].concat(...nextStates.values()); stats.frames++; stats.maxStates = Math.max(stats.maxStates, states.length);
    if (!states.length) { stats.fails++; fails.push({ run, dist: dist.toFixed(0), log: log.slice() }); break; }
  }
}
console.log(JSON.stringify({ SPEED, runs: RUNS, metres: METRES, ...stats }, null, 1));
for (const f of fails.slice(0, 5)) console.log('FAIL run', f.run, 'at', f.dist, 'm\n  ' + f.log.join('\n  '));
process.exit(fails.length ? 1 : 0);
