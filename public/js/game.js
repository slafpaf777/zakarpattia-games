// Core gameplay: run state, controls, spawning, collisions, power-ups, chaser, cutscenes.
import * as THREE from 'three';
import * as Mod from './models.js';
import { M, glowSprite } from './materials.js';
import * as Ch from './characters.js';
import { GROUND_Y, SPAWN_Z, baked } from './world.js';
import { SPEED, INTRO_SEC, LANES, LOCATION_LEN, MILESTONE_LEN, PIG_TIME, EAGLE_TIME, FOG_TIME, LOCATIONS, DEBUG } from './config.js';

import { TYPE_OF, HEIGHT, CLEAR, halfOf, planRow, rowGap, prefill, PHYS } from './patterns.js';
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

class Pool { constructor(make) { this.make = make; this.free = []; } get() { const o = this.free.pop() || this.make(); o.visible = true; return o; } put(o) { o.visible = false; this.free.push(o); } }

export class Game {
  constructor(world, audio, ui) {
    this.world = world; this.audio = audio; this.ui = ui; this.scene = world.scene;
    this.state = 'menu';
    this.hero = Ch.makeHero(); this.scene.add(this.hero.root);
    this.officer = Ch.makeOfficer(); this.scene.add(this.officer.root);
    this.pig = Ch.makePig(); this.pig.root.visible = false; this.scene.add(this.pig.root);
    this.eagle = Ch.makeEagle(); this.eagle.root.visible = false; this.eagle.root.scale.setScalar(2.1); this.scene.add(this.eagle.root);
    this.actors = [this.hero, this.officer, this.pig, this.eagle];
    this.van = Mod.makeVan(); this.van.visible = false; this.scene.add(this.van);
    this.introTrain = new THREE.Group(); [0, 1, 2].forEach(i => { const c = Mod.makeTrainCar({ front: false, length: 13 }); c.position.z = -i * 13.4; c.rotation.y = 0; this.introTrain.add(c); });
    this.introTrain.visible = false; this.scene.add(this.introTrain);
    this.aura = Mod.makeFogPuff(0.35); this.aura.scale.setScalar(2.2); this.aura.visible = false; this.scene.add(this.aura);
    this.puffs = []; // transient fog puffs
    this.obsPools = {}; this.coinPool = new Pool(() => { const c = Mod.makeCoin(); this.scene.add(c); return c; });
    this.pickPools = { eagle: new Pool(() => this._pickupModel('eagle')), fog: new Pool(() => this._pickupModel('fog')) };
    this.babPool = new Pool(() => { const g = new THREE.Group(); const b = Ch.makeBabusia(); b.root.rotation.y = Math.PI / 2; g.add(b.root); const d = Ch.makeDog(); d.root.position.set(0.9, 0, -1.6); d.root.rotation.y = Math.PI / 2 + 0.5; g.add(d.root);
      b.play('Idle'); d.play('Idle'); this.actors.push(b, d); g.userData = { bab: b, dog: d }; this.scene.add(g); return g; });
    this.waterPool = new Pool(() => this._waterModel());
    this.obstacles = []; this.coins = []; this.pickups = []; this.events = [];
    this._v3 = new THREE.Vector3();
    this.resetIdle();
  }
  _pickupModel(kind) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 8, 32), M(kind === 'eagle' ? 0xffd34d : 0x9ad7ff, { emissive: kind === 'eagle' ? 0xffa000 : 0x4aa0ff, ei: 0.7 }));
    g.add(ring); g.add(glowSprite(kind === 'eagle' ? 0xffd060 : 0x9fd8ff, 3.2, 0.55));
    let m; if (kind === 'eagle') { const a = Ch.makeEagle(); a.play('Fly', { ts: 0.8 }); this.actors.push(a); m = a.root; m.scale.setScalar(0.75); m.position.y = -0.3; g.userData.actor = a; }
    else { m = Mod.makeFogPuff(0.85); m.scale.setScalar(0.8); }
    g.add(m); g.userData.inner = m; this.scene.add(g); return g;
  }
  _waterModel() {
    const g = new THREE.Group();
    const mat = M(0x48b8ff, { unique: true, transparent: true, opacity: 0.8, emissive: 0x2a7fff, ei: 0.3 });
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 28), mat); puddle.rotation.x = -Math.PI / 2; puddle.scale.set(3.2, 2.4, 1); puddle.position.y = 0.24; g.add(puddle);
    const stream = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(3.2, 1.5, 0), new THREE.Vector3(1.0, 2.6, 0), new THREE.Vector3(-1.4, 0.3, 0)), 16, 0.16, 8), mat);
    g.add(stream); g.userData = { puddle, stream };
    const drops = []; for (let i = 0; i < 10; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), mat); g.add(d); drops.push(d); }
    g.userData.drops = drops; this.scene.add(g); return g;
  }
  obsPool(kind) {
    return this.obsPools[kind] || (this.obsPools[kind] = new Pool(() => {
      if (kind === 'rollinglog') { const o = Mod.makeObstacle('log'); o.userData.roll = o.children[0]; o.traverse((m) => { if (m.isMesh) m.castShadow = true; }); this.scene.add(o); return o; } // not baked: it rolls
      const o = baked('obs_' + kind, () => (kind === 'train' ? Mod.makeTrainCar({ front: true, length: 13 }) : Mod.makeObstacle(kind)), true); this.scene.add(o); return o; }));
  }

  // ---------------- lifecycle ----------------
  resetIdle() {
    for (const list of [this.obstacles, this.coins, this.pickups, this.events]) { for (const it of list) it.pool.put(it.obj); list.length = 0; }
    this.world.clearScenery(); this.world.setLocation('station', true); this.world.decorate(20, SPAWN_Z, true);
    const H = this.hero.root; H.position.set(0, GROUND_Y, 0); H.rotation.set(0, 0, 0); H.visible = true;
    this.hero.play('Idle', { fade: 0 });
    this.officer.root.visible = false; this.van.visible = false; this.pig.root.visible = false; this.eagle.root.visible = false; this.aura.visible = false;
    this.camPos = new THREE.Vector3(0, 3.2, 5.6); this.camLook = new THREE.Vector3(0, 1.2, -10);
    this.world.setDark(0); this.tunnelOn = false;
    this._setHeroOpacity(1);
    this.world.camera.position.copy(this.camPos); this.world.camera.lookAt(this.camLook);
  }
  start(runId) {
    this.resetIdle();
    this.runId = runId;
    const d0 = DEBUG.startDist;
    Object.assign(this, {
      state: 'intro', t: 0, runT: 0, dist: d0, speed: 0, coinCount: 0, doorClosed: false, engineOn: false, saidGo: false, lane: 1, x: 0, y: 0, vy: 0, slideT: 0, stumbleT: 0,
      chaserGap: 2.2, pigT: 0, eagleT: 0, fogT: 0, invulnT: 0, phase: 0, caughtT: 0, bump: 0,
      nextSpawnAt: d0 + 1e9, shake: 0, landK: 0, lastLaneT: -9, jumpBuf: 0, fovK: 0, nextPickupAt: d0 + rnd(350, 600), nextBabAt: d0 + 80, locIdx: Math.floor(d0 / LOCATION_LEN) % LOCATIONS.length,
      nextMilestone: (Math.floor(d0 / MILESTONE_LEN) + 1) * MILESTONE_LEN, introStage: 0, ended: false, wasAir: false, slideStart: false,
    });
    this.world.setLocation(LOCATIONS[this.locIdx].id, true);
    if (this.locIdx !== 0) { this.world.clearScenery(); this.world.decorate(20, SPAWN_Z); }
    this.nextTunnel = this.nextMilestone; this._maybeTunnel(); // after clearScenery (it resets the tunnel)
    this.ui.setLocation(LOCATIONS[this.locIdx].name);
    this.introTrain.visible = true; this.introTrain.position.set(0, GROUND_Y, -14); this.trainV = 0;
    this.officer.root.visible = true; this.hero.play('Run', { ts: 0.6 }); this.officer.play('Run');
    if (DEBUG.skipIntro) { this.t = INTRO_SEC - 0.01; this.introTrain.visible = false; }
    this.audio.horn();
    this.ui.banner('Електричка рушає!', 'Ти не встиг…', 1600);
  }

  // ---------------- input ----------------
  input(action) {
    if (this.state !== 'run') return;
    const flying = this.eagleT > 0;
    if (action === 'left' || action === 'right') {
      const nl = Math.max(0, Math.min(2, this.lane + (action === 'left' ? -1 : 1)));
      if (nl === this.lane) { this._stumble('side'); return; }
      if (!flying && this._blockAt(nl)) { this._stumble('side'); return; }
      this.lane = nl; this.lastLaneT = this.t; this.audio.sfx('lane');
    } else if (action === 'up') {
      if (flying) return;
      if (this.y < 0.05 || this.slideT > 0) this._jump();
      else this.jumpBuf = PHYS.jumpBuffer; // pressed just before landing -> jump on touchdown
    } else if (action === 'down') {
      if (flying) return;
      if (this.y > 0.05) { this.vy = Math.min(this.vy, PHYS.fastFallV); this.jumpBuf = 0; } // slam down
      if (this.slideT <= 0) this.slideStart = true; this.slideT = PHYS.slideT; this.audio.sfx('slide');
    } else if (action === 'pig') {
      this.ui.tryPig();
    }
  }
  _jump() { this.slideT = 0; this.vy = PHYS.jumpV; this.y = Math.max(this.y, 0.01); this.jumpBuf = 0; this.audio.sfx('jump'); }
  _land(v) { // touchdown: camera dip/shake scaled by impact speed; buffered jump fires immediately
    const k = Math.min(1, v / 26); this.landK = Math.max(this.landK, 0.25 + k * 0.75); this.shake = Math.max(this.shake, 0.05 + k * 0.12);
    if (k > 0.3) this.audio.sfx('land');
    if (this.jumpBuf > 0) this._jump();
  }
  mountPig() {
    if (this.state !== 'run' || this.pigT > 0) return false;
    this.pigT = PIG_TIME; this.pig.root.visible = true; this.pig.play('Walk', { ts: 2.4 }); this._puff(this.x, 0.8, 0); this.audio.sfx('oink');
    this.ui.banner('Свиня!', '30 секунд верхи', 1100); return true;
  }
  _blockAt(lane) {
    for (const o of this.obstacles) if (o.type === 'block' && o.lane === lane && Math.abs(o.obj.position.z) < o.half + 0.6) return true;
    return false;
  }

  // ---------------- spawning ----------------
  _spawnObstacle(kind, lane, z, vz = 0) {
    const pool = this.obsPool(kind), obj = pool.get();
    obj.position.set(LANES[lane], GROUND_Y, z); obj.rotation.set(0, 0, 0);
    const o = { obj, pool, kind, type: TYPE_OF[kind], lane, half: halfOf(kind), hit: false, near: false, height: HEIGHT[kind] || 0, clear: CLEAR[kind] ?? 0.8, vz };
    this.obstacles.push(o); return o;
  }
  _coinLine(lane, z0, n, arc = false, y0 = 0.9) {
    for (let i = 0; i < n; i++) {
      const obj = this.coinPool.get(), z = z0 - i * 2.4;
      let y = y0; if (arc) { const k = (i / (n - 1)) * 2 - 1; y = y0 + (1 - k * k) * 1.7; }
      obj.position.set(LANES[lane], GROUND_Y + y, z);
      this.coins.push({ obj, pool: this.coinPool, lane, y });
    }
  }
  _liveObs() { return this.obstacles.filter((o) => o.type !== 'water').map((o) => ({ lane: o.lane, type: o.type, kind: o.kind, z: o.obj.position.z, half: o.half, vz: o.vz })); }
  _planCtx(spawnZ) { return { loc: LOCATIONS[this.locIdx].id, v: Math.max(this.speed, SPEED.v0), v0: SPEED.v0, vmax: SPEED.vmax, spawnZ, live: this._liveObs() }; }
  _placeRow(row) {
    for (const it of row.items) {
      const o = this._spawnObstacle(it.kind, it.lane, it.z, it.vz || 0);
      if (o.vz) { // oncoming: clear coins in its lane, warn with the horn (trains)
        for (let i = this.coins.length - 1; i >= 0; i--) { const c = this.coins[i]; if (c.lane === it.lane && c.obj.position.z > it.z) { c.pool.put(c.obj); this.coins.splice(i, 1); } }
        if (it.kind === 'train') this.audio.horn(0.5);
      }
    }
    for (const c of row.coins) this._coinLine(c.lane, c.z, c.n, !!c.arc);
  }
  _spawnRow() {
    const row = planRow(Math.random, this._planCtx(SPAWN_Z));
    this._placeRow(row);
    this.nextSpawnAt = this.dist + row.extent + rowGap(Math.random, Math.max(this.speed, SPEED.v0));
  }
  _prefill() { this.nextSpawnAt = this.dist + prefill(Math.random, this._planCtx(SPAWN_Z), (row) => this._placeRow(row)); }
  _spawnPickup() {
    const kind = Math.random() < 0.5 ? 'eagle' : 'fog', pool = this.pickPools[kind], obj = pool.get();
    const lane = Math.floor(Math.random() * 3); obj.position.set(LANES[lane], GROUND_Y + 1.1, SPAWN_Z + 12);
    this.pickups.push({ obj, pool, kind, lane });
  }
  _spawnBabusia() {
    const pool = this.babPool, obj = pool.get();
    obj.position.set(LANES[2] + 2.1, GROUND_Y, SPAWN_Z + 5);
    const b = obj.userData.bab; b.bucket.rotation.set(0, 0, 0); b.bucket.position.set(0, 0.95, -0.42); obj.userData.dog.play('Idle', { fade: 0 });
    this.events.push({ obj, pool, kind: 'babusia', stage: 0 });
    this.nextSpawnAt = Math.max(this.nextSpawnAt, this.dist + 30);
    this._coinLine(0, SPAWN_Z + 12, 8);
  }
  _pour(ev) {
    const pool = this.waterPool, obj = pool.get();
    obj.position.set(LANES[1] + 0.8, GROUND_Y, ev.obj.position.z); obj.userData.t = 0;
    obj.userData.stream.visible = true;
    const o = { obj, pool, kind: 'water', type: 'water', lanes: [1, 2], half: 2.2, hit: false };
    this.obstacles.push(o); this.audio.sfx('splash');
  }

  // ---------------- collisions ----------------
  _heroLane() { let best = 0; for (let i = 1; i < 3; i++) if (Math.abs(this.x - LANES[i]) < Math.abs(this.x - LANES[best])) best = i; return best; }
  _collide() {
    const lane = this._heroLane();
    const ghost = this.eagleT > 0 || this.fogT > 0 || this.invulnT > 0 || DEBUG.god;
    for (const o of this.obstacles) {
      if (o.hit) continue;
      const z = o.obj.position.z;
      if (Math.abs(z) > o.half + 0.35) continue;
      const inLane = o.lanes ? o.lanes.includes(lane) : o.lane === lane;
      if (!inLane) { // near miss: an oncoming mover, or a block you just dodged, passing in the next lane
        if (!o.near && o.type === 'block' && Math.abs(o.lane - lane) === 1 && Math.abs(z) < o.half && (o.vz || this.t - this.lastLaneT < 0.45)) {
          o.near = true; this.shake = Math.max(this.shake, o.vz ? 0.22 : 0.12); this.audio.sfx('whoosh'); }
        continue;
      }
      if (o.type === 'jump' && !o.near && this.y >= o.clear && this.y < o.clear + 0.35) { o.near = true; this.shake = Math.max(this.shake, 0.06); }
      let hit = false;
      if (o.type === 'jump') hit = this.y < o.clear;
      else if (o.type === 'slide') hit = this.slideT <= 0 && this.y < 2.6;
      else if (o.type === 'block') hit = this.y < o.height;
      else if (o.type === 'water') hit = this.y < 1.2;
      if (!hit) continue;
      o.hit = true;
      if (ghost) continue;
      if (this.pigT > 0) { this.pigT = 0; this.pig.root.visible = false; this._puff(this.x, 1, 0); this.audio.sfx('poof'); this.invulnT = 1.2; this.ui.banner('Свиню загублено!', 'далі пішки', 1100); continue; }
      if (o.type === 'block') { this._caught('crash'); return; }
      this._stumble(o.type === 'water' ? 'water' : 'hit');
      if (this.state !== 'run') return;
    }
  }
  _stumble(why) {
    if (DEBUG.god || this.state !== 'run') return;
    if (why === 'side') { this.bump = 0.35; this.audio.sfx('stumble'); if (this.stumbleT <= 0) { this.stumbleT = 5; return; } else { this._caught('side'); return; } }
    if (this.invulnT > 0) return;
    this.audio.sfx('stumble'); this.bump = 0.5; this.shake = Math.max(this.shake || 0, 0.18);
    if (why === 'water') this.ui.banner('Хлюп!', 'мокрий, але живий', 900);
    if (this.stumbleT > 0) { this._caught(why); return; }
    this.stumbleT = 6; this.invulnT = 0.6;
  }
  _caught(why) {
    if (this.state !== 'run') return;
    this.state = 'caught'; this.caughtT = 0; this.caughtWhy = why; this.shake = why === 'crash' ? 0.45 : 0.2;
    this.audio.sfx(why === 'crash' ? 'crash' : 'stumble'); this.audio.stopMusic();
    this.pig.root.visible = false; this.pigT = 0; this.eagle.root.visible = false; this.aura.visible = false; this._setHeroOpacity(1);
    this.hero.play('Hit', { loop: false, fade: 0.08 }); this.officer.play('Run');
    const lane = this._heroLane(); this.vanSide = lane === 0 ? 1 : -1; // van parks in the neighbouring lane, door facing the hero
    this.van.visible = true; this.van.rotation.set(0, this.vanSide > 0 ? Math.PI : 0, 0); this.van.position.set(this.x + this.vanSide * 2.45, GROUND_Y, this.vanSide > 0 ? -34 : 26);
    for (const o of this.obstacles) if (Math.abs(o.obj.position.z) < 18 && o.type === 'block') o.obj.visible = false; // clear the stage
    this.van.userData.door.position.z = 0.4; this.vanPhase = 0;
    this.officer.root.visible = true;
  }

  // ---------------- per-frame ----------------
  update(dt) {
    if (this.state === 'paused') return;
    if (this.state === 'menu' || this.state === 'over') { this._idle(dt); this._animate(dt); return; }
    this.t += dt;
    if (this.state === 'intro') this._intro(dt);
    else if (this.state === 'run') this._run(dt);
    else if (this.state === 'caught') this._caughtUpdate(dt);
    this._puffsUpdate(dt);
    this._camera(dt);
    this._animate(dt);
  }
  _animate(dt) { // advance every visible skinned actor, then layer procedural poses on the hero
    for (const a of this.actors) { if (!a.root.visible || (a.root.parent && !a.root.parent.visible)) continue; a.resetPose(); a.update(dt); }
    if ((this.state === 'run' || this.state === 'intro') && this.hero.root.visible && this.hero.curName === 'Run') this.hero.straighten(0.65);
    if (this.officer.root.visible && this.officer.curName === 'Run') this.officer.straighten(0.5);
    if (this.state === 'run' && this.hero.root.visible) {
      if (this.eagleT > 0) Ch.poseHang(this.hero, this.t); else if (this.pigT > 0 && !(this.slideT > 0 && this.y < 0.3)) Ch.poseRide(this.hero);
    }
  }
  _idle(dt) {
    this.idleT = (this.idleT || 0) + dt;
    if (this.state === 'menu') { // slow attract-mode camera orbit
      const a = Math.sin(this.idleT * 0.3) * 0.35;
      this.world.camera.position.set(Math.sin(a) * 3.4, 1.55, Math.cos(a) * 3.4 - 0.4);
      this.world.camera.lookAt(0, 1.05, -0.6);
      this.hero.root.rotation.y = Math.PI; // face the camera
      const w = Math.floor(this.idleT / 6) % 3 === 2; this.hero.play(w ? 'Wave' : 'Idle', { fade: 0.35 });
      this.world.update(dt, 0);
    }
  }
  _intro(dt) {
    const k = this.t / INTRO_SEC;
    this.speed = SPEED.v0 * Math.min(1, k * 1.3);
    const dz = this.speed * dt;
    this.world.update(dt, dz * 0.6);
    for (const list of [this.obstacles, this.coins]) for (const it of list) it.obj.position.z += dz * 0.6;
    this.trainV += dt * 9; this.introTrain.position.z -= (this.trainV) * dt;
    this.phase += dt * (6 + 8 * k);
    this.hero.root.rotation.y = 0; this.hero.play('Run', { ts: 0.7 + k * 0.5 });
    this.officer.root.position.set(0.4, GROUND_Y, this.chaserGap);
    this.officer.play('Run', { ts: 0.7 + k * 0.5 });
    if (this.introStage === 0 && this.t > 1.4) { this.introStage = 1; this.ui.banner('Наздоганяй!', 'ТЦК вже на хвості', 1500); this.audio.say('Стій!', { pitch: 0.7 }); }
    if (this.t >= INTRO_SEC) {
      this.state = 'run'; this.runT = 0; this.speed = SPEED.v0; this.stumbleT = 3.5; // chaser starts close
      this._prefill(); // obstacles from the first second
      this.audio.startMusic();
    }
  }
  _run(dt) {
    this.runT += dt;
    this.speed = Math.min(SPEED.vmax, SPEED.v0 + SPEED.accel * this.runT);
    const dz = this.speed * dt;
    this.dist += dz;
    this.audio.setTempoFromSpeed(this.speed, SPEED.v0, SPEED.vmax);
    this.world.update(dt, dz);
    if (this.introTrain.visible) { this.trainV += dt * 6; this.introTrain.position.z -= this.trainV * dt; if (this.introTrain.position.z < -260) this.introTrain.visible = false; }

    // location / milestones
    const li = Math.floor(this.dist / LOCATION_LEN) % LOCATIONS.length;
    if (li !== this.locIdx) { this.locIdx = li; this.world.setLocation(LOCATIONS[li].id); this.ui.setLocation(LOCATIONS[li].name); this.ui.banner(LOCATIONS[li].name, `${Math.floor(this.dist / 1000)} км позаду`, 1800); this.nextBabAt = this.dist + 120; }
    if (this.dist >= this.nextMilestone) { this.audio.horn(); this.ui.banner(`${this.nextMilestone / 1000} км!`, 'Ту-ту! Тунель — тримайся!', 2200); this.nextMilestone += MILESTONE_LEN; }
    this._maybeTunnel(); this._tunnelLight(dt);

    // spawning
    if (this.dist >= this.nextSpawnAt) this._spawnRow();
    if (this.dist >= this.nextPickupAt) { this._spawnPickup(); this.nextPickupAt = this.dist + rnd(380, 700); }
    if (LOCATIONS[this.locIdx].id === 'village' && this.dist >= this.nextBabAt) { this._spawnBabusia(); this.nextBabAt = this.dist + rnd(320, 520); }
    if (this.eagleT > 0 && Math.random() < dt * 4) { const c = this.coinPool.get(); const l = this.lane; c.position.set(LANES[l], GROUND_Y + 5.6, SPAWN_Z + 40); this.coins.push({ obj: c, pool: this.coinPool, lane: l, y: 5.6 }); }

    // move world objects
    for (const list of [this.obstacles, this.coins, this.pickups, this.events]) {
      for (let i = list.length - 1; i >= 0; i--) { const it = list[i]; it.obj.position.z += dz + (it.vz || 0) * dt;
        if (it.vz && it.obj.userData.roll) it.obj.userData.roll.rotation.x -= (this.speed + it.vz) * dt / 0.4;
        if (it.kind === 'pit' && it.obj.position.z - (it.half || 0) > 0.6) it.obj.visible = false; // v6: passed pit would fill the bottom of the screen as a brown blob
        if (it.obj.position.z - (it.half || 0) > 14) { it.pool.put(it.obj); list.splice(i, 1); } }
    }

    // timers
    for (const k of ['pigT', 'eagleT', 'fogT', 'invulnT', 'stumbleT', 'slideT', 'bump', 'jumpBuf']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    if (this.pigT === 0 && this.pig.root.visible) { this.pig.root.visible = false; this._puff(this.x, 1, 0); this.ui.banner('Свиня втомилась', '', 900); }
    if (this.eagleT === 0 && this.eagle.root.visible) { this.eagle.root.visible = false; this.invulnT = Math.max(this.invulnT, 0.8); }
    if (this.fogT === 0 && this.aura.visible) { this.aura.visible = false; this._setHeroOpacity(1); }

    // hero kinematics
    this.x = damp(this.x, LANES[this.lane], PHYS.laneK, dt);
    if (this.eagleT > 0) { this.y = damp(this.y, 5.2, 4, dt); this.vy = 0; }
    else if (this.y > 0 || this.vy > 0) { // asymmetric gravity: snappy rise, faster fall
      const vyIn = this.vy; this.vy -= (this.vy > 0 ? PHYS.gUp : PHYS.gDown) * dt; this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; this._land(-vyIn); }
    }
    const ride = this.pigT > 0 ? 0.02 : 0, H = this.hero.root;
    H.position.set(this.x, GROUND_Y + this.y + ride, 0);
    H.rotation.set(0, (LANES[this.lane] - this.x) * -0.12, Math.sin(this.bump * 30) * this.bump * 0.4 + (LANES[this.lane] - this.x) * -0.06); // lean into the switch
    this.phase += dt * (this.speed * 0.95);
    // animation state (authored clips; procedural ride/hang layers are applied after the mixer in _animate)
    const runTs = 0.9 + (this.speed - SPEED.v0) / (SPEED.vmax - SPEED.v0) * 0.55;
    const air = this.y > 0.05 && this.eagleT <= 0;
    if (this.eagleT > 0) this.hero.play('JumpLoop', { fade: 0.2, ts: 0.6 });
    else if (this.slideT > 0 && this.y < 0.3) { this.hero.play('Roll', { fade: 0.08, ts: ((this.hero.clips.Roll || {}).duration || 1.3) / 0.8, loop: false, restart: this.slideStart }); this.slideStart = false; }
    else if (this.pigT > 0) this.hero.play('Ride', { fade: 0.15 });
    else if (air) this.hero.play('JumpLoop', { fade: 0.12, ts: 1.0 }); // airborne loop from the animation library
    else this.hero.play('Run', { ts: runTs, fade: 0.12 });
    if (!air && this.hero.curName === 'Run' && this.hero.cur) this.hero.cur.timeScale = runTs;
    this.wasAir = air;
    if (this.pigT > 0) {
      this.pig.root.position.set(this.x, GROUND_Y + this.y, 0.05); this.pig.root.rotation.set(Math.sin(this.phase * 1.2) * 0.04, 0, 0);
      if (this.slideT > 0 && this.y < 0.3) { H.position.y -= 0.25; }
      const pa = this.pig.cur; if (pa) pa.timeScale = 1.6 + this.speed * 0.06;
    }
    if (this.eagleT > 0) { this.eagle.root.position.set(this.x, H.position.y + 0.4, 0.05); if (this.eagle.curName !== 'Fly') this.eagle.play('Fly', { ts: 1.1 }); }
    if (this.fogT > 0) { this.aura.position.set(this.x, H.position.y + 1, 0); this.aura.rotation.y += dt * 2; this._setHeroOpacity(0.4 + Math.sin(this.t * 10) * 0.08); }
    else if (this.invulnT > 0) H.visible = Math.floor(this.t * 14) % 2 === 0; else H.visible = true;

    // coins & pickups
    for (const c of this.coins) {
      if (c.obj.visible === false) continue;
      c.obj.rotation.y += dt * 4;
      const z = c.obj.position.z;
      if (Math.abs(z) < 0.9 && Math.abs(c.obj.position.x - this.x) < 1.0) {
        const top = this.y + (this.slideT > 0 ? 1.0 : 2.1), cy = c.y;
        if (cy > this.y - 0.4 && cy < top + 0.4) { c.obj.visible = false; this.coins.splice(this.coins.indexOf(c), 1); c.pool.put(c.obj); this.coins_add(1); break; }
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]; p.obj.rotation.y += dt * 2; p.obj.position.y = GROUND_Y + 1.1 + Math.sin(this.t * 3 + i) * 0.15;
      if (Math.abs(p.obj.position.z) < 1 && Math.abs(p.obj.position.x - this.x) < 1.1 && this.y < 2.5) {
        p.pool.put(p.obj); this.pickups.splice(i, 1); this.audio.sfx('power');
        if (p.kind === 'eagle') { this.eagleT = EAGLE_TIME; this.eagle.root.visible = true; this.slideT = 0; this.audio.sfx('eagle'); this.ui.banner('Орел!', 'політай трохи', 1100); }
        else { this.fogT = FOG_TIME; this.aura.visible = true; this.ui.banner('Туман!', 'тебе не видно', 1100); }
      }
    }
    // babusia events
    for (const ev of this.events) {
      const z = ev.obj.position.z, b = ev.obj.userData.bab, d = ev.obj.userData.dog;
      if (ev.stage === 0 && z > -Math.max(55, this.speed * 3.2)) { ev.stage = 1; this.ui.bubble('Куди поспішаєш?!', ev.obj, 2200); this.audio.say('Куди поспішаєш?', { pitch: 1.6, rate: 1.15 }); this.audio.sfx('bark'); setTimeout(() => this.audio.sfx('bark'), 700); d.play('Attack', { ts: 1.2 }); }
      if (ev.stage === 1 && z > -Math.max(30, this.speed * 1.9)) { ev.stage = 2; this._pour(ev); }
      if (ev.stage >= 2) { const bk = b.bucket; bk.rotation.x = damp(bk.rotation.x, -1.9, 6, dt); bk.position.z = damp(bk.position.z, -0.62, 6, dt); bk.position.y = damp(bk.position.y, 1.25, 6, dt); }
    }
    for (const o of this.obstacles) if (o.kind === 'water') {
      const u = o.obj.userData; u.t += dt;
      u.stream.visible = u.t < 0.9; u.stream.scale.setScalar(Math.min(1, u.t * 3));
      u.puddle.scale.set(Math.min(3.2, 0.5 + u.t * 6), Math.min(2.4, 0.4 + u.t * 4.5), 1);
      u.drops.forEach((dr, i) => { const tt = (u.t * 1.6 + i / 10) % 1; dr.visible = u.t < 1.4; dr.position.set(2.8 - tt * 4.4 + Math.sin(i) * 0.3, 0.3 + Math.sin(tt * Math.PI) * 2.2, Math.cos(i * 2) * 0.8); });
    }

    // chaser
    const targetGap = this.stumbleT > 0 ? 1.8 : 15;
    this.chaserGap = damp(this.chaserGap, targetGap, this.stumbleT > 0 ? 3 : 0.6, dt);
    const O = this.officer.root; O.visible = this.chaserGap < 12;
    if (O.visible) {
      O.position.set(damp(O.position.x, this.x + (this.lane === 2 ? -0.8 : 0.8), 5, dt), GROUND_Y, this.chaserGap);
      const swing = this.chaserGap < 2.6 && Math.sin(this.t * 2.2) > 0.6;
      if (swing) this.officer.play('Punch', { fade: 0.12, ts: 1.3 }); else this.officer.play('Run', { ts: runTs * 0.98, fade: 0.15 });
    }
    this._collide();
    this.ui.hud(this);
    if (DEBUG.autoplay) this._autopilot();
  }
  speedLines() { if (this.state !== 'run' || this.darkK > 0.5) return 0; if (this.eagleT > 0) return 0.6; return Math.max(0, Math.min(1, (this.speed - 20) / 14)) * 0.8; }
  coins_add(n) { this.coinCount += n; this.audio.sfx('coin'); }
  _caughtUpdate(dt) {
    const c = this.caughtT += dt;
    this.speed = damp(this.speed, 0, 3, dt);
    const dz = this.speed * dt; this.world.update(dt, dz);
    for (const list of [this.obstacles, this.coins, this.pickups, this.events]) for (const it of list) it.obj.position.z += dz;
    // officer runs up and grabs
    this.chaserGap = damp(this.chaserGap, 0.95, 4, dt);
    const O = this.officer.root, H = this.hero.root;
    O.visible = true; if (c < 1.3) O.position.set(damp(O.position.x, this.x - this.vanSide * 0.6, 5, dt), GROUND_Y, this.chaserGap);
    if (c < 1.1) this.officer.play('Run', { ts: Math.max(0.3, 1.2 - c) });
    else { this.officer.play('Punch', { loop: false, fade: 0.15 }); O.rotation.y = damp(O.rotation.y, this.vanSide * 0.9, 4, dt); }
    // hero: stumble, then shoved into the van
    this.y = Math.max(0, this.y + (this.vy -= 30 * dt) * dt);
    if (c < 1.3) { H.rotation.set(0, Math.min(1, c) * 0.8, 0); H.position.set(this.x, GROUND_Y + this.y, 0); }
    if (c > 0.35 && c < 1.3) this.hero.play('Idle', { fade: 0.25 }); // short Hit_Chest clip clamps on an arms-out frame
    // van drives in from behind and stops beside the hero
    const v = this.van;
    if (c < 1.1) v.position.z = damp(v.position.z, 0.2 * -this.vanSide, 4.5, dt);
    if (c > 0.9 && c < 1.3) v.userData.door.position.z = damp(v.userData.door.position.z, 1.75, 10, dt);
    if (c >= 1.3 && c < 2.3) {
      const k = (c - 1.3) / 1.0;
      this.hero.play('Walk', { ts: 1.6, fade: 0.2 });
      const s = this.vanSide; H.rotation.set(0, -s * 1.57, 0);
      H.position.set(this.x + (v.position.x - s * 1.1 - this.x) * k, GROUND_Y + Math.sin(k * Math.PI) * 0.5 + k * 0.45, -0.4 * s * k);
      O.position.x = damp(O.position.x, H.position.x - s * 0.9, 6, dt);
    }
    if (c >= 2.3 && !this.doorClosed) { this.doorClosed = true; H.visible = false; this.audio.sfx('door'); }
    if (c >= 2.3 && c < 2.7) v.userData.door.position.z = damp(v.userData.door.position.z, 0.4, 14, dt);
    if (c >= 2.7) { this.vanPhase += dt * 9; v.position.z += (this.vanSide > 0 ? 1 : -1) * this.vanPhase * dt; if (!this.engineOn) { this.engineOn = true; this.audio.sfx('engine'); } }
    if (c >= 2.8 && !this.saidGo) { this.saidGo = true; this.ui.caught(); this.audio.say('Їдь, їдь!', { pitch: 0.75, rate: 0.9 }); }
    if (c >= 5.2 && !this.ended) { this.ended = true; this.doorClosed = this.engineOn = this.saidGo = false; this.state = 'over'; this.ui.gameOver(this); }
  }
  _camera(dt) {
    const cam = this.world.camera;
    let px, py, pz, lx, ly, lz;
    if (this.state === 'caught') { const s = this.vanSide; px = Math.max(-2.6, Math.min(2.6, this.x - s * 1.8)); py = 3.0; pz = 6.2; lx = this.x + s * 1.2; ly = 1.0; lz = -0.6; }
    else if (this.state === 'intro') { const k = Math.min(1, this.t / INTRO_SEC); px = this.x * 0.5; py = 2.2 + k * 0.9; pz = 4.0 + k * 1.5; lx = 0; ly = 1.3 - k * 0.1; lz = -10; }
    else { px = this.x * 0.8; py = 3.1 + this.y * 0.5; pz = 5.5; lx = this.x * 0.85; ly = 1.2 + this.y * 0.6; lz = -10; }
    const k = this.state === 'caught' ? 2 : 8;
    this.camPos.set(damp(this.camPos.x, px, k, dt), damp(this.camPos.y, py, k, dt), damp(this.camPos.z, pz, k, dt));
    this.camLook.set(damp(this.camLook.x, lx, k, dt), damp(this.camLook.y, ly, k, dt), damp(this.camLook.z, lz, k, dt));
    cam.position.copy(this.camPos);
    // feel: landing dip, shake (landing / near miss / crash), FOV widening with speed, slight roll into lane changes
    this.landK = damp(this.landK || 0, 0, 9, dt); cam.position.y -= this.landK * 0.22;
    this.shake = Math.max(0, (this.shake || 0) - dt * 0.9); const sh = this.shake, tt = (this.t || 0) * 47;
    if (sh > 0) { cam.position.x += Math.sin(tt) * sh * 0.5; cam.position.y += Math.sin(tt * 1.37 + 1) * sh * 0.4; }
    cam.lookAt(this.camLook);
    if (this.state === 'run') cam.rotateZ((LANES[this.lane] - this.x) * 0.012);
    const fovT = this.state === 'run' ? 60 + 9 * Math.max(0, Math.min(1, (this.speed - SPEED.v0) / (SPEED.vmax - SPEED.v0))) + (this.eagleT > 0 ? 4 : 0) : 60;
    this.fovK = damp(this.fovK || 60, fovT, 2, dt); if (Math.abs(cam.fov - this.fovK) > 0.05) { cam.fov = this.fovK; cam.updateProjectionMatrix(); }
  }
  _setHeroOpacity(a) { this.hero.setOpacity(a); }
  // ---- tunnel every 5 km: spawn so that the entrance reaches the runner exactly at the milestone ----
  _maybeTunnel() {
    const ahead = this.nextTunnel - this.dist;
    if (ahead <= -SPAWN_Z && ahead > -5) { this.world.spawnTunnel(-ahead, 6); this.nextTunnel += MILESTONE_LEN; }
    else if (ahead <= -5) this.nextTunnel += MILESTONE_LEN;
  }
  _tunnelLight(dt) {
    const T = this.world.tunnel; let target = 0, lamp = 0;
    if (T) {
      const inside = T.z0 > -2 && T.z0 - T.len < 4;
      target = inside ? 1 : (T.z0 > -26 && T.z0 <= -2 ? (T.z0 + 26) / 24 * 0.55 : 0);
      if (inside) { const ph = ((T.z0 % 10) + 10) % 10; lamp = 25 + 70 * Math.exp(-Math.pow((ph - 5) / 2.2, 2)); } // lamps every 10 m sweep past
    }
    this.darkK = damp(this.darkK || 0, target, 5, dt); this.world.setDark(this.darkK);
    const L = this.world.tunnelLight; L.intensity = lamp * this.darkK; L.position.set(this.x, 4.4, -1.2);
  }
  _puff(x, y, z) {
    const p = this.puffPool ? this.puffPool.pop() : null;
    const o = p || Mod.makeFogPuff(0.8); if (!p) this.scene.add(o);
    o.visible = true; o.position.set(x, GROUND_Y + y, z); o.scale.setScalar(0.5); o.userData.t = 0; this.puffs.push(o);
  }
  _puffsUpdate(dt) {
    this.puffPool = this.puffPool || [];
    for (let i = this.puffs.length - 1; i >= 0; i--) { const o = this.puffs[i]; o.userData.t += dt; const t = o.userData.t; o.scale.setScalar(0.5 + t * 3.5); o.position.y += dt * 0.8;
      if (t > 0.6) { o.visible = false; this.puffs.splice(i, 1); this.puffPool.push(o); } }
  }
  // screen position of a point above an object (flat world: plain projection)
  screenPos(obj, yOff = 2.0) {
    const v = this._v3.set(0, yOff, 0); (obj.root || obj).localToWorld(v);
    v.project(this.world.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, visible: v.z < 1 };
  }
  _autopilot() { // test helper (?auto): dodge obstacles roughly
    const lane = this.lane;
    const ahead = (l, maxZ) => this.obstacles.filter(o => !o.hit && (o.lanes ? o.lanes.includes(l) : o.lane === l) && o.obj.position.z < 2 && o.obj.position.z > -maxZ);
    const near = ahead(lane, this.speed * 0.55 + 4);
    if (!near.length) return;
    const o = near.sort((a, b) => b.obj.position.z - a.obj.position.z)[0];
    if (o.type === 'block' || o.type === 'water') { for (const l of [lane - 1, lane + 1]) if (l >= 0 && l <= 2 && !ahead(l, 16).some(x => x.type === 'block') && !this._blockAt(l)) { this.input(l < lane ? 'left' : 'right'); return; } }
    if (o.type === 'jump' && o.obj.position.z > -this.speed * 0.3) this.input('up');
    if (o.type === 'slide' && o.obj.position.z > -this.speed * 0.3 && this.slideT <= 0) this.input('down');
  }
}
