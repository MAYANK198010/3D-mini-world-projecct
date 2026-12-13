/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  UploadedCharacterModelId,
  CharacterInstance,
  CharacterPoseMode,
  createCharacterInstance,
  applyCharacterPose,
  createCharacterShadowDisc,
} from './characterAssets';
import { GraphicsQuality } from '../types';
import {
  DEFAULT_MAX_HEALTH,
  findNearestUnobstructedPosition,
  HealthComponent,
  NPC_RESPAWN_DELAY_MS,
  NpcRespawnScheduler,
} from '../shared/healthSystem';

export type NPCJobType = 'walk' | 'run' | 'sit' | 'work' | 'observe';

export interface NPCZoneBounds {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  fixedY?: number; // Exact deck/slab/pier height when elevated above terrain
  waypoints: Array<{ x: number; z: number }>;
  workSpots: Array<{ x: number; z: number; yaw: number; variant: number }>;
}

export interface SeatSlot {
  id: string;
  zoneId: string;
  seatPos: THREE.Vector3;       // World position where NPC hips/base sit
  approachPos: THREE.Vector3;   // Walkable point right in front of the seat
  facingYaw: number;            // Direction NPC faces while seated
  occupiedBy: string | null;
}

interface AutonomousNPC {
  id: string;
  modelId: UploadedCharacterModelId;
  zoneId: string;
  group: THREE.Group;
  shadowDisc: THREE.Mesh;
  healthBarSprite: THREE.Sprite;
  healthBarCanvas: HTMLCanvasElement;
  healthBarTex: THREE.CanvasTexture;
  lastRenderedHp: number;
  health: HealthComponent;
  lastValidPos: THREE.Vector3;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  walkCycle: number;
  phaseOffset: number;
  job: NPCJobType;
  subState: 'traveling' | 'performing';
  jobTimer: number;
  targetPos: THREE.Vector3;
  targetYaw: number;
  workVariant: number;
  reservedSeat: SeatSlot | null;
  moveSpeed: number;
  isRunningJob: boolean;
  canWave: boolean;
  stuckTimer: number;
  lastProgressPos: THREE.Vector3;
  instance?: CharacterInstance;
}

/**
 * Builds a grounded multi-part wooden-slat & brushed-steel park/plaza bench
 * and registers 2 usable NPC seating slots on it.
 */
function buildBenchWithSeats(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  seats: SeatSlot[],
  id: string,
  zoneId: string,
  x: number,
  y: number,
  z: number,
  facingYaw: number,
  woodMat: THREE.Material,
  metalMat: THREE.Material
): void {
  const bench = new THREE.Group();
  bench.name = `Bench_${id}`;
  bench.position.set(x, y, z);
  bench.rotation.y = facingYaw;

  // Cast-steel side leg frames + armrests
  [-0.86, 0.86].forEach((lx) => {
    const legFront = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), metalMat);
    legFront.position.set(lx, 0.22, 0.22);
    legFront.castShadow = true;
    legFront.receiveShadow = true;
    bench.add(legFront);

    const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 0.07), metalMat);
    legBack.position.set(lx, 0.43, -0.24);
    legBack.castShadow = true;
    bench.add(legBack);

    const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.54), metalMat);
    sideBar.position.set(lx, 0.43, -0.01);
    bench.add(sideBar);

    const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.50), metalMat);
    armRest.position.set(lx, 0.64, -0.01);
    bench.add(armRest);

    const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), metalMat);
    armPost.position.set(lx, 0.54, 0.22);
    bench.add(armPost);
  });

  // 3 sculpted timber seat slats (seat top surface at y = 0.48m)
  [-0.14, 0.02, 0.18].forEach((sz) => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.045, 0.13), woodMat);
    slat.position.set(0, 0.46, sz);
    slat.castShadow = true;
    slat.receiveShadow = true;
    bench.add(slat);
  });

  // 2 gently reclined timber backrest slats
  [0.64, 0.80].forEach((by, idx) => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.13, 0.045), woodMat);
    back.position.set(0, by, -0.22 - idx * 0.025);
    back.rotation.x = -0.14;
    back.castShadow = true;
    back.receiveShadow = true;
    bench.add(back);
  });

  worldGroup.add(bench);

  // Compact collider for the bench body
  const sinY = Math.sin(facingYaw);
  const cosY = Math.cos(facingYaw);
  const halfSpanX = Math.abs(cosY) * 0.98 + Math.abs(sinY) * 0.34;
  const halfSpanZ = Math.abs(sinY) * 0.98 + Math.abs(cosY) * 0.34;
  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(x - halfSpanX, y, z - halfSpanZ),
      new THREE.Vector3(x + halfSpanX, y + 0.9, z + halfSpanZ)
    )
  );

  // Register Left & Right seating slots on the bench
  [-0.48, 0.48].forEach((lateral, slotIdx) => {
    // Bench local right axis (+X) in world space is (cosY, 0, -sinY); forward (+Z) is (sinY, 0, cosY)
    const sx = x + cosY * lateral + sinY * 0.14;
    const sz = z - sinY * lateral + cosY * 0.14;
    const ax = x + cosY * lateral + sinY * 0.88;
    const az = z - sinY * lateral + cosY * 0.88;
    seats.push({
      id: `${id}_slot_${slotIdx}`,
      zoneId,
      seatPos: new THREE.Vector3(sx, y, sz),
      approachPos: new THREE.Vector3(ax, y, az),
      facingYaw,
      occupiedBy: null,
    });
  });
}

