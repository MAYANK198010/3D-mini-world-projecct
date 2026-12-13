/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { InputCommand, InputFlag, SIM_FIXED_DT, VEHICLE_PHYSICS_SUBSTEPS } from './protocol';
import { AABB3, SpatialColliderGrid } from './spatialGrid';
import { clampToCoastalBarrier, getTerrainElevation, getWaveHeight } from './terrainMath';

export type SharedVehicleType = 'none' | 'car' | 'rover' | 'bike' | 'atv' | 'boat' | 'helicopter';
export type SharedSwimState = 'none' | 'float' | 'swim' | 'dive';
export type SharedPoseMode =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'float'
  | 'swim'
  | 'dive'
  | 'drive'
  | 'passenger'
  | 'sit'
  | 'rest'
  | 'action_strike'
  | 'action_guard'
  | 'inactive';

export interface SimEntityState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number;
  grounded: boolean;
  swimState: SharedSwimState;
  oxygen: number;
  poseMode: SharedPoseMode;
  vehicleType: SharedVehicleType;
  vehicleId: string;
  steerAngle: number;
  rotorRpm: number;
}

export interface VehicleKinematicsSpec {
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  brakeDecel: number;
  drag: number;
  turnSpeed: number;
  radius: number;
}

export const VEHICLE_SPECS: Record<Exclude<SharedVehicleType, 'none'>, VehicleKinematicsSpec> = {
  car: { maxSpeed: 98, reverseSpeed: 22, accel: 38, brakeDecel: 48, drag: 0.45, turnSpeed: 2.4, radius: 1.85 },
  bike: { maxSpeed: 88, reverseSpeed: 10, accel: 42, brakeDecel: 46, drag: 0.5, turnSpeed: 2.9, radius: 0.95 },
  atv: { maxSpeed: 54, reverseSpeed: 14, accel: 30, brakeDecel: 38, drag: 0.75, turnSpeed: 2.8, radius: 1.15 },
  rover: { maxSpeed: 58, reverseSpeed: 15, accel: 30, brakeDecel: 36, drag: 0.7, turnSpeed: 3.0, radius: 1.2 },
  boat: { maxSpeed: 36, reverseSpeed: 12, accel: 16, brakeDecel: 18, drag: 0.9, turnSpeed: 1.6, radius: 3.1 },
  helicopter: { maxSpeed: 48, reverseSpeed: 20, accel: 22, brakeDecel: 20, drag: 0.85, turnSpeed: 1.9, radius: 2.6 },
};

const PLAYER_WALK_SPEED = 6.6;
const PLAYER_SPRINT_SPEED = 14.0;
const PLAYER_SWIM_SPEED = 4.7;
const PLAYER_FAST_SWIM_SPEED = 8.2;
const PLAYER_GRAVITY = 22.0;
const PLAYER_JUMP_VELOCITY = 7.5;
const PLAYER_RADIUS = 0.55;

export function createInitialSimState(x = 0, z = 18, yaw = 0): SimEntityState {
  const groundY = Math.max(0.2, getTerrainElevation(x, z));
  return {
    x,
    y: groundY,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    speed: 0,
    grounded: true,
    swimState: 'none',
    oxygen: 100,
    poseMode: 'idle',
    vehicleType: 'none',
    vehicleId: '',
    steerAngle: 0,
    rotorRpm: 0,
  };
}

export function cloneSimState(s: SimEntityState): SimEntityState {
  return { ...s };
}

/**
 * Deterministic Fixed-Timestep Simulation Step (30 Hz base, 2x substeps for vehicles).
 * Runs identically on Single-Player, Client Prediction, and Headless Node.js Server.
 * Physics outcomes are 100% independent of rendering FPS.
 */
export function stepEntityPhysics(
  state: SimEntityState,
  input: InputCommand,
  simTimeSec: number,
  colliderGrid: SpatialColliderGrid<AABB3>,
  dt = SIM_FIXED_DT
): SimEntityState {
  if (state.vehicleType !== 'none') {
    const subDt = dt / VEHICLE_PHYSICS_SUBSTEPS;
    for (let s = 0; s < VEHICLE_PHYSICS_SUBSTEPS; s++) {
      stepVehicleSubstep(state, input, simTimeSec + s * subDt, colliderGrid, subDt);
    }
    return state;
  }

  return stepOnFoot(state, input, simTimeSec, colliderGrid, dt);
}

