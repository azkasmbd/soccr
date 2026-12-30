class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private crowdStereoBuf: AudioBuffer | null = null;
  private warmAirBuf: AudioBuffer | null = null;
  public volume = 0.55;
  public muted = false;
  public crowdEnabled = true;
  public crowdVol = 0.78;
  private crowdSpike = 0;
  private drumPhase = 0;

  private crowdReady = false;
  private crowdMasterGain: GainNode | null = null;
  private crowdChestGain: GainNode | null = null;
  private crowdFormantOGain: GainNode | null = null;
  private crowdFormantOFlt: BiquadFilterNode | null = null;
  private crowdFormantAGain: GainNode | null = null;
  private crowdFormantAFlt: BiquadFilterNode | null = null;
  private crowdCheerGain: GainNode | null = null;
  private crowdCheerFlt: BiquadFilterNode | null = null;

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
      const sr = this.ctx.sampleRate;

      // Crisp short white noise buffer for transient snaps (whistle/tackle/claps)
      const len = Math.floor(sr);
      this.noiseBuf = this.ctx.createBuffer(1, len, sr);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      // Warm brown-pink stereo buffer (5s) for organic Doppler air rush (zero harsh hiss!)
      const airLen = Math.floor(sr * 2.5);
      this.warmAirBuf = this.ctx.createBuffer(2, airLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const ad = this.warmAirBuf.getChannelData(ch);
        let lp = 0;
        let lp2 = 0;
        for (let i = 0; i < airLen; i++) {
          const w = Math.random() * 2 - 1;
          lp = lp * 0.94 + w * 0.06;
          lp2 = lp2 * 0.85 + lp * 0.15;
          ad[i] = Math.max(-1, Math.min(1, lp2 * 4.2));
        }
      }

      // Stereo decorrelated stadium crowd texture (6s) shaped like layered human murmur waves
      const cLen = Math.floor(sr * 6);
      this.crowdStereoBuf = this.ctx.createBuffer(2, cLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const cd = this.crowdStereoBuf.getChannelData(ch);
        let p0 = 0; let p1 = 0; let p2 = 0; let p3 = 0;
        const ph = ch * 1.9;
        for (let i = 0; i < cLen; i++) {
          const w = Math.random() * 2 - 1;
          // Deep Voss-style pink/brown weighting removes harsh radio-static treble
          p0 = 0.9985 * p0 + w * 0.032;
          p1 = 0.990 * p1 + w * 0.045;
          p2 = 0.960 * p2 + w * 0.060;
          p3 = 0.880 * p3 + w * 0.035;
          const t = (i / cLen) * Math.PI * 2;
          // Slow organic breathing & scattered chant swell
          const swell =
            0.78 +
            0.12 * Math.sin(t * 2 + ph) +
            0.07 * Math.sin(t * 5 + ph * 0.7) +
            0.04 * Math.sin(t * 11 + ph * 1.3);
          const grain = 0.9 + 0.1 * Math.sin(t * 47 + Math.sin(t * 7 + ph) * 2.2);
          cd[i] = Math.max(-1, Math.min(1, (p0 + p1 + p2 + p3) * 1.15 * swell * grain));
        }
      }

      this.ensureCrowdBed();
    } catch {
      // Audio unavailable
    }
  }

  private ensureCrowdBed(): void {
    if (!this.ctx || !this.crowdStereoBuf || this.crowdReady) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.crowdStereoBuf;
      src.loop = true;

      // Warm stadium master lowpass removes all tinny static hiss (> 2.65 kHz)
      const master = this.ctx.createGain();
      master.gain.value = 0;
      const warmLP = this.ctx.createBiquadFilter();
      warmLP.type = 'lowpass';
      warmLP.frequency.value = 2650;
      warmLP.Q.value = 0.55;
      master.connect(warmLP);
      warmLP.connect(this.ctx.destination);

      // Formant 1: Stadium bowl chest hum (215 Hz)
      const chestFlt = this.ctx.createBiquadFilter();
      chestFlt.type = 'lowpass';
      chestFlt.frequency.value = 235;
      chestFlt.Q.value = 1.25;
      const chestGain = this.ctx.createGain();
      chestGain.gain.value = 0.0;

      // Formant 2: Vowel "O / U" collective murmur & anticipation (470 Hz)
      const fOFlt = this.ctx.createBiquadFilter();
      fOFlt.type = 'bandpass';
      fOFlt.frequency.value = 470;
      fOFlt.Q.value = 2.2;
      const fOGain = this.ctx.createGain();
      fOGain.gain.value = 0.0;

      // Formant 3: Vowel "OH / AH" rising vocal roar (930 Hz)
      const fAFlt = this.ctx.createBiquadFilter();
      fAFlt.type = 'bandpass';
      fAFlt.frequency.value = 930;
      fAFlt.Q.value = 2.5;
      const fAGain = this.ctx.createGain();
      fAGain.gain.value = 0.0;

      // Formant 4: Open-air cheering "E" excitement (1880 Hz)
      const cheerFlt = this.ctx.createBiquadFilter();
      cheerFlt.type = 'bandpass';
      cheerFlt.frequency.value = 1880;
      cheerFlt.Q.value = 1.65;
      const cheerGain = this.ctx.createGain();
      cheerGain.gain.value = 0.0;

      src.connect(chestFlt); chestFlt.connect(chestGain); chestGain.connect(master);
      src.connect(fOFlt); fOFlt.connect(fOGain); fOGain.connect(master);
      src.connect(fAFlt); fAFlt.connect(fAGain); fAGain.connect(master);
      src.connect(cheerFlt); cheerFlt.connect(cheerGain); cheerGain.connect(master);

      // Gentle slow stereo formant drift so voices sound alive, never static
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.23;
      const lfoG = this.ctx.createGain();
      lfoG.gain.value = 55;
      lfo.connect(lfoG);
      lfoG.connect(fOFlt.frequency);
      lfoG.connect(fAFlt.frequency);

      src.start();
      lfo.start();

      this.crowdMasterGain = master;
      this.crowdChestGain = chestGain;
      this.crowdFormantOFlt = fOFlt;
      this.crowdFormantOGain = fOGain;
      this.crowdFormantAFlt = fAFlt;
      this.crowdFormantAGain = fAGain;
      this.crowdCheerFlt = cheerFlt;
      this.crowdCheerGain = cheerGain;
      this.crowdReady = true;
    } catch {
      // ignore init failure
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

  private playDistantDrumBeat(intensity: number): void {
    const g = this.crowdOneShotGain(0.055 + intensity * 0.045);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    osc.connect(lp);
    lp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime((0.055 + intensity * 0.045) * this.crowdVol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  bumpCrowdExcitement(amount = 0.35): void {
    this.crowdSpike = Math.min(1.45, this.crowdSpike + Math.max(0, amount));
  }

  updateCrowdIntensity(proximity01: number, activeMatch: boolean, dt = 1 / 60): void {
    if (this.crowdSpike > 0.001) {
      this.crowdSpike *= Math.exp(-Math.max(0.001, dt) * 1.1);
      if (this.crowdSpike < 0.002) this.crowdSpike = 0;
    }
    if (!this.ctx || !this.crowdReady || !this.crowdMasterGain) return;

    const t = this.ctx.currentTime;
    const effVol = !activeMatch || this.muted || !this.crowdEnabled ? 0 : Math.max(0, Math.min(1, this.crowdVol));
    if (effVol <= 0.005) {
      this.crowdMasterGain.gain.setTargetAtTime(0, t, 0.16);
      return;
    }

    const total = Math.max(0, Math.min(1.45, proximity01 + this.crowdSpike));
    const norm = Math.min(1, total);
    const over = Math.max(0, total - 0.62);

    this.crowdMasterGain.gain.setTargetAtTime(effVol * 0.85, t, 0.14);
    this.crowdChestGain?.gain.setTargetAtTime(0.24 + norm * 0.36 + over * 0.22, t, 0.15);
    this.crowdFormantOGain?.gain.setTargetAtTime(0.16 + Math.pow(norm, 1.15) * 0.44 + over * 0.24, t, 0.13);
    this.crowdFormantAGain?.gain.setTargetAtTime(0.05 + Math.pow(norm, 1.45) * 0.48 + over * 0.32, t, 0.12);
    this.crowdCheerGain?.gain.setTargetAtTime(Math.max(0, norm - 0.36) * 0.32 + over * 0.28, t, 0.11);

    // Subtle vocal vowel shift as players approach box ("mm-oo" -> "OHH!")
    this.crowdFormantOFlt?.frequency.setTargetAtTime(440 + norm * 165, t, 0.18);
    this.crowdFormantAFlt?.frequency.setTargetAtTime(860 + norm * 270 + over * 190, t, 0.15);
    this.crowdCheerFlt?.frequency.setTargetAtTime(1750 + norm * 320, t, 0.15);

    // Organic distant supporter drum cadence during tense attacks (> 0.38)
    if (norm > 0.38 && activeMatch) {
      this.drumPhase += dt * (1.15 + norm * 0.55);
      if (this.drumPhase >= 1.0) {
        this.drumPhase -= 1.0;
        this.playDistantDrumBeat(norm);
      }
    }
  }

  stopCrowd(): void {
    this.crowdSpike = 0;
    if (!this.ctx || !this.crowdReady || !this.crowdMasterGain) return;
    this.crowdMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }

  testCrowdRoar(): void {
    this.unlock();
    if (!this.ctx || !this.crowdStereoBuf || !this.crowdEnabled || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.crowdStereoBuf;
    const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(480, t); f1.frequency.linearRampToValueAtTime(760, t + 0.45); f1.Q.value = 1.6;
    const f2 = this.ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 2100;
    const g = this.crowdOneShotGain(0.58);
    if (!g) return;
    src.connect(f1); f1.connect(f2); f2.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.58 * this.crowdVol, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.85);
    src.start(t);
    src.stop(t + 1.9);
  }

  /**
   * 4-layer physical pressurized-leather kick sound:
   * 1) Hollow match-ball bladder resonance (THOOM)
   * 2) Short stitched-panel cleat snap transient (CRACK)
   * 3) Visceral sub-air punch on Power / Volley / Finishing
   * 4) Subtle turf grass follow-through brush
   */
  kick(power = 0.6, driven = false, style = ''): void {
    const p = Math.max(0.15, Math.min(1.2, power));
    const isFinesse = style === 'FINESSE' || style === 'TRIVELA';
    const isBoom = driven || style === 'CLINICAL_FINISH' || style === 'KNUCKLE' || style === 'STRAIGHT_LASER' || p > 0.72;
    const g = this.gain(0.28 + p * 0.30);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const jit = 0.94 + Math.random() * 0.12;

    // 1) Pressurized ball bladder resonance (pitch-dropping hollow thoom)
    const bladder = this.ctx.createOscillator();
    bladder.type = 'sine';
    const fStart = (isFinesse ? 148 : isBoom ? 128 : 138) * jit + p * 52;
    const fEnd = (isFinesse ? 56 : 44) * jit;
    bladder.frequency.setValueAtTime(fStart, t);
    bladder.frequency.exponentialRampToValueAtTime(fEnd, t + (isBoom ? 0.115 : 0.085));
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.001, t);
    bGain.gain.linearRampToValueAtTime(isBoom ? 1.0 : 0.85, t + 0.004);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + (isBoom ? 0.14 : 0.10));
    bladder.connect(bGain); bGain.connect(g);
    bladder.start(t); bladder.stop(t + 0.15);

    // Subtle 2nd hollow harmonic overtone of spherical ball
    const overtone = this.ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(fStart * 2.05, t);
    overtone.frequency.exponentialRampToValueAtTime(fEnd * 1.9, t + 0.06);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.24, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    overtone.connect(oGain); oGain.connect(g);
    overtone.start(t); overtone.stop(t + 0.07);

    // 2) Short boot-on-panel leather crack (14ms transient, lowpass shaped -> never static hiss!)
    if (this.noiseBuf) {
      const ng = this.gain((isBoom ? 0.24 : 0.14) + p * 0.14);
      if (ng) {
        const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime((isFinesse ? 1280 : isBoom ? 920 : 1080) * jit, t);
        bp.Q.value = 1.1;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = isBoom ? 2600 : 2100;
        src.connect(bp); bp.connect(lp); lp.connect(ng);
        ng.gain.setValueAtTime(0.001, t);
        ng.gain.linearRampToValueAtTime((isBoom ? 0.24 : 0.14) * this.volume, t + 0.002);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.026 + p * 0.012);
        src.start(t); src.stop(t + 0.045);
      }
    }

    // 3) Deep sub-air punch on Power / Volley / Finishing strikes
    if (isBoom) {
      const sg = this.gain(0.18 + p * 0.12);
      if (sg) {
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(76 * jit, t);
        sub.frequency.exponentialRampToValueAtTime(32, t + 0.095);
        sub.connect(sg);
        sg.gain.setValueAtTime(0.001, t);
        sg.gain.linearRampToValueAtTime((0.18 + p * 0.12) * this.volume, t + 0.004);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        sub.start(t); sub.stop(t + 0.12);
      }
    }

    // 4) Soft turf brush follow-through
    if (this.warmAirBuf && p > 0.35) {
      const tg = this.gain(0.08 + p * 0.06);
      if (tg) {
        const ts = this.ctx.createBufferSource(); ts.buffer = this.warmAirBuf;
        const tf = this.ctx.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 420 * jit; tf.Q.value = 0.9;
        ts.connect(tf); tf.connect(tg);
        tg.gain.setValueAtTime(0.001, t + 0.012);
        tg.gain.linearRampToValueAtTime((0.08 + p * 0.06) * this.volume, t + 0.028);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
        ts.start(t + 0.012); ts.stop(t + 0.10);
      }
    }
  }

  /**
   * Warm stereo Doppler air-slice when a leather football cuts rapidly through the air.
   * Uses low-passed brown-pink noise + gentle spinning seam flutter (zero harsh hiss!).
   */
  ballFlightWhoosh(speedNorm = 0.7, spinAbs = 0): void {
    if (!this.warmAirBuf || !this.ctx) return;
    const sp = Math.max(0.25, Math.min(1.3, speedNorm));
    const cur = Math.max(0, Math.min(2, spinAbs));
    const dur = 0.28 + sp * 0.28 + cur * 0.08;
    const lvl = 0.14 + sp * 0.14 + Math.min(0.05, cur * 0.025);
    const g = this.gain(lvl);
    if (!g) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.warmAirBuf;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(310 + sp * 340 + cur * 95, t);
    bp.frequency.exponentialRampToValueAtTime(140 + sp * 90, t + dur);
    bp.Q.value = 0.95;

    const am = this.ctx.createGain();
    am.gain.value = 0.78;
    if (cur > 0.35) {
      // Gentle physical spinning-seam flutter (6-13 Hz), strictly unipolar
      const fl = this.ctx.createOscillator();
      fl.frequency.value = 6.5 + cur * 3.8;
      const fg = this.ctx.createGain();
      fg.gain.value = 0.18;
      fl.connect(fg); fg.connect(am.gain);
      fl.start(t); fl.stop(t + dur + 0.04);
    }

    src.connect(bp); bp.connect(am); am.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl * this.volume, t + 0.045);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.start(t);
    src.stop(t + dur + 0.04);
  }

  trap(intensity = 0.6): void {
    const k = Math.max(0.25, Math.min(1.2, intensity));
    const g = this.gain(0.14 + k * 0.09);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const jit = 0.92 + Math.random() * 0.16;

    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(118 * jit + k * 24, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.055);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.start(t); o.stop(t + 0.08);
  }

  dribble(speedNorm = 0.6): void {
    const k = Math.max(0.2, Math.min(1, speedNorm));
    const g = this.gain(0.048 + k * 0.05);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(112 * (0.92 + Math.random() * 0.16), t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.042);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.start(t); o.stop(t + 0.055);
  }

  footstep(sprint = false, intensity = 0.7): void {
    if (!this.warmAirBuf || !this.ctx) return;
    const k = Math.max(0.2, Math.min(1.1, intensity));
    const lvl = (sprint ? 0.11 : 0.07) * k;
    const g = this.gain(lvl);
    if (!g) return;
    const t = this.ctx.currentTime;
    const jit = 0.88 + Math.random() * 0.24;
    const src = this.ctx.createBufferSource(); src.buffer = this.warmAirBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((sprint ? 480 : 350) * jit, t);
    bp.Q.value = 0.9;
    src.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl * this.volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    src.start(t); src.stop(t + 0.075);
  }

  gloveSave(hard = false): void {
    const g = this.gain(hard ? 0.26 : 0.18);
    if (!g || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(hard ? 165 : 132, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.085);
    o.connect(g);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    o.start(t); o.stop(t + 0.1);
    if (this.noiseBuf) {
      const ng = this.gain(hard ? 0.18 : 0.10);
      if (ng) {
        const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hard ? 1150 : 900; bp.Q.value = 1.2;
        src.connect(bp); bp.connect(ng);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        src.start(t); src.stop(t + 0.05);
      }
    }
  }

  netSwish(): void {
    if (!this.warmAirBuf || !this.ctx) return;
    const g = this.gain(0.18);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.warmAirBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.28);
    bp.Q.value = 0.7;
    src.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.18 * this.volume, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    src.start(t); src.stop(t + 0.32);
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
    o.start(t); o.stop(t + 0.1);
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
      o.connect(og); og.connect(g);
      o.start(t); o.stop(t + 0.5);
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
      lfo.connect(lg); lg.connect(o.frequency);
      og.gain.setValueAtTime(0.001, t0);
      og.gain.linearRampToValueAtTime(0.85, t0 + 0.02);
      og.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(og); og.connect(g);
      o.start(t0); lfo.start(t0);
      o.stop(t0 + dur + 0.02); lfo.stop(t0 + dur + 0.02);
    });
  }

  tackle(): void {
    if (!this.warmAirBuf || !this.ctx) return;
    const g = this.gain(0.24);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.warmAirBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(760, t);
    bp.frequency.exponentialRampToValueAtTime(220, t + 0.28);
    bp.Q.value = 0.75;
    src.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24 * this.volume, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.start(t); src.stop(t + 0.32);
  }

  /** Continuous velocity-scaled turf shearing / wet hydroplane scrape during Active Slide. */
  slideScrape(speedNorm = 0.7, surface: 'dry_grass' | 'wet_grass' | 'muddy_grass' = 'dry_grass'): void {
    if (!this.warmAirBuf || !this.ctx) return;
    const sp = Math.max(0.08, Math.min(1.15, speedNorm));
    const isWet = surface === 'wet_grass';
    const isMud = surface === 'muddy_grass';
    const lvl = (isMud ? 0.14 : isWet ? 0.16 : 0.12) * sp;
    const g = this.gain(lvl);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.warmAirBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const baseFreq = isWet ? 1050 : isMud ? 410 : 680;
    bp.frequency.setValueAtTime(baseFreq * (0.72 + sp * 0.55), t);
    bp.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, t + 0.11);
    bp.Q.value = isWet ? 0.72 : 1.05;
    src.connect(bp);
    bp.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(lvl * this.volume, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.start(t, Math.random() * 0.6, 0.13);
  }

  roar(dur = 2.4): void {
    if (!this.crowdStereoBuf || !this.ctx) return;
    const g = this.crowdOneShotGain(0.42);
    if (!g) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.crowdStereoBuf; src.loop = true;
    const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass';
    f1.frequency.setValueAtTime(520, t);
    f1.frequency.linearRampToValueAtTime(980, t + 0.3);
    f1.frequency.exponentialRampToValueAtTime(460, t + dur);
    f1.Q.value = 1.3;
    src.connect(f1); f1.connect(g);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.42 * this.crowdVol, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.start(t); src.stop(t + dur + 0.05);
  }

  /** Explosive realistic stadium goal eruption (4-formant vocal glide + organic claps + brass horn). */
  goalCheer(isPenalty = false): void {
    this.crowdSpike = 1.45;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    if (this.crowdEnabled && !this.muted && this.crowdVol >= 0.02) {
      // 1) Sub-bass stadium bowl impact boom
      const boomG = this.crowdOneShotGain(0.40);
      if (boomG) {
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(98, t);
        sub.frequency.exponentialRampToValueAtTime(34, t + 0.44);
        sub.connect(boomG);
        boomG.gain.setValueAtTime(0.001, t);
        boomG.gain.linearRampToValueAtTime(0.40 * this.crowdVol, t + 0.014);
        boomG.gain.exponentialRampToValueAtTime(0.001, t + 0.50);
        sub.start(t); sub.stop(t + 0.52);
      }

      // 2) Stereo 4-formant "GOOOOL / YEEAAAH!" vocal roar crest
      if (this.crowdStereoBuf) {
        const waves = isPenalty ? [0, 0.45] : [0, 0.34, 0.92];
        waves.forEach((off, idx) => {
          if (!this.ctx || !this.crowdStereoBuf) return;
          const level = idx === 0 ? 0.62 : idx === 1 ? 0.48 : 0.34;
          const g = this.crowdOneShotGain(level);
          if (!g) return;
          const src = this.ctx.createBufferSource(); src.buffer = this.crowdStereoBuf; src.loop = true;
          const fO = this.ctx.createBiquadFilter(); fO.type = 'bandpass'; fO.Q.value = 1.9;
          fO.frequency.setValueAtTime(idx === 0 ? 440 : 520, t + off);
          fO.frequency.linearRampToValueAtTime(idx === 0 ? 860 : 780, t + off + 0.25);
          fO.frequency.exponentialRampToValueAtTime(420, t + off + 1.6);
          const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
          src.connect(fO); fO.connect(lp); lp.connect(g);
          g.gain.setValueAtTime(0.001, t + off);
          g.gain.linearRampToValueAtTime(level * this.crowdVol, t + off + 0.07);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + 1.75);
          src.start(t + off); src.stop(t + off + 1.8);
        });
      }

      // 3) Organic staggered crowd applause bursts (random timing -> sounds real, never robotic!)
      if (this.noiseBuf) {
        const clapBus = this.crowdOneShotGain(0.32);
        if (clapBus) {
          const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1350; bp.Q.value = 0.8;
          bp.connect(clapBus);
          for (let i = 0; i < 22; i++) {
            const ct = t + 0.12 + i * 0.085 + Math.random() * 0.04;
            const cs = this.ctx.createBufferSource(); cs.buffer = this.noiseBuf;
            const cg = this.ctx.createGain();
            cg.gain.setValueAtTime(0.001, ct);
            cg.gain.linearRampToValueAtTime((0.28 + Math.random() * 0.45) * (1 - i / 28), ct + 0.004);
            cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.055);
            cs.connect(cg); cg.connect(bp);
            cs.start(ct, Math.random() * 0.5, 0.06);
          }
        }
      }
    }

    // 4) Warm stadium brass goal horn fanfare
    const chord = isPenalty ? [261.63, 329.63, 392.0] : [174.61, 220.0, 261.63, 349.23];
    const startOff = 0.08;
    const dur = isPenalty ? 0.78 : 1.24;
    const master = this.gain(0.11);
    if (master) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, t + startOff);
      lp.frequency.linearRampToValueAtTime(1650, t + startOff + 0.22);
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
        osc.connect(og); og.connect(lp);
        osc.start(t + startOff); osc.stop(t + startOff + dur + 0.05);
      });
    }
  }

  testKick(): void {
    this.unlock();
    this.kick(0.78, true, 'STRAIGHT_LASER');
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
    o.start(t); o.stop(t + 0.065);
  }
}

export const SFX = new SoundEngine();
