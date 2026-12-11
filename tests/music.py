"""Checks the CC0 music track decodes, starts after the first tap, loops, and speeds up with running speed."""
import sys, time
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
with sync_playwright() as p:
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] if ENGINE == 'chromium' else []
    br = getattr(p, ENGINE).launch(args=args) if args else getattr(p, ENGINE).launch()
    ctx = br.new_context(**p.devices['iPhone 13']); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') and 'Telegram' not in m.text else None)
    pg.goto(BASE + '?god'); time.sleep(1.5); pg.tap('#btn-play'); time.sleep(6)
    q = "(()=>{const a=__game.audio; return {ctx:a.ctx&&a.ctx.state, track:!!a.track, dur:a.track&&a.track.buf.duration.toFixed(3), loop:a.track&&[a.track.loopStart.toFixed(4),a.track.loopEnd.toFixed(3)], src:!!a.src, rate:a.src&&a.src.playbackRate.value.toFixed(3), failed:a.trackFailed}})()"
    print(ENGINE, 'after start:', pg.evaluate(q))
    pg.evaluate("__game.runT = 400"); time.sleep(3)
    print(ENGINE, 'at high speed:', pg.evaluate(q))
    br.close(); print('errors:', errs or 'none')
