// Skinned glTF characters (CC0, see CREDITS.txt): loading, cloning, animation mixing and small
// procedural pose layers (pig ride / eagle hang / leap) on top of the authored clips.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.module.js';
import { clone as skClone } from '../vendor/SkeletonUtils.js';
import { M, stripeTex, canvasTex, smoothGeo } from './materials.js';

const FILES = { dog: 'dog', pig: 'pig', eagle: 'eagle' };
// Quaternius Universal Base Characters + Modular Outfits (Fantasy) + Universal Animation Library (all CC0)
const UBC = { outfit_m: 'outfit_m', outfit_ranger: 'outfit_ranger', outfit_f: 'outfit_f', head_m: 'head_m', head_f: 'head_f', hair_m: 'hair_m', anims: 'anims' };
export const ASSETS = {};
export async function loadCharacters(onProgress) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const jobs = [...Object.keys(FILES).map((n) => [n, `models/${FILES[n]}.glb?v=4`]), ...Object.keys(UBC).map((n) => [n, `models/ubc/${UBC[n]}.glb?v=4`])];
  // byte-weighted progress (anims.glb alone is ~0.5 MB; counting files made the bar jump and stall)
  const got = jobs.map(() => 0), tot = jobs.map(() => 60000);
  const report = () => { let a = 0, b = 0; for (let i = 0; i < jobs.length; i++) { a += got[i]; b += tot[i]; } onProgress && onProgress(Math.min(1, a / b)); };
  await Promise.all(jobs.map(async ([n, url], i) => {
    ASSETS[n] = await loader.loadAsync(url, (e) => { if (e.lengthComputable && e.total) tot[i] = e.total; got[i] = e.loaded; report(); });
    got[i] = tot[i];
    for (const c of ASSETS[n].animations) c.name = c.name.replace(/^.*\|/, '');
    if (SMOOTH.has(n)) ASSETS[n].scene.traverse((o) => { if (o.isMesh) smoothGeo(o.geometry); });
    report();
  }));
  // assemble body templates: outfit (owns the skeleton) + head + hair, all re-bound to one skeleton
  ASSETS.hero = assemble('outfit_m', ['head_m', 'hair_m']);
  ASSETS.officer = assemble('outfit_ranger', ['head_m']);
  ASSETS.babusia = assemble('outfit_f', ['head_f']);
}
// UAL clip names -> the names the game uses
const ALIAS = { Run: 'Sprint_Loop', Jog: 'Jog_Fwd_Loop', Roll: 'Roll', Idle: 'Idle_Loop', IdleN: 'Idle_Loop', Wave: 'Idle_Talking_Loop', Standing: 'Idle_Talking_Loop',
  Punch: 'Punch_Cross', Jab: 'Punch_Jab', Hit: 'Hit_Chest', Walk: 'Walk_Loop', Push: 'Push_Loop', Ride: 'Driving_Loop', Sit: 'Sitting_Idle_Loop', Death: 'Death01',
  Interact: 'Interact', JumpStart: 'Jump_Start', JumpLoop: 'Jump_Loop', JumpLand: 'Jump_Land', Crouch: 'Crouch_Fwd_Loop' };
