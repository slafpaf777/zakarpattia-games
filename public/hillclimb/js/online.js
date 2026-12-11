'use strict';
// Player identity (Telegram Mini App user or a manual name) + online Hill Climb leaderboard (/api/hc/*).
// Everything here is optional: if Telegram's script or the server is unreachable the game keeps working offline.
(function (HC) {
  const K_PID = 'zhc_pid', K_NAME = 'zhc_name', K_EDIT = 'zhc_name_edited';
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const O = HC.online = { pid: null, name: null, tg: null, runId: null, runT0: 0, ready: false, listeners: [] };
  function devId() {
    let id = ls.get(K_PID);
    if (!id || !/^dev:[a-f0-9]{16,32}$/.test(id)) {
      const b = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => b[i] = Math.random() * 256);
      id = 'dev:' + Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); ls.set(K_PID, id);
    }
    return id;
  }
  O.cleanName = (n) => { n = String(n || '').normalize('NFC').replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim(); return n.length >= 2 ? n.slice(0, 32) : null; };
  async function api(path, body) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 8000);
    try {
      const r = await fetch('/api/hc/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl && ctl.signal } : { signal: ctl && ctl.signal });
      return await r.json();
    } catch (e) { return null; } finally { clearTimeout(to); }
  }
  O.api = api;
  function readTelegram() {
    const T = window.Telegram && window.Telegram.WebApp; if (!T) return false;
    try { T.ready(); T.expand(); } catch (e) {}
    const u = T.initDataUnsafe && T.initDataUnsafe.user; if (!u || !u.id) return false;
    O.tg = u; O.pid = 'tg:' + String(u.id).replace(/\D/g, '').slice(0, 15);
    const tgName = O.cleanName((u.first_name || '') + (u.username ? ' @' + u.username : '')) || O.cleanName(u.username) || 'Гравець';
    O.name = ls.get(K_EDIT) === O.pid && ls.get(K_NAME) ? ls.get(K_NAME) : tgName;
    return true;
  }
  O.init = () => {
    if (!readTelegram()) { O.pid = devId(); O.name = O.cleanName(ls.get(K_NAME)); }
    O.ready = true; O.notify();
    if (O.name) O.register();
  };
  O.notify = () => O.listeners.forEach(f => { try { f(); } catch (e) {} });
  O.register = () => O.name && api('register', { pid: O.pid, name: O.name });
  O.setName = (n) => {
    n = O.cleanName(n); if (!n) return false;
    O.name = n; ls.set(K_NAME, n); if (O.tg) ls.set(K_EDIT, O.pid);
    O.register(); O.notify(); return true;
  };
  O.startRun = () => { O.runId = null; O.runT0 = Date.now(); if (!O.pid) return; api('run/start', { pid: O.pid }).then(r => { if (r && r.runId) O.runId = r.runId; }); };
  O.submit = async (map, mode, distance) => {
    if (!O.name || !O.runId) return null;
    const runId = O.runId; O.runId = null;
    return api('score', { runId, pid: O.pid, name: O.name, map, mode, distance: Math.floor(distance) });
  };
  O.board = (map) => api('leaderboard?map=' + encodeURIComponent(map) + '&limit=50&pid=' + encodeURIComponent(O.pid || ''));
  // Telegram WebApp script: loaded without blocking; game starts immediately, identity refreshes when it arrives.
  O.loadTelegram = () => {
    if (window.Telegram && window.Telegram.WebApp) return O.init();
    O.init();
    const inTg = /tgWebApp|Telegram/i.test(location.hash + navigator.userAgent) || !!window.TelegramWebviewProxy;
    const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js'; s.async = true;
    s.onload = () => { if (readTelegram()) { O.notify(); O.register(); } };
    s.onerror = () => {};
    if (inTg || !/^(localhost|127\.)/.test(location.hostname)) document.head.appendChild(s);
  };
})(window.HC);
