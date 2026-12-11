'use strict';
// Закарпатський Hill Climb — game data (vehicles, maps, upgrades, save)
window.HC = window.HC || {};
(function (HC) {
  HC.PX = 128;           // sprite resolution: pixels per metre
  HC.DT = 1 / 60;        // fixed physics step
  // air-time coins: rate(t) = RATE0 + RATE1·t coins/s (capped), paid for flights ≥ AIR_MIN s → ~140 coins for 2 s
  HC.AIR_RATE0 = 30; HC.AIR_RATE1 = 40; HC.AIR_MAX_RATE = 420; HC.AIR_MIN = 0.45;

  // Vehicle specs (metres, kg-ish). Wheel positions relative to chassis origin, y-up.
  HC.VEHICLES = [
    { id: 'jeep', name: 'Полонинський джип', price: 0, desc: 'Надійний повнопривідний джип із вишиванкою на борту.',
      density: 2.2, wheels: [{ x: -1.02, y: -0.52, r: 0.5, drive: 1 }, { x: 1.06, y: -0.52, r: 0.5, drive: 1 }],
      torque: 13, maxSpeed: 36, freq: 4.2, damp: 0.62, grip: 1.0, wheelDensity: 1.4, airTorque: 1.1, fuelUse: 1.0,
      head: { x: -0.22, y: 1.0, r: 0.26 }, stats: { power: 3, grip: 3, stab: 3, speed: 3 } },
    { id: 'viz', name: 'Гуцульський віз', price: 0, desc: 'Дерев’яний віз із мотором від косарки. Повільний, але стійкий.',
      density: 2.6, wheels: [{ x: -1.05, y: -0.5, r: 0.56, drive: 1 }, { x: 1.0, y: -0.5, r: 0.56, drive: 0.6 }],
      torque: 11, maxSpeed: 30, freq: 3.4, damp: 0.75, grip: 1.05, wheelDensity: 1.6, airTorque: 0.8, fuelUse: 0.8,
      head: { x: -0.05, y: 1.02, r: 0.26 }, stats: { power: 2, grip: 3, stab: 4, speed: 2 } },
    { id: 'tractor', name: 'Карпатський трактор', price: 3500, desc: 'Тягне на будь-яку гору. Велике заднє колесо, малий передній міст.',
      density: 2.4, wheels: [{ x: -0.85, y: -0.38, r: 0.78, drive: 1 }, { x: 1.18, y: -0.62, r: 0.44, drive: 0.5 }],
      torque: 22, maxSpeed: 22, freq: 3.6, damp: 0.7, grip: 1.15, wheelDensity: 1.5, airTorque: 0.7, fuelUse: 1.15,
      head: { x: -0.55, y: 1.36, r: 0.26 }, stats: { power: 5, grip: 4, stab: 4, speed: 1 } },
    { id: 'moto', name: 'Мотоцикл «Гуцул»', price: 9000, desc: 'Легкий і швидкий. Сальто — запросто, а от голову бережи.',
      density: 1.6, wheels: [{ x: -0.82, y: -0.42, r: 0.44, drive: 1 }, { x: 0.9, y: -0.42, r: 0.44, drive: 0 }],
      torque: 7, maxSpeed: 46, freq: 4.6, damp: 0.55, grip: 1.05, wheelDensity: 1.2, airTorque: 1.9, fuelUse: 0.75,
      head: { x: -0.05, y: 1.18, r: 0.25 }, stats: { power: 3, grip: 2, stab: 1, speed: 5 } },
  ];

  // Maps. terrain octaves: [amplitude m, wavelength m]
  HC.MAPS = [
    { id: 'polonyna', name: 'Полонина', desc: 'Зелені пагорби під Говерлою', price: 0, seed: 11,
      oct: [[9.5, 70], [3.6, 26], [0.7, 9]], grow: 1 / 1800, friction: 0.95, feat: { p: 0.4, w: { drop: 2, ledges: 2, rubble: 1, jag: 1 }, scale: 0.85 },
      sky: ['#5fb4f0', '#a9dcfb', '#e8f7ff'], grass: ['#2f8f1d', '#6ccf2e', '#a8ee4c'], soil: '#8a5a2b', soilDark: '#5e3a19', stone: '#4e3318', stoneHi: '#9b6c3c',
      dust: ['#9b6b37', '#7a5227', '#b88a52'], mount: ['#7d9cc4', '#e9f2fb'], hill1: '#4f9a4a', hill2: '#3d8a3a', tree: '#1f5b2b', decor: ['fir', 'fir', 'hay', 'fence', 'fir', 'sheep'] },
    { id: 'village', name: 'Гуцульське село', desc: 'Хати, тини, дерев’яні церкви', price: 0, seed: 23,
      oct: [[7, 56], [2.8, 20], [0.8, 7.5]], grow: 1 / 1700, friction: 0.95, feat: { p: 0.3, w: { ledges: 2, drop: 1, rubble: 2 }, scale: 0.8 },
      sky: ['#4ea6e6', '#9fd3f7', '#fff1d6'], grass: ['#3c7f1a', '#79c234', '#b4e45a'], soil: '#7b4a26', soilDark: '#523015', stone: '#3f2a16', stoneHi: '#a57746',
      dust: ['#8c5d31', '#6c4522', '#b08350'], mount: ['#8aa2c2', '#eef3fa'], hill1: '#5d9e45', hill2: '#4c8c3a', tree: '#295a22', decor: ['house', 'fence', 'sunflower', 'fir', 'house', 'well'] },
    { id: 'winter', name: 'Зимові Карпати', desc: 'Сніг і лід — слизько!', price: 0, seed: 37,
      oct: [[11, 84], [3.4, 30], [0.6, 10]], grow: 1 / 2000, friction: 0.32, snow: true, feat: { p: 0.75, w: { drop: 3, ledges: 1, jag: 2, rubble: 1 }, scale: 1 },
      sky: ['#7fa9d6', '#c4dcf0', '#f2f7fc'], grass: ['#b9cde3', '#e6f0fa', '#ffffff'], soil: '#6c5a52', soilDark: '#463935', stone: '#3a302c', stoneHi: '#8e7f77',
      dust: ['#ffffff', '#e4eef8', '#cfe0f0'], mount: ['#9fb3cc', '#ffffff'], hill1: '#dfe9f4', hill2: '#c9d8e8', tree: '#24452f', decor: ['snowfir', 'snowfir', 'snowman', 'snowfir', 'cabin'] },
    { id: 'quarry', name: 'Кар’єр', desc: 'Каміння, уступи та пил', price: 0, seed: 53,
      oct: [[7, 55], [2.6, 19], [0.6, 6.5]], grow: 1 / 1700, friction: 1.05, quarry: true, feat: { p: 0.85, w: { ledges: 3, drop: 2, rubble: 2, jag: 1 }, scale: 1.05 },
      sky: ['#6aa6d8', '#b9d8ec', '#f6ead2'], grass: ['#8d7e64', '#b9a98a', '#d9cbab'], soil: '#a08568', soilDark: '#6e5a45', stone: '#5d4d3e', stoneHi: '#cdb89a',
      dust: ['#c9b393', '#a8916f', '#e2d3b8'], mount: ['#a59a92', '#e7e1da'], hill1: '#a99a82', hill2: '#968670', tree: '#4c5a33', decor: ['rock', 'rock', 'crane', 'rock', 'cone'] },
    { id: 'moon', name: 'Карпатський Місяць', desc: 'Слабка гравітація, кратери й трампліни — політ = монети!', price: 1500, unlockDist: 2500, seed: 71,
      oct: [[8, 96], [2.4, 34], [0.35, 9]], grow: 1 / 2600, friction: 0.9, moon: true, gravity: 0.3, torqueMul: 0.36, airMul: 0.6, feat: { p: 0.9, w: { crater: 3, ramp: 2 }, scale: 1 },
      sky: ['#03050c', '#0d1230', '#262c4e'], grass: ['#55585f', '#9fa1a8', '#d0d2d7'], soil: '#73757c', soilDark: '#45474d', stone: '#4a4c53', stoneHi: '#b4b6bd',
      dust: ['#c2c4ca', '#8e9097', '#dcdde2'], mount: ['#4b4f5f', '#9a9eac'], hill1: '#6c6f78', hill2: '#5a5d66', tree: '#55575e', decor: ['moonrock', 'moonrock', 'uaflag', 'lander', 'moonrock', 'antenna'] },
  ];
  // map unlock: free maps, bought maps, or (Moon) free after a total-distance milestone
  HC.mapOpen = (m) => !m.price || !!(HC.save.maps && HC.save.maps[m.id]) || (m.unlockDist && (HC.save.total || 0) >= m.unlockDist);

  HC.UPGRADES = [
    { id: 'engine', name: 'Двигун', icon: '⚙️', base: 250 },
    { id: 'suspension', name: 'Підвіска', icon: '🔧', base: 200 },
    { id: 'tires', name: 'Шини', icon: '🛞', base: 220 },
    { id: 'fuel', name: 'Бак', icon: '⛽', base: 180 },
  ];
  HC.MAX_LVL = 10;
  HC.upgradePrice = (u, lvl) => Math.round(u.base * Math.pow(1.55, lvl) / 10) * 10;

  // ---------- save ----------
  const KEY = 'zhc_save_v2';
  const def = () => ({ coins: 300, owned: { jeep: true, viz: true }, up: {}, best: {}, veh: 'jeep', map: 'polonyna', muted: false, total: 0, mode: 'classic', advBest: {}, maps: {} });
  HC.save = def();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) HC.save = Object.assign(def(), s);
    else { const old = parseInt(localStorage.getItem('zakCoins') || '0', 10); if (old > 0) HC.save.coins += old; }
  } catch (e) {}
  HC.persist = () => { try { localStorage.setItem(KEY, JSON.stringify(HC.save)); } catch (e) {} };
  HC.upLvl = (vid, uid) => ((HC.save.up[vid] || {})[uid] || 0);
  HC.best = (mid, vid) => ((HC.save.best[mid] || {})[vid] || 0);
  HC.vehicle = (id) => HC.VEHICLES.find(v => v.id === id) || HC.VEHICLES[0];
  HC.map = (id) => HC.MAPS.find(m => m.id === id) || HC.MAPS[0];
  HC.fmt = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
})(window.HC);