function assemble(mainName, partNames) {
  const main = ASSETS[mainName], scene = skClone(main.scene); const bones = {};
  scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  for (const pn of partNames) {
    const part = skClone(ASSETS[pn].scene); const list = []; part.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
    for (const m of list) {
      const sk = m.skeleton, nb = sk.bones.map((b) => bones[b.name] || bones.root);
      const skel = new THREE.Skeleton(nb, sk.boneInverses.map((x) => x.clone()));
      m.removeFromParent(); scene.add(m); m.bind(skel, m.bindMatrix); m.userData.part = pn;
    }
  }
  // the animation library's pelvis height differs a little from this body: rescale root/pelvis translation tracks
  const ap = ASSETS.anims.scene.getObjectByName('pelvis'), mp = bones.pelvis;
  const k = ap && mp && Math.abs(ap.position.y) > 1e-6 ? mp.position.y / ap.position.y : 1;
  const clips = ASSETS.anims.animations.map((c) => { const cc = c.clone();
    for (const t of cc.tracks) if (/\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k;
    return cc; });
  return { scene, animations: clips };
}

// The source models are flat-shaded low-poly; weld + recompute normals for a smoother, less faceted look.
const SMOOTH = new Set(['pig', 'eagle']);
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
const _s1 = new THREE.Quaternion(), _s2 = new THREE.Quaternion(), _s3 = new THREE.Quaternion(), _s4 = new THREE.Quaternion(), _s5 = new THREE.Quaternion(), _s6 = new THREE.Quaternion();
const STRAIGHT = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'];
// Re-dye a textured PBR material while keeping its fabric detail: t = { color, k (0..1), skin (flat colour, drops the albedo map) }
function applyTint(m, t) {
  if (t.flat !== undefined) { m.map = null; m.color.setHex(t.flat); m.needsUpdate = true; return; }
  const col = new THREE.Color(t.color), k = t.k ?? 0.85, gain = t.gain ?? 2.1;
  const soft = t.soft ?? 0, mid = t.mid ?? 0.45; // soft: squash texture contrast (hides painted laces/embroidery -> plain modern fabric)
  m.onBeforeCompile = (sh) => { sh.uniforms.uTint = { value: col }; sh.uniforms.uTintK = { value: k }; sh.uniforms.uGain = { value: gain };
    sh.uniforms.uSoft = { value: soft }; sh.uniforms.uMid = { value: mid };
    sh.fragmentShader = 'uniform vec3 uTint; uniform float uTintK; uniform float uGain; uniform float uSoft; uniform float uMid;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n float lum_ = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); lum_ = mix(lum_ * uGain, uMid, uSoft); diffuseColor.rgb = mix(diffuseColor.rgb, clamp(lum_, 0.0, 1.4) * uTint, uTintK);'); };
  m.customProgramCacheKey = () => 'tint' + col.getHexString() + k + gain + soft + mid;
}

