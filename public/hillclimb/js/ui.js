'use strict';
// DOM menus: main menu (tabs РЕЖИМ / ЕТАП / АПАРАТ / ТЮНІНГ + СТАРТ), settings, leaderboard, pause, results, credits, rotate hint.
(function (HC) {
  const $ = (id) => document.getElementById(id);
  const UI = {};
  HC.ui = UI;
  let G;
  const ic = (n) => HC.icons[n]();
  const coin = () => '<i class="cn">' + ic('coin') + '</i>';
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // crop the transparent margins of a rendered vehicle and re-centre it with a small even padding, so it fills the card preview
  function fitPreview(src) {
    const W = src.width, H = src.height, d = src.getContext('2d').getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return src.toDataURL();
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, pad = Math.round(Math.max(bw, bh) * 0.05), ow = bw + pad * 2, oh = bh + pad * 2;
    const out = HC.cv(ow, oh); out.getContext('2d').drawImage(src, x0, y0, bw, bh, pad, pad, bw, bh);
    return out.toDataURL();
  }
  function vehPreview(id) {
    const v = HC.vehicle(id), A = G.R.vehAssets(id), px = 60, c = HC.cv(4.4 * px, 3.2 * px), g = c.getContext('2d');
    let ox = 2.15 * px, oy = 2.15 * px; const k = px / HC.PX;
    const put = (sp, x, y) => g.drawImage(sp.c, ox + x * px - sp.ox * sp.px * k, oy + y * px - sp.oy * sp.px * k, sp.c.width * k, sp.c.height * k);
    put(A.body, 0, 0);
    if (A.body.front) { g.save(); g.translate(ox, oy); g.scale(px, px); HC.drawDriver(g, id, 0, 0, 0); g.restore(); put(A.body.front, 0, 0); }
    else put(G.R.head, v.head.x, -(v.head.y - 0.3));
    v.wheels.forEach((w, i) => put(A.wheels[i], w.x, -w.y));
    return fitPreview(c);
  }
  function mapPreview(m) {
    const W = 300, H = 150, c = HC.cv(W, H), g = c.getContext('2d'), A = G.R.mapAssets(m);
    const sg = g.createLinearGradient(0, 0, 0, H); sg.addColorStop(0, m.sky[0]); sg.addColorStop(1, m.sky[2]); g.fillStyle = sg; g.fillRect(0, 0, W, H);
    A.layers.forEach((L, i) => { const lh = H * L.hFrac, kk = lh / L.c.height, lw = L.c.width * kk; for (let x = -i * 80; x < W; x += lw) g.drawImage(L.c, x, H * L.yFrac - lh, lw + 1, lh); if (H * L.yFrac < H) { g.fillStyle = L.base; g.fillRect(0, H * L.yFrac - 1, W, H); } });
    const T = new HC.Terrain(m), s = 9, x0 = 60, y0 = T.hs(x0 + 16);
    g.save(); g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 4) g.lineTo(x, H * 0.72 - (T.hs(x0 + x / s) - y0) * s); g.lineTo(W, H); g.closePath();
    g.save(); g.clip(); g.scale(0.25, 0.25); g.fillStyle = A.pat; g.fillRect(0, 0, W * 4, H * 4); g.restore(); g.lineWidth = 6; g.strokeStyle = m.grass[1]; g.lineJoin = 'round';
    g.beginPath(); for (let x = 0; x <= W; x += 4) g.lineTo(x, H * 0.72 - (T.hs(x0 + x / s) - y0) * s); g.stroke(); g.restore();
    return c.toDataURL();
  }
  const pips = (n, max) => '<span class="pips">' + Array.from({ length: max }, (_, i) => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '</span>';
  const TABS = { mode: 'Режим', stage: 'Етап', veh: 'Апарат', tune: 'Тюнінг' };
  const KIND = { map: 'stage', veh: 'veh', tune: 'tune', mode: 'mode', stage: 'stage' };
  UI.tab = 'tune';
  const eff = { engine: (l) => '+' + l * 13 + '% тяги', suspension: (l) => '+' + l * 5 + '% жорсткості', tires: (l) => '+' + Math.round(l * 7.5) + '% зчеплення', fuel: (l) => '+' + l * 16 + '% пального' };
  const modes = [
    { id: 'classic', name: 'Класика', icon: 'flag', desc: 'Безкінечний заїзд: газуй, збирай монети й сальто, їдь якнайдалі.' },
    { id: 'adv', name: 'Пригода', icon: 'compass', desc: 'Їзда, потім пішки з Ґаздою — драбини, скрині та боси на кожній карті.' },
  ];

  UI.init = (game) => {
    G = game;
    const click = () => { G.audio.unlock(); G.audio.click(); };
    $('ic-coin').innerHTML = ic('coin'); $('btn-lb').innerHTML = ic('trophy'); $('btn-settings').innerHTML = ic('gear'); $('lb-ico').innerHTML = ic('trophy'); $('set-ico').innerHTML = ic('gear'); $('r-coinico').innerHTML = ic('coin');
    document.querySelectorAll('.dk').forEach((b) => { const k = b.dataset.tab || 'start'; b.querySelector('.dico').innerHTML = ic(k === 'start' ? 'play' : k === 'mode' ? 'mode' : k === 'stage' ? 'stage' : k === 'veh' ? 'vehicle' : 'wrench'); if (b.dataset.tab) b.onclick = () => { click(); UI.sheet(b.dataset.tab); }; });
    $('btn-start').onclick = () => { click(); UI.startRun(UI.mode); };
    $('btn-lb').onclick = () => { click(); UI.showBoard(); };
    $('r-lb').onclick = () => { G.audio.click(); UI.showBoard(); };
    $('lb-close').onclick = () => { G.audio.click(); $('lb').classList.add('hidden'); };
    $('btn-settings').onclick = () => { click(); UI.refresh(); $('settings').classList.remove('hidden'); };
    $('set-close').onclick = () => { G.audio.click(); $('settings').classList.add('hidden'); };
    $('set-sound').onclick = () => { G.audio.unlock(); G.audio.setMuted(!G.audio.muted); UI.refresh(); };
    $('set-credits').onclick = () => { click(); $('credits').classList.remove('hidden'); };
    $('btn-name').onclick = () => { click(); UI.askName(); };
    $('name-ok').onclick = () => { if (HC.online.setName($('name-in').value)) { $('namebox').classList.add('hidden'); G.audio.buy(); if (!$('lb').classList.contains('hidden')) UI.showBoard(UI.lbMap); } else $('name-err').textContent = 'Мінімум 2 літери'; };
    $('name-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('name-ok').onclick(); });
    $('name-cancel').onclick = () => $('namebox').classList.add('hidden');
    HC.online.listeners.push(() => UI.refresh());
    $('credits-close').onclick = () => $('credits').classList.add('hidden');
    $('p-resume').onclick = () => UI.hidePause();
    $('p-restart').onclick = () => { $('pause').classList.add('hidden'); G.audio.engineStop(); G.audio.siren(false); G.audio.rumble(false); UI.startRun(UI.mode); };
    $('p-menu').onclick = () => { $('pause').classList.add('hidden'); G.audio.siren(false); G.audio.rumble(false); UI.toMenu(); };
    $('r-again').onclick = () => { $('result').classList.add('hidden'); UI.startRun(UI.mode); };
    $('r-garage').onclick = () => { $('result').classList.add('hidden'); UI.toMenu(); UI.sheet('tune'); };
    $('r-menu').onclick = () => { $('result').classList.add('hidden'); UI.toMenu(); };
    $('rot-ok').onclick = () => { UI.rotDismissed = true; UI.checkRot(); };
    document.addEventListener('pointerdown', () => G.audio.unlock(), { capture: true });
    window.addEventListener('resize', UI.checkRot); UI.checkRot();
    UI.toMenu();
  };
  UI.checkRot = () => { const port = window.innerHeight > window.innerWidth * 1.05; $('rotate').classList.toggle('hidden', !port || UI.rotDismissed); };
  UI.toMenu = () => {
    $('hud-layer').classList.add('hidden');
    G.menu(HC.save.map, HC.save.veh); $('menu').classList.remove('hidden'); UI.refresh(); UI.render();
  };
  UI.startRun = (mode) => {
    $('menu').classList.add('hidden');
    UI.mode = mode === 'adv' ? 'adv' : 'classic'; HC.save.mode = UI.mode; HC.persist();
    if (!HC.mapOpen(HC.map(HC.save.map))) HC.save.map = 'polonyna';
    G.start(HC.save.map, HC.save.veh, UI.mode);
  };
  UI.mode = HC.save.mode === 'adv' ? 'adv' : 'classic';
  UI.askName = () => { $('name-in').value = (HC.online && HC.online.name) || ''; $('name-err').textContent = ''; $('namebox').classList.remove('hidden'); setTimeout(() => { try { $('name-in').focus(); } catch (e) {} }, 50); };
  UI.showBoard = async (map) => {
    map = map || UI.lbMap || HC.save.map; UI.lbMap = map;
    $('lb').classList.remove('hidden');
    const tabs = [['all', 'Усі карти']].concat(HC.MAPS.map(m => [m.id, m.name]));
    $('lb-tabs').innerHTML = tabs.map(([id, n]) => '<button data-m="' + id + '" class="' + (id === map ? 'on' : '') + '">' + esc(n) + '</button>').join('');
    $('lb-tabs').querySelectorAll('button').forEach(b => b.onclick = () => { G.audio.click(); UI.showBoard(b.dataset.m); });
    $('lb-rows').innerHTML = '<tr><td colspan="3" style="text-align:center">Завантаження…</td></tr>';
    const r = await HC.online.board(map);
    if (UI.lbMap !== map) return;
    if (!r || !r.rows) { $('lb-rows').innerHTML = '<tr><td colspan="3" style="text-align:center">Немає зв’язку з сервером</td></tr>'; $('lb-me').textContent = ''; return; }
    $('lb-rows').innerHTML = r.rows.length ? r.rows.map(x => '<tr class="' + (x.me ? 'me' : '') + '"><td>' + (x.place <= 3 ? ['🥇', '🥈', '🥉'][x.place - 1] : x.place) + '</td><td class="nm">' + esc(x.name) + '</td><td>' + HC.fmt(x.best) + ' м</td></tr>').join('') : '<tr><td colspan="3" style="text-align:center">Ще ніхто не грав — будь першим!</td></tr>';
    const nm = HC.online.name;
    $('lb-me').innerHTML = !nm ? 'Вкажи ім’я, щоб потрапити в рейтинг: <a href="#" id="lb-name" style="color:#7ad4ff">ввести ім’я</a>' : (r.me ? 'Ти: <b>' + esc(r.me.name) + '</b> — ' + r.me.place + ' місце з ' + r.total + ', ' + HC.fmt(r.me.best) + ' м' : 'Ти: <b>' + esc(nm) + '</b>');
    const ln = $('lb-name'); if (ln) ln.onclick = (e) => { e.preventDefault(); UI.askName(); };
  };
  UI.refresh = () => {
    $('m-coins').textContent = HC.fmt(HC.save.coins);
    const nm = (HC.online && HC.online.name) || '';
    $('set-name-v').textContent = nm || 'не вказано';
    $('set-sound').textContent = G.audio.muted ? 'Вимк.' : 'Увімк.';
    $('set-sound').classList.toggle('green', !G.audio.muted);
    const m = HC.map(HC.save.map), v = HC.vehicle(HC.save.veh);
    $('stage-sel').innerHTML = '<b>' + (UI.mode === 'adv' ? 'Пригода' : 'Класика') + '</b> · ' + esc(m.name) + ' · ' + esc(v.name);
  };
  // legacy entry point (kept for callers): 'map' | 'veh' | 'tune' | 'mode'
  UI.sheet = (kind) => { UI.tab = KIND[kind] || 'tune'; $('menu').classList.remove('hidden'); UI.render(); };

  const bad = (el) => { G.audio.tone(200, 0.15, 'square', 0.1); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); const h = el.querySelector('.hc-head'); if (h) { h.classList.remove('bad'); void h.offsetWidth; h.classList.add('bad'); } setTimeout(() => el.classList.remove('shake'), 420); };
  const card = (cls, head, main, foot, onclick, extra) => { const el = document.createElement('div'); el.className = 'hc-card ' + cls; el.innerHTML = '<div class="hc-in">' + head + main + foot + '</div>'; el.onclick = onclick; return el; };
  const headPrice = (price, afford) => '<div class="hc-head ' + (afford ? '' : 'no') + '">' + coin() + HC.fmt(price) + '</div>';

  UI.render = (pop) => {
    const body = $('stage-body'), tab = UI.tab; body.innerHTML = '';
    document.querySelectorAll('.dk[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const v = HC.vehicle(HC.save.veh), els = [];
    $('stage-title').innerHTML = TABS[tab] + (tab === 'tune' ? '<em>' + esc(v.name) + '</em>' : '');
    body.className = 'cardrow' + (tab === 'stage' || tab === 'veh' ? ' scroll' : '') + (tab === 'mode' ? ' mode1' : '') + (tab === 'tune' ? ' up' : '');
    $('m-coins').textContent = HC.fmt(HC.save.coins);
    if (tab === 'tune') HC.UPGRADES.forEach((u) => {
      const l = HC.upLvl(v.id, u.id), max = l >= HC.MAX_LVL, price = HC.upgradePrice(u, l), afford = HC.save.coins >= price;
      const cells = Array.from({ length: HC.MAX_LVL }, (_, i) => '<i class="' + (i < l ? 'on' : '') + '"></i>').join('');
      const el = card('up', max ? '<div class="hc-head max">МАКС</div>' : headPrice(price, afford),
        '<div class="hc-main"><div class="lvbar">' + cells + '</div><div class="hc-ico">' + HC.icons.up[u.id]() + '</div></div>',
        '<div class="hc-foot"><span class="nm">' + u.name + '<small>' + eff[u.id](l) + '</small></span><b class="frac">' + l + '/' + HC.MAX_LVL + '</b></div>',
        () => {
          if (max) { G.audio.click(); return; }
          if (HC.save.coins < price) { bad(el); return; }
          HC.save.coins -= price; HC.save.up[v.id] = HC.save.up[v.id] || {}; HC.save.up[v.id][u.id] = l + 1; HC.persist(); G.audio.buy();
          G.menu(HC.save.map, HC.save.veh); UI.refresh(); UI.render(u.id);
        });
      el.dataset.k = u.id; els.push(el);
    });
    if (tab === 'stage') HC.MAPS.forEach((m) => {
      const open = HC.mapOpen(m), sel = HC.save.map === m.id, b = HC.best(m.id, HC.save.veh), tot = HC.save.total || 0, afford = HC.save.coins >= m.price;
      const head = open ? '<div class="hc-head ' + (sel ? 'badge' : '') + '">' + (sel ? 'ОБРАНО' : 'ВІДКРИТО') + '</div>' : headPrice(m.price, afford);
      const sub = open ? 'Рекорд: <b>' + (b ? HC.fmt(b) + ' м' : 'ще нема') + '</b>' : '<span class="unl">або безкоштовно після ' + HC.fmt(m.unlockDist || 0) + ' м пробігу<br>(у тебе ' + HC.fmt(tot) + ' м)</span>';
      const el = card('stagec' + (sel ? ' sel' : '') + (open ? '' : ' locked'), head,
        '<div class="hc-prev map"><img alt="" src="' + (UI.mp[m.id] || (UI.mp[m.id] = mapPreview(m))) + '"></div>',
        '<div class="hc-name">' + esc(m.name) + '</div><div class="hc-sub">' + (m.unlockDist || open ? sub : sub) + '</div>',
        () => {
          if (!open) { if (HC.save.coins < m.price) { bad(el); return; } HC.save.coins -= m.price; (HC.save.maps || (HC.save.maps = {}))[m.id] = true; G.audio.buy(); } else G.audio.click();
          HC.save.map = m.id; HC.persist(); G.menu(HC.save.map, HC.save.veh); UI.refresh(); UI.render(m.id);
        });
      el.dataset.k = m.id; els.push(el);
    });
    if (tab === 'veh') HC.VEHICLES.forEach((x) => {
      const own = !!HC.save.owned[x.id], sel = HC.save.veh === x.id, afford = HC.save.coins >= x.price, st = x.stats;
      const head = own ? '<div class="hc-head ' + (sel ? 'badge' : '') + '">' + (sel ? 'ОБРАНО' : 'ВІДКРИТО') + '</div>' : headPrice(x.price, afford);
      const el = card('vehc' + (sel ? ' sel' : '') + (own ? '' : ' locked'), head,
        '<div class="hc-prev"><img alt="" src="' + (UI.vp[x.id] || (UI.vp[x.id] = vehPreview(x.id))) + '"></div>',
        '<div class="hc-name">' + esc(x.name) + '</div><div class="stats"><span>Потужність</span>' + pips(st.power, 5) + '<span>Швидкість</span>' + pips(st.speed, 5) + '<span>Зчеплення</span>' + pips(st.grip, 5) + '<span>Стійкість</span>' + pips(st.stab, 5) + '</div>',
        () => {
          if (!own) { if (HC.save.coins < x.price) { bad(el); return; } HC.save.coins -= x.price; HC.save.owned[x.id] = true; G.audio.buy(); } else G.audio.click();
          HC.save.veh = x.id; HC.persist(); G.menu(HC.save.map, HC.save.veh); UI.refresh(); UI.render(x.id);
        });
      el.dataset.k = x.id; els.push(el);
    });
    if (tab === 'mode') modes.forEach((md) => {
      const sel = UI.mode === md.id;
      const el = card('mode' + (sel ? ' sel' : ''), '<div class="hc-head ' + (sel ? 'badge' : '') + '">' + (sel ? 'ОБРАНО' : 'ОБРАТИ') + '</div>',
        '<div class="hc-main"><div class="hc-ico">' + ic(md.icon) + '</div></div>',
        '<div class="hc-name">' + md.name + '</div><div class="hc-sub">' + md.desc + '</div>',
        () => { G.audio.click(); UI.mode = md.id; HC.save.mode = md.id; HC.persist(); UI.refresh(); UI.render(md.id); });
      el.dataset.k = md.id; els.push(el);
    });
    els.forEach((e) => { if (pop && e.dataset.k === pop) { e.classList.add('pop'); } body.appendChild(e); });
    if (pop && (tab === 'stage' || tab === 'veh')) { const s = body.querySelector('.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    UI.refresh();
  };
  UI.mp = {}; UI.vp = {};
  UI.showPause = () => { $('pause').classList.remove('hidden'); };
  UI.hidePause = () => { $('pause').classList.add('hidden'); G.resume(); };
  UI.showResult = (r) => {
    $('r-title').textContent = r.reason || 'Кінець заїзду';
    $('r-title').className = r.kind === 'crash' ? 'crash' : '';
    $('r-dist').textContent = HC.fmt(r.dist) + ' м';
    $('r-rec').classList.toggle('hidden', !r.firstRecord);
    $('r-best').textContent = HC.fmt(r.best) + ' м';
    $('r-coins').textContent = '+' + HC.fmt(r.coins);
    $('r-bonus').textContent = '+' + HC.fmt(r.bonus);
    $('r-extra').textContent = (r.adv ? 'Пригода · ділянок пройдено: ' + r.adv.segs + ' · босів переможено: ' + r.adv.bosses + '  ' : '') + (r.flips ? 'Сальто: ' + r.flips + '  ' : '') + (r.air > 0.5 ? 'Найдовший політ: ' + r.air.toFixed(1) + ' с' : '');
    const nm = HC.online && HC.online.name;
    $('r-who').textContent = nm ? 'Гравець: ' + nm : '';
    if (!nm && !UI.askedName) { UI.askedName = true; setTimeout(UI.askName, 700); }
    if (nm && G.submitP) G.submitP.then(x => { if (x && x.rank) $('r-who').textContent = 'Гравець: ' + nm + ' · місце в рейтингу: ' + x.rank; });
    $('r-total').textContent = HC.fmt(HC.save.coins);
    setTimeout(() => $('result').classList.remove('hidden'), 50);
  };
})(window.HC);
