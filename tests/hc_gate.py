"""Adventure gate arrival stress test: all maps x vehicles, fully upgraded, several approach speeds. Counts flips/deaths during arrive."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
RUNS = int(sys.argv[2]) if len(sys.argv) > 2 else 3
SAVE = {"coins": 0, "owned": {"jeep": True, "viz": True, "tractor": True, "moto": True}, "maps": {"moon": True},
        "up": {v: {"engine": 10, "suspension": 10, "tires": 10, "fuel": 10} for v in ["jeep", "viz", "tractor", "moto"]}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": True, "total": 0}
FAST = """() => { const G = __hc; if (!G._f) { G._f = G.frame.bind(G); G.frame = () => {}; window.__T = performance.now(); }
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; G._f(window.__T); } }; }"""
RUN = """([m, v, pre]) => { const G = __hc; HC.save.map = m; HC.save.veh = v; G.start(m, v, 'adv'); G.input.kGas = true; G.updInput();
  const A = () => G.adv; let maxRel = 0, maxAng = 0, maxSpd = 0, phases = [], died = null, arrV = null, minAv = 0, t = 0;
  // drive `pre` seconds with a simple air-control bot so the car arrives fast but upright
  const bot = () => { const ch = G.ph.chassis, a = ch.getAngle(), sl = Math.atan(G.terrain.slope(ch.getPosition().x + 1)); const air = !G.ph.wheels.some(w => w.ground);
    G.input.kGas = air ? a - sl < -0.2 : a - sl < 0.55; G.input.kBrake = air && a - sl > 0.2; G.updInput(); };
  for (let i = 0; i < pre * 60 && !G.dead; i++) { bot(); window.__step(1); }
  if (G.dead) return { m, v, skip: 'died_before_gate', why: G.deadReason };
  G.fuel = 1; A().debugGate();
  for (let i = 0; i < 60 * 60; i++) {
    bot(); window.__step(1); t += 1 / 60;
    const ph = A() ? A().phase : 'none'; if (phases[phases.length - 1] !== ph) { phases.push(ph); if (ph === 'arrive') arrV = G.ph.chassis.getLinearVelocity().x; }
    if (ph === 'arrive' || ph === 'exit') { const ch = G.ph.chassis, rel = ch.getAngle() - Math.atan(G.terrain.slope(ch.getPosition().x)); maxRel = Math.max(maxRel, Math.abs(rel)); maxAng = Math.max(maxAng, Math.abs(ch.getAngle())); maxSpd = Math.max(maxSpd, Math.abs(ch.getLinearVelocity().x)); }
    if (G.dead) { died = G.deadKind + ': ' + G.deadReason; break; }
    if (ph === 'foot') break;
  }
  G.input.kGas = false; G.input.kBrake = false; G.updInput();
  return { m, v, arrV: arrV && +arrV.toFixed(1), maxRel: +maxRel.toFixed(2), maxAng: +maxAng.toFixed(2), phases, died, t: +t.toFixed(1) };
}"""
out = []
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_context(viewport={'width': 844, 'height': 390}).new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(800)
    pg.evaluate(FAST)
    for m in ['polonyna', 'village', 'winter', 'quarry', 'moon']:
        for v in ['jeep', 'viz', 'tractor', 'moto']:
            for k in range(RUNS):
                r = pg.evaluate(RUN, [m, v, 5 + k * 4]); out.append(r)
                print(json.dumps(r, ensure_ascii=False), flush=True)
    br.close()
ok = [r for r in out if not r.get('skip')]
flips = [r for r in ok if r['died'] or r['maxAng'] > 1.2]  # absolute tilt > ~70° or any death = flip
print('RUNS', len(out), 'tested', len(ok), 'skipped', len(out) - len(ok), 'FLIPS/DEATHS', len(flips), 'reached_foot', sum(1 for r in ok if 'foot' in r['phases']), 'maxRel', max(r['maxRel'] for r in ok), 'max_arrive_speed', max((r['arrV'] or 0) for r in ok))
print('JS errors:', errs[:5])
