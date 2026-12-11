"""Boss fairness: an idle-but-dodging bot fights each foot boss (and the TCK van while driving). Reports hearts left / survival.
usage: hc_boss.py BASE TRIALS [REACT_S]
Bot acts on what it saw REACT seconds ago (human reaction time). Profiles: idle (stays put, dodges) and runner (keeps running across the arena)."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
TRIALS = int(sys.argv[2]) if len(sys.argv) > 2 else 5
REACT = float(sys.argv[3]) if len(sys.argv) > 3 else 0.45
SAVE = {"coins": 0, "owned": {"jeep": True, "viz": True}, "maps": {"moon": True}, "up": {}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": True, "total": 0}
FAST = """() => { const G = __hc; if (!G._f) { G._f = G.frame.bind(G); G.frame = () => {}; window.__T = performance.now(); }
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; G._f(window.__T); } }; }"""
ARENA = """([m, seed, react, prof]) => { const Q = []; const lag = Math.round(react * 60); let dirR = 1; const G = __hc; let s = seed; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  G.start(m, 'jeep', 'adv'); const A = G.adv; A.seg = 2; A.debugFoot(); window.__step(70);
  const F = A.F, L = F.L, ar = L.arena; if (!ar) return { m, err: 'no arena' };
  A.debugTo('arena'); const h = F.hero; h.x = ar.x0 + 6; window.__step(2);
  const key = (k) => { Object.assign(G.input, { kL: false, kR: false, kJ: false, kU: false, kD: false }, k); G.updInput(); };
  const h0 = A.hearts; let t = 0, home = ar.x0 + 12;
  while (t < 40 && !G.dead && ar.state !== 'done') {
    const hh = F.hero; let k = {};
    if (ar.kind === 'excavator') { // stand mid-arena, jump boulders that come close at low height
      const tgt = ar.x0 + 10; if (hh.x < tgt - 0.5) k.kR = true; else if (hh.x > tgt + 0.5) k.kL = true;
      for (const b of ar.boulders) if (!b.hit && b.x > hh.x - 0.3 && b.x - hh.x < 2.4 + Math.abs(b.vx) * 0.12 && b.y - b.r < hh.y + 1.2) { k.kJ = true; }
    } else { // lightning / meteors: step out of any live marker near the hero
      const danger = ar.strikes.filter(st => !st.fired || st.t < 1.6).map(st => st.x);
      const near = danger.filter(x => Math.abs(x - hh.x) < 1.5);
      if (near.length) { const x = near[0], dir = x > hh.x ? -1 : 1; let d = dir; if ((d < 0 && hh.x < ar.x0 + 2) || (d > 0 && hh.x > ar.x1 - 2.5)) d = -d; if (d < 0) k.kL = true; else k.kR = true; }
      else if (prof === 'runner') { if (hh.x > ar.x1 - 4) dirR = -1; if (hh.x < ar.x0 + 3) dirR = 1; if (dirR > 0) k.kR = true; else k.kL = true; }
      else if (Math.abs(hh.x - home) > 4) { if (hh.x < home) k.kR = true; else k.kL = true; }
    }
    if (ar.kind === 'excavator' && prof === 'runner' && !k.kJ) { if (hh.x > ar.x1 - 5) dirR = -1; if (hh.x < ar.x0 + 3) dirR = 1; delete k.kL; delete k.kR; if (dirR > 0) k.kR = true; else k.kL = true; }
    Q.push(k); key(Q.length > lag ? Q[Q.length - 1 - lag] : {}); window.__step(1); t += 1 / 60;
  }
  key({});
  return { m, prof, boss: ar.kind, hits: F.bossHits || 0, done: ar.state === 'done', died: G.dead, heartsLeft: A.hearts, hearts0: h0, t: +t.toFixed(1) };
}"""
AVAL = """([m, seed, react]) => { const Q = []; const lag = Math.round(react * 60); const G = __hc; let s = seed; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  G.start(m, 'jeep', 'adv'); const A = G.adv; A.seg = 2; A.debugFoot(); window.__step(70);
  const F = A.F, L = F.L, V = L.aval; if (!V) return { m, err: 'no aval' };
  const key = (k) => { Object.assign(G.input, { kL: false, kR: false, kJ: false, kU: false, kD: false }, k); G.updInput(); };
  const lad = (h) => A.ladderAt ? A.ladderAt(h) : L.ladders.find(l => Math.abs(h.x - (l.x + l.w / 2)) < l.w / 2 + 0.12 && h.y < l.y + l.h + 0.08 && h.y + 1 > l.y); const h0 = A.hearts; let t = 0, jt = 0; const solidAt = (x, y) => L.solids.some(b => b.on !== false && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 0.05) || L.plats.some(p => x >= p.x && x <= p.x + p.w && Math.abs(y - p.y) < 0.1);
  while (t < 70 && !G.dead && !(L.lever && L.lever.pulled)) {
    const hh = F.hero; const k = { kR: true }; jt -= 1 / 60;
    const ahead = L.enemies.some(e => e.alive && e.x - hh.x > 0 && e.x - hh.x < 2.0 && Math.abs(e.y - hh.y) < 1) || L.hazards.some(z => z.alive && z.x - hh.x > 0 && z.x - hh.x < 1.8);
    const gap = hh.ground && !solidAt(hh.x + 1.1, hh.y - 0.05) && !solidAt(hh.x + 1.1, hh.y - 1.05);
    if (lad(hh) && hh.st !== 'normal' || (lad(hh) && !hh.ground)) k.kU = true; else if (lad(hh) && hh.ground && L.ladders.some(l => hh.y < l.y + l.h - 0.3)) k.kU = true;
    if (hh.st === 'climb') { k.kU = true; delete k.kR; }
    if ((hh.ground && (hh.hitWall > 0 || ahead || gap)) || hh.st === 'hang' || (jt > 0)) { k.kJ = true; if (hh.ground && jt <= 0) jt = 0.35; }
    key(k); window.__step(1); t += 1 / 60; // traversal is not what we measure here, so no lag on it
  }
  key({});
  return { m, boss: 'avalanche', triggered: V.on || V.done, done: !!(L.lever && L.lever.pulled), died: G.dead, why: G.deadReason, heartsLeft: A.hearts, hearts0: h0, t: +t.toFixed(1), x: +F.hero.x.toFixed(1), len: +L.len.toFixed(1) };
}"""
VAN = """([seed]) => { const G = __hc; let s = seed; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  G.start('village', 'jeep', 'adv'); const A = G.adv; let t = 0; const h0 = A.hearts;
  while (t < 40 && !G.dead && !A.vanDone) {
    const ch = G.ph.chassis, a = ch.getAngle(), sl = Math.atan(G.terrain.slope(ch.getPosition().x + 1)), air = !G.ph.wheels.some(w => w.ground);
    G.input.kGas = air ? a - sl < -0.2 : a - sl < 0.55; G.input.kBrake = air && a - sl > 0.2; G.updInput(); G.fuel = 1;
    if (A.segT > A.segLen - 1) A.segT = 1; // keep driving: no gate during the chase test
    window.__step(1); t += 1 / 60;
  }
  G.input.kGas = false; G.updInput();
  return { boss: 'tck', done: A.vanDone, died: G.dead, why: G.deadReason, heartsLeft: A.hearts, hearts0: h0, t: +t.toFixed(1) };
}"""
res = {}
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 844, 'height': 390}).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(800); pg.evaluate(FAST)
    maps = ['polonyna', 'quarry'] + (['moon'] if pg.evaluate("!!HC.MAPS.find(m => m.id === 'moon')") else [])
    import os
    if os.environ.get('MAPS'): maps = os.environ['MAPS'].split(',')
    for m in maps:
        for prof in ['idle', 'runner']:
            for k in range(TRIALS):
                r = pg.evaluate(ARENA, [m, 1234 + k * 77, REACT, prof]); res.setdefault(r.get('boss', m) + '/' + prof, []).append(r); print(json.dumps(r, ensure_ascii=False), flush=True)
    for k in range(0 if os.environ.get('MAPS') else TRIALS):
        r = pg.evaluate(AVAL, ['winter', 99 + k * 31, REACT]); res.setdefault('avalanche', []).append(r); print(json.dumps(r, ensure_ascii=False), flush=True)
    for k in range(0 if os.environ.get('MAPS') else TRIALS):
        r = pg.evaluate(VAN, [7 + k * 13]); res.setdefault('tck', []).append(r); print(json.dumps(r, ensure_ascii=False), flush=True)
    br.close()
for b, rs in res.items():
    surv = sum(1 for r in rs if not r.get('died')); hl = [r.get('heartsLeft', 0) for r in rs]
    hits = [r.get('hits', 0) for r in rs]
    print(f'SUMMARY {b:18s} hits avg {sum(hits)/len(hits):.1f}  survived {surv}/{len(rs)}  hearts left avg {sum(hl)/len(hl):.2f} min {min(hl)}  cleared {sum(1 for r in rs if r.get("done"))}/{len(rs)}')
print('JS errors:', errs[:5])
