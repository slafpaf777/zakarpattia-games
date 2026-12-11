"""Music check: menu loop after first tap, run track after Play, menu loop again on game over.
usage: v6_audio.py <url> [engine]"""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
errs = []
ST = """(()=>{const a=__game.audio; const an=a._an; let rms=null;
  if(an){const d=new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let s=0; for(const x of d)s+=x*x; rms=+(Math.sqrt(s/d.length)).toFixed(4);}
  return {state:__game.state, ctx:a.ctx&&a.ctx.state, want:a.want, srcKey:a.src?a.srcKey:null, gain:a.srcGain?+a.srcGain.gain.value.toFixed(3):null, bus:a.musicBus?a.musicBus.gain.value:null, rms}})()"""
TAP = """(()=>{const a=__game.audio; a.unlock(); if(!a._an){a._an=a.ctx.createAnalyser(); a._an.fftSize=2048; a.musicBus.connect(a._an);} })()"""
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**p.devices['iPhone 13']); ctx.set_default_timeout(180000)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(BASE + '?nointro')
    for _ in range(600):
        time.sleep(0.2)
        if pg.evaluate('window.__game && __game.state') == 'menu': break
    pg.tap('h1')  # first real gesture on the menu
    pg.evaluate(TAP); time.sleep(4)
    print('menu ', json.dumps(pg.evaluate(ST)))
    pg.evaluate("document.getElementById('btn-play').click()")
    for _ in range(100):
        time.sleep(0.5)
        if pg.evaluate('__game.state') == 'run': break
    time.sleep(3); print('run  ', json.dumps(pg.evaluate(ST)))
    pg.evaluate("document.getElementById('btn-mute').click()"); time.sleep(0.5)
    print('muted', pg.evaluate('__game.audio.master.gain.value.toFixed(3)'))
    pg.evaluate("document.getElementById('btn-mute').click()")
    pg.evaluate("__game._caught ? __game._caught('crash') : (__game.chaserGap=0)")
    for _ in range(200):
        time.sleep(0.5)
        if pg.evaluate('__game.state') == 'over': break
    time.sleep(4); print('over ', json.dumps(pg.evaluate(ST)))
    br.close()
print('ERRORS:', errs or 'none')
