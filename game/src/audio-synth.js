// audio-synth.js — a little radial engine and dawn wind, synthesised.
// One job: every sound in the game, no audio files. Engine pitch follows
// the throttle, wind rises with speed, rings chime, crates thump,
// touchdowns thud and crashes crunch. Starts on first input (browser
// autoplay rules), M mutes.

export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.windGain = null;
    this.master = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch from throttle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 2.2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineFilter = filter;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 72;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 36;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.55;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Wind: looped filtered noise, gain from airspeed.
    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // soften toward brown noise
      data[i] = last * 1.6;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }

  // Called every frame with the flight state.
  update(state, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = state.engineOn && flying ? 0.24 + state.throttle * 0.76 : 0;
    const freq = 46 + rpm * 118;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(380 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying && state.engineOn ? 0.05 + rpm * 0.075 : 0, t, 0.12);
    const wind = flying ? Math.min(0.16, Math.max(0, (state.speedKt - 42) / 620)) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.18);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.03);
    }
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noiseBurst(dur, gain, freqFrom, freqTo) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freqFrom, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(freqTo, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
  }

  ring() {
    this.tone(880, 0.32, 'sine', 0.16);
    this.tone(1318, 0.42, 'sine', 0.13, 0.09);
  }

  crate() {
    this.noiseBurst(0.22, 0.2, 700, 180);
    this.tone(196, 0.3, 'triangle', 0.14, 0.02);
  }

  photo() {
    this.noiseBurst(0.07, 0.12, 4200, 2600);
    this.tone(1568, 0.16, 'sine', 0.08, 0.06);
  }

  gear() {
    this.noiseBurst(0.14, 0.1, 900, 320);
    this.tone(330, 0.12, 'square', 0.05);
  }

  flap() {
    this.noiseBurst(0.18, 0.07, 1400, 600);
  }

  touchdown() {
    this.noiseBurst(0.3, 0.26, 520, 120);
    this.tone(82, 0.34, 'sine', 0.22, 0, 54);
  }

  crash() {
    this.noiseBurst(0.85, 0.4, 2400, 90);
    this.tone(64, 0.8, 'sawtooth', 0.18, 0, 32);
  }

  stallWarn() {
    this.tone(1046, 0.13, 'square', 0.045);
  }

  fanfare(success) {
    if (success) {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.14, i * 0.13));
    } else {
      [392, 330, 262].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.12, i * 0.16));
    }
  }
}
