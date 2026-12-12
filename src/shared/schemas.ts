/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { schema, t, MapSchema } from '@colyseus/schema';
import { PROTOCOL_VERSION, WORLD_VERSION } from './grid';

/**
 * Colyseus 0.18 / @colyseus/schema v5 Decorator-Free Binary State Schemas.
 * Uses Schema Builder (`schema()` + `t.*`) for ~2.4x faster encoding and full
 * compatibility with TypeScript 7 + Vite 8 + Node 22/24 without legacy decorator emit.
 */

export const PlayerState = schema({
  sessionId: t.string(),
  name: t.string(),
  skin: t.string(),
  isHost: t.boolean(),
  // Quantized transforms (float32 for compact binary delta patches)
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  vx: t.float32(),
  vy: t.float32(),
  vz: t.float32(),
  yaw: t.float32(),
  speed: t.float32(),
  poseMode: t.string(),
  inVehicleId: t.string(),
  vehicleType: t.string(),
  swimState: t.string(),
  lastProcessedSeq: t.uint32(),
  pingMs: t.uint16(),
  chunkKey: t.string(),
});

export type PlayerStateInstance = InstanceType<typeof PlayerState>;

export const VehicleState = schema({
  id: t.string(),
  name: t.string(),
  type: t.string(),
  driverSessionId: t.string(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  vx: t.float32(),
  vz: t.float32(),
  yaw: t.float32(),
  speed: t.float32(),
  steer: t.float32(),
  rotorRpm: t.float32(),
  chunkKey: t.string(),
});

export type VehicleStateInstance = InstanceType<typeof VehicleState>;

export const DoorState = schema({
  id: t.string(),
  isOpen: t.boolean(),
});

export type DoorStateInstance = InstanceType<typeof DoorState>;

export const OpenWorldState = schema({
  worldVersion: t.string(),
  protocolVersion: t.uint16(),
  serverTick: t.uint32(),
  timeCycle: t.float32(),
  roomName: t.string(),
  roomCode: t.string(),
  isPrivate: t.boolean(),
  isLocked: t.boolean(),
  maxPlayers: t.uint8(),
  hostSessionId: t.string(),
  // Per-client interest-managed entity collections via StateView + explicit near/far cadence
  players: t.map(PlayerState).view(),
  vehicles: t.map(VehicleState).view(),
  doors: t.map(DoorState),
});

export type OpenWorldStateInstance = InstanceType<typeof OpenWorldState>;

export function createInitialOpenWorldState(opts: {
  roomName: string;
  roomCode: string;
  isPrivate: boolean;
  maxPlayers: number;
}): OpenWorldStateInstance {
  const st = new OpenWorldState();
  st.worldVersion = WORLD_VERSION;
  st.protocolVersion = PROTOCOL_VERSION;
  st.serverTick = 0;
  st.timeCycle = 0.42;
  st.roomName = opts.roomName;
  st.roomCode = opts.roomCode;
  st.isPrivate = opts.isPrivate;
  st.isLocked = false;
  st.maxPlayers = opts.maxPlayers;
  st.hostSessionId = '';
  return st;
}

export { MapSchema };
