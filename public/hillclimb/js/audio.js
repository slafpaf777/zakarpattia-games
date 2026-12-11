'use strict';
// WebAudio: synthesized engine (pitch follows RPM), coin / fuel / crash / landing SFX, quiet CC0 background music.
(function (HC) {
  HC.ENGINE_SOUND = {
    jeep:    { w1: 'sawtooth', w2: 'sawtooth', mix2: 0.6, r2: 0.5, base: 40, span: 2.5, lp0: 260, lpK: 1300, lpT: 500, q: 3, drive: 2.5, lfoType: 'sine', lfo0: 7, lfoK: 10, depth: 0.25, vol: 0.13, osc: 1, nf0: 140, nfK: 380, nq: 1.4, nvol: 0.07 },
    viz:     { w1: 'sine', w2: 'sine', mix2: 0, r2: 1, base: 30, span: 1, lp0: 200, lpK: 0, lpT: 0, q: 1, drive: 1, lfoType: 'square', lfo0: 3, lfoK: 22, depth: 0, vol: 0, osc: 0, nf0: 1700, nfK: 900, nq: 2.5, nvol: 0.16, rattle: true, creak: true },
    tractor: { w1: 'square', w2: 'sawtooth', mix2: 0.5, r2: 0.5, base: 22, span: 1.6, lp0: 180, lpK: 600, lpT: 260, q: 5, drive: 3.5, lfoType: 'square', lfo0: 2.6, lfoK: 8, depth: 0.75, vol: 0.15, osc: 1, nf0: 90, nfK: 220, nq: 1.2, nvol: 0.09 },
    moto:    { w1: 'sawtooth', w2: 'square', mix2: 0.45, r2: 1.01, base: 72, span: 3.4, lp0: 900, lpK: 3400, lpT: 900, q: 2, drive: 2, lfoType: 'square', lfo0: 26, lfoK: 45, depth: 0.3, vol: 0.075, osc: 1, nf0: 600, nfK: 1500, nq: 1, nvol: 0.04 },
  };
  // recorded engine loops (public/hillclimb/sfx, see sfx/CREDITS.txt). rate = playbackRate range mapped to RPM;
  // the cart has no tonal pitch: rate and volume follow road speed instead. len = true loop length (ogg), used to trim mp3 padding.
  HC.ENGINE_SAMPLE = {
    jeep:    { file: 'engine_jeep', r0: 0.8, r1: 2.2, vol: 0.42, len: 5.488503 },
    viz:     { file: 'cart_rattle', speed: true, r0: 0.75, r1: 1.35, vol: 0.5, len: 5.333923 },
    tractor: { file: 'engine_tractor', r0: 0.8, r1: 1.9, vol: 0.46, len: 4.140590 },
    moto:    { file: 'engine_moto', r0: 0.9, r1: 3.6, vol: 0.4, len: 5.640249 },
  };
  const MP3_DELAY = 0.025; // encoder delay at the start of the mp3 fallbacks
  class Audio {
    constructor() { this.ctx = null; this.muted = !!HC.save.muted; this.tracks = {}; this.want = null; this.src = null; }
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        const c = this.ctx = new AC();
        this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
        const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
        this.master.connect(comp); comp.connect(c.destination);
        this.music = c.createGain(); this.music.gain.value = 0.2; this.music.connect(this.master);
        this.sfx = c.createGain(); this.sfx.gain.value = 0.75; this.sfx.connect(this.master);
        const len = c.sampleRate, nb = c.createBuffer(1, len, c.sampleRate), d = nb.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = nb;
        const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
        this.load('menu', '../audio/sailors_chant.mp3'); this.load('run', '../audio/determination.mp3');
        this.loadEngines();
      }
      this.iosPlayback();
      if (this.ctx.state !== 'running') this.ctx.resume();
      if (this.want && !this.src) this.play(this.want);
    }
    iosPlayback() { // ring/silent switch: ask for the "playback" audio session
      try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; } } catch (e) {}
      if (this.silentEl || !/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) || !('ontouchend' in document)) return;
      const sr = 8000, n = sr / 2, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      const el = this.silentEl = document.createElement('audio'); el.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
      el.loop = true; el.setAttribute('playsinline', ''); el.play().catch(() => { this.silentEl = null; });
    }
    load(k, url) {
      const T = this.tracks[k] = { buf: null };
      fetch(url).then(r => r.ok ? r.arrayBuffer() : null).then(ab => ab && new Promise((res, rej) => { const pr = this.ctx.decodeAudioData(ab, res, rej); if (pr && pr.catch) pr.catch(() => {}); }))
        .then(buf => { T.buf = buf; if (this.want === k && !this.src) this.play(k); }).catch(() => {});
    }
    loadEngines() { // Ogg Vorbis (sample-exact loops); iOS Safari < 17 can't decode Vorbis -> trimmed MP3; failing that, synth engine
      this.engBuf = {};
      const probe = document.createElement('audio'), oggOk = !!(probe.canPlayType && probe.canPlayType('audio/ogg; codecs="vorbis"').replace(/no/, ''));
      const get = (url) => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(ab => new Promise((res, rej) => { const pr = this.ctx.decodeAudioData(ab, res, rej); if (pr && pr.catch) pr.catch(() => {}); }));
      for (const id in HC.ENGINE_SAMPLE) {
        const S = HC.ENGINE_SAMPLE[id], base = 'sfx/' + S.file;
        const mp3 = () => get(base + '.mp3').then(buf => { this.engBuf[id] = { buf, a: MP3_DELAY, b: Math.min(buf.duration, MP3_DELAY + S.len), fmt: 'mp3' }; });
        (oggOk ? get(base + '.ogg').then(buf => { this.engBuf[id] = { buf, a: 0, b: buf.duration, fmt: 'ogg' }; }).catch(mp3) : mp3()).catch(() => {});
      }
    }
    play(k) {
      this.want = k; if (!this.ctx) return;
      const T = this.tracks[k]; if (!T || !T.buf) return;
      if (this.src && this.srcKey === k) return;
      const c = this.ctx, t = c.currentTime;
      if (this.src) { const old = this.src, og = this.srcGain; og.gain.setTargetAtTime(0, t, 0.3); setTimeout(() => { try { old.stop(); } catch (e) {} }, 1500); }
      const s = c.createBufferSource(); s.buffer = T.buf; s.loop = true;
      const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(k === 'run' ? 0.55 : 0.85, t, 0.5);
      s.connect(g); g.connect(this.music); s.start();
      this.src = s; this.srcGain = g; this.srcKey = k;
    }
    setMuted(m) { this.muted = m; HC.save.muted = m; HC.persist(); if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); if (this.silentEl) this.silentEl.pause(); }
    resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); if (this.silentEl) this.silentEl.play().catch(() => {}); }

    // ---------- engine ----------
    engineStart(kind) {
      if (!this.ctx || this.eng) return;
      const EB = this.engBuf && this.engBuf[kind], S = HC.ENGINE_SAMPLE[kind];
      if (EB && S) { // recorded loop: AudioBufferSourceNode, loop=true, playbackRate follows RPM (or speed for the cart)
        const c = this.ctx, src = c.createBufferSource(); src.buffer = EB.buf; src.loop = true; src.loopStart = EB.a; src.loopEnd = EB.b;
        src.playbackRate.value = S.r0;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500; f.Q.value = 0.7;
        const g = c.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(this.sfx); src.start(0, EB.a);
        this.eng = { sample: true, src, f, g, S, fmt: EB.fmt }; return;
      }
      // fallback: distinct synthesized engine per vehicle, pitched by RPM: jeep growl, cart wooden rattle, tractor diesel chug, moto whine
      const c = this.ctx, P = HC.ENGINE_SOUND[kind] || HC.ENGINE_SOUND.jeep;
      const o1 = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator();
      o1.type = P.w1; o2.type = P.w2; lfo.type = P.lfoType;
      const g1 = c.createGain(); g1.gain.value = P.osc; const g2 = c.createGain(); g2.gain.value = P.osc * P.mix2;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = P.lp0; f.Q.value = P.q;
      const ws = c.createWaveShaper(); const cu = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cu[i] = Math.tanh(x * P.drive); } ws.curve = cu;
      const am = c.createGain(); am.gain.value = 1 - P.depth; const lg = c.createGain(); lg.gain.value = P.depth; lfo.connect(lg); lg.connect(am.gain);
      const g = c.createGain(); g.gain.value = 0;
      o1.connect(g1); o2.connect(g2); g1.connect(f); g2.connect(f); f.connect(ws); ws.connect(am); am.connect(g); g.connect(this.sfx);
      // noise layer: exhaust rumble (motors) or wooden rattle (cart)
      const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = P.nf0; nf.Q.value = P.nq;
      const ng = c.createGain(); ng.gain.value = 0; ns.connect(nf); nf.connect(ng);
      if (P.rattle) { const ra = c.createGain(); ra.gain.value = 0.2; const rl = c.createGain(); rl.gain.value = 0.8; lfo.connect(rl); rl.connect(ra.gain); ng.connect(ra); ra.connect(this.sfx); } else ng.connect(this.sfx);
      // faint creak for the cart
      let cr = null;
      if (P.creak) { const co = c.createOscillator(), cg = c.createGain(), cl = c.createOscillator(), clg = c.createGain(); co.type = 'triangle'; co.frequency.value = 310; cl.frequency.value = 0.7; clg.gain.value = 60; cl.connect(clg); clg.connect(co.frequency); cg.gain.value = 0; co.connect(cg); cg.connect(this.sfx); co.start(); cl.start(); cr = { co, cl, cg }; }
      [o1, o2, lfo, ns].forEach(o => o.start());
      this.eng = { o1, o2, lfo, f, g, ns, ng, nf, cr, P };
    }
    engineUpdate(rpm, throttle, alive, speed) {
      const e = this.eng; if (!e) return; const t = this.ctx.currentTime, P = e.P;
      if (e.sample) {
        const S = e.S;
        if (S.speed) { const k = Math.min(1, Math.abs(speed || 0) / 14);
          e.src.playbackRate.setTargetAtTime(S.r0 + (S.r1 - S.r0) * k, t, 0.1);
          e.g.gain.setTargetAtTime(alive ? S.vol * Math.min(1, k * 1.6) : 0, t, 0.12); e.f.frequency.setTargetAtTime(1800 + k * 4000, t, 0.1);
        } else {
          e.src.playbackRate.setTargetAtTime(S.r0 + (S.r1 - S.r0) * Math.min(1, rpm), t, 0.06);
          e.g.gain.setTargetAtTime(alive ? S.vol * (0.6 + throttle * 0.25 + rpm * 0.2) : 0, t, 0.08);
          e.f.frequency.setTargetAtTime(1400 + rpm * 3500 + throttle * 1800, t, 0.06);
        }
        return;
      }
      const fq = P.base * (1 + rpm * P.span);
      e.o1.frequency.setTargetAtTime(fq, t, 0.05); e.o2.frequency.setTargetAtTime(fq * P.r2, t, 0.05);
      e.lfo.frequency.setTargetAtTime(P.lfo0 + rpm * P.lfoK, t, 0.08);
      e.f.frequency.setTargetAtTime(P.lp0 + rpm * P.lpK + throttle * P.lpT, t, 0.05);
      e.g.gain.setTargetAtTime(alive ? P.vol * (0.55 + throttle * 0.3 + rpm * 0.25) : 0, t, 0.08);
      e.ng.gain.setTargetAtTime(alive ? P.nvol * (P.rattle ? Math.min(1, rpm * 1.4) : 0.5 + throttle * 0.6) : 0, t, 0.08);
      e.nf.frequency.setTargetAtTime(P.nf0 + rpm * P.nfK, t, 0.05);
      if (e.cr) e.cr.cg.gain.setTargetAtTime(alive ? 0.012 * Math.min(1, rpm * 2) : 0, t, 0.2);
    }
    engineStop() { const e = this.eng; if (!e) return; this.eng = null; const t = this.ctx.currentTime;
      if (e.sample) { e.g.gain.setTargetAtTime(0, t, 0.06); setTimeout(() => { try { e.src.stop(); } catch (x) {} try { e.src.disconnect(); e.g.disconnect(); } catch (x) {} }, 500); return; } e.g.gain.setTargetAtTime(0, t, 0.08); e.ng.gain.setTargetAtTime(0, t, 0.08); if (e.cr) e.cr.cg.gain.setTargetAtTime(0, t, 0.08); setTimeout(() => [e.o1, e.o2, e.lfo, e.ns].concat(e.cr ? [e.cr.co, e.cr.cl] : []).forEach(o => { try { o.stop(); } catch (x) {} }), 600); }

    // ---------- sfx ----------
    tone(freq, dur, type, vol, when, slide) {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (when || 0);
      const o = c.createOscillator(), g = c.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
    }
    noiseHit(dur, freq, vol, q) {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q || 1; const g = c.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    }
    coin(v) { const b = v >= 100 ? 1320 : v >= 25 ? 1175 : 988; this.tone(b, 0.09, 'square', 0.08); this.tone(b * 1.5, 0.16, 'square', 0.08, 0.06); }
    fuel() { [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.18, i * 0.06)); this.noiseHit(0.25, 900, 0.1); }
    crash() { this.noiseHit(0.6, 700, 0.6); this.tone(120, 0.5, 'sawtooth', 0.25, 0, 40); this.tone(880, 0.12, 'square', 0.06, 0.12, 440); }
    land(k) { this.noiseHit(0.15, 260, Math.min(0.5, 0.12 + k * 0.05)); }
    bonus() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.14, 'square', 0.07, i * 0.07)); }
    lowFuel() { this.tone(880, 0.08, 'square', 0.06); this.tone(660, 0.1, 'square', 0.06, 0.1); }
    click() { this.tone(660, 0.05, 'triangle', 0.12); }
    // ---------- adventure sfx ----------
    jump(big) { this.tone(big ? 300 : 380, 0.16, 'square', 0.07, 0, big ? 620 : 820); }
    stomp() { this.tone(520, 0.06, 'square', 0.1, 0, 260); this.tone(780, 0.1, 'square', 0.08, 0.05, 1200); this.noiseHit(0.08, 900, 0.15); }
    step(v) { this.noiseHit(0.05, 500, v || 0.06); }
    grab() { this.noiseHit(0.06, 1500, 0.12); this.tone(240, 0.06, 'triangle', 0.1); }
    climb() { this.tone(330, 0.08, 'triangle', 0.1, 0, 520); this.noiseHit(0.08, 700, 0.1); }
    thud(v) { this.noiseHit(0.12, 220, v || 0.2); this.tone(90, 0.12, 'sine', (v || 0.2) * 0.8, 0, 50); }
    sprout() { [262, 330, 392, 523, 659].forEach((f, i) => this.tone(f, 0.08, 'triangle', 0.12, i * 0.05)); }
    powerup() { [392, 494, 587, 784, 988, 1175].forEach((f, i) => this.tone(f, 0.1, 'square', 0.07, i * 0.055)); }
    shrink() { [784, 587, 440, 330].forEach((f, i) => this.tone(f, 0.1, 'square', 0.07, i * 0.06)); }
    snort() { this.noiseHit(0.22, 700, 0.18); this.tone(140, 0.18, 'sawtooth', 0.07, 0.02, 90); this.noiseHit(0.16, 1200, 0.12, 0.2); }
    hurt() { this.tone(330, 0.3, 'sawtooth', 0.12, 0, 110); this.noiseHit(0.2, 600, 0.2); }
    star() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.09, 'square', 0.07, i * 0.07)); }
    door() { this.noiseHit(0.1, 900, 0.2); this.tone(160, 0.1, 'square', 0.08, 0.04, 90); }
    lever() { this.tone(200, 0.08, 'square', 0.1); this.noiseHit(0.15, 1200, 0.15); [392, 523, 659].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, 0.12 + i * 0.08)); }
    whoosh() { this.noiseHit(0.25, 1800, 0.12, 0.5); }
    charge() { this.tone(180, 0.6, 'sawtooth', 0.04, 0, 900); }
    thunder() { this.noiseHit(0.9, 400, 0.6); this.noiseHit(0.15, 4000, 0.3); this.tone(60, 0.6, 'sine', 0.3, 0, 35); }
    boss() { [220, 208, 196, 185].forEach((f, i) => this.tone(f, 0.22, 'sawtooth', 0.09, i * 0.18)); this.tone(110, 0.9, 'square', 0.06, 0.7); }
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.16, 'square', 0.08, i * 0.09)); this.tone(1568, 0.4, 'triangle', 0.1, 0.5); }
    siren(on) {
      if (!this.ctx) return; const c = this.ctx;
      if (on && !this.sir) {
        const o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain();
        o.type = 'square'; o.frequency.value = 700; l.type = 'square'; l.frequency.value = 1.6; lg.gain.value = 140; l.connect(lg); lg.connect(o.frequency);
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0; g.gain.setTargetAtTime(0.035, c.currentTime, 0.2);
        o.connect(f); f.connect(g); g.connect(this.sfx); o.start(); l.start(); this.sir = { o, l, g };
      } else if (!on && this.sir) { const s = this.sir; this.sir = null; s.g.gain.setTargetAtTime(0, c.currentTime, 0.2); setTimeout(() => { try { s.o.stop(); s.l.stop(); } catch (e) {} }, 900); }
    }
    rumble(on) {
      if (!this.ctx) return; const c = this.ctx;
      if (on && !this.rum) {
        const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
        const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.sfx); s.start(); this.rum = { s, g };
      } else if (!on && this.rum) { const r = this.rum; this.rum = null; r.g.gain.setTargetAtTime(0, c.currentTime, 0.3); setTimeout(() => { try { r.s.stop(); } catch (e) {} }, 1500); }
    }
    rumbleLevel(v) { if (this.rum) this.rum.g.gain.setTargetAtTime(0.5 * v, this.ctx.currentTime, 0.1); }
    buy() { this.tone(523, 0.08, 'square', 0.08); this.tone(784, 0.08, 'square', 0.08, 0.07); this.tone(1047, 0.2, 'square', 0.08, 0.14); }
  }
  HC.Audio = Audio;
})(window.HC);
