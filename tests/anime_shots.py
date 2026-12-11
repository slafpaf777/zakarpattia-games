"""Anime-restyle screenshots: screens/anime_station.png, anime_village.png, anime_caught.png (+ anime_speed / anime_menu_face)."""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
SUF = '' if ENGINE == 'chromium' else '_' + ENGINE
OUT = '/workspace/zakarpattia-runner/screens/'
errors = []
def wait_state(pg, st, t=15):
    for _ in range(int(t / 0.2)):
        time.sleep(0.2)
        if pg.evaluate('window.__game && __game.state') == st: return True
    return False
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**p.devices['iPhone 13'])
    def page(q):
        pg = ctx.new_page()
        pg.on('console', lambda m: errors.append(f'[{q}] {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errors.append(f'[{q}] pageerror: {e}'))
        pg.goto(BASE + q); time.sleep(1.5); return pg
    # station
    pg = page('?god&nointro&ts=0.02'); pg.evaluate("document.getElementById('btn-play').click()"); wait_state(pg, 'run')
    pg.evaluate("""const g=__game; g.stumbleT=0; g.chaserGap=15; g._spawnObstacle('barrier',0,-9); g._spawnObstacle('boom',1,-15); g._spawnObstacle('train',2,-16);
      g._spawnObstacle('luggage',0,-26); g._coinLine(1,-3,5); g._spawnPickup(); g.pickups[0].obj.position.set(-2.3,1.2,-18);""")
    time.sleep(2); pg.screenshot(path=OUT + f'anime_station{SUF}.png')
    pg.evaluate("__game.runT=400"); time.sleep(1.5); pg.screenshot(path=OUT + f'anime_speed{SUF}.png'); pg.close()
    # village
    pg = page('?god&nointro&d=3000&ts=0.02'); pg.evaluate("document.getElementById('btn-play').click()"); wait_state(pg, 'run')
    pg.evaluate("""const g=__game; g._spawnBabusia(); const ev=g.events[0]; ev.obj.position.z=-11; ev.stage=1; g._pour(ev);
      g.ui.bubble('Куди поспішаєш?!', ev.obj, 60000); g.obstacles.at(-1).obj.userData.t=0.35;
      g._spawnObstacle('hay',0,-20); g._spawnObstacle('laundry',1,-28); g._spawnObstacle('cart',0,-42); g._coinLine(0,-4,5);""")
    time.sleep(2); pg.screenshot(path=OUT + f'anime_village{SUF}.png'); pg.close()
    # caught cut-scene (side view)
    pg = page('?nointro'); pg.evaluate("document.getElementById('btn-play').click()"); wait_state(pg, 'run')
    pg.evaluate("__game._caught('crash')")
    for _ in range(100):
        time.sleep(0.1)
        if pg.evaluate('__game.caughtT') > 1.45: break
    pg.screenshot(path=OUT + f'anime_caught{SUF}.png'); pg.close()
    # menu (front view of the hero's anime face)
    pg = page(''); pg.evaluate("document.getElementById('menu').classList.add('hidden')"); time.sleep(1.5)
    pg.screenshot(path=OUT + f'anime_menu_face{SUF}.png'); pg.close()
    br.close()
print('\n'.join(errors) or 'NO JS ERRORS')
