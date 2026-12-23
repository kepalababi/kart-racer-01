// All sound is synthesized with WebAudio — no files, no network.
// The context only starts after a user gesture (browser policy), and
// every cue is a short oscillator/noise envelope so nothing can clip
// into a wall of noise when eight karts boost at once.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.engineGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Player engine: a sawtooth through a lowpass, pitch follows speed.
    this.engine = this.ctx.createOscillator();
    this.engine.type = 'sawtooth';
    this.engine.frequency.value = 62;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engine.connect(filter).connect(this.engineGain).connect(this.master);
    this.engine.start();
  }

  setEngine(speedRatio, racing) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const target = racing && !this.muted ? 0.028 + Math.abs(speedRatio) * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    this.engine.frequency.setTargetAtTime(58 + Math.abs(speedRatio) * 165, t, 0.06);
  }

  tone(freq, dur, { type = 'square', vol = 0.12, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, { vol = 0.14, from = 900, to = 2400, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    const mine = event.kart === 0;
    switch (event.type) {
      case 'count':
        this.tone(event.n === 0 ? 880 : 440, event.n === 0 ? 0.42 : 0.18, { vol: 0.16 });
        break;
      case 'go':
        this.tone(880, 0.4, { vol: 0.16 });
        this.tone(1320, 0.4, { vol: 0.08, delay: 0.02 });
        break;
      case 'pickup':
        if (mine) { this.tone(660, 0.09, { vol: 0.1 }); this.tone(990, 0.12, { vol: 0.1, delay: 0.07 }); }
        break;
      case 'itemReady':
        if (mine) this.tone(1180, 0.14, { type: 'triangle', vol: 0.14 });
        break;
      case 'boost':
      case 'pad':
        if (mine) { this.noise(0.55, { vol: 0.16, from: 500, to: 3200 }); this.tone(220, 0.5, { type: 'sawtooth', vol: 0.05, slideTo: 660 }); }
        break;
      case 'driftBoost':
        if (mine) this.noise(0.4, { vol: 0.12, from: 700, to: 2600 });
        break;
      case 'spin':
        if (mine) this.tone(720, 0.55, { type: 'triangle', vol: 0.14, slideTo: 140 });
        break;
      case 'shield':
        if (mine) this.tone(520, 0.3, { type: 'sine', vol: 0.14, slideTo: 940 });
        break;
      case 'shieldBlock':
        if (mine) this.tone(980, 0.2, { type: 'sine', vol: 0.14, slideTo: 620 });
        break;
      case 'slick':
        if (mine) this.tone(300, 0.18, { type: 'sine', vol: 0.1, slideTo: 150 });
        break;
      case 'wall':
      case 'bump':
        if (mine) this.noise(0.16, { vol: 0.13, from: 300, to: 120 });
        break;
      case 'lap':
        if (mine) { this.tone(784, 0.14, { vol: 0.12 }); this.tone(1046, 0.2, { vol: 0.12, delay: 0.12 }); }
        break;
      case 'finish':
        if (mine) {
          [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.32, { type: 'triangle', vol: 0.15, delay: i * 0.14 }));
        }
        break;
      default:
        break;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