function stepOnFoot(
  state: SimEntityState,
  input: InputCommand,
  simTimeSec: number,
  colliderGrid: SpatialColliderGrid<AABB3>,
  dt: number
): SimEntityState {
  const terrainY = getTerrainElevation(state.x, state.z);
  const waterY = getWaveHeight(state.x, state.z, simTimeSec) - 0.15;
  const waterDepth = waterY - terrainY;
  const inDeepWater = waterDepth > 1.05 && state.y <= waterY - 0.45;

  const isSprint = (input.flags & InputFlag.SPRINT) !== 0;
  const isJump = (input.flags & InputFlag.JUMP) !== 0;
  const isDive = (input.flags & InputFlag.DIVE) !== 0;

  // Input direction relative to yaw (forward = -sin(yaw), -cos(yaw) matching Three.js camera yaw)
  let inLen = Math.hypot(input.moveX, input.moveZ);
  let mx = input.moveX;
  let mz = input.moveZ;
  if (inLen > 1) {
    mx /= inLen;
    mz /= inLen;
    inLen = 1;
  }

  const sinY = Math.sin(input.yaw);
  const cosY = Math.cos(input.yaw);
  // Three.js right-handed (+Y up): forward = (sinY, cosY), right = forward x up = (-cosY, sinY)
  const dirX = -mx * cosY + mz * sinY;
  const dirZ = mx * sinY + mz * cosY;

  if (inDeepWater) {
    const maxSpeed = isSprint ? PLAYER_FAST_SWIM_SPEED : PLAYER_SWIM_SPEED;
    const targetVx = dirX * maxSpeed;
    const targetVz = dirZ * maxSpeed;
    const blend = Math.min(1, dt * 8);
    state.vx += (targetVx - state.vx) * blend;
    state.vz += (targetVz - state.vz) * blend;

    const surfaceTargetY = waterY - 1.05;
    if (isDive) {
      state.vy = -2.8;
      state.swimState = 'dive';
    } else if (isJump) {
      state.vy = 3.2;
      state.swimState = inLen > 0.1 ? 'swim' : 'float';
    } else if (state.y < surfaceTargetY - 0.35) {
      state.vy += (0 - state.vy) * Math.min(1, dt * 4);
      state.swimState = 'dive';
    } else {
      state.vy = (surfaceTargetY - state.y) * 5.0;
      state.swimState = inLen > 0.1 ? 'swim' : 'float';
    }

    state.y += state.vy * dt;
    const minSeabedY = terrainY + 0.35;
    if (state.y < minSeabedY) {
      state.y = minSeabedY;
      state.vy = 0;
    }
    if (state.y > surfaceTargetY + 0.25 && !isJump) {
      state.y = surfaceTargetY + 0.25;
    }

    const underwater = state.y < surfaceTargetY - 0.5;
    state.oxygen = underwater
      ? Math.max(0, state.oxygen - dt * 6.5)
      : Math.min(100, state.oxygen + dt * 24.0);
    state.grounded = false;
  } else {
    state.swimState = 'none';
    state.oxygen = Math.min(100, state.oxygen + dt * 25.0);

    const maxSpeed = isSprint ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED;
    const targetVx = dirX * maxSpeed;
    const targetVz = dirZ * maxSpeed;
    const accelRate = state.grounded ? 14.0 : 4.5;
    const blend = Math.min(1, dt * accelRate);
    state.vx += (targetVx - state.vx) * blend;
    state.vz += (targetVz - state.vz) * blend;

    if (state.grounded && isJump) {
      state.vy = PLAYER_JUMP_VELOCITY;
      state.grounded = false;
    }

    state.vy -= PLAYER_GRAVITY * dt;
    state.y += state.vy * dt;
  }

  const nextX = state.x + state.vx * dt;
  const nextZ = state.z + state.vz * dt;
  const resolved = colliderGrid.resolveSolid(nextX, nextZ, state.y, state.y + 1.85, PLAYER_RADIUS);

  const clamped = clampToCoastalBarrier(resolved.x, resolved.z);
  state.x = clamped.x;
  state.z = clamped.z;
  if (resolved.collided) {
    if (resolved.normalX !== 0) state.vx = 0;
    if (resolved.normalZ !== 0) state.vz = 0;
  }

  if (!inDeepWater) {
    const newTerrainY = getTerrainElevation(state.x, state.z);
    if (state.y <= newTerrainY) {
      state.y = newTerrainY;
      state.vy = 0;
      state.grounded = true;
    } else if (state.y - newTerrainY < 0.15 && state.vy <= 0) {
      state.y = newTerrainY;
      state.vy = 0;
      state.grounded = true;
    } else {
      state.grounded = false;
    }
  }

  state.speed = Math.hypot(state.vx, state.vz);
  if (state.speed > 0.25) {
    state.yaw = Math.atan2(state.vx, state.vz);
  } else {
    state.yaw = input.yaw;
  }

  if (state.swimState === 'dive') state.poseMode = 'dive';
  else if (state.swimState === 'swim') state.poseMode = 'swim';
  else if (state.swimState === 'float') state.poseMode = 'float';
  else if (!state.grounded) state.poseMode = 'jump';
  else if (state.speed > 8.5) state.poseMode = 'run';
  else if (state.speed > 0.25) state.poseMode = 'walk';
  else state.poseMode = 'idle';

  return state;
}

