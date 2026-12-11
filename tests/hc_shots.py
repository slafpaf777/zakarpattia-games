"""Screenshots: cliffs (Кар'єр drop), Moon flight with the live air-coin counter, foot boss fights (Мольфар + meteors)."""
import sys
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
OUT = '/workspace/zakarpattia-runner/screens/'
SAVE = {"coins": 4200, "owned": {"jeep": True, "viz": True, "tractor": True, "moto": True}, "maps": {"moon": True}, "up": {"jeep": {"engine": 4, "suspension": 4, "tires": 4, "fuel": 4}}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": True, "total": 3000}
FAST = """() => { const G = __hc; if (!G._f) { G._f = G.frame.bind(G); G.frame = () => {}; window.__T = performance.now(); }
  window.__step = (n) => { for (let i = 0; i < n; i++) { window.__T += 1000 / 60; G._f(window.__T); } };
  window.__tp = (x, vx) => { const G = __hc, T = G.terrain, pl = planck, ch = G.ph.chassis, p = ch.getPosition(), dx = x - p.x, dy = T.hs(x) + 1.15 - p.y;
    T.ensure(x + 200); G.ph.streamTo(x); for (const b of [ch, ...G.ph.wheels.map(w => w.b)]) { const q = b.getPosition(); b.setPosition(pl.Vec2(q.x + dx, q.y + dy)); b.setLinearVelocity(pl.Vec2(vx, 0)); b.setAngularVelocity(0); } ch.setAngle(Math.atan(T.slope(x)));
    for (const w of G.ph.wheels) w.b.setAngularVelocity(-vx / w.r); G.startX -= 0; G.snap(); G.prev = G.cur; G.cam.x = x + 3; G.cam.y = T.hs(x) + 1; };
  window.__bot = () => { const G = __hc, ch = G.ph.chassis, a = ch.getAngle(), sl = Math.atan(G.terrain.slope(ch.getPosition().x + 1)), air = !G.ph.wheels.some(w => w.ground);
    G.input.kGas = air ? a - sl < -0.15 : a - sl < 0.5; G.input.kBrake = air && a - sl > 0.15; G.updInput(); }; }"""
def start(pg, m, mode, veh='jeep'):
    pg.evaluate("([m, v, mode]) => { HC.save.map = m; HC.save.veh = v; HC.ui.startRun(mode); }", [m, veh, mode]); pg.wait_for_timeout(200); pg.evaluate(FAST)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(**p.devices['iPhone 13 landscape']); pg = ctx.new_page()
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(1200)
    # --- cliffs: find a drop on Кар'єр and drive off it
    start(pg, 'quarry', 'classic')
    info = pg.evaluate("""() => { const T = __hc.terrain; for (let i = 3; i < 80; i++) { const f = T.feat(i); if (f && f.kind === 'drop' && f.D > 2) return f; } return null; }""")
    print('drop', info)
    pg.evaluate("c => { window.__tp(c - 22, 9); window.__step(1); }", info['c'])
    for i in range(400):
        st = pg.evaluate("c => { window.__bot(); window.__step(1); const x = __hc.ph.chassis.getPosition().x; return x; }", info['c'])
        if st > info['c'] + 0.6: break
    pg.evaluate("window.__step(3)"); pg.screenshot(path=OUT + 'adv_cliffs.png')
    # --- ledges on Зимові Карпати too
    start(pg, 'winter', 'classic')
    f2 = pg.evaluate("""() => { const T = __hc.terrain; for (let i = 3; i < 80; i++) { const f = T.feat(i); if (f && f.kind === 'drop') return f; } return null; }""")
    if f2:
        pg.evaluate("c => { window.__tp(c - 7, 2); window.__step(1); }", f2['c']); pg.evaluate("window.__step(20)"); pg.screenshot(path=OUT + 'adv_cliffs_winter.png')
    # --- Moon: ramp flight with the live counter
    start(pg, 'moon', 'classic')
    rp = pg.evaluate("""() => { const T = __hc.terrain; for (let i = 2; i < 80; i++) { const f = T.feat(i); if (f && f.kind === 'ramp' && f.H > 3.5) return f; } return null; }""")
    print('ramp', rp)
    pg.evaluate("c => { window.__tp(c - 14, 13); window.__step(1); }", rp['c'])
    best = 0
    for i in range(900):
        a = pg.evaluate("() => { window.__bot(); window.__step(1); return __hc.airT; }")
        if a > 1.9: break
    pg.screenshot(path=OUT + 'adv_moon.png')
    print('moon airT', pg.evaluate("[__hc.airT, __hc.airPend, __hc.dead]"))
    for i in range(900):
        a = pg.evaluate("() => { window.__bot(); window.__step(1); return [__hc.airT, __hc.bonus, __hc.dead]; }")
        if a[0] == 0: break
    pg.evaluate("window.__step(30)"); print('after landing bonus', pg.evaluate("[__hc.bonus, __hc.airCoins, __hc.dead, Math.round(__hc.maxAir*10)/10]"))
    # --- Мольфар boss mid-fight
    start(pg, 'polonyna', 'adv')
    pg.evaluate("() => { const A = __hc.adv; A.bossHit = () => {}; A.seg = 2; A.debugFoot(); window.__step(70); A.debugTo('arena'); A.F.hero.x = A.F.L.arena.x0 + 8; window.__step(2); }")
    for i in range(900):
        ok = pg.evaluate("() => { window.__step(1); const ar = __hc.adv.F.L.arena; return ar.state === 'fight' && ar.t > 7 && ar.strikes.some(s => s.t > 0.8 && s.t < 1.2); }")
        if ok: break
    pg.screenshot(path=OUT + 'adv_boss.png')
    # --- Moon meteor boss
    start(pg, 'moon', 'adv')
    pg.evaluate("() => { const A = __hc.adv; A.bossHit = () => {}; A.seg = 2; A.debugFoot(); window.__step(70); A.debugTo('arena'); A.F.hero.x = A.F.L.arena.x0 + 8; window.__step(2); }")
    for i in range(900):
        ok = pg.evaluate("() => { window.__step(1); const ar = __hc.adv.F.L.arena; return ar.state === 'fight' && ar.t > 3 && ar.strikes.some(s => s.t > 0.6 && s.t < 1.0); }")
        if ok: break
    pg.screenshot(path=OUT + 'adv_boss_moon.png')
    # --- map sheet with the Moon card
    pg.evaluate("() => { HC.ui.toMenu && HC.ui.toMenu(); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { localStorage.setItem('zhc_save_v2', JSON.stringify(Object.assign({}, HC.save, { maps: {}, total: 800, coins: 900 }))); }"); pg.goto(BASE); pg.wait_for_timeout(1000)
    pg.tap('#tile-map'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('#sheet-body').scrollLeft = 99999; document.querySelector('#sheet-body').scrollTop = 99999"); pg.wait_for_timeout(300)
    pg.screenshot(path=OUT + 'adv_maps.png')
    br.close()
print('JS errors:', errs[:5])
