"""Hero run diagnostics: frame sequences from behind and from the side + numeric yaw of hips/chest/feet.
usage: v4_hero.py <url> [engine] [prefix]"""
import sys, time, json
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8812/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
PRE = sys.argv[3] if len(sys.argv) > 3 else 'v4'
OUT = '/workspace/zakarpattia-runner/screens/'
errs = []
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    pg = br.new_context(**p.devices['iPhone 13']).new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(BASE + '?god&nointro&ts=0.06')
    for _ in range(300):
        time.sleep(0.2)
        if pg.evaluate('window.__game && __game.state') == 'menu': break
    pg.evaluate("document.getElementById('btn-play').click()"); time.sleep(1.5)
    pg.evaluate("""const g=__game; g.chaserGap=40; g.stumbleT=0; window.__cam='back';
      g._camera=()=>{ const c=g.world.camera; if (window.__cam==='back'){ c.position.set(g.x,1.5,3.6); c.lookAt(g.x,0.95,0); } else { c.position.set(g.x+3.6,1.1,0); c.lookAt(g.x,0.9,0); } }; 0;""")
    stats = pg.evaluate("""(async()=>{ const g=__game, h=g.hero, T=window.__THREE||null; const out=[];
      const yaw=(b)=>{ const e=b.matrixWorld.elements; const fx=e[8], fz=e[10]; return Math.round(Math.atan2(fx, fz)*180/Math.PI); };
      for (let i=0;i<8;i++){ await new Promise(r=>setTimeout(r,250)); h.root.updateMatrixWorld(true);
        const B=h.bones; const fp=(n)=>{ const v=B[n].getWorldPosition(B[n].position.clone()); return [+v.x.toFixed(2),+v.y.toFixed(2),+v.z.toFixed(2)]; };
        out.push({hips:yaw(B.pelvis||B.Hips), chest:yaw(B.spine_03||B.Chest), head:yaw(B.Head), footL:fp(B.foot_l?'foot_l':'FootL'), footR:fp(B.foot_r?'foot_r':'FootR'), rootRotY:+h.root.rotation.y.toFixed(3), clip:h.curName}); }
      return out; })()""")
    for s in stats: print(json.dumps(s))
    for cam in ['back', 'side']:
        pg.evaluate(f"window.__cam='{cam}'")
        for i in range(6):
            time.sleep(0.35); pg.screenshot(path=OUT + f'{PRE}_hero_{cam}_{i}.png')
    br.close()
print('ERRORS:', errs or 'none')
