/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type VehicleAudioType = 'car' | 'rover' | 'bike' | 'atv' | 'boat' | 'helicopter';

// High-Realism Procedural Web Audio Sound Engine (Vehicle-Specific Powertrains + Continuous Tire Screech)
class ProceduralGameAudio {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private masterGain: GainNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;

  // Multi-Voice Vehicle Powertrain Synth (strictly silent unless driving)
  private oscPrimary: OscillatorNode | null = null;
  private oscBankB: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscWhine: OscillatorNode | null = null; // Turbo spool / Supercharger / EV inverter / Turbine
  private oscPrimaryGain: GainNode | null = null;
  private oscBankBGain: GainNode | null = null;
  private oscSubGain: GainNode | null = null;
  private oscWhineGain: GainNode | null = null;
  private exhaustShaper: WaveShaperNode | null = null;
  private exhaustLowpass: BiquadFilterNode | null = null;
  private exhaustFormant: BiquadFilterNode | null = null;
  private engineMasterGain: GainNode | null = null;

  // Exhaust / Rotor mechanical noise texture (chop for helo, grit for V8/inline-4, hull wash for yacht)
  private mechNoiseSource: AudioBufferSourceNode | null = null;
  private mechNoiseFilter: BiquadFilterNode | null = null;
  private mechNoiseGain: GainNode | null = null;

  // Continuous Realistic Tire Drift Screech Synth (no choppy loops!)
  private skidNoiseSource: AudioBufferSourceNode | null = null;
  private skidBand1: BiquadFilterNode | null = null;
  private skidBand2: BiquadFilterNode | null = null;
  private skidToneOsc: OscillatorNode | null = null;
  private skidToneGain: GainNode | null = null;
  private skidMasterGain: GainNode | null = null;

  private activeVehicleType: VehicleAudioType | null = null;
  private isEngineRunning: boolean = false;
  private lastSkidTime: number = 0;
  private lastPopTime: number = 0;

  // Aerodynamic wind rush node
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Police Siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  // Ambient city/ocean wash
  private ambientGain: GainNode | null = null;

  constructor() {}

