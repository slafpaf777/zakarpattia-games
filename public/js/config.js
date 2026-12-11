// Shared game constants. SPEED lives in speed.js (also used by the Node pattern checker) and must match server/server.js.
import { SPEED } from './speed.js';
export { SPEED };
export const INTRO_SEC = 3;
export const LANES = [-2.3, 0, 2.3];
export const LOCATION_LEN = 3000;   // metres per location
export const MILESTONE_LEN = 5000;  // "ту-ту" every 5 km
export const PIG_PRICE = 25;        // coins
export const PIG_TIME = 30;         // seconds
export const EAGLE_TIME = 5;
export const FOG_TIME = 6;
export const LOCATIONS = [
  { id: 'station', name: 'Вокзал' },
  { id: 'village', name: 'Село' },
  { id: 'polonyna', name: 'Полонина' },
];
const q = new URLSearchParams(location.search);
export const DEBUG = {
  on: q.has('debug'),
  god: q.has('god'),
  startDist: parseFloat(q.get('d') || '0') || 0,
  autoplay: q.has('auto'),
  skipIntro: q.has('nointro'),
  timeScale: parseFloat(q.get('ts') || '1') || 1,
  noAdapt: q.has('q') || q.has('noadapt'), // forced tier: keep it
};
