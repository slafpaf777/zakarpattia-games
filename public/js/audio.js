// Audio: quiet background music, two CC0 tracks from OpenGameArt (see audio/CREDITS.txt):
//   run:  "Determination - Anime Style Music" by HydroGene  (playbackRate rises a little with running speed)
//   menu: "A sailor's chant" by Thimras (calm folk loop for the menu / game-over screens)
// Both are looping WebAudio buffers kept well under the SFX. iOS: the ring/silent switch mutes Web Audio unless the
// audio session is "playback" -> navigator.audioSession (Safari 17+) or a silent looping <audio> element (older iOS).
// Fallback if the file can't load: the procedural kolomyika below. Horn "ту-ту", SFX and uk-UA speech are synthesized.
// gain: v5 played the run track at 0.55 (x musicBus 0.55); v6 is ~35 % of that so it sits quietly under the SFX.
const TRACKS = {
  run:  { url: 'audio/determination.mp3', frames: 3024000, rate: 44100, gain: 0.19, maxRateBoost: 0.12 },
  menu: { url: 'audio/sailors_chant.mp3', frames: 3002554, rate: 44100, gain: 0.3, maxRateBoost: 0 }, // source is ~6 dB quieter
};
const TRACK = TRACKS.run;
const LAME_DELAY = 1105; // encoder+decoder priming samples, used if the browser doesn't trim them itself
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// Original kolomyika-style melody in D "Hutsul" mode (D E F G# A B C). [midi|null, sixteenths]
const MELODY = [
  [69,2],[69,2],[74,2],[72,2],   [71,1],[72,1],[71,2],[69,2],[68,2],   [69,2],[65,2],[64,2],[65,2],   [62,4],[57,2],[62,2],
  [65,2],[68,2],[69,2],[69,2],   [71,1],[72,1],[74,2],[72,2],[71,2],   [69,1],[71,1],[69,1],[68,1],[65,2],[64,2],   [62,6],[null,2],
  [74,2],[74,2],[76,1],[77,1],[76,2],   [74,2],[72,2],[71,2],[69,2],   [69,1],[71,1],[72,2],[71,1],[69,1],[68,2],   [69,4],[null,2],[69,2],
  [77,2],[76,2],[74,2],[72,2],   [71,1],[72,1],[71,1],[69,1],[68,2],[69,2],   [65,2],[64,2],[68,1],[65,1],[64,2],   [62,4],[null,2],[69,2],
];
// one chord per bar (2/4): root + triad (midi)
const CH = { Dm: [50, 62, 65, 69], A: [45, 61, 64, 69], C: [48, 60, 64, 67], G: [43, 59, 62, 67] };
const CHORDS = ['Dm','A','Dm','Dm','Dm','G','A','Dm', 'Dm','C','A','A','Dm','A','A','Dm'];

