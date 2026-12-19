/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGTAWorld, DriveableVehicle, WorldProps, getWaveHeight } from './worldGenerator';
import { PlayerController } from './playerController';
import {
  PlayerStats,
  GameMode,
  ControlMode,
  GraphicsQuality,
  GraphicsSettings,
  PerformanceSnapshot,
  ResolvedGraphicsTier,
  SimulationMode,
  MultiplayerDiagnosticsSnapshot,
} from '../types';
import { ParticleSystem } from './particles';
import { gameAudio } from '../audio/soundEngine';
import { detectDeviceEnvironment } from '../utils/deviceDetector';
import {
  loadSavedGraphicsSettings,
  NetworkMetricsInput,
  PerformanceMonitor,
  REFERENCE_VIEWPOINTS,
  saveGraphicsSettings,
  TIER_CONFIGS,
} from './perfMonitor';
import { RemotePlayerManager } from './remotePlayerManager';
import {
  LocalAuthoritativePlayerSync,
  RemoteInteractableSnapshot,
  RemoteNpcHealthSnapshot,
  RemoteVehicleSnapshot,
} from './multiplayerClient';
import { VehicleNetworkManager } from './vehicleNetworkManager';
import { WorldInteractionManager } from './worldInteractionManager';
import {
  SIM_FIXED_DT,
  VehicleSeatResultMessage,
  VehicleSnapshotMessage,
  WorldInteractResultMessage,
} from '../shared/protocol';

interface AtmosphereKeyframe {
  t: number; // 0.0 (midnight) -> 0.25 (06:00 sunrise) -> 0.50 (12:00 noon) -> 0.75 (18:00 sunset) -> 1.0
  zenith: THREE.Color;
  horizon: THREE.Color;
  fog: THREE.Color;
  sunGlow: THREE.Color;
  lightColor: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  lightIntensity: number;
  hemiIntensity: number;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
  ambientLevel: number;
}

const ATMOSPHERE_KEYFRAMES: AtmosphereKeyframe[] = [
  {
    // 00:00 Midnight (Moonlit coastal night)
    t: 0.0,
    zenith: new THREE.Color(0x040814),
    horizon: new THREE.Color(0x0d1b30),
    fog: new THREE.Color(0x0d1b30),
    sunGlow: new THREE.Color(0x1e3a5f),
    lightColor: new THREE.Color(0x9fc5ff),
    hemiSky: new THREE.Color(0x284166),
    hemiGround: new THREE.Color(0x0b101b),
    lightIntensity: 0.75,
    hemiIntensity: 0.48,
    fogDensity: 0.0029,
    exposure: 0.96,
    envIntensity: 0.26,
    ambientLevel: 0.16
  },
  {
    // 05:00 Pre-Dawn Twilight
    t: 0.21,
    zenith: new THREE.Color(0x101c3d),
    horizon: new THREE.Color(0x3b3355),
    fog: new THREE.Color(0x3a3552),
    sunGlow: new THREE.Color(0xd96b52),
    lightColor: new THREE.Color(0x8faadc),
    hemiSky: new THREE.Color(0x4a4d78),
    hemiGround: new THREE.Color(0x181c2b),
    lightIntensity: 0.65,
    hemiIntensity: 0.55,
    fogDensity: 0.0031,
    exposure: 1.0,
    envIntensity: 0.38,
    ambientLevel: 0.30
  },
  {
    // 06:15 Golden Sunrise
    t: 0.26,
    zenith: new THREE.Color(0x274f82),
    horizon: new THREE.Color(0xf29f6d),
    fog: new THREE.Color(0xe59b72),
    sunGlow: new THREE.Color(0xffb454),
    lightColor: new THREE.Color(0xffb470),
    hemiSky: new THREE.Color(0xf4b68c),
    hemiGround: new THREE.Color(0x393845),
    lightIntensity: 1.65,
    hemiIntensity: 0.85,
    fogDensity: 0.0026,
    exposure: 1.08,
    envIntensity: 0.68,
    ambientLevel: 0.68
  },
  {
    // 08:45 Crisp Coastal Morning
    t: 0.365,
    zenith: new THREE.Color(0x2166b0),
    horizon: new THREE.Color(0x9ecbe8),
    fog: new THREE.Color(0x9cc7e4),
    sunGlow: new THREE.Color(0xfff1cc),
    lightColor: new THREE.Color(0xfff5e0),
    hemiSky: new THREE.Color(0xa9d2f2),
    hemiGround: new THREE.Color(0x4b5563),
    lightIntensity: 2.2,
    hemiIntensity: 1.08,
    fogDensity: 0.0017,
    exposure: 1.14,
    envIntensity: 0.9,
    ambientLevel: 0.94
  },
  {
    // 12:30 Bright Midday Sun
    t: 0.52,
    zenith: new THREE.Color(0x1a5db0),
    horizon: new THREE.Color(0xa6d2ed),
    fog: new THREE.Color(0xa2cde8),
    sunGlow: new THREE.Color(0xfff8e6),
    lightColor: new THREE.Color(0xfffcf2),
    hemiSky: new THREE.Color(0xb4daf7),
    hemiGround: new THREE.Color(0x525d6d),
    lightIntensity: 2.45,
    hemiIntensity: 1.18,
    fogDensity: 0.0015,
    exposure: 1.16,
    envIntensity: 1.0,
    ambientLevel: 1.0
  },
  {
    // 16:30 Warm Afternoon
    t: 0.685,
    zenith: new THREE.Color(0x235699),
    horizon: new THREE.Color(0xd7b99b),
    fog: new THREE.Color(0xd1b69c),
    sunGlow: new THREE.Color(0xffc985),
    lightColor: new THREE.Color(0xffe0b2),
    hemiSky: new THREE.Color(0xcfbda9),
    hemiGround: new THREE.Color(0x474650),
    lightIntensity: 2.05,
    hemiIntensity: 0.98,
    fogDensity: 0.0020,
    exposure: 1.12,
    envIntensity: 0.82,
    ambientLevel: 0.85
  },
  {
    // 17:55 Golden Amber Sunset
    t: 0.745,
    zenith: new THREE.Color(0x213561),
    horizon: new THREE.Color(0xe87a48),
    fog: new THREE.Color(0xd4714a),
    sunGlow: new THREE.Color(0xff8e42),
    lightColor: new THREE.Color(0xff9452),
    hemiSky: new THREE.Color(0xe68d60),
    hemiGround: new THREE.Color(0x2d2a38),
    lightIntensity: 1.55,
    hemiIntensity: 0.78,
    fogDensity: 0.0026,
    exposure: 1.06,
    envIntensity: 0.60,
    ambientLevel: 0.56
  },
  {
    // 19:10 Deep Blue-Hour Dusk
    t: 0.80,
    zenith: new THREE.Color(0x0b1530),
    horizon: new THREE.Color(0x273557),
    fog: new THREE.Color(0x22304f),
    sunGlow: new THREE.Color(0x9e4c54),
    lightColor: new THREE.Color(0x88a9de),
    hemiSky: new THREE.Color(0x33476e),
    hemiGround: new THREE.Color(0x131724),
    lightIntensity: 0.68,
    hemiIntensity: 0.52,
    fogDensity: 0.0031,
    exposure: 0.98,
    envIntensity: 0.34,
    ambientLevel: 0.26
  },
  {
    // 24:00 Wrap back to Midnight
    t: 1.0,
    zenith: new THREE.Color(0x040814),
    horizon: new THREE.Color(0x0d1b30),
    fog: new THREE.Color(0x0d1b30),
    sunGlow: new THREE.Color(0x1e3a5f),
    lightColor: new THREE.Color(0x9fc5ff),
    hemiSky: new THREE.Color(0x284166),
    hemiGround: new THREE.Color(0x0b101b),
    lightIntensity: 0.75,
    hemiIntensity: 0.48,
    fogDensity: 0.0029,
    exposure: 0.96,
    envIntensity: 0.26,
    ambientLevel: 0.16
  }
];

