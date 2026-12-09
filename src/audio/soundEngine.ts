/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Procedural Web Audio Sound Engine for GTA-style Open World Game
class ProceduralGameAudio {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterGain: GainNode | null = null;

  // Vehicle engine sound (active strictly while player is driving a vehicle)
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private isEngineRunning: boolean = false;
  private lastSkidTime: number = 0;

  // Wind rush node
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;

  // Siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private isSirenActive: boolean = false;

  // Ambient city/ocean wash
  private ambientGain: GainNode | null = null;

  // Radio loop
  private radioTimer: number | null = null;
  private currentStationIdx: number = 0;

  constructor() {}

  private initCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.7, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
        this.startEngineAudio();
        this.startAmbientWash();
        this.startWindAudio();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // Aerodynamic wind rush at high vehicle speed
  private startWindAudio() {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.4;
    }
    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(450, this.ctx.currentTime);

    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.windSource.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    this.windSource.start();
  }

  public setMuted(muted: boolean) {
    this.initCtx();
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // Engine synthesizer using dual harmonic sawtooth/triangle with dynamic throttle filter
  private startEngineAudio() {
    if (!this.ctx || !this.masterGain) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineSubOsc = this.ctx.createOscillator();
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();

    this.engineOsc.type = 'sawtooth';
    this.engineSubOsc.type = 'triangle';

    this.engineOsc.frequency.setValueAtTime(45, this.ctx.currentTime);
    this.engineSubOsc.frequency.setValueAtTime(22.5, this.ctx.currentTime);

    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(280, this.ctx.currentTime);
    this.engineFilter.Q.setValueAtTime(2.2, this.ctx.currentTime);

    // Strictly silent until player actually enters & drives a vehicle
    this.engineGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSubOsc.start();
  }

  public stopVehicleEngine() {
    this.isEngineRunning = false;
    if (!this.ctx) return;
    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  public stopAll() {
    this.stopVehicleEngine();
    if (!this.ctx) return;
    if (this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public resumeAmbient() {
    if (!this.ctx || !this.ambientGain) return;
    this.ambientGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.035, this.ctx.currentTime, 0.2);
  }

  public updateVehicleEngine(
    speedKmh: number,
    inVehicle: boolean,
    gear: string = '1',
    rpm: number = 1000,
    vehicleType: 'car' | 'rover' | 'bike' | 'boat' | 'helicopter' = 'car',
    isThrottleActive: boolean = false
  ) {
    if (!inVehicle) {
      this.stopVehicleEngine();
      return;
    }

    this.initCtx();
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) return;

    this.isEngineRunning = true;
    const now = this.ctx.currentTime;
    const loadBoost = isThrottleActive ? 1.35 : 1.0;

    if (vehicleType === 'helicopter') {
      // Twin Turboshaft Turbine Engine Whine + Heavy 4-Blade Rotor Downwash Chop
      const normRpm = Math.max(0.05, Math.min(1.0, rpm / 4500));
      const rotorFreq = 18 + normRpm * 24 + Math.sin(now * 26) * 2.2;
      const turbineFreq = 260 + normRpm * 520;

      const targetGain = 0.20 + normRpm * 0.22;
      this.engineGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.05);
      this.engineOsc.frequency.setTargetAtTime(turbineFreq, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(rotorFreq, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(420 + normRpm * 900, now, 0.06);
    } else if (vehicleType === 'bike') {
      // Kawasaki Ninja High-Pitch Supercharged Inline-4 (up to 14,000 RPM)
      const normRpm = Math.max(0.08, Math.min(1.0, (rpm - 1100) / 12900));
      const targetFreq = 78 + normRpm * 390 + Math.sin(now * 34) * 3.0;
      const targetGain = (0.14 + normRpm * 0.20) * loadBoost;

      this.engineGain.gain.setTargetAtTime(this.isMuted ? 0 : Math.min(0.42, targetGain), now, 0.04);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.04);
      this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(450 + normRpm * 1600, now, 0.05);
    } else if (vehicleType === 'boat') {
      // Twin Inboard Marine V8 Yacht Turbo-Diesel with Deep Hydro-Resonance
      const normRpm = Math.max(0.12, Math.min(1.0, (rpm - 600) / 4900));
      const targetFreq = 32 + normRpm * 105 + Math.sin(now * 12) * 2.8;
      const targetGain = (0.16 + normRpm * 0.16) * loadBoost;

      this.engineGain.gain.setTargetAtTime(this.isMuted ? 0 : Math.min(0.38, targetGain), now, 0.05);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(240 + normRpm * 520, now, 0.06);
    } else {
      // BMW M5 Twin-Turbo V8 Engine Rumble & Dynamic Exhaust Cutoff Filter
      const normRpm = Math.max(0.08, Math.min(1.0, (rpm - 800) / 6400));
      const targetFreq = 42 + normRpm * 165 + Math.sin(now * 22) * 2.0;
      // Quiet idle purr when parked, bold twin-turbo roar under throttle/speed
      const movingFactor = speedKmh > 2 || isThrottleActive ? 1.0 : 0.45;
      const targetGain = (0.13 + normRpm * 0.21) * loadBoost * movingFactor;

      this.engineGain.gain.setTargetAtTime(this.isMuted ? 0 : Math.min(0.42, targetGain), now, 0.05);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.04);
      this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.04);
      this.engineFilter.frequency.setTargetAtTime(260 + normRpm * (isThrottleActive ? 1450 : 900), now, 0.05);
    }

    // Wind roar at speeds > 45 km/h (strictly while driving)
    if (this.windGain) {
      const windTarget = speedKmh > 45 ? Math.min(0.24, (speedKmh - 45) / 260) : 0;
      this.windGain.gain.setTargetAtTime(this.isMuted ? 0 : windTarget, now, 0.14);
    }
  }

  // Boat run aground / hull scrape sound on sand or rocks
  public playBoatGrounded() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.35);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.6;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(450, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.35);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  // Crash / Heavy collision impact
  public playCrashImpact(intensity: number = 1.0) {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    // 1. Low Frequency Sub Thud
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(140, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.35);

    const subVol = Math.min(0.45, 0.25 * intensity);
    subGain.gain.setValueAtTime(subVol, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.4);

    // 2. High crunch / metal noise
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.3);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.7;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const crunchFilter = this.ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(1200, now);
    crunchFilter.Q.setValueAtTime(2.5, now);

    const crunchGain = this.ctx.createGain();
    const crunchVol = Math.min(0.35, 0.2 * intensity);
    crunchGain.gain.setValueAtTime(crunchVol, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    noise.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(this.masterGain);
    noise.start(now);
  }

  // Subtle footstep sound
  public playFootstep(isSprint: boolean = false) {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSprint ? 110 : 85, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.05);

    const vol = isSprint ? 0.08 : 0.04;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // Car horn
  public playHorn() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const hornGain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'triangle';
    // Classic dual tone car horn (F and A)
    osc1.frequency.setValueAtTime(349.23, now);
    osc2.frequency.setValueAtTime(440.00, now);

    hornGain.gain.setValueAtTime(0.25, now);
    hornGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc1.connect(hornGain);
    osc2.connect(hornGain);
    hornGain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.35);
    osc2.stop(now + 0.35);
  }

  // Tire skid / drift (throttled so sustained drifts sound crisp without audio spam)
  public playTireSkid() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSkidTime < 0.22) return;
    this.lastSkidTime = now;

    const bufferSize = this.ctx.sampleRate * 0.25;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(800, now);
    filter.Q.setValueAtTime(4.0, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  // Police Siren when wanted level > 0
  public setWantedSiren(wantedLevel: number) {
    this.initCtx();
    if (!this.ctx || !this.masterGain) return;

    if (wantedLevel <= 0) {
      if (this.sirenGain) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
      }
      return;
    }

    if (!this.sirenOsc) {
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenGain = this.ctx.createGain();
      this.sirenOsc.type = 'sine';

      // LFO for wailing
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.4, this.ctx.currentTime);
      lfoGain.gain.setValueAtTime(260, this.ctx.currentTime);

      this.sirenOsc.frequency.setValueAtTime(700, this.ctx.currentTime);
      lfo.connect(this.sirenOsc.frequency);
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);

      lfo.start();
      this.sirenOsc.start();
    }

    if (this.sirenGain) {
      const vol = Math.min(0.25, wantedLevel * 0.05);
      this.sirenGain.gain.setTargetAtTime(this.isMuted ? 0 : vol, this.ctx.currentTime, 0.2);
    }
  }

  // GTA Mission Passed / Objective Complete Fanfare
  public playMissionSuccess() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    // Classic heroic arpeggio
    const chord = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99];
    chord.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.18, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.4);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.45);
    });
  }

  // Enter/Exit vehicle door sound
  public playDoorSlam() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.12);
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  // Jump sound
  public playJumpSound() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.1);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  // Radio Station procedural beats
  public switchRadioStation(name: string) {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    // Station tune click
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.05);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private startAmbientWash() {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.05;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(350, this.ctx.currentTime);
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.setValueAtTime(0.04, this.ctx.currentTime);
    noise.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    noise.start();
  }
}

export const gameAudio = new ProceduralGameAudio();
