// Multi-track 16-bit Anime RPG Synthesizer with Master Compressor, Stereo Echo Bus & Drum Kit
class PixelSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: AudioNode | null = null;
  private echoInput: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public sfxEnabled = true;
  public bgmEnabled = true;
  public isBossMode = false;

  private bgmTimer: number | null = null;
  private stepIndex = 0;
  private unlockBound = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.unlockBound) {
      this.unlockBound = true;
      const unlock = () => {
        const ctx = this.getContext();
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        if (this.bgmEnabled && this.bgmTimer === null) {
          this.startMusic();
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master mastering bus: Warm lowpass -> DynamicsCompressor -> Master Gain -> Destination
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.setValueAtTime(5200, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.88, ctx.currentTime);

      warmFilter.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = warmFilter;

      // Stereo-feel Echo Delay Bus for Lead & Arpeggios
      const delayNode = ctx.createDelay(0.5);
      delayNode.delayTime.setValueAtTime(0.21, ctx.currentTime);
      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.24, ctx.currentTime);
      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.setValueAtTime(2600, ctx.currentTime);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.22, ctx.currentTime);

      delayNode.connect(wetFilter);
      wetFilter.connect(feedback);
      feedback.connect(delayNode);
      wetFilter.connect(wetGain);
      wetGain.connect(warmFilter);
      this.echoInput = delayNode;

      // Pre-generate crisp white noise buffer for drums
      const bufferSize = ctx.sampleRate * 0.25;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'square',
    gainVal = 0.04,
    delay = 0,
    ignoreSfxGate = false,
    useEcho = false,
    vibratoDepth = 0
  ) {
    if (!ignoreSfxGate && !this.sfxEnabled) return;
    const ctx = this.getContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    if (vibratoDepth > 0) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(5.6, now);
      lfoGain.gain.setValueAtTime(vibratoDepth, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + duration);
    }

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    if (useEcho && this.echoInput) {
      gain.connect(this.echoInput);
    }

    osc.start(now);
    osc.stop(now + duration);
  }

  private playKick() {
    const ctx = this.getContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playSnare() {
    const ctx = this.getContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.Q.setValueAtTime(1.1, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.095);
  }

  private playHiHat(accent = false) {
    const ctx = this.getContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(accent ? 0.022 : 0.012, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.038);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.042);
  }

  setBossMode(isBoss: boolean) {
    if (this.isBossMode === isBoss) return;
    this.isBossMode = isBoss;
    if (this.bgmTimer !== null) {
      this.stopMusic();
      this.startMusic();
    }
  }

  // Heroic Multi-Section 128-Step Anime RPG Soundtrack (Lead + Harmony Arp + Octave Bass + Drum Groove)
  startMusic() {
    if (!this.bgmEnabled || this.bgmTimer !== null || typeof window === 'undefined') return;

    // Section A (Anime Shonen Hero Theme) + Section B (Epic Chorus & Bridge) — 128 eighth-note steps
    const melody = [
      // Bar 1-2 (A minor -> F major)
      659.25, 0, 783.99, 880.0, 987.77, 0, 880.0, 783.99,
      659.25, 783.99, 880.0, 0, 1046.5, 987.77, 880.0, 0,
      // Bar 3-4 (C major -> G major)
      783.99, 0, 880.0, 1046.5, 1174.66, 0, 1046.5, 987.77,
      880.0, 783.99, 659.25, 0, 783.99, 0, 659.25, 0,
      // Bar 5-6 (D minor -> A minor)
      587.33, 659.25, 783.99, 0, 880.0, 783.99, 659.25, 587.33,
      523.25, 659.25, 880.0, 0, 987.77, 880.0, 783.99, 0,
      // Bar 7-8 (F major -> E7 turnaround)
      698.46, 783.99, 880.0, 0, 1046.5, 987.77, 880.0, 783.99,
      659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 0,

      // Section B: Soaring Chorus (Higher Octave Anime Climax!)
      880.0, 0, 1046.5, 1174.66, 1318.51, 0, 1174.66, 1046.5,
      987.77, 1046.5, 1174.66, 0, 1318.51, 0, 1174.66, 987.77,
      1046.5, 0, 987.77, 880.0, 783.99, 880.0, 1046.5, 0,
      987.77, 880.0, 783.99, 659.25, 783.99, 880.0, 987.77, 0,

      // Bridge into Boss Riff
      880.0, 987.77, 1046.5, 1318.51, 1174.66, 1046.5, 987.77, 880.0,
      783.99, 880.0, 987.77, 0, 1046.5, 987.77, 880.0, 783.99,
      659.25, 0, 783.99, 880.0, 1046.5, 0, 1174.66, 1318.51,
      1174.66, 1046.5, 987.77, 880.0, 783.99, 0, 659.25, 0,
    ];

    const arpChords = [
      // Am - F - C - G - Dm - Am - F - E
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
      [261.63, 329.63, 392.0, 523.25],
      [196.0, 246.94, 293.66, 392.0],
      [146.83, 174.61, 220.0, 293.66],
      [220.0, 261.63, 329.63, 440.0],
      [174.61, 220.0, 261.63, 349.23],
      [164.81, 207.65, 246.94, 329.63],
    ];

    const bassRoots = [110.0, 87.31, 130.81, 98.0, 146.83, 110.0, 87.31, 82.41];

    const stepMs = this.isBossMode ? 132 : 150;

    this.bgmTimer = window.setInterval(() => {
      if (!this.bgmEnabled) return;
      const ctx = this.getContext();
      if (!ctx || ctx.state !== 'running') return;

      const idx = this.stepIndex % melody.length;
      const barIdx = Math.floor(idx / 8) % arpChords.length;
      const stepInBar = idx % 8;

      const mNote = melody[idx];
      const chord = arpChords[barIdx];
      const arpNote = chord[idx % chord.length];
      const rootBass = bassRoots[barIdx];

      // 1. Expressive Lead Synth + subtle octave shimmer in Section B or Boss mode
      if (mNote > 0) {
        this.playTone(mNote, 0.16, 'square', 0.017, 0, true, true, 3.5);
        if (idx >= 64 || this.isBossMode) {
          this.playTone(mNote * 0.5, 0.14, 'sawtooth', 0.009, 0, true, false, 0);
        }
      }

      // 2. Crisp Stereo Echo Arpeggio
      this.playTone(arpNote, 0.11, 'triangle', 0.013, 0, true, true, 0);

      // 3. Punchy Driving Octave Bass
      const bassFreq = stepInBar % 2 === 0 ? rootBass : rootBass * 2;
      this.playTone(bassFreq, 0.13, 'triangle', this.isBossMode ? 0.036 : 0.03, 0, true, false, 0);

      // 4. Synthesized 16-bit Drum Kit
      if (stepInBar === 0 || stepInBar === 4 || (this.isBossMode && stepInBar === 6)) {
        this.playKick();
      }
      if (stepInBar === 2 || stepInBar === 6) {
        this.playSnare();
      }
      if (stepInBar % 2 === 1 || this.isBossMode) {
        this.playHiHat(stepInBar === 7);
      }

      this.stepIndex = (this.stepIndex + 1) % melody.length;
    }, stepMs);
  }

  stopMusic() {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  setBgmEnabled(val: boolean) {
    this.bgmEnabled = val;
    if (val) this.startMusic();
    else this.stopMusic();
  }

  click() {
    this.playTone(640, 0.04, 'square', 0.03);
  }

  hit() {
    this.playTone(195, 0.06, 'sawtooth', 0.036);
    this.playTone(125, 0.07, 'triangle', 0.032, 0.02);
  }

  blaster() {
    this.playTone(760, 0.05, 'sawtooth', 0.034, 0, false, true);
    this.playTone(430, 0.08, 'square', 0.03, 0.03);
  }

  crit() {
    this.playTone(350, 0.06, 'square', 0.048);
    this.playTone(590, 0.09, 'sawtooth', 0.048, 0.03, false, true);
    this.playTone(900, 0.1, 'square', 0.038, 0.06, false, true);
  }

  skill() {
    this.playTone(392, 0.07, 'square', 0.042, 0, false, true);
    this.playTone(523.25, 0.08, 'square', 0.042, 0.05, false, true);
    this.playTone(783.99, 0.11, 'triangle', 0.048, 0.1, false, true);
    this.playTone(1046.5, 0.15, 'square', 0.044, 0.15, false, true);
  }

  rouletteTick() {
    this.playTone(940, 0.028, 'square', 0.022);
  }

  purchase() {
    this.playTone(659.25, 0.06, 'triangle', 0.042, 0, false, true);
    this.playTone(987.77, 0.12, 'square', 0.042, 0.06, false, true);
  }

  summon(highTier: boolean) {
    if (highTier) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this.playTone(f, 0.14, 'square', 0.048, i * 0.07, false, true);
      });
    } else {
      [440, 554.37, 659.25].forEach((f, i) => {
        this.playTone(f, 0.1, 'triangle', 0.042, i * 0.06, false, true);
      });
    }
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
      this.playTone(n, 0.12, 'square', 0.038, idx * 0.08, false, true);
    });
  }

  upgrade() {
    this.playTone(440, 0.07, 'triangle', 0.042, 0);
    this.playTone(659.25, 0.11, 'square', 0.042, 0.06, false, true);
  }
}

export const sfx = new PixelSoundEngine();
