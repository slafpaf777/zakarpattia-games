"""Engine samples: ogg path, forced no-Vorbis (iOS<17) mp3 path with trimmed loop, broken ogg -> mp3 fallback, all missing -> synth.
Drives each vehicle briefly and checks the looping source's playbackRate follows RPM/speed."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813') + '/hillclimb/'
SAVE = {"coins": 0, "owned": {"jeep": True, "viz": True, "tractor": True, "moto": True}, "maps": {}, "up": {}, "best": {}, "veh": "jeep", "map": "polonyna", "muted": False, "total": 0}
NO_OGG = "const o = HTMLMediaElement.prototype.canPlayType; HTMLMediaElement.prototype.canPlayType = function (t) { return /ogg/.test(t) ? '' : o.call(this, t); };"
def case(br, name, init=None, route=None):
    ctx = br.new_context(viewport={'width': 844, 'height': 390}); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    if init: pg.add_init_script(init)
    if route: pg.route(route[0], route[1])
    pg.goto(BASE); pg.evaluate("s => localStorage.setItem('zhc_save_v2', JSON.stringify(s))", SAVE); pg.goto(BASE); pg.wait_for_timeout(500)
    pg.mouse.click(400, 200); pg.evaluate("__hc.audio.unlock()"); pg.wait_for_timeout(2500)
    bufs = pg.evaluate("Object.fromEntries(Object.entries(__hc.audio.engBuf || {}).map(([k, v]) => [k, [v.fmt, +v.a.toFixed(3), +v.b.toFixed(3), +v.buf.duration.toFixed(3)]]))")
    out = {}
    for veh in ['jeep', 'viz', 'tractor', 'moto']:
        pg.evaluate("v => { HC.save.veh = v; HC.save.map = 'polonyna'; HC.ui.startRun('classic'); }", veh); pg.wait_for_timeout(500)
        r0 = pg.evaluate("(() => { const e = __hc.audio.eng; return e ? { sample: !!e.sample, fmt: e.fmt || 'synth', rate: e.src ? +e.src.playbackRate.value.toFixed(2) : null, loop: e.src ? [e.src.loop, +e.src.loopStart.toFixed(3), +e.src.loopEnd.toFixed(3)] : null } : null })()")
        pg.evaluate("() => { __hc.input.kGas = true; __hc.updInput(); }"); pg.wait_for_timeout(3000)
        r1 = pg.evaluate("(() => { const e = __hc.audio.eng; return e && e.src ? +e.src.playbackRate.value.toFixed(2) : null })()")
        pg.evaluate("() => { __hc.input.kGas = false; __hc.updInput(); __hc.finish(); }"); pg.wait_for_timeout(600)
        out[veh] = dict(r0 or {}, rateAfterGas=r1)
    ctx.close(); return {'case': name, 'bufs': bufs, 'veh': out, 'errors': errs[:4]}
with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    for r in [case(br, 'ogg'), case(br, 'no-vorbis->mp3', init=NO_OGG),
              case(br, 'broken-ogg->mp3', route=('**/sfx/*.ogg', lambda rt: rt.fulfill(status=200, body=b'garbage', content_type='audio/ogg'))),
              case(br, 'no-files->synth', route=('**/sfx/*', lambda rt: rt.fulfill(status=404, body=b'')))]:
        print(json.dumps(r, ensure_ascii=False))
    br.close()
