'use strict';
// DOM menus: main menu, map / vehicle / tuning sheets, pause, results, credits, rotate hint.
(function (HC) {
  const $ = (id) => document.getElementById(id);
  const UI = {};
  HC.ui = UI;
  let G;
  const coinIco = '<i class="ci"></i>';

  function vehPreview(id) {
    const v = HC.vehicle(id), A = G.R.vehAssets(id), px = 60, c = HC.cv(4.4 * px, 3.2 * px), g = c.getContext('2d');
    const ox = 2.15 * px, oy = 2.15 * px, k = px / HC.PX;
    const put = (sp, x, y) => g.drawImage(sp.c, ox + x * px - sp.ox * sp.px * k, oy + y * px - sp.oy * sp.px * k, sp.c.width * k, sp.c.height * k);
    put(A.body, 0, 0);
    put(G.R.head, v.head.x, -(v.head.y - 0.3));
    v.wheels.forEach((w, i) => put(A.wheels[i], w.x, -w.y));
    return c.toDataURL();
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
  const pips = (n, max) => '<span class="pips">' + Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('') + '</span>';

  UI.init = (game) => {
    G = game;
    $('btn-start').onclick = () => { G.audio.unlock(); G.audio.click(); UI.startRun(); };
    $('tile-map').onclick = () => { G.audio.unlock(); G.audio.click(); UI.sheet('map'); };
    $('tile-veh').onclick = () => { G.audio.unlock(); G.audio.click(); UI.sheet('veh'); };
    $('tile-tune').onclick = () => { G.audio.unlock(); G.audio.click(); UI.sheet('tune'); };
    $('sheet-close').onclick = () => { G.audio.click(); $('sheet').classList.add('hidden'); if (G.state === 'menu') $('menu').classList.remove('hidden'); UI.refresh(); };
    $('btn-sound').onclick = () => { G.audio.unlock(); G.audio.setMuted(!G.audio.muted); UI.refresh(); };
    $('btn-credits').onclick = () => { G.audio.unlock(); $('credits').classList.remove('hidden'); };
    $('credits-close').onclick = () => $('credits').classList.add('hidden');
    $('p-resume').onclick = () => UI.hidePause();
    $('p-restart').onclick = () => { $('pause').classList.add('hidden'); G.audio.engineStop(); UI.startRun(); };
    $('p-menu').onclick = () => { $('pause').classList.add('hidden'); UI.toMenu(); };
    $('r-again').onclick = () => { $('result').classList.add('hidden'); UI.startRun(); };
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
    G.menu(HC.save.map, HC.save.veh); $('menu').classList.remove('hidden'); UI.refresh();
  };
  UI.startRun = () => {
    $('menu').classList.add('hidden'); $('sheet').classList.add('hidden');
    G.start(HC.save.map, HC.save.veh);
  };
  UI.refresh = () => {
    $('m-coins').textContent = HC.fmt(HC.save.coins); $('s-coins').textContent = HC.fmt(HC.save.coins);
    const m = HC.map(HC.save.map), v = HC.vehicle(HC.save.veh);
    $('m-map').textContent = m.name; $('m-veh').textContent = v.name;
    $('m-best').textContent = HC.best(m.id, v.id) ? 'Рекорд: ' + HC.fmt(HC.best(m.id, v.id)) + ' м' : 'Рекорду ще нема';
    const lv = HC.UPGRADES.reduce((a, u) => a + HC.upLvl(v.id, u.id), 0);
    $('m-tune').textContent = 'Рівень ' + lv + ' / ' + HC.UPGRADES.length * HC.MAX_LVL;
    $('btn-sound').textContent = G.audio.muted ? '🔇' : '🔊';
  };
  UI.sheet = (kind) => {
    const body = $('sheet-body'); body.innerHTML = ''; $('sheet').classList.remove('hidden'); $('menu').classList.add('hidden');
    $('sheet-title').textContent = kind === 'map' ? 'Обери карту' : kind === 'veh' ? 'Обери транспорт' : 'Тюнінг: ' + HC.vehicle(HC.save.veh).name;
    UI.kind = kind;
    if (kind === 'map') HC.MAPS.forEach(m => {
      const el = document.createElement('div'); el.className = 'card' + (HC.save.map === m.id ? ' sel' : '');
      const b = HC.best(m.id, HC.save.veh);
      el.innerHTML = `<img src="${UI.mp[m.id] || (UI.mp[m.id] = mapPreview(m))}"><h3>${m.name}</h3><p>${m.desc}</p><p class="best">🏁 Рекорд: ${b ? HC.fmt(b) + ' м' : 'ще нема'}</p>${HC.save.map === m.id ? '<b class="tag">ОБРАНО</b>' : '<b class="tag go">ОБРАТИ</b>'}`;
      el.onclick = () => { G.audio.click(); HC.save.map = m.id; HC.persist(); G.menu(HC.save.map, HC.save.veh); UI.sheet('map'); UI.refresh(); };
      body.appendChild(el);
    });
    if (kind === 'veh') HC.VEHICLES.forEach(v => {
      const own = !!HC.save.owned[v.id], el = document.createElement('div'); el.className = 'card' + (HC.save.veh === v.id ? ' sel' : '') + (own ? '' : ' locked');
      const st = v.stats;
      el.innerHTML = `<img src="${UI.vp[v.id] || (UI.vp[v.id] = vehPreview(v.id))}"><h3>${v.name}</h3>
        <div class="stats"><span>Потужність</span>${pips(st.power, 5)}<span>Швидкість</span>${pips(st.speed, 5)}<span>Зчеплення</span>${pips(st.grip, 5)}<span>Стійкість</span>${pips(st.stab, 5)}</div>
        ${own ? (HC.save.veh === v.id ? '<b class="tag">ОБРАНО</b>' : '<b class="tag go">ОБРАТИ</b>') : `<b class="tag buy ${HC.save.coins >= v.price ? '' : 'no'}">${coinIco}${HC.fmt(v.price)}</b>`}`;
      el.onclick = () => {
        if (!own) { if (HC.save.coins < v.price) { G.audio.tone(200, 0.15, 'square', 0.1); el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); return; }
          HC.save.coins -= v.price; HC.save.owned[v.id] = true; G.audio.buy(); }
        else G.audio.click();
        HC.save.veh = v.id; HC.persist(); G.menu(HC.save.map, HC.save.veh); UI.sheet('veh'); UI.refresh();
      };
      body.appendChild(el);
    });
    if (kind === 'tune') {
      const v = HC.vehicle(HC.save.veh);
      const eff = { engine: (l) => `+${l * 13}% тяги`, suspension: (l) => `+${l * 5}% жорсткості`, tires: (l) => `+${Math.round(l * 7.5)}% зчеплення`, fuel: (l) => `+${l * 16}% пального` };
      HC.UPGRADES.forEach(u => {
        const l = HC.upLvl(v.id, u.id), max = l >= HC.MAX_LVL, price = HC.upgradePrice(u, l);
        const el = document.createElement('div'); el.className = 'card up';
        el.innerHTML = `<div class="ico">${u.icon}</div><h3>${u.name}</h3>${pips(l, HC.MAX_LVL)}<p>${eff[u.id](l)}</p>${max ? '<b class="tag">МАКС</b>' : `<b class="tag buy ${HC.save.coins >= price ? '' : 'no'}">${coinIco}${HC.fmt(price)}</b>`}`;
        el.onclick = () => {
          if (max) return;
          if (HC.save.coins < price) { G.audio.tone(200, 0.15, 'square', 0.1); el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); return; }
          HC.save.coins -= price; HC.save.up[v.id] = HC.save.up[v.id] || {}; HC.save.up[v.id][u.id] = l + 1; HC.persist(); G.audio.buy();
          G.menu(HC.save.map, HC.save.veh); UI.sheet('tune'); UI.refresh();
        };
        body.appendChild(el);
      });
    }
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
    $('r-extra').textContent = (r.flips ? 'Сальто: ' + r.flips + '  ' : '') + (r.air > 0.5 ? 'Найдовший політ: ' + r.air.toFixed(1) + ' с' : '');
    $('r-total').textContent = HC.fmt(HC.save.coins);
    setTimeout(() => $('result').classList.remove('hidden'), 50);
  };
})(window.HC);
