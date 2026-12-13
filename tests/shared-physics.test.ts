/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { AABB3, SpatialColliderGrid } from '../src/shared/spatialGrid';
import {
  clampToCoastalBarrier,
  getDistanceOutsideCoast,
  getTerrainElevation,
  getWaveHeight,
  SHARU_ISLAND,
  SAPU_ISLAND,
} from '../src/shared/terrainMath';
import {
  cloneSimState,
  createInitialSimState,
  isWithinAuthoritativeEnvelope,
  stepEntityPhysics,
} from '../src/shared/physicsStep';
import { InputFlag, SIM_FIXED_DT } from '../src/shared/protocol';
import { buildServerStaticColliders, getSafeSpawnPoint } from '../src/shared/worldColliders';

function bruteForceResolve(
  newX: number,
  newZ: number,
  feetY: number,
  headY: number,
  radius: number,
  colliders: AABB3[]
): { x: number; z: number; collided: boolean } {
  let resolvedX = newX;
  let resolvedZ = newZ;
  let collided = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) {
      if (feetY + 0.18 >= box.max.y || headY <= box.min.y) continue;
      const minX = box.min.x - radius;
      const maxX = box.max.x + radius;
      const minZ = box.min.z - radius;
      const maxZ = box.max.z + radius;
      if (resolvedX >= minX && resolvedX <= maxX && resolvedZ >= minZ && resolvedZ <= maxZ) {
        collided = true;
        const pushLeft = Math.abs(resolvedX - minX);
        const pushRight = Math.abs(maxX - resolvedX);
        const pushTop = Math.abs(resolvedZ - minZ);
        const pushBottom = Math.abs(maxZ - resolvedZ);
        const minPush = Math.min(pushLeft, pushRight, pushTop, pushBottom);
        if (minPush === pushLeft) resolvedX = minX;
        else if (minPush === pushRight) resolvedX = maxX;
        else if (minPush === pushTop) resolvedZ = minZ;
        else resolvedZ = maxZ;
      }
    }
  }
  return { x: resolvedX, z: resolvedZ, collided };
}

test('SpatialColliderGrid matches brute-force AABB3 resolution identically', () => {
  const colliders = buildServerStaticColliders();
  const grid = new SpatialColliderGrid<AABB3>(colliders);

  const probePoints: Array<[number, number, number]> = [
    [14, 60, 3.25],
    [-40, -100, 0.2],
    [-31.2, -100, 0.2],
    [20, 80, 3.25],
    [82, 122, 0.2],
    [118, -136, 0.2],
    [400, 200, 0.2],
  ];

  const out = { x: 0, z: 0, collided: false, normalX: 0, normalZ: 0 };
  for (const [px, pz, py] of probePoints) {
    const expected = bruteForceResolve(px, pz, py, py + 1.85, 0.55, colliders);
    grid.resolveSolid(px, pz, py, py + 1.85, 0.55, out);
    assert.equal(out.collided, expected.collided, `collided mismatch at (${px},${pz})`);
    assert.ok(Math.abs(out.x - expected.x) < 1e-4, `x mismatch at (${px},${pz})`);
    assert.ok(Math.abs(out.z - expected.z) < 1e-4, `z mismatch at (${px},${pz})`);
  }
});

test('Shared 30 Hz physics produces identical trajectory across 30/60/120 FPS render loops', () => {
  const grid = new SpatialColliderGrid<AABB3>(buildServerStaticColliders());
  const spawn = getSafeSpawnPoint(0);

  function simulateUnderRenderFps(renderFps: number, totalSec: number) {
    const state = createInitialSimState(spawn.x, spawn.z, 0);
    const frameDt = 1 / renderFps;
    let accum = 0;
    let simTime = 0;
    let seq = 0;
    const totalFrames = Math.round(totalSec * renderFps);

    for (let f = 0; f < totalFrames; f++) {
      accum += frameDt;
      while (accum >= SIM_FIXED_DT - 1e-9) {
        seq++;
        stepEntityPhysics(
          state,
          { seq, clientTick: seq, moveX: 0.35, moveZ: 1, yaw: 0.25, flags: InputFlag.SPRINT },
          simTime,
          grid,
          SIM_FIXED_DT
        );
        simTime += SIM_FIXED_DT;
        accum -= SIM_FIXED_DT;
      }
    }
    return state;
  }

  const s30 = simulateUnderRenderFps(30, 3.0);
  const s60 = simulateUnderRenderFps(60, 3.0);
  const s120 = simulateUnderRenderFps(120, 3.0);

  assert.ok(Math.abs(s30.x - s60.x) < 1e-6);
  assert.ok(Math.abs(s30.z - s60.z) < 1e-6);
  assert.ok(Math.abs(s30.x - s120.x) < 1e-6);
  assert.ok(Math.abs(s30.z - s120.z) < 1e-6);
  assert.ok(Math.hypot(s30.x - spawn.x, s30.z - spawn.z) > 15, 'player should actually travel');
});

