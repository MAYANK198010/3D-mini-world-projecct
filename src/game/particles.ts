/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

type ParticleType = 'smoke' | 'spark' | 'dust' | 'flame' | 'bubble';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  size: number;
  initialSize: number;
  alpha: number;
  maxAlpha: number;
  life: number;
  maxLife: number;
  type: ParticleType;
}

const _skidDummy = new THREE.Object3D();

export class ParticleSystem {
  private maxParticles: number = 420;
  private particles: Particle[] = [];
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private points: THREE.Points;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;

  // Persistent GPU-Instanced Asphalt Tire Skid Marks (Ring Buffer — 1 draw call, zero GC)
  private readonly maxSkidMarks: number = 360;
  private skidMesh: THREE.InstancedMesh;
  private skidCursor: number = 0;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    this.sizes = new Float32Array(this.maxParticles);
    this.alphas = new Float32Array(this.maxParticles);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    // Soft radial smoke/flame puff ShaderMaterial with true per-particle size & smooth alpha falloff
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp((aSize * 290.0) / dist, 1.0, 96.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;
          float soft = pow(1.0 - smoothstep(0.05, 0.5, d), 1.45);
          gl_FragColor = vec4(vColor, soft * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);

    // Build GPU-Instanced Rubber Skid Mark Ring Buffer
    const skidGeo = new THREE.PlaneGeometry(1, 1);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0d12,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.maxSkidMarks);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 1;

    // Hide all skid instances initially underground
    _skidDummy.position.set(0, -999, 0);
    _skidDummy.scale.set(0.001, 0.001, 0.001);
    _skidDummy.updateMatrix();
    for (let i = 0; i < this.maxSkidMarks; i++) {
      this.skidMesh.setMatrixAt(i, _skidDummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.skidMesh);
  }

  private pushParticle(p: Particle) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  // Stamp a dark rubber tire skid mark directly onto the asphalt/terrain along the vehicle's travel path
  public emitSkidMark(
    x: number,
    y: number,
    z: number,
    yaw: number,
    length: number = 0.85,
    width: number = 0.28,
    terrainPitch: number = 0,
    terrainRoll: number = 0
  ) {
    _skidDummy.position.set(x, y + 0.035, z);
    _skidDummy.rotation.order = 'YXZ';
    _skidDummy.rotation.set(terrainPitch, yaw, terrainRoll);
    _skidDummy.scale.set(width, 1, Math.max(0.35, length));
    _skidDummy.updateMatrix();

    this.skidMesh.setMatrixAt(this.skidCursor, _skidDummy.matrix);
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = (this.skidCursor + 1) % this.maxSkidMarks;
  }

