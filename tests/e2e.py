"""End-to-end over the public URL: nickname -> play (no debug flags) -> get caught -> score submitted -> leaderboard."""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; NICK = sys.argv[2] if len(sys.argv) > 2 else '_e2e_'
OUT = '/workspace/zakarpattia-runner/screens/'
errs = []
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = br.new_context(**p.devices['iPhone 13']); ctx.set_default_timeout(120000); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(BASE); time.sleep(2)
    pg.fill('#nick', NICK); pg.tap('#btn-play')
    t0 = time.time()
    while time.time() - t0 < 1200:  # swiftshader runs the v4 renderer at ~2-3 fps, game time crawls
        time.sleep(1); st = pg.evaluate('__game.state')
        if st == 'over': break
    time.sleep(2.5)
    print('state', st, 'dist', pg.evaluate('Math.floor(__game.dist)'), 'msg:', pg.inner_text('#over-msg'))
    pg.screenshot(path=OUT + 'e2e_over.png')
    pg.tap('#btn-over-board'); time.sleep(2); pg.screenshot(path=OUT + 'e2e_board.png')
    print('board:', pg.inner_text('#board-rows')[:200])
    br.close()
print('errors:', errs or 'none')
