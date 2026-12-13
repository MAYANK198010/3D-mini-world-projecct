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
  y?: number;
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
 * Authoritative multiplayer shared vehicle fleet spawns matching VGrand worldGenerator.ts 1-for-1.
 */
export const SERVER_VEHICLE_SPAWNS: readonly ServerVehicleSpawn[] = [
  { id: 'veh_m5_safehouse', name: 'BMW M5 Competition (Marina Bay Blue)', type: 'car', x: 10, y: 3.25, z: 58, yaw: Math.PI },
  { id: 'veh_bike_safehouse', name: 'Kawasaki Ninja ZX-6R KRT', type: 'bike', x: 18, y: 3.25, z: 58, yaw: Math.PI },
  { id: 'veh_atv_safehouse', name: 'Yamaha Raptor 700R ATV', type: 'atv', x: 25.5, y: 3.25, z: 58, yaw: Math.PI },
  { id: 'veh_yacht_marina', name: 'Oceanic Predator 50 Superyacht', type: 'boat', x: -89, y: 0.1, z: 40, yaw: -Math.PI / 2 },
  { id: 'veh_yacht_safehouse', name: 'Safehouse Sovereign 50 Yacht', type: 'boat', x: -72, y: 0.1, z: 88, yaw: -Math.PI / 2 },
  { id: 'veh_rover_downtown', name: 'High-Tech Mobility Rover', type: 'rover', x: -44, y: 0.25, z: -20, yaw: 0 },
  { id: 'veh_m5_downtown', name: 'BMW M5 CS (Frozen Deep Green)', type: 'car', x: 46, y: 0.25, z: -25, yaw: 0 },
  { id: 'veh_bike_downtown', name: 'Kawasaki Z-H2 Streetfighter', type: 'bike', x: -26, y: 0.25, z: -60, yaw: 0 },
  { id: 'veh_bike_vinewood', name: 'Kawasaki Z-H2 (Vinewood)', type: 'bike', x: 53, z: 24, yaw: -Math.PI / 2 },
  { id: 'veh_bike_scrambler', name: 'Vinewood 900 Café Scrambler', type: 'bike', x: -44, z: 47, yaw: Math.PI },
  { id: 'veh_helo_safehouse', name: 'Kamov Ka-60 Kasatka (Safehouse)', type: 'helicopter', x: -6, y: 3.55, z: 72, yaw: Math.PI },
  { id: 'veh_helo_downtown', name: 'Kamov Ka-60 Kasatka (AeroSpace Patrol)', type: 'helicopter', x: 28, y: 58.7, z: 20, yaw: -Math.PI / 2 },
  { id: 'veh_helo_chiliad', name: 'Kamov Ka-60 Kasatka (Chiliad Airbase)', type: 'helicopter', x: 124, y: 3.92, z: -138, yaw: -Math.PI * 0.25 },
  { id: 'veh_atv_chiliad', name: 'Yamaha Raptor 700R (Chiliad Trail)', type: 'atv', x: 102, y: 3.72, z: -124, yaw: 0 },
  { id: 'veh_atv_wano', name: 'Yamaha Raptor 700R (Wano Trail)', type: 'atv', x: 66, y: 4.35, z: 114, yaw: -Math.PI * 0.65 },
  { id: 'veh_m5_track', name: '2025 BMW M5 Track Edition (100KM Circuit)', type: 'car', x: 256, z: 16, yaw: Math.PI },
  { id: 'veh_bike_track', name: 'Kawasaki Ninja ZX-6R GP (100KM Circuit)', type: 'bike', x: 264, z: 16, yaw: Math.PI },
  { id: 'veh_atv_track', name: 'Yamaha Raptor 700R (Circuit Paddock)', type: 'atv', x: 248, z: 16, yaw: Math.PI },
  // Sharu's Sovereign Empire Island Fleet ($480B)
  { id: 'veh_sharu_m5_gold', name: 'Sharu 24K Gold BMW M5 Sovereign', type: 'car', x: -255, y: 4.26, z: -152, yaw: 0 },
  { id: 'veh_sharu_m5_obsidian', name: 'Sharu Obsidian Royal BMW M5', type: 'car', x: -249.5, y: 4.26, z: -152, yaw: 0 },
  { id: 'veh_sharu_m5_crimson', name: 'Sharu Imperial Ruby BMW M5', type: 'car', x: -244, y: 4.26, z: -152, yaw: 0 },
  { id: 'veh_sharu_m5_pearl', name: 'Sharu Diamond Pearl BMW M5', type: 'car', x: -238.5, y: 4.26, z: -152, yaw: 0 },
  { id: 'veh_sharu_bike_gold', name: 'Sharu Sovereign Ninja ZX-6R Gold', type: 'bike', x: -233.5, y: 4.18, z: -152, yaw: 0 },
  { id: 'veh_sharu_bike_street', name: 'Sharu Emperor Z-H2 Streetfighter', type: 'bike', x: -230.2, y: 4.18, z: -152, yaw: 0 },
  { id: 'veh_sharu_atv', name: 'Sharu Sovereign Raptor 700R ATV', type: 'atv', x: -226.5, y: 4.18, z: -152, yaw: 0 },
  { id: 'veh_sharu_helo', name: 'Sharu Sovereign Ka-60 Gold Helicopter', type: 'helicopter', x: -288, y: 4.55, z: -88, yaw: Math.PI * 0.5 },
  { id: 'veh_sharu_yacht_1', name: 'Sharu Sovereign 50 Gold Yacht', type: 'boat', x: -166, y: 0.1, z: -110, yaw: Math.PI * 0.5 },
  { id: 'veh_sharu_yacht_2', name: 'Sharu Imperial 50 Obsidian Yacht', type: 'boat', x: -166, y: 0.1, z: -130, yaw: Math.PI * 0.5 },
  // Sapu's Royal Estate Island Fleet ($95B)
  { id: 'veh_sapu_m5_sapphire', name: 'Sapu Sapphire Blue BMW M5', type: 'car', x: -243, y: 3.86, z: 102, yaw: 0 },
  { id: 'veh_sapu_m5_emerald', name: 'Sapu Emerald Chrome BMW M5', type: 'car', x: -237, y: 3.86, z: 102, yaw: 0 },
  { id: 'veh_sapu_bike_cyan', name: 'Sapu Apex Ninja ZX-6R', type: 'bike', x: -231.5, y: 3.78, z: 102, yaw: 0 },
  { id: 'veh_sapu_bike_retro', name: 'Sapu Royal Café Scrambler', type: 'bike', x: -228, y: 3.78, z: 102, yaw: 0 },
  { id: 'veh_sapu_atv', name: 'Sapu Island Raptor 700R ATV', type: 'atv', x: -224.2, y: 3.78, z: 102, yaw: 0 },
  { id: 'veh_sapu_yacht_1', name: 'Sapu Sapphire 50 Superyacht', type: 'boat', x: -173, y: 0.1, z: 116, yaw: Math.PI * 0.5 },
];

