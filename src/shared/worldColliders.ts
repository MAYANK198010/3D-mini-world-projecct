/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AABB3, SpatialColliderGrid } from './spatialGrid';
import { getTerrainElevation } from './terrainMath';
import { SharedVehicleType } from './physicsStep';

export interface ServerVehicleSpawn {
  id: string;
  name: string;
  type: Exclude<SharedVehicleType, 'none'>;
  x: number;
  z: number;
  yaw: number;
}

export interface ServerDoorDef {
  id: string;
  name: string;
  x: number;
  z: number;
}

/**
 * Canonical Downtown Infrastructure Building footprints (matching INFRASTRUCTURE_BUILDING_THEMES
 * in src/game/worldGenerator.ts) so the headless Node.js server enforces the exact same solid
 * building walls without importing Three.js.
 */
const INFRA_FOOTPRINTS: ReadonlyArray<{ bx: number; bz: number; height: number }> = [
  { bx: -38, bz: -82, height: 42 },
  { bx: 0, bz: -82, height: 34 },
  { bx: 38, bz: -82, height: 46 },
  { bx: -38, bz: -38, height: 38 },
  { bx: 38, bz: -38, height: 50 },
  { bx: -38, bz: 12, height: 32 },
  { bx: 38, bz: 12, height: 44 },
  { bx: -38, bz: -126, height: 30 },
  { bx: 0, bz: -126, height: 28 },
  { bx: 38, bz: -126, height: 36 },
];

/**
 * Generates pure-TypeScript static AABB colliders for the headless authoritative server
 * matching the major city buildings, safehouse walls, Wano dojo, and airbase structures.
 */
export function buildServerStaticColliders(): AABB3[] {
  const boxes: AABB3[] = [];

  // 1. Infrastructure buildings (outer walls with south entrance gap bx - 1.6 .. bx + 1.6)
  for (const b of INFRA_FOOTPRINTS) {
    const { bx, bz, height } = b;
    boxes.push({ min: { x: bx - 9.1, y: 0, z: bz - 9.1 }, max: { x: bx - 8.6, y: 8.4, z: bz + 9.1 } });
    boxes.push({ min: { x: bx + 8.6, y: 0, z: bz - 9.1 }, max: { x: bx + 9.1, y: 8.4, z: bz + 9.1 } });
    boxes.push({ min: { x: bx - 9.1, y: 0, z: bz - 9.1 }, max: { x: bx + 9.1, y: 8.4, z: bz - 8.6 } });
    boxes.push({ min: { x: bx - 9.1, y: 0, z: bz + 8.6 }, max: { x: bx - 1.6, y: 8.4, z: bz + 9.1 } });
    boxes.push({ min: { x: bx + 1.6, y: 0, z: bz + 8.6 }, max: { x: bx + 9.1, y: 8.4, z: bz + 9.1 } });
    boxes.push({ min: { x: bx - 9.1, y: 8.3, z: bz - 9.1 }, max: { x: bx + 9.1, y: height + 10, z: bz + 9.1 } });
  }

  // 2. Safehouse Estate Villa Walls (x: 18, z: 82, elev 3.2m)
  boxes.push({ min: { x: 18 - 12.3, y: 3.2, z: 82 - 6.2 }, max: { x: 18 - 11.7, y: 8.5, z: 82 + 16.2 } });
  boxes.push({ min: { x: 18 + 13.7, y: 3.2, z: 82 - 6.2 }, max: { x: 18 + 14.3, y: 8.5, z: 82 + 16.2 } });
  boxes.push({ min: { x: 18 - 12.3, y: 3.2, z: 82 - 6.2 }, max: { x: 18 - 2.5, y: 8.5, z: 82 - 5.7 } });
  boxes.push({ min: { x: 18 + 0.5, y: 3.2, z: 82 - 6.2 }, max: { x: 18 + 14.3, y: 8.5, z: 82 - 5.7 } });
  boxes.push({ min: { x: 18 - 12.3, y: 3.2, z: 82 + 15.7 }, max: { x: 18 + 14.3, y: 8.5, z: 82 + 16.3 } });

  return boxes;
}

export function createServerColliderGrid(): SpatialColliderGrid<AABB3> {
  return new SpatialColliderGrid<AABB3>(buildServerStaticColliders());
}

/**
 * Authoritative multiplayer shared vehicle fleet spawns matching VGrand landmarks.
 */
export const SERVER_VEHICLE_SPAWNS: readonly ServerVehicleSpawn[] = [
  { id: 'veh_m5_safehouse', name: '2025 BMW M5 (Safehouse)', type: 'car', x: 12, z: 58, yaw: Math.PI },
  { id: 'veh_m5_downtown', name: '2025 BMW M5 (Downtown)', type: 'car', x: 14, z: 12, yaw: 0 },
  { id: 'veh_m5_circuit', name: '2025 BMW M5 (100KM Paddock)', type: 'car', x: 256, z: 4, yaw: Math.PI * 0.5 },
  { id: 'veh_bike_ninja', name: 'Kawasaki Ninja ZX-6R', type: 'bike', x: -10, z: 16, yaw: 0.4 },
  { id: 'veh_bike_zh2', name: 'Kawasaki Z-H2 Streetfighter', type: 'bike', x: 248, z: -8, yaw: Math.PI * 0.5 },
  { id: 'veh_atv_raptor', name: 'Yamaha Raptor 700R ATV', type: 'atv', x: 106, z: -124, yaw: 0 },
  { id: 'veh_rover_park', name: 'High-Tech Mobility Rover', type: 'rover', x: -18, z: 42, yaw: 0 },
  { id: 'veh_yacht_marina', name: 'Sovereign 50 Superyacht', type: 'boat', x: -96, z: -18, yaw: -Math.PI * 0.5 },
  { id: 'veh_helo_safehouse', name: 'Kamov Ka-60 Kasatka', type: 'helicopter', x: -12, z: 76, yaw: 0 },
  { id: 'veh_helo_airbase', name: 'Kamov Ka-60 (Airbase)', type: 'helicopter', x: 118, z: -136, yaw: 0 },
];

export const SERVER_DOOR_DEFS: readonly ServerDoorDef[] = [
  { id: 'door_safehouse_main', name: 'Safehouse Villa Front Door', x: 17, z: 76 },
  { id: 'door_downtown_tower_1', name: 'Downtown Command HQ', x: -38, z: -73 },
  { id: 'door_downtown_tower_2', name: 'Central Exchange', x: 0, z: -73 },
  { id: 'door_downtown_tower_3', name: 'Oceanic Tower', x: 38, z: -73 },
  { id: 'door_wano_dojo', name: 'Wano Coastal Dojo Gate', x: 82, z: 112 },
];

export function getSafeSpawnPoint(playerIndex: number): { x: number; y: number; z: number; yaw: number } {
  const angle = (playerIndex % 16) * ((Math.PI * 2) / 16);
  const radius = playerIndex === 0 ? 0 : 2.6 + (playerIndex % 3) * 1.2;
  const x = 14 + Math.cos(angle) * radius;
  const z = 60 + Math.sin(angle) * radius;
  const y = Math.max(0.2, getTerrainElevation(x, z));
  return { x, y, z, yaw: Math.PI };
}
