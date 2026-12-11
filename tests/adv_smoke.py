"""Quick smoke: menu, classic drive, adventure drive->foot transition, on-foot moves. Chromium + WebKit iPhone 13 landscape."""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812') + '/hillclimb/'
ENGINES = sys.argv[2].split(',') if len(sys.argv) > 2 else ['chromium', 'webkit']
OUT = '/workspace/zakarpattia-runner/screens/'
KEYS = "(k)=>{const I=__hc.input;Object.assign(I,{kL:false,kR:false,kU:false,kD:false,kJ:false},k);__hc.updInput();}"
res = {}
with sync_playwright() as p:
    for eng in ENGINES:
        errs = []; r = {}
        br = getattr(p, eng).launch(); ctx = br.new_context(**p.devices['iPhone 13 landscape']); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        sfx = '' if eng == 'chromium' else '_' + eng
        pg.goto(BASE); pg.evaluate('localStorage.clear()'); pg.goto(BASE); time.sleep(1.5)
        pg.screenshot(path=OUT + f'adv_menu{sfx}.png')
        def still(tag):  # background must be pixel-identical across frames when nothing moves (clouds hidden: they drift on purpose)
            pg.evaluate("window.__cl=__hc.R.clouds;__hc.R.clouds=[]"); vw = pg.viewport_size
            clip = {'x': vw['width'] * 0.55, 'y': vw['height'] * 0.13, 'width': vw['width'] * 0.3, 'height': vw['height'] * 0.2}
            a = pg.screenshot(clip=clip); time.sleep(0.6); b = pg.screenshot(clip=clip)
            pg.evaluate("__hc.R.clouds=window.__cl"); r['still_' + tag] = a == b
        pg.tap('#btn-start'); time.sleep(3.5); still('classic_stopped'); time.sleep(0.2); pg.evaluate("__hc.input.kGas=true;__hc.updInput()"); time.sleep(4)
        r['classic'] = pg.evaluate("({st:__hc.state,mode:__hc.mode,adv:!!__hc.adv,dist:Math.floor(__hc.dist)})")
        pg.evaluate("__hc.input.kGas=false;__hc.updInput();HC.ui.toMenu()"); time.sleep(0.5)
        pg.tap('#btn-adv'); time.sleep(0.4); pg.evaluate("__hc.input.kGas=true;__hc.updInput()"); time.sleep(3)
        pg.evaluate("__hc.adv.debugGate()")
        shot = False; ph = None
        for i in range(250):
            time.sleep(0.1); ph = pg.evaluate("__hc.adv.phase")
            if ph == 'exit' and not shot: time.sleep(0.25); pg.screenshot(path=OUT + f'adv_transition{sfx}.png'); shot = True
            if ph == 'foot': break
        pg.evaluate("__hc.input.kGas=false;__hc.updInput()")
        r['reached_foot'] = ph == 'foot'
        time.sleep(2.5); still('foot_standing')
        pg.evaluate(KEYS, {'kR': True}); time.sleep(1.0)
        pg.evaluate(KEYS, {'kR': True, 'kJ': True}); time.sleep(0.25)
        pg.screenshot(path=OUT + f'adv_onfoot{sfx}.png')
        time.sleep(0.6); pg.evaluate(KEYS, {})
        r["hero"] = pg.evaluate("(()=>{const A=__hc.adv;if(!A)return {noadv:true,st:__hc.state};const F=A.F;if(!F)return {phase:A.phase,st:__hc.state,dead:__hc.dead,why:__hc.deadReason};const h=F.hero;return {x:+h.x.toFixed(1),y:+h.y.toFixed(1),st:h.st,jumps:F.jumps}})()")
        r['errors'] = errs; res[eng] = r; br.close()
print(json.dumps(res, ensure_ascii=False, indent=1))
