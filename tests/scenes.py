"""Staged gameplay screenshots (obstacles, babusia, pig, eagle, fog) via the window.__game debug handle."""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
OUT = '/workspace/zakarpattia-runner/screens/'
errors = []
SCENES = {
  'station_obstacles': ('?god&nointro&ts=0.02', """
    const g=__game; g._spawnObstacle('barrier',0,-9); g._spawnObstacle('boom',1,-16); g._spawnObstacle('train',2,-18);
    g._spawnObstacle('luggage',1,-30); g._coinLine(1,-3,5); g._spawnPickup(); g.pickups[0].obj.position.set(-2.3,1.2,-20); """),
  'village_babusia_pig': ('?god&nointro&d=3000&ts=0.02', """
    const g=__game; g._spawnBabusia(); const ev=g.events[0]; ev.obj.position.z=-12; ev.stage=1; g._pour(ev);
    g.ui.bubble('Куди поспішаєш?!', ev.obj, 60000); g.obstacles.at(-1).obj.userData.t=0.35;
    g._spawnObstacle('hay',0,-22); g._spawnObstacle('laundry',1,-30); g._spawnObstacle('cart',0,-45); g._spawnObstacle('fence',2,-38);
    window.localStorage.setItem('zr_pigs','1'); g.lane=0; g.x=-2.3; g.mountPig(); """),
  'polonyna_eagle': ('?god&nointro&d=6000&ts=0.05', """
    const g=__game; g._spawnObstacle('log',1,-10); g._spawnObstacle('trunk',0,-16); g._spawnObstacle('stog',2,-20); g._coinLine(1,-8,6,false,5.6);
    g.eagleT=5; g.eagle.visible=true; """),
  'village_fog_jump': ('?god&nointro&d=3100&ts=0.05', """
    const g=__game; g._spawnObstacle('hay',1,-6); g._spawnObstacle('fence',0,-20); g._coinLine(1,-2,5,true); g.fogT=6; g.aura.visible=true; g.input('up'); """),
}
with sync_playwright() as p:
    dev = p.devices['iPhone 13']
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**dev)
    for name, (q, js) in SCENES.items():
        pg = ctx.new_page()
        pg.on('console', lambda m, q=q: errors.append(f'[{q}] {m.type}: {m.text}') if m.type == 'error' else None)
        pg.on('pageerror', lambda e, q=q: errors.append(f'[{q}] pageerror: {e}'))
        pg.goto(BASE + q); time.sleep(1.5)
        pg.evaluate("document.getElementById('btn-play').click()")
        for i in range(60):
            time.sleep(0.2)
            if pg.evaluate('window.__game && __game.state') == 'run': break
        pg.evaluate(js); time.sleep(2.0 if 'fog' not in name else 0.6)
        pg.screenshot(path=OUT + f'{name}_{ENGINE}.png'); pg.close()
    br.close()
print('\n'.join(errors) or 'NO JS ERRORS')
