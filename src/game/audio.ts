class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  public volume = 0.55;
  public muted = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      // Audio unavailable
    }
  }

  private gain(level: number): GainNode | null {
    if (!this.ctx || this.muted || this.volume < 0.02) return null;
    const g = this.ctx.createGain();
    g.gain.value = level * this.volume;
    g.connect(this.ctx.destination);
    return g;
  }

  kick(power = 0.6, driven = false): void {
    const g = this.gain(0.26 + power * 0.28);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;
    const o = this.ctx.createOscillator();
    o.type = driven ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime((driven ? 210 : 165) * pitchJitter + power * 95, t);
    o.frequency.exponentialRampToValueAtTime(38, t + (driven ? 0.14 : 0.11));
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.start(t);
    o.stop(t + 0.16);
  }

  trap(): void {
    const g = this.gain(0.14);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(140 * (0.92 + Math.random() * 0.16), t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.055);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    o.start(t);
    o.stop(t + 0.075);
  }

  bump(): void {
    const g = this.gain(0.16);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.085);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    o.start(t);
    o.stop(t + 0.1);
  }

  clang(): void {
    const g = this.gain(0.36);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    [420, 685, 1140].forEach((f, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = i ? 'sine' : 'square';
      o.frequency.setValueAtTime(f, t);
      og.gain.setValueAtTime(0.35 / (i + 1), t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 0.46);
    });
  }

  whistle(kind: 's' | 'l' | 't' = 's'): void {
    const g = this.gain(0.18);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const offsets = kind === 't' ? [0, 0.22, 0.44] : [0];
    offsets.forEach((off, i) => {
      if (!this.ctx) return;
      const t0 = t + off;
      const dur = i === 2 ? 0.38 : kind === 'l' ? 0.5 : 0.19;
      const o = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      const og = this.ctx.createGain();
      o.frequency.setValueAtTime(2880, t0);
      lfo.frequency.setValueAtTime(34, t0);
      lg.gain.value = 140;
      lfo.connect(lg);
      lg.connect(o.frequency);
      og.gain.setValueAtTime(0.001, t0);
      og.gain.linearRampToValueAtTime(0.85, t0 + 0.02);
      og.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(og);
      og.connect(g);
      o.start(t0);
      lfo.start(t0);
      o.stop(t0 + dur + 0.02);
      lfo.stop(t0 + dur + 0.02);
    });
  }

  tackle(): void {
    if (!this.noiseBuf || !this.ctx) return;
    const g = this.gain(0.19);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(920, t);
    flt.frequency.exponentialRampToValueAtTime(300, t + 0.26);
    src.connect(flt);
    flt.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.start(t);
    src.stop(t + 0.3);
  }

  roar(dur = 2.4): void {
    if (!this.noiseBuf || !this.ctx) return;
    const g = this.gain(0.24);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    src.loop = true;
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(580, t);
    flt.frequency.linearRampToValueAtTime(1450, t + 0.32);
    flt.frequency.exponentialRampToValueAtTime(480, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24 * this.volume, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt);
    flt.connect(g);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  ui(): void {
    const g = this.gain(0.08);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(660, t);
    o.frequency.exponentialRampToValueAtTime(920, t + 0.04);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    o.start(t);
    o.stop(t + 0.065);
  }
}

export const SFX = new SoundEngine();
