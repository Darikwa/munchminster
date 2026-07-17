// Tiny WebAudio synth: pellet blips, power-orb fanfare, ghost munch, siren.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._blipAlt = false;
  }
  _ac() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  _tone(freq, dur, type = 'square', gain = 0.05, slide = 0) {
    if (this.muted) return;
    try {
      const ac = this._ac();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, ac.currentTime);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ac.currentTime + dur);
      g.gain.setValueAtTime(gain, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g).connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + dur + 0.02);
    } catch (e) { /* audio unavailable */ }
  }
  pellet() { this._blipAlt = !this._blipAlt; this._tone(this._blipAlt ? 520 : 440, 0.07, 'square', 0.04); }
  orb() { this._tone(220, 0.5, 'sawtooth', 0.06, 400); setTimeout(() => this._tone(440, 0.4, 'sawtooth', 0.05, 300), 120); }
  ghost() { this._tone(700, 0.25, 'square', 0.07, -500); setTimeout(() => this._tone(900, 0.2, 'square', 0.06, -600), 100); }
  crown() { [660, 830, 990, 1320].forEach((f, i) => setTimeout(() => this._tone(f, 0.18, 'triangle', 0.06), i * 90)); }
  hurt() { this._tone(300, 0.5, 'sawtooth', 0.08, -220); }
  jump() { this._tone(330, 0.15, 'sine', 0.04, 180); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => this._tone(f, 0.3, 'triangle', 0.07), i * 140)); }
  chime() { [880, 660, 440].forEach((f, i) => setTimeout(() => this._tone(f, 0.22, 'sine', 0.06), i * 160)); }
  rumbleOn() {
    if (this.muted || this._rumble) return;
    try {
      const ac = this._ac();
      const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain();
      o1.type = 'sawtooth'; o1.frequency.value = 42;
      o2.type = 'sawtooth'; o2.frequency.value = 47;
      g.gain.value = 0.03;
      o1.connect(g); o2.connect(g); g.connect(ac.destination);
      o1.start(); o2.start();
      this._rumble = { o1, o2, g };
    } catch (e) { /* audio unavailable */ }
  }
  rumbleOff() {
    try {
      if (!this._rumble) return;
      const r = this._rumble;
      this._rumble = null;
      r.g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.5);
      setTimeout(() => { try { r.o1.stop(); r.o2.stop(); } catch (e) {} }, 600);
    } catch (e) { /* already gone */ }
  }

  // ---------- London ambience: city bed, passing traffic, distant sirens ----------
  startAmbience() {
    if (this._amb) return;
    try {
      const ac = this._ac();
      // brown-noise city bed through a low-pass — the hum of the West End
      const len = ac.sampleRate * 3;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = ac.createGain();
      g.gain.value = this.muted ? 0 : 0.05;
      src.connect(lp).connect(g).connect(ac.destination);
      src.start();
      this._amb = { src, g, lp, timers: [] };
      // passing traffic swells every so often
      this._amb.timers.push(setInterval(() => this._swell(), 9000 + Math.random() * 8000));
      // a distant siren now and then — this is still central London
      this._amb.timers.push(setInterval(() => { if (Math.random() < 0.5) this._siren(); }, 95000));
    } catch (e) { /* audio unavailable */ }
  }

  setAmbienceLevel(f) { // 1 = day bustle, quieter at night
    if (this._amb) this._amb.g.gain.value = (this.muted ? 0 : 0.05) * f;
  }

  _swell() {
    if (this.muted || !this._amb) return;
    try {
      const ac = this._ac();
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.6;
      const src = ac.createBufferSource();
      src.buffer = buf;
      const lp = ac.createBiquadFilter();
      lp.type = 'bandpass'; lp.frequency.value = 300 + Math.random() * 300; lp.Q.value = 1.2;
      const g = ac.createGain();
      const t = ac.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.02, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.0);
      src.connect(lp).connect(g).connect(ac.destination);
      src.start();
    } catch (e) {}
  }

  _siren() {
    if (this.muted) return;
    try {
      const ac = this._ac();
      const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
      o.type = 'triangle';
      lp.type = 'lowpass'; lp.frequency.value = 1200;
      const t = ac.currentTime;
      for (let i = 0; i < 6; i++) {
        o.frequency.setValueAtTime(i % 2 ? 960 : 700, t + i * 0.55);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.012, t + 0.8);
      g.gain.setValueAtTime(0.012, t + 2.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.3);
      o.connect(lp).connect(g).connect(ac.destination);
      o.start(); o.stop(t + 3.4);
    } catch (e) {}
  }

  bell(strikes) { // church bell on the hour, daytime charm
    if (this.muted) return;
    const n = Math.min(Math.max(strikes, 1), 12);
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        this._tone(392, 1.6, 'triangle', 0.035);
        this._tone(392 * 2.01, 1.1, 'sine', 0.015);
      }, i * 1500);
    }
  }
}
