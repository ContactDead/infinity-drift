// Real-time synthesized audio for Infinity Drift (Web Audio API, no audio files).
import { VEHICLES } from './config.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class AudioEngine {
  constructor() {
    this.ctx = null; this.ready = false;
    this.vol = { master: 0.8, engine: 0.85, ambience: 0.7, ui: 0.7 };
    this.muted = false;
    this.state = { horn: false, throttle: 0, boost: 0, slip: 0, scrape: 0, nitro: 0, speed: 0, rpm: 0, rpmNorm: 0, vehicleId: 'supercar', rain: 0, snow: 0, wind: 0.2, dayF: 1, paused: false, offroad: 0 };
    this._birdTimer = 1.5;
    this._lastGear = 1;
  }

  async init() {
    if (this.ready) { if (this.ctx && this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch (e) {} } return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'interactive' });
      this._build();
      this.ready = true;
      if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch (e) {} }
    } catch (e) { console.warn('Audio init failed', e); this.ready = false; }
  }

  _noiseBuffer(seconds = 2.0) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  _build() {
    const ctx = this.ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 24; this.comp.ratio.value = 5; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.noiseBuf = this._noiseBuffer(2.4);

    const noiseSrc = (loop = true) => { const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; s.start(0); return s; };

    // ---- Engine ----
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 600; this.engFilter.Q.value = 1.2;
    this.engShaper = ctx.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 1.8); } this.engShaper.curve = curve;
    this.engFilter.connect(this.engShaper); this.engShaper.connect(this.engGain); this.engGain.connect(this.master);
    this.engOsc1 = ctx.createOscillator(); this.engOsc1.type = 'sawtooth';
    this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'square';
    this.engOsc3 = ctx.createOscillator(); this.engOsc3.type = 'sine';
    const g1 = ctx.createGain(); g1.gain.value = 0.42; const g2 = ctx.createGain(); g2.gain.value = 0.24; const g3 = ctx.createGain(); g3.gain.value = 0.5;
    this.engOsc1.connect(g1); this.engOsc2.connect(g2); this.engOsc3.connect(g3);
    this.engOsc3Gain = g3;
    g1.connect(this.engFilter); g2.connect(this.engFilter); g3.connect(this.engFilter);
    this.engOsc1.start(); this.engOsc2.start(); this.engOsc3.start();
    // rasp noise modulated by engine
    this.raspSrc = noiseSrc(); this.raspFilter = ctx.createBiquadFilter(); this.raspFilter.type = 'bandpass'; this.raspFilter.frequency.value = 320; this.raspFilter.Q.value = 0.9;
    this.raspGain = ctx.createGain(); this.raspGain.gain.value = 0;
    this.raspSrc.connect(this.raspFilter); this.raspFilter.connect(this.raspGain); this.raspGain.connect(this.engGain);

    // ---- Turbo whistle ----
    this.whistleOsc = ctx.createOscillator(); this.whistleOsc.type = 'sine'; this.whistleOsc.frequency.value = 1400;
    this.whistleGain = ctx.createGain(); this.whistleGain.gain.value = 0;
    this.whistleOsc.connect(this.whistleGain); this.whistleGain.connect(this.master); this.whistleOsc.start();

    // ---- Continuous noise beds ----
    const bed = (type, freq, q, gainVal) => {
      const src = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = gainVal; src.connect(f); f.connect(gn); gn.connect(this.master); return { src, f, gn };
    };
    this.tyreBed = bed('bandpass', 1150, 5.5, 0);      // squeal
    this.scrapeBed = bed('highpass', 2600, 0.8, 0);    // guardrail scrape
    this.rainBed = bed('lowpass', 1400, 0.5, 0);       // rain
    this.windBed = bed('bandpass', 420, 0.6, 0);       // wind
    this.nitroBed = bed('bandpass', 950, 1.1, 0);      // nitro whoosh
    this.ambBed = bed('bandpass', 2900, 0.7, 0);       // leaves / air
    // Squeal wobble LFO on the tyre filter frequency
    this.squealLfo = ctx.createOscillator(); this.squealLfo.frequency.value = 6.3; this.squealLfoGain = ctx.createGain(); this.squealLfoGain.gain.value = 160;
    this.squealLfo.connect(this.squealLfoGain); this.squealLfoGain.connect(this.tyreBed.f.frequency); this.squealLfo.start();

    // ---- Horn ----
    this.hornGain = ctx.createGain(); this.hornGain.gain.value = 0;
    this.hornFilter = ctx.createBiquadFilter(); this.hornFilter.type = 'lowpass'; this.hornFilter.frequency.value = 2200;
    this.hornOscA = ctx.createOscillator(); this.hornOscA.type = 'square'; this.hornOscA.frequency.value = 415;
    this.hornOscB = ctx.createOscillator(); this.hornOscB.type = 'sawtooth'; this.hornOscB.frequency.value = 523;
    const hg = ctx.createGain(); hg.gain.value = 0.5;
    this.hornOscA.connect(this.hornFilter); this.hornOscB.connect(this.hornFilter); this.hornFilter.connect(this.hornGain); this.hornGain.connect(this.master);
    this.hornOscA.start(); this.hornOscB.start();
    this.birdGain = ctx.createGain(); this.birdGain.gain.value = 0; this.birdGain.connect(this.master);
  }

  setVolumes(v) { this.vol = { ...this.vol, ...v }; }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol.master, this.ctx.currentTime, 0.04); }

  setVehicle(id) {
    const s = VEHICLES[id]?.sound || VEHICLES.supercar.sound;
    this.sound = s;
    if (this.engOsc1) {
      this.engOsc1.type = s.wave;
      this.engOsc2.type = s.wave === 'sawtooth' ? 'square' : 'sawtooth';
    }
  }

  // One-shot helpers ---------------------------------------------------------
  _burst({ type = 'bandpass', freq = 1500, q = 1, gain = 0.3, dur = 0.25, sweepTo = null, attack = 0.008, curve = 'exp' }) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(30, sweepTo), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * this.vol.ui), t + attack);
    if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + dur); else g.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.2); src.stop(t + dur + 0.05);
  }

  blowOff() { this._burst({ freq: 2200, q: 2.2, gain: 0.34, dur: 0.32, sweepTo: 900 }); }
  backfire() { this._burst({ type: 'lowpass', freq: 700, q: 0.7, gain: 0.45, dur: 0.16, sweepTo: 140 }); }
  thud(intensity = 1) { this._burst({ type: 'lowpass', freq: 260, q: 0.8, gain: clamp(0.35 * intensity, 0.1, 0.7), dur: 0.22, sweepTo: 70 }); }
  thunder() {
    if (!this.ready) return;
    this._burst({ type: 'lowpass', freq: 420, q: 0.5, gain: 0.7, dur: 2.2, sweepTo: 60, attack: 0.05 });
    setTimeout(() => this._burst({ type: 'lowpass', freq: 240, q: 0.5, gain: 0.45, dur: 1.8, sweepTo: 50, attack: 0.08 }), 220);
  }
  wipeThump() { this._burst({ type: 'lowpass', freq: 500, q: 1, gain: 0.12, dur: 0.12, sweepTo: 180 }); }
  click(freq = 720) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime; const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.7, t + 0.06);
    g.gain.setValueAtTime(0.09 * this.vol.ui, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.12);
  }
  chime() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.06); g.gain.exponentialRampToValueAtTime(0.08 * this.vol.ui, t + i * 0.06 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + 0.35); o.connect(g); g.connect(this.master); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.4); });
  }
  bird() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime; const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; const f0 = 2100 + Math.random() * 1400;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (1.25 + Math.random() * 0.3), t + 0.07); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035 * this.vol.ambience, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.22);
    if (Math.random() < 0.5) setTimeout(() => { if (this.ready && !this.state.paused) this.bird(); }, 170 + Math.random() * 120);
  }

  // Core per-frame mix --------------------------------------------------------
  update(dt, st) {
    if (!this.ready) return;
    Object.assign(this.state, st);
    const s = this.state, ctx = this.ctx, t = ctx.currentTime;
    const v = VEHICLES[s.vehicleId], snd = v.sound;
    if (!snd) return;
    const paused = s.paused;
    const engVol = this.vol.engine * (paused ? 0.0 : 1);
    // Firing frequency; a touch of smoothing happens via setTargetAtTime.
    const rpm = Math.max(v.idleRpm * 0.8, s.rpm);
    const fire = rpm / 60 * (snd.octave >= 1.6 ? snd.octave : snd.octave * 1.4);
    const load = s.throttle;
    const f1 = clamp(fire, 24, 900);
    this.engOsc1.frequency.setTargetAtTime(f1, t, 0.025);
    this.engOsc2.frequency.setTargetAtTime(f1 * 0.5, t, 0.03);
    this.engOsc3.frequency.setTargetAtTime(f1 * 0.25, t, 0.03);
    this.engFilter.frequency.setTargetAtTime(260 + s.rpmNorm * 1700 + load * 1400, t, 0.04);
    this.engFilter.Q.setTargetAtTime(1.0 + load * 2.0, t, 0.05);
    const volTarget = engVol * (0.075 + s.rpmNorm * 0.11 + load * 0.14) * snd.loud;
    this.engGain.gain.setTargetAtTime(volTarget, t, 0.04);
    // sub oscillator level depends on the vehicle's character
    this.engOsc3Gain.gain.setTargetAtTime(snd.octave >= 1.5 ? 0.22 : 0.72, t, 0.1);
    this.raspFilter.frequency.setTargetAtTime(220 + s.rpmNorm * 560, t, 0.06);
    this.raspGain.gain.setTargetAtTime(engVol * load * snd.rasp * 0.11, t, 0.05);
    // turbo
    const whistle = (s.boost || 0) * (snd.turbo > 0 ? 1 : 0) * engVol;
    this.whistleOsc.frequency.setTargetAtTime(900 + s.boost * 3400 + s.rpmNorm * 500, t, 0.06);
    this.whistleGain.gain.setTargetAtTime(whistle * 0.055, t, 0.06);
    // tyre squeal: slip angle + wheelspin, speed and surface
    const squeal = clamp((s.slip || 0) * 1.25 + (s.wheelspin || 0) * 0.7, 0, 1) * clamp(s.speed / 14, 0, 1) * (paused ? 0 : 1);
    this.tyreBed.gn.gain.setTargetAtTime(squeal * 0.24 * this.vol.ambience, t, 0.06);
    this.tyreBed.f.frequency.setTargetAtTime(1000 + squeal * 500 + (s.offroad || 0) * 420, t, 0.08);
    // scrape
    this.scrapeBed.gn.gain.setTargetAtTime(clamp(s.scrape || 0, 0, 1) * 0.4 * this.vol.ambience, t, 0.025);
    this.scrapeBed.f.frequency.setTargetAtTime(2400 + (s.scrape || 0) * 1500, t, 0.05);
    // rain, wind, leaf ambience
    this.rainBed.gn.gain.setTargetAtTime((paused ? 0 : (s.rain || 0) * 0.17 * this.vol.ambience), t, 0.2);
    this.windBed.f.frequency.setTargetAtTime(330 + Math.min(1, s.speed / 70) * 520, t, 0.15);
    this.windBed.gn.gain.setTargetAtTime((paused ? 0 : (0.025 + Math.min(1, s.speed / 75) * 0.14 + s.wind * 0.035) * this.vol.ambience), t, 0.15);
    this.ambBed.gn.gain.setTargetAtTime((paused ? 0 : clamp(s.dayF, 0, 1) * (1 - (s.rain || 0)) * (1 - (s.snow || 0) * 0.7) * 0.035 * this.vol.ambience), t, 0.3);
    // nitro whoosh
    this.nitroBed.gn.gain.setTargetAtTime((paused ? 0 : (s.nitro || 0) * 0.22 * this.vol.ambience), t, 0.04);
    this.nitroBed.f.frequency.setTargetAtTime(700 + (s.nitro || 0) * 1400, t, 0.08);
    // horn
    this.hornGain.gain.setTargetAtTime(s.horn && !paused ? 0.26 * this.vol.ui : 0, t, 0.015);
    // birds during calm daylight
    if (!paused && s.dayF > 0.4 && (s.rain || 0) < 0.1) {
      this._birdTimer -= dt;
      if (this._birdTimer <= 0) { this._birdTimer = 1.6 + Math.random() * 4.2; if (Math.random() < 0.65) this.bird(); }
    }
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.05);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
}
