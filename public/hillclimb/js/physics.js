'use strict';
// planck.js world: streamed terrain chains + vehicle (chassis, wheel joints with spring suspension + motor, head sensor)
(function (HC) {
  const pl = window.planck, V = pl.Vec2;
  const CHUNK = 40, STEP = 0.5;

  class Physics {
    constructor(terrain, vdef, lv, map) {
      this.t = terrain; this.map = map; this.vdef = vdef;
      this.world = new pl.World({ gravity: V(0, -10 * (map.gravity || 1)) });
      this.chunks = new Map();
      this.headHit = false;
      // back wall so you can't fall off the start
      const wall = this.world.createBody({ type: 'static', position: V(-3, terrain.hs(0)) });
      wall.createFixture(pl.Box(0.5, 30), { friction: 0.5 });
      wall.setUserData({ ground: true });
      this.streamTo(0);
      this.buildVehicle(vdef, lv);
      this.world.on('begin-contact', (c) => {
        const a = c.getFixtureA(), b = c.getFixtureB();
        const ua = a.getUserData(), ub = b.getUserData();
        const ga = a.getBody().getUserData(), gb = b.getBody().getUserData();
        if ((ua === 'head' && gb && gb.ground) || (ub === 'head' && ga && ga.ground)) this.headHit = true;
      });
    }
    streamTo(x) {
      const first = Math.floor((x - 50) / CHUNK), last = Math.floor((x + 110) / CHUNK);
      for (let i = Math.max(0, first); i <= last; i++) if (!this.chunks.has(i)) this.makeChunk(i);
      for (const [i, b] of this.chunks) if (i < first - 1) { this.world.destroyBody(b); this.chunks.delete(i); }
    }
    makeChunk(i) {
      const x0 = i * CHUNK, pts = [];
      for (let x = x0 - (i === 0 ? 6 : 0); x <= x0 + CHUNK + 1e-6; x += STEP) pts.push(V(x, this.t.hs(x)));
      const b = this.world.createBody({ type: 'static' });
      const ch = pl.Chain(pts, false);
      if (i > 0) ch.setPrevVertex(V(x0 - STEP, this.t.hs(x0 - STEP)));
      ch.setNextVertex(V(x0 + CHUNK + STEP, this.t.hs(x0 + CHUNK + STEP)));
      b.createFixture(ch, { friction: this.map.friction, restitution: 0 });
      b.setUserData({ ground: true });
      this.chunks.set(i, b);
    }
    buildVehicle(v, lv) {
      const w = this.world, x0 = 4, y0 = this.t.hs(x0) + 1.15;
      const grp = -1;
      const ch = this.chassis = w.createBody({ type: 'dynamic', position: V(x0, y0), angularDamping: 0.15 });
      const fx = { density: v.density, friction: 0.6, filterGroupIndex: grp };
      // collision hull per vehicle (y-up, relative to chassis origin)
      const hulls = {
        jeep: [[[-1.55, -0.3], [1.55, -0.3], [1.55, 0.15], [0.6, 0.25], [-1.55, 0.3]], [[-1.35, 0.25], [-0.95, 0.25], [-0.95, 0.95], [-1.25, 0.95]]],
        viz: [[[-1.55, -0.3], [1.45, -0.3], [1.45, 0.25], [-1.55, 0.35]], [[0.75, 0.2], [1.4, 0.2], [1.3, 0.6], [0.8, 0.6]]],
        tractor: [[[-1.1, -0.25], [1.55, -0.35], [1.55, 0.35], [0.0, 0.45], [-1.1, 0.25]], [[-1.15, 0.3], [-0.95, 0.3], [-0.95, 1.65], [-1.15, 1.65]]],
        moto: [[[-1.0, -0.2], [1.0, -0.2], [1.05, 0.15], [-0.95, 0.25]]],
      }[v.id];
      for (const poly of hulls) ch.createFixture(pl.Polygon(poly.map(p => V(p[0], p[1]))), fx);
      // driver body (light) + head that ends the run when it touches the ground
      ch.createFixture(pl.Box(0.18, 0.3, V(v.head.x - 0.05, v.head.y - 0.5), 0), { density: 0.4, filterGroupIndex: grp });
      const hf = ch.createFixture(pl.Circle(V(v.head.x, v.head.y), v.head.r), { density: 0.3, friction: 0.3, filterGroupIndex: grp });
      hf.setUserData('head');
      // centre of mass a bit lower => more stable, like a real car
      const md = { mass: 0, center: V(), I: 0 }; ch.getMassData(md);
      md.center = V(md.center.x, md.center.y - 0.3 * (v.id === 'moto' ? 0.5 : 1)); ch.setMassData(md);

      const eng = lv.engine, sus = lv.suspension, tir = lv.tires;
      this.torque = v.torque * (1 + 0.13 * eng * (this.map.torqueMul ? 0.5 : 1)) * (this.map.torqueMul || 1); // Moon: torque scaled with gravity so full gas doesn't backflip
      this.maxSpeed = v.maxSpeed * (1 + 0.045 * eng);
      this.wheels = []; this.joints = [];
      for (const wd of v.wheels) {
        const wb = w.createBody({ type: 'dynamic', position: V(x0 + wd.x, y0 + wd.y), angularDamping: 0.4 });
        wb.createFixture(pl.Circle(wd.r), { density: v.wheelDensity, friction: v.grip * (1 + 0.075 * tir) * (this.map.snow ? 1 + 0.04 * tir : 1), restitution: 0.05, filterGroupIndex: grp });
        const j = w.createJoint(pl.WheelJoint({
          enableMotor: true, maxMotorTorque: 0, motorSpeed: 0,
          frequencyHz: v.freq * (1 + 0.05 * sus), dampingRatio: Math.min(0.95, v.damp + 0.025 * sus),
        }, ch, wb, wb.getPosition(), V(0, 1)));
        this.wheels.push({ b: wb, r: wd.r, drive: wd.drive, def: wd, ground: false });
        this.joints.push(j);
      }
      this.airTorque = v.airTorque * (this.map.airMul || 1);
    }
    // input: gas, brake (booleans), hasFuel
    control(gas, brake, hasFuel) {
      const ch = this.chassis;
      const fwdV = ch.getLinearVelocity().x;
      this.grounded = this.wheels.some(w => w.ground);
      // low gravity (Moon): traction control cuts drive torque while the nose lifts, otherwise full gas wheelies straight into a backflip
      let tc = 1;
      if (this.map.torqueMul && this.grounded) {
        const p = ch.getPosition(), rel = ch.getAngle() - Math.atan(this.t.slope(p.x)), av = ch.getAngularVelocity();
        if (rel > 0.18 && av > -0.3) tc = Math.max(0.08, 1 - (rel - 0.18) / 0.3 - Math.max(0, av) * 0.25);
      }
      for (let i = 0; i < this.wheels.length; i++) {
        const w = this.wheels[i], j = this.joints[i];
        if (gas && hasFuel) {
          j.enableMotor(true);
          j.setMotorSpeed(-this.maxSpeed);
          j.setMaxMotorTorque(tc * this.torque * (0.15 + 0.85 * w.drive) * (w.drive > 0 ? 1 : 0.0001));
        } else if (brake) {
          j.enableMotor(true);
          if (fwdV > 0.8) { j.setMotorSpeed(0); j.setMaxMotorTorque(this.torque * 1.6); }
          else { j.setMotorSpeed(hasFuel ? this.maxSpeed * 0.35 : 0); j.setMaxMotorTorque(this.torque * (hasFuel ? 0.55 : 1.2) * Math.max(w.drive, 0.3)); }
        } else {
          j.enableMotor(true); j.setMotorSpeed(0); j.setMaxMotorTorque(0.35); // rolling resistance
        }
      }
      // rotation control: in the air gas tilts back / brake tilts forward (HCR feel). small effect on the ground too.
      const I = ch.getInertia();
      const k = (this.grounded ? 0.06 : 1) * this.airTorque * 9;
      if (gas && hasFuel) ch.applyTorque(I * k * (this.grounded ? tc : 1), true);
      if (brake) ch.applyTorque(-I * k, true);
    }
    step(dt) {
      this.world.step(dt, 8, 3);
      for (const w of this.wheels) {
        w.ground = false;
        for (let ce = w.b.getContactList(); ce; ce = ce.next) {
          const ud = ce.other.getUserData();
          if (ce.contact.isTouching() && ud && ud.ground) { w.ground = true; break; }
        }
      }
      let chg = false;
      for (let ce = this.chassis.getContactList(); ce; ce = ce.next) {
        const ud = ce.other.getUserData();
        if (ce.contact.isTouching() && ud && ud.ground) { chg = true; break; }
      }
      this.chassisGround = chg;
      this.streamTo(this.chassis.getPosition().x);
    }
  }
  HC.Physics = Physics;
})(window.HC);
