// Fully synthesized audio: cartoony SFX, crew gibberish voices, ambience and a generative bouncy soundtrack.
import { ctx } from './ctx.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Audio {
  constructor() {
    this.ac = null;
    this.muted = false;
    this.adMuted = false;
    this.volume = { master: 0.8, sfx: 0.9, music: 0.45 };
    this.musicOn = true;
    this.last = {};
    this.mode = 'job';
  }
  // must be called from a user gesture (browsers block autoplay)
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = (this.ac = new AC());
    this.master = ac.createGain();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ac.destination);
    this.sfx = ac.createGain();
    this.sfx.connect(this.master);
    this.mus = ac.createGain();
    this.mus.connect(this.master);
    this.amb = ac.createGain();
    this.amb.connect(this.master);
    // shared noise buffer
    const len = ac.sampleRate * 2;
    this.noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // reverb-ish delay for music
    this.applyVolumes();
    this.startAmbience();
    this.startMusic();
  }
  applyVolumes() {
    if (!this.ac) return;
    const m = this.muted || this.adMuted ? 0 : this.volume.master;
    this.master.gain.setTargetAtTime(m, this.ac.currentTime, 0.05);
    this.sfx.gain.value = this.volume.sfx;
    this.mus.gain.setTargetAtTime(this.musicOn ? this.volume.music * 0.5 : 0, this.ac.currentTime, 0.3);
    this.amb.gain.value = 0.35;
  }
  setMuted(m) { this.muted = m; this.applyVolumes(); }
  setAdMute(m) { this.adMuted = m; this.applyVolumes(); }
  get t() { return this.ac.currentTime; }

  // ------------------------------------------------------------ primitives
  env(g, t, a, peak, dec, sus = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus), t + a + dec);
  }
  osc(type, f0, f1, dur, vol, out = this.sfx, t = this.t, a = 0.005) {
    const ac = this.ac;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ac.createGain();
    this.env(g, t, a, vol, dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + a + dur + 0.05);
    return o;
  }
  nz(dur, vol, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, out = this.sfx, t = this.t, a = 0.003) {
    const ac = this.ac;
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = rnd(0.8, 1.2);
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    f.Q.value = q;
    const g = ac.createGain();
    this.env(g, t, a, vol, dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + a + dur + 0.05);
  }

  // ------------------------------------------------------------ sound bank
  play(name, vol = 1) {
    if (!this.ac || this.ac.state !== 'running') return;
    const now = performance.now();
    // rate-limit identical sounds
    if (this.last[name] && now - this.last[name] < 35) return;
    this.last[name] = now;
    const v = vol;
    const t = this.t;
    switch (name) {
      case 'step': this.nz(0.06, 0.12 * v, 'lowpass', 900, 300, 1); this.osc('sine', 90, 60, 0.05, 0.08 * v); break;
      case 'jump': this.nz(0.08, 0.08 * v, 'bandpass', 900, 1600, 1); this.osc('sine', 260, 420, 0.1, 0.06 * v); break;
      case 'land': this.nz(0.12, 0.3 * v, 'lowpass', 700, 150, 1); this.osc('sine', 110, 50, 0.12, 0.25 * v); break;
      case 'nail':
        this.nz(0.05, 0.45 * v, 'highpass', 2500, 2500, 0.7);
        this.osc('square', 1400, 300, 0.05, 0.08 * v);
        this.nz(0.1, 0.3 * v, 'bandpass', 500, 200, 2, this.sfx, t + 0.01);
        break;
      case 'thunk': this.osc('triangle', 220, 90, 0.12, 0.35 * v); this.nz(0.08, 0.25 * v, 'bandpass', 700, 300, 2); break;
      case 'clank': this.osc('square', 820, 780, 0.25, 0.1 * v); this.osc('triangle', 1230, 1200, 0.35, 0.12 * v); this.osc('sine', 2410, 2400, 0.2, 0.06 * v); this.nz(0.05, 0.3 * v, 'highpass', 3000); break;
      case 'wood': this.osc('triangle', 300, 140, 0.1, 0.3 * v); this.nz(0.08, 0.25 * v, 'bandpass', 900, 400, 3); break;
      case 'crack': this.nz(0.25, 0.6 * v, 'bandpass', 1800, 300, 1.2); this.osc('square', 180, 60, 0.18, 0.12 * v); this.nz(0.4, 0.2 * v, 'lowpass', 600, 200, 1, this.sfx, t + 0.05); break;
      case 'whoosh': this.nz(0.22, 0.18 * v, 'bandpass', 400, 1800, 2.5); break;
      case 'pry': this.osc('sawtooth', 300, 900, 0.2, 0.08 * v); this.nz(0.2, 0.2 * v, 'bandpass', 1200, 3000, 4); break;
      case 'plunger': this.osc('sine', 500, 150, 0.15, 0.3 * v); this.nz(0.1, 0.2 * v, 'bandpass', 1500, 600, 2); break;
      case 'suction': this.osc('sine', 120, 700, 0.18, 0.3 * v); this.osc('sine', 700, 400, 0.06, 0.2 * v, this.sfx, t + 0.18); break;
      case 'grapple': this.osc('sawtooth', 200, 1200, 0.25, 0.08 * v); this.nz(0.3, 0.2 * v, 'highpass', 2000, 5000, 1); this.osc('square', 900, 880, 0.05, 0.1 * v, this.sfx, t + 0.12); break;
      case 'inflate': this.nz(0.45, 0.25 * v, 'bandpass', 500, 2200, 3); this.osc('sine', 180, 520, 0.45, 0.07 * v); break;
      case 'pop': this.nz(0.06, 0.6 * v, 'highpass', 1200, 600, 0.8); this.osc('sine', 1100, 200, 0.06, 0.3 * v); break;
      case 'fuse': this.nz(0.6, 0.12 * v, 'highpass', 4000, 6000, 0.5); break;
      case 'boom': this.boom(v); break;
      case 'zap': for (let i = 0; i < 5; i++) this.osc('sawtooth', rnd(80, 160), rnd(60, 120), 0.06, 0.12 * v, this.sfx, t + i * 0.05); this.nz(0.35, 0.3 * v, 'highpass', 3000, 6000, 1); break;
      case 'honk': this.osc('square', 392, 392, 0.22, 0.12 * v); this.osc('square', 494, 494, 0.22, 0.1 * v); this.osc('square', 392, 392, 0.3, 0.12 * v, this.sfx, t + 0.28); this.osc('square', 494, 494, 0.3, 0.1 * v, this.sfx, t + 0.28); break;
      case 'bonk': this.osc('sine', 600, 180, 0.2, 0.45 * v); this.osc('triangle', 1200, 1100, 0.3, 0.06 * v, this.sfx, t + 0.02); break;
      case 'oof': this.voice('oof', 0.9, v); break;
      case 'scream': this.voice('scream', 1.1, v); break;
      case 'splat': this.nz(0.3, 0.6 * v, 'lowpass', 1500, 200, 1); this.osc('sine', 200, 40, 0.3, 0.4 * v); break;
      case 'respawn': [523, 659, 784, 1047].forEach((f, i) => this.osc('triangle', f, f, 0.12, 0.15 * v, this.sfx, t + i * 0.06)); break;
      case 'pickup': [784, 988, 1319].forEach((f, i) => this.osc('square', f, f, 0.08, 0.07 * v, this.sfx, t + i * 0.07)); this.osc('sine', 1568, 1568, 0.3, 0.1 * v, this.sfx, t + 0.2); break;
      case 'bolt': [1319, 1568, 2093].forEach((f, i) => this.osc('triangle', f, f, 0.1, 0.16 * v, this.sfx, t + i * 0.05)); this.osc('sine', 2637, 2637, 0.4, 0.07 * v, this.sfx, t + 0.15); break;
      case 'coin': this.osc('square', 988, 988, 0.05, 0.06 * v); this.osc('square', 1319, 1319, 0.15, 0.06 * v, this.sfx, t + 0.05); break;
      case 'tick': this.osc('square', 1800, 1800, 0.02, 0.04 * v); break;
      case 'switch': this.osc('triangle', 600, 900, 0.05, 0.12 * v); this.nz(0.03, 0.1 * v, 'highpass', 3000); break;
      case 'click': this.osc('triangle', 900, 700, 0.04, 0.12 * v); break;
      case 'hover': this.osc('sine', 1200, 1200, 0.03, 0.04 * v); break;
      case 'nope': this.osc('square', 220, 200, 0.1, 0.08 * v); this.osc('square', 180, 160, 0.14, 0.08 * v, this.sfx, t + 0.1); break;
      case 'grab': this.osc('sine', 300, 500, 0.07, 0.15 * v); this.nz(0.05, 0.1 * v, 'bandpass', 1200, 1200, 2); break;
      case 'drop': this.osc('sine', 400, 250, 0.07, 0.1 * v); break;
      case 'boing': this.osc('sine', 140, 620, 0.12, 0.4 * v); this.osc('sine', 620, 300, 0.35, 0.18 * v, this.sfx, t + 0.12); { const o = this.osc('triangle', 300, 300, 0.4, 0.08 * v, this.sfx, t + 0.05); const lfo = this.ac.createOscillator(); const lg = this.ac.createGain(); lfo.frequency.value = 18; lg.gain.value = 60; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + 0.5); } break;
      case 'powerup': [262, 330, 392, 523, 659, 784].forEach((f, i) => this.osc('square', f, f, 0.08, 0.06 * v, this.sfx, t + i * 0.05)); break;
      case 'checkpoint': [659, 880].forEach((f, i) => this.osc('triangle', f, f, 0.15, 0.15 * v, this.sfx, t + i * 0.09)); break;
      case 'objective': [523, 659, 784, 1047].forEach((f, i) => this.osc('square', f, f, 0.1, 0.07 * v, this.sfx, t + i * 0.08)); this.osc('triangle', 1047, 1047, 0.5, 0.12 * v, this.sfx, t + 0.32); break;
      case 'complete': this.fanfare(v); break;
      case 'fired': [392, 370, 349, 330].forEach((f, i) => this.osc('sawtooth', f, f * 0.98, 0.3, 0.07 * v, this.sfx, t + i * 0.3)); this.osc('sawtooth', 311, 280, 0.9, 0.08 * v, this.sfx, t + 1.2); break;
      case 'cheer': for (let i = 0; i < 4; i++) this.voice('yay', rnd(0.9, 1.4), 0.5 * v, t + i * 0.07); this.nz(0.8, 0.08 * v, 'bandpass', 1800, 1200, 0.6); break;
      case 'coo': this.osc('sine', 420, 380, 0.12, 0.12 * v); this.osc('sine', 450, 360, 0.2, 0.12 * v, this.sfx, t + 0.15); break;
      case 'flap': for (let i = 0; i < 4; i++) this.nz(0.05, 0.12 * v, 'bandpass', 700, 500, 1, this.sfx, t + i * 0.07); break;
      case 'thunder': this.nz(2.5, 0.8 * v, 'lowpass', 900, 60, 0.8, this.amb, t, 0.02); this.nz(1.2, 0.4 * v, 'lowpass', 2000, 200, 1, this.amb, t + 0.05); break;
      case 'piano': [261, 311, 370, 440, 523, 622].forEach((f) => this.osc('triangle', f * rnd(0.97, 1.03), f, 1.2, 0.08 * v)); this.boom(0.5 * v); break;
      case 'ufo': { const o = this.osc('sine', 600, 600, 2.4, 0.1 * v, this.sfx, t, 0.3); const lfo = this.ac.createOscillator(); const lg = this.ac.createGain(); lfo.frequency.value = 6; lg.gain.value = 200; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + 2.6); } break;
      case 'slurp': this.osc('sine', 300, 900, 0.25, 0.15 * v); this.nz(0.25, 0.1 * v, 'bandpass', 600, 2000, 3); this.osc('sine', 500, 1200, 0.1, 0.1 * v, this.sfx, t + 0.3); break;
      case 'whistle': this.osc('sine', 1400, 2400, 0.15, 0.1 * v); this.osc('sine', 2400, 1200, 0.35, 0.1 * v, this.sfx, t + 0.18); break;
      case 'drumroll': for (let i = 0; i < 16; i++) this.nz(0.04, 0.12 * v * (0.5 + i / 32), 'bandpass', 2500, 2500, 1, this.sfx, t + i * 0.05); break;
      case 'stamp': this.osc('sine', 160, 40, 0.25, 0.6 * v); this.nz(0.15, 0.4 * v, 'lowpass', 1500, 200, 1); break;
      case 'camera': this.nz(0.05, 0.3 * v, 'highpass', 4000); this.nz(0.08, 0.2 * v, 'bandpass', 1500, 1500, 2, this.sfx, t + 0.08); break;
      default: break;
    }
  }
  boom(v = 1) {
    const t = this.t;
    this.osc('sine', 120, 30, 0.8, 0.9 * v);
    this.nz(1.2, 0.9 * v, 'lowpass', 2500, 80, 0.7);
    this.nz(0.2, 0.5 * v, 'highpass', 1500, 600, 0.7);
    this.nz(1.6, 0.25 * v, 'lowpass', 400, 60, 0.7, this.sfx, t + 0.1);
  }
  fanfare(v = 1) {
    const t = this.t;
    const seq = [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [784, 0.52], [1047, 0.64]];
    for (const [f, d] of seq) { this.osc('square', f, f, 0.14, 0.07 * v, this.sfx, t + d); this.osc('triangle', f / 2, f / 2, 0.14, 0.1 * v, this.sfx, t + d); }
    this.osc('square', 1319, 1319, 0.7, 0.06 * v, this.sfx, t + 0.8);
    this.osc('triangle', 659, 659, 0.7, 0.1 * v, this.sfx, t + 0.8);
    this.nz(1.0, 0.1 * v, 'highpass', 6000, 8000, 0.5, this.sfx, t + 0.8);
  }
  // little cartoon voices: formant-ish blips
  voice(kind, pitch = 1, v = 1, t = this.t) {
    const ac = this.ac;
    const mk = (f0, f1, dur, at, vol = 0.18) => {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * pitch, at);
      o.frequency.exponentialRampToValueAtTime(f1 * pitch, at + dur);
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900 * pitch;
      f.Q.value = 2.5;
      const f2 = ac.createBiquadFilter();
      f2.type = 'lowpass';
      f2.frequency.value = 2600;
      const g = ac.createGain();
      this.env(g, at, 0.02, vol * v, dur);
      o.connect(f).connect(f2).connect(g).connect(this.sfx);
      o.start(at);
      o.stop(at + dur + 0.1);
    };
    if (kind === 'oof') { mk(260, 150, 0.18, t, 0.22); }
    else if (kind === 'scream') { mk(700, 900, 0.25, t, 0.16); mk(900, 300, 1.1, t + 0.25, 0.16); }
    else if (kind === 'yay') { mk(380, 620, 0.22, t, 0.12); }
    else if (kind === 'hey') { mk(500, 420, 0.12, t, 0.2); mk(600, 700, 0.12, t + 0.13, 0.2); }
  }
  // gibberish speech for crew speech bubbles
  babble(text, pitch = 1) {
    if (!this.ac || this.ac.state !== 'running') return;
    const n = Math.min(14, Math.max(3, Math.round(text.length / 3)));
    const t = this.t;
    for (let i = 0; i < n; i++) {
      const f = (220 + Math.random() * 180) * pitch;
      const at = t + i * 0.075;
      const o = this.ac.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(f, at);
      o.frequency.linearRampToValueAtTime(f * rnd(0.85, 1.2), at + 0.06);
      const bp = this.ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = rnd(700, 1500) * pitch;
      bp.Q.value = 3;
      const g = this.ac.createGain();
      this.env(g, at, 0.008, 0.09, 0.06);
      o.connect(bp).connect(g).connect(this.sfx);
      o.start(at);
      o.stop(at + 0.1);
    }
  }

  // ------------------------------------------------------------ ambience
  startAmbience() {
    const ac = this.ac;
    // city hum + wind: two looping filtered noises
    const mk = (type, f, q, vol) => {
      const s = ac.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const fl = ac.createBiquadFilter();
      fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ac.createGain();
      g.gain.value = vol;
      s.connect(fl).connect(g).connect(this.amb);
      s.start();
      return { s, fl, g };
    };
    this.ambCity = mk('lowpass', 320, 0.5, 0.18);
    this.ambWind = mk('bandpass', 500, 0.8, 0.05);
    this.ambRain = mk('highpass', 3000, 0.3, 0);
  }
  setAmbience({ wind = 0.05, rain = 0, height = 0 }) {
    if (!this.ac) return;
    const t = this.t;
    this.ambWind.g.gain.setTargetAtTime(wind + height * 0.002, t, 0.5);
    this.ambWind.fl.frequency.setTargetAtTime(400 + wind * 2000, t, 0.5);
    this.ambRain.g.gain.setTargetAtTime(rain, t, 0.5);
  }

  // ------------------------------------------------------------ generative music
  startMusic() {
    this.step = 0;
    this.bpm = 116;
    this.nextT = this.ac.currentTime + 0.1;
    this.songSeed = Math.floor(Math.random() * 1000);
    this.makeSong();
    this.timer = setInterval(() => this.schedule(), 40);
  }
  setMusicMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.bpm = mode === 'menu' ? 100 : mode === 'disco' ? 124 : 116;
    this.makeSong();
  }
  makeSong() {
    // chord progressions (scale degrees) in C major
    const progs = [[0, 4, 5, 3], [0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 4, 3], [0, 2, 3, 4]];
    this.prog = progs[Math.floor(Math.random() * progs.length)];
    const key = [0, 2, 5, 7, -3][Math.floor(Math.random() * 5)];
    this.key = key;
    // motif: 8 steps of pentatonic offsets (null = rest)
    const pent = [0, 2, 4, 7, 9, 12];
    this.motif = [];
    for (let i = 0; i < 16; i++) this.motif.push(Math.random() < 0.55 ? pent[Math.floor(Math.random() * pent.length)] : null);
    this.motif2 = this.motif.map((n) => (n !== null && Math.random() < 0.4 ? pent[Math.floor(Math.random() * pent.length)] : n));
    this.bar = 0;
  }
  schedule() {
    if (!this.ac || this.ac.state !== 'running') return;
    const spb = 60 / this.bpm / 4; // 16th note
    while (this.nextT < this.ac.currentTime + 0.15) {
      this.playStep(this.step, this.nextT, spb);
      const swing = this.step % 2 === 0 ? 1.12 : 0.88;
      this.nextT += spb * swing;
      this.step++;
      if (this.step % 16 === 0) this.bar++;
    }
  }
  playStep(s, t, spb) {
    if (!this.musicOn || ctx.paused && this.mode !== 'menu') {
      // keep a soft pad while paused
    }
    const out = this.mus;
    const i16 = s % 16;
    const bar = Math.floor(s / 16);
    const scale = [0, 2, 4, 5, 7, 9, 11];
    const deg = this.prog[bar % 4];
    const rootSemi = scale[deg % 7] + this.key;
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    const chord = [0, 2, 4].map((k) => scale[(deg + k) % 7] + (deg + k >= 7 ? 12 : 0) + this.key);
    const section = Math.floor(bar / 8) % 4; // arrangement: 0 intro-ish, 1 full, 2 breakdown, 3 full
    const menu = this.mode === 'menu';
    // kick
    if (!menu && section !== 2 && (i16 === 0 || i16 === 8 || (i16 === 10 && bar % 2))) {
      this.osc('sine', 140, 45, 0.18, 0.5, out, t);
    }
    // snare / clap
    if (!menu && (i16 === 4 || i16 === 12) && section !== 0) {
      this.nz(0.12, 0.22, 'bandpass', 1800, 1200, 0.8, out, t);
      this.osc('triangle', 220, 160, 0.06, 0.12, out, t);
    }
    // shaker
    if (i16 % 2 === 0 && !menu) this.nz(0.03, i16 % 4 === 2 ? 0.07 : 0.035, 'highpass', 7000, 7000, 0.7, out, t);
    // bass (bouncy tuba-ish)
    if (i16 === 0 || i16 === 6 || i16 === 8 || (i16 === 14 && bar % 2 === 0)) {
      const n = 36 + rootSemi + (i16 === 6 || i16 === 14 ? 7 : 0);
      this.osc('triangle', midi(n), midi(n), spb * 1.8, 0.35, out, t, 0.01);
      this.osc('square', midi(n), midi(n), spb * 1.2, 0.04, out, t, 0.01);
    }
    // plucky chord stabs (marimba / ukulele feel) on off-beats
    if ((i16 % 4 === 2) || (menu && i16 % 8 === 0)) {
      for (const c of chord) {
        const f = midi(60 + c);
        this.osc('sine', f, f, 0.22, 0.07, out, t, 0.004);
        this.osc('triangle', f * 2, f * 2, 0.08, 0.025, out, t, 0.002);
      }
    }
    // melody (whistle / glock), plays in full sections
    if (section === 1 || section === 3 || (menu && bar % 2 === 0)) {
      const motif = bar % 2 ? this.motif2 : this.motif;
      const n = motif[i16];
      if (n !== null && n !== undefined) {
        const f = midi(72 + this.key + n + (scale[deg % 7] > 6 ? -12 : 0) * 0);
        this.osc('sine', f, f, 0.18, 0.09, out, t, 0.006);
        this.osc('sine', f * 3, f * 3, 0.05, 0.015, out, t, 0.002);
      }
    }
    // little fill at end of 8 bars
    if (bar % 8 === 7 && i16 >= 12 && !menu) this.nz(0.05, 0.12, 'bandpass', 900 + i16 * 120, 900, 3, out, t);
    if (s % (16 * 32) === 16 * 32 - 1) this.makeSong();
  }
}
