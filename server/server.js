'use strict';
// Закарпатський раннер — static file server + public leaderboard API (no external deps).
//   GET  /api/health
//   POST /api/run/start            -> {runId}            (server remembers start time for anti-cheat)
//   POST /api/score {runId,nick,distance,coins,durationMs} -> {ok, best, rank}
//   GET  /api/leaderboard?limit=50 -> {rows:[{nick,distance,coins,date}]}
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { checkAccess } = require('./access');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const LB_FILE = path.join(DATA_DIR, 'leaderboard.json');
const PORT = parseInt(process.env.PORT || '8812', 10);

// Must match public/js/speed.js speed model (server-side plausibility check). v4 was { v0: 11, accel: 0.075, vmax: 34 }.
const SPEED = { v0: 16, accel: 0.11, vmax: 40 };
const INTRO_SEC = 3; // intro cutscene, no distance gained
const SLACK = 1.15; // tolerance (eagle boost etc. doesn't change ground speed, but allow jitter)

const GZ_EXT = new Set(['.html', '.js', '.css', '.glb', '.txt', '.json', '.svg']);
const gzCache = new Map(); // file -> {mtime, buf}
const MIME = { '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.txt': 'text/plain; charset=utf-8' };

fs.mkdirSync(DATA_DIR, { recursive: true });
let board = {};
try { board = JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); } catch { board = {}; }
let saveTimer = null;
function saveBoard() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = LB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(board));
    fs.renameSync(tmp, LB_FILE);
  }, 200);
}

const runs = new Map(); // runId -> {start, ip, used}
const ipHits = new Map(); // ip -> [timestamps]
function rateLimited(ip, max = 30, windowMs = 60000) {
  const now = Date.now();
  const arr = (ipHits.get(ip) || []).filter(t => now - t < windowMs);
  arr.push(now); ipHits.set(ip, arr);
  return arr.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [id, r] of runs) if (now - r.start > 6 * 3600e3) runs.delete(id);
  for (const [ip, a] of ipHits) if (!a.some(t => now - t < 60000)) ipHits.delete(ip);
}, 60000).unref();

function maxDistance(seconds) {
  const t = Math.max(0, seconds - INTRO_SEC);
  const tCap = (SPEED.vmax - SPEED.v0) / SPEED.accel;
  if (t <= tCap) return SPEED.v0 * t + 0.5 * SPEED.accel * t * t;
  return SPEED.v0 * tCap + 0.5 * SPEED.accel * tCap * tCap + SPEED.vmax * (t - tCap);
}

function cleanNick(n) {
  if (typeof n !== 'string') return null;
  n = n.normalize('NFC').replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 16) return null;
  return n;
}

function clientIp(req) {
  return (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
}

function send(res, status, obj, extra = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(body);
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > limit) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function topRows(limit) {
  return Object.values(board).sort((a, b) => b.distance - a.distance).slice(0, limit)
    .map(r => ({ nick: r.nick, distance: r.distance, coins: r.coins, date: r.date, photo: r.photo || null }));
}

async function handleApi(req, res, url) {
  const ip = clientIp(req);
  if (url.pathname === '/api/health') return send(res, 200, { ok: true });
  if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10) || 50));
    return send(res, 200, { rows: topRows(limit), total: Object.keys(board).length });
  }
  if (url.pathname === '/api/run/start' && req.method === 'POST') {
    if (rateLimited(ip)) return send(res, 429, { error: 'rate' });
    const runId = crypto.randomBytes(12).toString('hex');
    runs.set(runId, { start: Date.now(), ip, used: false });
    return send(res, 200, { runId });
  }
  if (url.pathname === '/api/score' && req.method === 'POST') {
    if (rateLimited(ip)) return send(res, 429, { error: 'rate' });
    let b; try { b = await readBody(req); } catch { return send(res, 400, { error: 'bad_json' }); }
    const nick = cleanNick(b.nick);
    if (!nick) return send(res, 400, { error: 'bad_nick' });
    const run = runs.get(b.runId);
    if (!run || run.used) return send(res, 400, { error: 'bad_run' });
    run.used = true;
    const distance = Math.floor(Number(b.distance));
    const coins = Math.floor(Number(b.coins)) || 0;
    if (!Number.isFinite(distance) || distance < 0) return send(res, 400, { error: 'bad_distance' });
    const elapsed = (Date.now() - run.start) / 1000;
    const limitD = maxDistance(elapsed) * SLACK + 30;
    if (distance > limitD) return send(res, 422, { error: 'implausible', limit: Math.floor(limitD) });
    if (coins < 0 || coins > distance / 2 + 80) return send(res, 422, { error: 'implausible_coins' });
    const key = nick.toLowerCase();
    const prev = board[key];
    if (!prev || distance > prev.distance) {
      board[key] = { nick, distance, coins, date: new Date().toISOString(), photo: null /* Telegram photo hook (later) */ };
      saveBoard();
    }
    const best = board[key].distance;
    const rank = Object.values(board).filter(r => r.distance > best).length + 1;
    return send(res, 200, { ok: true, best, rank, newRecord: !prev || distance > prev.distance });
  }
  return send(res, 404, { error: 'not_found' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  // sub-games: /hillclimb -> /hillclimb/ (relative asset paths need the slash), directory -> index.html
  if (p === '/hillclimb') { res.writeHead(301, { Location: '/hillclimb/' + url.search, 'Cache-Control': 'no-cache' }); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
    const ext = path.extname(file).toLowerCase();
    const longCache = p.startsWith('/vendor/') || p.startsWith('/audio/') || p.startsWith('/models/') || p.startsWith('/textures/');
    const cache = ext === '.html' ? 'no-cache' : (longCache ? 'public, max-age=86400' : 'no-cache');
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Vary': 'Accept-Encoding' };
    // gzip compressible assets (models are ~45% smaller); compressed buffers cached in memory by mtime
    if (GZ_EXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && st.size > 1024) {
      let c = gzCache.get(file);
      if (!c || c.mtime !== st.mtimeMs) { c = { mtime: st.mtimeMs, buf: zlib.gzipSync(fs.readFileSync(file), { level: 9 }) }; gzCache.set(file, c); }
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': c.buf.length });
      return res.end(req.method === 'HEAD' ? undefined : c.buf);
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const started = Date.now();
  res.on('finish', () => { if (url.pathname.startsWith('/api/')) console.log(new Date().toISOString(), clientIp(req), req.method, url.pathname, res.statusCode, Date.now() - started + 'ms'); });
  try {
    const isApi = url.pathname.startsWith('/api/');
    // Access hook (open in step 1; Telegram subscription gate in step 2)
    if (url.pathname !== '/api/health') {
      const acc = await checkAccess(req, { scope: isApi ? (url.pathname === '/api/score' ? 'score' : 'api') : 'static' });
      if (!acc.ok) return send(res, acc.status || 403, { error: acc.reason || 'forbidden' });
    }
    if (isApi) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'server' });
  }
});
server.listen(PORT, '0.0.0.0', () => console.log(`zakarpattia-runner on http://0.0.0.0:${PORT}`));