export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = localStorage.getItem('zr_muted') === '1';
    this.bpm = 132; this.playing = false; this.step = 0; this.noteIdx = 0; this.noteLeft = 0;
    this.voices = []; this.rate = 1; this.want = null; // which track should be playing: 'run' | 'menu' | null
    this.T = {};
    for (const [k, t] of Object.entries(TRACKS)) this.T[k] = { ...t, buf: null, failed: false,
      data: fetch(t.url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(e => { this.T[k].failed = true; console.warn('music load failed', k, e); }) };
    this.trackFailed = false;
  }
  get track() { return this.T.run.buf ? this.T.run : null; }
  _decode(k) {
    const T = this.T[k]; if (T.decoding) return T.decoding;
    T.decoding = T.data.then(ab => ab && new Promise((res, rej) => this.ctx.decodeAudioData(ab.slice(0), res, rej)))
      .then(buf => {
        if (!buf) { T.failed = true; return; }
        const n = Math.round(T.frames * buf.sampleRate / T.rate);
        const lead = buf.length - n >= Math.round(LAME_DELAY * buf.sampleRate / T.rate) ? LAME_DELAY / T.rate : 0;
        Object.assign(T, { buf, loopStart: lead, loopEnd: Math.min(buf.duration, lead + n / buf.sampleRate) });
        if (this.want === k && !this.src) this._startTrack(k);
      })
      .catch(e => { T.failed = true; console.warn('music decode failed', k, e); if (this.want === 'run') this._startProcedural(); });
    return T.decoding;
  }
  _decodeTrack() { this._decode('menu'); return this._decode('run'); }
  // iOS: make the page's audio session "playback" so the silent switch does not mute the music
  _iosPlayback() {
    try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; } } catch {}
    if (this._silentEl || !/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) || !('ontouchend' in document)) return;
    const sr = 8000, n = sr / 2, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, str) => [...str].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
    const el = this._silentEl = document.createElement('audio'); el.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    el.loop = true; el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny'); el.preload = 'auto';
    el.play().catch(() => { this._silentEl = null; });
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      this.musicBus = c.createGain(); this.musicBus.gain.value = 0.55; this.musicBus.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = 0.8; this.sfxBus.connect(this.master);
      // tiny "room" for the violin
      const delay = c.createDelay(); delay.delayTime.value = 0.11; const fb = c.createGain(); fb.gain.value = 0.22;
      const wet = c.createGain(); wet.gain.value = 0.18; delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(this.musicBus);
      this.reverbIn = delay;
      // noise buffer
      const len = c.sampleRate; const buf = c.createBuffer(1, len, c.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      // iOS: play a silent buffer inside the gesture
      const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0);
      try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch {}
      this._decodeTrack();
    }
    this._iosPlayback();
    if (this.ctx.state !== 'running') this.ctx.resume();
  }
  setMuted(m) {
    this.muted = m; localStorage.setItem('zr_muted', m ? '1' : '0');
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    if (m && 'speechSynthesis' in window) speechSynthesis.cancel();
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); if (this._silentEl) this._silentEl.pause(); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); if (this._silentEl) this._silentEl.play().catch(() => {}); }

  // ---------- music ----------
  startMusic() { this._play('run'); }   // running track
  menuMusic() { if (this.want !== 'menu') this._play('menu'); } // calm loop for menu / game over (needs a prior unlock)
  _play(k) {
    if (!this.ctx) return;
    this.stopMusic(k === 'run' ? 0.6 : 0.9); // crossfade out whatever is playing
    this.want = k; this.playing = k === 'run'; this.rate = 1;
    const T = this.T[k];
    if (T.buf) this._startTrack(k);
    else if (T.failed) { if (k === 'run') this._startProcedural(); }
    else this._decode(k); // starts automatically once decoded
  }
  _startTrack(k = 'run') {
    const c = this.ctx, t = this.T[k], src = c.createBufferSource(), g = c.createGain();
    src.buffer = t.buf; src.loop = true; src.loopStart = t.loopStart; src.loopEnd = t.loopEnd; src.playbackRate.value = this.rate;
    const fadeIn = k === 'menu' ? 2.0 : 0.6;
    g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(t.gain, c.currentTime + fadeIn);
    this.musicBus.gain.value = 0.55;
    src.connect(g); g.connect(this.musicBus); src.start(c.currentTime + 0.02, t.loopStart);
    this.src = src; this.srcGain = g; this.srcKey = k;
  }
  _startProcedural() {
    this.musicBus.gain.value = 0.2; // synth fallback is louder than the recordings
    this.step = 0; this.noteIdx = 0; this.noteLeft = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    clearInterval(this.timer);
    this.timer = setInterval(() => this._schedule(), 25);
  }
  stopMusic(fade = 0.8) {
    if (fade === true) fade = 0.03; if (fade === false || fade == null) fade = 0.8;
    this.playing = false; this.want = null; clearInterval(this.timer);
    if (this.src) {
      const c = this.ctx, src = this.src, g = this.srcGain, t = c.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0.0001, t + fade);
      try { src.stop(t + fade + 0.02); } catch {}
      this.src = null;
    }
  }
  setTempoFromSpeed(speed, v0, vmax) {
    const k = Math.max(0, Math.min(1, (speed - v0) / (vmax - v0)));
    this.bpm = 128 + k * 72; // procedural fallback
    const r = 1 + k * TRACK.maxRateBoost; // at most +12% (~2 semitones) so pitch stays reasonable
    if (this.src && this.srcKey === 'run' && Math.abs(r - this.rate) > 0.002) { this.rate = r; this.src.playbackRate.setTargetAtTime(r, this.ctx.currentTime, 0.5); }
  }
  _schedule() {
    const c = this.ctx; if (!c || !this.playing) return;
    while (this.nextTime < c.currentTime + 0.15) {
      const t = this.nextTime, s16 = 60 / this.bpm / 4;
      const bar = Math.floor(this.step / 8) % 16, pos = this.step % 8;
      // melody
      if (this.noteLeft <= 0) {
        const [m, dur] = MELODY[this.noteIdx % MELODY.length];
        if (m) this._violin(mtof(m), t, dur * s16 * 0.95);
        this.noteLeft = dur; this.noteIdx++;
      }
      this.noteLeft--;
      // accompaniment: oom-pah on eighths
      const ch = CH[CHORDS[bar]];
      if (pos === 0) { this._bass(mtof(ch[0]), t, s16 * 3); this._drum(t, true); }
      if (pos === 4) { this._bass(mtof(ch[0] + 7), t, s16 * 3); this._drum(t, true); }
      if (pos === 2 || pos === 6) { ch.slice(1).forEach((n, i) => this._pluck(mtof(n), t + i * 0.008, 0.18)); this._drum(t, false); }
      if (pos % 2 === 1) this._hat(t);
      this.step++; this.nextTime += s16;
    }
  }
  _violin(f, t, dur) {
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'sawtooth';
    o1.frequency.value = f; o2.frequency.value = f; o2.detune.value = 7;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 5.8; lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.18, dur * 0.6));
    lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
    // slight scoop into the note
    o1.frequency.setValueAtTime(f * 0.985, t); o1.frequency.linearRampToValueAtTime(f, t + 0.04);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.Q.value = 0.7;
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 2900; body.Q.value = 1.4; body.gain.value = 7;
    const body2 = c.createBiquadFilter(); body2.type = 'peaking'; body2.frequency.value = 480; body2.Q.value = 1.2; body2.gain.value = 5;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.035); g.gain.linearRampToValueAtTime(0.12, t + 0.1);
    g.gain.setValueAtTime(0.12, t + Math.max(0.05, dur - 0.04)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    o1.connect(lp); o2.connect(lp); lp.connect(body); body.connect(body2); body2.connect(hp); hp.connect(g);
    g.connect(this.musicBus); g.connect(this.reverbIn);
    [o1, o2, lfo].forEach(o => { o.start(t); o.stop(t + dur + 0.1); });
  }
  _pluck(f, t, dur) { // tsymbaly-ish
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.01; const g2 = c.createGain(); g2.gain.value = 0.35;
    g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(this.musicBus);
    o.start(t); o2.start(t); o.stop(t + dur); o2.stop(t + dur);
  }
  _bass(f, t, dur) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 500;
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur);
  }
  _drum(t, low) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(low ? 120 : 190, t); o.frequency.exponentialRampToValueAtTime(low ? 50 : 90, t + 0.12);
    g.gain.setValueAtTime(low ? 0.35 : 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + 0.2);
  }
  _hat(t) { this._noise(t, 0.04, 0.03, 'highpass', 7000, this.musicBus); }
  _noise(t, dur, vol, type, freq, bus, freqEnd) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || this.sfxBus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  _tone(type, f0, f1, t, dur, vol, bus) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || this.sfxBus); o.start(t); o.stop(t + dur + 0.02); return o;
  }

  // ---------- sfx ----------
  sfx(name) {
    const c = this.ctx; if (!c) return; const t = c.currentTime;
    switch (name) {
      case 'coin': this._tone('sine', 1320, 0, t, 0.08, 0.15); this._tone('sine', 1980, 0, t + 0.06, 0.16, 0.13); break;
      case 'jump': this._noise(t, 0.22, 0.12, 'bandpass', 600, null, 2400); break;
      case 'slide': this._noise(t, 0.3, 0.12, 'bandpass', 1800, null, 400); break;
      case 'lane': this._noise(t, 0.12, 0.06, 'bandpass', 900, null, 1800); break;
      case 'land': this._noise(t, 0.12, 0.22, 'lowpass', 500); this._tone('sine', 90, 45, t, 0.12, 0.25); break;
      case 'whoosh': this._noise(t, 0.35, 0.22, 'bandpass', 400, null, 2600); break;
      case 'stumble': this._tone('sine', 140, 50, t, 0.25, 0.5); this._noise(t, 0.2, 0.25, 'lowpass', 900); break;
      case 'crash': this._tone('square', 110, 40, t, 0.4, 0.3); this._noise(t, 0.5, 0.4, 'lowpass', 1500, null, 200); break;
      case 'poof': this._noise(t, 0.6, 0.3, 'lowpass', 3000, null, 300); break;
      case 'splash': this._noise(t, 0.8, 0.35, 'bandpass', 2500, null, 500); this._noise(t + 0.1, 0.5, 0.2, 'highpass', 4000); break;
      case 'power': [0, 0.07, 0.14].forEach((d, i) => this._tone('triangle', 660 * Math.pow(1.26, i), 0, t + d, 0.15, 0.15)); break;
      case 'oink': {
        for (let k = 0; k < 2; k++) {
          const tt = t + k * 0.2, o = this._tone('sawtooth', 260, 180, tt, 0.15, 0.0001);
          const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 4; const g = c.createGain();
          g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.5, tt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.15);
          o.disconnect(); o.connect(f); f.connect(g); g.connect(this.sfxBus);
        }
        break;
      }
      case 'eagle': { const o = this._tone('sine', 2400, 1300, t, 0.6, 0.12); const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 28; lg.gain.value = 120; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 0.6); break; }
      case 'bark': for (let k = 0; k < 2; k++) { const tt = t + k * 0.28; this._tone('sawtooth', 700, 260, tt, 0.13, 0.22); this._noise(tt, 0.1, 0.2, 'bandpass', 1200); } break;
      case 'door': this._noise(t, 0.25, 0.5, 'lowpass', 700); this._tone('square', 90, 50, t, 0.2, 0.3); break;
      case 'engine': { const o = this._tone('sawtooth', 55, 90, t, 2.2, 0.12); void o; break; }
    }
  }
  horn(vol = 1) { // електричка "ту-ту": two blasts of a two-tone horn (vol < 1: oncoming train warning)
    const c = this.ctx; if (!c) return; const t0 = c.currentTime + 0.02;
    [[0, 0.42], [0.55, 0.75]].forEach(([d, len]) => {
      [349.2, 440, 523.3].forEach((f, i) => {
        const t = t0 + d, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
        o.type = i === 0 ? 'sawtooth' : 'square'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.06);
        lp.type = 'lowpass'; lp.frequency.value = 1800;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * vol, t + 0.05); g.gain.setValueAtTime(0.11 * vol, t + len - 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(lp); lp.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + len + 0.02);
      });
    });
  }
  say(text, { pitch = 1, rate = 1 } = {}) {
    if (this.muted || !('speechSynthesis' in window)) return;
    try {
      const voices = speechSynthesis.getVoices();
      const v = voices.find(v => /^uk/i.test(v.lang)) || voices.find(v => /^ru|^pl|^cs/i.test(v.lang));
      if (!v) return; // no suitable voice — text bubble only
      const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.pitch = pitch; u.rate = rate; u.volume = 1;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch {}
  }
}
