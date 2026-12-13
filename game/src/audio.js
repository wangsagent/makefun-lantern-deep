// audio.js — every sound in Lantern Deep is synthesised with WebAudio:
// soft stone footsteps, a brass key chime, ember warmth, the gate grinding
// open, a wraith's cold hiss, and a quiet plucked-string loop underneath.
// No audio files, nothing loaded. Sound starts on the first user gesture
// (browser policy) and M mutes it.

export class LanternAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime + 0.08);
    }
    return this.muted;
  }

  tone(freq, seconds, type, volume, slideTo) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + seconds);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  noise(seconds, volume, filterFreq) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 600;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t);
  }

  step() { this.noise(0.07, 0.10, 420); } // soft stone scuff, once per cell
  bump() { this.tone(90, 0.12, 'triangle', 0.16, 55); this.noise(0.08, 0.08, 300); }
  ember() { this.tone(660, 0.28, 'sine', 0.14); this.tone(990, 0.36, 'sine', 0.10); }
  key() {
    this.tone(1175, 0.22, 'triangle', 0.16);
    setTimeout(() => this.tone(1568, 0.4, 'triangle', 0.16), 90);
  }
  gateLocked() { this.tone(196, 0.18, 'square', 0.05, 147); this.noise(0.12, 0.10, 900); }
  gateOpen() { this.noise(0.7, 0.16, 240); this.tone(130, 0.7, 'triangle', 0.14, 98); }
  wraith() { this.tone(880, 0.5, 'sawtooth', 0.045, 220); this.noise(0.45, 0.10, 1800); }
  hint() { this.tone(523, 0.3, 'sine', 0.10); this.tone(784, 0.42, 'sine', 0.08); }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.55, 'triangle', 0.15), i * 130));
  }
  click() { this.tone(740, 0.08, 'triangle', 0.10); }

  // A slow pentatonic pluck every couple of seconds while playing; called
  // once per frame with the frame delta, does nothing when muted or idle.
  updateMusic(dt, playing) {
    if (!this.ctx || this.muted || !playing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 1.9 + Math.random() * 1.4;
    const scale = [220, 262, 294, 330, 392, 440];
    const note = scale[this.noteIndex % scale.length];
    this.noteIndex += [1, 2, -1, 3][Math.floor(Math.random() * 4)];
    if (this.noteIndex < 0) this.noteIndex = 2;
    this.tone(note, 1.6, 'triangle', 0.045);
    this.tone(note * 2, 0.9, 'sine', 0.018);
  }
}
