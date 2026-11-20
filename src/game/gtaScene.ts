/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildGTAWorld, WorldProps, DriveableVehicle } from './worldGenerator';
import { PlayerController } from './playerController';
import { PlayerStats, MapBlip, GameMode } from '../types';
import { ParticleSystem } from './particles';

export class GTAScene {
  private container: HTMLElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  // Game Systems
  public world: WorldProps;
  public player: PlayerController;
  public particleSystem: ParticleSystem;
  public gameMode: GameMode = 'title';

  // Atmospheric Lighting Realism
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private timeCycle: number = 0.52; // 0.0 to 1.0 (0.5 = noon, 0.75 = sunset, 0.0 = midnight)

  // Title screen camera pan
  private titleCamAngle: number = 0;

  // React callbacks
  public onStatsUpdate?: (stats: PlayerStats) => void;

  private frameId: number = 0;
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

    // 1. Renderer Setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Atmosphere Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x759fb8);
    this.scene.fog = new THREE.FogExp2(0x759fb8, 0.0035);

    // 3. Studio PBR Environment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 4. Camera
    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      600
    );
    this.camera.position.set(25, 12, 90);

    // 5. Sun & Atmospheric Lighting
    this.sunLight = new THREE.DirectionalLight(0xfffaed, 2.2);
    this.sunLight.position.set(80, 120, 60);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 300;
    this.sunLight.shadow.camera.left = -90;
    this.sunLight.shadow.camera.right = 90;
    this.sunLight.shadow.camera.top = 90;
    this.sunLight.shadow.camera.bottom = -90;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(0xa5c9eb, 0x475569, 1.1);
    this.scene.add(this.hemiLight);

    // 6. Build GTA Open World
    this.world = buildGTAWorld(this.scene);

    // 7. Instantiate Particle System
    this.particleSystem = new ParticleSystem(this.scene);

    // 8. Instantiate Player Controller & Connect Particle Engine
    this.player = new PlayerController(this.camera, this.world.colliders, this.world.walkableSurfaces);
    this.player.particleSystem = this.particleSystem;
    this.scene.add(this.player.characterGroup);

    // 9. Event Listeners & Loop
    window.addEventListener('resize', this.onResize);
    this.startLoop();
  }

  public setGameMode(mode: GameMode) {
    this.gameMode = mode;
  }

  private onResize = () => {
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private startLoop() {
    const tick = () => {
      const rawDt = this.clock.getDelta();
      // Cap delta time to prevent physics explosions on backgrounding or frame drops
      const delta = Math.min(rawDt, 0.05);

      if (this.gameMode === 'playing') {
        // Run full player & vehicle physics simulation and door animation
        this.player.update(delta, this.world.vehicles, this.world.doors);
        if (this.onStatsUpdate) {
          this.onStatsUpdate({ ...this.player.stats });
        }
      } else if (this.gameMode === 'title') {
        // Atmospheric live-world cinematic camera pan over city and ocean
        this.titleCamAngle += delta * 0.15;
        const camX = 18 + Math.cos(this.titleCamAngle) * 45;
        const camZ = 75 + Math.sin(this.titleCamAngle) * 45;
        this.camera.position.set(camX, 16, camZ);
        this.camera.lookAt(18, 3, 75); // Look at Safehouse & City
      }

      // Update dynamic 3D ocean waves & swimming fish schools
      const elapsedTime = this.clock.getElapsedTime();
      this.world.updateWaves?.(elapsedTime, delta);
      this.world.updateFish?.(elapsedTime, delta);

      // Update atmospheric day/night sun arc and particle systems
      this.updateAtmosphere(delta);
      this.particleSystem.update(delta);

      // Render Scene smoothly at display refresh rate
      this.renderer.render(this.scene, this.camera);
      this.frameId = requestAnimationFrame(tick);
    };

    this.frameId = requestAnimationFrame(tick);
  }

  // Diurnal Sun Arc & Atmospheric Lighting Simulation
  private updateAtmosphere(delta: number) {
    // 24-minute game day cycle (0.0 to 1.0)
    this.timeCycle = (this.timeCycle + delta * 0.002) % 1.0;

    const sunAngle = this.timeCycle * Math.PI * 2;
    const sunDist = 180;
    const sunHeight = Math.sin(sunAngle) * 140;
    const sunX = Math.cos(sunAngle) * sunDist;
    const sunZ = Math.sin(sunAngle * 0.5) * 45;

    this.sunLight.position.set(sunX, Math.max(-25, sunHeight), sunZ);

    const sunElev = Math.max(0, sunHeight / 140);

    if (sunElev > 0.35) {
      // Crisp Coastal Los Santos Day
      this.sunLight.intensity = THREE.MathUtils.lerp(1.6, 2.3, (sunElev - 0.35) / 0.65);
      this.sunLight.color.setHex(0xfffaed);
      this.hemiLight.color.setHex(0xa5c9eb);
      this.hemiLight.groundColor.setHex(0x475569);
      this.scene.background = new THREE.Color(0x759fb8);
      if (this.scene.fog) (this.scene.fog as THREE.FogExp2).color.setHex(0x759fb8);
    } else if (sunElev > 0.02) {
      // Golden Hour Sunset / Sunrise
      const t = (sunElev - 0.02) / 0.33;
      this.sunLight.intensity = THREE.MathUtils.lerp(0.9, 1.8, t);
      this.sunLight.color.setHex(0xfb923c);
      this.hemiLight.color.setHex(0xf97316);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.scene.background = new THREE.Color(0x9a4a2b);
      if (this.scene.fog) (this.scene.fog as THREE.FogExp2).color.setHex(0x9a4a2b);
    } else {
      // Night / Twilight (Moonlight)
      this.sunLight.intensity = 0.5;
      this.sunLight.color.setHex(0x38bdf8);
      this.hemiLight.color.setHex(0x1e293b);
      this.hemiLight.groundColor.setHex(0x090d16);
      this.scene.background = new THREE.Color(0x0b1120);
      if (this.scene.fog) (this.scene.fog as THREE.FogExp2).color.setHex(0x0b1120);
    }

    // Vehicle Headlights Realism: automatically illuminate at night or twilight
    const isDark = sunElev < 0.25;
    for (let i = 0; i < this.world.vehicles.length; i++) {
      const v = this.world.vehicles[i];
      const targetIntensity = isDark ? 3.0 : (this.player.inVehicle && this.player.activeVehicle === v ? 2.5 : 0.4);
      v.headlights.forEach(hl => {
        hl.intensity = THREE.MathUtils.damp(hl.intensity, targetIntensity, 4.0, delta);
      });
    }
  }

  public dispose() {
    window.removeEventListener('resize', this.onResize);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.renderer.dispose();
  }
}
