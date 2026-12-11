"""Regular enemies: walk into each enemy on purpose (must cost exactly one heart, knockback, no respawn, no double hit);
jump over/stomp the ram during its telegraph; respawn point must be ≥ 4 m from any enemy."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
SAVE = {"coins": 0, "owned": {"jeep": True, "viz": True}, "maps": {"moon": True}, "up": {}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": True, "total": 0}
FAST = """() => { const G = __hc; if (!G._f) { G._f = G.frame.bind(G); G.frame = () => {}; window.__T = performance.now(); }
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; G._f(window.__T); } }; }"""
WALK = """([m, mode]) => { const G = __hc; G.start(m, 'jeep', 'adv'); const A = G.adv; A.debugFoot(); window.__step(70);
  const F = A.F, key = (k) => { Object.assign(G.input, { kL: false, kR: false, kJ: false, kU: false, kD: false }, k); G.updInput(); };
  const p = A.debugTo('enemy'); const e = F.L.enemies.find(e => e.alive && e.x0 - 2.5 === p.x) || F.L.enemies.find(e => e.alive);
  const h0 = A.hearts; let deadSeen = false, modes = new Set(), minInvHit = 99, lastH = h0, hitTimes = [], t = 0, stomped = false, jumped = false;
  let phase = 'go';
  for (let i = 0; i < 60 * 6; i++) {
    const h = F.hero; let k = {};
    if (mode === 'walk') { if (phase === 'go') k.kR = true; }  // walk straight into it once, then stand still
    else { // wait 4 m away for the telegraph, jump the charge
      if (phase === 'go' && e.x - h.x > 4.2) k.kR = true;
      if (e.mode === 'charge' && Math.abs(e.x - h.x) < 1.7 && h.ground && !jumped) { k.kJ = true; jumped = true; }
      if (jumped && !h.ground) k.kJ = true;
    }
    key(k); window.__step(1); t += 1 / 60;
    modes.add(e.mode); if (h.st === 'dead') deadSeen = true; if (!e.alive) stomped = true;
    if (A.hearts < lastH) { hitTimes.push(+t.toFixed(2)); lastH = A.hearts; phase = 'stop'; }
    if (G.dead) break;
  }
  key({});
  const gaps = hitTimes.slice(1).map((x, i) => +(x - hitTimes[i]).toFixed(2));
  return { m, kind: e.kind, mode, jumped, heroAfter: +(F.hero.x - e.x).toFixed(1), heartsLost: h0 - A.hearts, hitTimes, minGapBetweenHits: gaps.length ? Math.min(...gaps) : null, respawned: deadSeen, ramModes: [...modes], stomped, gameOver: G.dead, hitbox: [e.w, e.h] };
}"""
RESP = """([m]) => { const G = __hc; G.start(m, 'jeep', 'adv'); const A = G.adv; A.debugFoot(); window.__step(70);
  const F = A.F; let worst = 99;
  for (const c of F.L.cps) { F.cp = c; F.hero.inv = 0; A.respawn(); window.__step(1);
    for (const e of F.L.enemies) if (e.alive && Math.abs(e.y - c.y) < 3) worst = Math.min(worst, Math.abs(e.x - c.x)); }
  return { m, minEnemyDistAtRespawn: +worst.toFixed(2), inv: +F.hero.inv.toFixed(2) };
}"""
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 844, 'height': 390}).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(800); pg.evaluate(FAST)
    for m in ['polonyna', 'village', 'winter', 'quarry']:
        print(json.dumps(pg.evaluate(WALK, [m, 'walk']), ensure_ascii=False))
    print(json.dumps(pg.evaluate(WALK, ['polonyna', 'jump']), ensure_ascii=False))
    for m in ['polonyna', 'village', 'winter', 'quarry']:
        print(json.dumps(pg.evaluate(RESP, [m]), ensure_ascii=False))
    # screenshot of the ram telegraph
    pg.evaluate("""() => { const G = __hc; G.start('polonyna', 'jeep', 'adv'); G.adv.debugFoot(); window.__step(70); G.adv.debugTo('enemy');
      const F = G.adv.F; Object.assign(G.input, { kR: true }); G.updInput(); for (let i = 0; i < 300; i++) { window.__step(1); if (F.L.enemies.some(e => e.mode === 'paw')) break; } Object.assign(G.input, { kR: false }); G.updInput(); window.__step(8); }""")
    pg.screenshot(path='/workspace/zakarpattia-runner/screens/adv_ram_telegraph.png')
    br.close()
print('JS errors:', errs[:5])