  private createSaturationCurve(drive: number = 2.6): Float32Array<ArrayBuffer> {
    const samples = 512;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.sharedNoiseBuffer) return this.sharedNoiseBuffer;
    const length = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-tinted noise (sounds much more natural than harsh white noise)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    this.sharedNoiseBuffer = buffer;
    return buffer;
  }

  private initCtx() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.72, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
        this.startEngineAudio();
        this.startContinuousSkidAudio();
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
    const buffer = this.getNoiseBuffer();
    if (!buffer) return;

    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = buffer;
    this.windSource.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.setValueAtTime(380, this.ctx.currentTime);
    this.windFilter.Q.setValueAtTime(0.9, this.ctx.currentTime);

    this.windGain = this.ctx.createGain();
    this.windGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    this.windSource.start();
  }

  public setMuted(muted: boolean) {
    this.initCtx();
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  // Multi-voice combustion / EV / turbine synthesizer with analog exhaust saturation & formant shaping
  private startEngineAudio() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    this.oscPrimary = this.ctx.createOscillator();
    this.oscBankB = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();
    this.oscWhine = this.ctx.createOscillator();

    this.oscPrimaryGain = this.ctx.createGain();
    this.oscBankBGain = this.ctx.createGain();
    this.oscSubGain = this.ctx.createGain();
    this.oscWhineGain = this.ctx.createGain();

    this.exhaustShaper = this.ctx.createWaveShaper();
    this.exhaustShaper.curve = this.createSaturationCurve(2.5);
    this.exhaustShaper.oversample = '2x';

    this.exhaustFormant = this.ctx.createBiquadFilter();
    this.exhaustFormant.type = 'peaking';
    this.exhaustFormant.frequency.setValueAtTime(220, now);
    this.exhaustFormant.Q.setValueAtTime(1.6, now);
    this.exhaustFormant.gain.setValueAtTime(5.5, now);

    this.exhaustLowpass = this.ctx.createBiquadFilter();
    this.exhaustLowpass.type = 'lowpass';
    this.exhaustLowpass.frequency.setValueAtTime(320, now);
    this.exhaustLowpass.Q.setValueAtTime(1.5, now);

    this.engineMasterGain = this.ctx.createGain();
    // Strictly silent until player drives a vehicle
    this.engineMasterGain.gain.setValueAtTime(0, now);

    this.oscPrimary.type = 'sawtooth';
    this.oscBankB.type = 'sawtooth';
    this.oscSub.type = 'triangle';
    this.oscWhine.type = 'sine';

    this.oscPrimary.frequency.setValueAtTime(48, now);
    this.oscBankB.frequency.setValueAtTime(72, now);
    this.oscSub.frequency.setValueAtTime(24, now);
    this.oscWhine.frequency.setValueAtTime(520, now);

    this.oscPrimaryGain.gain.setValueAtTime(0.42, now);
    this.oscBankBGain.gain.setValueAtTime(0.28, now);
    this.oscSubGain.gain.setValueAtTime(0.45, now);
    this.oscWhineGain.gain.setValueAtTime(0, now);

    this.oscPrimary.connect(this.oscPrimaryGain);
    this.oscBankB.connect(this.oscBankBGain);
    this.oscSub.connect(this.oscSubGain);

    this.oscPrimaryGain.connect(this.exhaustShaper);
    this.oscBankBGain.connect(this.exhaustShaper);
    this.oscSubGain.connect(this.exhaustFormant);

    this.exhaustShaper.connect(this.exhaustFormant);
    this.exhaustFormant.connect(this.exhaustLowpass);
    this.exhaustLowpass.connect(this.engineMasterGain);

    // Induction / turbo / EV whine bypasses heavy distortion for clean realistic metallic sheen
    this.oscWhine.connect(this.oscWhineGain);
    this.oscWhineGain.connect(this.engineMasterGain);

    // Exhaust air / mechanical / rotor texture layer
    const noiseBuf = this.getNoiseBuffer();
    if (noiseBuf) {
      this.mechNoiseSource = this.ctx.createBufferSource();
      this.mechNoiseSource.buffer = noiseBuf;
      this.mechNoiseSource.loop = true;

      this.mechNoiseFilter = this.ctx.createBiquadFilter();
      this.mechNoiseFilter.type = 'bandpass';
      this.mechNoiseFilter.frequency.setValueAtTime(180, now);
      this.mechNoiseFilter.Q.setValueAtTime(1.1, now);

      this.mechNoiseGain = this.ctx.createGain();
      this.mechNoiseGain.gain.setValueAtTime(0, now);

      this.mechNoiseSource.connect(this.mechNoiseFilter);
      this.mechNoiseFilter.connect(this.mechNoiseGain);
      this.mechNoiseGain.connect(this.engineMasterGain);
      this.mechNoiseSource.start();
    }

    this.engineMasterGain.connect(this.masterGain);

    this.oscPrimary.start();
    this.oscBankB.start();
    this.oscSub.start();
    this.oscWhine.start();
  }

  // Continuous dual-band resonant tire squeal + asphalt scrub layer for silky drifts
  private startContinuousSkidAudio() {
    if (!this.ctx || !this.masterGain) return;
    const buffer = this.getNoiseBuffer();
    if (!buffer) return;
    const now = this.ctx.currentTime;

    this.skidNoiseSource = this.ctx.createBufferSource();
    this.skidNoiseSource.buffer = buffer;
    this.skidNoiseSource.loop = true;

    this.skidBand1 = this.ctx.createBiquadFilter();
    this.skidBand1.type = 'bandpass';
    this.skidBand1.frequency.setValueAtTime(920, now);
    this.skidBand1.Q.setValueAtTime(6.5, now);

    this.skidBand2 = this.ctx.createBiquadFilter();
    this.skidBand2.type = 'bandpass';
    this.skidBand2.frequency.setValueAtTime(1680, now);
    this.skidBand2.Q.setValueAtTime(8.0, now);

    // Subtle harmonic rubber squeal tone mixed gently with filtered scrub noise
    this.skidToneOsc = this.ctx.createOscillator();
    this.skidToneOsc.type = 'triangle';
    this.skidToneOsc.frequency.setValueAtTime(1120, now);

    this.skidToneGain = this.ctx.createGain();
    this.skidToneGain.gain.setValueAtTime(0.08, now);

    this.skidMasterGain = this.ctx.createGain();
    this.skidMasterGain.gain.setValueAtTime(0, now);

    this.skidNoiseSource.connect(this.skidBand1);
    this.skidNoiseSource.connect(this.skidBand2);
    this.skidBand1.connect(this.skidMasterGain);
    this.skidBand2.connect(this.skidMasterGain);

    this.skidToneOsc.connect(this.skidToneGain);
    this.skidToneGain.connect(this.skidMasterGain);

    this.skidMasterGain.connect(this.masterGain);

    this.skidNoiseSource.start();
    this.skidToneOsc.start();
  }

  private configureVehicleVoice(vehicleType: VehicleAudioType) {
    if (!this.ctx || !this.oscPrimary || !this.oscBankB || !this.oscSub || !this.oscWhine) return;
    if (this.activeVehicleType === vehicleType) return;
    this.activeVehicleType = vehicleType;

    if (vehicleType === 'car') {
      // BMW M5 4.4L Twin-Turbo V8: throaty dual-bank sawtooth + warm sub + subtle turbo whistle
      this.oscPrimary.type = 'sawtooth';
      this.oscBankB.type = 'sawtooth';
      this.oscSub.type = 'triangle';
      this.oscWhine.type = 'sine';
    } else if (vehicleType === 'bike') {
      // Kawasaki Ninja S2R 14,000 RPM Supercharged Inline-4: crisp high-harmonic rasp + intake scream
      this.oscPrimary.type = 'sawtooth';
      this.oscBankB.type = 'square';
      this.oscSub.type = 'sawtooth';
      this.oscWhine.type = 'triangle';
    } else if (vehicleType === 'atv') {
      // Yamaha Raptor 700R 686cc Big-Bore Single-Cylinder Thumper: punchy off-road bark + low-end thump
      this.oscPrimary.type = 'sawtooth';
      this.oscBankB.type = 'square';
      this.oscSub.type = 'triangle';
      this.oscWhine.type = 'triangle';
    } else if (vehicleType === 'rover') {
      // Electric Dual-Motor Rover: smooth futuristic sinusoidal EV inverter hum
      this.oscPrimary.type = 'sine';
      this.oscBankB.type = 'triangle';
      this.oscSub.type = 'sine';
      this.oscWhine.type = 'sine';
    } else if (vehicleType === 'boat') {
      // Twin Marine Turbodiesel V8 Yacht: deep warm rumbling bass
      this.oscPrimary.type = 'sawtooth';
      this.oscBankB.type = 'triangle';
      this.oscSub.type = 'sine';
      this.oscWhine.type = 'sine';
    } else {
      // Buckingham Swift Twin-Turboshaft Helicopter
      this.oscPrimary.type = 'triangle';
      this.oscBankB.type = 'sawtooth';
      this.oscSub.type = 'sine';
      this.oscWhine.type = 'sine';
    }
  }

  public stopVehicleEngine() {
    this.isEngineRunning = false;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.engineMasterGain) {
      this.engineMasterGain.gain.setTargetAtTime(0, now, 0.05);
    }
    if (this.skidMasterGain) {
      this.skidMasterGain.gain.setTargetAtTime(0, now, 0.05);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  public stopAll() {
    this.stopVehicleEngine();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.06);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(0, now, 0.08);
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
    vehicleType: VehicleAudioType = 'car',
    isThrottleActive: boolean = false,
    isBoostActive: boolean = false
  ) {
    if (!inVehicle) {
      this.stopVehicleEngine();
      return;
    }

    this.initCtx();
    if (
      !this.ctx ||
      !this.engineMasterGain ||
      !this.oscPrimary ||
      !this.oscBankB ||
      !this.oscSub ||
      !this.oscWhine ||
      !this.oscPrimaryGain ||
      !this.oscBankBGain ||
      !this.oscSubGain ||
      !this.oscWhineGain ||
      !this.exhaustLowpass ||
      !this.exhaustFormant
    ) {
      return;
    }

    this.configureVehicleVoice(vehicleType);
    this.isEngineRunning = true;
    const now = this.ctx.currentTime;
    const loadMult = isBoostActive ? 1.32 : isThrottleActive ? 1.18 : 0.86;
    const speedNorm = Math.min(1, speedKmh / 240);

    if (vehicleType === 'helicopter') {
      // Twin Turboshaft Jet Whine + Rhythmic 4-Blade Rotor Chop
      const normRpm = Math.max(0.05, Math.min(1.0, rpm / 4500));
      const chopLfo = 0.65 + 0.35 * Math.sin(now * (16 + normRpm * 34));
      const turbineFreq = 310 + normRpm * 620;
      const rotorSub = 18 + normRpm * 20;

      this.oscPrimary.frequency.setTargetAtTime(rotorSub * 2.0, now, 0.05);
      this.oscBankB.frequency.setTargetAtTime(rotorSub * 3.0, now, 0.05);
      this.oscSub.frequency.setTargetAtTime(rotorSub, now, 0.05);
      this.oscWhine.frequency.setTargetAtTime(turbineFreq, now, 0.06);

      this.oscPrimaryGain.gain.setTargetAtTime(0.32 * chopLfo, now, 0.03);
      this.oscBankBGain.gain.setTargetAtTime(0.16 * chopLfo, now, 0.03);
      this.oscSubGain.gain.setTargetAtTime(0.55 * chopLfo, now, 0.03);
      this.oscWhineGain.gain.setTargetAtTime(0.10 + normRpm * 0.14, now, 0.05);

      this.exhaustLowpass.frequency.setTargetAtTime(320 + normRpm * 650, now, 0.05);
      this.exhaustFormant.frequency.setTargetAtTime(160, now, 0.06);
      this.exhaustFormant.gain.setTargetAtTime(4.0, now, 0.06);

      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(140 + normRpm * 240, now, 0.05);
        this.mechNoiseGain.gain.setTargetAtTime((0.18 + normRpm * 0.28) * chopLfo, now, 0.03);
      }

      const targetGain = 0.22 + normRpm * 0.20;
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.05);
    } else if (vehicleType === 'bike') {
      // Kawasaki Ninja S2R: 14,000 RPM Supercharged Inline-4 Screamer!
      // Authentic 4-cylinder firing frequency: (RPM / 60) * 2 = ~38 Hz idle -> ~466 Hz redline
      const normRpm = Math.max(0.04, Math.min(1.0, (rpm - 1100) / 12900));
      const firingFreq = 46 + normRpm * 315;
      // Subtle high-RPM intake jitter & Akrapovic resonance
      const raspFlutter = Math.sin(now * (42 + normRpm * 68)) * (1.8 + normRpm * 3.5);

      this.oscPrimary.frequency.setTargetAtTime(firingFreq + raspFlutter, now, 0.03);
      // 1.5x fifth harmonic gives that unmistakable Japanese inline-4 superbike scream
      this.oscBankB.frequency.setTargetAtTime(firingFreq * 1.498, now, 0.03);
      this.oscSub.frequency.setTargetAtTime(firingFreq * 0.5, now, 0.035);
      // Supercharger / Ram-Air induction howl climbs sharply above 6,000 RPM
      this.oscWhine.frequency.setTargetAtTime(480 + normRpm * 1650, now, 0.04);

      this.oscPrimaryGain.gain.setTargetAtTime(0.46, now, 0.04);
      this.oscBankBGain.gain.setTargetAtTime(0.16 + normRpm * 0.16, now, 0.04);
      this.oscSubGain.gain.setTargetAtTime(0.28 - normRpm * 0.10, now, 0.04);
      this.oscWhineGain.gain.setTargetAtTime(
        Math.max(0, (normRpm - 0.25) * (isBoostActive ? 0.18 : 0.11)),
        now,
        0.04
      );

      // Crisp resonant upper-mid bark under throttle
      this.exhaustFormant.frequency.setTargetAtTime(420 + normRpm * 900, now, 0.04);
      this.exhaustFormant.gain.setTargetAtTime(isThrottleActive ? 6.5 : 2.5, now, 0.05);
      this.exhaustLowpass.frequency.setTargetAtTime(
        (isThrottleActive ? 720 : 440) + normRpm * (isBoostActive ? 2900 : 2250),
        now,
        0.04
      );

      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(650 + normRpm * 1600, now, 0.05);
        this.mechNoiseGain.gain.setTargetAtTime(
          (0.05 + normRpm * 0.14) * (isThrottleActive ? 1.3 : 0.6),
          now,
          0.05
        );
      }

      const movingFactor = speedKmh > 2 || isThrottleActive ? 1.0 : 0.52;
      const targetGain = Math.min(0.40, (0.14 + normRpm * 0.21) * loadMult * movingFactor);
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.04);
    } else if (vehicleType === 'atv') {
      // Yamaha Raptor 700R 686cc Big-Bore Single-Cylinder 4-Stroke Thumper (1300 - 9000 RPM)
      const normRpm = Math.max(0.05, Math.min(1.0, (rpm - 1300) / 7700));
      const thumpChop = Math.sin(now * (22 + normRpm * 52)) * (2.6 + normRpm * 2.8);
      const baseFreq = 32 + normRpm * 165 + thumpChop;

      this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.03);
      // Strong 1.98x / 2nd harmonic punch gives unmistakable single-cylinder motocross/ATV bark
      this.oscBankB.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.03);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
      // Chain drive & intake airbox growl
      this.oscWhine.frequency.setTargetAtTime(360 + normRpm * 980, now, 0.045);

      this.oscPrimaryGain.gain.setTargetAtTime(0.48, now, 0.04);
      this.oscBankBGain.gain.setTargetAtTime(0.20 + normRpm * 0.14, now, 0.04);
      this.oscSubGain.gain.setTargetAtTime(0.56 - normRpm * 0.12, now, 0.04);
      this.oscWhineGain.gain.setTargetAtTime(
        Math.max(0, (normRpm - 0.2) * (isBoostActive ? 0.12 : 0.07)),
        now,
        0.05
      );

      this.exhaustFormant.frequency.setTargetAtTime(240 + normRpm * 540, now, 0.045);
      this.exhaustFormant.gain.setTargetAtTime(isThrottleActive ? 7.2 : 3.4, now, 0.05);
      this.exhaustLowpass.frequency.setTargetAtTime(
        (isThrottleActive ? 460 : 280) + normRpm * (isBoostActive ? 2150 : 1650),
        now,
        0.04
      );

      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(420 + normRpm * 1100, now, 0.05);
        this.mechNoiseGain.gain.setTargetAtTime(
          (0.06 + normRpm * 0.16) * (isThrottleActive ? 1.25 : 0.6),
          now,
          0.05
        );
      }

      const movingFactor = speedKmh > 1.5 || isThrottleActive || gear === 'R' ? 1.0 : 0.54;
      const targetGain = Math.min(0.42, (0.15 + normRpm * 0.21) * loadMult * movingFactor);
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.04);
    } else if (vehicleType === 'rover') {
      // Electric Dual-Motor Rover: Silky Harmonic EV Inverter Whine
      const normSpeed = Math.min(1.0, speedKmh / 180);
      const baseFreq = 110 + normSpeed * 540;

      this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.04);
      this.oscBankB.frequency.setTargetAtTime(baseFreq * 2.005, now, 0.04);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
      this.oscWhine.frequency.setTargetAtTime(340 + normSpeed * 1450, now, 0.04);

      this.oscPrimaryGain.gain.setTargetAtTime(0.30, now, 0.05);
      this.oscBankBGain.gain.setTargetAtTime(0.14, now, 0.05);
      this.oscSubGain.gain.setTargetAtTime(0.24, now, 0.05);
      this.oscWhineGain.gain.setTargetAtTime(0.04 + normSpeed * 0.16, now, 0.05);

      this.exhaustLowpass.frequency.setTargetAtTime(600 + normSpeed * 1800, now, 0.05);
      this.exhaustFormant.frequency.setTargetAtTime(520, now, 0.06);
      this.exhaustFormant.gain.setTargetAtTime(2.0, now, 0.06);

      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(900 + normSpeed * 900, now, 0.05);
        this.mechNoiseGain.gain.setTargetAtTime(normSpeed * 0.08, now, 0.06);
      }

      const targetGain = speedKmh > 1 || isThrottleActive ? Math.min(0.32, 0.06 + normSpeed * 0.22 * loadMult) : 0.02;
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.05);
    } else if (vehicleType === 'boat') {
      // Sovereign Superyacht Twin Marine V8 Diesel + Water Churn
      const normRpm = Math.max(0.08, Math.min(1.0, (rpm - 650) / 2850));
      const baseFreq = 28 + normRpm * 82 + Math.sin(now * 10) * 1.6;

      this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.06);
      this.oscBankB.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.06);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
      this.oscWhine.frequency.setTargetAtTime(280 + normRpm * 520, now, 0.07);

      this.oscPrimaryGain.gain.setTargetAtTime(0.38, now, 0.05);
      this.oscBankBGain.gain.setTargetAtTime(0.22, now, 0.05);
      this.oscSubGain.gain.setTargetAtTime(0.62, now, 0.05);
      this.oscWhineGain.gain.setTargetAtTime(normRpm * 0.04, now, 0.06);

      this.exhaustLowpass.frequency.setTargetAtTime(190 + normRpm * 420, now, 0.06);
      this.exhaustFormant.frequency.setTargetAtTime(110, now, 0.06);
      this.exhaustFormant.gain.setTargetAtTime(5.5, now, 0.06);

      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(320 + normRpm * 620, now, 0.06);
        this.mechNoiseGain.gain.setTargetAtTime(0.06 + normRpm * 0.22, now, 0.06);
      }

      const targetGain = Math.min(0.38, (0.15 + normRpm * 0.17) * loadMult);
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.05);
    } else {
      // 2025 BMW M5 4.4L Twin-Turbo V8: Deep Cross-Plane Burble + Growling Midrange + Twin-Turbo Spool!
      const normRpm = Math.max(0.05, Math.min(1.0, (rpm - 800) / 6400));
      // Deep muscular V8 fundamental (34 Hz warm idle burble -> 158 Hz redline howl)
      const v8Burble = Math.sin(now * (14 + normRpm * 28)) * (1.6 + (1 - normRpm) * 1.4);
      const baseFreq = 35 + normRpm * 124 + v8Burble;

      this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.035);
      // Slight cross-plane second bank detune (1.25x major third / uneven firing pulse) gives authentic V8 growl!
      this.oscBankB.frequency.setTargetAtTime(baseFreq * 1.255, now, 0.035);
      this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
      // Twin-turbocharger compressor spool whistle rises under boost & high RPM
      this.oscWhine.frequency.setTargetAtTime(620 + normRpm * 1550 + (isBoostActive ? 320 : 0), now, 0.05);

      this.oscPrimaryGain.gain.setTargetAtTime(0.44, now, 0.04);
      this.oscBankBGain.gain.setTargetAtTime(0.32, now, 0.04);
      this.oscSubGain.gain.setTargetAtTime(0.58, now, 0.04);
      const turboLevel = isBoostActive
        ? 0.06 + normRpm * 0.10
        : isThrottleActive && normRpm > 0.35
        ? (normRpm - 0.35) * 0.08
        : 0;
      this.oscWhineGain.gain.setTargetAtTime(turboLevel, now, 0.06);

      // Deep resonant twin-pipe M-Sport exhaust formant
      this.exhaustFormant.frequency.setTargetAtTime(170 + normRpm * 280, now, 0.05);
      this.exhaustFormant.gain.setTargetAtTime(isThrottleActive ? 7.0 : 3.5, now, 0.05);
      this.exhaustLowpass.frequency.setTargetAtTime(
        (isThrottleActive ? 340 : 210) + normRpm * (isBoostActive ? 1750 : isThrottleActive ? 1320 : 760),
        now,
        0.045
      );

      // Exhaust airflow roar under heavy throttle / high speed
      if (this.mechNoiseGain && this.mechNoiseFilter) {
        this.mechNoiseFilter.frequency.setTargetAtTime(260 + normRpm * 780, now, 0.05);
        this.mechNoiseGain.gain.setTargetAtTime(
          (0.04 + normRpm * 0.16) * (isThrottleActive ? 1.25 : 0.5),
          now,
          0.05
        );
      }

      const movingFactor = speedKmh > 2 || isThrottleActive || gear === 'R' ? 1.0 : 0.48;
      const targetGain = Math.min(0.44, (0.14 + normRpm * 0.22) * loadMult * movingFactor);
      this.engineMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : targetGain, now, 0.045);
    }

    // Wind roar at speeds > 45 km/h (strictly while driving)
    if (this.windGain && this.windFilter) {
      const windTarget = speedKmh > 45 ? Math.min(0.24, (speedKmh - 45) / 250) : 0;
      this.windGain.gain.setTargetAtTime(this.isMuted ? 0 : windTarget, now, 0.14);
      this.windFilter.frequency.setTargetAtTime(280 + speedNorm * 720, now, 0.14);
    }
  }

  // Smooth continuous tire screech modulated directly by live drift slip (0..1) and speed
  public updateTireDriftSound(slipIntensity: number, speedKmh: number, isBike: boolean = false) {
    if (!this.ctx || !this.skidMasterGain || !this.skidBand1 || !this.skidBand2 || !this.skidToneOsc) return;
    const now = this.ctx.currentTime;

    if (this.isMuted || !this.isEngineRunning || slipIntensity < 0.06 || speedKmh < 10) {
      this.skidMasterGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const clampedSlip = Math.min(1, slipIntensity);
    const speedFactor = Math.min(1, speedKmh / 110);
    // Realistic pitch shift as tire rubber heats up and slides faster
    const baseSqueal = (isBike ? 1080 : 860) + speedFactor * 420 + clampedSlip * 180;
    const flutter = Math.sin(now * 28) * 35;

    this.skidBand1.frequency.setTargetAtTime(baseSqueal + flutter, now, 0.04);
    this.skidBand2.frequency.setTargetAtTime(baseSqueal * 1.78 - flutter, now, 0.04);
    this.skidToneOsc.frequency.setTargetAtTime(baseSqueal * 1.18 + flutter * 0.5, now, 0.04);

    const targetGain = Math.min(0.26, clampedSlip * (0.09 + speedFactor * 0.16) * (isBike ? 0.8 : 1.0));
    this.skidMasterGain.gain.setTargetAtTime(targetGain, now, 0.04);
  }

  // Authentic M-Sport DCT Exhaust Crackle / Quickshifter Backfire Pop + Turbo Blow-Off Flutter
  public playExhaustPop(vehicleType: VehicleAudioType = 'car', intensity: number = 1.0) {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    if (vehicleType === 'rover' || vehicleType === 'boat' || vehicleType === 'helicopter') return;

    const now = this.ctx.currentTime;
    if (now - this.lastPopTime < 0.14) return;
    this.lastPopTime = now;

    const isBike = vehicleType === 'bike';
    const isAtv = vehicleType === 'atv';
    const buffer = this.getNoiseBuffer();

    // 1. Sharp exhaust bang / crackle burst
    if (buffer) {
      const popCount = isBike || isAtv ? 1 : 2;
      for (let p = 0; p < popCount; p++) {
        const t = now + p * 0.055;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(isBike ? 680 : isAtv ? 390 : 280 + p * 110, t);
        filter.Q.setValueAtTime(1.8, t);

        const gain = this.ctx.createGain();
        const peak = Math.min(0.32, (isBike ? 0.22 : isAtv ? 0.25 : 0.26) * intensity * (p === 0 ? 1 : 0.65));
        gain.gain.setValueAtTime(peak, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (isBike ? 0.065 : isAtv ? 0.085 : 0.095));

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        src.start(t, Math.random() * 1.5, 0.12);
      }
    }

    // 2. Low-end muffler punch thump
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(isBike ? 185 : isAtv ? 142 : 115, now);
    thump.frequency.exponentialRampToValueAtTime(isBike ? 68 : isAtv ? 48 : 38, now + 0.08);
    thumpGain.gain.setValueAtTime(Math.min(0.24, 0.16 * intensity), now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.1);

    // 3. BMW M5 subtle turbo wastegate "pssh" on shift/lift
    if (!isBike && !isAtv && buffer && intensity >= 0.85) {
      const bov = this.ctx.createBufferSource();
      bov.buffer = buffer;
      const bovFilter = this.ctx.createBiquadFilter();
      bovFilter.type = 'highpass';
      bovFilter.frequency.setValueAtTime(2400, now);
      const bovGain = this.ctx.createGain();
      bovGain.gain.setValueAtTime(0.055 * intensity, now);
      bovGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      bov.connect(bovFilter);
      bovFilter.connect(bovGain);
      bovGain.connect(this.masterGain);
      bov.start(now, Math.random() * 1.2, 0.2);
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

  // Vehicle-Specific Realistic Horn (BMW dual-tone / Ninja crisp beep / Yacht foghorn)
  public playHorn(vehicleType: VehicleAudioType = 'car') {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const hornGain = this.ctx.createGain();

    filter.type = 'lowpass';

    if (vehicleType === 'bike' || vehicleType === 'atv') {
      // Crisp motorcycle / sport quad electric horn
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(vehicleType === 'atv' ? 523.25 : 587.33, now);
      osc2.frequency.setValueAtTime(vehicleType === 'atv' ? 528.0 : 592.0, now);
      filter.frequency.setValueAtTime(1550, now);
      hornGain.gain.setValueAtTime(0.18, now);
      hornGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(hornGain);
      hornGain.connect(this.masterGain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.25);
      osc2.stop(now + 0.25);
    } else if (vehicleType === 'boat') {
      // Deep superyacht marine foghorn
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(116.54, now);
      osc2.frequency.setValueAtTime(146.83, now);
      filter.frequency.setValueAtTime(420, now);
      hornGain.gain.setValueAtTime(0.28, now);
      hornGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(hornGain);
      hornGain.connect(this.masterGain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.78);
      osc2.stop(now + 0.78);
    } else {
      // Rich European BMW dual-tone horn (400 Hz + 500 Hz)
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(400, now);
      osc2.frequency.setValueAtTime(500, now);
      filter.frequency.setValueAtTime(1350, now);
      hornGain.gain.setValueAtTime(0.22, now);
      hornGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(hornGain);
      hornGain.connect(this.masterGain);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.38);
      osc2.stop(now + 0.38);
    }
  }

  // Legacy one-shot skid fallback (continuous updateTireDriftSound is primary during drifts)
  public playTireSkid() {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSkidTime < 0.25) return;
    this.lastSkidTime = now;

    const buffer = this.getNoiseBuffer();
    if (!buffer) return;

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(980, now);
    filter.Q.setValueAtTime(5.0, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now, Math.random() * 1.2, 0.25);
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
    gain.gain.setValueAtTime(0.38, now);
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

  // Radio Station tune click
  public switchRadioStation(_name: string) {
    this.initCtx();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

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
    const buffer = this.getNoiseBuffer();
    if (!buffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, this.ctx.currentTime);
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.setValueAtTime(0.035, this.ctx.currentTime);
    noise.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    noise.start();
  }
}

export const gameAudio = new ProceduralGameAudio();
