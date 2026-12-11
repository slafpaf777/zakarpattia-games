"""v6 shots: loading bar, menu, pit approaching / under hero / passed (no brown blob), hero outfit in game.
usage: v6_pit.py <url> [engine]"""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
SUF = '' if ENGINE == 'chromium' else '_' + ENGINE
OUT = '/workspace/zakarpattia-runner/screens/v6_'
errs = []
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**p.devices['iPhone 13']); ctx.set_default_timeout(180000)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(BASE + '?god&nointro&ts=0.03', wait_until='commit')
    shot = False; pcts = []
    for _ in range(900):
        time.sleep(0.2)
        try:
            v = pg.evaluate("(()=>{const l=document.getElementById('load-pct'); return [window.__game&&__game.state, l&&l.textContent]})()")
        except Exception: continue
        if v[1] and (not pcts or pcts[-1] != v[1]): pcts.append(v[1])
        if not shot and v[1] and v[1] not in ('0%',) and v[0] is None:
            pg.screenshot(path=OUT + 'loading' + SUF + '.png'); shot = True
        if v[0] == 'menu': break
    print('loading %:', ' '.join(pcts))
    time.sleep(1); pg.screenshot(path=OUT + 'menu' + SUF + '.png')
    pg.evaluate("document.getElementById('btn-play').click()")
    for _ in range(300):
        time.sleep(0.3)
        if pg.evaluate('__game.state') == 'run': break
    time.sleep(1)
    pg.evaluate("""(()=>{const g=__game; g.chaserGap=9; for(const o of g.obstacles) o.obj.visible=false;
      window.__pit=g._spawnObstacle('pit', g.lane, -14); })()""")
    for name, z in [('pit_ahead', -14), ('pit_close', -5), ('pit_under', -0.5), ('pit_passed', 2.5), ('pit_passed2', 5)]:
        pg.evaluate(f"__pit.obj.position.z={z}; __game.hero.root.position.y={1.2 if 'under' in name else 0};")
        time.sleep(1.2); pg.screenshot(path=OUT + name + SUF + '.png')
        print(name, 'visible=', pg.evaluate('__pit.obj.visible'))
    br.close()
print('ERRORS:', errs or 'none')
