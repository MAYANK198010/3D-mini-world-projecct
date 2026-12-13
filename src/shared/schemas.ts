/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { schema, t } from '@colyseus/schema';
import { PROTOCOL_VERSION, WORLD_VERSION } from './grid';

/**
 * Authoritative player state synchronized over Colyseus delta patches.
 * Supports multi-seat vehicle attachment, world interactables (benches/chairs/beds),
 * authoritative health/inactive state, and stylized non-graphic actions.
 */
export const PlayerState = schema({
  sessionId: t.string().default(''),
  name: t.string().default('Player'),
  skin: t.string().default('luffy'),
  isHost: t.boolean().default(false),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  vx: t.float32().default(0),
  vy: t.float32().default(0),
  vz: t.float32().default(0),
  yaw: t.float32().default(0),
  speed: t.float32().default(0),
  poseMode: t.string().default('idle'),
  inVehicleId: t.string().default(''),
  vehicleType: t.string().default('none'),
  seatIndex: t.int8().default(-1),
  seatRole: t.string().default('none'),
  interactObjectId: t.string().default(''),
  interactSlot: t.int8().default(-1),
  swimState: t.string().default('none'),
  health: t.uint8().default(100),
  maxHealth: t.uint8().default(100),
  healthVersion: t.uint32().default(1),
  isActive: t.boolean().default(true),
  actionState: t.string().default('none'),
  lastProcessedSeq: t.uint32().default(0),
  pingMs: t.uint16().default(0),
  chunkKey: t.string().default('0,0'),
});

export type PlayerStateInstance = InstanceType<typeof PlayerState>;

/**
 * Authoritative shared vehicle state with ownership epoch, monotonic sequence,
 * full quaternion orientation, 3D linear velocity, angular yaw velocity, and compact multi-seat map.
 */
export const VehicleState = schema({
  id: t.string().default(''),
  name: t.string().default(''),
  type: t.string().default('car'),
  driverSessionId: t.string().default(''),
  ownerEpoch: t.uint32().default(1),
  seq: t.uint32().default(0),
  serverTick: t.uint32().default(0),
  seatsCsv: t.string().default(''),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  qx: t.float32().default(0),
  qy: t.float32().default(0),
  qz: t.float32().default(0),
  qw: t.float32().default(1),
  vx: t.float32().default(0),
  vy: t.float32().default(0),
  vz: t.float32().default(0),
  yaw: t.float32().default(0),
  angVelY: t.float32().default(0),
  speed: t.float32().default(0),
  steer: t.float32().default(0),
  rotorRpm: t.uint16().default(0),
  animState: t.string().default('parked'),
  chunkKey: t.string().default('0,0'),
});

export type VehicleStateInstance = InstanceType<typeof VehicleState>;

/**
 * Authoritative door state synchronized across all players in the room.
 */
export const DoorState = schema({
  id: t.string().default(''),
  isOpen: t.boolean().default(false),
});

export type DoorStateInstance = InstanceType<typeof DoorState>;

/**
 * Authoritative world interactable occupancy state (benches, chairs, beds).
 */
export const InteractableState = schema({
  id: t.string().default(''),
  occupantsCsv: t.string().default(''),
});

export type InteractableStateInstance = InstanceType<typeof InteractableState>;

/**
 * Authoritative NPC health & 60-second automatic respawn state (synced only for damaged/inactive NPCs to save bandwidth).
 */
export const NpcHealthState = schema({
  id: t.string().default(''),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  yaw: t.float32().default(0),
  health: t.uint8().default(100),
  maxHealth: t.uint8().default(100),
  healthVersion: t.uint32().default(1),
  isActive: t.boolean().default(true),
  respawnAtMs: t.float64().default(0),
});

export type NpcHealthStateInstance = InstanceType<typeof NpcHealthState>;

/**
 * Root Colyseus Room State for VGrand Open World.
 * Uses @colyseus/schema `view()` on players & vehicles for 260m/320m spatial interest management.
 */
export const OpenWorldState = schema({
  protocolVersion: t.uint16().default(PROTOCOL_VERSION),
  worldVersion: t.string().default(WORLD_VERSION),
  roomName: t.string().default('VGrand Open World'),
  roomCode: t.string().default(''),
  isPrivate: t.boolean().default(false),
  isLocked: t.boolean().default(false),
  hostSessionId: t.string().default(''),
  maxPlayers: t.uint8().default(4),
  serverTick: t.uint32().default(0),
  timeCycle: t.float32().default(0.42),
  players: t.map(PlayerState).view(),
  vehicles: t.map(VehicleState).view(),
  doors: t.map(DoorState),
  interactables: t.map(InteractableState),
  npcs: t.map(NpcHealthState),
});

export type OpenWorldStateInstance = InstanceType<typeof OpenWorldState>;

export function createInitialOpenWorldState(params: {
  roomName: string;
  roomCode: string;
  isPrivate: boolean;
  maxPlayers: number;
}): OpenWorldStateInstance {
  const state = new OpenWorldState();
  state.protocolVersion = PROTOCOL_VERSION;
  state.worldVersion = WORLD_VERSION;
  state.roomName = params.roomName;
  state.roomCode = params.roomCode;
  state.isPrivate = params.isPrivate;
  state.isLocked = false;
  state.hostSessionId = '';
  state.maxPlayers = params.maxPlayers;
  state.serverTick = 0;
  state.timeCycle = 0.42; // Crisp daytime start matching single-player
  return state;
}
