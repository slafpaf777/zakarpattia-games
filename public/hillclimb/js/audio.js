'use strict';
// WebAudio: synthesized engine (pitch follows RPM), coin / fuel / crash / landing SFX, quiet CC0 background music.
(function (HC) {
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
      fetch(url).then(r => r.ok ? r.arrayBuffer() : null).then(ab => ab && new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
        .then(buf => { T.buf = buf; if (this.want === k && !this.src) this.play(k); }).catch(() => {});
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
      const c = this.ctx, o1 = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator();
      o1.type = 'sawtooth'; o2.type = 'square';
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 4;
      const ws = c.createWaveShaper(); const cu = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cu[i] = Math.tanh(x * 3); } ws.curve = cu;
      const g = c.createGain(); g.gain.value = 0;
      const g2 = c.createGain(); g2.gain.value = 0.5;
      const lg = c.createGain(); lg.gain.value = 0.25; lfo.frequency.value = 18; lfo.connect(lg); lg.connect(g2.gain);
      o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(ws); ws.connect(g); g.connect(this.sfx);
      // rumble noise
      const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 180; nf.Q.value = 1.5;
      const ng = c.createGain(); ng.gain.value = 0; ns.connect(nf); nf.connect(ng); ng.connect(this.sfx);
      [o1, o2, lfo, ns].forEach(o => o.start());
      this.eng = { o1, o2, lfo, f, g, ns, ng, nf, base: { jeep: 38, viz: 30, tractor: 24, moto: 52 }[kind] || 36 };
    }
    engineUpdate(rpm, throttle, alive) {
      const e = this.eng; if (!e) return; const t = this.ctx.currentTime;
      const f = e.base * (1 + rpm * 2.6);
      e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05); e.lfo.frequency.setTargetAtTime(f * 0.25, t, 0.05);
      e.f.frequency.setTargetAtTime(300 + rpm * 1500 + throttle * 600, t, 0.05);
      e.g.gain.setTargetAtTime(alive ? 0.09 + throttle * 0.08 + rpm * 0.05 : 0, t, 0.08);
      e.ng.gain.setTargetAtTime(alive ? 0.05 + throttle * 0.06 : 0, t, 0.08); e.nf.frequency.setTargetAtTime(120 + rpm * 400, t, 0.05);
    }
    engineStop() { const e = this.eng; if (!e) return; this.eng = null; const t = this.ctx.currentTime; e.g.gain.setTargetAtTime(0, t, 0.1); e.ng.gain.setTargetAtTime(0, t, 0.1); setTimeout(() => [e.o1, e.o2, e.lfo, e.ns].forEach(o => { try { o.stop(); } catch (x) {} }), 800); }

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
    buy() { this.tone(523, 0.08, 'square', 0.08); this.tone(784, 0.08, 'square', 0.08, 0.07); this.tone(1047, 0.2, 'square', 0.08, 0.14); }
  }
  HC.Audio = Audio;
})(window.HC);