export const SERVER_DOOR_DEFS: readonly ServerDoorDef[] = [
  { id: 'door_safehouse_main', name: 'Safehouse Villa Front Door', x: 17, z: 76 },
  { id: 'door_sharu_palace', name: 'Sharu Sovereign Palace Gates', x: -256, z: -120 },
  { id: 'door_sapu_palace', name: 'Sapu Royal Palace Doors', x: -243, z: 125 },
  { id: 'door_bank_vault', name: 'Pacific Reserve Bank', x: -44, z: -78 },
  { id: 'door_power_grid', name: 'Metro Power Grid Control', x: -8, z: -78 },
  { id: 'door_metro_transit', name: 'Central Metro Transit Hub', x: 28, z: -78 },
  { id: 'door_maritime_port', name: 'Maritime Port Authority', x: -44, z: -42 },
  { id: 'door_telecom_station', name: 'Global Telecom Tower', x: -8, z: -42 },
  { id: 'door_water_plant', name: 'Hydro Water Plant', x: 28, z: -42 },
  { id: 'door_emergency_ops', name: 'Emergency Ops Center', x: -44, z: -6 },
  { id: 'door_district_energy', name: 'District Energy Exchange', x: -8, z: -6 },
  { id: 'door_biotech_cryo', name: 'BioTech Cryo Labs', x: 28, z: -6 },
  { id: 'door_robotics_depot', name: 'Autonomous Robotics Depot', x: -44, z: 30 },
  { id: 'door_cyberdyne_tech', name: 'Cyberdyne Tech Plaza', x: -8, z: 30 },
  { id: 'door_aerospace_radar', name: 'AeroSpace Radar Center', x: 28, z: 30 },
];

export function getSafeSpawnPoint(playerIndex: number): { x: number; y: number; z: number; yaw: number } {
  const angle = (playerIndex % 16) * ((Math.PI * 2) / 16);
  const radius = playerIndex === 0 ? 0 : 2.6 + (playerIndex % 3) * 1.2;
  const x = 14 + Math.cos(angle) * radius;
  const z = 60 + Math.sin(angle) * radius;
  const y = Math.max(0.2, getTerrainElevation(x, z));
  return { x, y, z, yaw: Math.PI };
}
