// CC0 PBR texture sets from Poly Haven (see CREDITS.txt), resized for mobile.
// pbr(): UV-mapped standard material with albedo / normal / ARM (AO-roughness-metal) maps.
// triplanar(): object-space triplanar albedo for baked scenery whose primitive UVs are stretched.
import * as THREE from 'three';
import { QUALITY } from './quality.js';
export const TEX = {};
const LIST = ['ballast_diff', 'ballast_nor', 'ballast_arm', 'grass_diff', 'grass_nor', 'grass_arm', 'sleeper_diff', 'sleeper_nor', 'sleeper_arm',
  'rail_diff', 'rail_nor', 'rail_arm', 'concrete_diff', 'concrete_nor', 'plaster_diff', 'plaster_nor', 'roof_diff', 'roof_nor', 'roof_arm',
  'stone_diff', 'stone_nor', 'stone_arm', 'bark_diff', 'bark_nor'];
export async function loadPBR(onProgress) {
  const L = new THREE.TextureLoader(); let done = 0;
  await Promise.all(LIST.map((n) => new Promise((res) => {
    if (!QUALITY.normalMaps && /_nor$/.test(n)) { onProgress && onProgress(++done / LIST.length); return res(); }
    L.load(`textures/pbr/${n}.jpg?v=4`, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = QUALITY.aniso; if (/_diff$/.test(n)) t.colorSpace = THREE.SRGBColorSpace;
      TEX[n] = t; onProgress && onProgress(++done / LIST.length); res();
    }, undefined, () => { onProgress && onProgress(++done / LIST.length); res(); });
  })));
}
function tex(n, rx, ry, rot) {
  const t = TEX[n]; if (!t) return null; const c = t.clone(); c.repeat.set(rx, ry);
  if (rot) { c.center.set(0.5, 0.5); c.rotation = rot; } c.needsUpdate = true; return c;
}
export function pbr(name, { repeat = [1, 1], rot = 0, color = 0xffffff, rough = 1, metal = 0, normal = 1, ao = 1, env = 1, macro = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, map: tex(name + '_diff', repeat[0], repeat[1], rot) });
  const n = tex(name + '_nor', repeat[0], repeat[1], rot); if (n) { m.normalMap = n; m.normalScale.set(normal, normal); }
  const a = tex(name + '_arm', repeat[0], repeat[1], rot);
  if (a) { m.roughnessMap = a; if (metal > 0) m.metalnessMap = a; if (ao > 0) { m.aoMap = a; m.aoMapIntensity = ao; } }
  m.envMapIntensity = env;
  if (macro > 0) { // break up tiling: modulate albedo with a low-frequency sample of the same map (period = 1 plane / chunk)
    m.onBeforeCompile = (sh) => { sh.uniforms.uMacro = { value: macro };
      sh.fragmentShader = 'uniform float uMacro;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec3 mc = texture2D(map, vMapUv * 0.2 + vec2(0.37, 0.11)).rgb; float ml = dot(mc, vec3(0.33));
        vec3 mc2 = texture2D(map, vMapUv * 0.05 + vec2(0.71, 0.23)).rgb; float ml2 = dot(mc2, vec3(0.33));
        diffuseColor.rgb *= mix(1.0, 0.7 + ml * 1.1, uMacro) * mix(1.0, 0.8 + ml2 * 0.8, uMacro);`); };
    m.customProgramCacheKey = () => 'macro' + name + macro;
  }
  return m;
}
export function triplanar(name, { scale = 0.5, color = 0xffffff, rough = 0.9, metal = 0, contrast = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const map = TEX[name + '_diff'];
  if (!map) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tTri = { value: map }; sh.uniforms.uTriS = { value: scale }; sh.uniforms.uTriC = { value: contrast };
    sh.vertexShader = 'varying vec3 vTriP; varying vec3 vTriN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTriP = position; vTriN = normal;');
    sh.fragmentShader = 'uniform sampler2D tTri; uniform float uTriS; uniform float uTriC; varying vec3 vTriP; varying vec3 vTriN;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 bw = pow(abs(normalize(vTriN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
      vec3 tri = texture2D(tTri, vTriP.zy * uTriS).rgb * bw.x + texture2D(tTri, vTriP.xz * uTriS).rgb * bw.y + texture2D(tTri, vTriP.xy * uTriS).rgb * bw.z;
      tri = mix(vec3(dot(tri, vec3(0.333))), tri, 1.0) ; tri = pow(tri, vec3(uTriC));
      diffuseColor.rgb *= tri * 1.6;`);
  };
  m.customProgramCacheKey = () => 'tri' + name + scale + contrast;
  return m;
}
