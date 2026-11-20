/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  initialSize: number;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  rotationSpeed: number;
  type: 'smoke' | 'spark' | 'dust';
}

export class ParticleSystem {
  private maxParticles: number = 250;
  private particles: Particle[] = [];
  private geometry: THREE.BufferGeometry;
  private material: THREE.PointsMaterial;
  private points: THREE.Points;
  private positions: Float32Array;
  private colors: Float32Array;

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    // Dynamic procedural canvas texture for soft circular particle puffs
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.7)');
      grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.15)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);

    this.material = new THREE.PointsMaterial({
      size: 1.2,
      map: texture,
      transparent: true,
      vertexColors: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  // Emit tire smoke puffs during drifting, burnouts, or hard braking
  public emitTireSmoke(x: number, y: number, z: number, count: number = 2) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      this.particles.push({
        position: new THREE.Vector3(
          x + (Math.random() - 0.5) * 0.4,
          y + 0.15,
          z + (Math.random() - 0.5) * 0.4
        ),
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 0.8,
          0.6 + Math.random() * 0.8,
          (Math.random() - 0.5) * 0.8
        ),
        color: new THREE.Color(0.88 + Math.random() * 0.1, 0.88 + Math.random() * 0.1, 0.9),
        size: 0.6 + Math.random() * 0.5,
        initialSize: 0.6 + Math.random() * 0.5,
        alpha: 0.55,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.4,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 2.0,
        type: 'smoke'
      });
    }
  }

  // Emit hot spark bursts upon vehicle or barrier collision
  public emitCollisionSparks(x: number, y: number, z: number, count: number = 18) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.5 + Math.random() * 6.0;
      this.particles.push({
        position: new THREE.Vector3(
          x + (Math.random() - 0.5) * 0.3,
          y + 0.3 + Math.random() * 0.3,
          z + (Math.random() - 0.5) * 0.3
        ),
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          1.8 + Math.random() * 3.5,
          Math.sin(angle) * speed
        ),
        color: new THREE.Color(1.0, 0.65 + Math.random() * 0.3, 0.15),
        size: 0.35 + Math.random() * 0.25,
        initialSize: 0.35 + Math.random() * 0.25,
        alpha: 1.0,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
        rotation: 0,
        rotationSpeed: 0,
        type: 'spark'
      });
    }
  }

  // Emit subtle dust puffs underfoot during sprinting on trails/pavements
  public emitFootstepDust(x: number, y: number, z: number) {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push({
      position: new THREE.Vector3(x, y + 0.05, z),
      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.3,
        0.25 + Math.random() * 0.3,
        (Math.random() - 0.5) * 0.3
      ),
      color: new THREE.Color(0.72, 0.68, 0.6),
      size: 0.4,
      initialSize: 0.4,
      alpha: 0.35,
      life: 0,
      maxLife: 0.45,
      rotation: Math.random() * Math.PI,
      rotationSpeed: (Math.random() - 0.5) * 1.5,
      type: 'dust'
    });
  }

  // Emit white frothy foam wake & spray behind speedboats / superyachts
  public emitBoatWake(x: number, y: number, z: number, count: number = 3) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      this.particles.push({
        position: new THREE.Vector3(
          x + (Math.random() - 0.5) * 1.8,
          y + 0.08,
          z + (Math.random() - 0.5) * 1.8
        ),
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 1.4,
          0.3 + Math.random() * 0.5,
          (Math.random() - 0.5) * 1.4
        ),
        color: new THREE.Color(0.85, 0.95, 1.0),
        size: 0.9 + Math.random() * 0.9,
        initialSize: 0.9 + Math.random() * 0.9,
        alpha: 0.75,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.6,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 1.5,
        type: 'dust'
      });
    }
  }

  public update(delta: number) {
    const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.geometry.attributes.color as THREE.BufferAttribute;

    let activeCount = 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += delta;

      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }

      // Physics update
      p.position.addScaledVector(p.velocity, delta);

      if (p.type === 'smoke') {
        // Smoke rises and expands while slowing down
        p.velocity.x *= (1.0 - delta * 1.8);
        p.velocity.z *= (1.0 - delta * 1.8);
        p.velocity.y *= (1.0 - delta * 0.8);
        const progress = p.life / p.maxLife;
        p.size = p.initialSize * (1.0 + progress * 2.8);
        p.alpha = Math.max(0, 0.55 * (1.0 - progress));
      } else if (p.type === 'spark') {
        // Sparks drop with gravity
        p.velocity.y -= 14.0 * delta;
        const progress = p.life / p.maxLife;
        p.alpha = Math.max(0, 1.0 - progress);
      } else if (p.type === 'dust') {
        p.velocity.y *= (1.0 - delta * 2.5);
        const progress = p.life / p.maxLife;
        p.size = p.initialSize * (1.0 + progress * 1.5);
        p.alpha = Math.max(0, 0.35 * (1.0 - progress));
      }

      // Write to buffer
      this.positions[activeCount * 3] = p.position.x;
      this.positions[activeCount * 3 + 1] = p.position.y;
      this.positions[activeCount * 3 + 2] = p.position.z;

      // Color with alpha fade baked into brightness
      this.colors[activeCount * 3] = p.color.r * p.alpha;
      this.colors[activeCount * 3 + 1] = p.color.g * p.alpha;
      this.colors[activeCount * 3 + 2] = p.color.b * p.alpha;

      activeCount++;
    }

    // Zero out unused vertices
    for (let i = activeCount; i < this.maxParticles; i++) {
      this.positions[i * 3] = 0;
      this.positions[i * 3 + 1] = -999;
      this.positions[i * 3 + 2] = 0;
      this.colors[i * 3] = 0;
      this.colors[i * 3 + 1] = 0;
      this.colors[i * 3 + 2] = 0;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }
}
