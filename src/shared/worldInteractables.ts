/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getTerrainElevation, SHARU_ISLAND, SAPU_ISLAND } from './terrainMath';

export type WorldInteractableKind = 'bench' | 'chair' | 'bed';

export interface InteractableSlotDef {
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  /** Facing yaw for sitting, or head-to-foot alignment yaw for bed resting. */
  yaw: number;
  /** Safe standing exit position right in front/beside the object. */
  exitX: number;
  exitY: number;
  exitZ: number;
}

export interface WorldInteractableDef {
  id: string;
  kind: WorldInteractableKind;
  name: string;
  zoneId: string;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
  slots: InteractableSlotDef[];
}

function makeBench(
  id: string,
  name: string,
  zoneId: string,
  x: number,
  y: number,
  z: number,
  facingYaw: number
): WorldInteractableDef {
  const sinY = Math.sin(facingYaw);
  const cosY = Math.cos(facingYaw);
  const slots: InteractableSlotDef[] = [-0.48, 0.48].map((lateral, slotIndex) => ({
    slotIndex,
    x: x + cosY * lateral + sinY * 0.14,
    y,
    z: z - sinY * lateral + cosY * 0.14,
    yaw: facingYaw,
    exitX: x + cosY * lateral + sinY * 0.96,
    exitY: y,
    exitZ: z - sinY * lateral + cosY * 0.96,
  }));
  return {
    id,
    kind: 'bench',
    name,
    zoneId,
    x,
    y,
    z,
    interactRadius: 2.6,
    slots,
  };
}

function makeChair(
  id: string,
  name: string,
  zoneId: string,
  x: number,
  y: number,
  z: number,
  facingYaw: number,
  exitOffset = 1.1
): WorldInteractableDef {
  const sinY = Math.sin(facingYaw);
  const cosY = Math.cos(facingYaw);
  return {
    id,
    kind: 'chair',
    name,
    zoneId,
    x,
    y,
    z,
    interactRadius: 2.4,
    slots: [
      {
        slotIndex: 0,
        x,
        y,
        z,
        yaw: facingYaw,
        exitX: x + sinY * exitOffset,
        exitY: y,
        exitZ: z + cosY * exitOffset,
      },
    ],
  };
}

function makeSofa(
  id: string,
  name: string,
  zoneId: string,
  x: number,
  y: number,
  z: number,
  facingYaw: number,
  slotOffsets: number[] = [-0.85, 0.85]
): WorldInteractableDef {
  const sinY = Math.sin(facingYaw);
  const cosY = Math.cos(facingYaw);
  const slots: InteractableSlotDef[] = slotOffsets.map((lateral, slotIndex) => ({
    slotIndex,
    x: x + cosY * lateral + sinY * 0.18,
    y,
    z: z - sinY * lateral + cosY * 0.18,
    yaw: facingYaw,
    exitX: x + cosY * lateral + sinY * 1.18,
    exitY: y,
    exitZ: z - sinY * lateral + cosY * 1.18,
  }));
  return {
    id,
    kind: 'chair',
    name,
    zoneId,
    x,
    y,
    z,
    interactRadius: 2.9,
    slots,
  };
}

function makeBed(
  id: string,
  name: string,
  zoneId: string,
  x: number,
  bedTopY: number,
  floorY: number,
  z: number,
  headToFootYaw: number,
  exitDx: number,
  exitDz: number,
  capacity: 1 | 2 = 2
): WorldInteractableDef {
  const sinY = Math.sin(headToFootYaw);
  const cosY = Math.cos(headToFootYaw);
  const laterals = capacity === 2 ? [-0.52, 0.52] : [0];
  const slots: InteractableSlotDef[] = laterals.map((lat, slotIndex) => ({
    slotIndex,
    x: x + cosY * lat,
    y: bedTopY,
    z: z - sinY * lat,
    yaw: headToFootYaw,
    exitX: x + exitDx,
    exitY: floorY,
    exitZ: z + exitDz,
  }));
  return {
    id,
    kind: 'bed',
    name,
    zoneId,
    x,
    y: floorY,
    z,
    interactRadius: 3.1,
    slots,
  };
}

