// Headless drivability check: bot drives every map x vehicle through the terrain (planck physics, same code as the game).
// usage: node tests/hc_sim.js [--nofeat] [--dist 2500] [--maps a,b] [--vehs a,b]
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '../public/hillclimb');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ctx = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console, Math };
ctx.window.window = ctx.window; vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
run('vendor/planck.min.js'); if (!ctx.window.planck) ctx.window.planck = ctx.planck;
ctx.planck = ctx.window.planck; vm.runInContext('var HC = window.HC = window.HC || {};', ctx);
run('js/config.js'); run('js/terrain.js'); run('js/physics.js');
const HC = ctx.window.HC, DT = HC.DT;
const NOFEAT = args.includes('--nofeat'), DIST = +opt('--dist', 2500);
const maps = (opt('--maps', HC.MAPS.map(m => m.id).join(','))).split(','), vehs = (opt('--vehs', HC.VEHICLES.map(v => v.id).join(','))).split(',');
const lvl = +opt('--lvl', 0);
function drive(mid, vid) {
  const map = Object.assign({}, HC.map(mid)); if (NOFEAT) delete map.feat;
  const T = new HC.Terrain(map); T.ensure(400);
  const lv = {}; HC.UPGRADES.forEach(u => lv[u.id] = lvl);
  const ph = new HC.Physics(T, HC.vehicle(vid), lv, map), ch = ph.chassis;
  let t = 0, lastX = 0, lastT = 0, air = 0, maxAir = 0, coins = 0, pend = 0, flips = 0, rot = 0, pa = ch.getAngle(), maxVy = 0, flipT = 0, airs = [];
  while (t < 900) {
    const p = ch.getPosition(), a = ch.getAngle(), sl = Math.atan(T.slope(p.x + 1.0));
    const grounded = ph.wheels.some(w => w.ground), airborne = !grounded && !ph.chassisGround;
    let gas = true, brake = false;
    if (airborne) { const e = a - sl; gas = e < -0.2; brake = e > 0.2; }
    else if (a - sl > 0.55) gas = false;
    ph.control(gas, brake, true); ph.step(DT); t += DT; T.ensure(p.x + 160);
    const v = ch.getLinearVelocity();
    if (airborne) { air += DT; pend += Math.min(HC.AIR_MAX_RATE, HC.AIR_RATE0 + HC.AIR_RATE1 * air) * DT; rot += a - pa; }
    else { if (air >= HC.AIR_MIN) { coins += pend; airs.push(air); } if (air > 0.35) flips += Math.floor((Math.abs(rot) + 0.75) / (2 * Math.PI)); maxAir = Math.max(maxAir, air); air = 0; pend = 0; rot = 0; }
    pa = a; maxVy = Math.max(maxVy, -v.y);
    const feat = T.featAt(p.x)[0] !== 0 || T.featAt(p.x + 4)[0] !== 0 || T.featAt(p.x - 4)[0] !== 0;
    if (ph.headHit) return { mid, vid, end: 'HEAD', x: p.x, t, feat, maxAir, coins, flips, airs };
    const up = Math.cos(a); if (up < -0.2 && Math.hypot(v.x, v.y) < 0.8) { flipT += DT; if (flipT > 2.2) return { mid, vid, end: 'FLIP', x: p.x, t, feat, maxAir, coins, flips, airs }; } else flipT = 0;
    if (p.x > lastX + 2) { lastX = p.x; lastT = t; }
    if (t - lastT > 10) return { mid, vid, end: 'STUCK', x: p.x, t, feat, maxAir, coins, flips, airs };
    if (p.x > DIST) return { mid, vid, end: 'OK', x: p.x, t, feat, maxAir, coins, flips, airs };
  }
  return { mid, vid, end: 'TIME', x: ch.getPosition().x, t, maxAir, coins, flips, airs };
}
const out = [];
for (const m of maps) for (const v of vehs) {
  const r = drive(m, v); out.push(r);
  const long = r.airs.filter(a => a >= 2).length;
  console.log(`${m.padEnd(9)} ${v.padEnd(8)} ${r.end.padEnd(5)} x=${r.x.toFixed(0).padStart(5)} t=${r.t.toFixed(0).padStart(4)}s atFeature=${r.feat ? 'Y' : 'n'} maxAir=${r.maxAir.toFixed(2)}s airCoins=${Math.round(r.coins)} (${Math.round(r.coins / Math.max(1, r.t) * 60)}/min) flights>=2s:${long} flips=${r.flips}`);
}
if (args.includes('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out));