  // Emit voluminous billowing tire smoke during drifting, burnouts, or hard braking
  public emitTireSmoke(
    x: number,
    y: number,
    z: number,
    count: number = 2,
    driftVx: number = 0,
    driftVz: number = 0,
    intensity: number = 1.0
  ) {
    for (let i = 0; i < count; i++) {
      const shade = 0.86 + Math.random() * 0.13;
      const startSize = (0.58 + Math.random() * 0.45) * (0.75 + intensity * 0.45);
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.32,
        y: y + 0.12 + Math.random() * 0.12,
        z: z + (Math.random() - 0.5) * 0.32,
        vx: driftVx + (Math.random() - 0.5) * 1.4,
        vy: 0.55 + Math.random() * 0.95 + intensity * 0.35,
        vz: driftVz + (Math.random() - 0.5) * 1.4,
        r: shade,
        g: shade,
        b: Math.min(1, shade + 0.03),
        size: startSize,
        initialSize: startSize,
        alpha: 0.58 * Math.min(1.2, intensity),
        maxAlpha: 0.58 * Math.min(1.2, intensity),
        life: 0,
        maxLife: 0.95 + Math.random() * 0.55,
        type: 'smoke',
      });
    }
  }

  // Emit blue-amber turbo/superbike exhaust backfire flames on gear shifts, boost, or drift exit
  public emitExhaustFlame(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    isBlueNitro: boolean = false
  ) {
    for (let i = 0; i < 4; i++) {
      const speed = 3.2 + Math.random() * 3.5;
      const coreBlue = isBlueNitro || i % 2 === 0;
      const startSize = 0.32 + Math.random() * 0.24;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.1,
        y: y + (Math.random() - 0.5) * 0.08,
        z: z + (Math.random() - 0.5) * 0.1,
        vx: dirX * speed + (Math.random() - 0.5) * 0.8,
        vy: 0.25 + Math.random() * 0.5,
        vz: dirZ * speed + (Math.random() - 0.5) * 0.8,
        r: coreBlue ? 0.35 : 1.0,
        g: coreBlue ? 0.72 : 0.58 + Math.random() * 0.25,
        b: coreBlue ? 1.0 : 0.12,
        size: startSize,
        initialSize: startSize,
        alpha: 0.95,
        maxAlpha: 0.95,
        life: 0,
        maxLife: 0.14 + Math.random() * 0.1,
        type: 'flame',
      });
    }
  }

  // Emit hot spark bursts upon vehicle collision or intense high-speed drift friction
  public emitCollisionSparks(x: number, y: number, z: number, count: number = 18) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.5 + Math.random() * 6.0;
      const startSize = 0.24 + Math.random() * 0.2;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.28,
        y: y + 0.18 + Math.random() * 0.24,
        z: z + (Math.random() - 0.5) * 0.28,
        vx: Math.cos(angle) * speed,
        vy: 1.6 + Math.random() * 3.2,
        vz: Math.sin(angle) * speed,
        r: 1.0,
        g: 0.68 + Math.random() * 0.28,
        b: 0.18,
        size: startSize,
        initialSize: startSize,
        alpha: 1.0,
        maxAlpha: 1.0,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.26,
        type: 'spark',
      });
    }
  }

  // Emit subtle dust puffs underfoot during sprinting on trails/pavements
  public emitFootstepDust(x: number, y: number, z: number) {
    this.pushParticle({
      x,
      y: y + 0.05,
      z,
      vx: (Math.random() - 0.5) * 0.3,
      vy: 0.25 + Math.random() * 0.3,
      vz: (Math.random() - 0.5) * 0.3,
      r: 0.72,
      g: 0.68,
      b: 0.6,
      size: 0.42,
      initialSize: 0.42,
      alpha: 0.35,
      maxAlpha: 0.35,
      life: 0,
      maxLife: 0.45,
      type: 'dust',
    });
  }

  // Emit white frothy foam wake & spray behind speedboats / superyachts
  public emitBoatWake(x: number, y: number, z: number, count: number = 3) {
    for (let i = 0; i < count; i++) {
      const startSize = 0.9 + Math.random() * 0.9;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 1.8,
        y: y + 0.08,
        z: z + (Math.random() - 0.5) * 1.8,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 0.3 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 1.4,
        r: 0.85,
        g: 0.95,
        b: 1.0,
        size: startSize,
        initialSize: startSize,
        alpha: 0.72,
        maxAlpha: 0.72,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.6,
        type: 'dust',
      });
    }
  }

  // Emit crisp sea splash spray & surface foam droplets for swimming strokes & dive entries
  public emitWaterSplash(x: number, y: number, z: number, count: number = 4, intensity: number = 1.0) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.6 + Math.random() * 1.4) * intensity;
      const startSize = (0.28 + Math.random() * 0.32) * (0.7 + intensity * 0.35);
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.45,
        y: y + 0.05,
        z: z + (Math.random() - 0.5) * 0.45,
        vx: Math.cos(angle) * horiz,
        vy: (1.1 + Math.random() * 1.6) * intensity,
        vz: Math.sin(angle) * horiz,
        r: 0.86,
        g: 0.97,
        b: 1.0,
        size: startSize,
        initialSize: startSize,
        alpha: 0.78,
        maxAlpha: 0.78,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.32,
        type: 'spark',
      });
    }
  }

  // Emit shimmering rising air bubbles while diving & swimming underwater
  public emitUnderwaterBubbles(x: number, y: number, z: number, count: number = 3) {
    for (let i = 0; i < count; i++) {
      const startSize = 0.14 + Math.random() * 0.18;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 0.38,
        y: y + (Math.random() - 0.5) * 0.22,
        z: z + (Math.random() - 0.5) * 0.38,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.95 + Math.random() * 0.85,
        vz: (Math.random() - 0.5) * 0.35,
        r: 0.72,
        g: 0.95,
        b: 1.0,
        size: startSize,
        initialSize: startSize,
        alpha: 0.68,
        maxAlpha: 0.68,
        life: 0,
        maxLife: 1.2 + Math.random() * 0.9,
        type: 'bubble',
      });
    }
  }

  public update(delta: number) {
    const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.geometry.attributes.aColor as THREE.BufferAttribute;
    const sizeAttr = this.geometry.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = this.geometry.attributes.aAlpha as THREE.BufferAttribute;

    let activeCount = 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += delta;

      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;

      const progress = p.life / p.maxLife;

      if (p.type === 'smoke') {
        // Voluminous billowing tire smoke expands dramatically and rises softly
        const drag = Math.max(0, 1.0 - delta * 2.1);
        p.vx *= drag;
        p.vz *= drag;
        p.vy *= Math.max(0, 1.0 - delta * 0.65);
        p.size = p.initialSize * (1.0 + progress * 3.4);
        // Smooth fade-in then long billowing fade-out
        const fadeIn = Math.min(1, progress * 7.0);
        p.alpha = p.maxAlpha * fadeIn * (1.0 - progress * progress);
      } else if (p.type === 'flame') {
        p.vx *= Math.max(0, 1.0 - delta * 4.5);
        p.vz *= Math.max(0, 1.0 - delta * 4.5);
        p.size = p.initialSize * (1.0 + progress * 0.9);
        p.alpha = p.maxAlpha * (1.0 - progress);
      } else if (p.type === 'spark') {
        p.vy -= 14.0 * delta;
        p.size = p.initialSize * (1.0 - progress * 0.55);
        p.alpha = p.maxAlpha * (1.0 - progress);
      } else if (p.type === 'bubble') {
        // Rising buoyant underwater air bubbles gently wobble as they ascend toward the surface
        p.vx += Math.sin(p.life * 9.0 + p.z) * 0.4 * delta;
        p.vz += Math.cos(p.life * 8.5 + p.x) * 0.4 * delta;
        p.size = p.initialSize * (1.0 + progress * 0.55);
        p.alpha = p.maxAlpha * (1.0 - progress * progress);
      } else {
        p.vy *= Math.max(0, 1.0 - delta * 2.5);
        p.size = p.initialSize * (1.0 + progress * 1.6);
        p.alpha = p.maxAlpha * (1.0 - progress);
      }

      this.positions[activeCount * 3] = p.x;
      this.positions[activeCount * 3 + 1] = p.y;
      this.positions[activeCount * 3 + 2] = p.z;

      this.colors[activeCount * 3] = p.r;
      this.colors[activeCount * 3 + 1] = p.g;
      this.colors[activeCount * 3 + 2] = p.b;

      this.sizes[activeCount] = p.size;
      this.alphas[activeCount] = Math.max(0, p.alpha);

      activeCount++;
    }

    for (let i = activeCount; i < this.maxParticles; i++) {
      this.positions[i * 3] = 0;
      this.positions[i * 3 + 1] = -999;
      this.positions[i * 3 + 2] = 0;
      this.sizes[i] = 0;
      this.alphas[i] = 0;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  public dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
  }
}
