// Speed model (m/s, m/s²). Must match server/server.js (anti-cheat plausibility check).
// v4: { v0: 11, accel: 0.075, vmax: 34 }  ->  v5 "harder": faster from the first second, faster ramp, higher cap.
export const SPEED = { v0: 16, accel: 0.11, vmax: 40 };
