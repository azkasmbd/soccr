class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  public volume = 0.55;
  public muted = false;
  public crowdEnabled = true;
  public crowdVol = 0.78;
  private crowdSpike = 0;

  private crowdBedSrc: AudioBufferSourceNode | null = null;
  private crowdRumbleFlt: BiquadFilterNode | null = null;
  private crowdRumbleGain: GainNode | null = null;
  private crowdRoarFlt: BiquadFilterNode | null = null;
  private crowdRoarGain: GainNode | null = null;
  private crowdChantFlt: BiquadFilterNode | null = null;
  private crowdChantGain: GainNode | null = null;
  private crowdReady = false;
  private crowdNoiseBuf: AudioBuffer | null = null;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.ensureCrowdBed();
      return;
    }
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Longer pink-weighted stadium noise buffer (4s) for organic seamless crowd loop
      const cLen = Math.floor(this.ctx.sampleRate * 4);
      this.crowdNoiseBuf = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
      const cd = this.crowdNoiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < cLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        const slowWave = 0.85 + 0.15 * Math.sin((i / cLen) * Math.PI * 2 * 3);
        cd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.45 * slowWave));
      }
      this.ensureCrowdBed();
    } catch {
      // Audio unavailable
    }
  }

  private ensureCrowdBed(): void {
    if (!this.ctx || !this.crowdNoiseBuf || this.crowdReady) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.crowdNoiseBuf;
      src.loop = true;

      // Layer 1: Warm deep stadium rumble
      const rumbleFlt = this.ctx.createBiquadFilter();
      rumbleFlt.type = 'lowpass';
      rumbleFlt.frequency.value = 320;
      rumbleFlt.Q.value = 0.7;
      const rumbleGain = this.ctx.createGain();
      rumbleGain.gain.value = 0;

      // Layer 2: Rising tension roar ("OHHHH!") approaching the goal
      const roarFlt = this.ctx.createBiquadFilter();
      roarFlt.type = 'bandpass';
      roarFlt.frequency.value = 680;
      roarFlt.Q.value = 0.65;
      const roarGain = this.ctx.createGain();
      roarGain.gain.value = 0;

      // Layer 3: High-energy vocal scream / stadium eruption layer
      const chantFlt = this.ctx.createBiquadFilter();
      chantFlt.type = 'bandpass';
      chantFlt.frequency.value = 1120;
      chantFlt.Q.value = 0.95;
      const chantGain = this.ctx.createGain();
      chantGain.gain.value = 0;

      src.connect(rumbleFlt);
      rumbleFlt.connect(rumbleGain);
      rumbleGain.connect(this.ctx.destination);

      src.connect(roarFlt);
      roarFlt.connect(roarGain);
      roarGain.connect(this.ctx.destination);

      src.connect(chantFlt);
      chantFlt.connect(chantGain);
      chantGain.connect(this.ctx.destination);

      src.start();
      this.crowdBedSrc = src;
      this.crowdRumbleFlt = rumbleFlt;
      this.crowdRumbleGain = rumbleGain;
      this.crowdRoarFlt = roarFlt;
      this.crowdRoarGain = roarGain;
      this.crowdChantFlt = chantFlt;
      this.crowdChantGain = chantGain;
      this.crowdReady = true;
    } catch {
      // ignore audio init error
    }
  }

  private gain(level: number): GainNode | null {
    if (!this.ctx || this.muted || this.volume < 0.02) return null;
    const g = this.ctx.createGain();
    g.gain.value = level * this.volume;
    g.connect(this.ctx.destination);
    return g;
  }

  private crowdOneShotGain(level: number): GainNode | null {
    if (!this.ctx || this.muted || !this.crowdEnabled || this.crowdVol < 0.02) return null;
    const g = this.ctx.createGain();
    g.gain.value = level * this.crowdVol;
    g.connect(this.ctx.destination);
    return g;
  }

  /** Momentary crowd adrenaline spike on shots, saves, woodwork, corners, or penalties. */
  bumpCrowdExcitement(amount = 0.35): void {
    this.crowdSpike = Math.min(1.45, this.crowdSpike + Math.max(0, amount));
  }

  /**
   * Smoothly modulates continuous stadium ambience based on proximity to goal (0..1)
   * plus momentary event spikes (0..1.45).
   */
  updateCrowdIntensity(proximity01: number, activeMatch: boolean, dt = 1 / 60): void {
    if (this.crowdSpike > 0.001) {
      this.crowdSpike *= Math.exp(-Math.max(0.001, dt) * 1.15);
      if (this.crowdSpike < 0.002) this.crowdSpike = 0;
    }
    if (!this.ctx || !this.crowdReady || !this.crowdRumbleGain || !this.crowdRoarGain || !this.crowdChantGain) return;
    if (!this.crowdRumbleFlt || !this.crowdRoarFlt || !this.crowdChantFlt) return;

    const t = this.ctx.currentTime;
    const effVol = !activeMatch || this.muted || !this.crowdEnabled ? 0 : Math.max(0, Math.min(1, this.crowdVol));
    if (effVol <= 0.005) {
      this.crowdRumbleGain.gain.setTargetAtTime(0, t, 0.14);
      this.crowdRoarGain.gain.setTargetAtTime(0, t, 0.14);
      this.crowdChantGain.gain.setTargetAtTime(0, t, 0.14);
      return;
    }

    const total = Math.max(0, Math.min(1.45, proximity01 + this.crowdSpike));
    const norm = Math.min(1, total);
    const over = Math.max(0, total - 0.65);

    const rGain = (0.09 + norm * 0.24 + over * 0.18) * effVol;
    const oGain = (0.03 + Math.pow(norm, 1.35) * 0.34 + over * 0.24) * effVol;
    const cGain = (Math.max(0, norm - 0.38) * 0.32 + over * 0.34) * effVol;

    this.crowdRumbleGain.gain.setTargetAtTime(Math.min(0.65, rGain), t, 0.15);
    this.crowdRumbleFlt.frequency.setTargetAtTime(280 + norm * 460 + over * 340, t, 0.16);

    this.crowdRoarGain.gain.setTargetAtTime(Math.min(0.68, oGain), t, 0.13);
    this.crowdRoarFlt.frequency.setTargetAtTime(620 + norm * 520 + over * 320, t, 0.14);

    this.crowdChantGain.gain.setTargetAtTime(Math.min(0.62, cGain), t, 0.11);
    this.crowdChantFlt.frequency.setTargetAtTime(980 + norm * 420 + over * 480, t, 0.12);
  }

  /** Silences crowd bed cleanly on menu return or dispose. */
  stopCrowd(): void {
    this.crowdSpike = 0;
    if (!this.ctx || !this.crowdReady) return;
    const t = this.ctx.currentTime;
    this.crowdRumbleGain?.gain.setTargetAtTime(0, t, 0.08);
    this.crowdRoarGain?.gain.setTargetAtTime(0, t, 0.08);
    this.crowdChantGain?.gain.setTargetAtTime(0, t, 0.08);
  }

  /** Preview crowd swell & roar right inside Settings. */
  testCrowdRoar(): void {
    this.unlock();
    const g = this.crowdOneShotGain(0.55);
    if (!g || !this.ctx || !this.crowdNoiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.crowdNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, t);
    bp.frequency.linearRampToValueAtTime(1420, t + 0.35);
    bp.frequency.exponentialRampToValueAtTime(680, t + 1.75);
    bp.Q.value = 0.65;
    src.connect(bp);
    bp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.55 * this.crowdVol, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.85);
    src.start(t);
    src.stop(t + 1.9);
  }

  kick(power = 0.6, driven = false): void {
    const g = this.gain(0.28 + power * 0.3);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    const body = this.ctx.createOscillator();
    body.type = driven ? 'sawtooth' : 'triangle';
    body.frequency.setValueAtTime((driven ? 205 : 160) * pitchJitter + power * 95, t);
    body.frequency.exponentialRampToValueAtTime(36, t + (driven ? 0.14 : 0.11));
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(driven ? 1200 : 780, t);
    body.connect(bodyFilter);
    bodyFilter.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime((0.28 + power * 0.3) * this.volume, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    body.start(t);
    body.stop(t + 0.17);

    if (this.noiseBuf) {
      const ng = this.gain(0.14 + power * 0.2);
      if (ng) {
        const src = this.ctx.createBufferSource();
        const flt = this.ctx.createBiquadFilter();
        src.buffer = this.noiseBuf;
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime((driven ? 2100 : 1450) * pitchJitter, t);
        flt.Q.value = 1.4;
        src.connect(flt);
        flt.connect(ng);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045 + power * 0.02);
        src.start(t);
        src.stop(t + 0.075);
      }
    }
  }

  ballFlightWhoosh(speedNorm = 0.7, spinAbs = 0): void {
    if (!this.noiseBuf || !this.ctx) return;
    const sp = Math.max(0.25, Math.min(1.2, speedNorm));
    const cur = Math.max(0, Math.min(2, spinAbs));
    const dur = 0.34 + sp * 0.3 + cur * 0.1;
    const lvl = 0.08 + sp * 0.095 + Math.min(0.05, cur * 0.025);
    const g = this.gain(lvl);
    if (!g) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    src.loop = true;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(520 + sp * 680 + cur * 240, t);
    flt.frequency.exponentialRampToValueAtTime(210 + sp * 140, t + dur);
    flt.Q.value = cur > 0.65 ? 2.4 : 1.3;
    src.connect(flt);
    flt.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl * this.volume, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.start(t);
    src.stop(t + dur + 0.04);

    if (cur > 0.45) {
      const wg = this.gain(Math.min(0.055, cur * 0.024));
      if (wg) {
        const osc = this.ctx.createOscillator();
        const lfo = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340 + cur * 130, t);
        osc.frequency.exponentialRampToValueAtTime(195 + cur * 55, t + dur);
        lfo.frequency.setValueAtTime(9 + cur * 4, t);
        lg.gain.value = 18 + cur * 10;
        lfo.connect(lg);
        lg.connect(osc.frequency);
        osc.connect(wg);
        wg.gain.setValueAtTime(0.001, t);
        wg.gain.linearRampToValueAtTime(Math.min(0.055, cur * 0.024) * this.volume, t + 0.06);
        wg.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.start(t);
        lfo.start(t);
        osc.stop(t + dur + 0.04);
        lfo.stop(t + dur + 0.04);
      }
    }
  }

  trap(intensity = 0.6): void {
    const k = Math.max(0.25, Math.min(1.2, intensity));
    const g = this.gain(0.13 + k * 0.09);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const jit = 0.9 + Math.random() * 0.2;

    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(125 * jit + k * 30, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.055);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.start(t);
    o.stop(t + 0.08);

    if (this.noiseBuf) {
      const ng = this.gain(0.065 + k * 0.05);
      if (ng) {
        const src = this.ctx.createBufferSource();
        const flt = this.ctx.createBiquadFilter();
        src.buffer = this.noiseBuf;
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(980 * jit, t);
        flt.Q.value = 1.8;
        src.connect(flt);
        flt.connect(ng);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        src.start(t);
        src.stop(t + 0.05);
      }
    }
  }

  dribble(speedNorm = 0.6): void {
    const k = Math.max(0.2, Math.min(1, speedNorm));
    const g = this.gain(0.045 + k * 0.055);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const jit = 0.88 + Math.random() * 0.24;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(118 * jit, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.042);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.start(t);
    o.stop(t + 0.055);
  }

  footstep(sprint = false, intensity = 0.7): void {
    if (!this.noiseBuf || !this.ctx) return;
    const k = Math.max(0.2, Math.min(1.1, intensity));
    const lvl = (sprint ? 0.082 : 0.052) * k;
    const g = this.gain(lvl);
    if (!g) return;
    const t = this.ctx.currentTime;
    const jit = 0.86 + Math.random() * 0.28;

    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime((sprint ? 1150 : 820) * jit, t);
    flt.frequency.exponentialRampToValueAtTime(340, t + 0.055);
    flt.Q.value = 1.1;
    src.connect(flt);
    flt.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl * this.volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    src.start(t);
    src.stop(t + 0.075);

    if (sprint) {
      const hg = this.gain(0.032 * k);
      if (hg) {
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(84 * jit, t);
        o.frequency.exponentialRampToValueAtTime(36, t + 0.045);
        o.connect(hg);
        hg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        o.start(t);
        o.stop(t + 0.055);
      }
    }
  }

  gloveSave(hard = false): void {
    const g = this.gain(hard ? 0.24 : 0.16);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      const flt = this.ctx.createBiquadFilter();
      src.buffer = this.noiseBuf;
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(hard ? 1900 : 1350, t);
      flt.Q.value = 1.5;
      src.connect(flt);
      flt.connect(g);
      g.gain.exponentialRampToValueAtTime(0.001, t + (hard ? 0.09 : 0.06));
      src.start(t);
      src.stop(t + 0.1);
    }
    const tg = this.gain(hard ? 0.2 : 0.12);
    if (tg) {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(hard ? 150 : 120, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.08);
      o.connect(tg);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  netSwish(): void {
    if (!this.noiseBuf || !this.ctx) return;
    const g = this.gain(0.14);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(2200, t);
    flt.frequency.exponentialRampToValueAtTime(680, t + 0.22);
    flt.Q.value = 0.9;
    src.connect(flt);
    flt.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14 * this.volume, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.start(t);
    src.stop(t + 0.28);
  }

  bump(): void {
    const g = this.gain(0.17);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(98, t);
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
    [420, 685, 1140, 1680].forEach((f, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = i ? 'sine' : 'square';
      o.frequency.setValueAtTime(f, t);
      og.gain.setValueAtTime(0.35 / (i + 1), t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 0.5);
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
    const g = this.gain(0.22);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1180, t);
    flt.frequency.exponentialRampToValueAtTime(290, t + 0.28);
    flt.Q.value = 0.85;
    src.connect(flt);
    flt.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22 * this.volume, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.start(t);
    src.stop(t + 0.32);
  }

  roar(dur = 2.4): void {
    if (!this.noiseBuf || !this.ctx) return;
    const g = this.crowdOneShotGain(0.32);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    const flt = this.ctx.createBiquadFilter();
    src.buffer = this.noiseBuf;
    src.loop = true;
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(620, t);
    flt.frequency.linearRampToValueAtTime(1650, t + 0.32);
    flt.frequency.exponentialRampToValueAtTime(480, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32 * this.crowdVol, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt);
    flt.connect(g);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** Explosive stadium goal eruption: sub-bass punch + 3-wave crowd scream + applause + brass fanfare. */
  goalCheer(isPenalty = false): void {
    this.crowdSpike = 1.45;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    if (this.crowdEnabled && !this.muted && this.crowdVol >= 0.02) {
      // 1) Explosive sub-bass stadium boom
      const boomG = this.crowdOneShotGain(0.42);
      if (boomG) {
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(108, t);
        sub.frequency.exponentialRampToValueAtTime(34, t + 0.42);
        sub.connect(boomG);
        boomG.gain.setValueAtTime(0.001, t);
        boomG.gain.linearRampToValueAtTime(0.42 * this.crowdVol, t + 0.015);
        boomG.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
        sub.start(t);
        sub.stop(t + 0.5);
      }

      // 2) Rolling euphoric stadium scream waves
      if (this.noiseBuf) {
        const waves = isPenalty ? [0, 0.42] : [0, 0.35, 0.92];
        waves.forEach((off, idx) => {
          if (!this.ctx || !this.noiseBuf) return;
          const level = idx === 0 ? 0.56 : idx === 1 ? 0.42 : 0.30;
          const g = this.crowdOneShotGain(level);
          if (!g) return;
          const src = this.ctx.createBufferSource();
          const bp = this.ctx.createBiquadFilter();
          src.buffer = this.noiseBuf;
          src.loop = true;
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(idx === 0 ? 720 : 940, t + off);
          bp.frequency.exponentialRampToValueAtTime(idx === 0 ? 1850 : 1580, t + off + 0.24);
          bp.frequency.exponentialRampToValueAtTime(620, t + off + 1.55);
          bp.Q.value = 0.62;
          g.gain.setValueAtTime(0.001, t + off);
          g.gain.linearRampToValueAtTime(level * this.crowdVol, t + off + 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + 1.65);
          src.connect(bp);
          bp.connect(g);
          src.start(t + off);
          src.stop(t + off + 1.7);
        });

        // 3) Dense applause / cheering claps texture
        const clapG = this.crowdOneShotGain(0.24);
        if (clapG) {
          const cSrc = this.ctx.createBufferSource();
          cSrc.buffer = this.noiseBuf;
          cSrc.loop = true;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(1750, t);
          const lfo = this.ctx.createOscillator();
          const lg = this.ctx.createGain();
          lfo.frequency.value = 11;
          lg.gain.value = 0.09 * this.crowdVol;
          lfo.connect(lg);
          lg.connect(clapG.gain);
          cSrc.connect(hp);
          hp.connect(clapG);
          clapG.gain.setValueAtTime(0.001, t);
          clapG.gain.linearRampToValueAtTime(0.22 * this.crowdVol, t + 0.14);
          clapG.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
          cSrc.start(t);
          lfo.start(t);
          cSrc.stop(t + 2.25);
          lfo.stop(t + 2.25);
        }
      }
    }

    // 4) Warm stadium brass goal horn fanfare chord
    const chord = isPenalty ? [261.63, 329.63, 392.0] : [174.61, 220.0, 261.63, 349.23];
    const startOff = 0.08;
    const dur = isPenalty ? 0.78 : 1.24;
    const master = this.gain(0.11);
    if (master) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, t + startOff);
      lp.frequency.linearRampToValueAtTime(1720, t + startOff + 0.22);
      lp.frequency.exponentialRampToValueAtTime(520, t + startOff + dur);
      lp.connect(master);

      master.gain.setValueAtTime(0.001, t + startOff);
      master.gain.linearRampToValueAtTime(0.11 * this.volume, t + startOff + 0.12);
      master.gain.setValueAtTime(0.1 * this.volume, t + startOff + dur * 0.58);
      master.gain.exponentialRampToValueAtTime(0.001, t + startOff + dur);

      chord.forEach((freq, i) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq * 0.985, t + startOff);
        osc.frequency.linearRampToValueAtTime(freq, t + startOff + 0.08);
        og.gain.value = 0.28 / (i === 3 ? 1.4 : 1);
        osc.connect(og);
        og.connect(lp);
        osc.start(t + startOff);
        osc.stop(t + startOff + dur + 0.05);
      });
    }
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