export class Actor {
  // height: target standing height in metres; recolor: {materialName: hex}; clipsFrom: reuse another asset's clips (same rig)
  constructor(name, { height, recolor = {}, tint = null, clipsFrom = null, rough = 0.78, pbr = false } = {}) {
    const src = ASSETS[name];
    this.model = skClone(src.scene);
    this.root = new THREE.Group(); this.pivot = new THREE.Group();
    this.root.add(this.pivot); this.pivot.add(this.model); this.pivot.rotation.y = Math.PI; // glTF faces +Z, we run towards -Z
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.model);
    const s = height / Math.max(0.01, box.max.y - box.min.y);
    this.model.scale.multiplyScalar(s); this.model.position.y = -box.min.y * s;
    this.mats = []; this.bones = {}; this.meshes = [];
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
        const list = Array.isArray(o.material) ? o.material : [o.material];
        const cl = list.map((m) => { const c = m.clone(); if (recolor[m.name] !== undefined) c.color.setHex(recolor[m.name]);
          if (!pbr) { c.roughness = Math.max(c.roughness ?? 1, rough); c.metalness = 0; }
          if (tint) { const t = tint(o.name, m.name); if (t) applyTint(c, t); }
          this.mats.push(c); return c; });
        o.material = Array.isArray(o.material) ? cl : cl[0];
        this.meshes.push(o);
      }
    });
    this.rest = Object.values(this.bones).map((b) => [b, b.quaternion.clone(), b.position.clone()]);
    // bind-pose orientation of each bone in the character's own frame (for straighten())
    this.root.updateMatrixWorld(true); const inv = this.pivot.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.restRel = {}; for (const n in this.bones) this.restRel[n] = inv.clone().multiply(this.bones[n].getWorldQuaternion(new THREE.Quaternion()));
    this.mixer = new THREE.AnimationMixer(this.model);
    this.clips = {}; for (const c of (clipsFrom ? ASSETS[clipsFrom] : src).animations) this.clips[c.name] = c;
    this.actions = {}; this.cur = null; this.curName = '';
  }
  play(name, { fade = 0.18, loop = true, ts = 1, restart = false, at = null } = {}) {
    const clip = this.clips[name] || this.clips[ALIAS[name]]; if (!clip) return null;
    const a = this.actions[name] || (this.actions[name] = this.mixer.clipAction(clip));
    a.timeScale = ts;
    if (this.cur === a && !restart) return a;
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop;
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); if (at !== null) a.time = at; a.play();
    if (this.cur && this.cur !== a) { if (fade > 0) this.cur.crossFadeTo(a, fade, false); else this.cur.stop(); }
    this.cur = a; this.curName = name; return a;
  }
  update(dt) { this.mixer.update(dt); }
  // Remove part of the authored torso twist (yaw about the vertical axis) so the runner faces straight down the track.
  straighten(k = 0.6, names = STRAIGHT) {
    this.root.updateMatrixWorld(true);
    const pq = this.pivot.getWorldQuaternion(_s1), pqi = _s2.copy(pq).invert();
    for (const n of names) {
      const b = this.bones[n]; if (!b) continue;
      const rel = _s3.copy(pqi).multiply(b.getWorldQuaternion(_s4));
      const d = _s5.copy(rel).multiply(_s6.copy(this.restRel[n]).invert());
      const yaw = 2 * Math.atan2(d.y, d.w); if (Math.abs(yaw) < 1e-4) continue;
      const corr = _s6.setFromAxisAngle(AX.y, -k * yaw);
      const newWorld = _s4.copy(pq).multiply(corr.multiply(rel));
      b.quaternion.copy(b.parent.getWorldQuaternion(_s5).invert().multiply(newWorld));
      b.updateMatrixWorld(true);
    }
  }
  resetPose() { for (const [b, q, p] of this.rest) { b.quaternion.copy(q); b.position.copy(p); } } // procedural layers must not accumulate
  rot(bone, axis, ang) { const b = this.bones[bone]; if (b && ang) b.quaternion.multiply(_q.setFromAxisAngle(AX[axis], ang)); }
  setOpacity(a) { for (const m of this.mats) { m.transparent = a < 1; m.opacity = a; m.depthWrite = a >= 1; } }
  attach(boneName, obj) { (this.bones[boneName] || this.model).add(obj); return obj; }
}