export class GTAScene {
  private container: HTMLElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  public controlMode: ControlMode = 'pc';
  public graphicsQuality: GraphicsQuality = 'auto';
  public graphicsSettings: GraphicsSettings;
  private resolvedTier: ResolvedGraphicsTier = 'medium';
  private perfMonitor: PerformanceMonitor;
  private renderFrameCounter: number = 0;
  private simAccumulator: number = 0;
  private lastRafTimeMs: number = 0;
  private lastRenderedTimeMs: number = 0;
  private perfEmitAccum: number = 0;
  private isTabHidden: boolean = false;
  private isContextLost: boolean = false;

  // Game Systems
  public world: WorldProps;
  public player: PlayerController;
  public particleSystem: ParticleSystem;
  public remotePlayers: RemotePlayerManager;
  public gameMode: GameMode = 'title';

  // Atmospheric Lighting, Procedural Sky Dome & Starfield (Lean 3-Light Rig for Guaranteed 60 FPS)
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private activeHeadlight: THREE.SpotLight;
  private headlightTarget: THREE.Object3D;
  private bgColor: THREE.Color = new THREE.Color(0xa2cde8);
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uSunGlowColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uDayAmount: { value: number };
  };
  private starField: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private sunOffset: THREE.Vector3 = new THREE.Vector3(80, 120, 60);
  private sunDir: THREE.Vector3 = new THREE.Vector3(0.4, 0.85, 0.3).normalize();
  private moonDir: THREE.Vector3 = new THREE.Vector3(-0.4, -0.85, -0.3).normalize();
  private activeLightDir: THREE.Vector3 = new THREE.Vector3(0.4, 0.85, 0.3).normalize();
  private tmpZenith = new THREE.Color();
  private tmpHorizon = new THREE.Color();
  private tmpFog = new THREE.Color();
  private tmpSunGlow = new THREE.Color();
  private tmpLightColor = new THREE.Color();
  private tmpHemiSky = new THREE.Color();
  private tmpHemiGround = new THREE.Color();

  // 0.0 = 00:00 Midnight, 0.25 = 06:00 Sunrise, 0.50 = 12:00 Noon, 0.75 = 18:00 Sunset
  private timeCycle: number = 0.42; // Crisp bright coastal morning (~10:05 AM)
  private simElapsedSec: number = 0;

  // Title screen camera pan
  private titleCamAngle: number = 0;

  // React & Multiplayer hooks
  public simulationMode: SimulationMode = 'OFFLINE';
  public onStatsUpdate?: (stats: PlayerStats) => void;
  public onPerformanceUpdate?: (snapshot: PerformanceSnapshot) => void;
  public onSimulationTick?: (dt: number) => void;
  public onDriverSnapshotEmit?: (snap: VehicleSnapshotMessage) => void;
  private hudSyncAccum: number = 0;
  private lastHudSpeedKmh: number = -1;
  private lastHudPosX: number = NaN;
  private lastHudPosZ: number = NaN;
  private lastHudZone: string = '';
  private lastHudHealth: number = -1;
  private lastHudActive: boolean = true;
  private lastHudVehicleSeat: number = -1;
  private lastHudInteractKey: string = '';
  private latestNetTelemetry: Partial<NetworkMetricsInput> = {};

  // Dedicated Multiplayer Vehicle Synchronization & World Interaction Managers
  private vehicleById = new Map<string, DriveableVehicle>();
  public readonly vehicleNet = new VehicleNetworkManager();
  public readonly worldInteraction = new WorldInteractionManager();

  private frameId: number = 0;
  private isDisposed: boolean = false;
  private clock: THREE.Clock = new THREE.Clock();

  constructor(container: HTMLElement) {
    this.container = container;

    // Detect Software WebGL
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Load saved or capability-matched graphics settings (avoiding invasive fingerprinting)
    const initialEnv = detectDeviceEnvironment();
    this.isMobileDevice = initialEnv.detectedPlatform === 'mobile';
    this.controlMode = initialEnv.detectedPlatform;
    this.graphicsSettings = loadSavedGraphicsSettings(initialEnv.isLowPowerMobile || this.isSoftwareGl);
    this.graphicsQuality = this.graphicsSettings.quality;
    this.resolvedTier =
      this.graphicsSettings.quality === 'auto'
        ? this.isSoftwareGl
          ? 'ultra_low'
          : initialEnv.isLowPowerMobile
          ? 'low'
          : 'medium'
        : this.graphicsSettings.quality;
    this.perfMonitor = new PerformanceMonitor(
      this.resolvedTier,
      Math.min(window.devicePixelRatio || 1, TIER_CONFIGS[this.resolvedTier].maxDpr)
    );

    // 1. Renderer Setup (Adaptive pixel ratio & AA cap for smooth FPS on low-config, mobile & PC GPUs)
    this.renderer = new THREE.WebGLRenderer({
      antialias: this.graphicsQuality === 'high' && !this.isSoftwareGl && !this.isMobileDevice,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = this.graphicsQuality === 'high' ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Realistic Atmospheric Exponential Fog
    this.scene = new THREE.Scene();
    this.scene.background = this.bgColor;
    this.scene.fog = new THREE.FogExp2(0x9ecbe8, 0.0017);

    // 3. Studio PBR Environment (makes BMW M5 metallic paint & glass gleam, modulated by day/night)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 4. Camera (Adaptive FOV: 72° in vertical portrait phone for wide view, 60° mobile landscape, 55° PC)
    const initAspect = container.clientWidth / Math.max(1, container.clientHeight);
    const initFov = this.getTargetFov(initAspect);
    this.camera = new THREE.PerspectiveCamera(
      initFov,
      initAspect,
      0.15,
      this.isMobileDevice ? 980 : 1250
    );
    this.camera.position.set(25, 12, 90);

    // 5. Procedural Atmospheric Sky Dome (Rayleigh gradient, Sun disc, Moon disc & high-altitude clouds)
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x1a5db0) },
      uHorizonColor: { value: new THREE.Color(0xa6d2ed) },
      uFogColor: { value: new THREE.Color(0xa2cde8) },
      uSunGlowColor: { value: new THREE.Color(0xfff1cc) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.85, 0.3).normalize() },
      uMoonDir: { value: new THREE.Vector3(-0.4, -0.85, -0.3).normalize() },
      uTime: { value: 0 },
      uDayAmount: { value: 1.0 }
    };

    const skyGeo = new THREE.SphereGeometry(950, 28, 18);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uFogColor;
        uniform vec3 uSunGlowColor;
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uTime;
        uniform float uDayAmount;

        varying vec3 vLocalDir;

        // Lightweight procedural drifting coastal cloud layer
        float cloudNoise(vec2 p) {
          float n = 0.0;
          n += sin(p.x * 1.1 + p.y * 0.7) * 0.50;
          n += cos(p.x * 2.3 - p.y * 1.9 + 1.4) * 0.25;
          n += sin(p.x * 4.7 + p.y * 3.8 - 0.7) * 0.14;
          n += cos(p.x * 8.1 - p.y * 6.5 + 2.1) * 0.08;
          return n * 0.5 + 0.5;
        }

        void main() {
          vec3 dir = normalize(vLocalDir);
          float h = dir.y;

          // Sky dome vertical Rayleigh gradient
          float skyT = pow(clamp(h, 0.0, 1.0), 0.52);
          vec3 col = mix(uHorizonColor, uZenithColor, skyT);

          // Mie atmospheric horizon scatter glow around the Sun
          vec3 sDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sDir), 0.0);
          float sunHorizonBoost = 1.0 - smoothstep(0.0, 0.45, max(sDir.y, 0.0));
          float horizonBand = exp(-abs(h) * 6.5);
          col += uSunGlowColor * pow(sunDot, 4.0) * (0.25 + 0.55 * sunHorizonBoost) * (0.35 + 0.65 * horizonBand) * smoothstep(-0.18, 0.12, sDir.y);

          // Glowing Sun disc + atmospheric corona
          float sunAbove = smoothstep(-0.04, 0.04, sDir.y);
          float sunCorona = pow(sunDot, 48.0) * 0.55;
          float sunDisc = smoothstep(0.9982, 0.9994, sunDot) * 2.8;
          col += mix(uSunGlowColor, vec3(1.0, 0.99, 0.94), 0.65) * (sunCorona + sunDisc) * sunAbove;

          // Silvery Moon disc + soft lunar night halo
          vec3 mDir = normalize(uMoonDir);
          float moonDot = max(dot(dir, mDir), 0.0);
          float moonAbove = smoothstep(-0.04, 0.06, mDir.y) * (1.0 - smoothstep(0.10, 0.40, uDayAmount));
          float moonHalo = pow(moonDot, 36.0) * 0.28;
          float moonDisc = smoothstep(0.9986, 0.9995, moonDot) * 1.45;
          col += vec3(0.82, 0.90, 1.0) * (moonHalo + moonDisc) * moonAbove;

          // Soft drifting high-altitude coastal clouds
          if (h > 0.03) {
            vec2 cloudUV = dir.xz / (h + 0.18) * 1.35 + vec2(uTime * 0.008, uTime * 0.004);
            float c1 = cloudNoise(cloudUV);
            float c2 = cloudNoise(cloudUV * 2.15 + vec2(3.1, -1.7));
            float cloudMask = smoothstep(0.54, 0.82, c1 * 0.68 + c2 * 0.32) * smoothstep(0.03, 0.24, h);
            vec3 dayCloud = mix(vec3(0.96, 0.98, 1.0), uSunGlowColor, 0.42 * sunHorizonBoost);
            vec3 nightCloud = vec3(0.14, 0.20, 0.32);
            vec3 cloudCol = mix(nightCloud, dayCloud, clamp(uDayAmount + 0.15 * sunHorizonBoost, 0.0, 1.0));
            col = mix(col, cloudCol, cloudMask * 0.52);
          }

          // Seamlessly melt lower horizon into exact FogExp2 color so ocean & sky have zero hard edge
          float fogBlend = 1.0 - smoothstep(-0.02, 0.14, h);
          col = mix(col, uFogColor, fogBlend);

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -2;
    this.scene.add(this.skyDome);

    // 6. Lightweight Procedural Night Starfield (380 crisp stars visible at dusk & night)
    const starCount = 380;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88); // Upper sky dome above horizon
      const r = 880;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe2eeff,
      size: 3.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.starField.frustumCulled = false;
    this.starField.renderOrder = -1;
    this.scene.add(this.starField);

    // 7. Lean 3-Light Atmospheric Rig (Sun/Moon Directional + Hemisphere + 1 Reusable Active Vehicle Headlight)
    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 2.2);
    this.sunLight.position.set(80, 120, 60);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isMobileDevice ? 512 : 1024;
    const shadowSpan = this.isMobileDevice ? 38 : 55;
    this.sunLight.shadow.mapSize.width = shadowSize;
    this.sunLight.shadow.mapSize.height = shadowSize;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = this.isMobileDevice ? 220 : 280;
    this.sunLight.shadow.camera.left = -shadowSpan;
    this.sunLight.shadow.camera.right = shadowSpan;
    this.sunLight.shadow.camera.top = shadowSpan;
    this.sunLight.shadow.camera.bottom = -shadowSpan;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xa9d2f2, 0x4b5563, 1.1);
    this.scene.add(this.hemiLight);

    this.activeHeadlight = new THREE.SpotLight(0xf0f9ff, 0, 65, Math.PI / 4.5, 0.35);
    this.headlightTarget = new THREE.Object3D();
    this.activeHeadlight.target = this.headlightTarget;
    this.scene.add(this.activeHeadlight);
    this.scene.add(this.headlightTarget);

    // 8. Build GTA Open World + O(1) Vehicle ID index & Dedicated Vehicle Network Manager
    this.world = buildGTAWorld(this.scene);
    for (let i = 0; i < this.world.vehicles.length; i++) {
      this.vehicleById.set(this.world.vehicles[i].id, this.world.vehicles[i]);
    }
    this.vehicleNet.registerVehicles(this.world.vehicles);

    // 9. Instantiate Particle System
    this.particleSystem = new ParticleSystem(this.scene);

    // 9B. Instantiate Multiplayer Remote Player Renderer (attaches passengers directly to vehicle quaternion!)
    this.remotePlayers = new RemotePlayerManager(this.scene);
    this.remotePlayers.setVehicleTransformProvider((vehicleId) => {
      const v = this.vehicleById.get(vehicleId);
      if (!v) return null;
      return {
        x: v.group.position.x,
        y: v.group.position.y,
        z: v.group.position.z,
        yaw: v.heading,
        quaternion: v.group.quaternion,
        type: v.type,
      };
    });

    // 10. Instantiate Player Controller (using O(1) SpatialColliderGrid)
    this.player = new PlayerController(
      this.camera,
      this.world.colliders,
      this.world.walkableSurfaces,
      this.renderer.domElement,
      this.world.raceTrack,
      this.world.colliderGrid
    );
    this.player.particleSystem = this.particleSystem;
    this.player.setControlMode(this.controlMode);
    this.player.syncClockFromCycle(this.timeCycle);

    // Wire multi-seat vehicle, world furniture interaction, and offline NPC strike bridges
    this.player.canEnterVehicle = (vehicleId, seatIndex) =>
      this.vehicleNet.canEnterVehicleSeat(vehicleId, seatIndex);
    this.player.buildNearbyVehicleSeatUI = (vehicle, localSeatIndex) =>
      this.vehicleNet.buildSeatUI(vehicle, localSeatIndex);
    this.player.setOfflineVehicleSeat = (vehicleId, seatIndex, occupied) =>
      this.vehicleNet.setOfflineSeat(vehicleId, seatIndex, occupied);
    this.player.findNearestInteractable = (pos) =>
      this.worldInteraction.findNearestInteractable(pos);
    this.player.getInteractableDef = (id) =>
      this.worldInteraction.getDefinition(id);
    this.player.getInteractableSlot = (id, slot) =>
      this.worldInteraction.getSlotDef(id, slot);
    this.player.occupyOfflineInteractable = (id, preferredSlot) =>
      this.worldInteraction.occupyOffline(id, 'local', preferredSlot);
    this.player.releaseOfflineInteractable = (id) =>
      this.worldInteraction.releaseOffline(id, 'local');
    this.player.onLocalStrikeHitCheck = (origin, fwdX, fwdZ, rangeM, damage) => {
      if (this.simulationMode === 'OFFLINE') {
        const res = this.world.npcSystem?.applyPlayerStrike(origin, fwdX, fwdZ, rangeM, damage, false);
        return { hitNpcId: res?.hitNpcId ?? null };
      }
      const res = this.world.npcSystem?.applyPlayerStrike(origin, fwdX, fwdZ, rangeM, damage, true);
      return { hitNpcId: res?.hitNpcId ?? null };
    };

    this.scene.add(this.player.characterGroup);

    // Apply initial Graphics Settings (pixel ratio, shadows, far plane, particles, chunk streaming)
    this.applyGraphicsSettings(this.graphicsSettings);

    // 11. Event Listeners: Resize, Background-Tab Throttling, WebGL Context Loss Recovery
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored, false);

    // 12. Register Benchmark & Telemetry Inspection Harness (Phase 1.0)
    window.__VGRAND_BENCH__ = {
      getViewpoints: () => REFERENCE_VIEWPOINTS,
      teleportToViewpoint: (id: string) => {
        const vp = REFERENCE_VIEWPOINTS.find((v) => v.id === id);
        if (!vp) return false;
        this.player.teleport(vp.x, vp.z);
        this.world.chunkStreamer.update(vp.x, vp.z, 0, 0, 0.033, this.getStreamerBudget());
        return true;
      },
      getSnapshot: () => this.perfMonitor.getSnapshot(this.renderer, this.graphicsSettings.fpsCap),
      setGraphicsQuality: (q: GraphicsQuality) => this.setGraphicsQuality(q),
    };

    this.lastRafTimeMs = performance.now();
    this.lastRenderedTimeMs = this.lastRafTimeMs;
    this.startLoop();
  }

  private getTargetFov(aspect: number): number {
    if (this.controlMode === 'mobile' || this.isMobileDevice) {
      return aspect < 1 ? 72 : 60;
    }
    return aspect < 0.85 ? 68 : 55;
  }

  public setControlMode(mode: ControlMode) {
    this.controlMode = mode;
    this.player.setControlMode(mode);
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const targetFov = this.getTargetFov(aspect);
    if (this.camera.fov !== targetFov) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
    if (mode === 'mobile') {
      this.player.exitPointerLock();
    }
  }

  private getStreamerBudget() {
    const cfg = TIER_CONFIGS[this.resolvedTier];
    const radius = Math.min(this.graphicsSettings.viewDistance * 0.78, cfg.chunkRadius);
    return {
      chunkRadius: Math.max(200, radius),
      lod0Distance: cfg.lod0Distance,
      lod1Distance: cfg.lod1Distance,
      shadowsEnabled: !this.isSoftwareGl && this.graphicsSettings.shadowsEnabled && cfg.shadowsEnabled,
    };
  }

  public setRemoteInterpolationDelayMs(delayMs: number): void {
    this.vehicleNet.setInterpolationDelayMs(delayMs);
    this.remotePlayers.setInterpolationDelayMs(this.vehicleNet.getInterpolationDelayMs());
  }

  public resetRemoteInterpolationBuffers(): void {
    this.remotePlayers.resetBuffers();
    this.vehicleNet.resetInterpolationBuffers();
  }

  public updateNetworkTelemetry(metrics: Partial<NetworkMetricsInput>) {
    this.latestNetTelemetry = { ...this.latestNetTelemetry, ...metrics };
    this.perfMonitor.updateNetworkMetrics(metrics);
    if (typeof metrics.interpDelayMs === 'number' && metrics.interpDelayMs > 0) {
      this.setRemoteInterpolationDelayMs(metrics.interpDelayMs);
    }
  }

  public applyGraphicsSettings(next: GraphicsSettings) {
    this.graphicsSettings = { ...next };
    this.graphicsQuality = next.quality;
    saveGraphicsSettings(this.graphicsSettings);

    if (next.quality !== 'auto') {
      this.resolvedTier = next.quality;
    }

    const cfg = TIER_CONFIGS[this.resolvedTier];
    const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
    const targetDpr = this.isSoftwareGl
      ? 0.75
      : next.quality === 'auto'
      ? Math.min(nativeDpr, this.perfMonitor.getCurrentDpr())
      : Math.min(nativeDpr, next.resolutionScale);

    const clampedDpr = Math.max(0.5, Math.min(1.5, targetDpr));
    this.perfMonitor.setResolvedTier(this.resolvedTier, clampedDpr);
    this.renderer.setPixelRatio(clampedDpr);
    this.particleSystem.setPixelRatio(clampedDpr);
    this.particleSystem.setBudgetScale(cfg.particleBudgetScale);

    const enableShadows = !this.isSoftwareGl && next.shadowsEnabled && cfg.shadowsEnabled;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    this.world.chunkStreamer.setShadowsEnabled(enableShadows);
    if (enableShadows) {
      const shadowSize = cfg.shadowMapSize;
      const isHighShadow = this.resolvedTier === 'high' || this.resolvedTier === 'ultra';
      const shadowSpan = isHighShadow ? 55 : 38;
      if (this.sunLight.shadow.mapSize.width !== shadowSize) {
        this.sunLight.shadow.mapSize.width = shadowSize;
        this.sunLight.shadow.mapSize.height = shadowSize;
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.sunLight.shadow.camera.left = -shadowSpan;
      this.sunLight.shadow.camera.right = shadowSpan;
      this.sunLight.shadow.camera.top = shadowSpan;
      this.sunLight.shadow.camera.bottom = -shadowSpan;
      this.sunLight.shadow.camera.far = isHighShadow ? 280 : 210;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this.renderer.shadowMap.needsUpdate = true;

    const targetFar = Math.max(280, Math.min(1250, next.viewDistance + 240));
    if (this.camera.far !== targetFar) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality) {
    const tier: ResolvedGraphicsTier = quality === 'auto' ? this.resolvedTier : quality;
    const cfg = TIER_CONFIGS[tier];
    this.applyGraphicsSettings({
      ...this.graphicsSettings,
      quality,
      resolutionScale: cfg.maxDpr,
      shadowsEnabled: cfg.shadowsEnabled,
      viewDistance: cfg.viewDistance,
    });
  }

  public cycleGraphicsQuality(): GraphicsQuality {
    const order: GraphicsQuality[] = ['auto', 'ultra_low', 'low', 'medium', 'high', 'ultra'];
    const next = order[(order.indexOf(this.graphicsQuality) + 1) % order.length];
    this.setGraphicsQuality(next);
    return next;
  }

  public setGameMode(mode: GameMode) {
    this.gameMode = mode;
    this.player.isPlaying = mode === 'playing';
    if (mode === 'playing') {
      gameAudio.resumeAmbient();
      this.player.snapCameraBehindTarget();
      if (this.controlMode === 'pc') {
        this.player.requestPointerLock();
      }
    } else if (mode === 'title') {
      this.player.clearVirtualInputs();
      this.player.exitPointerLock();
      gameAudio.stopAll();
    } else {
      this.player.clearVirtualInputs();
      this.player.exitPointerLock();
      gameAudio.stopVehicleEngine();
    }
  }

  // Step time of day through scenic presets: Morning -> Midday -> Golden Sunset -> Moonlit Night
  public cycleTimeOfDay() {
    const presets = [0.27, 0.50, 0.745, 0.92];
    let next = presets[0];
    for (let i = 0; i < presets.length; i++) {
      if (this.timeCycle < presets[i] - 0.04) {
        next = presets[i];
        break;
      }
    }
    this.timeCycle = next;
    this.player.syncClockFromCycle(this.timeCycle);
  }

  public syncMultiplayerTimeCycle(serverTimeCycle: number): void {
    const normalized = ((serverTimeCycle % 1) + 1) % 1;
    let diff = normalized - this.timeCycle;
    if (diff > 0.5) diff -= 1;
    if (diff < -0.5) diff += 1;
    // Gently converge if drift > 0.015 (~20 game minutes) so sky never stutters
    if (Math.abs(diff) > 0.015) {
      this.timeCycle = (this.timeCycle + diff * 0.25 + 1) % 1;
      this.player.syncClockFromCycle(this.timeCycle);
    }
  }

  /**
   * Explicit OFFLINE vs ONLINE simulation mode switch with complete state isolation & cleanup.
   */
  public setSimulationMode(mode: SimulationMode, localSessionId = 'local'): void {
    const modeChanged = this.simulationMode !== mode;
    this.simulationMode = mode;
    this.player.simulationMode = mode;
    this.vehicleNet.setSimulationMode(mode);
    this.vehicleNet.setLocalSessionId(localSessionId);
    this.worldInteraction.setSimulationMode(mode, localSessionId);

    if (modeChanged || mode === 'OFFLINE') {
      if (this.player.inVehicle) {
        this.player.exitVehicle(false);
      }
      if (this.player.activeInteractable) {
        this.player.exitInteractable(false);
      }
      this.remotePlayers.clearAll();
      this.vehicleNet.resetAll();
      this.worldInteraction.reset();
      this.world.npcSystem?.resetAllHealth();
    }
  }

  public syncRemoteVehicles(snapshots: RemoteVehicleSnapshot[], localSessionId: string): void {
    if (this.simulationMode !== 'ONLINE') return;
    this.vehicleNet.ingestServerVehicles(
      snapshots,
      localSessionId,
      this.player.inVehicle && this.player.activeVehicle ? this.player.activeVehicle.id : null,
      this.player.vehicleSeatRole
    );
  }

  public applyVehicleSeatResult(res: VehicleSeatResultMessage, localSessionId: string): void {
    if (res.accepted) {
      this.vehicleNet.applySeatConfirmation(
        res.vehicleId,
        res.seatIndex,
        res.seatRole,
        res.ownerEpoch,
        localSessionId
      );
    }
    this.player.applySeatResult(res, this.world.vehicles);
  }

  public syncServerInteractables(entries: RemoteInteractableSnapshot[]): void {
    if (this.simulationMode !== 'ONLINE') return;
    this.worldInteraction.syncFromServer(entries);
  }

  public applyWorldInteractResult(res: WorldInteractResultMessage): void {
    this.player.applyWorldInteractResult(res);
  }

  public syncLocalAuthoritativePlayer(sync: LocalAuthoritativePlayerSync): void {
    if (this.simulationMode !== 'ONLINE') return;
    this.player.syncAuthoritativePlayerState(sync, this.world.vehicles);
  }

  public syncServerNpcHealth(snapshots: RemoteNpcHealthSnapshot[]): void {
    if (this.simulationMode !== 'ONLINE') return;
    this.world.npcSystem?.syncServerNpcHealth(snapshots);
  }

  public clearRemoteVehicles(): void {
    this.vehicleNet.resetAll();
  }

  public isVehicleOccupiedByRemote(vehicleId: string): boolean {
    return !this.vehicleNet.canEnterVehicleSeat(vehicleId);
  }

  public getMultiplayerDiagnostics(): MultiplayerDiagnosticsSnapshot {
    const perf = this.perfMonitor.getSnapshot(this.renderer, this.graphicsSettings.fpsCap);
    const localVehicleId =
      this.player.inVehicle && this.player.activeVehicle ? this.player.activeVehicle.id : null;
    const vDiag = this.vehicleNet.getDiagnosticsSummary(localVehicleId);
    return {
      simulationMode: this.simulationMode,
      fps: perf.fps,
      frameTimeMs: perf.frameTimeMs,
      pingMs: this.latestNetTelemetry.pingMs ?? 0,
      jitterMs: this.latestNetTelemetry.jitterMs ?? 0,
      txMsgPerSec: Math.round((this.latestNetTelemetry.txKbps ?? 0) * 10),
      rxMsgPerSec: Math.round((this.latestNetTelemetry.rxKbps ?? 0) * 10),
      txKbps: this.latestNetTelemetry.txKbps ?? 0,
      rxKbps: this.latestNetTelemetry.rxKbps ?? 0,
      connectedPlayers: (this.latestNetTelemetry.remotePlayers ?? 0) + 1,
      activeVehicles: vDiag.activeVehicles,
      localVehicleId,
      localVehicleOwner: vDiag.localVehicleOwner,
      localSeatRole: this.player.vehicleSeatRole,
      avgBufferOccupancy: vDiag.avgBufferOccupancy,
      interpolationDelayMs: Math.round(this.vehicleNet.getInterpolationDelayMs()),
      predictionErrorM: vDiag.predictionErrorM,
      droppedSnapshots: vDiag.droppedSnapshots,
      staleSnapshots: vDiag.staleSnapshots,
      activePhysicsBodies:
        (this.player.inVehicle && this.player.vehicleSeatRole === 'driver' ? 1 : 0) +
        (this.player.health.isActive && !this.player.inVehicle ? 1 : 0),
      duplicateEntityWarnings: vDiag.duplicateEntityWarnings,
      inactiveNpcCount: this.world.npcSystem?.getInactiveCount() ?? 0,
    };
  }

  private onResize = () => {
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.fov = this.getTargetFov(aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private onVisibilityChange = () => {
    this.isTabHidden = document.hidden;
    if (this.isTabHidden) {
      this.player.clearVirtualInputs();
      gameAudio.stopVehicleEngine();
    } else {
      this.lastRafTimeMs = performance.now();
      this.lastRenderedTimeMs = this.lastRafTimeMs;
      this.simAccumulator = 0;
    }
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.isContextLost = true;
    this.player.clearVirtualInputs();
  };

  private onContextRestored = () => {
    this.isContextLost = false;
    this.applyGraphicsSettings(this.graphicsSettings);
    this.lastRafTimeMs = performance.now();
    this.lastRenderedTimeMs = this.lastRafTimeMs;
  };

  private startLoop() {
    const tick = () => {
      if (this.isDisposed) return;

      const nowMs = performance.now();
      const wallDeltaMs = Math.max(0.5, nowMs - this.lastRafTimeMs);
      this.lastRafTimeMs = nowMs;

      // Background-tab throttling & WebGL context-loss pause (zero wasted GPU/CPU when hidden)
      if (this.isTabHidden || this.isContextLost) {
        this.frameId = window.setTimeout(tick, 250);
        return;
      }

      // Configurable FPS limiter decoupled cleanly from 30 Hz fixed simulation
      const fpsCap = this.graphicsSettings.fpsCap;
      if (fpsCap > 0 && !this.isSoftwareGl) {
        const minRenderIntervalMs = 1000 / fpsCap - 0.8;
        if (nowMs - this.lastRenderedTimeMs < minRenderIntervalMs) {
          this.frameId = requestAnimationFrame(tick);
          return;
        }
      }

      const renderDeltaMs = Math.min(100, Math.max(1, nowMs - this.lastRenderedTimeMs));
      const renderDeltaSec = renderDeltaMs / 1000;
      this.lastRenderedTimeMs = nowMs;
      const cpuStartMs = performance.now();
      this.renderFrameCounter++;

      // 1. Independent Fixed-Timestep Simulation Loop (30 Hz base, spiral-of-death clamped)
      const simStartMs = performance.now();
      this.simAccumulator = Math.min(SIM_FIXED_DT * 3, this.simAccumulator + Math.min(0.1, wallDeltaMs / 1000));
      let simSteps = 0;
      while (this.simAccumulator >= SIM_FIXED_DT && simSteps < 3) {
        this.simAccumulator -= SIM_FIXED_DT;
        this.simElapsedSec += SIM_FIXED_DT;
        simSteps++;

        if (this.gameMode === 'playing') {
          this.player.update(SIM_FIXED_DT, this.world.vehicles, this.world.doors);
          if (this.simulationMode === 'ONLINE' && this.onDriverSnapshotEmit) {
            this.vehicleNet.tickDriverPublisher(
              SIM_FIXED_DT,
              this.player.inVehicle ? this.player.activeVehicle : null,
              this.player.vehicleSeatRole,
              this.onDriverSnapshotEmit
            );
          }
          this.onSimulationTick?.(SIM_FIXED_DT);
        } else if (this.gameMode === 'title' || this.gameMode === 'lobby') {
          this.player.updateIdleAvatar(SIM_FIXED_DT);
          this.titleCamAngle += SIM_FIXED_DT * 0.14;
          const camX = 14 + Math.cos(this.titleCamAngle) * 32;
          const camZ = 66 + Math.sin(this.titleCamAngle) * 32;
          this.camera.position.set(camX, 13, camZ);
          this.camera.lookAt(14, 3.5, 62);
        }

        // Update ocean waves, fish, NPCs & particles at deterministic fixed timestep
        this.world.updateWaves?.(this.simElapsedSec, SIM_FIXED_DT);
        if (this.resolvedTier !== 'ultra_low' || (this.renderFrameCounter & 1) === 0) {
          this.world.updateFish?.(
            this.simElapsedSec,
            this.resolvedTier === 'ultra_low' ? SIM_FIXED_DT * 2 : SIM_FIXED_DT
          );
        }
        this.world.updateNPCs?.(
          this.simElapsedSec,
          SIM_FIXED_DT,
          this.player.playerPosition,
          this.resolvedTier
        );
        this.particleSystem.update(SIM_FIXED_DT);
      }
      const simWorkMs = performance.now() - simStartMs;

      // 2. Render-rate remote multiplayer vehicle & peer interpolation (ONLY in ONLINE mode!)
      const remoteStartMs = performance.now();
      if (this.simulationMode === 'ONLINE') {
        this.vehicleNet.updateRemoteVehicles(
          renderDeltaSec,
          nowMs,
          this.player.inVehicle && this.player.activeVehicle ? this.player.activeVehicle.id : null,
          this.player.vehicleSeatRole
        );
        if (this.gameMode === 'playing') {
          this.player.syncPassengerAfterRemoteUpdate(renderDeltaSec);
        }
        this.remotePlayers.update(renderDeltaSec, nowMs, this.camera.position);
      }
      const remoteUpdateMs = performance.now() - remoteStartMs;

      const focusPos =
        this.player.inVehicle && this.player.activeVehicle
          ? this.player.activeVehicle.position
          : this.player.playerPosition;
      const focusVel =
        this.player.inVehicle && this.player.activeVehicle
          ? this.player.activeVehicle.velocity
          : this.player.playerVelocity;
      this.world.chunkStreamer.update(
        focusPos.x,
        focusPos.z,
        focusVel.x,
        focusVel.z,
        renderDeltaSec,
        this.getStreamerBudget()
      );
      this.perfMonitor.setActiveChunks(this.world.chunkStreamer.getActiveChunkCount());

      // 3. Throttled React HUD sync (immediate on health/seat/interact transitions, throttled otherwise)
      if (this.gameMode === 'playing' && this.onStatsUpdate) {
        this.hudSyncAccum += renderDeltaSec;
        const speedKmh = Math.round(this.player.stats.speedKmh);
        const interactKey = `${this.player.stats.nearInteractable?.objectId ?? ''}:${this.player.stats.activeInteractable?.objectId ?? ''}:${this.player.stats.nearbyVehicleSeatUI?.vehicleId ?? ''}:${this.player.stats.actionState ?? ''}`;
        const criticalChange =
          this.player.stats.health !== this.lastHudHealth ||
          Boolean(this.player.stats.isActive) !== this.lastHudActive ||
          (this.player.stats.vehicleSeatIndex ?? -1) !== this.lastHudVehicleSeat ||
          interactKey !== this.lastHudInteractKey;
        const movedEnough =
          Math.abs(this.player.playerPosition.x - this.lastHudPosX) > 0.35 ||
          Math.abs(this.player.playerPosition.z - this.lastHudPosZ) > 0.35 ||
          speedKmh !== this.lastHudSpeedKmh ||
          this.player.stats.zoneName !== this.lastHudZone;
        const baseInterval =
          this.resolvedTier === 'ultra_low' || this.resolvedTier === 'low' || this.isMobileDevice ? 0.12 : 0.085;
        const hudInterval = criticalChange ? 0.03 : movedEnough ? baseInterval : 0.25;
        if (this.hudSyncAccum >= hudInterval) {
          this.hudSyncAccum = 0;
          this.lastHudSpeedKmh = speedKmh;
          this.lastHudPosX = this.player.playerPosition.x;
          this.lastHudPosZ = this.player.playerPosition.z;
          this.lastHudZone = this.player.stats.zoneName;
          this.lastHudHealth = this.player.stats.health;
          this.lastHudActive = Boolean(this.player.stats.isActive);
          this.lastHudVehicleSeat = this.player.stats.vehicleSeatIndex ?? -1;
          this.lastHudInteractKey = interactKey;
          this.onStatsUpdate({ ...this.player.stats });
        }
      }

      // 4. Atmosphere, shadow update throttling on lower tiers & WebGL render
      this.updateAtmosphere(renderDeltaSec, this.simElapsedSec);
      const shadowEveryN = TIER_CONFIGS[this.resolvedTier].shadowUpdateIntervalFrames;
      if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.autoUpdate = shadowEveryN <= 1;
        if (shadowEveryN > 1 && this.renderFrameCounter % shadowEveryN === 0) {
          this.renderer.shadowMap.needsUpdate = true;
        }
      }

      this.renderer.render(this.scene, this.camera);

      // 5. Frame-time-budget adaptive graphics & optional telemetry overlay callback
      const cpuWorkMs = performance.now() - cpuStartMs;
      if (!this.isSoftwareGl) {
        const adapt = this.perfMonitor.recordFrame(
          renderDeltaMs,
          cpuWorkMs,
          this.graphicsSettings,
          simWorkMs,
          remoteUpdateMs
        );
        if (adapt.changed && this.graphicsSettings.quality === 'auto') {
          this.resolvedTier = adapt.nextTier;
          const nextDpr = Math.min(window.devicePixelRatio || 1, adapt.nextDpr);
          this.renderer.setPixelRatio(nextDpr);
          this.particleSystem.setPixelRatio(nextDpr);
          const cfg = TIER_CONFIGS[this.resolvedTier];
          this.particleSystem.setBudgetScale(cfg.particleBudgetScale);
          const enableShadows = this.graphicsSettings.shadowsEnabled && cfg.shadowsEnabled;
          this.renderer.shadowMap.enabled = enableShadows;
          this.sunLight.castShadow = enableShadows;
          this.world.chunkStreamer.setShadowsEnabled(enableShadows);
        }
      }

      this.perfEmitAccum += renderDeltaSec;
      if (this.perfEmitAccum >= 0.5 && this.onPerformanceUpdate) {
        this.perfEmitAccum = 0;
        this.onPerformanceUpdate(this.perfMonitor.getSnapshot(this.renderer, this.graphicsSettings.fpsCap));
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  // Smooth Continuous 24-Hour Atmospheric Sky, Sun/Moon Arc, Stars, Fog & Sea Reflection Sync
  private updateAtmosphere(delta: number, elapsedTime: number) {
    // 1 full game day every ~6 minutes (smoothly perceptible day/sunset/night progression)
    this.timeCycle = (this.timeCycle + delta * 0.0028) % 1.0;
    this.player.syncClockFromCycle(this.timeCycle);

    // Interpolate atmospheric keyframes seamlessly
    let k0 = ATMOSPHERE_KEYFRAMES[0];
    let k1 = ATMOSPHERE_KEYFRAMES[1];
    for (let i = 0; i < ATMOSPHERE_KEYFRAMES.length - 1; i++) {
      if (this.timeCycle >= ATMOSPHERE_KEYFRAMES[i].t && this.timeCycle <= ATMOSPHERE_KEYFRAMES[i + 1].t) {
        k0 = ATMOSPHERE_KEYFRAMES[i];
        k1 = ATMOSPHERE_KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.t - k0.t);
    const rawT = THREE.MathUtils.clamp((this.timeCycle - k0.t) / span, 0, 1);
    // Smoothstep easing prevents harsh gradient kinks between keyframes
    const t = rawT * rawT * (3 - 2 * rawT);

    this.tmpZenith.lerpColors(k0.zenith, k1.zenith, t);
    this.tmpHorizon.lerpColors(k0.horizon, k1.horizon, t);
    this.tmpFog.lerpColors(k0.fog, k1.fog, t);
    this.tmpSunGlow.lerpColors(k0.sunGlow, k1.sunGlow, t);
    this.tmpLightColor.lerpColors(k0.lightColor, k1.lightColor, t);
    this.tmpHemiSky.lerpColors(k0.hemiSky, k1.hemiSky, t);
    this.tmpHemiGround.lerpColors(k0.hemiGround, k1.hemiGround, t);

    const lightIntensity = THREE.MathUtils.lerp(k0.lightIntensity, k1.lightIntensity, t);
    const hemiIntensity = THREE.MathUtils.lerp(k0.hemiIntensity, k1.hemiIntensity, t);
    const fogDensity = THREE.MathUtils.lerp(k0.fogDensity, k1.fogDensity, t);
    const exposure = THREE.MathUtils.lerp(k0.exposure, k1.exposure, t);
    const envIntensity = THREE.MathUtils.lerp(k0.envIntensity, k1.envIntensity, t);
    const ambientLevel = THREE.MathUtils.lerp(k0.ambientLevel, k1.ambientLevel, t);

    // Astronomical Sun & opposite Moon orbital arc (0.25 = East sunrise, 0.50 = overhead noon, 0.75 = West sunset)
    const sunAngle = (this.timeCycle - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(sunAngle), Math.sin(sunAngle), 0.34).normalize();
    this.moonDir.copy(this.sunDir).negate();

    // Use Sun direction during daylight and Moon direction at night so moonlit shadows & ocean sparkle work naturally!
    const isNightLight = this.sunDir.y < -0.02;
    this.activeLightDir.copy(isNightLight ? this.moonDir : this.sunDir);
    const clampedElev = Math.max(0.18, this.activeLightDir.y);
    this.sunOffset.set(this.activeLightDir.x, clampedElev, this.activeLightDir.z).normalize().multiplyScalar(145);

    // Center shadow frustum around player/vehicle (snapped to 2m grid to avoid shadow shimmer)
    const focus = this.player.inVehicle && this.player.activeVehicle
      ? this.player.activeVehicle.position
      : this.player.playerPosition;
    const snapX = Math.round(focus.x / 2) * 2;
    const snapZ = Math.round(focus.z / 2) * 2;
    this.sunLight.target.position.set(snapX, focus.y, snapZ);
    this.sunLight.position.set(snapX + this.sunOffset.x, focus.y + this.sunOffset.y, snapZ + this.sunOffset.z);

    // Underwater Camera Atmosphere (rich turquoise ocean fog, caustic tint, depth darkening)
    const camWaveY = getWaveHeight(this.camera.position.x, this.camera.position.z, elapsedTime);
    const camSubmersion = camWaveY - this.camera.position.y;
    const isCamUnderwater = camSubmersion > 0.04;

    if (isCamUnderwater) {
      const depthDark = THREE.MathUtils.clamp(camSubmersion / 10.0, 0, 0.72);
      const dayFactor = THREE.MathUtils.clamp(0.32 + ambientLevel * 0.68, 0.25, 1.0);
      const uwR = THREE.MathUtils.lerp(0.025, 0.008, depthDark) * dayFactor;
      const uwG = THREE.MathUtils.lerp(0.28, 0.10, depthDark) * dayFactor;
      const uwB = THREE.MathUtils.lerp(0.42, 0.20, depthDark) * dayFactor;

      this.tmpFog.setRGB(uwR, uwG, uwB);
      this.bgColor.setRGB(uwR, uwG, uwB);
      this.sunLight.color.setRGB(0.45 * dayFactor, 0.88 * dayFactor, 1.0 * dayFactor);
      this.sunLight.intensity = lightIntensity * (0.68 - depthDark * 0.28);
      this.hemiLight.color.setRGB(0.22 * dayFactor, 0.72 * dayFactor, 0.85 * dayFactor);
      this.hemiLight.groundColor.setRGB(0.03 * dayFactor, 0.14 * dayFactor, 0.22 * dayFactor);
      this.hemiLight.intensity = Math.max(0.55, hemiIntensity * 0.95);
      this.renderer.toneMappingExposure = exposure * 0.94;
      (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = envIntensity * 0.45;

      const fog = this.scene.fog as THREE.FogExp2 | null;
      if (fog) {
        fog.color.copy(this.tmpFog);
        fog.density = 0.038 + depthDark * 0.024;
      }

      this.skyDome.visible = false;
      this.starField.visible = false;
    } else {
      // Apply Above-Water Lighting, Environment & Atmospheric Fog
      this.sunLight.color.copy(this.tmpLightColor);
      this.sunLight.intensity = lightIntensity;
      this.hemiLight.color.copy(this.tmpHemiSky);
      this.hemiLight.groundColor.copy(this.tmpHemiGround);
      this.hemiLight.intensity = hemiIntensity;
      this.renderer.toneMappingExposure = exposure;
      (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = envIntensity;

      this.bgColor.copy(this.tmpFog);
      const fog = this.scene.fog as THREE.FogExp2 | null;
      if (fog) {
        fog.color.copy(this.tmpFog);
        fog.density = fogDensity;
      }

      // Keep Sky Dome & Starfield locked to Camera position
      this.skyDome.visible = true;
      this.skyDome.position.copy(this.camera.position);
      this.starField.position.copy(this.camera.position);
      this.skyUniforms.uZenithColor.value.copy(this.tmpZenith);
      this.skyUniforms.uHorizonColor.value.copy(this.tmpHorizon);
      this.skyUniforms.uFogColor.value.copy(this.tmpFog);
      this.skyUniforms.uSunGlowColor.value.copy(this.tmpSunGlow);
      this.skyUniforms.uSunDir.value.copy(this.sunDir);
      this.skyUniforms.uMoonDir.value.copy(this.moonDir);
      this.skyUniforms.uTime.value = elapsedTime;
      this.skyUniforms.uDayAmount.value = ambientLevel;

      // Fade night starfield smoothly during twilight & night
      const starOpacity = THREE.MathUtils.clamp((0.38 - ambientLevel) / 0.24, 0, 0.92);
      this.starMat.opacity = starOpacity;
      this.starField.visible = starOpacity > 0.02;
    }

    // Sync Ocean Water Shader with live Sun/Moon, Sky Reflections & Fog
    this.world.updateSeaAtmosphere?.(
      this.activeLightDir,
      this.tmpLightColor,
      this.tmpZenith,
      this.tmpHorizon,
      this.tmpFog,
      fogDensity,
      ambientLevel
    );

    // Position the single reusable headlight SpotLight onto the currently driven vehicle
    const isDark = ambientLevel < 0.55;
    if (this.player.inVehicle && this.player.activeVehicle) {
      const v = this.player.activeVehicle;
      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const fwdDist = v.type === 'boat' ? 8.5 : 2.3;
      const lightY = v.type === 'helicopter' ? 0.6 : (v.type === 'boat' ? 2.2 : 0.75);
      this.activeHeadlight.position.set(v.position.x + sinH * fwdDist, v.position.y + lightY, v.position.z + cosH * fwdDist);
      this.headlightTarget.position.set(
        v.position.x + sinH * 30,
        v.position.y + (v.type === 'helicopter' ? -18 : 0.1),
        v.position.z + cosH * 30
      );
      const targetIntensity = isDark ? 6.2 : 1.1;
      this.activeHeadlight.intensity = THREE.MathUtils.damp(this.activeHeadlight.intensity, targetIntensity, 6.0, delta);
    } else {
      this.activeHeadlight.intensity = THREE.MathUtils.damp(this.activeHeadlight.intensity, 0, 6.0, delta);
    }
  }

  public dispose() {
    this.isDisposed = true;
    gameAudio.stopAll();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    if (window.__VGRAND_BENCH__) {
      delete window.__VGRAND_BENCH__;
    }
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    // Complete GPU resource disposal (Phase 1.2)
    this.world.disposeWorld();
    this.remotePlayers.dispose();
    this.particleSystem.dispose();
    this.player.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.starField.geometry.dispose();
    this.starMat.dispose();
    this.sunLight.shadow.map?.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    this.renderer.dispose();
  }
}
