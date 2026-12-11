"""Headless smoke test: load the game in iPhone emulation, collect JS errors, take screenshots.
Usage: python tests/shots.py [base_url] [chromium|webkit]"""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
OUT = '/workspace/zakarpattia-runner/screens/'
errors = []
with sync_playwright() as p:
    dev = p.devices['iPhone 13']
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**dev)
    def page_for(q):
        pg = ctx.new_page()
        pg.on('console', lambda m: errors.append(f'[{q}] console.{m.type}: {m.text}') if m.type in ('error', 'warning') and 'AudioContext' not in m.text and 'Telegram.WebApp' not in m.text else None)
        pg.on('pageerror', lambda e: errors.append(f'[{q}] pageerror: {e}'))
        pg.goto(BASE + q, wait_until='load'); return pg
    pg = page_for('')
    time.sleep(2.5); pg.screenshot(path=OUT + f'menu_{ENGINE}.png'); pg.close()
    # station gameplay (autopilot + god so it keeps running)
    pg2 = page_for('?auto&god&ts=2')
    time.sleep(1.2); pg2.screenshot(path=OUT + f'intro_{ENGINE}.png')
    time.sleep(6); pg2.screenshot(path=OUT + f'station_{ENGINE}.png')
    st = pg2.evaluate('({d: __game.dist, s: __game.speed, st: __game.state, obs: __game.obstacles.length})'); print('station state', st)
    pg2.close()
    # village (start at 3 km)
    pg3 = page_for('?auto&god&d=3000&nointro&ts=2')
    time.sleep(7); pg3.screenshot(path=OUT + f'village_{ENGINE}.png')
    time.sleep(3); pg3.screenshot(path=OUT + f'village2_{ENGINE}.png')
    pg3.close()
    pg4 = page_for('?auto&god&d=6000&nointro&ts=2')
    time.sleep(6); pg4.screenshot(path=OUT + f'polonyna_{ENGINE}.png'); pg4.close()
    # caught cutscene: autoplay without god -> wait until caught
    pg5 = page_for('?nointro&auto&ts=3')
    pg5.evaluate('setTimeout(()=>{__game.input("left"); __game.input("left");},1500)')
    for i in range(40):
        time.sleep(0.25)
        if pg5.evaluate('__game.state') == 'caught': break
    time.sleep(1.6); pg5.screenshot(path=OUT + f'caught_{ENGINE}.png')
    time.sleep(6); pg5.screenshot(path=OUT + f'over_{ENGINE}.png')
    br.close()
print('\n'.join(errors) or 'NO JS ERRORS')
