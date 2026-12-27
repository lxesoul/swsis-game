/**
 * Pure Web Audio API procedural Swiss Alpine soundscape.
 * Zero external audio assets — gentle alpine breeze, distant birdsong, brass cowbells, surface-aware footsteps, and landmark chimes.
 */

export type FootstepSurface = 'grass' | 'trail' | 'wood' | 'water' | 'snow' | 'stone';

export class AlpineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private birdTimer = 2.5;
  private bellTimer = 4.2;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.ctx.destination);

      // Generate reusable 2-second filtered pink-ish noise buffer
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.02) * 0.65;
      }

      // Gentle continuous mountain breeze
      const windSource = this.ctx.createBufferSource();
      windSource.buffer = this.noiseBuffer;
      windSource.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.9;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.14;

      windSource.connect(filter);
      filter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSource.start();

      this.unlocked = true;
    } catch {
      // ignore environments without audio
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateAmbience(dt: number, altitudeY: number, nearestCowDist: number): void {
    if (!this.ctx || !this.unlocked || this.muted) return;
    if (this.windGain) {
      // Subtle increase in mountain wind at higher elevations
      const altBoost = Math.min(0.28, Math.max(0, altitudeY - 6) * 0.004);
      this.windGain.gain.setTargetAtTime(0.11 + altBoost, this.ctx.currentTime, 0.4);
    }

    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 3.2 + Math.random() * 6.5;
      if (altitudeY < 38) this.playBirdChirp();
    }

    this.bellTimer -= dt;
    if (this.bellTimer <= 0) {
      this.bellTimer = 4.5 + Math.random() * 5.8;
      if (nearestCowDist < 55) {
        this.playCowbell(Math.max(0.04, 1 - nearestCowDist / 55));
      }
    }
  }

  public playFootstep(surface: FootstepSurface, isSprinting: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = isSprinting ? 0.24 : 0.14;

    if (surface === 'wood') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125 + Math.random() * 24, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.075);
      g.gain.setValueAtTime(vol * 0.9, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 950 + Math.random() * 260;
      filter.Q.value = 1.6;
      g.gain.setValueAtTime(vol * 1.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    } else if (surface === 'snow') {
      filter.type = 'highpass';
      filter.frequency.value = 1800 + Math.random() * 400;
      g.gain.setValueAtTime(vol * 0.95, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else if (surface === 'trail' || surface === 'stone') {
      filter.type = 'bandpass';
      filter.frequency.value = 1150 + Math.random() * 350;
      filter.Q.value = 1.2;
      g.gain.setValueAtTime(vol * 0.8, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else {
      // Soft meadow grass rustle
      filter.type = 'lowpass';
      filter.frequency.value = 720 + Math.random() * 180;
      g.gain.setValueAtTime(vol * 0.65, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 1.4, 0.22);
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playLandmarkChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.3);
    });
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const base = 2100 + Math.random() * 1100;
    const chirps = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < chirps; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.14;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.11);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.032, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  private playCowbell(proximity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [392, 587];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f + (Math.random() - 0.5) * 16, now);
      g.gain.setValueAtTime(0.045 * proximity, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.6);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
