// Leaderboard API client + Telegram WebApp hooks.
const tg = () => window.Telegram && window.Telegram.WebApp;

function headers() {
  const h = { 'Content-Type': 'application/json' };
  // STEP 2 hook: server/access.js will validate this to gate by channel subscription.
  const w = tg(); if (w && w.initData) h['X-Telegram-Init-Data'] = w.initData;
  return h;
}
async function j(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: headers(), cache: 'no-store' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || r.status), { data, status: r.status });
  return data;
}
export const api = {
  startRun: () => j('api/run/start', { method: 'POST', body: '{}' }),
  submit: (s) => j('api/score', { method: 'POST', body: JSON.stringify(s) }),
  leaderboard: (limit = 50) => j('api/leaderboard?limit=' + limit),
};

export function telegramInit() {
  const w = tg(); if (!w) return null;
  try {
    w.ready(); w.expand();
    const v = (x) => w.isVersionAtLeast && w.isVersionAtLeast(x);
    if (v('7.7')) w.disableVerticalSwipes(); // so swipe-down doesn't close the Mini App
    if (v('6.1')) w.setHeaderColor('#1d3b2a');
    if (w.requestFullscreen && w.isVersionAtLeast && w.isVersionAtLeast('8.0') && /iphone|android/i.test(navigator.userAgent)) { /* optional: w.requestFullscreen(); */ }
  } catch {}
  const u = w.initDataUnsafe && w.initDataUnsafe.user;
  // Hook for later: Telegram profile photo (u.photo_url) next to the nickname on the leaderboard.
  return u ? { id: u.id, username: u.username, firstName: u.first_name, photoUrl: u.photo_url || null } : null;
}
