// Adaptive quality tiers. Picked from a device heuristic (or ?q=low|med|high) and stepped down at runtime
// if the frame rate stays low. Older iPhones / weak Androids get the light path (no post-processing,
// smaller shadow map, no instanced grass, fewer trees, pixel ratio 1).
const TIERS = {
  high: { name: 'high', dpr: 2, shadow: 2048, post: true, bloom: true, grade: true, normalMaps: true, grass: 220, trees: 1, msaa: 4, aniso: 8 },
  med:  { name: 'med', dpr: 1.5, shadow: 1024, post: true, bloom: false, grade: true, normalMaps: true, grass: 110, trees: 0.8, msaa: 0, aniso: 4 },
  low:  { name: 'low', dpr: 1, shadow: 512, post: false, bloom: false, grade: false, normalMaps: false, grass: 0, trees: 0.55, msaa: 0, aniso: 2 },
};
const ORDER = ['low', 'med', 'high'];
function detect() {
  const q = new URLSearchParams(location.search).get('q');
  if (q && TIERS[q]) return q;
  const ua = navigator.userAgent, cores = navigator.hardwareConcurrency || 4, dpr = window.devicePixelRatio || 1;
  const w = Math.min(screen.width, screen.height), h = Math.max(screen.width, screen.height);
  const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = iOS || /Android|Mobile/.test(ua);
  if (!mobile) return 'high';
  if (iOS) {
    // iPhone 6/7/8/SE (375x667 @2x, 320x568) -> low; X/11/12+ (>= 812 tall) -> med; Pro/Max 3x with >= 844 -> high
    if (h <= 667) return 'low';
    if (dpr >= 3 && h >= 844) return 'high';
    return 'med';
  }
  const mem = navigator.deviceMemory || 4;
  if (cores <= 4 || mem <= 3) return 'low';
  if (cores >= 8 && mem >= 6) return 'high';
  return 'med';
}
export const QUALITY = { ...TIERS[detect()] };
export function stepDown() {
  const i = ORDER.indexOf(QUALITY.name); if (i <= 0) return false;
  Object.assign(QUALITY, TIERS[ORDER[i - 1]]); return true;
}