test('Vehicle 2x substeps stay bounded and respect coastal perimeter', () => {
  const grid = new SpatialColliderGrid<AABB3>(buildServerStaticColliders());
  const car = createInitialSimState(0, 18, 0);
  car.vehicleType = 'car';

  for (let i = 0; i < 90; i++) {
    stepEntityPhysics(
      car,
      { seq: i + 1, clientTick: i + 1, moveX: 0.1, moveZ: 1, yaw: 0, flags: InputFlag.SPRINT },
      i * SIM_FIXED_DT,
      grid,
      SIM_FIXED_DT
    );
  }
  assert.ok(car.speed > 10 && car.speed <= 120, `unexpected car speed ${car.speed}`);

  const clamped = clampToCoastalBarrier(-5000, -5000);
  assert.equal(clamped.hitBoundary, true);
  assert.ok(getDistanceOutsideCoast(clamped.x, clamped.z) <= 100.1);
  assert.ok(getDistanceOutsideCoast(-200, 0) > 0);
  assert.ok(Number.isFinite(getTerrainElevation(14, 60)));
  assert.ok(Number.isFinite(getWaveHeight(14, 60, 1.5)));
});

test('Authoritative anti-cheat envelope rejects teleport/speed hacks', () => {
  const prev = createInitialSimState(0, 0, 0);
  const validNext = cloneSimState(prev);
  validNext.x += 0.35;
  validNext.z += 0.35;
  assert.equal(isWithinAuthoritativeEnvelope(prev, validNext, 0.033), true);

  const teleportNext = cloneSimState(prev);
  teleportNext.x += 50;
  assert.equal(isWithinAuthoritativeEnvelope(prev, teleportNext, 0.033), false);

  const prevCar = createInitialSimState(0, 0, 0);
  prevCar.vehicleType = 'car';
  const validCar = cloneSimState(prevCar);
  validCar.x += 2.2;
  assert.equal(isWithinAuthoritativeEnvelope(prevCar, validCar, 0.033), true);

  const hackCar = cloneSimState(prevCar);
  hackCar.x += 99;
  assert.equal(isWithinAuthoritativeEnvelope(prevCar, hackCar, 0.033), false);
});

test('On-foot forward and strafe directions match Three.js right-handed camera yaw convention', () => {
  const grid = new SpatialColliderGrid<AABB3>(buildServerStaticColliders());

  // Camera behind player at camYaw = 0 -> input.yaw = Math.PI (facing -Z)
  const fwd = createInitialSimState(0, 0, Math.PI);
  for (let i = 1; i <= 15; i++) {
    stepEntityPhysics(
      fwd,
      { seq: i, clientTick: i, moveX: 0, moveZ: 1, yaw: Math.PI, flags: 0 },
      i * SIM_FIXED_DT,
      grid,
      SIM_FIXED_DT
    );
  }
  assert.ok(fwd.z < -1.0, `Expected forward (W) at yaw=PI to move toward -Z, got z=${fwd.z}`);
  assert.ok(Math.abs(fwd.x) < 0.05, `Expected pure forward movement with ~0 X drift, got x=${fwd.x}`);

  // Strafe right (D, moveX = +1) when facing -Z (yaw = Math.PI) MUST move toward +X
  const right = createInitialSimState(0, 0, Math.PI);
  for (let i = 1; i <= 15; i++) {
    stepEntityPhysics(
      right,
      { seq: i, clientTick: i, moveX: 1, moveZ: 0, yaw: Math.PI, flags: 0 },
      i * SIM_FIXED_DT,
      grid,
      SIM_FIXED_DT
    );
  }
  assert.ok(right.x > 1.0, `Expected strafe right (D) at yaw=PI to move toward +X, got x=${right.x}`);
  assert.ok(Math.abs(right.z) < 0.05, `Expected pure right strafe with ~0 Z drift, got z=${right.z}`);
});

test('Sharu and Sapu billionaire islands are separate dry islands with Sharu larger and richer', () => {
  assert.ok(SHARU_ISLAND.radius > SAPU_ISLAND.radius, 'Sharu island must be larger than Sapu island');
  assert.ok(SHARU_ISLAND.plateauY > SAPU_ISLAND.plateauY, 'Sharu island plateau should stand grander');

  // Centers are dry land at their exact estate plateau heights
  assert.equal(getDistanceOutsideCoast(SHARU_ISLAND.x, SHARU_ISLAND.z), 0);
  assert.equal(getDistanceOutsideCoast(SAPU_ISLAND.x, SAPU_ISLAND.z), 0);
  assert.equal(getTerrainElevation(SHARU_ISLAND.x, SHARU_ISLAND.z), SHARU_ISLAND.plateauY);
  assert.equal(getTerrainElevation(SAPU_ISLAND.x, SAPU_ISLAND.z), SAPU_ISLAND.plateauY);

  // Open sea channel separates Sharu's island from Sapu's island & mainland
  const midX = (SHARU_ISLAND.x + SAPU_ISLAND.x) * 0.5;
  const midZ = (SHARU_ISLAND.z + SAPU_ISLAND.z) * 0.5;
  assert.ok(getDistanceOutsideCoast(midX, midZ) > 30, 'Islands must be separated by open ocean');
  assert.equal(clampToCoastalBarrier(midX, midZ).hitBoundary, false, 'Sea channel between islands must be navigable');
});