function stepVehicleSubstep(
  state: SimEntityState,
  input: InputCommand,
  simTimeSec: number,
  colliderGrid: SpatialColliderGrid<AABB3>,
  dt: number
): void {
  const vType = state.vehicleType;
  if (vType === 'none') return;
  const spec = VEHICLE_SPECS[vType];

  const throttle = Math.max(-1, Math.min(1, input.moveZ));
  const steer = Math.max(-1, Math.min(1, input.moveX));
  const boost = (input.flags & InputFlag.SPRINT) !== 0;

  state.steerAngle += (steer * 0.55 - state.steerAngle) * Math.min(1, dt * 10);
  state.poseMode = 'drive';
  state.swimState = 'none';

  if (vType === 'helicopter') {
    const ascend = (input.flags & InputFlag.JUMP) !== 0 || (input.flags & InputFlag.ASCEND) !== 0;
    const descend = (input.flags & InputFlag.SPRINT) !== 0 || (input.flags & InputFlag.DESCEND) !== 0;
    const targetRpm = ascend ? 440 : state.y > getTerrainElevation(state.x, state.z) + 1.0 ? 360 : 140;
    state.rotorRpm += (targetRpm - state.rotorRpm) * Math.min(1, dt * 2.5);

    const verticalTarget = ascend ? 11.5 : descend ? -10.0 : 0;
    state.vy += (verticalTarget - state.vy) * Math.min(1, dt * 4.5);
    state.yaw -= steer * spec.turnSpeed * dt;

    const fwdX = Math.sin(state.yaw);
    const fwdZ = Math.cos(state.yaw);
    const targetSpeed = throttle * spec.maxSpeed;
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 2.5);
    state.vx = fwdX * state.speed;
    state.vz = fwdZ * state.speed;

    const clamped = clampToCoastalBarrier(state.x + state.vx * dt, state.z + state.vz * dt);
    state.x = clamped.x;
    state.z = clamped.z;
    const groundY = Math.max(0.2, getTerrainElevation(state.x, state.z));
    state.y = Math.max(groundY, Math.min(260, state.y + state.vy * dt));
    state.grounded = state.y <= groundY + 0.15;
    return;
  }

  const topSpeed = boost ? spec.maxSpeed * 1.15 : spec.maxSpeed;
  if (throttle > 0.05) {
    state.speed += spec.accel * throttle * (boost ? 1.25 : 1) * dt;
  } else if (throttle < -0.05) {
    if (state.speed > 1.0) {
      state.speed = Math.max(0, state.speed + spec.brakeDecel * throttle * dt);
    } else {
      state.speed += spec.accel * 0.55 * throttle * dt;
    }
  } else {
    state.speed *= Math.exp(-spec.drag * dt);
    if (Math.abs(state.speed) < 0.05) state.speed = 0;
  }

  state.speed = Math.max(-spec.reverseSpeed, Math.min(topSpeed, state.speed));

  const speedFactor = Math.min(1, Math.abs(state.speed) / 6.0);
  const dirSign = state.speed >= 0 ? 1 : -1;
  state.yaw -= steer * spec.turnSpeed * speedFactor * dirSign * dt;

  state.vx = Math.sin(state.yaw) * state.speed;
  state.vz = Math.cos(state.yaw) * state.speed;

  const nextX = state.x + state.vx * dt;
  const nextZ = state.z + state.vz * dt;
  const resolved = colliderGrid.resolveSolid(nextX, nextZ, state.y, state.y + 2.2, spec.radius);
  const clamped = clampToCoastalBarrier(resolved.x, resolved.z);

  if (resolved.collided) {
    state.speed *= 0.35;
  }
  state.x = clamped.x;
  state.z = clamped.z;

  const terrainY = getTerrainElevation(state.x, state.z);
  if (vType === 'boat') {
    const waveY = getWaveHeight(state.x, state.z, simTimeSec);
    if (terrainY > waveY - 0.35) {
      // Grounded on beach
      state.speed *= 0.5;
      state.y = terrainY + 0.2;
    } else {
      state.y = waveY;
    }
    state.grounded = true;
  } else {
    state.y = Math.max(-0.5, terrainY + 0.15);
    state.vy = 0;
    state.grounded = true;
  }
}

/**
 * Authoritative envelope check ensuring no player exceeds physical speed/altitude limits.
 */
export function isWithinAuthoritativeEnvelope(
  prev: SimEntityState,
  next: SimEntityState,
  dtSec: number
): boolean {
  const maxAllowedSpeed =
    next.vehicleType === 'none'
      ? PLAYER_SPRINT_SPEED * 1.45
      : VEHICLE_SPECS[next.vehicleType].maxSpeed * 1.35;
  const dist2D = Math.hypot(next.x - prev.x, next.z - prev.z);
  if (dist2D > maxAllowedSpeed * Math.max(0.05, dtSec) + 2.5) return false;
  if (next.y < -25 || next.y > 330) return false;
  return true;
}