// ---------- Hero (Quaternius Universal Base Character head + Peasant outfit, re-dyed to modern colours) ----------
const SKIN = 0xc99378, HAIR = { color: 0x4a2f1c, k: 0.96, gain: 1.6 };
export function makeHero() {
  const h = new Actor('hero', { height: 1.78, pbr: true, tint: (mesh, mat) => {
    if (/Regular_Male/.test(mat)) return { flat: SKIN };
    if (/Hair/.test(mat)) return HAIR;
    // v6: plain modern clothes instead of the peasant look - flattened texture so the laces/stitching vanish
    if (/Body|Arms/.test(mesh)) return { color: 0x4a5866, k: 1.0, gain: 1.9, soft: 0.7, mid: 0.62 };  // slate-grey hoodie
    if (/Legs/.test(mesh)) return { color: 0x4f6f9f, k: 1.0, gain: 4.2, soft: 0.45, mid: 0.6 };     // jeans
    if (/Feet/.test(mesh)) return { color: 0x34363b, k: 1.0, gain: 1.8, soft: 0.55, mid: 0.5 };     // plain black boots
    return null; } });
  // small travel backpack (original touch)
  const pack = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 8, 16), M(0x2c3e5c, { rough: 0.8 })); body.scale.set(1.25, 1, 0.6); pack.add(body);
  const pocket = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.04, 6, 12), M(0x1f2d45, { rough: 0.75 })); pocket.scale.set(1.2, 1, 0.5); pocket.position.set(0, -0.07, -0.055); pack.add(pocket);
  for (const sx of [-1, 1]) { const strap = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 16, Math.PI * 0.9), M(0x1a1d22, { rough: 0.8 })); strap.rotation.set(0, Math.PI / 2, -0.15); strap.position.set(sx * 0.09, 0.02, 0.09); pack.add(strap); }
  pack.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  attachWorld(h, 'spine_03', pack, new THREE.Vector3(0, -0.06, -0.16)); h.pack = pack;
  return h;
}
// Attach a prop to a bone at an offset given in the character's own frame (x right, y up, z forward), upright.
export function attachWorld(actor, boneName, obj, offset) {
  const bone = actor.bones[boneName]; actor.root.updateMatrixWorld(true);
  const bp = bone.getWorldPosition(new THREE.Vector3());
  const q = actor.pivot.getWorldQuaternion(new THREE.Quaternion()).multiply(actor.model.quaternion);
  const p = bp.add(offset.clone().applyQuaternion(q));
  const ws = bone.getWorldScale(new THREE.Vector3());
  bone.worldToLocal(p); obj.position.copy(p);
  obj.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
  obj.scale.divideScalar(ws.x); bone.add(obj); return obj;
}
export function pinFeet() {} // (v3 rig had IK foot targets; the UBC rig has real foot bones)
export function poseRide(h) { // seated (Driving clip) + knees spread around the pig's back
  h.rot('thigh_l', 'z', 0.35); h.rot('thigh_r', 'z', -0.35);
}
export function poseHang(h, t) { // hanging under the eagle's talons: arms up, legs dangling
  h.rot('upperarm_l', HANG.axis, HANG.ang); h.rot('upperarm_r', HANG.axis, HANG.angR);
  h.rot('thigh_l', 'x', Math.sin(t * 5) * 0.25); h.rot('thigh_r', 'x', -Math.sin(t * 5) * 0.25);
}
export const HANG = { axis: 'z', ang: 1.5, angR: -1.5 }; // measured: hands end level with the top of the head

// ---------- ТЦК officer (Quaternius "SWAT", recoloured olive, peaked cap + striped baton) ----------
export function makeOfficer() { // Quaternius Ranger outfit re-dyed as olive field uniform + peaked cap + striped baton
  const o = new Actor('officer', { height: 1.86, pbr: true, tint: (mesh, mat) => {
    if (/Regular_Male/.test(mat)) return { flat: 0xbf8a6c };
    if (/Hair/.test(mat)) return { color: 0x2a2018, k: 0.96, gain: 1.4 };
    if (/Belt/.test(mesh)) return { color: 0x24221c, k: 0.9, gain: 1.4 };
    if (/Feet|Boots/.test(mesh)) return { color: 0x1d1c1a, k: 0.92, gain: 1.3 };
    if (/Superhero|Eyes/.test(mat)) return null;
    return { color: 0x5b6640, k: 0.85, gain: 1.8 }; } });
  const cap = new THREE.Group(); const capM = M(0x4f5a36, { rough: 0.85 });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.1, 0.075, 24), capM); crown.position.y = 0.04; cap.add(crown);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.118, 0.035, 24), capM); top.position.y = 0.09; top.scale.set(1, 1, 1.12); cap.add(top);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -1.0, 2.0), M(0x1b1b18, { rough: 0.4 })); visor.position.set(0, 0.005, 0.045); visor.rotation.x = 0.18; cap.add(visor);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.117, 0.117, 0.022, 24, 1, true), M(0x8a1f1f, { rough: 0.6 })); band.position.y = 0.02; cap.add(band);
  cap.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  attachWorld(o, 'Head', cap, new THREE.Vector3(0, 0.15, 0.005)); o.cap = cap;
  const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 12), M(0xffffff, { map: stripeTex('#ffffff', '#151515', 8), rough: 0.45 }));
  baton.material.map.rotation = Math.PI / 2; baton.castShadow = true;
  const holder = new THREE.Group(); baton.rotation.x = Math.PI / 2 - 0.3; baton.position.z = 0.2; holder.add(baton);
  attachWorld(o, 'hand_r', holder, new THREE.Vector3(0, -0.05, 0.03)); o.baton = baton;
  return o;
}

