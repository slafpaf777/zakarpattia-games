"""On-foot end-to-end: every map x segment 1..3. Crate -> power-up pickup, full traversal bot (ladders, ledge hang, gaps, lifts,
enemies, boss arena/avalanche), lever, walk back to the car, re-board, drive on. Hearts are topped up so a lost heart doesn't end
the traversal check; losses are counted. Flags stuck spots."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
SAVE = {"coins": 0, "owned": {"jeep": True, "viz": True}, "maps": {"moon": True}, "up": {}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": True, "total": 0}
FAST = """() => { const G = __hc; if (!G._f) { G._f = G.frame.bind(G); G.frame = () => {}; window.__T = performance.now(); }
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; G._f(window.__T); } }; }"""
RUN = """([m, seg]) => { const G = __hc; let s = 4242 + seg; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  G.start(m, 'jeep', 'adv'); const A = G.adv; A.seg = seg; A.debugFoot(); window.__step(70);
  const F = A.F; if (!F) return { m, seg, err: 'no foot', phase: A.phase }; const L = F.L; const R = { m, seg, boss: L.arena ? L.arena.kind : (L.aval ? 'avalanche' : null) };
  const key = (k) => { Object.assign(G.input, { kL: false, kR: false, kJ: false, kU: false, kD: false }, k); G.updInput(); };
  // 1) crate -> power-up
  const it0 = F.items; R.crate = !!A.debugTo('crate'); window.__step(3);
  for (let i = 0; i < 12; i++) { key({ kJ: i < 8 }); window.__step(1); } key({}); window.__step(60);
  const pu = L.items.find(it => (it.type === 'porcini' || it.type === 'banosh') && !it.still);
  for (let i = 0; i < 420 && F.items === it0 && pu && pu.alive; i++) { const hh = F.hero; key(pu.x > hh.x + 0.2 ? { kR: true, kJ: pu.type === 'banosh' && pu.y > hh.y + 0.5 } : pu.x < hh.x - 0.2 ? { kL: true } : {}); window.__step(1); }
  R.powerup = pu ? pu.type : null; R.picked = F.items > it0; R.big = F.hero.big; R.star = F.hero.star > 0; key({});
  // 2) traversal
  const lad = (h) => A.ladderAt(h);
  const solidAt = (x, y) => L.solids.some(b => b.on !== false && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 0.05) || L.plats.some(p => x >= p.x && x <= p.x + p.w && Math.abs(y - p.y) < 0.1);
  let t = 0, jt = 0, lost = 0, hp = A.hearts, best = F.hero.x, bestT = 0, climb = false, hang = false, stuck = null, deaths = 0;
  while (t < 150 && !(L.lever && L.lever.pulled)) {
    const hh = F.hero; const k = { kR: true }; jt -= 1 / 60;
    if (G.dead) { deaths++; break; }
    const ahead = L.enemies.some(e => e.alive && e.x - hh.x > 0 && e.x - hh.x < 2.0 && Math.abs(e.y - hh.y) < 1) || L.hazards.some(z => z.alive && z.x - hh.x > 0 && z.x - hh.x < 1.8);
    const gap = hh.ground && !solidAt(hh.x + 1.1, hh.y - 0.05) && !solidAt(hh.x + 1.1, hh.y - 1.05);
    if (lad(hh) && (hh.st !== 'normal' || !hh.ground || L.ladders.some(l => hh.y < l.y + l.h - 0.3))) k.kU = true;
    if (hh.st === 'climb') { k.kU = true; delete k.kR; climb = true; }
    if (hh.st === 'hang') hang = true;
    if ((hh.ground && (hh.hitWall > 0 || ahead || gap)) || hh.st === 'hang' || jt > 0) { k.kJ = true; if (hh.ground && jt <= 0) jt = 0.35; }
    key(k); window.__step(1); t += 1 / 60;
    if (A.hearts < hp) lost += hp - A.hearts; if (A.hearts < 2) A.hearts = 3; hp = A.hearts;
    if (hh.x > best + 0.3) { best = hh.x; bestT = t; } else if (t - bestT > 10 && !(L.arena && L.arena.state === 'fight')) { stuck = { x: +hh.x.toFixed(1), y: +hh.y.toFixed(1), st: hh.st }; break; }
  }
  key({}); Object.assign(R, { climb, hang, heartsLost: lost, deaths, stuck, lever: !!(L.lever && L.lever.pulled), tFoot: +t.toFixed(1), arenaDone: L.arena ? L.arena.state === 'done' : null, avalDone: L.aval ? L.aval.done || !!(L.lever && L.lever.pulled) : null });
  // 3) back to car + drive on
  let u = 0; while (u < 12 && A.phase !== 'drive') { window.__step(1); u += 1 / 60; }
  R.reboard = A.phase === 'drive'; R.tReboard = +u.toFixed(1); R.noCrashCleared = !G.noCrash; R.ctrlFree = !G.ctrlOverride;
  const x0 = G.ph.chassis.getPosition().x; G.input.kGas = true; G.updInput(); for (let i = 0; i < 180; i++) { G.fuel = 1; window.__step(1); } G.input.kGas = false; G.updInput();
  R.droveOn = +(G.ph.chassis.getPosition().x - x0).toFixed(1); R.deadAfter = G.dead; R.segNow = A.seg; return R; }"""
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 844, 'height': 390}).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(800); pg.evaluate(FAST)
    for m in ['polonyna', 'village', 'winter', 'quarry', 'moon']:
        for seg in [1, 2, 3]:
            try: r = pg.evaluate(RUN, [m, seg])
            except Exception as e: r = {'m': m, 'seg': seg, 'exc': str(e)[:200]}
            print(json.dumps(r, ensure_ascii=False), flush=True)
    print('errors', errs[:5]); br.close()