function buildWorldInteractables(): WorldInteractableDef[] {
  const list: WorldInteractableDef[] = [];

  // 1. Existing Park, Plaza, Safehouse, Marina, Dock, Track, Wano & Airbase Benches (matching npcSystem.ts)
  list.push(
    makeBench('bench_safehouse_east', 'Safehouse East Bench', 'safehouse', 25.0, 3.25, 64.5, -Math.PI * 0.5),
    makeBench('bench_safehouse_west', 'Safehouse West Bench', 'safehouse', 2.2, 3.25, 62.5, Math.PI * 0.5),
    makeBench('bench_marina_north', 'Marina Pier North Bench', 'marina', -73.0, 1.2, 33.5, -Math.PI * 0.5),
    makeBench('bench_marina_south', 'Marina Pier South Bench', 'marina', -73.0, 1.2, 51.0, -Math.PI * 0.5),
    makeBench('bench_dock', 'Private Boat Dock Bench', 'dock', -67.5, 1.0, 82.0, -Math.PI * 0.5),
    makeBench('bench_park_east', 'Sensory Park East Bench', 'park', -19.5, getTerrainElevation(-19.5, 25.5), 25.5, -Math.PI * 0.75),
    makeBench('bench_park_west', 'Sensory Park West Bench', 'park', -29.5, getTerrainElevation(-29.5, 34.5), 34.5, Math.PI * 0.25),
    makeBench('bench_downtown_1', 'Downtown Plaza Bench', 'downtown', 37.5, getTerrainElevation(37.5, -21.5), -21.5, Math.PI * 0.5),
    makeBench('bench_downtown_2', 'Downtown Fountain Bench', 'downtown', 42.5, getTerrainElevation(42.5, -15.0), -15.0, Math.PI),
    makeBench('bench_track_west', 'Circuit Paddock West Bench', 'track', 248.5, getTerrainElevation(248.5, 21.5), 21.5, Math.PI * 0.5),
    makeBench('bench_track_east', 'Circuit Paddock East Bench', 'track', 271.5, getTerrainElevation(271.5, 21.5), 21.5, -Math.PI * 0.5),
    makeBench('bench_wano_west', 'Wano Sanctuary West Bench', 'wano', 72.5, 4.2, 117.5, Math.PI * 0.5),
    makeBench('bench_wano_east', 'Wano Sanctuary East Bench', 'wano', 91.5, 4.2, 117.5, -Math.PI * 0.5),
    makeBench('bench_airbase_north', 'Airbase North Bench', 'airbase', 107.5, 3.6, -128.5, Math.PI * 0.5),
    makeBench('bench_airbase_south', 'Airbase South Bench', 'airbase', 112.5, 3.6, -145.5, 0)
  );

  // 2. Universal Safehouse Interior Furniture (safehouseGroup origin at x=18, y=3.25, z=82)
  list.push(
    makeSofa('sofa_safehouse_greatroom', 'Safehouse Lounge Sofa', 'safehouse', 18 - 4.0, 3.25, 82 + 2.0, Math.PI, [-1.1, 0, 1.1]),
    makeBed('bed_safehouse_master', 'Safehouse King Bed', 'safehouse', 18 - 5.5, 3.25 + 0.88, 3.25, 82 + 14.2, Math.PI, 2.2, 0, 2)
  );

  // 3. Enterable Residential Houses (4 furnished houses from worldUpgrades.ts)
  const houses = [
    { id: 'villa_sunrise', name: 'Sunrise Residence', x: 62, z: 24, yaw: -Math.PI / 2 },
    { id: 'villa_terracotta', name: 'Terracotta House', x: 62, z: -12, yaw: -Math.PI / 2 },
    { id: 'villa_modern', name: 'Pinecrest Modern Home', x: 62, z: -48, yaw: -Math.PI / 2 },
    { id: 'villa_coastal', name: 'Pacific Breeze Cottage', x: -44, z: 56, yaw: Math.PI },
  ];
  for (const h of houses) {
    const baseY = getTerrainElevation(h.x, h.z);
    const floorY = baseY + 0.48;
    const sinY = Math.sin(h.yaw);
    const cosY = Math.cos(h.yaw);
    const toWorld = (lx: number, lz: number) => ({
      wx: h.x + lx * cosY + lz * sinY,
      wz: h.z - lx * sinY + lz * cosY,
    });
    const sofaW = toWorld(-3.1, -1.5);
    list.push(makeSofa(`sofa_${h.id}`, `${h.name} Sofa`, h.id, sofaW.wx, floorY, sofaW.wz, h.yaw, [-0.7, 0.7]));

    const bedW = toWorld(3.4, -2.5);
    const exitW = toWorld(1.5, -2.5);
    list.push(
      makeBed(
        `bed_${h.id}`,
        `${h.name} Queen Bed`,
        h.id,
        bedW.wx,
        floorY + 0.56,
        floorY,
        bedW.wz,
        h.yaw,
        exitW.wx - bedW.wx,
        exitW.wz - bedW.wz,
        2
      )
    );
  }

  // 4. Sharu's $480B Sovereign Gold Palace Furniture (cx = SHARU_ISLAND.x - 14 = -274, cz = -120, widthX=36, depthZ=32, floorY=3.25)
  {
    const cx = SHARU_ISLAND.x - 14;
    const cz = SHARU_ISLAND.z;
    const floorY = SHARU_ISLAND.plateauY;
    const minX = cx - 18;
    const maxZ = cz + 16;
    const wingOffsetZ = 32 * 0.28;
    const southZ = (maxZ + (cz + wingOffsetZ)) * 0.5;
    const throneX = minX + 4.2;

    list.push(
      makeChair('chair_sharu_throne', "Sharu's Sovereign Gold Throne", 'sharu_palace', throneX - 0.15, floorY + 0.34, cz, Math.PI * 0.5, 1.3),
      makeSofa('sofa_sharu_north', "Sharu's Foyer VIP Sofa", 'sharu_palace', cx + 1.5, floorY, cz - 3.8, 0, [-0.9, 0.9]),
      makeSofa('sofa_sharu_south', "Sharu's Foyer VIP Sofa", 'sharu_palace', cx + 1.5, floorY, cz + 3.8, Math.PI, [-0.9, 0.9]),
      makeChair('chair_sharu_banquet', "Sharu's Imperial Banquet Chair", 'sharu_palace', cx + 4.8, floorY, southZ - 1.45, 0, -1.0),
      makeBed(
        'bed_sharu_royal',
        "Sharu's Imperial Canopy King Bed",
        'sharu_palace',
        minX + 5.2,
        floorY + 1.04,
        floorY,
        southZ,
        Math.PI * 0.5,
        2.4,
        0,
        2
      )
    );
  }

  // 5. Sapu's $95B Royal Estate Palace Furniture (cx = SAPU_ISLAND.x - 11 = -256, cz = 125, widthX=26, depthZ=24, floorY=3.25)
  {
    const cx = SAPU_ISLAND.x - 11;
    const cz = SAPU_ISLAND.z;
    const floorY = SAPU_ISLAND.plateauY;
    const minX = cx - 13;
    const maxZ = cz + 12;
    const wingOffsetZ = 24 * 0.28;
    const southZ = (maxZ + (cz + wingOffsetZ)) * 0.5;
    const throneX = minX + 4.2;

    list.push(
      makeChair('chair_sapu_throne', "Sapu's Royal Sapphire Chair", 'sapu_palace', throneX - 0.15, floorY + 0.34, cz, Math.PI * 0.5, 1.3),
      makeSofa('sofa_sapu_north', "Sapu's Foyer Lounge Sofa", 'sapu_palace', cx + 1.5, floorY, cz - 3.8, 0, [-0.85, 0.85]),
      makeSofa('sofa_sapu_south', "Sapu's Foyer Lounge Sofa", 'sapu_palace', cx + 1.5, floorY, cz + 3.8, Math.PI, [-0.85, 0.85]),
      makeChair('chair_sapu_banquet', "Sapu's Banquet Chair", 'sapu_palace', cx + 4.8, floorY, southZ - 1.45, 0, -1.0),
      makeBed(
        'bed_sapu_royal',
        "Sapu's Royal Canopy King Bed",
        'sapu_palace',
        minX + 5.2,
        floorY + 1.04,
        floorY,
        southZ,
        Math.PI * 0.5,
        2.4,
        0,
        2
      )
    );
  }

  return list;
}

export const WORLD_INTERACTABLES: readonly WorldInteractableDef[] = buildWorldInteractables();

export const WORLD_INTERACTABLE_BY_ID: ReadonlyMap<string, WorldInteractableDef> = new Map(
  WORLD_INTERACTABLES.map((item) => [item.id, item])
);

export function encodeOccupantsCsv(slots: Map<number, string>): string {
  if (slots.size === 0) return '';
  return Array.from(slots.entries())
    .filter(([, sid]) => Boolean(sid))
    .sort((a, b) => a[0] - b[0])
    .map(([idx, sid]) => `${idx}:${sid}`)
    .join(',');
}

export function decodeOccupantsCsv(csv: string, out?: Map<number, string>): Map<number, string> {
  const map = out ?? new Map<number, string>();
  map.clear();
  if (!csv) return map;
  const parts = csv.split(',');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const sep = part.indexOf(':');
    if (sep <= 0) continue;
    const idx = Number(part.slice(0, sep));
    const sid = part.slice(sep + 1);
    if (Number.isInteger(idx) && idx >= 0 && sid.length > 0) {
      map.set(idx, sid);
    }
  }
  return map;
}
