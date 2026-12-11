// Headless physics tuning harness for Hill Climb: node tests/hc_sim.js [seconds]
global.window = global; global.localStorage = { getItem: () => null, setItem: () => {} };
const P = __dirname + '/../public/hillclimb/';
window.planck = require(P + 'vendor/planck.min.js');
for (const f of ['config', 'terrain', 'physics']) require(P + 'js/' + f + '.js');
const HC = window.HC, SEC = +process.argv[2] || 40;
const policy = process.argv[3] || 'smart'; // 'gas' = hold gas always; 'smart' = simple player that lets off gas when tilting back
for (const m of HC.MAPS) {
  const row = [];
  for (const v of HC.VEHICLES) {
    for (const L of [0, 5]) {
      const lv = { engine: L, suspension: L, tires: L, fuel: L };
      const t = new HC.Terrain(m); t.ensure(3000);
      const ph = new HC.Physics(t, v, lv, m);
      let end = 'time', time = 0, maxA = 0, airMax = 0, air = 0;
      const x0 = ph.chassis.getPosition().x;
      for (let i = 0; i < SEC * 60; i++) {
        const a = ph.chassis.getAngle();
        let gas = true, brake = false;
        if (policy === 'noob') { if (a > 0.9) { gas = false; brake = true; } }
        if (policy === 'smart') { if (a > 0.55) { gas = false; brake = !ph.grounded || a > 0.8; } if (a < -0.6 && !ph.grounded) gas = true; }
        ph.control(gas, brake, true); ph.step(1 / 60); time += 1 / 60;
        const anyG = ph.wheels.some(w => w.ground) || ph.chassisGround; if (!anyG) { air += 1 / 60; airMax = Math.max(airMax, air); } else air = 0;
        if (ph.headHit) { end = 'HEAD'; break; }
        if (Math.cos(a) < -0.2 && ph.chassis.getLinearVelocity().length() < 0.8) { end = 'FLIP'; break; }
        maxA = Math.max(maxA, Math.abs(a));
      }
      const d = ph.chassis.getPosition().x - x0;
      row.push(`${v.id}L${L}: ${d.toFixed(0).padStart(4)}m ${end.padEnd(4)} ${time.toFixed(0).padStart(3)}s v=${(d / time).toFixed(1)} air=${airMax.toFixed(1)}`);
    }
  }
  console.log(m.id.padEnd(9), '\n  ' + row.join('\n  '));
}
