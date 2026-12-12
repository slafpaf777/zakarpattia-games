"""Telegram name + Hill Climb leaderboard: mocked Telegram WebApp (ready/expand, initDataUnsafe.user), manual name outside Telegram,
real-time runs submitted to the local server, per-map board with the player's row highlighted, best only goes up."""
import sys, json, time, urllib.request
from playwright.sync_api import sync_playwright
HOST = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8813'; BASE = HOST + '/hillclimb/'
STUB = """window.Telegram = { WebApp: { initDataUnsafe: { user: { id: 7770001, first_name: 'Ярослав', username: 'yarik_test' } }, calls: [],
  ready() { this.calls.push('ready'); }, expand() { this.calls.push('expand'); }, platform: 'ios', version: '7.0' } };"""
def board(m): return json.loads(urllib.request.urlopen(HOST + '/api/hc/leaderboard?map=' + m).read())
R = {}
with sync_playwright() as p:
    br = p.chromium.launch()
    # ---- inside Telegram (mocked script) ----
    ctx = br.new_context(viewport={'width': 844, 'height': 390}); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('https://telegram.org/js/telegram-web-app.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=STUB))
    pg.goto(BASE + '#tgWebAppData=x&tgWebAppPlatform=ios'); pg.wait_for_timeout(1500)
    R['tg_identity'] = pg.evaluate("({ pid: HC.online.pid, name: HC.online.name, calls: Telegram.WebApp.calls, menuName: document.getElementById('set-name-v').textContent })")
    def run(map_id, secs):
        pg.evaluate("m => { HC.save.map = m; HC.save.owned = Object.assign(HC.save.owned, {}); HC.save.maps = { moon: true }; HC.ui.startRun('classic'); __hc.input.kGas = true; __hc.updInput(); }", map_id)
        time.sleep(secs); pg.evaluate("() => { __hc.input.kGas = false; __hc.updInput(); __hc.finish(); }"); time.sleep(1.5)
        return pg.evaluate("({ dist: Math.floor(__hc.dist), who: document.getElementById('r-who').textContent })")
    R['run1_polonyna'] = run('polonyna', 7)
    b = board('polonyna'); me = [r for r in b['rows'] if 'Ярослав' in r.get('name', '')]
    R['board_after_run1'] = me
    R['run2_shorter'] = run('polonyna', 2)
    me2 = [r for r in board('polonyna')['rows'] if 'Ярослав' in r.get('name', '')]
    R['best_kept_higher'] = (me and me2 and me2[0].get('best', me2[0].get('distance')) == me[0].get('best', me[0].get('distance')))
    R['run_moon'] = run('moon', 5); R['board_moon'] = [r for r in board('moon')['rows'] if 'Ярослав' in r.get('name', '')]
    # leaderboard screen: player row highlighted
    pg.evaluate("() => { document.getElementById('result').classList.add('hidden'); HC.ui.toMenu && HC.ui.toMenu(); HC.ui.showBoard('polonyna'); }"); pg.wait_for_timeout(1200)
    R['lb_ui'] = pg.evaluate("""() => { const lb = document.getElementById('lb'); const rows = [...lb.querySelectorAll('tr, .row, li, .lbrow')]; const me = lb.querySelector('.me');
      return { visible: !lb.classList.contains('hidden'), rows: rows.length, meText: me ? me.textContent.trim().slice(0, 80) : null, tabs: [...lb.querySelectorAll('.lbt')].map(t => t.textContent) }; }""")
    pg.screenshot(path='/workspace/zakarpattia-runner/screens/hc_leaderboard.png')
    R['tg_errors'] = errs[:5]; ctx.close()
    # ---- outside Telegram: manual name, persisted, editable ----
    ctx = br.new_context(viewport={'width': 844, 'height': 390}); pg = ctx.new_page(); errs2 = []; pg.on('pageerror', lambda e: errs2.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(1000)
    R['web_before'] = pg.evaluate("({ pid: HC.online.pid, name: HC.online.name, menuName: document.getElementById('set-name-v').textContent })")
    pg.click('#btn-settings'); pg.click('#btn-name'); pg.fill('#name-in', 'Гість Тест'); pg.click('#name-ok'); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_timeout(1000)
    R['web_after_reload'] = pg.evaluate("({ pid: HC.online.pid, name: HC.online.name, menuName: document.getElementById('set-name-v').textContent })")
    pg.click('#btn-name'); pg.fill('#name-in', 'Гість Два'); pg.click('#name-ok'); pg.wait_for_timeout(300)
    R['web_edited'] = pg.evaluate("HC.online.name")
    R['registered_zero'] = [r for r in board('all')['rows'] if r.get('name') == 'Гість Два']
    R['web_errors'] = errs2[:5]
    br.close()
for k, v in R.items(): print(k, '=>', json.dumps(v, ensure_ascii=False))
