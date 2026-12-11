// Scene, renderer, camera, lighting, CC0 sky panorama, layered Carpathian ridges with aerial perspective,
// endless track, per-location scenery and the 5-km tunnel.
import * as THREE from 'three';
import { M, noiseTex, canvasTex } from './materials.js';
import * as Mod from './models.js';
import { LANES } from './config.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { RGBELoader } from '../vendor/loaders/RGBELoader.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { QUALITY } from './quality.js';
import { pbr, triplanar, TEX } from './pbr.js';

// Bake a decorative model into one mesh per material (cuts draw calls ~5-10x for scenery).
const mergedCache = new Map();
export function bake(root, cast = false) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.visible || o.userData.outline) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(o.matrixWorld);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = cast; m.receiveShadow = false; out.add(m); list.forEach(g => g.dispose()); }
  return out;
}
// Shared baked template per type -> cheap clones (geometry shared on GPU)
export function baked(type, make, cast = false) {
  if (!mergedCache.has(type)) { const src = make(); const b = bake(src, cast); b.userData = { ...src.userData }; mergedCache.set(type, b); }
  const c = mergedCache.get(type).clone(); c.userData = { ...mergedCache.get(type).userData }; return c;
}

export const GROUND_Y = 0.18;
const CHUNK = 20, NCHUNK = 10;
export const SPAWN_Z = -165, DESPAWN_Z = 16;

// Own grade per location: hazy blue-green Carpathian day -> warm amber evening on the polonyna.
const PALETTES = {
  station:  { haze: 0xa9c2d9, grass: 0xdfe8c8, ballast: 0xd6d3cc, sun: 0xfff0d8, sunI: 2.6, hemiI: 0.75, envI: 0.55, skyMix: 0, forest: 0x37653a, meadow: 0x95a454, tint: 0xfff6ea, expo: 1.0 },
  village:  { haze: 0xb4cadb, grass: 0xe6efc6, ballast: 0xdcd6c8, sun: 0xfff2dc, sunI: 2.7, hemiI: 0.78, envI: 0.55, skyMix: 0, forest: 0x3b6a35, meadow: 0x9fae5a, tint: 0xfff4e4, expo: 1.02 },
  polonyna: { haze: 0xd9c2a8, grass: 0xf0e2b4, ballast: 0xe0d2bc, sun: 0xffc98e, sunI: 2.3, hemiI: 0.62, envI: 0.45, skyMix: 1, forest: 0x3e5530, meadow: 0xbba25c, tint: 0xffe6c8, expo: 0.98 },
};
const COLOR_KEYS = ['haze', 'grass', 'ballast', 'sun', 'forest', 'meadow', 'tint'], NUM_KEYS = ['sunI', 'hemiI', 'envI', 'skyMix', 'expo'];

// ---- tiny seeded value noise for terrain silhouettes ----
function makeNoise(seed) {
  const perm = new Uint8Array(512); let st = seed * 9973 + 1; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const h = (x, y) => perm[(perm[x & 255] + y) & 255] / 255;
  const n2 = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; };
  return (x, y, oct = 5) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { const v = n2(x * f, y * f); s += a * (1 - Math.abs(v * 2 - 1)); n += a; a *= 0.5; f *= 2.07; } return s / n; }; // ridged
}

const FAR_VS = `attribute float aH; varying vec3 vW; varying vec3 vN; varying float vH;
  #ifdef USE_VCOL
  attribute vec3 color; varying vec3 vC;
  #endif
  void main(){ vH = aH; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    #ifdef USE_VCOL
    vC = color;
    #endif
    gl_Position = projectionMatrix * viewMatrix * w; }`;
