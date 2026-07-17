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
}
