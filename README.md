# Не встиг! — закарпатський раннер (прототип)

Run: `./start.sh` (server :8812 + Cloudflare quick tunnel; prints URL). `./start.sh --new-tunnel` forces a new tunnel.
Logs: `server.log`, `/tmp/cf-zakarpattia.log`. Leaderboard data: `data/leaderboard.json`.
Tests: `/workspace/vladzio-game/.venv/bin/python tests/shots.py http://127.0.0.1:8812/ [chromium|webkit]`, `tests/scenes.py`, `tests/e2e.py <url>`.
Debug URL flags (runs are never submitted): `?god` `?auto` `?nointro` `?d=3000` (start distance) `?ts=2` (time scale).

## Step 2 (Telegram channel gate) — not implemented yet
Hook: `server/access.js#checkAccess` (called for every request); client already sends `X-Telegram-Init-Data`.
Needs: bot token (@BotFather), channel id (@name or -100…), the bot added as channel admin,
launch as a Telegram Mini App (BotFather /newapp or menu button → this URL) so initData exists;
validate initData HMAC, then `getChatMember` → allow creator/administrator/member.

## v3 visual rework (Oct 2026)
- Real skinned CC0 glTF characters (Quaternius) in `public/models/*.glb` (meshopt-compressed, ~0.57 MB gzip total), loaded via vendored GLTFLoader + MeshoptDecoder (`js/characters.js`). Smoothed normals at load.
- Poly Haven CC0 sky panoramas + IBL (`public/textures/`), procedural layered Carpathian ridges with aerial haze, distant villages/churches, mist.
- No bent horizon / outlines; ACES grade + vignette; ticket/enamel HUD.
- Tunnel every 5 km (with the horn): `world.spawnTunnel`, darkness + lamp sweep in `game._tunnelLight`.
- Visual tests: `tests/v3_shots.py <url> [chromium|webkit] [sections]` -> `screens/v3_*.png`.
- All third-party assets: `public/CREDITS.txt` (also in the in-game help).

## v4 — hero fix + realism pass (Oct 2026)
- **Hero ran sideways / deformed heels — root cause:** the v3 glTF-Transform `resample()` step (tolerance 1e-3)
  deleted the tiny-valued Foot IK-target and Body translation tracks of the old Quaternius rig, so the feet
  stayed planted/stretched while the body moved; the authored run also had ±20° torso yaw.
  Fix: new characters on the Quaternius *Universal Base Characters* skeleton with *Universal Animation Library*
  clips (Sprint_Loop etc.), exported without resample; scale tracks dropped; `Actor.straighten()` removes residual
  torso yaw. Check: `tests/v4_hero.py <url> chromium v4` -> `screens/v4_hero_{back,side}_*.png`.
- **Rendering:** AgX tone mapping, HDR IBL (PMREM) from Poly Haven skies, PCF-soft sun shadows,
  post-processing (HalfFloat MSAA composer, bloom on high, own grade: split-toning, S-curve, vignette, grain,
  radial speed blur). `public/js/quality.js` tiers high/med/low (auto-detected, `?q=` override; runtime
  step-down when fps < 40 for 3 s; `?noadapt` disables).
- **Materials:** Poly Haven CC0 PBR sets in `public/textures/pbr` (`pbr.js`: UV PBR + object-space triplanar).
  Profiled rails with polished heads, fastenings, 0.625 m sleeper spacing, trapezoid ballast bed,
  instanced wind-swayed grass, alpha-card spruces and broadleaf trees, clearcoat trains with glass bands/bogies.
- Old hero/officer/babusia GLBs removed; credits updated (CREDITS.txt + in-game help).

## v5 — harder + snappier (Oct 2026)
| | v4 | v5 |
|---|---|---|
| start speed | 11 m/s | **16 m/s** (+45%) |
| max speed | 34 m/s | **40 m/s** |
| acceleration | 0.075 m/s² (cap after 307 s) | **0.11 m/s²** (cap after 218 s) |
| row gap | 20 + 0.55v + U(0,10) m → 31 m @start, 44 m @max | max(0.62v, 10+0.4v) + U(0, 3+0.12v) m → 19 m @start, 30 m @max |
| rows / s (excl. row length) | 0.35 @start, 0.78 @max | 0.85 @start, 1.34 @max |
| first obstacle | ~165 m after start (~10 s) | pre-filled from 70 m (~4 s) |
- Patterns (`public/js/patterns.js`, shared with the Node checker): single, double, mixed jump/slide wall, long block,
  jump-then-switch combo, zigzag double lane change, washed-out track pits, oncoming movers (trains at the station,
  runaway carts in the village, rolling logs on the polonyna).
- Physics: asymmetric gravity jump (v 12.6 m/s, g 42 up / 58 down, apex ≈1.9 m, airtime ≈0.56 s; was 10.2 / 30, 0.68 s),
  swipe-down slam (−26 m/s) + slide, 0.14 s jump buffer, lane damping 24/s (was 16), slide 0.62 s (was 0.75).
- Feel: landing dip + shake, near-miss shake + whoosh, crash shake, FOV 60→69° with speed, camera roll into lane changes,
  quieter horn warning for oncoming trains.
- Passability: `node tests/patterns_check.mjs 60 8000` simulates whole runs with the real planner and hero physics
  and brute-forces a human-feasible input sequence (actions ≥0.2 s apart). Last result: 11,891 rows, 0 impassable.
- Server anti-cheat `SPEED` synced (server/server.js); coin plausibility limit raised to distance/2 + 80.

## v6 (2026-10-17)
- Public URL: Cloudflare quick tunnels can't connect from this box any more (egress to port 7844 is blocked). start.sh now runs `tunnel/keeper.mjs`, which uses runlocal.eu (WebSocket over 443, no account needed). The keeper restarts the tunnel and has a health watchdog. The current URL is always in `PUBLIC_URL.txt`. The subdomain is random and changes whenever the tunnel reconnects.
- Music: quiet menu loop "A sailor's chant" (Thimras, CC0) on menu/game-over. Run track gain 0.55 → 0.19. Crossfades between tracks. iOS: `navigator.audioSession.type='playback'` (silent-looping `<audio>` fallback on older iOS) so the silent switch doesn't mute the music.
- Hero: plain slate hoodie, jeans, black boots, navy backpack (texture contrast flattened, so the peasant laces and stitching disappear).
- Pit: light gravel rim, smaller spoil heaps, hidden once passed (it showed up as the "brown blob" at the bottom of the screen).
- Loading bar: progress weighted by bytes, never goes backwards, shows %, stage labels, parallel downloads.
- Tests: `tests/v6_audio.py`, `tests/v6_pit.py`.

## Закарпатський Hill Climb (`/hillclimb/`)
2D side-scrolling hill-climb game (landscape, touch). `public/hillclimb/`: `index.html` (DOM menus + CSS), `js/` (config, terrain, physics [planck.js], art [all sprites drawn in code], audio [WebAudio synth + CC0 music], render, game, ui), `vendor/planck.min.js` (MIT). Old prototype kept as `index.old.html`.
Server maps `/hillclimb` -> 301 `/hillclimb/` -> `index.html`. Tests: `node tests/hc_sim.js 60 gas|noob|smart` (headless physics tuning), `tests/hc_test.py <base> chromium,webkit` and `tests/hc_showcase.py <base> <engine> <map> <veh>` (Playwright, iPhone 13 landscape; screenshots in `screens/hc_*.png`).