// ---------- Babusia (Quaternius "Woman", recoloured + headscarf, skirt, bucket) ----------
const scarfTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#b8202c'; g.fillRect(0, 0, w, h);
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, rad = 8 + r() * 10;
    g.fillStyle = ['#f2c14e', '#f6efe0', '#2f6b3a'][i % 3];
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.6, rad * 0.45, rad * 0.28, a, 0, 7); g.fill(); }
    g.fillStyle = '#3a1410'; g.beginPath(); g.arc(x, y, rad * 0.22, 0, 7); g.fill(); }
}, { repeat: [2, 2] });
export function makeBabusia() {
  const b = new Actor('babusia', { height: 1.6, pbr: true, tint: (mesh, mat) => {
    if (/Hair/.test(mat)) return { color: 0xb0aaa2, k: 0.9, gain: 1.3 };
    if (/Eyes|Superhero/.test(mat)) return null;
    if (/Arms/.test(mesh)) return { color: 0xf1ebdf, k: 0.9, gain: 1.35 };   // white blouse
    if (/Body/.test(mesh)) return { color: 0x2e4a2c, k: 0.9, gain: 1.8 };    // dark green bodice (keptar-like)
    if (/Feet/.test(mesh)) return { color: 0x2a201a, k: 0.9, gain: 1.4 };
    return { color: 0x5b2130, k: 0.9, gain: 1.6 }; } });
  const head = b.bones.Head; const hips = b.bones.pelvis;
  const hs = new THREE.Vector3(); (head || b.model).getWorldScale(hs);
  if (head) { // headscarf: smooth dome + knot
    const scarf = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), M(0xffffff, { map: scarfTex(), rough: 0.9 }));
    dome.scale.set(1.0, 1.08, 1.12); dome.rotation.x = -0.25; scarf.add(dome);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), M(0xb8202c)); knot.position.set(0, -0.12, 0.08); scarf.add(knot);
    scarf.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    attachWorld(b, head.name, scarf, new THREE.Vector3(0, 0.11, -0.005));
  }
  if (hips) { // long skirt + apron
    const ps = new THREE.Vector3(); hips.getWorldScale(ps);
    const prof = []; for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push(new THREE.Vector2(0.17 + t * 0.15 + Math.sin(t * Math.PI) * 0.015, -t * 0.78)); }
    const skirt = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), M(0x6e2433, { rough: 0.95, side: THREE.DoubleSide })); skirt.castShadow = true;
    attachWorld(b, hips.name, skirt, new THREE.Vector3(0, 0.06, 0));
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.33, 0.62, 16, 1, true, -0.7, 1.4), M(0xf1ead8, { rough: 0.95, side: THREE.DoubleSide }));
    attachWorld(b, hips.name, apron, new THREE.Vector3(0, -0.3, 0.012));
  }
  // bucket held in front with both hands (parented to the actor root so it can tip when pouring)
  const bucket = new THREE.Group();
  const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.28, 18, 1, true), M(0xaab4bc, { metal: 0.5, rough: 0.35, side: THREE.DoubleSide }));
  bucket.add(bk); const water = new THREE.Mesh(new THREE.CircleGeometry(0.16, 18), M(0x4aa3df, { rough: 0.1 })); water.rotation.x = -Math.PI / 2; water.position.y = 0.1; bucket.add(water);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.01, 6, 16, Math.PI), M(0x666666)); handle.position.y = 0.14; bucket.add(handle);
  bucket.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  bucket.position.set(0, 0.95, -0.42); b.root.add(bucket); b.bucket = bucket;
  return b;
}

export function makeDog() { return new Actor('dog', { height: 0.72 }); }
export function makePig() { const p = new Actor('pig', { height: 1.05 }); return p; }
export function makeEagle() { return new Actor('eagle', { height: 1.0 }); }