const FAR_FS = `uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uHaze; uniform float uHazeAmt; uniform vec3 uForest; uniform vec3 uMeadow; uniform float uTree; uniform float uDark;
  varying vec3 vW; varying vec3 vN; varying float vH;
  #ifdef USE_VCOL
  varying vec3 vC;
  #endif
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
  void main(){
    vec3 n = normalize(vN);
    #ifdef USE_VCOL
    vec3 col = vC;
    #else
    float tn = fbm(vW.xz * uTree);
    float speck = noise(vW.xz * uTree * 7.0);
    vec3 forest = mix(uForest * 0.62, uForest * 1.18, tn) * (0.82 + 0.36 * speck);
    float meadowMask = smoothstep(0.58, 0.78, vH + (fbm(vW.xz * 0.012) - 0.5) * 0.45);
    vec3 col = mix(forest, uMeadow * (0.85 + 0.3 * tn), meadowMask);
    float slope = 1.0 - n.y;
    col = mix(col, vec3(0.42, 0.40, 0.37), smoothstep(0.55, 0.8, slope) * 0.4);
    #endif
    float diff = max(dot(n, uSun), 0.0);
    col *= (0.5 + 0.95 * diff * uSunC);
    float haze = clamp(uHazeAmt + (1.0 - clamp(vH, 0.0, 1.0)) * 0.1, 0.0, 0.96);
    col = mix(col, uHaze, haze) * uDark;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

class Pool { constructor(make) { this.make = make; this.free = []; } get() { const o = this.free.pop() || this.make(); o.visible = true; return o; } put(o) { o.visible = false; this.free.push(o); } }


export class World {
  constructor(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY.dpr);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !QUALITY.post && dpr < 2, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = QUALITY.name === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping; this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1200);
    this.palette = { ...PALETTES.station }; this.palTarget = PALETTES.station;
    this.scene.fog = new THREE.Fog(this.palette.haze, 45, 210);
    this.dark = 0; // 0 = daylight, 1 = deep inside the tunnel
  }
  // scene construction runs after the PBR textures are loaded (main.js boot)
  build() {
    this._lights(); this._sky(); this._mountains(); this._track();
    this.items = []; // moving scenery {obj,pool}
    this.pools = {};
    this.tunnel = null;
    this.loc = 'station'; this.sceneryCursor = 0; this.palK = 1;
    this._applyPalette(1);
    if (QUALITY.post) this._post();
    this.resize();
  }
  // Post-processing (high/med tiers): HDR render -> (bloom) -> AgX tone map -> own colour grade, vignette, speed blur.
  _post() {
    const r = this.renderer, size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: QUALITY.msaa });
    const c = this.composer = new EffectComposer(r, rt);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (QUALITY.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.55, 0.92); c.addPass(this.bloom); }
    c.addPass(new OutputPass());
    this.gradePass = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uSpeed: { value: 0 }, uDark: { value: 0 }, uTime: { value: 0 }, uWarm: { value: new THREE.Color(1.04, 1.0, 0.94) }, uCool: { value: new THREE.Color(0.93, 0.98, 1.05) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uSpeed; uniform float uDark; uniform float uTime; uniform vec3 uWarm; uniform vec3 uCool; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 c = vec2(0.5, 0.42), d = vUv - c; float r = length(d);
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          // radial motion blur toward the vanishing point, only at the screen edges and only at speed
          float mb = uSpeed * smoothstep(0.18, 0.7, r) * 0.035;
          if (mb > 0.0005) { vec3 acc = col; for (int i = 1; i < 6; i++) acc += texture2D(tDiffuse, vUv - d * mb * float(i)).rgb; col = acc / 6.0; }
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 1.12);                                     // saturation
          col = mix(col * uCool, col * uWarm, smoothstep(0.15, 0.75, l));     // split toning: cool shadows, warm highlights
          col = col * col * (3.0 - 2.0 * col) * 0.32 + col * 0.68;            // gentle S-curve
          col *= 1.0 - smoothstep(0.42, 0.95, r) * (0.42 + 0.25 * uDark);     // vignette
          col += (hash(vUv * 731.0 + uTime) - 0.5) * 0.018;                  // fine film grain (hides banding)
          gl_FragColor = vec4(col, 1.0);
        }` });
    c.addPass(this.gradePass);
  }
  // CC0 sky panoramas (Poly Haven) + matching image-based lighting
  async loadSky() {
    const L = new THREE.TextureLoader();
    const load = (u) => new Promise((res, rej) => L.load(u, res, undefined, rej));
    const hdr = (u) => new Promise((res, rej) => new RGBELoader().load(u, res, undefined, rej));
    const [day, eve, env, envEve] = await Promise.all([load('textures/sky_day.jpg'), load('textures/sky_evening.jpg'), hdr('textures/sky_day_env.hdr'), hdr('textures/sky_evening_env.hdr')]);
    for (const t of [day, eve]) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; }
    this.skyMat.uniforms.tDay.value = day; this.skyMat.uniforms.tEve.value = eve; this.skyMat.uniforms.uReady.value = 1;
    // HDR image-based lighting (PMREM) from the same Poly Haven skies; rotated so the sun hint matches our sun light
    const pm = new THREE.PMREMGenerator(this.renderer);
    for (const t of [env, envEve]) t.mapping = THREE.EquirectangularReflectionMapping;
    this.envDay = pm.fromEquirectangular(env).texture; this.envEve = pm.fromEquirectangular(envEve).texture; pm.dispose(); env.dispose(); envEve.dispose();
    this.scene.environment = this.envDay; this.scene.environmentRotation.y = 0.15;
    this._applyPalette(1);
  }
  _lights() {
    // sun behind-right of the camera (matches the sun position in the sky panorama), so the runner is front-lit
    const az = 133 * Math.PI / 180, el = 46 * Math.PI / 180;
    this.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4f5a34, 0.75); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.copy(this.sunDir).multiplyScalar(22).add(new THREE.Vector3(0, 0, -4)); sun.castShadow = true;
    sun.shadow.mapSize.set(QUALITY.shadow, QUALITY.shadow); const c = sun.shadow.camera; c.left = -11; c.right = 11; c.top = 16; c.bottom = -14; c.near = 1; c.far = 60;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
    sun.target.position.set(0, 0, -4); this.scene.add(sun, sun.target);
    this.tunnelLight = new THREE.PointLight(0xffd59a, 0, 16, 1.6); this.tunnelLight.position.set(0, 4.5, -2); this.scene.add(this.tunnelLight);
  }
  _sky() {
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { tDay: { value: null }, tEve: { value: null }, uMix: { value: 0 }, uOff: { value: 0.22 }, uHaze: { value: new THREE.Color() }, uTint: { value: new THREE.Color(1, 1, 1) }, uDark: { value: 1 }, uReady: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDay; uniform sampler2D tEve; uniform float uMix; uniform float uOff; uniform vec3 uHaze; uniform vec3 uTint; uniform float uDark; uniform float uReady; varying vec3 vP;
        void main(){ vec3 d = normalize(vP);
          float u = fract(atan(d.x, -d.z) / 6.2831853 + uOff);
          float v = clamp(1.0 - (acos(clamp(d.y, -1.0, 1.0)) / 3.14159265) / 0.56, 0.004, 0.999);
          vec3 c = mix(vec3(0.33, 0.52, 0.78), uHaze, smoothstep(0.5, 0.0, d.y));
          if (uReady > 0.5) c = mix(texture2D(tDay, vec2(u, v)).rgb, texture2D(tEve, vec2(u, v)).rgb, uMix);
          c = mix(c, uHaze, smoothstep(0.16, -0.01, d.y) * 0.9);
          gl_FragColor = vec4(c * uTint * uDark, 1.0);
          #include <colorspace_fragment>
        }` });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), this.skyMat); sky.renderOrder = -10; sky.frustumCulled = false; this.scene.add(sky);
  }
  _farMat(hazeAmt, tree, vcol = false) {
    const m = new THREE.ShaderMaterial({ fog: false, defines: vcol ? { USE_VCOL: '' } : {},
      uniforms: { uSun: { value: this.sunDir }, uSunC: { value: new THREE.Color(1, 1, 1) }, uHaze: { value: new THREE.Color() }, uHazeAmt: { value: hazeAmt }, uForest: { value: new THREE.Color() }, uMeadow: { value: new THREE.Color() }, uTree: { value: tree }, uDark: { value: 1 } },
      vertexShader: FAR_VS, fragmentShader: FAR_FS });
    this.farMats.push(m); return m;
  }
  // Layered ridges: real height-fields with forest/meadow shading and aerial perspective (haze grows with distance).
  _mountains() {
    this.farMats = []; this.mtn = new THREE.Group();
    const layers = [
      { z: -600, depth: 240, amp: 200, base: -30, f: 0.0024, seed: 11, haze: 0.42, tree: 0.05 },
      { z: -440, depth: 170, amp: 120, base: -24, f: 0.0034, seed: 7, haze: 0.26, tree: 0.07 },
      { z: -320, depth: 130, amp: 95, base: -16, f: 0.005, seed: 3, haze: 0.13, tree: 0.11 },
      { z: -215, depth: 95, amp: 55, base: -8, f: 0.0075, seed: 5, haze: 0.05, tree: 0.17 },
      { z: -150, depth: 70, amp: 22, base: -4, f: 0.012, seed: 9, haze: 0.0, tree: 0.26, open: 1 },
    ];
    this.layerFns = [];
    layers.forEach((L, li) => {
      const noise = makeNoise(L.seed), W = 1700, nx = 170, nz = 14;
      const hAt = (x, zt) => { const env = Math.sin(Math.min(1, zt / 0.55) * Math.PI / 2) * (zt > 0.75 ? 1 - (zt - 0.75) * 1.6 : 1);
        const valley = 1 - (L.open ? 1.0 : 0.55) * Math.exp(-Math.pow(x / (L.open ? 70 : 130 + li * 60), 2)); // keep a lower saddle straight ahead so far ridges peek through
        return L.base + L.amp * env * valley * Math.pow(noise(x * L.f + 40, zt * 3 + L.seed, 5), 1.3) * 1.25; };
      this.layerFns.push({ hAt, L });
      const pos = [], hh = [], idx = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = -W / 2 + (i / nx) * W, zt = j / nz, y = hAt(x, zt);
        pos.push(x, y, L.z - zt * L.depth); hh.push(Math.max(0, (y - L.base) / (L.amp * 0.9)));
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b2 = a + nx + 1; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1)); g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, this._farMat(L.haze, L.tree)); mesh.renderOrder = -6 + li; mesh.frustumCulled = false; this.mtn.add(mesh);
    });
    // hazy valley floor between the track and the ridges
    const vf = new THREE.PlaneGeometry(2400, 700, 1, 1); vf.rotateX(-Math.PI / 2); vf.setAttribute('aH', new THREE.Float32BufferAttribute([0, 0, 0, 0], 1));
    const floor = new THREE.Mesh(vf, this._farMat(0.55, 0.2)); floor.position.set(0, -1.2, -520); floor.renderOrder = -7; this.mtn.add(floor);
    this._villages(); this._mist();
    this.scene.add(this.mtn);
  }
  // distant villages with a wooden church on the foothills (merged, vertex-coloured, hazed like the ridge they sit on)
  _villages() {
    const parts = []; const col = new THREE.Color();
    const add = (geo, x, y, z, ry, hex) => { geo.rotateY(ry); geo.translate(x, y, z); col.setHex(hex); const n = geo.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(n).fill(0.35), 1)); parts.push(geo.index ? geo.toNonIndexed() : geo); };
    const { hAt, L } = this.layerFns[2];
    let st = 77; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
    for (const cx of [-260, -120, 95, 230, 380, -400]) {
      const n = 7 + Math.floor(r() * 7);
      for (let k = 0; k < n; k++) {
        const x = cx + (r() - 0.5) * 70, zt = 0.18 + r() * 0.22, y = hAt(x, zt), z = L.z - zt * L.depth, ry = r() * 1.2 - 0.6;
        const w = 5 + r() * 3, d = 7 + r() * 3, h = 3.5 + r() * 1.5;
        add(new THREE.BoxGeometry(w, h, d), x, y + h / 2 - 0.5, z, ry, [0xf2eee4, 0xe9e0cf, 0xf5f1ea][k % 3]);
        const roof = new THREE.CylinderGeometry(0.01, w * 0.72, h * 0.8, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(1, 1, d / w);
        add(roof, x, y + h + h * 0.4 - 0.5, z, ry, [0x8a3b2a, 0x6b3f2e, 0x5a4a44][k % 3]);
      }
      // wooden church: tall tower with a dark spire
      const x = cx + 10, zt = 0.3, y = hAt(x, zt), z = L.z - zt * L.depth;
      add(new THREE.BoxGeometry(6, 8, 10), x, y + 3.5, z, 0, 0x6b4a33);
      add(new THREE.BoxGeometry(4, 9, 4), x, y + 11, z + 3, 0, 0x5e412d);
      const sp = new THREE.ConeGeometry(3, 9, 6); add(sp, x, y + 20, z + 3, 0, 0x2f2a28);
    }
    const g = mergeGeometries(parts, false); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this._farMat(0.2, 0.1, true)); m.renderOrder = -1; m.frustumCulled = false; this.mtn.add(m);
  }
  // soft valley mist banks between the ridge layers (painted fbm texture)
  _mist() {
    const tex = canvasTex(512, 128, (g, w, h) => {
      let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 220; i++) { const x = r() * w, y = h * (0.45 + (r() - 0.5) * 0.5), rad = 10 + r() * 34;
        const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      g.globalCompositeOperation = 'destination-in'; const fade = g.createLinearGradient(0, 0, w, 0); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.15, '#000'); fade.addColorStop(0.85, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = fade; g.fillRect(0, 0, w, h);
    });
    this.mistMats = []; this.mist = new THREE.Group();
    [[-300, 2, 900, 34, 0.32], [-400, 6, 1100, 46, 0.28], [-560, 12, 1300, 60, 0.26], [-230, 0, 700, 22, 0.25]].forEach(([z, y, w, h, o], i) => {
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: o, depthWrite: false, fog: false, color: 0xffffff, toneMapped: false });
      this.mistMats.push(m); const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set((i - 1.5) * 60, y, z); p.renderOrder = -5 + i; this.mist.add(p);
    });
    this.mtn.add(this.mist);
  }
  _track() {
    this.chunks = [];
    // PBR ground (Poly Haven "Leafy Grass") with macro variation so the tiling does not read; ballast "Gray Rocks"
    this.grassMat = pbr('grass', { repeat: [260 / 3.5, CHUNK / 4], normal: 0.8, macro: 0.9, env: 0.5 });
    this.ballastMat = pbr('ballast', { repeat: [1, 1], normal: 1.2, env: 0.6 });
    const sleeperMat = pbr('sleeper', { repeat: [1, 1], rot: Math.PI / 2, color: 0xb59a86, normal: 1.0, env: 0.5 });
    const railMat = pbr('rail', { repeat: [1, 20], color: 0x8a7a6c, metal: 0.6, rough: 1, normal: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 1, roughness: 0.28, envMapIntensity: 1.2 }); // polished running surface
    const clipMat = new THREE.MeshStandardMaterial({ color: 0x2b2826, metalness: 0.7, roughness: 0.6 });
    // ballast bed: trapezoid prism with world-scaled UVs (seamless across chunks)
    const bedGeo = (() => { const tw = 7.2, bw = 9.0, h = 0.32, z0 = -CHUNK / 2, z1 = CHUNK / 2;
      const P = [[-bw / 2, -0.2], [-tw / 2, 0.08], [tw / 2, 0.08], [bw / 2, -0.2]]; const pos = [], uv = [], idx = [];
      for (let k = 0; k < 3; k++) { const [x0, y0] = P[k], [x1, y1] = P[k + 1]; const base = pos.length / 3;
        for (const [x, y] of [[x0, y0], [x1, y1]]) for (const z of [z0, z1]) { pos.push(x, y, z); uv.push((x + (k === 1 ? 0 : y * 2)) / 1.6, z / (CHUNK / 12)); }
        idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
    // rail profile (foot, web, head) extruded along z
    const railShape = new THREE.Shape(); [[-0.075, 0], [0.075, 0], [0.075, 0.012], [0.012, 0.03], [0.012, 0.12], [0.036, 0.13], [0.036, 0.17], [-0.036, 0.17], [-0.036, 0.13], [-0.012, 0.12], [-0.012, 0.03], [-0.075, 0.012]].forEach(([x, y], i) => i ? railShape.lineTo(x, y) : railShape.moveTo(x, y));
    const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: CHUNK, bevelEnabled: false, steps: 1 }); railGeo.translate(0, 0, -CHUNK / 2);
    const headGeo = new THREE.BoxGeometry(0.07, 0.006, CHUNK);
    const sleeperGeo = new THREE.BoxGeometry(2.5, 0.16, 0.26);
    const clipGeo = new THREE.BoxGeometry(0.2, 0.04, 0.17);
    const groundGeo = new THREE.PlaneGeometry(260, CHUNK, 1, 1); groundGeo.rotateX(-Math.PI / 2);
    const tmp = new THREE.Object3D();
    const SPACING = CHUNK / 32; // sleepers every 0.625 m like a real track
    const rails = (() => { const r = [], h = []; for (const x of LANES) for (const sx of [-0.76, 0.76]) { r.push(railGeo.clone().translate(x + sx, 0.18, 0)); h.push(headGeo.clone().translate(x + sx, 0.353, 0)); }
      return [new THREE.Mesh(mergeGeometries(r), railMat), new THREE.Mesh(mergeGeometries(h), headMat)]; })();
    rails.forEach((m) => { m.receiveShadow = true; m.castShadow = QUALITY.name !== 'low'; });
    this.grassPatches = [];
    for (let i = 0; i < NCHUNK; i++) {
      const g = new THREE.Group();
      const ground = new THREE.Mesh(groundGeo, this.grassMat); ground.position.y = -0.04; ground.receiveShadow = true; g.add(ground);
      for (const x of LANES) { const bed = new THREE.Mesh(bedGeo, this.ballastMat); bed.position.x = x * 0.0; bed.receiveShadow = true; if (x === 0) g.add(bed); }
      const wideBed = g.children[1]; wideBed.scale.x = 1.55; // one bed under all three tracks
      const sl = new THREE.InstancedMesh(sleeperGeo, sleeperMat, LANES.length * 32); sl.receiveShadow = true; sl.castShadow = false;
      const cl = new THREE.InstancedMesh(clipGeo, clipMat, LANES.length * 32 * 2); cl.receiveShadow = true;
      let k = 0, kc = 0; for (const x of LANES) for (let j = 0; j < 32; j++) { const z = -CHUNK / 2 + SPACING / 2 + j * SPACING;
        tmp.position.set(x, 0.1 + ((j * 7 + Math.round(x) * 3 + 50) % 5) * 0.002, z); tmp.rotation.set(0, ((j * 13) % 7 - 3) * 0.004, 0); tmp.updateMatrix(); sl.setMatrixAt(k++, tmp.matrix);
        for (const sx of [-0.76, 0.76]) { tmp.position.set(x + sx, 0.2, z); tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); cl.setMatrixAt(kc++, tmp.matrix); } }
      g.add(sl, cl, rails[0].clone(), rails[1].clone());
      if (QUALITY.grass > 0) { const gp = this._grassPatch(i); g.add(gp); this.grassPatches.push(gp); }
      g.position.z = -i * CHUNK + CHUNK / 2;
      this.scene.add(g); this.chunks.push(g);
    }
  }
  // instanced grass clumps (own procedural blade texture), swaying in the wind, either side of the ballast
  _grassPatch(seed) {
    if (!this._grassGeo) {
      const tex = canvasTex(128, 128, (g, w, h) => {
        let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 46; i++) { const x = 8 + r() * (w - 16), hh = h * (0.45 + r() * 0.55), bend = (r() - 0.5) * 26;
          const c = 120 + r() * 80 | 0; g.strokeStyle = `rgb(${c * 0.7 | 0},${Math.min(255, c + 30)},${c * 0.4 | 0})`; g.lineWidth = 1.5 + r() * 2.2;
          g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + bend * 0.3, h - hh * 0.5, x + bend, h - hh); g.stroke(); }
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      const q1 = new THREE.PlaneGeometry(0.9, 0.55); q1.translate(0, 0.275, 0); const q2 = q1.clone().rotateY(Math.PI / 3); const q3 = q1.clone().rotateY(-Math.PI / 3);
      this._grassGeo = mergeGeometries([q1, q2, q3]);
      const m = this._grassMat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, color: 0xcfdcb0 });
      m.onBeforeCompile = (sh) => { sh.uniforms.uTime = this._wind = { value: 0 };
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.3; transformed.x += sin(uTime * 2.2 + ph) * 0.07 * transformed.y; transformed.z += cos(uTime * 1.7 + ph) * 0.04 * transformed.y;`);
        sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'); }; // lit like the ground
    }
    const n = QUALITY.grass, im = new THREE.InstancedMesh(this._grassGeo, this._grassMat, n); const tmp = new THREE.Object3D(), col = new THREE.Color();
    let st = seed * 7919 + 3; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const side = r() < 0.5 ? -1 : 1, x = side * (7.4 + Math.pow(r(), 1.6) * 22);
      tmp.position.set(x, -0.04, -CHUNK / 2 + r() * CHUNK); tmp.rotation.set(0, r() * 6.28, 0); const sc = 0.7 + r() * 0.9; tmp.scale.set(sc, sc * (0.8 + r() * 0.5), sc); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix);
      im.setColorAt(i, col.setHSL(0.17 + r() * 0.08, 0.3 + r() * 0.2, 0.6 + r() * 0.25)); }
    im.receiveShadow = true; im.frustumCulled = false; return im;
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight; this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
    const aspect = w / h; this.camera.aspect = aspect;
    // keep ~3 lanes + margins visible in portrait: horizontal FOV target ~ 62°
    const hfov = 58 * Math.PI / 180;
    let vfov = 2 * Math.atan(Math.tan(hfov / 2) / aspect) * 180 / Math.PI;
    this.camera.fov = Math.min(72, Math.max(50, vfov)); this.camera.updateProjectionMatrix();
  }
  setLocation(id, instant = false) {
    this.loc = id; this.palFrom = { ...this.palette }; this.palTarget = PALETTES[id]; this.palK = 0;
    if (instant) { this.palK = 1; this._applyPalette(1); }
  }
  _applyPalette(k) {
    const P = this.palette, T = this.palTarget, F = this.palFrom || this.palette;
    for (const key of COLOR_KEYS) P[key] = new THREE.Color(F[key]).lerp(new THREE.Color(T[key]), k).getHex();
    for (const key of NUM_KEYS) P[key] = F[key] + (T[key] - F[key]) * k;
    this._applyLight();
  }
  setDark(d) { if (Math.abs(d - this.dark) > 0.002) { this.dark = d; this._applyLight(); } }
  _applyLight() {
    const P = this.palette, d = this.dark, lit = 1 - d * 0.93;
    const haze = new THREE.Color(P.haze), darkHaze = new THREE.Color(0x14110d);
    const fogC = haze.clone().lerp(darkHaze, d);
    this.scene.fog.color.copy(fogC); this.scene.fog.near = 45 - d * 25; this.scene.fog.far = 210 - d * 120;
    this.grassMat.color.setHex(P.grass).lerp(new THREE.Color(0x4a443b), d); // grass reads as damp rock floor inside the tunnel
    this.ballastMat.color.setHex(P.ballast);
    for (const gp of this.grassPatches || []) gp.visible = QUALITY.grass > 0 && d < 0.5; // no grass inside the tunnel
    this.sun.color.setHex(P.sun); this.sun.intensity = P.sunI * (1 - d); this.hemi.intensity = P.hemiI * lit;
    this.scene.environmentIntensity = P.envI * (1 - d * 0.85);
    if (this.envDay) this.scene.environment = P.skyMix > 0.5 ? this.envEve : this.envDay;
    this.renderer.toneMappingExposure = P.expo;
    const u = this.skyMat.uniforms; u.uHaze.value.copy(haze); u.uMix.value = P.skyMix; u.uTint.value.setHex(P.tint); u.uDark.value = lit;
    const sunC = new THREE.Color(P.sun);
    for (const m of this.farMats) { m.uniforms.uHaze.value.copy(haze); m.uniforms.uForest.value.setHex(P.forest); m.uniforms.uMeadow.value.setHex(P.meadow); m.uniforms.uSunC.value.copy(sunC); m.uniforms.uDark.value = lit; }
    if (this.mistMats) for (const m of this.mistMats) m.color.copy(haze).lerp(new THREE.Color(0xffffff), 0.35);
  }
  // --- scenery ---
  pool(type) {
    if (!this.pools[type]) {
      const makers = {
        platform: () => baked('platform', () => Mod.makePlatformSet()), lamp: () => baked('lamp', () => Mod.makeLamp()),
        wagon: () => baked('wagon', () => Mod.makeTrainCar({ front: false, length: 14 })), stationBuilding: () => baked('stationBuilding', () => Mod.makeStationBuilding()),
        house0: () => baked('house0', () => Mod.makeHouse(0)), house1: () => baked('house1', () => Mod.makeHouse(1)), house2: () => baked('house2', () => Mod.makeHouse(2)),
        tree: () => baked('tree', () => Mod.makeTree(7)), fir: () => baked('fir', () => Mod.makeFir(11)),
        sunflowers: () => baked('sunflowers', () => Mod.makeSunflowers()), well: () => baked('well', () => Mod.makeWell()), church: () => baked('church', () => Mod.makeChurch()),
        stog: () => baked('stog', () => Mod.makeStogSmall()), kolyba: () => baked('kolyba', () => Mod.makeKolyba()),
        fence: () => baked('fence', () => Mod.makeObstacle('fence')), grove: () => baked('grove', () => Mod.makeGrove(3)), grove2: () => baked('grove2', () => Mod.makeGrove(8)),
        tportal: () => baked('tportal', () => Mod.makeTunnelPortal(), true), tseg: () => baked('tseg', () => Mod.makeTunnelSegment()),
      };
      this.pools[type] = new Pool(makers[type]);
    }
    return this.pools[type];
  }
  place(type, x, z, rotY = 0, scale = 1) {
    if (this.tunnel && type !== 'tportal' && type !== 'tseg' && z < this.tunnel.z0 + 8 && z > this.tunnel.z0 - this.tunnel.len - 8) return null; // keep the tunnel hill clear
    const p = this.pool(type), o = p.get(); o.position.set(x, 0, z); o.rotation.set(0, rotY, 0); o.scale.setScalar(scale);
    if (!o.parent) this.scene.add(o);
    this.items.push({ obj: o, pool: p }); return o;
  }
  // spawn decoration in the band [zFrom, zTo] (zTo < zFrom, both negative)
  decorate(zFrom, zTo, first = false) {
    const loc = this.loc; const R = Math.random, QT = QUALITY.trees;
    for (let z = zFrom; z > zTo; z -= CHUNK) {
      if (loc === 'station') {
        this.place('platform', LANES[0] - 3.05, z - CHUNK / 2); this.place('platform', LANES[2] + 3.05, z - CHUNK / 2, Math.PI);
        if (R() < 0.6) this.place('wagon', R() < 0.5 ? -10.5 : 10.5, z - CHUNK / 2 + (R() - 0.5) * 4);
        if (R() < 0.5 * QT) this.place('tree', (R() < 0.5 ? -1 : 1) * (15 + R() * 10), z - R() * CHUNK, R() * 6);
        if (R() < 0.35 * QT) this.place(R() < 0.5 ? 'grove' : 'grove2', (R() < 0.5 ? -1 : 1) * (32 + R() * 30), z - R() * CHUNK, R() * 6, 0.9 + R() * 0.5);
      } else if (loc === 'village') {
        for (const side of [-1, 1]) {
          const r = R();
          if (r < 0.55) this.place('house' + Math.floor(R() * 3), side * (11 + R() * 3), z - R() * 8, side < 0 ? 0 : Math.PI);
          else if (r < 0.62) this.place('church', side * 16, z - 8, side < 0 ? 0 : Math.PI);
          else if (r < 0.75) this.place('well', side * 8.5, z - R() * CHUNK, R() * 6);
          else this.place('sunflowers', side * (6.5 + R() * 2), z - R() * CHUNK);
          this.place('fence', side * 6.2, z - 4, Math.PI / 2); this.place('fence', side * 6.2, z - 6, Math.PI / 2);
          if (R() < 0.8 * QT) this.place('tree', side * (7.5 + R() * 9), z - 10 - R() * 8, R() * 6, 0.9 + R() * 0.4);
          if (R() < 0.35 * QT) this.place(R() < 0.5 ? 'grove' : 'grove2', side * (34 + R() * 28), z - R() * CHUNK, R() * 6, 0.9 + R() * 0.5);
        }
      } else {
        for (const side of [-1, 1]) {
          for (let k = 0; k < (R() < QT ? 3 : 2); k++) this.place('fir', side * (6 + R() * 16), z - R() * CHUNK, R() * 6, 0.9 + R() * 0.5);
          const r = R();
          if (r < 0.3) this.place('stog', side * (8 + R() * 6), z - R() * CHUNK);
          else if (r < 0.4) this.place('kolyba', side * (12 + R() * 4), z - R() * CHUNK, R() * 6);
          if (R() < 0.6 * QT) this.place(R() < 0.5 ? 'grove' : 'grove2', side * (26 + R() * 30), z - R() * CHUNK, R() * 6, 0.9 + R() * 0.6);
        }
      }
    }
    if (first && loc === 'station') this.place('stationBuilding', -13, -6);
  }
  update(dt, dz) {
    if (this._wind) this._wind.value += dt;
    for (const c of this.chunks) { c.position.z += dz; if (c.position.z - CHUNK / 2 > DESPAWN_Z) c.position.z -= NCHUNK * CHUNK; }
    this.sceneryCursor += dz;
    while (this.sceneryCursor > CHUNK) { this.sceneryCursor -= CHUNK; this.decorate(SPAWN_Z, SPAWN_Z - CHUNK + 0.01); }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.obj.position.z += dz;
      if (it.obj.position.z > DESPAWN_Z + 12) { it.pool.put(it.obj); this.items.splice(i, 1); }
    }
    if (this.tunnel) { this.tunnel.z0 += dz; if (this.tunnel.z0 - this.tunnel.len > DESPAWN_Z + 30) this.tunnel = null; }
    if (this.palK < 1) { this.palK = Math.min(1, this.palK + dt * 0.4); this._applyPalette(this.palK); }
    this.mistT = (this.mistT || 0) + dt; this.mist.children.forEach((m, i) => { m.position.x = (i - 1.5) * 60 + Math.sin(this.mistT * 0.02 + i) * 40; });
  }
  clearScenery() { for (const it of this.items) it.pool.put(it.obj); this.items.length = 0; this.sceneryCursor = 0; this.tunnel = null; }
  // Tunnel: portal + N vaulted segments + exit portal; zEntry = current z of the entrance (negative = ahead)
  spawnTunnel(zEntry, segs = 6) {
    const SEG = Mod.TUNNEL.SEG, len = segs * SEG;
    this.tunnel = { z0: zEntry, len };
    for (let i = this.items.length - 1; i >= 0; i--) { const it = this.items[i], z = it.obj.position.z; // clear scenery that would poke through the hill
      if (z < zEntry + 10 && z > zEntry - len - 10 && Math.abs(it.obj.position.x) < 48) { it.pool.put(it.obj); this.items.splice(i, 1); } }
    this.place('tportal', 0, zEntry);
    for (let i = 0; i < segs; i++) this.place('tseg', 0, zEntry - SEG / 2 - i * SEG);
    this.place('tportal', 0, zEntry - len, Math.PI);
    return this.tunnel;
  }
  render(speedK = 0) {
    this.renderer.info.autoReset = false; this.renderer.info.reset(); // count every pass of the frame
    if (this.composer) { const u = this.gradePass.uniforms; u.uSpeed.value = speedK; u.uDark.value = this.dark; u.uTime.value = (u.uTime.value + 0.013) % 7; this.composer.render(); }
    else this.renderer.render(this.scene, this.camera);
  }
  // runtime tier change (FPS monitor in main.js)
  applyQuality() {
    const dpr = Math.min(window.devicePixelRatio || 1, QUALITY.dpr); this.renderer.setPixelRatio(dpr);
    if (!QUALITY.post) this.disablePost(); else if (this.bloom) this.bloom.enabled = QUALITY.bloom;
    if (this.sun && this.sun.shadow.mapSize.x > QUALITY.shadow) { this.sun.shadow.mapSize.set(QUALITY.shadow, QUALITY.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    for (const gp of this.grassPatches || []) { gp.count = Math.min(gp.instanceMatrix.count, QUALITY.grass); gp.visible = QUALITY.grass > 0; }
    this.resize();
  }
  disablePost() { if (this.composer) { this.composer.dispose(); this.composer = null; } }
}
