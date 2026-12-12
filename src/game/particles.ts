/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

type ParticleKind = 'smoke' | 'spark' | 'dust' | 'spray' | 'exhaust';

interface PooledParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  endSize: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
  kind: ParticleKind;
}

/**
 * Zero-Allocation Pooled GPU-Efficient Particle & Tire Skid Mark Engine (Phase 1.3).
 * Uses a pre-allocated object pool with O(1) swap-back removal, dynamic quality budget scaling,
 * and skips GPU attribute uploads whenever activeCount === 0.
 */
export class ParticleSystem {
  private readonly scene: THREE.Scene;

  private readonly maxParticles = 420;
  private activeBudget = 420;
  private readonly pool: PooledParticle[];
  private activeCount = 0;
  private needsClearUpload = false;

  private points: THREE.Points;
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;

  private skidMesh: THREE.InstancedMesh;
  private readonly maxSkidMarks = 320;
  private skidCursor = 0;
  private skidDirty = false;
  private readonly dummyObj = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Pre-allocate all particle slots once (zero runtime GC pressure)
    this.pool = new Array<PooledParticle>(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool[i] = {
        x: 0,
        y: -9999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        size: 1,
        endSize: 1,
        r: 1,
        g: 1,
        b: 1,
        gravity: 0,
        drag: 1,
        kind: 'smoke',
      };
    }

    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    this.sizes = new Float32Array(this.maxParticles);
    this.alphas = new Float32Array(this.maxParticles);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;

        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (180.0 / max(1.0, -mvPosition.z)), 1.0, 96.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(vColor, soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.scene.add(this.points);

    const skidGeo = new THREE.PlaneGeometry(0.32, 0.95);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0d10,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.maxSkidMarks);
    this.skidMesh.frustumCulled = false;