export interface NPCWorkSystemResult {
  update: (time: number, delta: number, playerPos: THREE.Vector3, quality?: GraphicsQuality) => void;
  applyPlayerStrike: (
    origin: THREE.Vector3,
    forwardX: number,
    forwardZ: number,
    rangeM: number,
    damage: number,
    isOnlineMode: boolean
  ) => { hitNpcId: string; remainingHealth: number; becameInactive: boolean } | null;
  syncServerNpcHealth: (
    snapshots: Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      health: number;
      maxHealth: number;
      healthVersion: number;
      isActive: boolean;
      respawnAtMs: number;
    }>
  ) => void;
  getInactiveCount: () => number;
  resetAllHealth: () => void;
}

/**
 * Builds the living world NPC Work & Routine AI System:
 * - Spawns scenic physical benches & registers seating slots (benches + poolside loungers)
 * - Populates Safehouse, Marina Pier, Sensory Park, Downtown Plaza & 100KM Circuit with 16 autonomous NPCs
 * - Drives realistic random jobs: walking, jogging/running, sitting on benches, working/inspecting, observing & waving!
 */
export function buildNPCWorkSystem(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  getTerrainElevation: (x: number, z: number) => number
): NPCWorkSystemResult {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.72, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.78 });

  const seats: SeatSlot[] = [];

  // 1. Place Physical World Benches across all 5 Districts
  // Safehouse Motor Court Overlook Benches (right near player spawn so you immediately see NPCs walk & sit!)
  buildBenchWithSeats(worldGroup, colliders, seats, 'safehouse_east', 'safehouse', 25.0, 3.25, 64.5, -Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'safehouse_west', 'safehouse', 2.2, 3.25, 62.5, Math.PI * 0.5, woodMat, steelMat);

  // Ocean Marina Pier Benches overlooking the Oceanic Predator 50 Superyacht & Sea
  buildBenchWithSeats(worldGroup, colliders, seats, 'marina_north', 'marina', -73.0, 1.2, 33.5, -Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'marina_south', 'marina', -73.0, 1.2, 51.0, -Math.PI * 0.5, woodMat, steelMat);

  // Safehouse Private Boat Dock Bench
  buildBenchWithSeats(worldGroup, colliders, seats, 'dock_bench', 'dock', -67.5, 1.0, 82.0, -Math.PI * 0.5, woodMat, steelMat);

  // Inclusive Sensory Park Promenade Benches
  const parkBench1Y = getTerrainElevation(-19.5, 25.5);
  const parkBench2Y = getTerrainElevation(-29.5, 34.5);
  buildBenchWithSeats(worldGroup, colliders, seats, 'park_east', 'park', -19.5, parkBench1Y, 25.5, -Math.PI * 0.75, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'park_west', 'park', -29.5, parkBench2Y, 34.5, Math.PI * 0.25, woodMat, steelMat);

  // Downtown Financial Plaza Benches
  const dtBench1Y = getTerrainElevation(37.5, -21.5);
  const dtBench2Y = getTerrainElevation(42.5, -15.0);
  buildBenchWithSeats(worldGroup, colliders, seats, 'downtown_1', 'downtown', 37.5, dtBench1Y, -21.5, Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'downtown_2', 'downtown', 42.5, dtBench2Y, -15.0, Math.PI, woodMat, steelMat);

  // 100KM Grand Racing Circuit Paddock Benches
  const trBench1Y = getTerrainElevation(248.5, 21.5);
  const trBench2Y = getTerrainElevation(271.5, 21.5);
  buildBenchWithSeats(worldGroup, colliders, seats, 'track_west', 'track', 248.5, trBench1Y, 21.5, Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'track_east', 'track', 271.5, trBench2Y, 21.5, -Math.PI * 0.5, woodMat, steelMat);

  // Wano Coastal Dojo Sanctuary Zen Courtyard Benches
  buildBenchWithSeats(worldGroup, colliders, seats, 'wano_west', 'wano', 72.5, 4.2, 117.5, Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'wano_east', 'wano', 91.5, 4.2, 117.5, -Math.PI * 0.5, woodMat, steelMat);

  // Mount Chiliad Tactical Airbase & ATV Park Overlook Benches
  buildBenchWithSeats(worldGroup, colliders, seats, 'airbase_north', 'airbase', 107.5, 3.6, -128.5, Math.PI * 0.5, woodMat, steelMat);
  buildBenchWithSeats(worldGroup, colliders, seats, 'airbase_south', 'airbase', 112.5, 3.6, -145.5, 0, woodMat, steelMat);

  // 2. Define District Activity Zones (Walk/Run Waypoints + Role Work Stations)
  const zones = new Map<string, NPCZoneBounds>();
  const addZone = (z: NPCZoneBounds) => zones.set(z.id, z);

  addZone({
    id: 'safehouse',
    minX: -2.0,
    maxX: 27.0,
    minZ: 51.0,
    maxZ: 75.0,
    fixedY: 3.25,
    waypoints: [
      { x: 5.5, z: 54.0 },
      { x: 14.5, z: 53.5 },
      { x: 23.0, z: 54.5 },
      { x: 23.2, z: 60.5 },
      { x: 22.8, z: 68.5 },
      { x: 15.0, z: 72.5 },
      { x: 7.5, z: 71.0 },
      { x: 1.8, z: 67.5 },
      { x: 4.5, z: 62.0 },
    ],
    workSpots: [
      { x: 13.0, z: 73.8, yaw: Math.PI, variant: 1 },          // Villa security comms check
      { x: 0.4, z: 68.2, yaw: -Math.PI * 0.65, variant: 1 },   // Helipad perimeter watch
      { x: 21.4, z: 58.2, yaw: -Math.PI * 0.5, variant: 0 },   // Inspect Kawasaki Ninja S2R
      { x: 6.4, z: 58.0, yaw: Math.PI * 0.5, variant: 0 },     // Inspect BMW M5 Competition
      { x: 14.5, z: 52.8, yaw: Math.PI, variant: 2 },          // Motor court stretch / warmup
    ],
  });

  addZone({
    id: 'marina',
    minX: -83.5,
    maxX: -72.5,
    minZ: 18.0,
    maxZ: 68.0,
    fixedY: 1.2,
    waypoints: [
      { x: -78.0, z: 22.0 },
      { x: -76.5, z: 32.0 },
      { x: -78.5, z: 42.0 },
      { x: -76.5, z: 52.0 },
      { x: -78.0, z: 63.0 },
    ],
    workSpots: [
      { x: -81.5, z: 40.5, yaw: -Math.PI * 0.5, variant: 1 }, // Lookout over Oceanic Predator Yacht
      { x: -81.2, z: 28.0, yaw: -Math.PI * 0.5, variant: 0 }, // Check pier mooring lines
      { x: -77.0, z: 58.0, yaw: Math.PI * 0.2, variant: 2 },  // Boardwalk stretch
    ],
  });

  addZone({
    id: 'dock',
    minX: -76.5,
    maxX: -67.0,
    minZ: 79.5,
    maxZ: 92.5,
    fixedY: 1.0,
    waypoints: [
      { x: -71.5, z: 81.5 },
      { x: -74.0, z: 86.5 },
      { x: -70.0, z: 90.5 },
    ],
    workSpots: [
      { x: -74.5, z: 88.0, yaw: -Math.PI * 0.5, variant: 1 }, // Inspect Sovereign 50 Yacht
      { x: -69.5, z: 84.5, yaw: -Math.PI * 0.35, variant: 0 },
    ],
  });

  addZone({
    id: 'park',
    minX: -36.0,
    maxX: -14.0,
    minZ: 18.0,
    maxZ: 42.0,
    waypoints: [
      { x: -18.0, z: 22.0 },
      { x: -24.5, z: 20.5 },
      { x: -32.0, z: 25.0 },
      { x: -33.0, z: 33.5 },
      { x: -25.0, z: 38.5 },
      { x: -17.5, z: 32.0 },
    ],
    workSpots: [
      { x: -24.0, z: 29.0, yaw: 0.4, variant: 2 },             // Park fitness warmup
      { x: -28.0, z: 24.0, yaw: Math.PI * 0.6, variant: 0 },   // Park floral inspection
    ],
  });

  addZone({
    id: 'downtown',
    minX: 34.0,
    maxX: 52.0,
    minZ: -33.0,
    maxZ: -12.0,
    waypoints: [
      { x: 37.0, z: -15.0 },
      { x: 45.0, z: -15.5 },
      { x: 49.5, z: -22.0 },
      { x: 43.0, z: -29.0 },
      { x: 37.0, z: -27.5 },
    ],
    workSpots: [
      { x: 43.0, z: -24.5, yaw: Math.PI * 0.45, variant: 0 },  // Inspect BMW M5 CS
      { x: 38.5, z: -18.0, yaw: -Math.PI * 0.65, variant: 1 }, // Downtown HQ security check
    ],
  });

  addZone({
    id: 'track',
    minX: 246.0,
    maxX: 274.0,
    minZ: 6.0,
    maxZ: 28.0,
    waypoints: [
      { x: 250.5, z: 11.0 },
      { x: 250.5, z: 24.0 },
      { x: 260.0, z: 25.5 },
      { x: 269.5, z: 23.0 },
      { x: 269.5, z: 11.0 },
    ],
    workSpots: [
      { x: 253.0, z: 16.5, yaw: Math.PI * 0.5, variant: 0 },   // Pit check on BMW M5 Track Edition
      { x: 267.0, z: 16.5, yaw: -Math.PI * 0.5, variant: 0 },  // Pit check on Kawasaki Ninja GP
      { x: 269.5, z: 20.5, yaw: -Math.PI * 0.55, variant: 1 }, // VIP Track Security radio
    ],
  });

  // Wano Coastal Dojo & Vermilion Torii Sanctuary Zone
  addZone({
    id: 'wano',
    minX: 66.5,
    maxX: 97.5,
    minZ: 108.5,
    maxZ: 135.5,
    fixedY: 4.2,
    waypoints: [
      { x: 82.0, z: 111.5 },
      { x: 75.5, z: 114.5 },
      { x: 88.5, z: 114.5 },
      { x: 74.5, z: 121.5 },
      { x: 89.5, z: 121.5 },
      { x: 82.0, z: 119.0 },
    ],
    workSpots: [
      { x: 82.0, z: 116.0, yaw: 0, variant: 2 },             // Sword stance / martial warmup before Dojo
      { x: 76.5, z: 112.5, yaw: Math.PI * 0.2, variant: 1 }, // Torii Gate lookout
      { x: 87.5, z: 120.5, yaw: -Math.PI * 0.4, variant: 0 }, // Inspect Zen stone lantern
    ],
  });

  // Mount Chiliad Tactical Airbase & Off-Road ATV Park Zone
  addZone({
    id: 'airbase',
    minX: 98.0,
    maxX: 136.0,
    minZ: -151.0,
    maxZ: -119.0,
    fixedY: 3.6,
    waypoints: [
      { x: 104.5, z: -124.5 },
      { x: 112.0, z: -126.5 },
      { x: 112.5, z: -136.0 },
      { x: 111.0, z: -144.0 },
      { x: 122.0, z: -124.5 },
    ],
    workSpots: [
      { x: 113.5, z: -138.0, yaw: Math.PI * 0.5, variant: 1 },  // Kamov Ka-60 Helipad tactical guard
      { x: 104.0, z: -124.0, yaw: -Math.PI * 0.5, variant: 0 }, // Yamaha Raptor ATV inspection
      { x: 110.5, z: -147.0, yaw: 0, variant: 1 },              // Radar tower comms check
    ],
  });

  const sampleZoneY = (zone: NPCZoneBounds, x: number, z: number): number => {
    return zone.fixedY !== undefined ? zone.fixedY : getTerrainElevation(x, z);
  };

  // 3. Spawn 16 Autonomous NPCs with Distinct Initial Tasks (Walk, Run, Sit, Work!)
  const npcSpecs: Array<{
    modelId: UploadedCharacterModelId;
    zoneId: string;
    x: number;
    z: number;
    initialJob: NPCJobType;
    canWave?: boolean;
  }> = [
    // Safehouse Estate (5 lively NPCs immediately visible when spawning — including Wano Kimono Luffy!)
    { modelId: 'soldier', zoneId: 'safehouse', x: 13.0, z: 73.5, initialJob: 'walk' },
    { modelId: 'soldier', zoneId: 'safehouse', x: 1.5, z: 67.5, initialJob: 'work' },
    { modelId: 'maxim', zoneId: 'safehouse', x: 22.8, z: 58.6, initialJob: 'sit' },
    { modelId: 'luffy', zoneId: 'safehouse', x: 5.2, z: 55.0, initialJob: 'run', canWave: true },
    { modelId: 'luffy_wano', zoneId: 'safehouse', x: 19.5, z: 65.0, initialJob: 'walk', canWave: true },

    // Ocean Marina Pier (3 lively NPCs strolling, jogging, sitting & waving by the Superyacht!)
    { modelId: 'luffy', zoneId: 'marina', x: -77.0, z: 41.0, initialJob: 'work', canWave: true },
    { modelId: 'maxim', zoneId: 'marina', x: -75.5, z: 33.5, initialJob: 'sit' },
    { modelId: 'soldier', zoneId: 'marina', x: -78.0, z: 56.0, initialJob: 'walk' },

    // Safehouse Private Boat Dock (1 Pirate Lookout)
    { modelId: 'luffy_wano', zoneId: 'dock', x: -70.0, z: 84.5, initialJob: 'walk', canWave: true },

    // Inclusive Sensory Park (3 joggers, strollers & bench relaxers)
    { modelId: 'maxim', zoneId: 'park', x: -24.0, z: 21.5, initialJob: 'run' },
    { modelId: 'luffy', zoneId: 'park', x: -20.5, z: 26.5, initialJob: 'sit', canWave: true },
    { modelId: 'soldier', zoneId: 'park', x: -32.0, z: 32.0, initialJob: 'walk' },

    // Downtown Financial Center Plaza (2 active NPCs)
    { modelId: 'soldier', zoneId: 'downtown', x: 38.5, z: -18.5, initialJob: 'work' },
    { modelId: 'maxim', zoneId: 'downtown', x: 42.5, z: -24.5, initialJob: 'walk' },

    // 100KM Grand Racing Circuit Paddock (3 pit-crew / security / bench NPCs)
    { modelId: 'maxim', zoneId: 'track', x: 251.5, z: 17.5, initialJob: 'work' },
    { modelId: 'soldier', zoneId: 'track', x: 269.0, z: 18.0, initialJob: 'walk' },
    { modelId: 'luffy', zoneId: 'track', x: 250.0, z: 22.0, initialJob: 'sit', canWave: true },

    // Wano Coastal Dojo & Torii Sanctuary (3 NPCs — Wano Samurai Luffy dojo masters & trainee)
    { modelId: 'luffy_wano', zoneId: 'wano', x: 82.0, z: 116.0, initialJob: 'work', canWave: true },
    { modelId: 'luffy_wano', zoneId: 'wano', x: 74.0, z: 118.0, initialJob: 'sit', canWave: true },
    { modelId: 'maxim', zoneId: 'wano', x: 88.0, z: 115.0, initialJob: 'run' },

    // Mount Chiliad Tactical Airbase & Off-Road ATV Park (3 NPCs — Ka-60 guards & Raptor mechanic)
    { modelId: 'soldier', zoneId: 'airbase', x: 113.5, z: -138.0, initialJob: 'work' },
    { modelId: 'soldier', zoneId: 'airbase', x: 111.5, z: -144.0, initialJob: 'walk' },
    { modelId: 'maxim', zoneId: 'airbase', x: 104.0, z: -124.5, initialJob: 'work' },
  ];

  const npcs: AutonomousNPC[] = [];

  const releaseSeat = (npc: AutonomousNPC) => {
    if (npc.reservedSeat && npc.reservedSeat.occupiedBy === npc.id) {
      npc.reservedSeat.occupiedBy = null;
    }
    npc.reservedSeat = null;
  };

  const assignRandomJob = (npc: AutonomousNPC, forcedJob?: NPCJobType) => {
    releaseSeat(npc);
    const zone = zones.get(npc.zoneId);
    if (!zone) return;

    // Pick a weighted random work activity (Walking, Running/Jogging, Sitting on bench, Working, Observing)
    let chosen: NPCJobType = forcedJob ?? 'walk';
    if (!forcedJob) {
      const r = Math.random();
      if (r < 0.34) chosen = 'walk';
      else if (r < 0.56) chosen = 'sit';
      else if (r < 0.74) chosen = 'work';
      else if (r < 0.90) chosen = 'run';
      else chosen = 'observe';
    }

    // If 'sit' was chosen, look for a free bench slot in this zone; fallback to walk if all benches are full
    if (chosen === 'sit') {
      const freeSeats = seats.filter((s) => s.zoneId === npc.zoneId && s.occupiedBy === null);
      if (freeSeats.length > 0) {
        const seat = freeSeats[Math.floor(Math.random() * freeSeats.length)];
        seat.occupiedBy = npc.id;
        npc.reservedSeat = seat;
        npc.job = 'sit';
        npc.subState = 'traveling';
        npc.isRunningJob = false;
        npc.moveSpeed = 1.95 + Math.random() * 0.35;
        npc.targetPos.copy(seat.approachPos);
        npc.targetYaw = seat.facingYaw;
        npc.jobTimer = 11 + Math.random() * 14; // Sit & relax for 11–25 seconds
        npc.stuckTimer = 0;
        npc.lastProgressPos.copy(npc.position);
        return;
      }
      chosen = 'walk';
    }

    if (chosen === 'work' && zone.workSpots.length > 0) {
      const spot = zone.workSpots[Math.floor(Math.random() * zone.workSpots.length)];
      npc.job = 'work';
      npc.subState = 'traveling';
      npc.isRunningJob = false;
      npc.moveSpeed = 2.0 + Math.random() * 0.4;
      npc.targetPos.set(spot.x, sampleZoneY(zone, spot.x, spot.z), spot.z);
      npc.targetYaw = spot.yaw;
      npc.workVariant = spot.variant;
      npc.jobTimer = 7 + Math.random() * 9;
      npc.stuckTimer = 0;
      npc.lastProgressPos.copy(npc.position);
      return;
    }

    if (chosen === 'observe') {
      npc.job = 'observe';
      npc.subState = 'performing';
      npc.isRunningJob = false;
      npc.moveSpeed = 0;
      npc.targetYaw = npc.yaw + (Math.random() - 0.5) * 1.4;
      npc.jobTimer = 3.5 + Math.random() * 4.5;
      return;
    }

    // Walk or Run to a random waypoint at least 4m away
    const candidates = zone.waypoints.filter(
      (wp) => Math.hypot(wp.x - npc.position.x, wp.z - npc.position.z) > 4.0
    );
    const pool = candidates.length > 0 ? candidates : zone.waypoints;
    const wp = pool[Math.floor(Math.random() * pool.length)];
    const jitterX = (Math.random() - 0.5) * 1.8;
    const jitterZ = (Math.random() - 0.5) * 1.8;
    const tx = THREE.MathUtils.clamp(wp.x + jitterX, zone.minX, zone.maxX);
    const tz = THREE.MathUtils.clamp(wp.z + jitterZ, zone.minZ, zone.maxZ);

    npc.job = chosen;
    npc.subState = 'traveling';
    npc.isRunningJob = chosen === 'run';
    npc.moveSpeed = chosen === 'run' ? 4.3 + Math.random() * 1.15 : 1.75 + Math.random() * 0.55;
    npc.targetPos.set(tx, sampleZoneY(zone, tx, tz), tz);
    npc.targetYaw = Math.atan2(tx - npc.position.x, tz - npc.position.z);
    npc.jobTimer = 1.5 + Math.random() * 2.5; // Brief pause on arrival before next task
    npc.stuckTimer = 0;
    npc.lastProgressPos.copy(npc.position);
  };

  const respawnScheduler = new NpcRespawnScheduler(NPC_RESPAWN_DELAY_MS);
  const npcById = new Map<string, AutonomousNPC>();

  const drawNpcHealthBar = (canvas: HTMLCanvasElement, hp: number, maxHp: number) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
    ctx.beginPath();
    ctx.roundRect(4, 6, canvas.width - 8, canvas.height - 12, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const fillW = Math.max(0, (canvas.width - 16) * ratio);
    ctx.fillStyle = ratio > 0.6 ? '#22c55e' : ratio > 0.3 ? '#facc15' : '#ef4444';
    ctx.beginPath();
    ctx.roundRect(8, 10, fillW, canvas.height - 20, 5);
    ctx.fill();
  };

  npcSpecs.forEach((spec, idx) => {
    const zone = zones.get(spec.zoneId);
    if (!zone) return;
    const y = sampleZoneY(zone, spec.x, spec.z);

    const group = new THREE.Group();
    group.name = `WorkNPC_${spec.modelId}_${idx}`;
    group.position.set(spec.x, y, spec.z);
    const shadowDisc = createCharacterShadowDisc();
    group.add(shadowDisc);

    // Lightweight proximity-culled health bar sprite (only visible when damaged & nearby)
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 128;
    hpCanvas.height = 28;
    drawNpcHealthBar(hpCanvas, DEFAULT_MAX_HEALTH, DEFAULT_MAX_HEALTH);
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    const hpMat = new THREE.SpriteMaterial({ map: hpTex, transparent: true, depthTest: false });
    const hpSprite = new THREE.Sprite(hpMat);
    hpSprite.position.set(0, 2.25, 0);
    hpSprite.scale.set(1.2, 0.24, 1);
    hpSprite.visible = false;
    group.add(hpSprite);

    worldGroup.add(group);

    const npc: AutonomousNPC = {
      id: `npc_${idx}`,
      modelId: spec.modelId,
      zoneId: spec.zoneId,
      group,
      shadowDisc,
      healthBarSprite: hpSprite,
      healthBarCanvas: hpCanvas,
      healthBarTex: hpTex,
      lastRenderedHp: DEFAULT_MAX_HEALTH,
      health: new HealthComponent(DEFAULT_MAX_HEALTH),
      lastValidPos: new THREE.Vector3(spec.x, y, spec.z),
      position: new THREE.Vector3(spec.x, y, spec.z),
      yaw: (idx * 1.1) % (Math.PI * 2),
      speed: 0,
      walkCycle: idx * 1.7,
      phaseOffset: idx * 1.37,
      job: spec.initialJob,
      subState: 'traveling',
      jobTimer: 4,
      targetPos: new THREE.Vector3(spec.x, y, spec.z),
      targetYaw: 0,
      workVariant: idx % 3,
      reservedSeat: null,
      moveSpeed: 2.0,
      isRunningJob: spec.initialJob === 'run',
      canWave: !!spec.canWave,
      stuckTimer: 0,
      lastProgressPos: new THREE.Vector3(spec.x, y, spec.z),
    };

    assignRandomJob(npc, spec.initialJob);
    if (spec.initialJob === 'sit' && npc.reservedSeat) {
      npc.position.copy(npc.reservedSeat.seatPos);
      npc.lastValidPos.copy(npc.position);
      npc.yaw = npc.reservedSeat.facingYaw;
      npc.subState = 'performing';
      group.position.copy(npc.position);
      group.rotation.y = npc.yaw;
    }

    npcs.push(npc);
    npcById.set(npc.id, npc);
  });

  // 4. Per-Frame Autonomous NPC Routine, Locomotion & Biomechanical Gait Update (Quality-Aware LOD)
  const npcModelRequested = new Set<string>();
  let lodFrame = 0;
  const update = (
    time: number,
    delta: number,
    playerPos: THREE.Vector3,
    quality: GraphicsQuality = 'medium'
  ) => {
    lodFrame++;
    const baseDt = Math.min(delta, 0.05);
    const resolvedQ = quality === 'auto' ? 'medium' : quality;
    const maxCullSq =
      resolvedQ === 'ultra_low'
        ? 5625
        : resolvedQ === 'low'
        ? 9025
        : resolvedQ === 'medium'
        ? 18225
        : 28900; // 75m / 95m / 135m / 170m
    const halfRateSq =
      resolvedQ === 'ultra_low'
        ? 625
        : resolvedQ === 'low'
        ? 1156
        : resolvedQ === 'medium'
        ? 3025
        : 999999;

    // Centralized 60-second automatic NPC respawn tick (offline authoritative)
    const nowWallMs = Date.now();
    const readyRespawns = respawnScheduler.tick(nowWallMs, (lx, ly, lz) =>
      findNearestUnobstructedPosition(
        lx,
        ly,
        lz,
        (cx, cy, cz) => {
          for (let c = 0; c < colliders.length; c++) {
            const b = colliders[c];
            if (cy + 0.2 < b.max.y && cy + 1.7 > b.min.y && cx >= b.min.x - 0.5 && cx <= b.max.x + 0.5 && cz >= b.min.z - 0.5 && cz <= b.max.z + 0.5) {
              return true;
            }
          }
          return false;
        },
        (cx, cz) => getTerrainElevation(cx, cz)
      )
    );
    for (let r = 0; r < readyRespawns.length; r++) {
      const item = readyRespawns[r];
      const npc = npcById.get(item.npcId);
      if (!npc) continue;
      npc.health.respawn();
      npc.position.set(item.x, item.y, item.z);
      npc.lastValidPos.copy(npc.position);
      npc.yaw = item.yaw;
      npc.group.position.copy(npc.position);
      npc.group.rotation.y = npc.yaw;
      assignRandomJob(npc);
    }

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const zone = zones.get(npc.zoneId);
      if (!zone) continue;

      const dxP = playerPos.x - npc.position.x;
      const dzP = playerPos.z - npc.position.z;
      const distPlayerSq = dxP * dxP + dzP * dzP;

      // Distance culling & visibility toggle for rock-solid FPS on low-config devices
      if (distPlayerSq > maxCullSq) {
        npc.group.visible = false;
        continue;
      }
      npc.group.visible = true;

      // Update proximity-culled NPC health bar (visible only when damaged & within 28m)
      const showHpBar =
        npc.health.isActive &&
        npc.health.currentHealth < npc.health.maxHealth &&
        distPlayerSq < 28 * 28;
      npc.healthBarSprite.visible = showHpBar;
      if (showHpBar && npc.lastRenderedHp !== npc.health.currentHealth) {
        npc.lastRenderedHp = npc.health.currentHealth;
        drawNpcHealthBar(npc.healthBarCanvas, npc.health.currentHealth, npc.health.maxHealth);
        npc.healthBarTex.needsUpdate = true;
      }

      // Proximity-triggered lazy GLB load (avoids downloading distant zone character models at startup)
      if (!npc.instance && !npcModelRequested.has(npc.id)) {
        npcModelRequested.add(npc.id);
        createCharacterInstance(npc.modelId)
          .then((instance) => {
            npc.instance = instance;
            npc.group.add(instance.root);
          })
          .catch(() => {
            // Non-fatal fallback
          });
      }

      // Half/third-rate staggered update for mid-distance NPCs on lower quality tiers
      let dt = baseDt;
      if (resolvedQ === 'ultra_low' && distPlayerSq > halfRateSq) {
        if ((lodFrame + i) % 3 !== 0) continue;
        dt = Math.min(baseDt * 3, 0.1);
      } else if (distPlayerSq > halfRateSq) {
        if (((lodFrame + i) & 1) === 1) continue;
        dt = Math.min(baseDt * 2, 0.08);
      }

      // Inactive NPC (0 HP): rest peacefully on ground until 60s automatic respawn
      if (!npc.health.isActive) {
        npc.speed = 0;
        npc.shadowDisc.visible = false;
        npc.group.position.copy(npc.position);
        npc.group.rotation.y = npc.yaw;
        if (npc.instance) {
          applyCharacterPose(
            npc.instance,
            {
              mode: 'inactive',
              time: time + npc.phaseOffset,
              walkCycle: npc.walkCycle,
              speedRatio: 0,
              isSprinting: false,
              slopeLean: 0,
              steerAngle: 0,
              landingImpact: 0,
              lookYaw: 0,
              workVariant: npc.workVariant,
            },
            dt
          );
        }
        continue;
      }

      let poseMode: CharacterPoseMode = 'idle';
      let lookYaw = 0;
      let slopeLean = 0;

      if (npc.subState === 'traveling') {
        const dx = npc.targetPos.x - npc.position.x;
        const dz = npc.targetPos.z - npc.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.42) {
          npc.speed = THREE.MathUtils.damp(npc.speed, 0, 14, dt);
          if (npc.job === 'sit' && npc.reservedSeat) {
            npc.subState = 'performing';
            npc.position.lerp(npc.reservedSeat.seatPos, 1);
            npc.yaw = npc.reservedSeat.facingYaw;
          } else if (npc.job === 'work') {
            npc.subState = 'performing';
          } else {
            npc.subState = 'performing';
            npc.job = 'observe';
          }
        } else {
          let dirX = dx / dist;
          let dirZ = dz / dist;

          if (distPlayerSq < 3.2 && distPlayerSq > 0.01) {
            const pDist = Math.sqrt(distPlayerSq);
            const push = (1.8 - pDist) / 1.8;
            dirX -= (dxP / pDist) * push * 1.4;
            dirZ -= (dzP / pDist) * push * 1.4;
          }
          for (let j = 0; j < npcs.length; j++) {
            if (i === j) continue;
            const other = npcs[j];
            if (!other.health.isActive) continue;
            const ox = npc.position.x - other.position.x;
            const oz = npc.position.z - other.position.z;
            const odSq = ox * ox + oz * oz;
            if (odSq < 2.25 && odSq > 0.001) {
              const od = Math.sqrt(odSq);
              const sep = (1.5 - od) / 1.5;
              dirX += (ox / od) * sep * 1.25;
              dirZ += (oz / od) * sep * 1.25;
            }
          }

          const dirLen = Math.hypot(dirX, dirZ);
          if (dirLen > 0.01) {
            dirX /= dirLen;
            dirZ /= dirLen;
          }

          const arriveFactor = dist < 1.8 ? Math.max(0.32, dist / 1.8) : 1.0;
          const desiredSpeed = npc.moveSpeed * arriveFactor;
          npc.speed = THREE.MathUtils.damp(npc.speed, desiredSpeed, 8.5, dt);

          const desiredYaw = Math.atan2(dirX, dirZ);
          let yawDiff = desiredYaw - npc.yaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          npc.yaw += yawDiff * Math.min(1, dt * (npc.isRunningJob ? 9.5 : 6.8));

          let nextX = THREE.MathUtils.clamp(npc.position.x + Math.sin(npc.yaw) * npc.speed * dt, zone.minX, zone.maxX);
          let nextZ = THREE.MathUtils.clamp(npc.position.z + Math.cos(npc.yaw) * npc.speed * dt, zone.minZ, zone.maxZ);
          const curY = npc.position.y;
          const npcRadius = 0.46;

          for (let pass = 0; pass < 2; pass++) {
            for (let c = 0; c < colliders.length; c++) {
              const box = colliders[c];
              if (curY + 0.18 >= box.max.y || curY + 1.75 <= box.min.y) continue;
              const minX = box.min.x - npcRadius;
              const maxX = box.max.x + npcRadius;
              const minZ = box.min.z - npcRadius;
              const maxZ = box.max.z + npcRadius;
              if (nextX >= minX && nextX <= maxX && nextZ >= minZ && nextZ <= maxZ) {
                const pL = Math.abs(nextX - minX);
                const pR = Math.abs(maxX - nextX);
                const pT = Math.abs(nextZ - minZ);
                const pB = Math.abs(maxZ - nextZ);
                const m = Math.min(pL, pR, pT, pB);
                if (m === pL) nextX = minX;
                else if (m === pR) nextX = maxX;
                else if (m === pT) nextZ = minZ;
                else nextZ = maxZ;
              }
            }
          }

          const nextY = sampleZoneY(zone, nextX, nextZ);

          npc.position.set(nextX, THREE.MathUtils.damp(curY, nextY, 14, dt), nextZ);
          npc.lastValidPos.copy(npc.position);
          slopeLean = THREE.MathUtils.clamp((nextY - curY) / Math.max(0.05, npc.speed * dt), -0.25, 0.35);

          const strideFreq = npc.isRunningJob ? 2.85 : 3.35;
          npc.walkCycle += npc.speed * strideFreq * dt;
          poseMode = 'move';

          npc.stuckTimer += dt;
          if (npc.stuckTimer > 3.5) {
            if (npc.position.distanceToSquared(npc.lastProgressPos) < 0.35) {
              assignRandomJob(npc);
            } else {
              npc.stuckTimer = 0;
              npc.lastProgressPos.copy(npc.position);
            }
          }
        }
      } else {
        npc.speed = THREE.MathUtils.damp(npc.speed, 0, 14, dt);
        npc.jobTimer -= dt;

        if (npc.job === 'sit' && npc.reservedSeat) {
          npc.position.lerp(npc.reservedSeat.seatPos, Math.min(1, dt * 8));
          let yDiff = npc.reservedSeat.facingYaw - npc.yaw;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          npc.yaw += yDiff * Math.min(1, dt * 7);
          poseMode = 'sit';

          if (distPlayerSq < 121) {
            const toPlayer = Math.atan2(dxP, dzP) - npc.yaw;
            const norm = Math.atan2(Math.sin(toPlayer), Math.cos(toPlayer));
            lookYaw = THREE.MathUtils.clamp(norm, -0.68, 0.68);
          }

          if (npc.jobTimer <= 0) {
            npc.position.copy(npc.reservedSeat.approachPos);
            npc.lastValidPos.copy(npc.position);
            assignRandomJob(npc);
          }
        } else {
          let targetFacing = npc.targetYaw;
          const playerVeryNear = distPlayerSq < 56;

          if (playerVeryNear) {
            targetFacing = Math.atan2(dxP, dzP);
          }

          let yDiff = targetFacing - npc.yaw;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          npc.yaw += yDiff * Math.min(1, dt * 4.5);

          if (playerVeryNear && npc.canWave) {
            poseMode = 'wave';
            lookYaw = THREE.MathUtils.clamp(yDiff * 0.5, -0.5, 0.5);
          } else if (npc.job === 'work') {
            poseMode = 'work';
            lookYaw = playerVeryNear ? THREE.MathUtils.clamp(yDiff * 0.5, -0.5, 0.5) : 0;
          } else {
            poseMode = 'idle';
            lookYaw = playerVeryNear ? THREE.MathUtils.clamp(yDiff * 0.6, -0.6, 0.6) : 0;
          }

          if (npc.jobTimer <= 0) {
            assignRandomJob(npc);
          }
        }
      }

      npc.group.position.copy(npc.position);
      npc.group.rotation.y = npc.yaw;
      npc.shadowDisc.visible = poseMode !== 'sit';

      if (npc.instance) {
        const speedRatio = npc.isRunningJob
          ? THREE.MathUtils.clamp(npc.speed / 5.2, 0.45, 1.0)
          : THREE.MathUtils.clamp(npc.speed / 4.2, 0, 0.52);

        applyCharacterPose(
          npc.instance,
          {
            mode: poseMode,
            time: time + npc.phaseOffset,
            walkCycle: npc.walkCycle,
            speedRatio,
            isSprinting: npc.isRunningJob && npc.speed > 3.1,
            slopeLean,
            steerAngle: 0,
            landingImpact: 0,
            lookYaw,
            workVariant: npc.workVariant,
          },
          dt
        );
      }
    }
  };

  const applyPlayerStrike = (
    origin: THREE.Vector3,
    forwardX: number,
    forwardZ: number,
    rangeM: number,
    damage: number,
    isOnlineMode: boolean
  ): { hitNpcId: string; remainingHealth: number; becameInactive: boolean } | null => {
    let bestNpc: AutonomousNPC | null = null;
    let bestDist = rangeM;

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (!npc.health.isActive) continue;
      const dx = npc.position.x - origin.x;
      const dz = npc.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist) continue;
      // Forward hemisphere check (or very close <1.4m)
      if (dist > 1.4) {
        const dot = (dx * forwardX + dz * forwardZ) / dist;
        if (dot < 0.1) continue;
      }
      bestDist = dist;
      bestNpc = npc;
    }

    if (!bestNpc) return null;

    if (isOnlineMode) {
      // In online mode, server is authoritative — return hit target ID so client notifies server
      return {
        hitNpcId: bestNpc.id,
        remainingHealth: bestNpc.health.currentHealth,
        becameInactive: false,
      };
    }

    const nowMs = Date.now();
    const res = bestNpc.health.applyDamage(damage, nowMs);
    if (res.becameInactive) {
      releaseSeat(bestNpc);
      respawnScheduler.schedule(
        bestNpc.id,
        bestNpc.modelId,
        bestNpc.lastValidPos.x,
        bestNpc.lastValidPos.y,
        bestNpc.lastValidPos.z,
        bestNpc.yaw,
        nowMs
      );
    }
    return {
      hitNpcId: bestNpc.id,
      remainingHealth: res.health,
      becameInactive: res.becameInactive,
    };
  };

  const syncServerNpcHealth = (
    snapshots: Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      health: number;
      maxHealth: number;
      healthVersion: number;
      isActive: boolean;
      respawnAtMs: number;
    }>
  ) => {
    const nowMs = Date.now();
    for (let i = 0; i < snapshots.length; i++) {
      const s = snapshots[i];
      const npc = npcById.get(s.id);
      if (!npc) continue;
      const res = npc.health.applyAuthoritativeState(
        s.health,
        s.maxHealth,
        s.isActive,
        s.healthVersion,
        nowMs
      );
      if (res.becameInactive) {
        releaseSeat(npc);
      } else if (res.becameActive) {
        npc.position.set(s.x, s.y, s.z);
        npc.lastValidPos.copy(npc.position);
        npc.yaw = s.yaw;
        npc.group.position.copy(npc.position);
        npc.group.rotation.y = npc.yaw;
        assignRandomJob(npc);
      }
    }
  };

  const getInactiveCount = (): number => {
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      if (!npcs[i].health.isActive) count++;
    }
    return count;
  };

  const resetAllHealth = () => {
    respawnScheduler.clear();
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      npc.health.reset();
      npc.lastRenderedHp = DEFAULT_MAX_HEALTH;
      npc.healthBarSprite.visible = false;
    }
  };

  return {
    update,
    applyPlayerStrike,
    syncServerNpcHealth,
    getInactiveCount,
    resetAllHealth,
  };
}
