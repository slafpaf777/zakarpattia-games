"""v4 visual review shots: screens/v4_station.png, v4_village.png, v4_tunnel.png (+_portal), v4_caught.png, v4_hero_closeup.png (+v4_hero_run, v4_menu)."""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 and sys.argv[3] != 'all' else None
Q = sys.argv[4] if len(sys.argv) > 4 else 'high'
SUF = '' if ENGINE == 'chromium' else '_' + ENGINE
OUT = '/workspace/zakarpattia-runner/screens/'
errors = []
def wait_state(pg, st, t=40):
    for _ in range(int(t / 0.2)):
        time.sleep(0.2)
        if pg.evaluate('window.__game && __game.state') == st: return True
    return False
def want(n): return ONLY is None or n in ONLY
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**p.devices['iPhone 13']); ctx.set_default_timeout(180000)
    def page(q):
        pg = ctx.new_page()
        pg.on('console', lambda m: errors.append(f'[{q}] {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errors.append(f'[{q}] pageerror: {e}'))
        pg.goto(BASE + q + ('&' if '?' in q else '?') + 'q=' + Q); wait_state(pg, 'menu', 60); time.sleep(1.0); return pg
    def play(pg): pg.evaluate("document.getElementById('btn-play').click()"); wait_state(pg, 'run')
    if want('station'):
        pg = page('?god&nointro&ts=0.02'); play(pg)
        pg.evaluate("""const g=__game; g.stumbleT=0; g.chaserGap=15; g._spawnObstacle('barrier',0,-10); g._spawnObstacle('boom',1,-17); g._spawnObstacle('train',2,-18);
          g._spawnObstacle('luggage',0,-30); g._coinLine(1,-4,5); g._spawnPickup(); g.pickups[0].obj.position.set(-2.3,1.2,-20);""")
        time.sleep(2.5); pg.screenshot(path=OUT + f'v4_station{SUF}.png')
        pg.evaluate("__game.stumbleT=4; __game.chaserGap=1.9"); time.sleep(2.5); pg.screenshot(path=OUT + f'v4_chase{SUF}.png'); pg.close()
    if want('village'):
        pg = page('?god&nointro&d=3000&ts=0.02'); play(pg)
        pg.evaluate("""const g=__game; g._spawnBabusia(); const ev=g.events[0]; ev.obj.position.z=-12; ev.stage=1; g._pour(ev); ev.stage=2;
          g.ui.bubble('Куди поспішаєш?!', ev.obj, 60000); g.obstacles.at(-1).obj.userData.t=0.35; ev.obj.userData.dog.play('Attack');
          g._spawnObstacle('hay',0,-22); g._spawnObstacle('laundry',1,-30); g._spawnObstacle('cart',0,-44); g._coinLine(0,-5,5);""")
        time.sleep(3); pg.screenshot(path=OUT + f'v4_village{SUF}.png'); pg.close()
    if want('polonyna'):
        pg = page('?god&nointro&d=6100&ts=0.02'); play(pg)
        pg.evaluate("""const g=__game; g._spawnObstacle('log',0,-14); g._spawnObstacle('trunk',2,-22); g._spawnObstacle('stog',1,-34); g.mountPig();""")
        time.sleep(3); pg.screenshot(path=OUT + f'v4_polonyna{SUF}.png'); pg.close()
    if want('tunnel'):
        pg = page('?god&nointro&d=4935&ts=0.03'); play(pg)
        time.sleep(2.5); pg.screenshot(path=OUT + f'v4_tunnel_portal{SUF}.png')
        pg.evaluate("__game.world.update(0, 0)")
        pg.evaluate("""const g=__game, T=g.world.tunnel; const dz=(30 - T.z0); g.world.update(0.016, dz); for (const l of [g.obstacles,g.coins,g.pickups,g.events]) for (const it of l) it.obj.position.z += dz; g.dist += dz;
          g._spawnObstacle('barrier',1,-14); g._spawnObstacle('train',0,-22); g._coinLine(2,-4,6); g.darkK=1;""")
        time.sleep(3); pg.screenshot(path=OUT + f'v4_tunnel{SUF}.png'); pg.close()
    if want('caught'):
        pg = page('?nointro'); play(pg)
        pg.evaluate("__game._caught('crash')")
        for _ in range(200):
            time.sleep(0.1)
            if pg.evaluate('__game.caughtT') > 1.5: break
        pg.screenshot(path=OUT + f'v4_caught{SUF}.png'); pg.close()
    if want('hero'):
        pg = page('')
        pg.screenshot(path=OUT + f'v4_menu{SUF}.png')
        pg.evaluate("document.getElementById('menu').classList.add('hidden'); const g=__game; g.state='over'; const c=g.world.camera; c.position.set(1.1,1.45,2.0); c.lookAt(0,1.05,0);")
        time.sleep(1.5); pg.screenshot(path=OUT + f'v4_hero_closeup{SUF}.png'); pg.close()
        pg = page('?god&nointro&ts=0.25'); play(pg)
        pg.evaluate("const g=__game; g.chaserGap=15; g.stumbleT=0; g._camera=function(){ const c=this.world.camera; c.position.set(this.x+3.2,1.5,1.6); c.lookAt(this.x,1.0,-0.3); }; 0;")
        time.sleep(2.0); pg.screenshot(path=OUT + f'v4_hero_run{SUF}.png'); pg.close()
    br.close()
print('\n'.join(errors) or 'NO JS ERRORS')