    this.dummyObj.position.set(0, -100, 0);
    this.dummyObj.scale.set(0, 0, 0);
    this.dummyObj.updateMatrix();
    for (let i = 0; i < this.maxSkidMarks; i++) {
      this.skidMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidMesh);
  }

  public setBudgetScale(scale: number): void {
    this.activeBudget = Math.max(48, Math.min(this.maxParticles, Math.floor(this.maxParticles * scale)));
    if (this.activeCount > this.activeBudget) {
      this.activeCount = this.activeBudget;
      this.needsClearUpload = true;
    }
  }

  public setPixelRatio(dpr: number): void {
    const mat = this.points.material as THREE.ShaderMaterial;
    if (mat.uniforms?.uPixelRatio) {
      mat.uniforms.uPixelRatio.value = dpr;
    }
  }

  private allocSlot(): PooledParticle {
    if (this.activeCount < this.activeBudget) {
      return this.pool[this.activeCount++];
    }
    // Overwrite oldest slot cleanly with zero array shifting
    const slot = this.pool[0];
    const lastIdx = this.activeCount - 1;
    if (lastIdx > 0) {
      this.pool[0] = this.pool[lastIdx];
      this.pool[lastIdx] = slot;
    }
    return slot;
  }

  private emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    size: number,
    endSize: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
    drag: number,
    kind: ParticleKind
  ): void {
    const p = this.allocSlot();
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.maxAge = maxAge;
    p.size = size;
    p.endSize = endSize;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
    p.drag = drag;
    p.kind = kind;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public emitTireSmoke(
    x: number,
    y: number,
    z: number,
    count = 2,
    driftVx = 0,
    driftVz = 0,
    intensity = 1.0
  ): void {
    const capped = Math.max(1, Math.min(3, Math.ceil(count * (this.activeBudget / this.maxParticles))));
    for (let i = 0; i < capped; i++) {
      const tint = 0.72 + Math.random() * 0.16;
      this.emit(
        x + (Math.random() - 0.5) * 0.45,
        y + 0.12 + Math.random() * 0.12,
        z + (Math.random() - 0.5) * 0.45,
        driftVx * 0.25 + (Math.random() - 0.5) * 2.2,
        0.9 + Math.random() * 1.4,
        driftVz * 0.25 + (Math.random() - 0.5) * 2.2,
        0.55 + Math.random() * 0.45,
        1.1,
        3.6 + intensity * 1.2,
        tint,
        tint,
        tint,
        -0.4,
        2.1,
        'smoke'
      );
    }
  }

  public emitExhaustFlame(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    isBoosting = false
  ): void {
    this.emit(
      x + (Math.random() - 0.5) * 0.1,
      y + (Math.random() - 0.5) * 0.08,
      z + (Math.random() - 0.5) * 0.1,
      dirX * (4.5 + Math.random() * 3.0) + (Math.random() - 0.5) * 0.8,
      0.3 + Math.random() * 0.6,
      dirZ * (4.5 + Math.random() * 3.0) + (Math.random() - 0.5) * 0.8,
      0.16 + Math.random() * 0.12,
      isBoosting ? 1.25 : 1.0,
      0.25,
      isBoosting ? 0.35 : 1.0,
      isBoosting ? 0.72 : 0.42 + Math.random() * 0.35,
      isBoosting ? 1.0 : 0.1,
      0,
      4.5,
      'exhaust'
    );
  }

  public emitCollisionSparks(x: number, y: number, z: number, count = 12): void {
    const capped = Math.min(count, Math.max(2, Math.floor((count * this.activeBudget) / this.maxParticles)));
    for (let i = 0; i < capped; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3.0 + Math.random() * 7.5;
      this.emit(
        x,
        y + 0.15,
        z,
        Math.cos(ang) * spd,
        2.2 + Math.random() * 5.0,
        Math.sin(ang) * spd,
        0.35 + Math.random() * 0.35,
        0.7,
        0.15,
        1.0,
        0.72 + Math.random() * 0.25,
        0.2,
        18.0,
        1.4,
        'spark'
      );
    }
  }

  public emitFootstepDust(x: number, y: number, z: number, speedScale = 1.0): void {
    this.emit(
      x + (Math.random() - 0.5) * 0.5,
      y + 0.1,
      z + (Math.random() - 0.5) * 0.5,
      (Math.random() - 0.5) * 1.8 * speedScale,
      0.6 + Math.random() * 0.9,
      (Math.random() - 0.5) * 1.8 * speedScale,
      0.45 + Math.random() * 0.35,
      0.95,
      2.6,
      0.68,
      0.6,
      0.48,
      0.5,
      2.4,
      'dust'
    );
  }

  public emitWaterSplash(x: number, y: number, z: number, count = 6, spreadScale = 1.0): void {
    const capped = Math.min(count, Math.max(1, Math.ceil((count * this.activeBudget) / this.maxParticles)));
    for (let i = 0; i < capped; i++) {
      this.emit(
        x + (Math.random() - 0.5) * 0.8 * spreadScale,
        y + 0.12,
        z + (Math.random() - 0.5) * 0.8 * spreadScale,
        (Math.random() - 0.5) * 3.8 * spreadScale,
        1.6 + Math.random() * 2.5 * spreadScale,
        (Math.random() - 0.5) * 3.8 * spreadScale,
        0.45 + Math.random() * 0.32,
        0.85,
        2.3,
        0.82,
        0.95,
        1.0,
        8.5,
        1.6,
        'spray'
      );
    }
  }

  public emitUnderwaterBubbles(x: number, y: number, z: number, count = 4): void {
    const capped = Math.min(count, Math.max(1, Math.ceil((count * this.activeBudget) / this.maxParticles)));
    for (let i = 0; i < capped; i++) {
      this.emit(
        x + (Math.random() - 0.5) * 0.5,
        y + (Math.random() - 0.5) * 0.3,
        z + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.5) * 0.6,
        1.1 + Math.random() * 1.2,
        (Math.random() - 0.5) * 0.6,
        0.7 + Math.random() * 0.45,
        0.42,
        0.78,
        0.72,
        0.94,
        1.0,
        -0.8,
        1.2,
        'spray'
      );
    }
  }

  public emitBoatWake(x: number, y: number, z: number, count = 3): void {
    this.emitWaterSplash(x, y, z, count, 1.25);
  }

  public emitSkidMark(
    x: number,
    y: number,
    z: number,
    heading: number,
    lengthScale = 1.0,
    widthScale = 0.28,
    pitch = 0,
    roll = 0
  ): void {
    this.dummyObj.position.set(x, y + 0.035, z);
    this.dummyObj.rotation.set(pitch, heading, roll, 'YXZ');
    this.dummyObj.scale.set(widthScale / 0.32, 1, Math.max(0.5, lengthScale));
    this.dummyObj.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidCursor, this.dummyObj.matrix);
    this.skidCursor = (this.skidCursor + 1) % this.maxSkidMarks;
    this.skidDirty = true;
  }

  public update(delta: number): void {
    if (this.skidDirty) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
      this.skidDirty = false;
    }

    if (this.activeCount === 0 && !this.needsClearUpload) {
      return;
    }

    let i = 0;
    while (i < this.activeCount) {
      const p = this.pool[i];
      p.age += delta;
      if (p.age >= p.maxAge) {
        // O(1) swap-back removal (zero array shifting)
        this.activeCount--;
        if (i < this.activeCount) {
          this.pool[i] = this.pool[this.activeCount];
          this.pool[this.activeCount] = p;
        }
        continue;
      }

      const damp = Math.exp(-p.drag * delta);
      p.vx *= damp;
      p.vz *= damp;
      p.vy = p.vy * damp - p.gravity * delta;

      p.x += p.vx * delta;
      p.y += p.vy * delta;
      p.z += p.vz * delta;

      const t = p.age / p.maxAge;
      const i3 = i * 3;
      this.positions[i3] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;

      this.colors[i3] = p.r;
      this.colors[i3 + 1] = p.g;
      this.colors[i3 + 2] = p.b;

      this.sizes[i] = p.size + (p.endSize - p.size) * t;
      const fadeIn = Math.min(1, t * 5);
      const fadeOut = 1 - t;
      const baseAlpha = p.kind === 'smoke' ? 0.42 : p.kind === 'dust' ? 0.35 : 0.85;
      this.alphas[i] = fadeIn * fadeOut * baseAlpha;
      i++;
    }

    // Clear trailing slot visibility only for inactive entries
    for (let j = this.activeCount; j < this.maxParticles; j++) {
      this.alphas[j] = 0;
      this.sizes[j] = 0;
    }

    const geo = this.points.geometry;
    geo.setDrawRange(0, this.activeCount);
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    this.needsClearUpload = this.activeCount > 0;
  }

  public dispose(): void {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();

    this.scene.remove(this.skidMesh);
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
  }
}
