"""Закарпатський Hill Climb: iPhone landscape emulation in Chromium + WebKit; drive tests + screenshots."""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812') + '/hillclimb/'
ENGINES = sys.argv[2].split(',') if len(sys.argv) > 2 else ['chromium', 'webkit']
OUT = '/workspace/zakarpattia-runner/screens/'
STATE = 'JSON.stringify({st:__hc.state,x:+__hc.ph.chassis.getPosition().x.toFixed(2),y:+__hc.ph.chassis.getPosition().y.toFixed(2),a:+__hc.ph.chassis.getAngle().toFixed(2),v:+__hc.speed.toFixed(2),fuel:+__hc.fuel.toFixed(3),dist:Math.floor(__hc.dist),coins:__hc.runCoins,dead:__hc.dead,air:+__hc.airT.toFixed(2),fps:__fps})'
FPS = "window.__fps=0;(function(){let n=0,t0=performance.now();function f(t){n++;if(t-t0>1000){window.__fps=Math.round(n*1000/(t-t0));n=0;t0=t;}requestAnimationFrame(f);}requestAnimationFrame(f);})();"
report = {}
with sync_playwright() as p:
    for eng in ENGINES:
        errs = []
        br = getattr(p, eng).launch()
        dev = dict(p.devices['iPhone 13 landscape'])
        if eng == 'webkit': pass
        ctx = br.new_context(**dev); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        sfx = '_' + eng if eng != 'chromium' else ''
        pg.goto(BASE + '?map=polonyna&veh=jeep'); pg.evaluate("localStorage.clear()"); pg.goto(BASE + '?map=polonyna&veh=jeep'); time.sleep(2.5)
        pg.evaluate(FPS)
        pg.screenshot(path=OUT + f'hc_menu{sfx}.png')
        pg.tap('#tile-veh'); time.sleep(0.6); pg.screenshot(path=OUT + f'hc_vehicles{sfx}.png')
        pg.tap('#sheet-close'); pg.tap('#tile-map'); time.sleep(0.8); pg.screenshot(path=OUT + f'hc_maps{sfx}.png')
        pg.tap('#sheet-close'); pg.evaluate("HC.save.coins=5000;HC.persist()"); pg.tap('#tile-tune'); time.sleep(0.4)
        pg.locator('.card.up').nth(0).tap(); time.sleep(0.3); pg.screenshot(path=OUT + f'hc_garage{sfx}.png')
        pg.tap('#sheet-close')
        # ---- drive polonyna holding gas via a real touch on the right half
        pg.tap('#btn-start'); time.sleep(0.5)
        log = []
        pg.evaluate("__hc.input.kGas=true;__hc.input.gas=true")
        for i in range(24):
            time.sleep(0.5); s = json.loads(pg.evaluate(STATE)); log.append(s)
            if i == 9: pg.screenshot(path=OUT + f'hc_polonyna{sfx}.png')
            if s['st'] != 'play': break
        pg.screenshot(path=OUT + f'hc_polonyna2{sfx}.png')
        pg.evaluate("__hc.input.kGas=false;__hc.input.gas=false")
        r = {'drive': log[::3] + [log[-1]]}
        # ---- force a crash: flip the car upside down above the ground
        r['natural_end'] = json.loads(pg.evaluate(STATE))
        if pg.evaluate("__hc.state") != 'play':
            pg.screenshot(path=OUT + f'hc_result_natural{sfx}.png')
            pg.evaluate("document.getElementById('result').classList.add('hidden');HC.ui.startRun();__hc.input.kGas=true;__hc.input.gas=true"); time.sleep(2.5)
            pg.evaluate("__hc.input.kGas=false;__hc.input.gas=false")
        if pg.evaluate("__hc.state") == 'play':
            pg.evaluate("""(()=>{const ph=__hc.ph,c=ph.chassis,p=c.getPosition(),A=Math.PI*0.97,cx=p.x,cy=__hc.terrain.hs(p.x)+2.4,ca=Math.cos(A),sa=Math.sin(A);
              const put=(b,lx,ly,ang)=>{b.setTransform(planck.Vec2(cx+lx*ca-ly*sa,cy+lx*sa+ly*ca),ang);b.setLinearVelocity(planck.Vec2(1,-1));b.setAngularVelocity(0);};
              const c0=c.getAngle(),cc=Math.cos(-c0),ss=Math.sin(-c0);
              ph.wheels.forEach(w=>{const q=w.b.getPosition(),dx=q.x-p.x,dy=q.y-p.y;put(w.b,dx*cc-dy*ss,dx*ss+dy*cc,A);});put(c,0,0,A);})()""")
            time.sleep(0.9); pg.screenshot(path=OUT + f'hc_crash{sfx}.png')
            time.sleep(2.2)
        r['after_crash'] = json.loads(pg.evaluate(STATE))
        pg.screenshot(path=OUT + f'hc_result{sfx}.png')
        # ---- other maps
        for mp, veh in [('winter', 'jeep'), ('village', 'viz'), ('quarry', 'tractor'), ('polonyna', 'moto')]:
            pg.evaluate(f"HC.save.owned.tractor=true;HC.save.owned.moto=true;HC.save.map='{mp}';HC.save.veh='{veh}';document.getElementById('result').classList.add('hidden');document.getElementById('pause').classList.add('hidden');HC.ui.startRun();__hc.input.kGas=true;__hc.input.gas=true")
            ml = []
            for i in range(12):
                time.sleep(0.5); ml.append(json.loads(pg.evaluate(STATE)))
                if i == 7: pg.screenshot(path=OUT + f'hc_{mp}_{veh}{sfx}.png')
            r[mp + '_' + veh] = [ml[0], ml[-1]]
            pg.evaluate("__hc.input.kGas=false;__hc.input.gas=false")
        # pause screen
        pg.evaluate("__hc.pause()"); time.sleep(0.3); pg.screenshot(path=OUT + f'hc_pause{sfx}.png')
        r['errors'] = errs
        report[eng] = r
        br.close()
print(json.dumps(report, ensure_ascii=False, indent=1))
