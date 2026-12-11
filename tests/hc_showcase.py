"""Autopilot showcase: drives with a simple in-page autopilot and screenshots key moments."""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812') + '/hillclimb/'
ENG = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
MAP = sys.argv[3] if len(sys.argv) > 3 else 'polonyna'
VEH = sys.argv[4] if len(sys.argv) > 4 else 'jeep'
OUT = '/workspace/zakarpattia-runner/screens/'
AUTO = """window.__ap=setInterval(()=>{const h=__hc;if(h.state!=='play')return;const a=h.ph.chassis.getAngle();let g=true,b=false;
 if(a>0.55){g=false;b=!h.ph.grounded||a>0.8;} if(a<-0.6&&!h.ph.grounded)g=true; h.input.gas=g;h.input.brake=b;},30);"""
errs = []
with sync_playwright() as p:
    br = getattr(p, ENG).launch(); ctx = br.new_context(**p.devices['iPhone 13 landscape']); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.evaluate("localStorage.clear()"); pg.goto(BASE + f'?map={MAP}&veh={VEH}'); time.sleep(2)
    pg.evaluate("HC.save.owned.tractor=true;HC.save.owned.moto=true;HC.persist()")
    pg.tap('#btn-start'); pg.evaluate(AUTO)
    shots = {'sign': False, 'fuel': False, 'air': False}
    t0 = time.time(); last = None
    while time.time() - t0 < 60:
        time.sleep(0.1)
        s = pg.evaluate("({st:__hc.state,d:__hc.dist,air:__hc.airT,fuel:__hc.fuel,x:__hc.ph.chassis.getPosition().x,y:__hc.ph.chassis.getPosition().y,coins:__hc.runCoins,bonus:__hc.bonus})")
        last = s
        if s['st'] != 'play': break
        if not shots['sign'] and 95 < s['d'] < 100: pg.screenshot(path=OUT + f'hc_show_sign_{MAP}.png'); shots['sign'] = True
        if not shots['air'] and s['air'] > 0.5: pg.screenshot(path=OUT + f'hc_show_air_{MAP}.png'); shots['air'] = True
        if not shots['fuel'] and pg.evaluate("__hc.terrain.fuels.some(f=>!f.got&&f.x-__hc.ph.chassis.getPosition().x<9&&f.x-__hc.ph.chassis.getPosition().x>3)"): pg.screenshot(path=OUT + f'hc_show_fuel_{MAP}.png'); shots['fuel'] = True
    pg.screenshot(path=OUT + f'hc_show_end_{MAP}.png')
    print(json.dumps({'last': last, 'shots': shots, 'errors': errs, 'time': round(time.time() - t0, 1)}, ensure_ascii=False))
    br.close()
