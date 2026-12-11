/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MapBlip } from '../types';
import {
  createRealisticAsphaltTexture,
  createSidewalkConcreteTexture,
  createBuildingFacadeTexture
} from '../utils/proceduralTextures';
import { buildGrandRacingTrack, RaceTrackData } from './raceTrack';
import { buildNPCWorkSystem } from './npcSystem';

export interface InteractiveDoor {
  id: string;
  name: string;
  group: THREE.Group;
  doorLeafLeft: THREE.Group;
  doorLeafRight?: THREE.Group;
  position: THREE.Vector3;
  isOpen: boolean;
  currentProgress: number;
  targetProgress: number;
  type: 'swing' | 'slide' | 'garage';
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseHeight: number;
  isStair?: boolean;
  stairAxis?: 'z' | 'x';
  stairStartCoord?: number;
  stairEndCoord?: number;
  stairStartHeight?: number;
  stairEndHeight?: number;
}

export interface WorldProps {
  buildings: THREE.Mesh[];
  roads: THREE.Mesh[];
  vehicles: DriveableVehicle[];
  colliders: THREE.Box3[];
  blips: MapBlip[];
  doors: InteractiveDoor[];
  walkableSurfaces: WalkableSurface[];
  updateWaves?: (time: number, delta: number) => void;
  updateFish?: (time: number, delta: number) => void;
  updateNPCs?: (time: number, delta: number, playerPos: THREE.Vector3) => void;
  updateSeaAtmosphere?: (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyZenith: THREE.Color,
    skyHorizon: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
    ambientLevel: number
  ) => void;
  raceTrack?: RaceTrackData;
}

export interface DriveableVehicle {
  id: string;
  name: string;
  type: 'car' | 'rover' | 'bike' | 'atv' | 'boat' | 'helicopter';
  group: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftSteerPivot?: THREE.Group;
  frontRightSteerPivot?: THREE.Group;
  forkPivot?: THREE.Group;
  wheels: THREE.Object3D[];
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  heading: number; // radians
  speed: number;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  headlights: THREE.SpotLight[];
  // Dynamic Realism Physics
  steerAngle: number;
  suspensionPitch: number;
  suspensionRoll: number;
  suspensionBounce: number;
  terrainPitch?: number;
  terrainRoll?: number;
  gear: string;
  rpm: number;
  driftSlip: number;
  slipAngle: number;
  spinAngle?: number;
  leanAngle?: number;
  wheelieAngle?: number;
  // Marine Yacht Components
  radarDome?: THREE.Mesh;
  propellers?: THREE.Mesh[];
  // Helicopter Flight Components
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  rotorRpm?: number;
  targetRpm?: number;
  rotorAngle?: number;
  altitude?: number;
  verticalSpeed?: number;
  pitchAngle?: number;
  rollAngle?: number;
  searchlight?: THREE.SpotLight;
  isFlying?: boolean;
  isGrounded?: boolean;
}


// Configuration Interface for Downtown Enterable Infrastructure Buildings
export interface InfrastructureBuildingTheme {
  bx: number;
  bz: number;
  id: string;
  buildingName: string;
  signText: string;
  type: string;
  infrastructureRoomName: string;
  executiveRoomName: string;
  accentColor: number;
  floorColor: number;
  wallColor: number;
  towerHeight: number;
  blipColor: string;
  description: string;
}

// All 12 Downtown Buildings with Enterable Architecture & Infrastructure Rooms (Zero-Overlap City Block Grid)
export const INFRASTRUCTURE_BUILDING_THEMES: InfrastructureBuildingTheme[] = [
  // Column 1 (West Downtown Blocks: bx = -44)
  {
    bx: -44,
    bz: -88,
    id: 'bank_vault',
    buildingName: 'Bank of San Andreas Reserve Vault',
    signText: 'FEDERAL RESERVE & BULLION VAULT',
    type: 'bank_vault',
    infrastructureRoomName: 'Reinforced Bullion Vault',
    executiveRoomName: 'Financial Director War Room',
    accentColor: 0xf59e0b,
    floorColor: 0x0f172a,
    wallColor: 0x334155,
    towerHeight: 48,
    blipColor: '#f59e0b',
    description: 'High-security federal reserve bank with reinforced bullion vault, security laser grid, and financial command suite.'
  },
  {
    bx: -44,
    bz: -52,
    id: 'power_grid',
    buildingName: 'PowerGrid High-Voltage Substation',
    signText: 'HIGH-VOLTAGE POWER SUBSTATION',
    type: 'power_substation',
    infrastructureRoomName: 'Transformer & Switchgear Bay',
    executiveRoomName: 'SCADA Grid Dispatch Hub',
    accentColor: 0xeab308,
    floorColor: 0x1e293b,
    wallColor: 0x334155,
    towerHeight: 40,
    blipColor: '#eab308',
    description: 'City electrical substation with high-voltage transformers, hazard cages, circuit breakers, and grid dispatch.'
  },
  {
    bx: -44,
    bz: -16,
    id: 'metro_transit',
    buildingName: 'Metropolitan Transit Command',
    signText: 'METRO TRANSIT & RAIL DISPATCH',
    type: 'transit_command',
    infrastructureRoomName: 'Train Signaling & Rail Control',
    executiveRoomName: 'Rail Operations Command',
    accentColor: 0x3b82f6,
    floorColor: 0x1e293b,
    wallColor: 0x334155,
    towerHeight: 42,
    blipColor: '#3b82f6',
    description: 'Central transit operations with subway signaling telemetry, route board, and dispatcher stations.'
  },
  {
    bx: -44,
    bz: 20,
    id: 'maritime_port',
    buildingName: 'Port Authority Logistics Hub',
    signText: 'PACIFIC PORT & MARITIME HUB',
    type: 'maritime_logistics',
    infrastructureRoomName: 'Marine Radar & Berth Control',
    executiveRoomName: 'Harbor Master Telemetry Suite',
    accentColor: 0x14b8a6,
    floorColor: 0x0f172a,
    wallColor: 0x334155,
    towerHeight: 38,
    blipColor: '#14b8a6',
    description: 'Maritime logistics center featuring cargo radar arrays, customs clearance desk, and harbor telemetry.'
  },
  // Column 2 (Midtown Center Blocks: bx = -8)
  {
    bx: -8,
    bz: -88,
    id: 'telecom_station',
    buildingName: 'GlobeCom Satellite Exchange',
    signText: 'SATELLITE & TELECOM EXCHANGE',
    type: 'telecom_exchange',
    infrastructureRoomName: 'Optical Cross-Connect & Downlink',
    executiveRoomName: 'Satellite Telemetry NOC',
    accentColor: 0x06b6d4,
    floorColor: 0x0f172a,
    wallColor: 0x1e293b,
    towerHeight: 52,
    blipColor: '#06b6d4',
    description: 'Global telecommunications hub with fiber patch bays, satellite downlink model, and network telemetry.'
  },
  {
    bx: -8,
    bz: -52,
    id: 'water_plant',
    buildingName: 'Hydrological Pumping Plant',
    signText: 'CITY WATER & HYDRO-PUMP PLANT',
    type: 'water_plant',
    infrastructureRoomName: 'High-Pressure Pump Manifold',
    executiveRoomName: 'Hydrology Quality & Telemetry Lab',
    accentColor: 0x10b981,
    floorColor: 0x1e293b,
    wallColor: 0x334155,
    towerHeight: 36,
    blipColor: '#10b981',
    description: 'Municipal water facility with industrial pump turbines, pipe manifolds, valve stems, and quality lab.'
  },
  {
    bx: -8,
    bz: -16,
    id: 'emergency_ops',
    buildingName: 'Emergency Operations Command',
    signText: 'CITY EMERGENCY OPERATIONS HUB',
    type: 'emergency_command',
    infrastructureRoomName: '911 Crisis Dispatch & Alarm Hub',
    executiveRoomName: 'Tactical Crisis Command Center',
    accentColor: 0xef4444,
    floorColor: 0x09090b,
    wallColor: 0x1e293b,
    towerHeight: 44,
    blipColor: '#ef4444',
    description: 'Citywide 911 dispatch command center with tactical map display, alarm monitoring, and crisis war room.'
  },
  {
    bx: -8,
    bz: 20,
    id: 'district_energy',
    buildingName: 'District HVAC & Energy Plant',
    signText: 'METRO DISTRICT HVAC & ENERGY',
    type: 'district_energy',
    infrastructureRoomName: 'Industrial Chiller & Boiler Suite',
    executiveRoomName: 'Thermodynamic Automation Suite',
    accentColor: 0xf97316,
    floorColor: 0x1e293b,
    wallColor: 0x334155,
    towerHeight: 34,
    blipColor: '#f97316',
    description: 'District heating and cooling plant with centrifugal chillers, steam boilers, and climate automation.'
  },
  // Column 3 (East Financial & Tech Blocks: bx = 28)
  {
    bx: 28,
    bz: -88,
    id: 'biotech_cryo',
    buildingName: 'Biotech Dynamics Cryo Facility',
    signText: 'BIOTECH CRYO & GENE LAB',
    type: 'biotech_cryo',
    infrastructureRoomName: 'Cryogenic Containment & Specimen Vault',
    executiveRoomName: 'Genomics Sequencing Suite',
    accentColor: 0xa855f7,
    floorColor: 0x0f172a,
    wallColor: 0x1e293b,
    towerHeight: 46,
    blipColor: '#a855f7',
    description: 'Advanced biotechnology facility with glowing cryogenic containment pods, centrifuge lab, and gene suite.'
  },
  {
    bx: 28,
    bz: -52,
    id: 'robotics_depot',
    buildingName: 'CyberTech Robotics Depot',
    signText: 'ROBOTICS & AUTOMATION DEPOT',
    type: 'robotics_depot',
    infrastructureRoomName: 'Robotic Arm & Hydraulic Assembly',
    executiveRoomName: 'AI Firmware Calibration Hub',
    accentColor: 0xf59e0b,
    floorColor: 0x1e293b,
    wallColor: 0x334155,
    towerHeight: 38,
    blipColor: '#f59e0b',
    description: 'Automation depot with articulated robotic test rig, hydraulic diagnostics bench, and drone calibration.'
  },
  {
    bx: 28,
    bz: -16,
    id: 'cyberdyne_tech',
    buildingName: 'Cyberdyne Systems Tech HQ',
    signText: 'CYBERDYNE DATA & AI SERVER HUB',
    type: 'cyberdyne_tech',
    infrastructureRoomName: 'Mission-Critical Server Core',
    executiveRoomName: 'Executive War Room',
    accentColor: 0x38bdf8,
    floorColor: 0x0f172a,
    wallColor: 0x334155,
    towerHeight: 44,
    blipColor: '#38bdf8',
    description: 'Flagship datacenter with server rack banks, UPS battery systems, NOC workstation, and boardroom.'
  },
  {
    bx: 28,
    bz: 20,
    id: 'aerospace_radar',
    buildingName: 'AeroSpace Flight & Radar Center',
    signText: 'AEROSPACE RADAR & AVIONICS',
    type: 'aerospace_radar',
    infrastructureRoomName: 'Avionics Transceiver & Radar Bay',
    executiveRoomName: 'Air Traffic Surveillance Hub',
    accentColor: 0x60a5fa,
    floorColor: 0x0f172a,
    wallColor: 0x1e293b,
    towerHeight: 50,
    blipColor: '#60a5fa',
    description: 'Aerospace surveillance facility with radar sweep display, avionics rack systems, and flight tracking.'
  }
];

// Multi-Harmonic 3D Realistic Ocean Wave Swell Generator
export function getWaveHeight(x: number, z: number, time: number): number {
  const w1 = Math.sin(x * 0.042 + time * 1.7) * Math.cos(z * 0.035 + time * 1.3) * 0.35;
  const w2 = Math.sin(x * 0.085 - z * 0.065 + time * 2.4) * 0.16;
  const w3 = Math.cos((x + z) * 0.11 - time * 3.1) * 0.08;
  return w1 + w2 + w3;
}

// Shared Coastline Distance Function for City Island + Extended Eastern Parkland & 100km Racing Valley
// Coastline: West ocean/marina coast stays at x = -68; opposite East side extends to x = 6600 (z: -2800..2800)
export function getDistanceOutsideCoast(x: number, z: number): number {
  // Rect 1: Original City, Safehouse & Marina Coastal Zone (x: -68..160, z: -190..200)
  const dx1 = Math.max(0, -68 - x, x - 160);
  const dz1 = Math.max(0, -190 - z, z - 200);
  const d1 = Math.max(dx1, dz1);

  // Rect 2: Extended Eastern Parkland & 100+ KM Racing Valley (x: 150..6600, z: -2800..2800)
  const dx2 = Math.max(0, 150 - x, x - 6600);
  const dz2 = Math.max(0, -2800 - z, z - 2800);
  const d2 = Math.max(dx2, dz2);

  return Math.min(d1, d2);
}

// Topographical Island Elevation Generator (City Coast + Mountain + Extended Eastern 100km Racing Valley)
export function getTerrainElevation(x: number, z: number): number {
  const distOutsideCoast = getDistanceOutsideCoast(x, z);

  // If outside island perimeter: Submerged seabed in the Endless Sea
  if (distOutsideCoast > 0) {
    if (distOutsideCoast < 16) {
      // Sandy surf beach gently sloping down from 0.2m into the water
      const t = distOutsideCoast / 16;
      return 0.2 * (1.0 - t) - t * 0.9;
    }
    // Submerged deep oceanic shelf (down to -11.5m depth under waves for spacious underwater diving & marine exploration)
    return -0.9 - Math.min(10.6, (distOutsideCoast - 16) * 0.14);
  }

  // Inside the Island Landmass:
  // 1. Downtown City Center Grid & Street Blocks (Flat 0.2m elevation)
  if (x >= -70 && x <= 56 && z >= -115 && z <= 48) {
    return 0.2;
  }

  // 1B. Flat East Highway Corridor & 100km Track Start/Finish Paddock (x: 56..305, z: -45..50)
  if (x > 56 && x <= 305 && z >= -45 && z <= 50) {
    // Smooth blend from city elevation (0.2m) to racing paddock (0.4m)
    const t = Math.min(1, (x - 56) / 60);
    return 0.2 + t * 0.2;
  }

  // 2. Safehouse Estate Plateau (x: -20 to 38, z: 52 to 102) - Level 3.2m elevation
  if (x >= -20 && x <= 38 && z >= 52 && z <= 102) {
    return 3.2;
  }

  // Smooth Driveway Ramp connecting Street 4 (z: 38, y: 0.2) to Safehouse Motor Court (z: 52, y: 3.2)
  if (x >= 6 && x <= 30 && z > 38 && z < 52) {
    const t = (z - 38) / 14;
    return 0.2 + t * 3.0;
  }

  // 3. Mount Chiliad / Scenic Mountain Peak (x: 35..175, z: -135..35) — smooth drivable climb & descent!
  if (x > 35 && x < 175 && z > -135 && z < 35) {
    const distFromPeak = Math.hypot(x - 95, z - (-55));
    if (distFromPeak < 78) {
      // Smooth cosine dome mountain peak (~27m summit) ideal for car & human mountain climbing
      const u = 1.0 - distFromPeak / 78;
      const dome = Math.sin(u * Math.PI * 0.5);
      return 0.2 + dome * dome * 26.8;
    }
  }

  // 4. Extended Eastern Parkland & 100+ KM Grand Racing Valley (x > 160)
  if (x > 160) {
    // Smooth gently rolling motorsport parkland hills & alpine crests (0.4m to ~14m)
    // Taper gently to 0.4m near paddock (x < 320) and near outer coastline edges
    const paddockFade = Math.min(1, Math.max(0, (x - 280) / 240));
    const edgeDist = Math.min(6600 - x, 2800 - Math.abs(z));
    const coastFade = Math.min(1, Math.max(0, edgeDist / 160));
    const rollingHills =
      (Math.sin(x * 0.0022) * Math.cos(z * 0.0026) * 0.5 + 0.5) * 11.5 +
      (Math.sin(x * 0.0055 + z * 0.0045) * 0.5 + 0.5) * 4.2;
    return 0.4 + rollingHills * paddockFade * coastFade;
  }

  // 5. Wano Coastal Dojo Sanctuary Plateau (x: 82, z: 122) — Graded 4.2m scenic highland terrace
  const distWano = Math.hypot(x - 82, z - 122);
  if (distWano < 30) {
    const baseElev = 3.2 + Math.max(0, z - 110) * 0.02;
    if (distWano < 21) return 4.2;
    const t = (distWano - 21) / 9;
    const smooth = t * t * (3 - 2 * t);
    return 4.2 * (1 - smooth) + baseElev * smooth;
  }

  // 5B. Mount Chiliad Tactical Airbase & Off-Road ATV Park Plateau (x: 118, z: -136) — Graded 3.6m apron
  const distAirbase = Math.hypot(x - 118, z - (-136));
  if (distAirbase < 38) {
    const baseElev = 1.6;
    if (distAirbase < 27) return 3.6;
    const t = (distAirbase - 27) / 11;
    const smooth = t * t * (3 - 2 * t);
    return 3.6 * (1 - smooth) + baseElev * smooth;
  }

  // 5C. Safehouse Hill Slopes
  if (z > 50 && z <= 110 && x > -25 && x <= 160) {
    return 3.2;
  }

  // 6. Northern Park Valley (z < -100 to -190, x <= 160)
  if (z < -100) {
    const depth = Math.abs(z + 100);
    const coastProximity = Math.max(0, 1.0 - (Math.abs(z) - 100) / 90);
    return 0.2 + (depth * 0.03 + Math.sin(x * 0.03) * 1.4 + Math.cos(z * 0.03) * 1.2) * coastProximity;
  }

  // 7. Southern Park Highlands (z > 110 to 200, x <= 160)
  if (z > 110) {
    const depth = z - 110;
    const coastProximity = Math.max(0, 1.0 - (z - 110) / 90);
    return 3.2 + (depth * 0.025 + Math.sin(x * 0.03) * 1.4 + Math.cos(z * 0.035) * 1.2) * coastProximity;
  }

  // 8. Smooth Transition Foothills connecting City East Edge to Extended Parkland (x: 35..160)
  if (x > 35) {
    return 0.2 + Math.max(0, Math.sin(x * 0.025) * Math.cos(z * 0.025)) * 1.2;
  }

  return 0.2;
}

export function buildGTAWorld(scene: THREE.Scene): WorldProps {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'GTA_World';
  scene.add(worldGroup);

  const buildings: THREE.Mesh[] = [];
  const roads: THREE.Mesh[] = [];
  const colliders: THREE.Box3[] = [];
  const vehicles: DriveableVehicle[] = [];
  const doors: InteractiveDoor[] = [];
  const walkableSurfaces: WalkableSurface[] = [];

  // 1A. City, Marina & Mountain High-Detail Terrain Plane (560m x 560m centered near city)
  const assetBase = `${import.meta.env.BASE_URL}assets/aistudio/`;
  const textureLoader = new THREE.TextureLoader();

  const loadPbrTexture = (
    fileName: string,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1
  ): THREE.Texture => {
    const tex = textureLoader.load(`${assetBase}${fileName}`);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    return tex;
  };

  // Uploaded pine_forest_at_sunset PBR Textures (Ground, Mossy Rock, Ponderosa Pine Bark/Normal/Foliage, Lush & Fine Grass)
  const forestGroundTex = loadPbrTexture('ground_baseColor_18894f64.jpeg', true, 1, 1);
  const forestRockTex = loadPbrTexture('rock_baseColor_552b2c50.jpeg', true, 1, 1);
  const pineBarkColorTex = loadPbrTexture(
    'FS_branches_ponderosa-bark-old_maple-bark-old_954a00_export_baseColor_e8a8e8b0.jpeg',
    true,
    1,
    3
  );
  const pineBarkNormalTex = loadPbrTexture(
    'FS_branches_ponderosa-bark-old_maple-bark-old_954a00_export_normal_1af15c08.jpeg',
    false,
    1,
    3
  );
  const pineFoliageTex = loadPbrTexture(
    'FS_leaves_ponderosa-foliage_maple-bark-old_954a00_export_baseColor_1571b0ff.png',
    true,
    1,
    1
  );
  pineFoliageTex.wrapS = THREE.ClampToEdgeWrapping;
  pineFoliageTex.wrapT = THREE.ClampToEdgeWrapping;

  const lushGrassTex = loadPbrTexture('grass_lush_baseColor_27300cf2.png', true, 1, 1);
  lushGrassTex.wrapS = THREE.ClampToEdgeWrapping;
  lushGrassTex.wrapT = THREE.ClampToEdgeWrapping;

  const fineGrassTex = loadPbrTexture('grass_fine_baseColor_0618798c.png', true, 1, 1);
  fineGrassTex.wrapS = THREE.ClampToEdgeWrapping;
  fineGrassTex.wrapT = THREE.ClampToEdgeWrapping;

  // Tri-layer world-space PBR terrain shader: seamless pine_forest ground + steep cliff/ridge mossy rock + shoreline sand
  const createForestTerrainMaterial = (cacheKey: string, groundTileScale: number, rockTileScale: number): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map: forestGroundTex,
      roughness: 0.88,
      metalness: 0.03
    });
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRockMap = { value: forestRockTex };
      shader.uniforms.uGroundScale = { value: groundTileScale };
      shader.uniforms.uRockScale = { value: rockTileScale };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 terrainWp = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWp.xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uRockMap;
          uniform float uGroundScale;
          uniform float uRockScale;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;`
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 wUvGround = vTerrainWorldPos.xz * uGroundScale;
            vec2 wUvGroundMacro = vTerrainWorldPos.xz * (uGroundScale * 0.23) + vec2(0.37, 0.71);
            vec2 wUvRock = vTerrainWorldPos.xz * uRockScale;

            vec3 groundNear = texture2D(map, wUvGround).rgb;
            vec3 groundMacro = texture2D(map, wUvGroundMacro).rgb;
            vec3 groundCol = mix(groundNear, groundNear * (0.76 + 0.48 * groundMacro), 0.42);

            // Subtle sunlit meadow variation across valleys
            float meadowWave = 0.5 + 0.5 * sin(vTerrainWorldPos.x * 0.018) * cos(vTerrainWorldPos.z * 0.016);
            groundCol *= mix(vec3(0.92, 0.96, 0.88), vec3(1.06, 1.03, 0.94), meadowWave);

            vec3 rockCol = texture2D(uRockMap, wUvRock).rgb;
            float slope = 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0);
            float slopeBlend = smoothstep(0.08, 0.30, slope);
            float ridgeBlend = smoothstep(10.5, 22.0, vTerrainWorldPos.y) * 0.72;
            float rockMix = clamp(max(slopeBlend, ridgeBlend), 0.0, 1.0);

            vec3 terrainRgb = mix(groundCol, rockCol, rockMix);

            // Warm damp shoreline sand transition near water level
            float beachMix = 1.0 - smoothstep(-0.35, 0.55, vTerrainWorldPos.y);
            vec3 sandCol = vec3(0.66, 0.57, 0.42) * (0.85 + 0.25 * groundMacro.r);
            terrainRgb = mix(terrainRgb, sandCol, beachMix * 0.78);

            diffuseColor.rgb *= terrainRgb;
          #endif`
        );
    };
    return mat;
  };

  const terrainGeo = new THREE.PlaneGeometry(560, 560, 140, 140);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + 10;
    const wz = pos.getZ(i) + 5;
    // Tuck terrain slightly beneath extended parkland past x > 165 to prevent any seam overlap
    const elev = wx > 168 ? getTerrainElevation(wx, wz) - 0.35 : getTerrainElevation(wx, wz);
    pos.setY(i, elev);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = createForestTerrainMaterial('forest_terrain_city_v1', 0.095, 0.068);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.set(10, 0, 5);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // 1B. Extended Eastern Parkland & 100+ KM Grand Racing Valley Terrain (x: 150..6660, z: -2860..2860)
  const extWidth = 6560;
  const extDepth = 5760;
  const extCenterX = 150 + extWidth * 0.5;
  const extTerrainGeo = new THREE.PlaneGeometry(extWidth, extDepth, 160, 140);
  extTerrainGeo.rotateX(-Math.PI / 2);
  const extPos = extTerrainGeo.attributes.position;

  for (let i = 0; i < extPos.count; i++) {
    const wx = extPos.getX(i) + extCenterX;
    const wz = extPos.getZ(i);
    extPos.setY(i, getTerrainElevation(wx, wz));
  }
  extTerrainGeo.computeVertexNormals();

  const extTerrainMat = createForestTerrainMaterial('forest_terrain_ext_v1', 0.062, 0.048);
  const extTerrainMesh = new THREE.Mesh(extTerrainGeo, extTerrainMat);
  extTerrainMesh.position.set(extCenterX, 0, 0);
  extTerrainMesh.receiveShadow = true;
  worldGroup.add(extTerrainMesh);

  // 2. Realistic GPU-Accelerated 3D Ocean Waves, Shoreline Surf Foam & Endless Sea
  const seaUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.85, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSkyZenith: { value: new THREE.Color(0x2b6cb0) },
    uSkyHorizon: { value: new THREE.Color(0x9bc4e2) },
    uFogColor: { value: new THREE.Color(0x9bc4e2) },
    uFogDensity: { value: 0.0019 },
    uAmbientLevel: { value: 1.0 }
  };

  const seaVertexShader = /* glsl */ `
    uniform float uTime;
    varying vec3 vWorldPos;
    varying float vCoastDist;
    varying float vWaveHeight;

    float computeWave(vec2 p, float t) {
      float w1 = sin(p.x * 0.042 + t * 1.7) * cos(p.y * 0.035 + t * 1.3) * 0.35;
      float w2 = sin(p.x * 0.085 - p.y * 0.065 + t * 2.4) * 0.16;
      float w3 = cos((p.x + p.y) * 0.11 - t * 3.1) * 0.08;
      return w1 + w2 + w3;
    }

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      float baseY = modelMatrix[3].y;

      // Exact match to getDistanceOutsideCoast(): City Rect1 union Extended Eastern Valley Rect2
      float dX1 = max(max(-68.0 - worldPosition.x, worldPosition.x - 160.0), 0.0);
      float dZ1 = max(max(-190.0 - worldPosition.z, worldPosition.z - 200.0), 0.0);
      float d1 = max(dX1, dZ1);

      float dX2 = max(max(150.0 - worldPosition.x, worldPosition.x - 6600.0), 0.0);
      float dZ2 = max(max(-2800.0 - worldPosition.z, worldPosition.z - 2800.0), 0.0);
      float d2 = max(dX2, dZ2);

      float coastDist = min(d1, d2);
      vCoastDist = coastDist;

      // Keep outer horizon plane tucked below inner detailed 900x900 wave mesh to prevent any Z-fighting
      float insideNearBox = step(abs(worldPosition.x - 45.0), 445.0) * step(abs(worldPosition.z - 5.0), 445.0);
      float isOuterPlane = step(0.05, -baseY);

      float wave = 0.0;
      if (coastDist <= 0.5) {
        // Keep sea surface tucked beneath dry land so roads & interiors stay completely dry
        worldPosition.y = -3.8;
      } else if (isOuterPlane > 0.5 && insideNearBox > 0.5) {
        worldPosition.y = -3.8;
      } else {
        float shoreBlend = smoothstep(1.0, 18.0, coastDist);
        wave = computeWave(worldPosition.xz, uTime) * mix(0.18, 1.0, shoreBlend);
        worldPosition.y = mix(-0.18, 0.0, shoreBlend) + wave;
      }

      vWaveHeight = wave;
      vWorldPos = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const seaFragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyHorizon;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uAmbientLevel;

    varying vec3 vWorldPos;
    varying float vCoastDist;
    varying float vWaveHeight;

    // Multi-octave ocean wave height for crisp analytic normals & wind ripples
    float seaHeightDetail(vec2 p, float t, float distFade) {
      float h = 0.0;
      h += sin(p.x * 0.042 + t * 1.7) * cos(p.y * 0.035 + t * 1.3) * 0.35;
      h += sin(p.x * 0.085 - p.y * 0.065 + t * 2.4) * 0.16;
      h += cos((p.x + p.y) * 0.11 - t * 3.1) * 0.08;
      // High-frequency wind capillary ripples (faded gently with distance to prevent aliasing)
      float micro = sin(p.x * 0.42 + p.y * 0.27 + t * 3.3) * 0.032
                  + cos(p.x * 0.71 - p.y * 0.58 - t * 4.1) * 0.022
                  + sin(p.x * 1.35 + p.y * 1.12 + t * 5.2) * 0.011;
      return h + micro * distFade;
    }

    void main() {
      if (vCoastDist <= 0.25) discard;

      vec3 toCam = cameraPosition - vWorldPos;
      float camDist = length(toCam);
      vec3 V = toCam / max(camDist, 0.001);

      // Analytic surface normal from central finite differences
      float distFade = 1.0 - smoothstep(40.0, 260.0, camDist);
      float eps = mix(0.28, 1.4, smoothstep(20.0, 320.0, camDist));
      float hL = seaHeightDetail(vWorldPos.xz - vec2(eps, 0.0), uTime, distFade);
      float hR = seaHeightDetail(vWorldPos.xz + vec2(eps, 0.0), uTime, distFade);
      float hD = seaHeightDetail(vWorldPos.xz - vec2(0.0, eps), uTime, distFade);
      float hU = seaHeightDetail(vWorldPos.xz + vec2(0.0, eps), uTime, distFade);
      vec3 N = normalize(vec3((hL - hR) / (2.0 * eps), 1.0, (hD - hU) / (2.0 * eps)));

      // Coastal depth gradient: turquoise shallows -> sapphire shelf -> deep oceanic navy
      float shallowT = smoothstep(1.5, 26.0, vCoastDist);
      float deepT = smoothstep(24.0, 145.0, vCoastDist);
      vec3 shallowColor = vec3(0.05, 0.46, 0.52);
      vec3 midColor = vec3(0.02, 0.22, 0.36);
      vec3 deepColor = vec3(0.01, 0.09, 0.19);
      vec3 waterBase = mix(shallowColor, midColor, shallowT);
      waterBase = mix(waterBase, deepColor, deepT);

      // Subsurface wave-crest scatter when light passes through sunlit swell
      vec3 L = normalize(uSunDir);
      float sss = pow(max(0.0, dot(V, -L + N * 0.45)), 3.0) * max(0.0, vWaveHeight + 0.25);
      waterBase += vec3(0.04, 0.32, 0.38) * sss * uSunColor * (0.4 + 0.6 * uAmbientLevel);

      // Modulate water absorption by diurnal ambient brightness
      vec3 diffuseWater = waterBase * (0.18 + 0.85 * uAmbientLevel) * mix(vec3(0.35, 0.45, 0.65), vec3(1.0), uAmbientLevel);

      // Physically-based Schlick Fresnel sky reflection
      float NdotV = max(dot(N, V), 0.0);
      float fresnel = 0.04 + 0.92 * pow(1.0 - NdotV, 4.2);
      vec3 R = reflect(-V, N);
      float skyGrad = smoothstep(0.0, 0.55, max(R.y, 0.0));
      vec3 reflectedSky = mix(uSkyHorizon, uSkyZenith, skyGrad);

      vec3 color = mix(diffuseWater, reflectedSky, clamp(fresnel * 0.88, 0.06, 0.92));

      // Dual-lobe sparkling Sun / Moon specular path across waves
      vec3 H = normalize(L + V);
      float NdotH = max(dot(N, H), 0.0);
      float specBroad = pow(NdotH, 42.0) * 0.42;
      float specGlint = pow(NdotH, 320.0) * 2.1;
      color += uSunColor * (specBroad + specGlint) * (0.28 + 0.72 * max(L.y, 0.08));

      // Animated white coastal surf foam bands & subtle open-sea wave crest whitecaps
      float surfWave = sin(vCoastDist * 0.85 - uTime * 2.4 + sin(vWorldPos.x * 0.14 + vWorldPos.z * 0.14) * 1.8);
      float shoreFoam = (1.0 - smoothstep(1.2, 14.5, vCoastDist)) * smoothstep(0.15, 0.85, surfWave) * 0.78;
      float edgeFoam = (1.0 - smoothstep(0.5, 4.2, vCoastDist)) * 0.55;
      float crestNoise = sin(vWorldPos.x * 0.55 + uTime * 1.9) * cos(vWorldPos.z * 0.52 - uTime * 1.6);
      float crestFoam = smoothstep(0.32, 0.54, vWaveHeight + crestNoise * 0.06) * smoothstep(15.0, 45.0, vCoastDist) * 0.35;
      float foamAmount = clamp(shoreFoam + edgeFoam + crestFoam, 0.0, 0.9);
      vec3 foamColor = mix(vec3(0.45, 0.55, 0.68), vec3(0.96, 0.98, 1.0), uAmbientLevel) * (0.35 + 0.65 * uAmbientLevel);
      color = mix(color, foamColor, foamAmount);

      // Exact exponential FogExp2 atmospheric blending into horizon sky
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
      color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

      // Gentle shoreline transparency fade right at the wet sand edge
      float alpha = smoothstep(0.25, 3.2, vCoastDist);
      if (!gl_FrontFacing) {
        // Looking UP from underwater: translucent sunlit aqua surface with bright Snell's window shimmer
        vec3 upCol = mix(vec3(0.03, 0.28, 0.44), vec3(0.45, 0.88, 0.96), clamp(pow(max(dot(-N, V), 0.0), 1.6), 0.0, 1.0));
        upCol += uSunColor * pow(max(dot(normalize(-N), L), 0.0), 8.0) * 0.45;
        gl_FragColor = vec4(upCol, 0.62);
        return;
      }
      gl_FragColor = vec4(color, mix(0.84, 0.98, alpha));
    }
  `;

  const seaShaderMat = new THREE.ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader: seaVertexShader,
    fragmentShader: seaFragmentShader,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide
  });

  // (A) Detailed 3D Coastal & Near-Ocean Wave Surface Mesh (900m x 900m around island)
  const waveWaterGeo = new THREE.PlaneGeometry(900, 900, 96, 96);
  waveWaterGeo.rotateX(-Math.PI / 2);
  const waveWaterMesh = new THREE.Mesh(waveWaterGeo, seaShaderMat);
  waveWaterMesh.position.set(45, 0, 5);
  worldGroup.add(waveWaterMesh);

  // (B) Vast Endless Sea Horizon Plane (stretching 18,000m around the entire expanded peninsula)
  const endlessOceanGeo = new THREE.PlaneGeometry(18000, 18000, 48, 48);
  endlessOceanGeo.rotateX(-Math.PI / 2);
  const endlessOcean = new THREE.Mesh(endlessOceanGeo, seaShaderMat);
  endlessOcean.position.set(3000, -0.22, 0);
  worldGroup.add(endlessOcean);

  // Zero-overhead GPU Wave Animation Callback (single uniform update per frame!)
  const updateWaves = (time: number, _delta: number) => {
    seaUniforms.uTime.value = time;
  };

  const updateSeaAtmosphere = (
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    skyZenith: THREE.Color,
    skyHorizon: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number,
    ambientLevel: number
  ) => {
    seaUniforms.uSunDir.value.copy(sunDir).normalize();
    seaUniforms.uSunColor.value.copy(sunColor);
    seaUniforms.uSkyZenith.value.copy(skyZenith);
    seaUniforms.uSkyHorizon.value.copy(skyHorizon);
    seaUniforms.uFogColor.value.copy(fogColor);
    seaUniforms.uFogDensity.value = fogDensity;
    seaUniforms.uAmbientLevel.value = ambientLevel;
  };

  // (C) Golden Sandy Beaches Encompassing Island Ocean Shorelines (Zero Z-Fighting)
  const beachMat = new THREE.MeshStandardMaterial({
    color: 0xd4bc8b,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  // West Coast Beach (facing Ocean Marina & Submarine Sea)
  const westBeachGeo = new THREE.PlaneGeometry(28, 440);
  westBeachGeo.rotateX(-Math.PI / 2);
  const westBeach = new THREE.Mesh(westBeachGeo, beachMat);
  westBeach.position.set(-68, 0.06, 5);
  worldGroup.add(westBeach);

  // North Coast Beach (City Zone)
  const northBeachGeo = new THREE.PlaneGeometry(240, 24);
  northBeachGeo.rotateX(-Math.PI / 2);
  const northBeach = new THREE.Mesh(northBeachGeo, beachMat);
  northBeach.position.set(45, 0.06, -190);
  worldGroup.add(northBeach);

  // South Coast Beach (City Zone)
  const southBeachGeo = new THREE.PlaneGeometry(240, 24);
  southBeachGeo.rotateX(-Math.PI / 2);
  const southBeach = new THREE.Mesh(southBeachGeo, beachMat);
  southBeach.position.set(45, 0.06, 200);
  worldGroup.add(southBeach);

  // Far East Coast Beach (at the far eastern edge of the new 100km Racing Peninsula, x = 6600)
  const eastBeachGeo = new THREE.PlaneGeometry(34, 5600);
  eastBeachGeo.rotateX(-Math.PI / 2);
  const eastBeach = new THREE.Mesh(eastBeachGeo, beachMat);
  eastBeach.position.set(6600, 0.06, 0);
  worldGroup.add(eastBeach);

  // (D) 3D Animated Schools of Swimming Fish ("fishs") in the Sea
  interface SwimmingFish {
    group: THREE.Group;
    tailMesh: THREE.Mesh;
    baseCenter: THREE.Vector3;
    orbitRadius: number;
    orbitSpeed: number;
    depth: number;
    phase: number;
  }
  const fishArray: SwimmingFish[] = [];

  const fishColors = [0x06b6d4, 0xf59e0b, 0x1e40af, 0xf97316, 0x10b981];
  const fishSchoolCenters = [
    new THREE.Vector3(-80, 0, 45),   // Marina Pier docks
    new THREE.Vector3(-66, 0, 82),   // Safehouse Coastal Cove
    new THREE.Vector3(10, 0, -175),  // North Lagoon
    new THREE.Vector3(50, 0, 185)    // South Deep Reef
  ];

  fishSchoolCenters.forEach((center, schoolIdx) => {
    const fishCount = 7;
    for (let f = 0; f < fishCount; f++) {
      const fGroup = new THREE.Group();
      const col = fishColors[(schoolIdx * 2 + f) % fishColors.length];
      const fishBodyMat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.25,
        metalness: 0.75
      });

      // Streamlined Fish Torpedo Body
      const fBodyGeo = new THREE.ConeGeometry(0.16, 0.72, 7);
      fBodyGeo.rotateZ(Math.PI / 2);
      const fBody = new THREE.Mesh(fBodyGeo, fishBodyMat);
      fBody.position.set(0.1, 0, 0);
      fGroup.add(fBody);

      // Wagging Caudal Tail Fin
      const fTailGeo = new THREE.BoxGeometry(0.03, 0.34, 0.26);
      const fTail = new THREE.Mesh(fTailGeo, fishBodyMat);
      fTail.position.set(-0.35, 0, 0);
      fGroup.add(fTail);

      // Pectoral Fins
      const fPecGeo = new THREE.BoxGeometry(0.12, 0.02, 0.38);
      const fPec = new THREE.Mesh(fPecGeo, fishBodyMat);
      fPec.position.set(0.12, -0.04, 0);
      fGroup.add(fPec);

      // Dorsal Fin
      const fDorsalGeo = new THREE.ConeGeometry(0.06, 0.22, 4);
      const fDorsal = new THREE.Mesh(fDorsalGeo, fishBodyMat);
      fDorsal.position.set(0.05, 0.18, 0);
      fGroup.add(fDorsal);

      worldGroup.add(fGroup);

      fishArray.push({
        group: fGroup,
        tailMesh: fTail,
        baseCenter: center.clone(),
        orbitRadius: 4.5 + Math.random() * 8.5,
        orbitSpeed: 0.35 + Math.random() * 0.45,
        depth: 0.6 + Math.random() * 1.2,
        phase: (f / fishCount) * Math.PI * 2 + Math.random() * 0.5
      });
    }
  });

  const updateFish = (time: number, _delta: number) => {
    for (let i = 0; i < fishArray.length; i++) {
      const fish = fishArray[i];
      const angle = time * fish.orbitSpeed + fish.phase;
      const fx = fish.baseCenter.x + Math.cos(angle) * fish.orbitRadius;
      const fz = fish.baseCenter.z + Math.sin(angle) * (fish.orbitRadius * 0.75);
      const waveY = getWaveHeight(fx, fz, time);
      const fy = waveY - fish.depth + Math.sin(time * 2.2 + fish.phase) * 0.16;

      fish.group.position.set(fx, fy, fz);
      fish.group.rotation.y = -angle + Math.PI / 2;
      fish.group.rotation.z = Math.sin(time * 1.8 + fish.phase) * 0.12;
      fish.tailMesh.rotation.y = Math.sin(time * 8.5 + fish.phase) * 0.48;
    }
  };

  // 3. Realistic Roads & Elevated Concrete Sidewalks
  const asphaltTex = createRealisticAsphaltTexture();
  const sidewalkTex = createSidewalkConcreteTexture();

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.65,
    metalness: 0.1
  });

  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.75,
    metalness: 0.05
  });

  const dividerMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 }); // Solid yellow
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });    // White lane dash
  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });   // Pedestrian crosswalk

  // Helper to build realistic road with elevated sidewalks on both sides
  function createRealisticCorridor(x: number, z: number, roadWidth: number, length: number, isVertical: boolean) {
    // 1. Asphalt Road Bed
    const roadGeo = new THREE.PlaneGeometry(roadWidth, length);
    roadGeo.rotateX(-Math.PI / 2);
    if (!isVertical) roadGeo.rotateY(Math.PI / 2);

    const road = new THREE.Mesh(roadGeo, roadMat);
    road.position.set(x, 0.22, z);
    road.receiveShadow = true;
    worldGroup.add(road);
    roads.push(road);

    // 2. Elevated Sidewalk Curbs on left and right (0.18m raised)
    const swWidth = 3.2;
    const curbOffset = roadWidth / 2 + swWidth / 2;

    [-curbOffset, curbOffset].forEach(offset => {
      const swGeo = new THREE.BoxGeometry(
        isVertical ? swWidth : length,
        0.18,
        isVertical ? length : swWidth
      );
      const swMesh = new THREE.Mesh(swGeo, sidewalkMat);
      swMesh.position.set(
        isVertical ? x + offset : x,
        0.31,
        isVertical ? z : z + offset
      );
      swMesh.receiveShadow = true;
      worldGroup.add(swMesh);
    });

    // 3. Road Markings: Double Solid Yellow Centerline
    const dashLength = isVertical ? length : roadWidth;
    const numDashes = Math.floor(dashLength / 7);

    [-0.2, 0.2].forEach(yOff => {
      const lineGeo = new THREE.PlaneGeometry(0.18, isVertical ? length : roadWidth);
      lineGeo.rotateX(-Math.PI / 2);
      if (!isVertical) lineGeo.rotateY(Math.PI / 2);

      const centerLine = new THREE.Mesh(lineGeo, dividerMat);
      centerLine.position.set(isVertical ? x + yOff : x, 0.24, isVertical ? z : z + yOff);
      worldGroup.add(centerLine);
    });

    // White dashed lane markers
    for (let i = 0; i < numDashes; i++) {
      [-roadWidth * 0.25, roadWidth * 0.25].forEach(laneOffset => {
        const whiteDashGeo = new THREE.PlaneGeometry(0.24, 3.2);
        whiteDashGeo.rotateX(-Math.PI / 2);
        if (!isVertical) whiteDashGeo.rotateY(Math.PI / 2);

        const dash = new THREE.Mesh(whiteDashGeo, dashMat);
        if (isVertical) {
          dash.position.set(x + laneOffset, 0.24, z - length / 2 + i * 7 + 3.5);
        } else {
          dash.position.set(x - roadWidth / 2 + i * 7 + 3.5, 0.24, z + laneOffset);
        }
        worldGroup.add(dash);
      });
    }

    // Pedestrian Zebra Crossings at road ends
    [-length / 2 + 6, length / 2 - 6].forEach(crossPos => {
      for (let s = -roadWidth / 2 + 1.5; s <= roadWidth / 2 - 1.5; s += 1.8) {
        const zGeo = new THREE.PlaneGeometry(0.9, 4.0);
        zGeo.rotateX(-Math.PI / 2);
        if (!isVertical) zGeo.rotateY(Math.PI / 2);

        const zMesh = new THREE.Mesh(zGeo, zebraMat);
        if (isVertical) {
          zMesh.position.set(x + s, 0.24, z + crossPos);
        } else {
          zMesh.position.set(x + crossPos, 0.24, z + s);
        }
        worldGroup.add(zMesh);
      }
    });
  }

  // Major North-South Avenues (Running cleanly in the 18m gaps between building columns)
  // Col 1 is [-53, -35], Col 2 is [-17, +1], Col 3 is [+19, +37]
  createRealisticCorridor(-62, -34, 11, 155, true);  // Avenue 1: Pacific Coastal Boulevard
  createRealisticCorridor(-26, -34, 11, 155, true);  // Avenue 2: Midtown Commercial Avenue
  createRealisticCorridor(10, -34, 11, 155, true);   // Avenue 3: East Financial Avenue
  createRealisticCorridor(46, -34, 11, 155, true);   // Avenue 4: Mountain Foothill Parkway

  // East-West Cross Streets (Running cleanly in the 18m gaps between building rows)
  // Row 1 is [-97, -79], Row 2 is [-61, -43], Row 3 is [-25, -7], Row 4 is [+11, +29]
  createRealisticCorridor(-8, -106, 11, 120, false); // Cross Street 0: North Wilderness Parkway
  createRealisticCorridor(-8, -70, 11, 120, false);  // Cross Street 1: Financial Way
  createRealisticCorridor(-8, -34, 11, 120, false);  // Cross Street 2: Metropolitan Street
  createRealisticCorridor(-8, 2, 11, 120, false);    // Cross Street 3: Civic Plaza Boulevard
  createRealisticCorridor(-8, 38, 11, 120, false);   // Cross Street 4: Safehouse Hill Parkway

  // Scenic Safehouse Hill Connecting Driveway (Smooth curve from Street 4 at (18, 38) up to Motor Court at (18, 54))
  const drivewayGeo = new THREE.PlaneGeometry(10, 16);
  drivewayGeo.rotateX(-Math.PI / 2);
  const drivewayMesh = new THREE.Mesh(drivewayGeo, roadMat);
  drivewayMesh.position.set(18, 1.7, 46);
  drivewayMesh.rotation.x = -Math.atan2(3.0, 16); // Smooth ramp angle
  drivewayMesh.receiveShadow = true;
  worldGroup.add(drivewayMesh);
  roads.push(drivewayMesh);

  // Winding Mountain Switchback Road
  const mRoadGeo = new THREE.PlaneGeometry(11, 85);
  mRoadGeo.rotateX(-Math.PI / 2);
  mRoadGeo.rotateY(0.45);
  const mRoad = new THREE.Mesh(mRoadGeo, roadMat);
  mRoad.position.set(65, 8.5, -45);
  worldGroup.add(mRoad);

  // 4. Realistic Composite Architectural Buildings & Solid Colliders
  const modernFacadeTex = createBuildingFacadeTexture('modern');
  const hotelFacadeTex = createBuildingFacadeTexture('hotel');

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const glassTowerMat = new THREE.MeshStandardMaterial({
    map: modernFacadeTex,
    roughness: 0.2,
    metalness: 0.85
  });
  const hotelTowerMat = new THREE.MeshStandardMaterial({
    map: hotelFacadeTex,
    roughness: 0.3,
    metalness: 0.75
  });
  const rooftopEquipMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 });
  const storefrontMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xfef08a,
    emissiveIntensity: 0.4,
    roughness: 0.2
  });

// Helper to assemble unique mission-critical equipment inside each infrastructure room
function buildInfrastructureEquipment(
  root: THREE.Group,
  theme: InfrastructureBuildingTheme,
  mats: {
    accentMat: THREE.Material;
    darkSteelMat: THREE.Material;
    screenMat: THREE.Material;
    deskMat: THREE.Material;
    wallAccentMat: THREE.Material;
  }
) {
  const { accentMat, darkSteelMat, screenMat, deskMat, wallAccentMat } = mats;

  if (theme.type === 'bank_vault') {
    // Massive Reinforced Circular Vault Door & Spoke Locking Wheel
    const vaultDoorGroup = new THREE.Group();
    vaultDoorGroup.position.set(-3.0, 1.8, 5.5);

    const vaultFrame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 3.2), darkSteelMat);
    vaultDoorGroup.add(vaultFrame);

    const vaultRoundDoor = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.35, 24), darkSteelMat);
    vaultRoundDoor.rotation.z = Math.PI / 2;
    vaultDoorGroup.add(vaultRoundDoor);

    const vaultWheel = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 12, 24), accentMat);
    vaultWheel.position.set(0.2, 0, 0);
    vaultWheel.rotation.y = Math.PI / 2;
    vaultDoorGroup.add(vaultWheel);

    root.add(vaultDoorGroup);

    // Bullion Pallet Stack with Gold Bars
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.15, 1.8), deskMat);
    pallet.position.set(-6.0, 0.28, -2.5);
    root.add(pallet);

    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.95, roughness: 0.15 });
    for (let gx = -0.55; gx <= 0.55; gx += 0.55) {
      for (let gz = -0.55; gz <= 0.55; gz += 0.55) {
        for (let gy = 0.42; gy <= 0.85; gy += 0.22) {
          const goldBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), goldMat);
          goldBar.position.set(-6.0 + gx, gy, -2.5 + gz);
          root.add(goldBar);
        }
      }
    }

    // Safety Deposit Lockers along the West Wall
    const lockerBank = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.2, 6.0), darkSteelMat);
    lockerBank.position.set(-8.2, 1.8, -3.5);
    root.add(lockerBank);

    // Red Laser Security Beam
    const laserMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.5 });
    const laserBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 5.0), laserMat);
    laserBeam.position.set(-5.5, 0.65, 0);
    laserBeam.rotation.x = Math.PI / 2;
    root.add(laserBeam);

  } else if (theme.type === 'power_substation') {
    // High-Voltage Transformers with Cooling Fins & Bushings
    [-5.5, -7.5].forEach((tx, ti) => {
      const transGroup = new THREE.Group();
      transGroup.position.set(tx, 0.2, ti === 0 ? -4.5 : 0.5);

      const tank = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.4, 2.2), darkSteelMat);
      tank.position.y = 1.2;
      transGroup.add(tank);

      // Ceramic high-voltage insulator bushings on top
      [-0.4, 0.4].forEach(bx => {
        const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 0.8, 8), accentMat);
        bushing.position.set(bx, 2.8, 0);
        transGroup.add(bushing);
      });

      root.add(transGroup);
    });

    // Switchgear Breaker Panels
    const switchgear = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.8, 4.5), darkSteelMat);
    switchgear.position.set(-8.2, 1.6, 4.5);
    root.add(switchgear);

    // Hazard Caution Floor Perimeter Striping
    const hazardTape = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.02, 0.15), accentMat);
    hazardTape.position.set(-6.0, 0.22, 2.2);
    root.add(hazardTape);

  } else if (theme.type === 'transit_command') {
    // Large Subway Track Route Map Board on Wall
    const routeBoard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 5.2), darkSteelMat);
    routeBoard.position.set(-8.8, 2.2, -2.5);
    root.add(routeBoard);

    // Colored Transit Route Lines on Board
    [0.4, 0, -0.4].forEach((ly, lidx) => {
      const routeLine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 4.8), accentMat);
      routeLine.position.set(-8.75, 2.2 + ly, -2.5);
      root.add(routeLine);
    });

    // Train Signaling Dispatch Console & Double Monitors
    const dispatchDesk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 1.2), deskMat);
    dispatchDesk.position.set(-5.5, 0.58, 4.5);
    root.add(dispatchDesk);

    [-0.7, 0.7].forEach(sx => {
      const trackMon = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.05), screenMat);
      trackMon.position.set(-5.5 + sx, 1.25, 4.5);
      root.add(trackMon);
    });

    // Subway Turnstiles
    [-5.0, -6.5].forEach(tx => {
      const turnstile = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, 1.1), darkSteelMat);
      turnstile.position.set(tx, 0.7, 7.2);
      root.add(turnstile);
    });

  } else if (theme.type === 'maritime_logistics') {
    // Marine Radar Sweeping Console
    const radarPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.1, 16), darkSteelMat);
    radarPedestal.position.set(-6.0, 0.75, -2.5);
    root.add(radarPedestal);

    const radarScope = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 16), accentMat);
    radarScope.position.set(-6.0, 1.35, -2.5);
    root.add(radarScope);

    // Shipping Container Manifest Workstation
    const manifestDesk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 1.1), deskMat);
    manifestDesk.position.set(-5.5, 0.58, 4.5);
    root.add(manifestDesk);

    const portScreen = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.06), screenMat);
    portScreen.position.set(-5.5, 1.35, 4.5);
    root.add(portScreen);

    // Marine Beacon Stanchion
    const buoyPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.5), darkSteelMat);
    buoyPole.position.set(-8.2, 1.45, 1.5);
    root.add(buoyPole);

    const buoyLight = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), accentMat);
    buoyLight.position.set(-8.2, 2.75, 1.5);
    root.add(buoyLight);

  } else if (theme.type === 'telecom_exchange') {
    // Parabolic Satellite Downlink Dish (Scale Model & Receiver)
    const dishPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 1.4, 12), darkSteelMat);
    dishPedestal.position.set(-6.2, 0.9, -3.0);
    root.add(dishPedestal);

    const dishBowl = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.4), darkSteelMat);
    dishBowl.position.set(-6.2, 1.8, -3.0);
    dishBowl.rotation.x = -Math.PI / 4;
    root.add(dishBowl);

    // Fiber Optic Distribution Frame (ODF) Rack Bank
    const odfRack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.8, 3.8), darkSteelMat);
    odfRack.position.set(-8.0, 1.6, 2.0);
    root.add(odfRack);

    for (let oy = 0.5; oy <= 2.8; oy += 0.4) {
      const fiberStrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 3.4), accentMat);
      fiberStrip.position.set(-7.28, oy, 2.0);
      root.add(fiberStrip);
    }

    // Overhead Yellow Fiber Duct
    const fiberDuct = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 8.5), accentMat);
    fiberDuct.position.set(-5.5, 3.8, 0);
    root.add(fiberDuct);

  } else if (theme.type === 'water_plant') {
    // Heavy Industrial Centrifugal Pumping Turbines
    [-4.8, -7.2].forEach(px => {
      const pumpGroup = new THREE.Group();
      pumpGroup.position.set(px, 0.2, -2.5);

      const pumpBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 2.2), darkSteelMat);
      pumpBase.position.y = 0.25;
      pumpGroup.add(pumpBase);

      const turbine = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.8, 16), accentMat);
      turbine.rotation.z = Math.PI / 2;
      turbine.position.y = 0.95;
      pumpGroup.add(turbine);

      root.add(pumpGroup);
    });

    // High-Pressure Pipe Manifolds with Red Circular Valve Wheels
    const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 7.5), accentMat);
    mainPipe.rotation.x = Math.PI / 2;
    mainPipe.position.set(-6.0, 2.2, 0.5);
    root.add(mainPipe);

    const valveWheelMat = new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.8, roughness: 0.3 });
    [-1.5, 1.5].forEach(vz => {
      const valve = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 8, 16), valveWheelMat);
      valve.position.set(-6.0, 2.5, vz);
      valve.rotation.x = Math.PI / 2;
      root.add(valve);
    });

    // Water Pressure Monitoring Gauges Console
    const hydroConsole = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 1.0), deskMat);
    hydroConsole.position.set(-5.5, 0.58, 5.0);
    root.add(hydroConsole);

  } else if (theme.type === 'emergency_command') {
    // Citywide Tactical Crisis Map Screen
    const crisisMap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 5.5), screenMat);
    crisisMap.position.set(-8.8, 2.3, -2.0);
    root.add(crisisMap);

    // 911 Emergency Dispatch Multi-Station
    const emergencyDesk = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.75, 1.1), deskMat);
    emergencyDesk.position.set(-5.5, 0.58, 4.5);
    root.add(emergencyDesk);

    [-0.9, 0, 0.9].forEach(ex => {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.05), screenMat);
      mon.position.set(-5.5 + ex, 1.25, 4.5);
      root.add(mon);
    });

    // Red Emergency Rotating Strobe Light on Pedestal
    const beaconStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4), darkSteelMat);
    beaconStanchion.position.set(-6.0, 0.9, 1.0);
    root.add(beaconStanchion);

    const redBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), accentMat);
    redBeacon.position.set(-6.0, 1.7, 1.0);
    root.add(redBeacon);

  } else if (theme.type === 'district_energy') {
    // Industrial Centrifugal Chiller Shell Unit
    const chiller = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3.8, 16), darkSteelMat);
    chiller.rotation.z = Math.PI / 2;
    chiller.position.set(-6.0, 1.2, -2.5);
    root.add(chiller);

    // Steam Boiler Vessel with Pressure Gauges
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.4, 16), accentMat);
    boiler.position.set(-6.0, 1.4, 2.5);
    root.add(boiler);

    // Overhead HVAC Ductwork
    const ductwork = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 8.5), darkSteelMat);
    ductwork.position.set(-6.0, 3.8, 0);
    root.add(ductwork);

  } else if (theme.type === 'biotech_cryo') {
    // Twin Glowing Cryogenic Containment Pods
    [-5.0, -7.0].forEach(cx => {
      const cryoBase = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 0.4, 16), darkSteelMat);
      cryoBase.position.set(cx, 0.4, -2.5);
      root.add(cryoBase);

      const cryoGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 2.2, 16),
        new THREE.MeshStandardMaterial({ color: 0xa855f7, transparent: true, opacity: 0.65, roughness: 0.1 })
      );
      cryoGlass.position.set(cx, 1.7, -2.5);
      root.add(cryoGlass);

      const cryoCore = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.8, 12), accentMat);
      cryoCore.position.set(cx, 1.7, -2.5);
      root.add(cryoCore);

      const cryoCap = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.35, 16), darkSteelMat);
      cryoCap.position.set(cx, 2.95, -2.5);
      root.add(cryoCap);
    });

    // Cleanroom Airlock Frame
    const airlock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.0, 2.4), darkSteelMat);
    airlock.position.set(-3.0, 1.7, 5.5);
    root.add(airlock);

    // Centrifuge Workstation
    const labDesk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 1.1), deskMat);
    labDesk.position.set(-5.5, 0.58, 4.5);
    root.add(labDesk);

  } else if (theme.type === 'robotics_depot') {
    // Articulated Robotic Arm Test Rig
    const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.6, 16), darkSteelMat);
    armBase.position.set(-6.0, 0.5, -2.5);
    root.add(armBase);

    const armLower = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 0.25), accentMat);
    armLower.position.set(-6.0, 1.3, -2.5);
    armLower.rotation.z = 0.3;
    root.add(armLower);

    const armUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 0.22), darkSteelMat);
    armUpper.position.set(-5.7, 2.2, -2.5);
    armUpper.rotation.z = -0.5;
    root.add(armUpper);

    const gripper = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.35), accentMat);
    gripper.position.set(-5.3, 2.7, -2.5);
    root.add(gripper);

    // Hydraulic Diagnostics Workbench
    const hydroDesk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 1.1), deskMat);
    hydroDesk.position.set(-5.5, 0.58, 4.5);
    root.add(hydroDesk);

    const oscScreen = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.05), screenMat);
    oscScreen.position.set(-5.5, 1.35, 4.5);
    root.add(oscScreen);

  } else if (theme.type === 'aerospace_radar') {
    // Flight Operations Radar Sweep Scope Display
    const radarStand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.1, 16), darkSteelMat);
    radarStand.position.set(-6.0, 0.75, -2.5);
    root.add(radarStand);

    const radarScope = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 16), accentMat);
    radarScope.position.set(-6.0, 1.35, -2.5);
    root.add(radarScope);

    // Avionics Rack Bay
    const avionicsRack = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.8, 4.2), darkSteelMat);
    avionicsRack.position.set(-8.0, 1.6, 2.5);
    root.add(avionicsRack);

    // Air Traffic Telemetry Workstation
    const atcDesk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 1.1), deskMat);
    atcDesk.position.set(-5.5, 0.58, 5.0);
    root.add(atcDesk);

    [-0.7, 0.7].forEach(ax => {
      const atcScreen = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.05), screenMat);
      atcScreen.position.set(-5.5 + ax, 1.25, 5.0);
      root.add(atcScreen);
    });

  } else {
    // Default / Cyberdyne Mission-Critical Server Racks & UPS
    const rackPositions = [
      { x: -6.8, z: -5.5 },
      { x: -4.8, z: -5.5 },
      { x: -6.8, z: -0.5 },
      { x: -4.8, z: -0.5 },
    ];

    rackPositions.forEach((pos, idx) => {
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.8, 1.0), darkSteelMat);
      cabinet.position.set(pos.x, 1.6, pos.z);
      root.add(cabinet);

      for (let u = 0.5; u <= 2.6; u += 0.4) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.25, 0.05), darkSteelMat);
        blade.position.set(pos.x, u, pos.z + 0.51);
        root.add(blade);

        const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), idx % 2 === 0 ? accentMat : mats.wallAccentMat);
        led.position.set(pos.x - 0.4, u, pos.z + 0.54);
        root.add(led);
      }
    });

    const ups = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 1.8), darkSteelMat);
    ups.position.set(-7.8, 1.3, 3.0);
    root.add(ups);

    const nocDesk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 1.1), deskMat);
    nocDesk.position.set(-6.0, 0.58, 6.2);
    root.add(nocDesk);

    [-0.9, 0, 0.9].forEach(mx => {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.04), screenMat);
      mon.position.set(-6.0 + mx, 1.35, 6.2);
      root.add(mon);
    });
  }
}

// Universal Procedural Generator for Every Downtown Enterable Building
function buildEnterableInfrastructureBuilding(
  worldGroup: THREE.Group,
  buildings: THREE.Mesh[],
  colliders: THREE.Box3[],
  doors: InteractiveDoor[],
  walkableSurfaces: WalkableSurface[],
  glassTowerMat: THREE.Material,
  rooftopEquipMat: THREE.Material,
  theme: InfrastructureBuildingTheme
) {
  const root = new THREE.Group();
  root.position.set(theme.bx, 0.2, theme.bz);
  root.name = `Building_${theme.id}`;

  // Shared high-quality architectural materials
  const floorMarbleMat = new THREE.MeshStandardMaterial({ color: theme.floorColor, roughness: 0.2, metalness: 0.8 });
  const floorUpperMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 });
  const wallMat = new THREE.MeshStandardMaterial({ color: theme.wallColor, roughness: 0.7 });
  const wallAccentMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.9, transparent: true, opacity: 0.5 });
  const railingMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.95, roughness: 0.1 });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.3 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.4, metalness: 0.8 });
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 1.2 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: theme.accentColor,
    emissive: theme.accentColor,
    emissiveIntensity: 2.2
  });

  // 1. Ground Floor Slab (y = 0.28)
  const gFloor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.2, 18), floorMarbleMat);
  gFloor.position.set(0, 0.1, 0);
  gFloor.receiveShadow = true;
  root.add(gFloor);

  // 2. Second Floor Slab with Stair Cutout and Lobby Lightwell (y = 4.28)
  const upperFloorL = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.25, 9.5), floorUpperMat);
  upperFloorL.position.set(-5.1, 4.15, -4.25);
  root.add(upperFloorL);

  const upperFloorR = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.25, 9.5), floorUpperMat);
  upperFloorR.position.set(5.4, 4.15, -4.25);
  root.add(upperFloorR);

  const upperLanding = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.25, 1.8), floorUpperMat);
  upperLanding.position.set(0, 4.15, -8.1);
  root.add(upperLanding);

  const upperWalkway = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.25, 8.5), floorUpperMat);
  upperWalkway.position.set(5.4, 4.15, 4.5);
  root.add(upperWalkway);

  // 3. Second Floor Ceiling Slab (y = 8.2)
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(18, 0.3, 18), wallMat);
  ceiling.position.set(0, 8.2, 0);
  root.add(ceiling);

  // 4. Perimeter Walls (Height = 8.2m)
  // West Wall (x = -9)
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.2, 18), wallMat);
  westWall.position.set(-8.85, 4.1, 0);
  westWall.castShadow = true;
  root.add(westWall);

  // East Wall (x = +9)
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.2, 18), wallMat);
  eastWall.position.set(8.85, 4.1, 0);
  eastWall.castShadow = true;
  root.add(eastWall);

  // North Wall (z = -9)
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(18, 8.2, 0.35), wallMat);
  northWall.position.set(0, 4.1, -8.85);
  northWall.castShadow = true;
  root.add(northWall);

  // South Front Wall (z = +9): Left segment, Right segment, Transom over entrance
  const southWallL = new THREE.Mesh(new THREE.BoxGeometry(7.0, 8.2, 0.35), wallMat);
  southWallL.position.set(-5.5, 4.1, 8.85);
  southWallL.castShadow = true;
  root.add(southWallL);

  const southWallR = new THREE.Mesh(new THREE.BoxGeometry(7.0, 8.2, 0.35), wallMat);
  southWallR.position.set(5.5, 4.1, 8.85);
  southWallR.castShadow = true;
  root.add(southWallR);

  const southTransom = new THREE.Mesh(new THREE.BoxGeometry(4.0, 5.2, 0.35), wallMat);
  southTransom.position.set(0, 5.6, 8.85);
  root.add(southTransom);

  // Display Storefront Windows on South Facade
  [-5.5, 5.5].forEach(sx => {
    const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.1), glassMat);
    windowMesh.position.set(sx, 1.6, 8.95);
    root.add(windowMesh);
  });

  // 5. Entrance Double Doors
  const doorGroup = new THREE.Group();
  doorGroup.position.set(0, 0, 8.85);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.2 });
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.16, 0.25), frameMat);
  frameTop.position.set(0, 2.7, 0);
  doorGroup.add(frameTop);

  [-1.3, 1.3].forEach(fx => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.7, 0.25), frameMat);
    post.position.set(fx, 1.35, 0);
    doorGroup.add(post);
  });

  // Illuminated Building Sign
  const exitSign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.26, 0.08), accentMat);
  exitSign.position.set(0, 2.85, 0.1);
  doorGroup.add(exitSign);

  // Left Door Leaf
  const doorLeafLeft = new THREE.Group();
  doorLeafLeft.position.set(-1.22, 0, 0);
  const doorPanelL = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.55, 0.06), glassMat);
  doorPanelL.position.set(0.59, 1.3, 0);
  doorLeafLeft.add(doorPanelL);

  const handleL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1), railingMat);
  handleL.position.set(1.05, 1.3, 0.07);
  doorLeafLeft.add(handleL);
  doorGroup.add(doorLeafLeft);

  // Right Door Leaf
  const doorLeafRight = new THREE.Group();
  doorLeafRight.position.set(1.22, 0, 0);
  const doorPanelR = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.55, 0.06), glassMat);
  doorPanelR.position.set(-0.59, 1.3, 0);
  doorLeafRight.add(doorPanelR);

  const handleR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1), railingMat);
  handleR.position.set(-1.05, 1.3, 0.07);
  doorLeafRight.add(handleR);
  doorGroup.add(doorLeafRight);

  root.add(doorGroup);

  // Register Interactive Door
  doors.push({
    id: `door_${theme.id}`,
    name: `${theme.buildingName} Entrance`,
    group: doorGroup,
    doorLeafLeft,
    doorLeafRight,
    position: new THREE.Vector3(theme.bx, 0.2, theme.bz + 8.85),
    isOpen: false,
    currentProgress: 0,
    targetProgress: 0,
    type: 'swing'
  });

  // Canopy Awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.2, 2.2), darkSteelMat);
  awning.position.set(0, 3.2, 10.0);
  root.add(awning);

  // 6. Ground Floor Partitions & Infrastructure Wing (Left Side)
  const partitionWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.0, 12.8), wallMat);
  partitionWall.position.set(-3.0, 2.0, -2.4);
  root.add(partitionWall);

  const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.4, 3.5), wallMat);
  doorHeader.position.set(-3.0, 3.3, 5.75);
  root.add(doorHeader);

  const infraSign = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 1.4), accentMat);
  infraSign.position.set(-2.8, 2.8, 5.75);
  root.add(infraSign);

  // Build Theme-Specific Infrastructure Equipment
  buildInfrastructureEquipment(root, theme, {
    accentMat,
    darkSteelMat,
    screenMat,
    deskMat,
    wallAccentMat
  });

  const infraFixture = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.12, 0.6),
    new THREE.MeshBasicMaterial({ color: theme.accentColor })
  );
  infraFixture.position.set(-5.8, 3.65, -1.0);
  root.add(infraFixture);

  // 7. Ground Floor Reception & Lobby (Right Side)
  const recepDesk = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.05, 1.2), deskMat);
  recepDesk.position.set(3.5, 0.72, 4.0);
  root.add(recepDesk);

  const recepTrim = new THREE.Mesh(new THREE.BoxGeometry(3.02, 0.08, 1.22), accentMat);
  recepTrim.position.set(3.5, 0.25, 4.0);
  root.add(recepTrim);

  [-0.6, 0.6].forEach(rx => {
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.04), screenMat);
    mon.position.set(3.5 + rx, 1.45, 4.1);
    mon.rotation.y = Math.PI;
    root.add(mon);
  });

  const logoWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 5.5), wallAccentMat);
  logoWall.position.set(8.75, 2.0, 4.0);
  root.add(logoWall);

  const neonLogo = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 4.2), accentMat);
  neonLogo.position.set(8.65, 2.5, 4.0);
  root.add(neonLogo);

  const sofa = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 0.8), wallAccentMat);
  sofa.position.set(5.5, 0.52, 7.2);
  root.add(sofa);

  const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.4, 0.7), glassMat);
  coffeeTable.position.set(5.5, 0.4, 5.8);
  root.add(coffeeTable);

  const planter = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 1.2), wallMat);
  planter.position.set(-1.6, 0.5, 7.4);
  root.add(planter);

  const bush = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 }));
  bush.position.set(-1.6, 1.1, 7.4);
  root.add(bush);

  const lobbyFixture = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.12, 0.8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  lobbyFixture.position.set(3.5, 3.85, 5.0);
  root.add(lobbyFixture);

  // 8. Physical Modern Staircase ("Stayers")
  const stairStepsCount = 16;
  const stairWidth = 2.4;
  const startZ = -1.0;
  const endZ = -7.4;
  const startY = 0.28;
  const endY = 4.28;

  const stairGroup = new THREE.Group();
  stairGroup.name = 'Central_Stairs';

  for (let s = 0; s < stairStepsCount; s++) {
    const t = s / (stairStepsCount - 1);
    const stepZ = startZ + t * (endZ - startZ);
    const stepY = startY + t * (endY - startY);

    const tread = new THREE.Mesh(new THREE.BoxGeometry(stairWidth, 0.22, 0.45), darkSteelMat);
    tread.position.set(0, stepY, stepZ);
    tread.castShadow = true;
    stairGroup.add(tread);

    const stepStrip = new THREE.Mesh(new THREE.BoxGeometry(stairWidth, 0.02, 0.05), accentMat);
    stepStrip.position.set(0, stepY + 0.11, stepZ + 0.2);
    stairGroup.add(stepStrip);
  }

  // Handrails along both sides of stairs
  [-stairWidth / 2 - 0.05, stairWidth / 2 + 0.05].forEach(rx => {
    const railLength = Math.hypot(endZ - startZ, endY - startY);
    const railAngle = Math.atan2(endY - startY, Math.abs(endZ - startZ));
    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, railLength), railingMat);
    railBar.position.set(rx, (startY + endY) / 2 + 0.9, (startZ + endZ) / 2);
    railBar.rotation.x = Math.PI / 2 - railAngle;
    stairGroup.add(railBar);

    [0, 0.33, 0.66, 1.0].forEach(pt => {
      const pZ = startZ + pt * (endZ - startZ);
      const pY = startY + pt * (endY - startY);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9), railingMat);
      post.position.set(rx, pY + 0.45, pZ);
      stairGroup.add(post);
    });
  });

  const extinguisher = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5), new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.7 }));
  extinguisher.position.set(-1.4, 0.9, -0.6);
  stairGroup.add(extinguisher);

  const aedBox = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.12), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.8 }));
  aedBox.position.set(-1.4, 1.4, -0.6);
  stairGroup.add(aedBox);

  root.add(stairGroup);

  // 9. Second Floor Mezzanine & Executive Operations Suite
  const guardrailEast = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.95, 0.08), glassMat);
  guardrailEast.position.set(5.3, 4.75, 0.4);
  root.add(guardrailEast);

  const guardrailEastTop = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.06, 0.12), railingMat);
  guardrailEastTop.position.set(5.3, 5.25, 0.4);
  root.add(guardrailEastTop);

  const guardrailSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.5), glassMat);
  guardrailSide.position.set(1.6, 4.75, -0.25);
  root.add(guardrailSide);

  const boardWall = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.8, 6.0), glassMat);
  boardWall.position.set(1.6, 6.1, -5.2);
  root.add(boardWall);

  const confTable = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.75, 1.6), deskMat);
  confTable.position.set(5.4, 4.7, -5.0);
  confTable.castShadow = true;
  root.add(confTable);

  const tablePop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.02, 0.3), darkSteelMat);
  tablePop.position.set(5.4, 5.08, -5.0);
  root.add(tablePop);

  [-1.3, 0, 1.3].forEach(cx => {
    const chairN = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), wallAccentMat);
    chairN.position.set(5.4 + cx, 4.8, -6.2);
    root.add(chairN);

    const chairS = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), wallAccentMat);
    chairS.position.set(5.4 + cx, 4.8, -3.8);
    root.add(chairS);
  });

  const warScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 4.2), screenMat);
  warScreen.position.set(8.65, 6.2, -5.0);
  root.add(warScreen);

  const boardFixture = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.1, 0.6),
    new THREE.MeshBasicMaterial({ color: 0xfffaed })
  );
  boardFixture.position.set(5.4, 7.85, -5.0);
  root.add(boardFixture);

  const secDesk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 1.0), deskMat);
  secDesk.position.set(-5.0, 4.7, -4.5);
  root.add(secDesk);

  [-1.0, -0.3, 0.4, 1.1].forEach((sx) => {
    const cctv = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.04), screenMat);
    cctv.position.set(-5.0 + sx, 5.35, -4.5);
    root.add(cctv);
  });

  const telecomRack = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.6, 0.8), darkSteelMat);
  telecomRack.position.set(-7.5, 5.6, -7.5);
  root.add(telecomRack);

  // 10. Outer Skyscraper Tower Shaft Above Second Floor
  const towerShaftHeight = theme.towerHeight;
  const towerGeo = new THREE.BoxGeometry(18, towerShaftHeight, 18);
  const towerShaft = new THREE.Mesh(towerGeo, glassTowerMat);
  towerShaft.position.set(0, 8.3 + towerShaftHeight / 2, 0);
  towerShaft.castShadow = true;
  towerShaft.receiveShadow = true;
  root.add(towerShaft);
  buildings.push(towerShaft);

  const hvac = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.0, 4.0), rooftopEquipMat);
  hvac.position.set(3.5, 8.3 + towerShaftHeight + 1.0, 3.5);
  root.add(hvac);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 9.0, 6), rooftopEquipMat);
  antenna.position.set(-4.5, 8.3 + towerShaftHeight + 4.5, -4.5);
  root.add(antenna);

  const beaconBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  beaconBulb.position.set(-4.5, 8.3 + towerShaftHeight + 9.1, -4.5);
  root.add(beaconBulb);

  if (theme.towerHeight > 40) {
    const helipad = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.3, 16), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }));
    helipad.position.set(0, 8.3 + towerShaftHeight + 0.15, 0);
    root.add(helipad);
  }

  worldGroup.add(root);

  // 11. Register Accurate 3D Multi-Level Colliders (World Coordinates)
  const bx = theme.bx;
  const bz = theme.bz;

  // Perimeter walls (Ground floor through 2nd floor ceiling)
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 9.1, 0, bz - 9.1), new THREE.Vector3(bx - 8.6, 8.4, bz + 9.1))); // West wall
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 8.6, 0, bz - 9.1), new THREE.Vector3(bx + 9.1, 8.4, bz + 9.1))); // East wall
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 9.1, 0, bz - 9.1), new THREE.Vector3(bx + 9.1, 8.4, bz - 8.6))); // North wall

  // South entrance wall (Leaves clear 3.2m entrance doorway at center)
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 9.1, 0, bz + 8.6), new THREE.Vector3(bx - 1.6, 8.4, bz + 9.1))); // South wall Left
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 1.6, 0, bz + 8.6), new THREE.Vector3(bx + 9.1, 8.4, bz + 9.1))); // South wall Right

  // Ground Floor Interior Partition (separating Infrastructure Room from Lobby)
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 3.2, 0, bz - 9.0), new THREE.Vector3(bx - 2.8, 4.3, bz + 4.0)));

  // Reception Desk
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 2.0, 0, bz + 3.2), new THREE.Vector3(bx + 5.0, 1.8, bz + 4.8)));

  // Staircase Side Handrails (prevent lateral falling off stairs)
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 1.5, 0, bz - 7.6), new THREE.Vector3(bx - 1.1, 5.5, bz - 0.8)));
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 1.1, 0, bz - 7.6), new THREE.Vector3(bx + 1.5, 5.5, bz - 0.8)));

  // Second Floor Mezzanine Guardrail
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 1.6, 4.2, bz + 0.2), new THREE.Vector3(bx + 8.8, 5.6, bz + 0.6)));

  // Second Floor Conference Table
  colliders.push(new THREE.Box3(new THREE.Vector3(bx + 3.2, 4.2, bz - 6.0), new THREE.Vector3(bx + 7.6, 5.6, bz - 4.0)));

  // Upper Skyscraper Shaft above 2nd floor
  colliders.push(new THREE.Box3(new THREE.Vector3(bx - 9.1, 8.3, bz - 9.1), new THREE.Vector3(bx + 9.1, theme.towerHeight + 10, bz + 9.1)));

  // 12. Register Walkable Surfaces for Ground Floor, Physical Stairs, and Second Floor
  // Ground Floor Interior Walkable Slab
  walkableSurfaces.push({
    minX: bx - 8.8,
    maxX: bx + 8.8,
    minZ: bz - 8.8,
    maxZ: bz + 8.8,
    baseHeight: 0.3
  });

  // Physical Climbable Staircase ("Stayers")
  walkableSurfaces.push({
    minX: bx - 1.4,
    maxX: bx + 1.4,
    minZ: bz - 7.6,
    maxZ: bz - 0.8,
    baseHeight: 0.3,
    isStair: true,
    stairAxis: 'z',
    stairStartCoord: bz - 1.0,
    stairEndCoord: bz - 7.4,
    stairStartHeight: 0.3,
    stairEndHeight: 4.3
  });

  // Second Floor Rear & Executive Operations Wing
  walkableSurfaces.push({
    minX: bx - 8.8,
    maxX: bx + 8.8,
    minZ: bz - 8.8,
    maxZ: bz + 0.5,
    baseHeight: 4.3
  });

  // Second Floor Mezzanine Walkway
  walkableSurfaces.push({
    minX: bx + 1.6,
    maxX: bx + 8.8,
    minZ: bz + 0.5,
    maxZ: bz + 8.8,
    baseHeight: 4.3
  });
}

  // Build All 12 Enterable Downtown Infrastructure Buildings
  INFRASTRUCTURE_BUILDING_THEMES.forEach((theme) => {
    buildEnterableInfrastructureBuilding(
      worldGroup,
      buildings,
      colliders,
      doors,
      walkableSurfaces,
      glassTowerMat,
      rooftopEquipMat,
      theme
    );
  });

  // 5. 3D Foliage & Grass Clusters (InstancedMesh along roads and safehouse)
  const grassClusterGeo = new THREE.ConeGeometry(0.35, 0.7, 5);
  const grassClusterMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 });
  const grassCount = 180;
  const grassMesh = new THREE.InstancedMesh(grassClusterGeo, grassClusterMat, grassCount);
  const dummy = new THREE.Object3D();

  let grassIdx = 0;
  // Along parkways and safehouse hill
  for (let i = 0; i < grassCount; i++) {
    const gx = (Math.random() - 0.5) * 160;
    const gz = (Math.random() - 0.5) * 160;
    // Don't place in ocean or directly on road
    if (gx < -65 || Math.abs(gx + 50) < 10 || Math.abs(gx) < 10 || Math.abs(gx - 45) < 10) continue;

    dummy.position.set(gx, 0.35, gz);
    const s = 0.7 + Math.random() * 0.6;
    dummy.scale.set(s, s, s);
    dummy.rotation.y = Math.random() * Math.PI * 2;
    dummy.updateMatrix();
    grassMesh.setMatrixAt(grassIdx++, dummy.matrix);
  }
  grassMesh.count = grassIdx;
  grassMesh.instanceMatrix.needsUpdate = true;
  worldGroup.add(grassMesh);

  // 6. Street Lamps & Palm Trees along Downtown Arterial Avenues (Shared Geometries, Zero Extra WebGL Lights)
  const streetLightMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8 });
  const lampLightMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
  const sharedPoleGeo = new THREE.CylinderGeometry(0.12, 0.16, 5.5, 8);
  const sharedLampHeadGeo = new THREE.BoxGeometry(0.8, 0.25, 0.4);
  const sharedPalmTrunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 6, 7);
  const sharedPalmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const sharedFrondsGeo = new THREE.ConeGeometry(3.5, 1.8, 7);
  const sharedFrondsMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });

  [-68.5, -55.5, -32, -20, 4, 16, 40, 52].forEach(lx => {
    // Only along downtown avenues (ends cleanly at z = 36 before Safehouse Hill at z = 52)
    for (let lz = -104; lz <= 36; lz += 28) {
      const pole = new THREE.Mesh(sharedPoleGeo, streetLightMat);
      pole.position.set(lx, 2.75, lz);
      worldGroup.add(pole);

      // Solid streetlamp pole collider
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(lx - 0.22, 0, lz - 0.22),
          new THREE.Vector3(lx + 0.22, 5.6, lz + 0.22)
        )
      );

      const lampHead = new THREE.Mesh(sharedLampHeadGeo, lampLightMat);
      lampHead.position.set(lx + (lx < -10 ? 0.4 : -0.4), 5.4, lz);
      worldGroup.add(lampHead);

      // Coastal boulevard palm trees overlooking the ocean
      if (lx === -68.5) {
        const palmX = lx - 2.0;
        const palmZ = lz + 14;
        const trunk = new THREE.Mesh(sharedPalmTrunkGeo, sharedPalmTrunkMat);
        trunk.position.set(palmX, 3.0, palmZ);
        trunk.rotation.z = (Math.random() - 0.5) * 0.15;
        worldGroup.add(trunk);

        const fronds = new THREE.Mesh(sharedFrondsGeo, sharedFrondsMat);
        fronds.position.set(palmX, 6.2, palmZ);
        worldGroup.add(fronds);

        // Solid palm trunk collider
        colliders.push(
          new THREE.Box3(
            new THREE.Vector3(palmX - 0.42, 0, palmZ - 0.42),
            new THREE.Vector3(palmX + 0.42, 6.5, palmZ + 0.42)
          )
        );
      }
    }
  });

  // 7. Modern Luxury Safehouse Estate & Outdoor Motor Court
  // Located on Safehouse Hill plateau (x: 18, z: 82, elevation ~3.2m)
  const safehouseGroup = new THREE.Group();
  safehouseGroup.position.set(18, 3.2, 82);

  // PBR Architectural Materials
  const travertineMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.1 });
  const modernWallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.85 });
  const woodFloorMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.45 });
  const teakDeckMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.55 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.7 });
  const glassPanelMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.45 });
  const poolWaterMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.08, metalness: 0.75, transparent: true, opacity: 0.85 });
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 });
  const tvFrameMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.2, metalness: 0.9 });
  const tvScreenMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 1.2 });
  const fireplaceMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.5 });

  // (A) OUTDOOR MOTOR COURT & DRIVEWAY PLAZA (Clearly OUTSIDE in front of the house: z: -28 to -8 -> world z: 54 to 74)
  const motorCourtGeo = new THREE.BoxGeometry(32, 0.22, 22);
  const motorCourtMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }); // Polished dark slate cobblestone
  const motorCourt = new THREE.Mesh(motorCourtGeo, motorCourtMat);
  motorCourt.position.set(0, 0.05, -17);
  motorCourt.receiveShadow = true;
  safehouseGroup.add(motorCourt);

  // Central Landscaped Turnaround Roundabout with Luxury Two-Tier Marble Fountain
  const islandCurbGeo = new THREE.CylinderGeometry(3.6, 3.8, 0.35, 24);
  const islandCurb = new THREE.Mesh(islandCurbGeo, travertineMat);
  islandCurb.position.set(0, 0.25, -17);
  safehouseGroup.add(islandCurb);

  // Lower Marble Fountain Tier
  const fountainBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.5, 20), marbleMat);
  fountainBowl.position.set(0, 0.5, -17);
  safehouseGroup.add(fountainBowl);

  const fountainWater = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.4, 20), poolWaterMat);
  fountainWater.position.set(0, 0.58, -17);
  safehouseGroup.add(fountainWater);

  // Upper Fountain Pedestal & Jet
  const fountainPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.8, 12), marbleMat);
  fountainPedestal.position.set(0, 0.95, -17);
  safehouseGroup.add(fountainPedestal);

  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.2, 0.35, 16), marbleMat);
  upperBowl.position.set(0, 1.35, -17);
  safehouseGroup.add(upperBowl);

  const fountainJet = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
  );
  fountainJet.position.set(0, 1.68, -17);
  safehouseGroup.add(fountainJet);

  // Flanking Royal Palms in Landscaped Stone Planters (Symmetrically spaced on sides, zero overlap)
  [-12, 12].forEach(palmX => {
    const planter = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 0.5, 16), travertineMat);
    planter.position.set(palmX, 0.25, -17);
    safehouseGroup.add(planter);

    const palmSoil = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.52, 16), new THREE.MeshStandardMaterial({ color: 0x2e1809, roughness: 0.9 }));
    palmSoil.position.set(palmX, 0.26, -17);
    safehouseGroup.add(palmSoil);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 7.5, 8), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }));
    trunk.position.set(palmX, 3.8, -17);
    safehouseGroup.add(trunk);

    const fronds = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 }));
    fronds.position.set(palmX, 7.6, -17);
    safehouseGroup.add(fronds);
  });

  // Designated Outdoor Parking Stalls (Marked with white stripes and stone curb stops outside in the open air)
  // Stall 1 (Left): x: -8, z: -24 (world: 10, 58) for BMW M5 Competition
  // Stall 2 (Right): x: 0, z: -24 (world: 18, 58) for Kawasaki Ninja S2R
  [-8, 0].forEach(px => {
    // White parking bay outline stripes
    const stripeL = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 5.5), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    stripeL.rotateX(-Math.PI / 2);
    stripeL.position.set(px - 1.6, 0.18, -24);
    safehouseGroup.add(stripeL);

    const stripeR = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 5.5), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    stripeR.rotateX(-Math.PI / 2);
    stripeR.position.set(px + 1.6, 0.18, -24);
    safehouseGroup.add(stripeR);

    // Stone wheel curb stop
    const curbStop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.28), travertineMat);
    curbStop.position.set(px, 0.25, -26.5);
    safehouseGroup.add(curbStop);
  });

  // Outdoor Modern Stainless Landscape Bollard Lights along driveway perimeter
  const sharedBollardGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8);
  const sharedBollardCapGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.14, 8);
  const sharedBollardGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  [-15, 15].forEach(bx => {
    for (let bz = -26; bz <= -8; bz += 6) {
      const bollard = new THREE.Mesh(sharedBollardGeo, darkTrimMat);
      bollard.position.set(bx, 0.5, bz);
      safehouseGroup.add(bollard);

      const bollardCap = new THREE.Mesh(sharedBollardCapGeo, sharedBollardGlowMat);
      bollardCap.position.set(bx, 0.88, bz);
      safehouseGroup.add(bollardCap);
    }
  });

  // Scenic Cliffside Helipad on Safehouse Estate (Positioned to the West overlooking the Endless Ocean)
  // Relative x: -24, z: -10 (world coords: x = -6, z = 72, y = 3.25)
  const helipadBaseGeo = new THREE.CylinderGeometry(5.8, 6.2, 0.35, 32);
  const helipadBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }); // Reinforced aviation tarmac
  const helipadBase = new THREE.Mesh(helipadBaseGeo, helipadBaseMat);
  helipadBase.position.set(-24, 0.18, -10);
  helipadBase.receiveShadow = true;
  safehouseGroup.add(helipadBase);

  // Outer Yellow Warning Ring
  const yellowRingGeo = new THREE.RingGeometry(4.8, 5.2, 32);
  yellowRingGeo.rotateX(-Math.PI / 2);
  const yellowRing = new THREE.Mesh(yellowRingGeo, new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }));
  yellowRing.position.set(-24, 0.36, -10);
  safehouseGroup.add(yellowRing);

  // Inner Touchdown Circle
  const touchRingGeo = new THREE.RingGeometry(2.4, 2.65, 32);
  touchRingGeo.rotateX(-Math.PI / 2);
  const touchRing = new THREE.Mesh(touchRingGeo, new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }));
  touchRing.position.set(-24, 0.36, -10);
  safehouseGroup.add(touchRing);

  // Bold White Helipad "H" Marking
  const hBarL = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.2), new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
  hBarL.rotateX(-Math.PI / 2);
  hBarL.position.set(-25.2, 0.362, -10);
  safehouseGroup.add(hBarL);

  const hBarR = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.2), new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
  hBarR.rotateX(-Math.PI / 2);
  hBarR.position.set(-22.8, 0.362, -10);
  safehouseGroup.add(hBarR);

  const hBarC = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.55), new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
  hBarC.rotateX(-Math.PI / 2);
  hBarC.position.set(-24, 0.363, -10);
  safehouseGroup.add(hBarC);

  // 8 Perimeter Flush Aviation LED Landing Beacons (Alternating Amber & Green)
  const sharedPadBeaconGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.15, 8);
  const greenBeaconMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const lx = -24 + Math.cos(angle) * 5.4;
    const lz = -10 + Math.sin(angle) * 5.4;
    const beaconBulb = new THREE.Mesh(sharedPadBeaconGeo, i % 2 === 0 ? greenBeaconMat : amberBeaconMat);
    beaconBulb.position.set(lx, 0.36, lz);
    safehouseGroup.add(beaconBulb);
  }

  // Connecting Paved Walkway between Motor Court (x: -16) and Helipad (x: -24)
  const walkwayGeo = new THREE.BoxGeometry(8.5, 0.18, 3.5);
  const walkway = new THREE.Mesh(walkwayGeo, motorCourtMat);
  walkway.position.set(-20, 0.1, -10);
  walkway.receiveShadow = true;
  safehouseGroup.add(walkway);

  // Register Walkable Surface for Outdoor Motor Court & Driveway (world coords)
  walkableSurfaces.push({
    minX: 18 - 16,
    maxX: 18 + 16,
    minZ: 82 - 28,
    maxZ: 82 - 7,
    baseHeight: 3.25
  });

  // Register Walkable Surface for Helipad & Walkway (world coords: x = -12 to 0, z = 66 to 78)
  walkableSurfaces.push({
    minX: 18 - 30, // -12
    maxX: 18 - 18, // 0
    minZ: 82 - 16, // 66
    maxZ: 82 - 4,  // 78
    baseHeight: 3.4
  });

  // (B) MODERN ARCHITECTURAL LUXURY VILLA (z: -6 to +16 -> world coords z: 76 to 98)
  // 1. Elevated Travertine Terrace Foundation Slab
  const villaFloor = new THREE.Mesh(new THREE.BoxGeometry(26, 0.35, 23), travertineMat);
  villaFloor.position.set(1.0, 0.15, 5.0);
  villaFloor.receiveShadow = true;
  safehouseGroup.add(villaFloor);

  // Interior Hardwood Living Floor Overlay
  const oakLivingFloor = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 13), woodFloorMat);
  oakLivingFloor.position.set(-3.5, 0.34, 1.5);
  safehouseGroup.add(oakLivingFloor);

  // 2. Cantilever Architectural Roof (Overhangs entrance porch and ocean view glass)
  const roofGeo = new THREE.BoxGeometry(27.5, 0.38, 24.5);
  const villaRoof = new THREE.Mesh(roofGeo, modernWallMat);
  villaRoof.position.set(1.0, 5.2, 5.0);
  villaRoof.castShadow = true;
  safehouseGroup.add(villaRoof);

  // 3. Exterior Architectural Walls & Panoramic Floor-to-Ceiling Glass
  // North Front Entrance Wall (z = -6.0) with central grand double doors
  const vWallFrontL = new THREE.Mesh(new THREE.BoxGeometry(9.0, 4.8, 0.35), modernWallMat);
  vWallFrontL.position.set(-8.0, 2.6, -6.0);
  safehouseGroup.add(vWallFrontL);

  const vWallFrontR = new THREE.Mesh(new THREE.BoxGeometry(11.5, 4.8, 0.35), modernWallMat);
  vWallFrontR.position.set(6.5, 2.6, -6.0);
  safehouseGroup.add(vWallFrontR);

  // Cantilever Porte-Cochère Canopy over front doors
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.22, 4.2), darkTrimMat);
  canopy.position.set(-1.0, 3.8, -7.8);
  canopy.castShadow = true;
  safehouseGroup.add(canopy);

  // West Wall (x = -12.0) with ocean view glass panels
  const vWallWestSolid = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, 7.0), modernWallMat);
  vWallWestSolid.position.set(-12.0, 2.6, -2.5);
  safehouseGroup.add(vWallWestSolid);

  const vWallWestGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.2, 14.0), glassPanelMat);
  vWallWestGlass.position.set(-12.0, 2.4, 8.0);
  safehouseGroup.add(vWallWestGlass);

  // East Wall (x = +14.0)
  const vWallEast = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.8, 22.0), modernWallMat);
  vWallEast.position.set(14.0, 2.6, 5.0);
  safehouseGroup.add(vWallEast);

  // South Ocean View Curtain Wall (z = +16.0) - Floor-to-ceiling glass looking at endless sea
  const vWallSouthGlass = new THREE.Mesh(new THREE.BoxGeometry(25.5, 4.4, 0.12), glassPanelMat);
  vWallSouthGlass.position.set(1.0, 2.4, 16.0);
  safehouseGroup.add(vWallSouthGlass);

  // (C) LUXURY INTERIOR ROOMS & FURNISHINGS
  // 1. Open Great Room (Sectional Sofa, 85" TV Wall, Linear Fireplace)
  const sofaMesh = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.72, 1.4), sofaMat);
  sofaMesh.position.set(-4.0, 0.7, 2.0);
  safehouseGroup.add(sofaMesh);

  const sofaReturn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 2.6), sofaMat);
  sofaReturn.position.set(-6.5, 0.7, 0.8);
  safehouseGroup.add(sofaReturn);

  const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.38, 1.1), darkTrimMat);
  coffeeTable.position.set(-4.0, 0.52, 0.0);
  safehouseGroup.add(coffeeTable);

  // 85-Inch 4K OLED Smart TV Feature Wall
  const tvWall = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.2, 0.15), darkTrimMat);
  tvWall.position.set(-4.0, 2.4, -5.7);
  safehouseGroup.add(tvWall);

  const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.0, 0.08), tvScreenMat);
  tvScreen.position.set(-4.0, 2.5, -5.58);
  safehouseGroup.add(tvScreen);

  // Linear Travertine Fireplace with Glowing Embers
  const fireplaceHearth = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 0.6), travertineMat);
  fireplaceHearth.position.set(-4.0, 0.55, -5.4);
  safehouseGroup.add(fireplaceHearth);

  const flameEmbers = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.25), fireplaceMat);
  flameEmbers.position.set(-4.0, 0.78, -5.4);
  safehouseGroup.add(flameEmbers);

  // Emissive embers provide fireplace glow without extra dynamic PointLight overhead

  // 2. Gourmet Kitchen with Calacatta Marble Waterfall Island
  const kitchenIsland = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.95, 1.5), marbleMat);
  kitchenIsland.position.set(6.0, 0.8, 1.0);
  kitchenIsland.castShadow = true;
  safehouseGroup.add(kitchenIsland);

  // Modern Barstools
  [-1.2, 0, 1.2].forEach(bx => {
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.75, 12), leatherMat);
    stool.position.set(6.0 + bx, 0.7, -0.2);
    safehouseGroup.add(stool);
  });

  // Built-in Stainless Double Refrigerator & Wine Cooler
  const fridge = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 1.0), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.95, roughness: 0.15 }));
  fridge.position.set(12.5, 1.6, -5.3);
  safehouseGroup.add(fridge);

  // 3. Master Bedroom Suite (King Platform Bed & Walnut Wall)
  const bedHeadboard = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.2), new THREE.MeshStandardMaterial({ color: 0x451a03 }));
  bedHeadboard.position.set(-5.5, 1.1, 15.6);
  safehouseGroup.add(bedHeadboard);

  const bedMat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 2.6), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 }));
  bedMat.position.set(-5.5, 0.6, 14.2);
  safehouseGroup.add(bedMat);

  const bedPillows = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.5), new THREE.MeshStandardMaterial({ color: 0x38bdf8 }));
  bedPillows.position.set(-5.5, 0.95, 15.1);
  safehouseGroup.add(bedPillows);

  // (D) OUTDOOR LUXURY INFINITY POOL & OCEAN SUN DECK (x: 4 to 14, z: 6 to 16 -> world coords: 22 to 32, 88 to 98)
  // Recessed Turquoise Pool Water Basin
  const poolBasinGeo = new THREE.BoxGeometry(8.0, 0.45, 6.2);
  const poolWater = new THREE.Mesh(poolBasinGeo, poolWaterMat);
  poolWater.position.set(8.5, 0.22, 10.8);
  safehouseGroup.add(poolWater);

  // Emissive underwater LED strip strips along pool basin
  [6.0, 11.0].forEach(px => {
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.2), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    ledStrip.position.set(px, 0.25, 10.8);
    safehouseGroup.add(ledStrip);
  });

  // Teak Wood Pool Deck Surrounds (North sunbathing apron, west & east borders, zero overlap with water)
  // North Sun Deck Apron (Where loungers sit)
  const northSunDeck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 2.2), teakDeckMat);
  northSunDeck.position.set(8.5, 0.35, 6.6);
  safehouseGroup.add(northSunDeck);

  // West Walkway Border
  const westWalkway = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 6.2), teakDeckMat);
  westWalkway.position.set(3.9, 0.35, 10.8);
  safehouseGroup.add(westWalkway);

  // East Infinity Rim Border
  const eastInfinityRim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 6.2), teakDeckMat);
  eastInfinityRim.position.set(13.1, 0.35, 10.8);
  safehouseGroup.add(eastInfinityRim);

  // South Ocean Infinity Weir Curb
  const southInfinityCurb = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.22, 1.2), travertineMat);
  southInfinityCurb.position.set(8.5, 0.35, 14.5);
  safehouseGroup.add(southInfinityCurb);

  // Poolside Sun Loungers
  [7.0, 9.5].forEach(lx => {
    const lounger = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 2.2), leatherMat);
    lounger.position.set(lx, 0.55, 6.5);
    safehouseGroup.add(lounger);
  });

  // Frameless Glass Edge Railing overlooking the ocean
  const glassRailS = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.1, 0.08), glassPanelMat);
  glassRailS.position.set(8.5, 0.9, 15.0);
  safehouseGroup.add(glassRailS);

  const glassRailE = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 9.0), glassPanelMat);
  glassRailE.position.set(13.8, 0.9, 10.5);
  safehouseGroup.add(glassRailE);

  // (E) INTERACTIVE ENTRANCE DOUBLE DOORS (Facing Outdoor Motor Court at z = -6.0)
  const villaDoorGroup = new THREE.Group();
  villaDoorGroup.position.set(-1.0, 0.35, -5.9);

  const vFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.8 });
  const vFrameTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.25), vFrameMat);
  vFrameTop.position.set(0, 2.8, 0);
  villaDoorGroup.add(vFrameTop);

  [-1.35, 1.35].forEach(vx => {
    const vPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 0.25), vFrameMat);
    vPost.position.set(vx, 1.4, 0);
    villaDoorGroup.add(vPost);
  });

  const vDoorLeafGeo = new THREE.BoxGeometry(1.22, 2.65, 0.08);
  const vDoorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85, transparent: true, opacity: 0.85 });
  const vBrassMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.95, roughness: 0.1 });

  // Left Door Leaf
  const villaDoorL = new THREE.Group();
  villaDoorL.position.set(-1.25, 0, 0);
  const vPanelL = new THREE.Mesh(vDoorLeafGeo, vDoorMat);
  vPanelL.position.set(0.61, 1.35, 0);
  villaDoorL.add(vPanelL);

  const vHandleL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6), vBrassMat);
  vHandleL.position.set(1.1, 1.35, 0.08);
  villaDoorL.add(vHandleL);
  villaDoorGroup.add(villaDoorL);

  // Right Door Leaf
  const villaDoorR = new THREE.Group();
  villaDoorR.position.set(1.25, 0, 0);
  const vPanelR = new THREE.Mesh(vDoorLeafGeo, vDoorMat);
  vPanelR.position.set(-0.61, 1.35, 0);
  villaDoorR.add(vPanelR);

  const vHandleR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6), vBrassMat);
  vHandleR.position.set(-1.1, 1.35, 0.08);
  villaDoorR.add(vHandleR);
  villaDoorGroup.add(villaDoorR);

  safehouseGroup.add(villaDoorGroup);

  doors.push({
    id: 'door_safehouse_main',
    name: 'Safehouse Grand Entrance',
    group: villaDoorGroup,
    doorLeafLeft: villaDoorL,
    doorLeafRight: villaDoorR,
    position: new THREE.Vector3(18 - 1.0, 3.2, 82 - 5.9),
    isOpen: false,
    currentProgress: 0,
    targetProgress: 0,
    type: 'swing'
  });

  // Solid Collision Boxes for Safehouse Interior, Exterior Curtain Walls, Fountain, Planters & Furnishings (World center: 18, 3.2, 82)
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 12.3, 3.2, 82 - 6.2), new THREE.Vector3(18 - 11.7, 8.5, 82 + 16.2))); // West wall & ocean glass
  colliders.push(new THREE.Box3(new THREE.Vector3(18 + 13.7, 3.2, 82 - 6.2), new THREE.Vector3(18 + 14.3, 8.5, 82 + 16.2))); // East wall
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 12.3, 3.2, 82 - 6.2), new THREE.Vector3(18 - 2.5, 8.5, 82 - 5.7)));   // North Left
  colliders.push(new THREE.Box3(new THREE.Vector3(18 + 0.5, 3.2, 82 - 6.2), new THREE.Vector3(18 + 14.3, 8.5, 82 - 5.7)));    // North Right
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 12.3, 3.2, 82 + 15.7), new THREE.Vector3(18 + 14.3, 8.5, 82 + 16.3))); // South ocean view glass wall
  colliders.push(new THREE.Box3(new THREE.Vector3(18 + 3.2, 3.2, 82 + 14.8), new THREE.Vector3(18 + 14.0, 4.7, 82 + 15.3)));  // Poolside south glass railing
  colliders.push(new THREE.Box3(new THREE.Vector3(18 + 4.0, 3.2, 82 + 0.2), new THREE.Vector3(18 + 8.2, 4.5, 82 + 1.8)));     // Kitchen island
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 6.2, 3.2, 82 + 1.2), new THREE.Vector3(18 - 1.8, 4.4, 82 + 2.8)));     // Great room sofa
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 7.3, 3.2, 82 - 0.6), new THREE.Vector3(18 - 5.7, 4.4, 82 + 2.2)));     // Sofa chaise return
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 5.1, 3.2, 82 - 0.6), new THREE.Vector3(18 - 2.9, 4.1, 82 + 0.6)));     // Coffee table
  colliders.push(new THREE.Box3(new THREE.Vector3(18 + 11.6, 3.2, 82 - 5.9), new THREE.Vector3(18 + 13.4, 6.2, 82 - 4.7)));   // Built-in fridge
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 6.9, 3.2, 82 + 12.8), new THREE.Vector3(18 - 4.1, 4.8, 82 + 15.8)));   // Master King bed
  // Motor Court Central Marble Fountain (world: 18, 3.2, 65)
  colliders.push(new THREE.Box3(new THREE.Vector3(18 - 3.4, 3.2, 65 - 3.4), new THREE.Vector3(18 + 3.4, 5.4, 65 + 3.4)));
  // Motor Court Royal Palm Planters (world: 6, 65 and 30, 65)
  [-12, 12].forEach((px) => {
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(18 + px - 1.55, 3.2, 65 - 1.55),
        new THREE.Vector3(18 + px + 1.55, 10.8, 65 + 1.55)
      )
    );
  });

  // Register Walkable Surface for Safehouse Interior & Infinity Deck
  walkableSurfaces.push({
    minX: 18 - 12,
    maxX: 18 + 14,
    minZ: 82 - 6,
    maxZ: 82 + 16,
    baseHeight: 3.3
  });

  worldGroup.add(safehouseGroup);

  // 8. Coastal Marina & Pier (x: -78, z: 45) - Accessible Walkable Deepwater Marina
  const pierGeo = new THREE.BoxGeometry(14, 1.2, 62);
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
  const pier = new THREE.Mesh(pierGeo, pierMat);
  pier.position.set(-78, 0.6, 45);
  pier.receiveShadow = true;
  worldGroup.add(pier);

  // Solid underwater pier hull/pilings foundation (keeps swimmers from clipping through solid pier below deck!)
  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(-85, -12.0, 14),
      new THREE.Vector3(-71, 0.95, 76)
    )
  );

  // Walkable Surface on top of the Pier so players can walk out to the Superyachts!
  walkableSurfaces.push({
    minX: -85,
    maxX: -71,
    minZ: 14,
    maxZ: 76,
    baseHeight: 1.2
  });

  // Pier Handrails on inner edge
  const metalRailMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 });
  const pierRailGeo = new THREE.CylinderGeometry(0.04, 0.04, 60);
  pierRailGeo.rotateX(Math.PI / 2);
  const pierRail = new THREE.Mesh(pierRailGeo, metalRailMat);
  pierRail.position.set(-71.2, 1.9, 45);
  worldGroup.add(pierRail);

  // Safehouse Private Coastal Boat Slip & Dock (x: -72, z: 86)
  const safehouseDockGeo = new THREE.BoxGeometry(12, 1.0, 16);
  const safehouseDock = new THREE.Mesh(safehouseDockGeo, pierMat);
  safehouseDock.position.set(-72, 0.5, 86);
  safehouseDock.receiveShadow = true;
  worldGroup.add(safehouseDock);

  // Solid underwater safehouse dock foundation
  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(-78, -12.0, 78),
      new THREE.Vector3(-66, 0.78, 94)
    )
  );

  walkableSurfaces.push({
    minX: -78,
    maxX: -66,
    minZ: 78,
    maxZ: 94,
    baseHeight: 1.0
  });

  // Marina Lighthouse with sweeping searchlight beam
  const lhGroup = new THREE.Group();
  lhGroup.position.set(-82, 0.6, 75);

  const lhTowerGeo = new THREE.CylinderGeometry(1.2, 1.8, 14, 16);
  const lhTowerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const lhTower = new THREE.Mesh(lhTowerGeo, lhTowerMat);
  lhTower.position.y = 7;
  lhGroup.add(lhTower);

  const lhLanternGeo = new THREE.SphereGeometry(1.2, 16, 16);
  const lhLantern = new THREE.Mesh(lhLanternGeo, new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef08a,
    emissiveIntensity: 1.2
  }));
  lhLantern.position.y = 14.5;
  lhGroup.add(lhLantern);

  worldGroup.add(lhGroup);
  colliders.push(new THREE.Box3(
    new THREE.Vector3(-82 - 2, 0.6, 75 - 2),
    new THREE.Vector3(-82 + 2, 0.6 + 15, 75 + 2)
  ));

  // 9. Mountain Peak Lookout & Radiotower (x: 90, z: -50, height ~28m)
  const peakGroup = new THREE.Group();
  peakGroup.position.set(90, 24, -50);

  const towerTrussGeo = new THREE.CylinderGeometry(0.3, 1.8, 22, 4);
  const towerTrussMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.8, wireframe: true });
  const tower = new THREE.Mesh(towerTrussGeo, towerTrussMat);
  tower.position.y = 11;
  peakGroup.add(tower);

  const redStrobeBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  redStrobeBulb.position.y = 22.5;
  peakGroup.add(redStrobeBulb);

  worldGroup.add(peakGroup);
  colliders.push(new THREE.Box3(
    new THREE.Vector3(90 - 2, 24, -50 - 2),
    new THREE.Vector3(90 + 2, 24 + 22, -50 + 2)
  ));

  // 10. Upgraded Ponderosa Pine Forest, Mossy Granite Boulders & Wild Lush/Fine Grass Tufts (pine_forest_at_sunset PBR)
  // Helper: Merge multiple oriented quad cards into ONE crisp BufferGeometry for single-draw-call InstancedMesh canopies & grass!
  const buildMergedCardGeometry = (
    cards: Array<{
      width: number;
      height: number;
      pos: [number, number, number];
      rot: [number, number, number];
      upBiasNormal?: boolean;
    }>
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const dummy = new THREE.Object3D();
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();

    const baseVerts: [number, number, number][] = [
      [-0.5, 0, 0],
      [0.5, 0, 0],
      [0.5, 1, 0],
      [-0.5, 1, 0],
    ];
    const baseUvs: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];

    for (let c = 0; c < cards.length; c++) {
      const card = cards[c];
      dummy.position.set(card.pos[0], card.pos[1], card.pos[2]);
      dummy.rotation.set(card.rot[0], card.rot[1], card.rot[2]);
      dummy.updateMatrix();
      const baseIdx = c * 4;

      for (let k = 0; k < 4; k++) {
        v.set(baseVerts[k][0] * card.width, baseVerts[k][1] * card.height, 0).applyMatrix4(dummy.matrix);
        positions.push(v.x, v.y, v.z);

        if (card.upBiasNormal) {
          n.set(0, 0.86, 0.5).normalize().applyEuler(dummy.rotation).normalize();
          n.y = Math.max(0.55, Math.abs(n.y));
          n.normalize();
        } else {
          n.set(0, 0.35, 1).normalize().applyEuler(dummy.rotation).normalize();
        }
        normals.push(n.x, n.y, n.z);
        uvs.push(baseUvs[k][0], baseUvs[k][1]);
      }

      indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  };

  // Build rich multi-tiered Ponderosa Pine canopy from 18 layered needle-bough cards (full silhouette from ground & helicopter!)
  const createPonderosaCanopyGeometry = (): THREE.BufferGeometry => {
    const cards: Array<{
      width: number;
      height: number;
      pos: [number, number, number];
      rot: [number, number, number];
      upBiasNormal?: boolean;
    }> = [];

    // 4 conical tiered branch whorls from lower crown (y=3.4) up to spire tip (y=11.8)
    const tiers = [
      { y: 3.3, radius: 1.45, width: 4.5, height: 3.1, count: 5, tilt: 0.42, phase: 0.0 },
      { y: 5.5, radius: 1.12, width: 3.9, height: 2.9, count: 5, tilt: 0.36, phase: 0.62 },
      { y: 7.6, radius: 0.78, width: 3.2, height: 2.7, count: 4, tilt: 0.30, phase: 0.35 },
      { y: 9.4, radius: 0.35, width: 2.3, height: 2.5, count: 3, tilt: 0.22, phase: 0.95 },
    ];

    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++) {
        const ang = (i / tier.count) * Math.PI * 2 + tier.phase;
        cards.push({
          width: tier.width,
          height: tier.height,
          pos: [Math.sin(ang) * tier.radius, tier.y, Math.cos(ang) * tier.radius],
          rot: [tier.tilt, ang, 0],
          upBiasNormal: true,
        });
      }
    }

    // Two crossed central spire cards at crown peak so top-down & angled views stay lush and seamless
    cards.push({ width: 2.2, height: 3.1, pos: [0, 9.8, 0], rot: [0, 0.25, 0], upBiasNormal: true });
    cards.push({ width: 2.2, height: 3.1, pos: [0, 9.8, 0], rot: [0, 0.25 + Math.PI / 2, 0], upBiasNormal: true });

    return buildMergedCardGeometry(cards);
  };

  // Build 3-plane crossed wild grass tuft geometry pivoted cleanly at ground y=0
  const createGrassTuftGeometry = (width: number, height: number): THREE.BufferGeometry => {
    return buildMergedCardGeometry([
      { width, height, pos: [0, 0, 0], rot: [0.06, 0, 0], upBiasNormal: true },
      { width, height: height * 0.94, pos: [0, 0, 0], rot: [0.08, Math.PI / 3, 0], upBiasNormal: true },
      { width, height: height * 1.05, pos: [0, 0, 0], rot: [-0.07, (2 * Math.PI) / 3, 0], upBiasNormal: true },
    ]);
  };

  // Tapered Ponderosa Pine trunk with organic root flare & bark normal mapping
  const pineTrunkGeo = new THREE.CylinderGeometry(0.16, 0.50, 9.4, 9, 4);
  const pineTrunkPos = pineTrunkGeo.attributes.position;
  for (let i = 0; i < pineTrunkPos.count; i++) {
    const py = pineTrunkPos.getY(i);
    const px = pineTrunkPos.getX(i);
    const pz = pineTrunkPos.getZ(i);
    // Natural root flare near ground (py < -3.2) and gentle organic trunk bend
    const flare = py < -3.0 ? 1.0 + ((-3.0 - py) / 1.7) * 0.32 : 1.0;
    const bendX = Math.sin((py + 4.7) * 0.35) * 0.12;
    pineTrunkPos.setXYZ(i, px * flare + bendX, py + 4.7, pz * flare);
  }
  pineTrunkGeo.computeVertexNormals();

  const pineTrunkMat = new THREE.MeshStandardMaterial({
    map: pineBarkColorTex,
    normalMap: pineBarkNormalTex,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.92,
    metalness: 0.02,
  });

  const pineCanopyGeo = createPonderosaCanopyGeometry();
  const pineCanopyMat = new THREE.MeshStandardMaterial({
    map: pineFoliageTex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.02,
  });

  // Upgraded Shade Oaks using realistic Ponderosa/Maple bark + rich clustered foliage
  const oakTrunkGeo = new THREE.CylinderGeometry(0.32, 0.58, 7.6, 9, 3);
  oakTrunkGeo.translate(0, 3.8, 0);
  const oakTrunkMat = pineTrunkMat;

  const oakCanopyGeo = buildMergedCardGeometry([
    { width: 6.2, height: 5.0, pos: [0, 5.2, 0], rot: [0.14, 0, 0], upBiasNormal: true },
    { width: 6.2, height: 5.0, pos: [0, 5.2, 0], rot: [0.14, Math.PI / 3, 0], upBiasNormal: true },
    { width: 6.2, height: 5.0, pos: [0, 5.2, 0], rot: [0.14, (2 * Math.PI) / 3, 0], upBiasNormal: true },
    { width: 5.4, height: 4.4, pos: [0, 6.8, 0], rot: [-0.25, Math.PI / 6, 0], upBiasNormal: true },
    { width: 5.4, height: 4.4, pos: [0, 6.8, 0], rot: [-0.25, Math.PI / 6 + Math.PI / 2, 0], upBiasNormal: true },
  ]);
  const oakCanopyMat = new THREE.MeshStandardMaterial({
    map: pineFoliageTex,
    color: 0xd9f99d,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.02,
  });

  // Sculpted Mossy Granite Boulders with real rock_baseColor PBR texture & organic craggy displacement
  const boulderGeo = new THREE.IcosahedronGeometry(2.0, 2);
  const bPos = boulderGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const crag = 0.84 + 0.24 * Math.sin(vx * 2.1 + vz * 1.7) * Math.cos(vy * 2.3 - vx * 1.1);
    const flatBase = vy < -0.6 ? 0.72 : 1.0;
    bPos.setXYZ(i, vx * crag, vy * crag * flatBase, vz * crag);
  }
  boulderGeo.computeVertexNormals();

  const boulderRockTex = forestRockTex.clone();
  boulderRockTex.repeat.set(2, 2);
  boulderRockTex.needsUpdate = true;
  const boulderMat = new THREE.MeshStandardMaterial({
    map: boulderRockTex,
    roughness: 0.90,
    metalness: 0.05,
  });

  // Wild Lush & Fine Forest Grass Tuft Materials (using uploaded grass_lush & grass_fine PNGs)
  const lushGrassGeo = createGrassTuftGeometry(1.75, 1.35);
  const lushGrassMat = new THREE.MeshStandardMaterial({
    map: lushGrassTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
  });

  const fineGrassGeo = createGrassTuftGeometry(1.55, 1.50);
  const fineGrassMat = new THREE.MeshStandardMaterial({
    map: fineGrassTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });

  // Curated open park counts (spacious sightlines, photorealistic pine forest feel & smooth 60 FPS)
  const maxPines = 120;
  const pineTrunkMesh = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, maxPines);
  const pineCanopyMesh = new THREE.InstancedMesh(pineCanopyGeo, pineCanopyMat, maxPines);
  pineTrunkMesh.castShadow = true;
  pineTrunkMesh.receiveShadow = true;
  pineCanopyMesh.castShadow = true;
  const pineDummy = new THREE.Object3D();
  const foliageTint = new THREE.Color();
  let pineIdx = 0;

  const maxOaks = 65;
  const oakTrunkMesh = new THREE.InstancedMesh(oakTrunkGeo, oakTrunkMat, maxOaks);
  const oakCanopyMesh = new THREE.InstancedMesh(oakCanopyGeo, oakCanopyMat, maxOaks);
  oakTrunkMesh.castShadow = true;
  oakCanopyMesh.castShadow = true;
  const oakDummy = new THREE.Object3D();
  let oakIdx = 0;

  const maxBoulders = 28;
  const boulderMesh = new THREE.InstancedMesh(boulderGeo, boulderMat, maxBoulders);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  const boulderDummy = new THREE.Object3D();
  let boulderIdx = 0;

  const maxLushGrass = 360;
  const lushGrassMesh = new THREE.InstancedMesh(lushGrassGeo, lushGrassMat, maxLushGrass);
  const maxFineGrass = 340;
  const fineGrassMesh = new THREE.InstancedMesh(fineGrassGeo, fineGrassMat, maxFineGrass);
  const grassDummy = new THREE.Object3D();
  let lushGrassIdx = 0;
  let fineGrassIdx = 0;

  // Helper to ensure park foliage stays strictly on dry park grass and clear of city, roads, mountain peak, and racing corridor
  function isValidFoliageLocation(x: number, z: number): boolean {
    if (getDistanceOutsideCoast(x, z) > 0) return false;
    const elev = getTerrainElevation(x, z);
    if (elev < 0.25) return false;
    // Clear of downtown city center grid
    if (x >= -70 && x <= 58 && z >= -115 && z <= 50) return false;
    // Clear of East Highway Connector & Racing Start/Finish Paddock
    if (x >= 45 && x <= 325 && z >= -55 && z <= 55) return false;
    // Clear of Safehouse estate plateau, helipad, and driveway
    if (x >= -24 && x <= 44 && z >= 38 && z <= 108) return false;
    // Clear of Marina pier and boat launch
    if (x <= -55 && z >= 25 && z <= 95) return false;
    // Clear of Mount Chiliad climbing ridge summit so cars/players can climb straight to the peak!
    if (Math.hypot(x - 95, z - (-55)) < 48) return false;
    // Clear of Wano Coastal Dojo Sanctuary plateau
    if (Math.hypot(x - 82, z - 122) < 28) return false;
    // Clear of Mount Chiliad Tactical Airbase & Off-Road ATV Park
    if (Math.hypot(x - 118, z - (-136)) < 36) return false;
    return true;
  }

  const placePonderosaPine = (fx: number, fz: number, scale: number) => {
    if (pineIdx >= maxPines) return;
    const fy = getTerrainElevation(fx, fz);
    const yaw = Math.random() * Math.PI * 2;
    const leanX = (Math.random() - 0.5) * 0.06;
    const leanZ = (Math.random() - 0.5) * 0.06;
    pineDummy.position.set(fx, fy - 0.15, fz);
    pineDummy.scale.set(scale, scale * (0.95 + Math.random() * 0.22), scale);
    pineDummy.rotation.set(leanX, yaw, leanZ);
    pineDummy.updateMatrix();
    pineTrunkMesh.setMatrixAt(pineIdx, pineDummy.matrix);
    pineCanopyMesh.setMatrixAt(pineIdx, pineDummy.matrix);

    // Subtle sunset-forest pine hue variation
    foliageTint.setHSL(0.26 + Math.random() * 0.05, 0.28 + Math.random() * 0.12, 0.78 + Math.random() * 0.20);
    pineCanopyMesh.setColorAt(pineIdx, foliageTint);
    pineIdx++;

    // Solid Ponderosa Pine Trunk Collider (prevents characters & vehicles from passing through trees!)
    const trunkR = 0.44 * scale;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(fx - trunkR, fy - 0.5, fz - trunkR),
        new THREE.Vector3(fx + trunkR, fy + 9.4 * scale, fz + trunkR)
      )
    );
  };

  const placeParkOak = (fx: number, fz: number, scale: number) => {
    if (oakIdx >= maxOaks) return;
    const fy = getTerrainElevation(fx, fz);
    oakDummy.position.set(fx, fy - 0.15, fz);
    oakDummy.scale.set(scale, scale * (0.92 + Math.random() * 0.18), scale);
    oakDummy.rotation.set((Math.random() - 0.5) * 0.05, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.05);
    oakDummy.updateMatrix();
    oakTrunkMesh.setMatrixAt(oakIdx, oakDummy.matrix);
    oakCanopyMesh.setMatrixAt(oakIdx, oakDummy.matrix);

    foliageTint.setHSL(0.24 + Math.random() * 0.06, 0.32 + Math.random() * 0.12, 0.76 + Math.random() * 0.22);
    oakCanopyMesh.setColorAt(oakIdx, foliageTint);
    oakIdx++;

    // Solid Park Oak Trunk Collider
    const trunkR = 0.42 * scale;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(fx - trunkR, fy - 0.5, fz - trunkR),
        new THREE.Vector3(fx + trunkR, fy + 7.2 * scale, fz + trunkR)
      )
    );
  };

  // 1. Northern Ponderosa Pine Forest Grove (z: -118 to -182)
  for (let i = 0; i < 54; i++) {
    const fx = -52 + Math.random() * 205;
    const fz = -120 - Math.random() * 62;
    if (!isValidFoliageLocation(fx, fz)) continue;
    placePonderosaPine(fx, fz, 0.90 + Math.random() * 0.55);
  }

  // 2. Southern Park Lawn & Pine/Oak Groves (z: 118 to 184)
  for (let i = 0; i < 42; i++) {
    const fx = -50 + Math.random() * 195;
    const fz = 120 + Math.random() * 62;
    if (!isValidFoliageLocation(fx, fz)) continue;
    const scale = 0.85 + Math.random() * 0.50;
    if (i % 3 === 0 && oakIdx < maxOaks) {
      placeParkOak(fx, fz, scale);
    } else {
      placePonderosaPine(fx, fz, scale);
    }
  }

  // 3. Scenic Ponderosa & Oak Parkland Groves across Eastern Valley Meadows
  for (let i = 0; i < 84; i++) {
    const fx = 165 + (i % 7) * 230 + (Math.random() - 0.5) * 55;
    const fz = -980 + Math.floor(i / 7) * 165 + (Math.random() - 0.5) * 42;
    if (!isValidFoliageLocation(fx, fz)) continue;
    const scale = 0.90 + Math.random() * 0.65;
    if (i % 3 === 0 && oakIdx < maxOaks) {
      placeParkOak(fx, fz, scale);
    } else {
      placePonderosaPine(fx, fz, scale);
    }
  }

  // 4. Sculpted Mossy Granite Boulders (curated scenic park clusters)
  for (let i = 0; i < maxBoulders; i++) {
    const bx = -45 + Math.random() * 260;
    const bz = (i % 2 === 0 ? 1 : -1) * (122 + Math.random() * 58);
    if (!isValidFoliageLocation(bx, bz)) continue;
    if (boulderIdx >= maxBoulders) break;

    const by = getTerrainElevation(bx, bz);
    const bScale = 0.65 + Math.random() * 0.85;
    boulderDummy.position.set(bx, by + 0.65 * bScale, bz);
    boulderDummy.scale.set(bScale * 1.18, bScale * 0.78, bScale * 1.05);
    boulderDummy.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.35);
    boulderDummy.updateMatrix();
    boulderMesh.setMatrixAt(boulderIdx++, boulderDummy.matrix);

    // Solid Mossy Granite Boulder Collider (characters & vehicles cannot clip through rocks!)
    const rockRx = 1.05 * bScale;
    const rockRz = 0.96 * bScale;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(bx - rockRx, by - 0.4, bz - rockRz),
        new THREE.Vector3(bx + rockRx, by + 1.48 * bScale, bz + rockRz)
      )
    );
  }

  // 5. Wild Lush & Fine Forest Grass Clusters (around Pine Groves, Safehouse Park Edge & Eastern Meadows)
  for (let i = 0; i < maxLushGrass + maxFineGrass; i++) {
    const inEastMeadow = i % 3 === 0;
    const gx = inEastMeadow
      ? 162 + Math.random() * 680
      : -56 + Math.random() * 235;
    const gz = inEastMeadow
      ? -480 + Math.random() * 960
      : -182 + Math.random() * 364;
    if (!isValidFoliageLocation(gx, gz)) continue;

    const gy = getTerrainElevation(gx, gz);
    if (gy > 16.0) continue; // Keep rocky high mountain cliffs clean of meadow grass
    const gScale = 0.75 + Math.random() * 0.75;
    grassDummy.position.set(gx, gy - 0.04, gz);
    grassDummy.scale.set(gScale, gScale * (0.85 + Math.random() * 0.45), gScale);
    grassDummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    grassDummy.updateMatrix();

    if (i % 2 === 0 && lushGrassIdx < maxLushGrass) {
      lushGrassMesh.setMatrixAt(lushGrassIdx, grassDummy.matrix);
      foliageTint.setHSL(0.25 + Math.random() * 0.04, 0.25, 0.82 + Math.random() * 0.18);
      lushGrassMesh.setColorAt(lushGrassIdx, foliageTint);
      lushGrassIdx++;
    } else if (fineGrassIdx < maxFineGrass) {
      fineGrassMesh.setMatrixAt(fineGrassIdx, grassDummy.matrix);
      foliageTint.setHSL(0.18 + Math.random() * 0.07, 0.28, 0.84 + Math.random() * 0.16);
      fineGrassMesh.setColorAt(fineGrassIdx, foliageTint);
      fineGrassIdx++;
    }
  }

  // Finalize Instanced Pine Forest, Boulders & Wild Grass Meshes
  pineTrunkMesh.count = pineIdx;
  pineTrunkMesh.instanceMatrix.needsUpdate = true;
  pineCanopyMesh.count = pineIdx;
  pineCanopyMesh.instanceMatrix.needsUpdate = true;
  if (pineCanopyMesh.instanceColor) pineCanopyMesh.instanceColor.needsUpdate = true;
  worldGroup.add(pineTrunkMesh);
  worldGroup.add(pineCanopyMesh);

  oakTrunkMesh.count = oakIdx;
  oakTrunkMesh.instanceMatrix.needsUpdate = true;
  oakCanopyMesh.count = oakIdx;
  oakCanopyMesh.instanceMatrix.needsUpdate = true;
  if (oakCanopyMesh.instanceColor) oakCanopyMesh.instanceColor.needsUpdate = true;
  worldGroup.add(oakTrunkMesh);
  worldGroup.add(oakCanopyMesh);

  boulderMesh.count = boulderIdx;
  boulderMesh.instanceMatrix.needsUpdate = true;
  worldGroup.add(boulderMesh);

  lushGrassMesh.count = lushGrassIdx;
  lushGrassMesh.instanceMatrix.needsUpdate = true;
  if (lushGrassMesh.instanceColor) lushGrassMesh.instanceColor.needsUpdate = true;
  worldGroup.add(lushGrassMesh);

  fineGrassMesh.count = fineGrassIdx;
  fineGrassMesh.instanceMatrix.needsUpdate = true;
  if (fineGrassMesh.instanceColor) fineGrassMesh.instanceColor.needsUpdate = true;
  worldGroup.add(fineGrassMesh);

  // 10B. Build the 100+ KM Grand Endurance Racing Track across the Extended Eastern Parkland!
  const raceTrack = buildGrandRacingTrack(worldGroup, getTerrainElevation, createRealisticAsphaltTexture(), colliders);

  // 10C. Wano Coastal Dojo Pavilion & Vermilion Torii Sanctuary (x: 82, z: 122, y: 4.2)
  {
    const wx = 82;
    const wz = 122;
    const wy = 4.2;
    const wanoGroup = new THREE.Group();
    wanoGroup.position.set(wx, wy, wz);

    const vermilionMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36, metalness: 0.1 });
    const darkLacquerMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3, metalness: 0.25 });
    const goldAccentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.85 });
    const cedarWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.72 });
    const tatamiFloorMat = new THREE.MeshStandardMaterial({ color: 0xd6c38d, roughness: 0.85 });
    const shojiGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.5,
    });
    const stonePlinthMat = new THREE.MeshStandardMaterial({ map: forestRockTex, color: 0x9ca3af, roughness: 0.88 });
    const gravelPlazaMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.94 });

    // Zen Raked Gravel Courtyard Plaza (36m x 36m)
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(20, 21.5, 0.3, 32), gravelPlazaMat);
    plaza.position.y = 0.08;
    plaza.receiveShadow = true;
    wanoGroup.add(plaza);

    // Stepping Stones leading West toward the Safehouse Highlands trail
    for (let s = 0; s < 7; s++) {
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.14, 10), stonePlinthMat);
      stone.position.set(-18 + s * 2.2, 0.22, -10.5 + (s % 2 === 0 ? 0.3 : -0.3));
      stone.receiveShadow = true;
      wanoGroup.add(stone);
    }

    // Towering Vermilion Wano Torii Gate at Entrance (local x: -11, z: -10, facing West-Northwest)
    const torii = new THREE.Group();
    torii.position.set(-10.5, 0.2, -9.5);
    torii.rotation.y = Math.PI * 0.25;
    [-3.1, 3.1].forEach((px) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 1.1, 14), darkLacquerMat);
      base.position.set(px, 0.55, 0);
      base.castShadow = true;
      torii.add(base);

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 7.6, 14), vermilionMat);
      pillar.position.set(px, 4.3, 0);
      pillar.castShadow = true;
      torii.add(pillar);
    });
    // Lower Nuki tie beam + curved upper Kasagi lintel + gold plaque
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.48, 0.42), vermilionMat);
    nuki.position.set(0, 6.45, 0);
    nuki.castShadow = true;
    torii.add(nuki);

    const kasagiBase = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.55, 0.72), vermilionMat);
    kasagiBase.position.set(0, 8.05, 0);
    kasagiBase.castShadow = true;
    torii.add(kasagiBase);

    const kasagiCap = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.34, 0.92), darkLacquerMat);
    kasagiCap.position.set(0, 8.45, 0);
    kasagiCap.castShadow = true;
    torii.add(kasagiCap);

    // Upturned traditional Wano roof tips
    [-5.3, 5.3].forEach((tx) => {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 0.9), darkLacquerMat);
      tip.position.set(tx, 8.66, 0);
      tip.rotation.z = tx > 0 ? 0.34 : -0.34;
      torii.add(tip);
    });

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.35, 0.22), darkLacquerMat);
    plaque.position.set(0, 7.25, 0);
    torii.add(plaque);
    const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.26), goldAccentMat);
    plaqueFrame.position.set(0, 7.25, 0);
    torii.add(plaqueFrame);
    wanoGroup.add(torii);

    // Solid colliders for Torii gate pillars (transformed to world space)
    const toriiCos = Math.cos(Math.PI * 0.25);
    const toriiSin = Math.sin(Math.PI * 0.25);
    [-3.1, 3.1].forEach((px) => {
      const gpx = wx - 10.5 + px * toriiCos;
      const gpz = wz - 9.5 - px * toriiSin;
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(gpx - 0.72, wy, gpz - 0.72),
          new THREE.Vector3(gpx + 0.72, wy + 8.6, gpz + 0.72)
        )
      );
    });

    // Raised Wano Dojo Main Pavilion (centered at local x: 4, z: 3)
    const dx = 4;
    const dz = 3;
    const dojoDeckY = 1.1;

    // Stone foundation plinth + polished cypress engawa + tatami dojo mat
    const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(16.4, 1.0, 13.4), stonePlinthMat);
    stoneBase.position.set(dx, 0.5, dz);
    stoneBase.castShadow = true;
    stoneBase.receiveShadow = true;
    wanoGroup.add(stoneBase);

    const woodDeck = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.16, 13.8), cedarWoodMat);
    woodDeck.position.set(dx, dojoDeckY, dz);
    woodDeck.receiveShadow = true;
    wanoGroup.add(woodDeck);

    const tatamiMatMesh = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.06, 9.4), tatamiFloorMat);
    tatamiMatMesh.position.set(dx, dojoDeckY + 0.1, dz);
    tatamiMatMesh.receiveShadow = true;
    wanoGroup.add(tatamiMatMesh);

    // Walkable Dojo Floor Deck
    walkableSurfaces.push({
      minX: wx + dx - 8.4,
      maxX: wx + dx + 8.4,
      minZ: wz + dz - 6.9,
      maxZ: wz + dz + 6.9,
      baseHeight: wy + dojoDeckY + 0.12,
    });

    // Wide Wooden Entry Steps on Front (-Z face of Dojo)
    for (let st = 0; st < 4; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 0.75), cedarWoodMat);
      step.position.set(dx, 0.24 + st * 0.26, dz - 7.1 - (3 - st) * 0.55);
      step.castShadow = true;
      step.receiveShadow = true;
      wanoGroup.add(step);
    }
    walkableSurfaces.push({
      minX: wx + dx - 2.9,
      maxX: wx + dx + 2.9,
      minZ: wz + dz - 9.2,
      maxZ: wz + dz - 6.8,
      baseHeight: wy + 0.15,
      isStair: true,
      stairAxis: 'z',
      stairStartCoord: wz + dz - 9.2,
      stairEndCoord: wz + dz - 6.8,
      stairStartHeight: wy + 0.15,
      stairEndHeight: wy + dojoDeckY + 0.12,
    });

    // 6 Solid Vermilion Structural Columns supporting Curved Pagoda Roof
    const colPositions: [number, number][] = [
      [dx - 6.6, dz - 5.2],
      [dx + 6.6, dz - 5.2],
      [dx - 6.6, dz],
      [dx + 6.6, dz],
      [dx - 6.6, dz + 5.2],
      [dx + 6.6, dz + 5.2],
    ];
    colPositions.forEach(([cx, cz]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 5.2, 12), vermilionMat);
      col.position.set(cx, dojoDeckY + 2.6, cz);
      col.castShadow = true;
      wanoGroup.add(col);
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(wx + cx - 0.5, wy, wz + cz - 0.5),
          new THREE.Vector3(wx + cx + 0.5, wy + dojoDeckY + 5.4, wz + cz + 0.5)
        )
      );
    });

    // Rear Shoji Sanctuary Wall + Katana Weapon Stand Display (solid back wall)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(13.0, 4.6, 0.45), cedarWoodMat);
    backWall.position.set(dx, dojoDeckY + 2.35, dz + 5.4);
    backWall.castShadow = true;
    wanoGroup.add(backWall);

    const shojiPanel = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.2, 0.52), shojiGlowMat);
    shojiPanel.position.set(dx, dojoDeckY + 2.4, dz + 5.4);
    wanoGroup.add(shojiPanel);

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(wx + dx - 6.7, wy, wz + dz + 5.0),
        new THREE.Vector3(wx + dx + 6.7, wy + dojoDeckY + 5.2, wz + dz + 5.9)
      )
    );

    // Tiered Swept Curved Wano Pagoda Roof (2 tiers + golden roof ridge ornament)
    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(13.2, 2.8, 4), darkLacquerMat);
    lowerRoof.rotation.y = Math.PI / 4;
    lowerRoof.scale.set(1.12, 1.0, 0.94);
    lowerRoof.position.set(dx, dojoDeckY + 6.4, dz);
    lowerRoof.castShadow = true;
    wanoGroup.add(lowerRoof);

    const upperGable = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.1, 7.6), vermilionMat);
    upperGable.position.set(dx, dojoDeckY + 7.5, dz);
    wanoGroup.add(upperGable);

    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(8.8, 2.4, 4), darkLacquerMat);
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.scale.set(1.12, 1.0, 0.9);
    upperRoof.position.set(dx, dojoDeckY + 9.0, dz);
    upperRoof.castShadow = true;
    wanoGroup.add(upperRoof);

    const ridgeGold = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.42, 0.48), goldAccentMat);
    ridgeGold.position.set(dx, dojoDeckY + 10.2, dz);
    wanoGroup.add(ridgeGold);

    // 4 Carved Stone Toro Lanterns around Courtyard (solid colliders)
    const lanternCoords: [number, number][] = [
      [-14.5, -5.5],
      [-5.5, -13.5],
      [-6.0, 10.5],
      [14.5, -6.0],
    ];
    lanternCoords.forEach(([lx, lz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.85, 8), stonePlinthMat);
      post.position.set(lx, 0.95, lz);
      post.castShadow = true;
      wanoGroup.add(post);
      const fireBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), shojiGlowMat);
      fireBox.position.set(lx, 2.1, lz);
      wanoGroup.add(fireBox);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.48, 6), stonePlinthMat);
      cap.position.set(lx, 2.62, lz);
      wanoGroup.add(cap);

      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(wx + lx - 0.55, wy, wz + lz - 0.55),
          new THREE.Vector3(wx + lx + 0.55, wy + 3.0, wz + lz + 0.55)
        )
      );
    });

    // 4 Blossoming Sakura Cherry Trees framing the Wano Sanctuary (solid trunk colliders!)
    const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.78 });
    const sakuraDeepMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.8 });
    const sakuraCoords: [number, number, number][] = [
      [-14.0, 6.5, 1.15],
      [15.5, 11.0, 1.25],
      [16.0, -11.5, 1.05],
      [-2.0, 15.5, 1.2],
    ];
    sakuraCoords.forEach(([sx, sz, sc]) => {
      const sTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * sc, 0.42 * sc, 4.4 * sc, 8), cedarWoodMat);
      sTrunk.position.set(sx, 2.2 * sc, sz);
      sTrunk.castShadow = true;
      wanoGroup.add(sTrunk);

      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 * sc, 1), sakuraMat);
      crown1.position.set(sx, 5.1 * sc, sz);
      crown1.scale.set(1.25, 0.78, 1.15);
      crown1.castShadow = true;
      wanoGroup.add(crown1);

      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9 * sc, 1), sakuraDeepMat);
      crown2.position.set(sx + 1.2 * sc, 4.6 * sc, sz - 0.7 * sc);
      crown2.scale.set(1.1, 0.72, 1.1);
      wanoGroup.add(crown2);

      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(wx + sx - 0.65 * sc, wy, wz + sz - 0.65 * sc),
          new THREE.Vector3(wx + sx + 0.65 * sc, wy + 5.5 * sc, wz + sz + 0.65 * sc)
        )
      );
    });

    worldGroup.add(wanoGroup);
  }

  // 10D. Mount Chiliad Tactical Airbase Helipad & Off-Road ATV Stunt Park (x: 118, z: -136, y: 3.6)
  {
    const ax = 118;
    const az = -136;
    const ay = 3.6;
    const airbaseGroup = new THREE.Group();
    airbaseGroup.position.set(ax, ay, az);

    const concretePadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.86, metalness: 0.08 });
    const hazardYellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 });
    const tacticalOliveMat = new THREE.MeshStandardMaterial({ color: 0x3f4e3a, roughness: 0.72, metalness: 0.18 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.78 });
    const dirtRampMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.92 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });

    // Reinforced Tactical Helipad Apron (22m x 22m centered at local x: 6, z: -2)
    const padX = 6;
    const padZ = -2;
    const helipadSlab = new THREE.Mesh(new THREE.BoxGeometry(22, 0.35, 22), concretePadMat);
    helipadSlab.position.set(padX, 0.14, padZ);
    helipadSlab.receiveShadow = true;
    airbaseGroup.add(helipadSlab);

    walkableSurfaces.push({
      minX: ax + padX - 11.2,
      maxX: ax + padX + 11.2,
      minZ: az + padZ - 11.2,
      maxZ: az + padZ + 11.2,
      baseHeight: ay + 0.32,
    });

    // Yellow Helipad Ring + Tactical "H" Marking
    const ringGeo = new THREE.RingGeometry(7.2, 7.9, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, hazardYellowMat);
    ring.position.set(padX, 0.34, padZ);
    airbaseGroup.add(ring);

    const hLeft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 6.2), hazardYellowMat);
    hLeft.position.set(padX - 2.0, 0.34, padZ);
    airbaseGroup.add(hLeft);
    const hRight = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 6.2), hazardYellowMat);
    hRight.position.set(padX + 2.0, 0.34, padZ);
    airbaseGroup.add(hRight);
    const hMid = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.04, 0.95), hazardYellowMat);
    hMid.position.set(padX, 0.34, padZ);
    airbaseGroup.add(hMid);

    // 4 Corner Aviation Perimeter Beacon Strobes
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    [
      [padX - 10.2, padZ - 10.2],
      [padX + 10.2, padZ - 10.2],
      [padX - 10.2, padZ + 10.2],
      [padX + 10.2, padZ + 10.2],
    ].forEach(([bx, bz]) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.55, 8), darkSteelMat);
      ped.position.set(bx, 0.42, bz);
      airbaseGroup.add(ped);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), amberBeaconMat);
      bulb.position.set(bx, 0.78, bz);
      airbaseGroup.add(bulb);
    });

    // Tactical Air Traffic Control & Radar Tower (local x: 18, z: -13, solid collider)
    const tx = 18;
    const tz = -13;
    const towerBase = new THREE.Mesh(new THREE.BoxGeometry(5.4, 7.2, 5.4), concretePadMat);
    towerBase.position.set(tx, 3.6, tz);
    towerBase.castShadow = true;
    towerBase.receiveShadow = true;
    airbaseGroup.add(towerBase);

    const towerCabin = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 2.9, 2.8, 8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.9, transparent: true, opacity: 0.82 })
    );
    towerCabin.position.set(tx, 8.6, tz);
    airbaseGroup.add(towerCabin);

    const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.45, 8), darkSteelMat);
    towerRoof.position.set(tx, 10.2, tz);
    airbaseGroup.add(towerRoof);

    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 3.2, 8), darkSteelMat);
    radarMast.position.set(tx, 11.8, tz);
    airbaseGroup.add(radarMast);

    const radarDish = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.85, 0.25), hazardYellowMat);
    radarDish.position.set(tx, 13.2, tz);
    radarDish.rotation.y = 0.6;
    airbaseGroup.add(radarDish);

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(ax + tx - 3.0, ay, az + tz - 3.0),
        new THREE.Vector3(ax + tx + 3.0, ay + 12.0, az + tz + 3.0)
      )
    );

    // Armored Tactical Supply Hangar & Cargo Crates (local x: -15, z: -13, solid collider)
    const hx = -15;
    const hz = -13;
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(11.0, 4.6, 7.6), tacticalOliveMat);
    hangar.position.set(hx, 2.3, hz);
    hangar.castShadow = true;
    hangar.receiveShadow = true;
    airbaseGroup.add(hangar);

    const hangarRoof = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.45, 8.4), darkSteelMat);
    hangarRoof.position.set(hx, 4.8, hz);
    airbaseGroup.add(hangarRoof);

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(ax + hx - 5.7, ay, az + hz - 4.0),
        new THREE.Vector3(ax + hx + 5.7, ay + 5.4, az + hz + 4.0)
      )
    );

    // Reinforced Concrete Blast Barriers along North & East perimeter (solid colliders)
    [-8, 0, 8].forEach((bx) => {
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.5, 1.1), concretePadMat);
      barrier.position.set(padX + bx, 0.75, padZ - 13.5);
      barrier.castShadow = true;
      airbaseGroup.add(barrier);
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(ax + padX + bx - 2.7, ay, az + padZ - 14.2),
          new THREE.Vector3(ax + padX + bx + 2.7, ay + 1.8, az + padZ - 12.8)
        )
      );
    });

    // Off-Road ATV Trailhead Wooden Arch & Stunt Jump Ramp (local x: -16, z: 12)
    const rx = -16;
    const rz = 6;
    const rampGeo = new THREE.BoxGeometry(5.2, 0.45, 7.4);
    const rampMesh = new THREE.Mesh(rampGeo, dirtRampMat);
    rampMesh.position.set(rx, 0.92, rz);
    rampMesh.rotation.x = -0.24; // Slopes smoothly upward toward +Z (toward Mount Chiliad!)
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    airbaseGroup.add(rampMesh);

    // Side timber guide rails on the ATV stunt ramp
    [-2.55, 2.55].forEach((sx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 7.4), timberMat);
      rail.position.set(rx + sx, 1.05, rz);
      rail.rotation.x = -0.24;
      airbaseGroup.add(rail);
    });

    // Walkable / Drivable sloped surface on the ATV Stunt Ramp!
    walkableSurfaces.push({
      minX: ax + rx - 2.6,
      maxX: ax + rx + 2.6,
      minZ: az + rz - 3.6,
      maxZ: az + rz + 3.6,
      baseHeight: ay + 0.1,
      isStair: true,
      stairAxis: 'z',
      stairStartCoord: az + rz - 3.6,
      stairEndCoord: az + rz + 3.6,
      stairStartHeight: ay + 0.1,
      stairEndHeight: ay + 1.85,
    });

    worldGroup.add(airbaseGroup);
  }

  // 11. Driveable Vehicles Setup - Parked OUTSIDE Safehouse Motor Court, Across City, Airbase & Ocean Marina
  // Vehicle 1: BMW M5 Competition (Marina Bay Blue) - Parked OUTSIDE Safehouse in Front Motor Court (Stall 1)
  const bmwM5 = createBMWM5Mesh('BMW M5 Competition (Marina Bay Blue)', 0x1d4ed8);
  bmwM5.position.set(10, 3.25, 58); // Outside in open-air motor court (18m in front of house)
  bmwM5.heading = Math.PI; // Pointing forward down the driveway
  bmwM5.group.position.copy(bmwM5.position);
  bmwM5.group.rotation.y = Math.PI;
  worldGroup.add(bmwM5.group);
  vehicles.push(bmwM5);

  // Vehicle 2: Kawasaki Ninja S2R Superbike - Parked OUTSIDE Safehouse in Front Motor Court (Stall 2)
  const ninjaBike = createKawasakiNinjaMesh('Kawasaki Ninja S2R');
  ninjaBike.position.set(18, 3.25, 58); // Outside in open-air motor court right beside M5
  ninjaBike.heading = Math.PI; // Pointing forward down the driveway
  ninjaBike.group.position.copy(ninjaBike.position);
  ninjaBike.group.rotation.y = Math.PI;
  worldGroup.add(ninjaBike.group);
  vehicles.push(ninjaBike);

  // Vehicle 2B: Yamaha Raptor 700R Quad ATV - Parked OUTSIDE Safehouse Motor Court (Stall 3)
  const raptorSafehouse = createYamahaRaptorATVMesh('Yamaha Raptor 700R ATV');
  raptorSafehouse.position.set(25.5, 3.25, 58);
  raptorSafehouse.heading = Math.PI;
  raptorSafehouse.group.position.copy(raptorSafehouse.position);
  raptorSafehouse.group.rotation.y = Math.PI;
  worldGroup.add(raptorSafehouse.group);
  vehicles.push(raptorSafehouse);

  // Vehicle 3: Luxury Ocean Superyacht (Oceanic Predator 50) - Parked at Marina Dock Pier
  const superYachtMarina = createSuperYachtMesh('Oceanic Predator 50 Superyacht', 0xf8fafc);
  superYachtMarina.position.set(-89, 0.1, 40);
  superYachtMarina.heading = -Math.PI / 2; // Pointing West into open endless ocean
  superYachtMarina.group.position.copy(superYachtMarina.position);
  superYachtMarina.group.rotation.y = -Math.PI / 2;
  worldGroup.add(superYachtMarina.group);
  vehicles.push(superYachtMarina);

  // Vehicle 4: Safehouse Private Coastal Superyacht (Sovereign 50) - Parked at Safehouse Boat Dock
  const superYachtSafehouse = createSuperYachtMesh('Safehouse Sovereign 50 Yacht', 0x0f172a);
  superYachtSafehouse.position.set(-72, 0.1, 88);
  superYachtSafehouse.heading = -Math.PI / 2; // Pointing West into open sea
  superYachtSafehouse.group.position.copy(superYachtSafehouse.position);
  superYachtSafehouse.group.rotation.y = -Math.PI / 2;
  worldGroup.add(superYachtSafehouse.group);
  vehicles.push(superYachtSafehouse);

  // Vehicle 5: High-Speed Electric Mobility Rover (Parked near Downtown Plaza)
  const mobilityRover = createMobilityRoverMesh();
  mobilityRover.position.set(-44, 0.25, -20);
  mobilityRover.group.position.copy(mobilityRover.position);
  worldGroup.add(mobilityRover.group);
  vehicles.push(mobilityRover);

  // Vehicle 6: BMW M5 CS (Frozen Deep Green) (Downtown Financial Center)
  const bmwM5CS = createBMWM5Mesh('BMW M5 CS (Frozen Deep Green)', 0x14532d);
  bmwM5CS.position.set(46, 0.25, -25);
  bmwM5CS.group.position.copy(bmwM5CS.position);
  worldGroup.add(bmwM5CS.group);
  vehicles.push(bmwM5CS);

  // Vehicle 7: Kawasaki Ninja S2R Carbon Track Edition (Downtown sports hub)
  const ninjaBike2 = createKawasakiNinjaMesh('Kawasaki Ninja S2R (Carbon Track)');
  ninjaBike2.position.set(-26, 0.25, -60);
  ninjaBike2.group.position.copy(ninjaBike2.position);
  worldGroup.add(ninjaBike2.group);
  vehicles.push(ninjaBike2);

  // Vehicle 8: Kamov Ka-60 Kasatka Stealth Helicopter - Parked on Safehouse Cliffside Helipad!
  const swiftHelo = createHelicopterMesh('Kamov Ka-60 Kasatka (Safehouse)', 0x0f172a, 0xf59e0b);
  swiftHelo.position.set(-6, 3.55, 72); // Parked on Safehouse Cliffside Helipad
  swiftHelo.heading = Math.PI; // Pointing South overlooking the ocean
  swiftHelo.group.position.copy(swiftHelo.position);
  swiftHelo.group.rotation.y = Math.PI;
  worldGroup.add(swiftHelo.group);
  vehicles.push(swiftHelo);

  // Vehicle 9: Kamov Ka-60 Kasatka Patrol Helicopter - Parked on Downtown Skyscraper Roof Helipad
  const radarHelo = createHelicopterMesh('Kamov Ka-60 Kasatka (AeroSpace Patrol)', 0x1e3a8a, 0x38bdf8);
  radarHelo.position.set(28, 58.7, 20); // Atop the 50m AeroSpace Flight & Radar Center roof
  radarHelo.heading = -Math.PI / 2; // Pointing West overlooking the city
  radarHelo.group.position.copy(radarHelo.position);
  radarHelo.group.rotation.y = -Math.PI / 2;
  worldGroup.add(radarHelo.group);
  vehicles.push(radarHelo);

  // Vehicle 9B: Kamov Ka-60 Kasatka Tactical Airbase Chopper - Parked on Mount Chiliad Tactical Airbase Helipad!
  const chiliadHelo = createHelicopterMesh('Kamov Ka-60 Kasatka (Chiliad Airbase)', 0x3f4e3a, 0xfacc15);
  chiliadHelo.position.set(124, 3.92, -138);
  chiliadHelo.heading = -Math.PI * 0.25;
  chiliadHelo.group.position.copy(chiliadHelo.position);
  chiliadHelo.group.rotation.y = -Math.PI * 0.25;
  worldGroup.add(chiliadHelo.group);
  vehicles.push(chiliadHelo);

  // Vehicle 9C: Yamaha Raptor 700R Off-Road ATV - Parked at Mount Chiliad Airbase & Stunt Park!
  const raptorChiliad = createYamahaRaptorATVMesh('Yamaha Raptor 700R (Chiliad Trail)');
  raptorChiliad.position.set(102, 3.72, -124);
  raptorChiliad.heading = 0; // Facing directly toward the stunt jump ramp & Mount Chiliad!
  raptorChiliad.group.position.copy(raptorChiliad.position);
  raptorChiliad.group.rotation.y = 0;
  worldGroup.add(raptorChiliad.group);
  vehicles.push(raptorChiliad);

  // Vehicle 9D: Yamaha Raptor 700R Off-Road ATV - Parked at Wano Coastal Dojo Trailhead!
  const raptorWano = createYamahaRaptorATVMesh('Yamaha Raptor 700R (Wano Trail)');
  raptorWano.position.set(66, 4.35, 114);
  raptorWano.heading = -Math.PI * 0.65;
  raptorWano.group.position.copy(raptorWano.position);
  raptorWano.group.rotation.y = -Math.PI * 0.65;
  worldGroup.add(raptorWano.group);
  vehicles.push(raptorWano);

  // Vehicle 10: 2025 BMW M5 Track Edition (Isle of Man Green) - Parked on 100KM Grand Circuit Starting Grid!
  const bmwM5Track = createBMWM5Mesh('2025 BMW M5 Track Edition (100KM Circuit)', 0x047857);
  bmwM5Track.position.set(256, getTerrainElevation(256, 16) + 0.25, 16);
  bmwM5Track.heading = Math.PI; // Facing North (-Z) through the Start/Finish Arch
  bmwM5Track.group.position.copy(bmwM5Track.position);
  bmwM5Track.group.rotation.y = Math.PI;
  worldGroup.add(bmwM5Track.group);
  vehicles.push(bmwM5Track);

  // Vehicle 11: Kawasaki Ninja S2R Grand Prix Edition - Parked beside M5 on Starting Grid!
  const ninjaTrack = createKawasakiNinjaMesh('Kawasaki Ninja S2R GP (100KM Circuit)');
  ninjaTrack.position.set(264, getTerrainElevation(264, 16) + 0.15, 16);
  ninjaTrack.heading = Math.PI;
  ninjaTrack.group.position.copy(ninjaTrack.position);
  ninjaTrack.group.rotation.y = Math.PI;
  worldGroup.add(ninjaTrack.group);
  vehicles.push(ninjaTrack);

  // Vehicle 12: Yamaha Raptor 700R Paddock Edition - Parked at 100KM Circuit Paddock!
  const raptorTrack = createYamahaRaptorATVMesh('Yamaha Raptor 700R (Circuit Paddock)');
  raptorTrack.position.set(248, getTerrainElevation(248, 16) + 0.15, 16);
  raptorTrack.heading = Math.PI;
  raptorTrack.group.position.copy(raptorTrack.position);
  raptorTrack.group.rotation.y = Math.PI;
  worldGroup.add(raptorTrack.group);
  vehicles.push(raptorTrack);

  // 12. Map Blips (Icons shown on GTA Minimap and Pause Map)
  const blips: MapBlip[] = [
    {
      id: 'blip_100km_track',
      name: `${raceTrack.totalLengthKm.toFixed(0)}KM Grand Racing Circuit`,
      type: 'car',
      x: 260,
      z: 24,
      color: '#ef4444',
      description: `Massive ${raceTrack.totalLengthKm.toFixed(1)} km high-speed motorsport endurance circuit across the extended eastern parkland with Start/Finish paddock and trackside BMW M5.`
    },
    {
      id: 'blip_safehouse',
      name: 'Universal Luxury Safehouse',
      type: 'safehouse',
      x: 18,
      z: 82,
      color: '#10b981',
      description: 'Your modern luxury safehouse estate with outdoor motor court, cliffside helipad, panoramic great room, and infinity pool.'
    },
    {
      id: 'blip_helo_safehouse',
      name: 'Kamov Ka-60 Kasatka (Safehouse)',
      type: 'helicopter',
      x: -6,
      z: 72,
      color: '#f59e0b',
      description: 'Twin-turboshaft Kamov Ka-60 Kasatka stealth helicopter with shrouded Fenestron tail rotor parked on your Safehouse Helipad.'
    },
    {
      id: 'blip_helo_downtown',
      name: 'Kamov Ka-60 Kasatka (AeroSpace)',
      type: 'helicopter',
      x: 28,
      z: 20,
      color: '#38bdf8',
      description: 'High-altitude Kamov Ka-60 patrol helicopter parked atop the AeroSpace Flight & Radar Center roof helipad.'
    },
    {
      id: 'blip_chiliad_airbase',
      name: 'Mount Chiliad Tactical Airbase & ATV Park',
      type: 'helipad',
      x: 118,
      z: -136,
      color: '#eab308',
      description: 'Reinforced foothills military helipad hosting a flyable Kamov Ka-60 Kasatka, radar control tower, and Yamaha Raptor ATV stunt ramp park.'
    },
    {
      id: 'blip_wano_dojo',
      name: 'Wano Coastal Dojo & Torii Shrine',
      type: 'park',
      x: 82,
      z: 122,
      color: '#f43f5e',
      description: 'Scenic highland sanctuary featuring a towering vermilion Wano Torii gate, timber pagoda dojo, blossoming sakura trees, and Yamaha Raptor ATV trailhead.'
    },
    {
      id: 'blip_m5_safehouse',
      name: 'BMW M5 Competition (Marina Bay Blue)',
      type: 'car',
      x: 10,
      z: 58,
      color: '#3b82f6',
      description: 'Twin-Turbo V8 BMW M5 parked outside in your Safehouse front motor court.'
    },
    {
      id: 'blip_ninja_safehouse',
      name: 'Kawasaki Ninja S2R Superbike',
      type: 'bike',
      x: 18,
      z: 58,
      color: '#22c55e',
      description: 'Supercharged 14,000 RPM Kawasaki Ninja parked outside in your Safehouse front motor court.'
    },
    {
      id: 'blip_atv_safehouse',
      name: 'Yamaha Raptor 700R Quad ATV',
      type: 'atv',
      x: 25.5,
      z: 58,
      color: '#f97316',
      description: 'High-torque 686cc Yamaha Raptor off-road quad ATV parked at your Safehouse motor court for climbing Mount Chiliad and beach dunes.'
    },
    {
      id: 'blip_yacht_marina',
      name: 'Oceanic Predator 50 Superyacht',
      type: 'boat',
      x: -89,
      z: 40,
      color: '#06b6d4',
      description: '15-meter twin-turbodiesel luxury superyacht docked at the Coastal Marina Pier.'
    },
    {
      id: 'blip_yacht_safehouse',
      name: 'Safehouse Sovereign 50 Yacht',
      type: 'boat',
      x: -72,
      z: 88,
      color: '#38bdf8',
      description: 'Private luxury superyacht moored at your Safehouse coastal boat slip.'
    },
    {
      id: 'blip_north_forest',
      name: 'Northern Pine Forest Valley',
      type: 'park',
      x: 45,
      z: -140,
      color: '#15803d',
      description: 'Dense evergreen conifer wilderness with rolling forested trails and granite boulders.'
    },
    {
      id: 'blip_south_forest',
      name: 'Southern Redwood Highlands',
      type: 'park',
      x: 60,
      z: 150,
      color: '#166534',
      description: 'Towering ancient redwood trees, mossy slopes, and elevated highland glades.'
    },
    {
      id: 'blip_marina',
      name: 'Ocean Marina & Pier',
      type: 'marina',
      x: -78,
      z: 45,
      color: '#06b6d4',
      description: 'Coastal boardwalk, docks, seaside restaurants, deep water lighthouse, and yacht berths.'
    },
    {
      id: 'blip_downtown',
      name: 'Downtown Financial Center',
      type: 'mission',
      x: 0,
      z: -30,
      color: '#f59e0b',
      description: 'Towering skyscrapers, neon billboards, shopping plazas, and busy boulevards.'
    },
    {
      id: 'blip_mountain',
      name: 'Mount Peak Overlook',
      type: 'mountain',
      x: 90,
      z: -50,
      color: '#8b5cf6',
      description: 'Highest topographical altitude on the map. Radio tower and panoramic vista.'
    },
    {
      id: 'blip_park',
      name: 'Inclusive Sensory Park',
      type: 'park',
      x: -25,
      z: 30,
      color: '#22c55e',
      description: 'Universal accessible park with 2-meter wide paved loops, sensory flowers, and wheelchair gliders.'
    },
    ...INFRASTRUCTURE_BUILDING_THEMES.map(theme => ({
      id: `blip_${theme.id}`,
      name: theme.buildingName,
      type: 'mission' as const,
      x: theme.bx,
      z: theme.bz,
      color: theme.blipColor,
      description: theme.description
    }))
  ];

  // 12B. Autonomous Living World NPC Work & Routine AI System (Walking, Running/Jogging, Sitting on Benches, Working & Greeting!)
  const npcWorkSystem = buildNPCWorkSystem(worldGroup, colliders, getTerrainElevation);
  const updateNPCs = npcWorkSystem.update;

  return {
    buildings,
    roads,
    vehicles,
    colliders,
    blips,
    doors,
    walkableSurfaces,
    updateWaves,
    updateFish,
    updateNPCs,
    updateSeaAtmosphere,
    raceTrack
  };
}

// Procedural High-Detail Drivable Luxury Superyacht ("yout")
function createSuperYachtMesh(customName = 'Oceanic Predator 50 Superyacht', hullColor = 0xf8fafc): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Mesh[] = [];
  const propellers: THREE.Mesh[] = [];
  const headlights: THREE.SpotLight[] = [];

  // PBR Marine Yacht Materials
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: hullColor,
    roughness: 0.12,
    metalness: 0.82,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.2, metalness: 0.8 });
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 }); // Marine Teak
  const marineGlassMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.04, metalness: 0.95 });
  const stainlessMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.96, roughness: 0.1 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.92, roughness: 0.25 });

  // 1. Sleek Deep-V Planing Hull (Length 15.2m, Beam 4.4m, Height 2.4m)
  const hullVGeo = new THREE.CylinderGeometry(2.1, 0.45, 14.5, 4);
  hullVGeo.rotateZ(Math.PI / 2);
  hullVGeo.rotateY(Math.PI / 4);
  const hullV = new THREE.Mesh(hullVGeo, hullMat);
  hullV.position.set(0, 0.6, 0);
  hullV.castShadow = true;
  bodyGroup.add(hullV);

  // Main Hull Deckhouse & Freeboard
  const hullDeckGeo = new THREE.BoxGeometry(4.3, 1.4, 14.8);
  const hullDeck = new THREE.Mesh(hullDeckGeo, hullMat);
  hullDeck.position.set(0, 1.25, 0);
  bodyGroup.add(hullDeck);

  // Royal Blue Waterline Boot-Stripe
  const stripeGeo = new THREE.BoxGeometry(4.36, 0.22, 14.9);
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, 0.72, 0);
  bodyGroup.add(stripe);

  // Flared Raked Aerodynamic Bow
  const bowGeo = new THREE.ConeGeometry(2.18, 4.4, 4);
  bowGeo.rotateZ(-Math.PI / 2);
  bowGeo.rotateY(Math.PI / 4);
  const bow = new THREE.Mesh(bowGeo, hullMat);
  bow.position.set(0, 1.18, -8.6);
  bodyGroup.add(bow);

  // 2. Real Marine Teak Foredeck & Aft Cockpit
  const teakForeGeo = new THREE.BoxGeometry(4.1, 0.08, 6.2);
  const teakFore = new THREE.Mesh(teakForeGeo, teakMat);
  teakFore.position.set(0, 1.98, -4.2);
  bodyGroup.add(teakFore);

  const teakAftGeo = new THREE.BoxGeometry(4.1, 0.08, 4.5);
  const teakAft = new THREE.Mesh(teakAftGeo, teakMat);
  teakAft.position.set(0, 1.98, 5.0);
  bodyGroup.add(teakAft);

  // Foredeck Sunpad (White leather sunbathing lounge)
  const sunpadGeo = new THREE.BoxGeometry(2.6, 0.25, 3.4);
  const sunpad = new THREE.Mesh(sunpadGeo, leatherMat);
  sunpad.position.set(0, 2.12, -4.5);
  bodyGroup.add(sunpad);

  // 3. Enclosed Main Salon & Superstructure Cabin
  const cabinGeo = new THREE.BoxGeometry(3.6, 1.6, 6.4);
  const cabin = new THREE.Mesh(cabinGeo, hullMat);
  cabin.position.set(0, 2.75, 0.2);
  bodyGroup.add(cabin);

  // Wraparound Tinted Marine Glass
  const windowGeo = new THREE.BoxGeometry(3.72, 0.88, 5.8);
  const cabinWindow = new THREE.Mesh(windowGeo, marineGlassMat);
  cabinWindow.position.set(0, 2.8, 0.2);
  bodyGroup.add(cabinWindow);

  // 4. Elevated Open-Air Flybridge with Helm Station
  const flybridgeFloorGeo = new THREE.BoxGeometry(3.4, 0.12, 4.8);
  const flybridgeFloor = new THREE.Mesh(flybridgeFloorGeo, teakMat);
  flybridgeFloor.position.set(0, 3.6, 0.2);
  bodyGroup.add(flybridgeFloor);

  // Flybridge Tinted Windscreen
  const flyscreenGeo = new THREE.BoxGeometry(3.3, 0.55, 0.1);
  const flyscreen = new THREE.Mesh(flyscreenGeo, marineGlassMat);
  flyscreen.position.set(0, 3.95, -1.8);
  bodyGroup.add(flyscreen);

  // Helm Console & Captain's Steering Wheel
  const helmGeo = new THREE.BoxGeometry(1.4, 0.75, 0.6);
  const helm = new THREE.Mesh(helmGeo, new THREE.MeshStandardMaterial({ color: 0x1e293b }));
  helm.position.set(0, 4.0, -1.3);
  bodyGroup.add(helm);

  const wheelGeo = new THREE.TorusGeometry(0.24, 0.03, 8, 16);
  wheelGeo.rotateX(0.4);
  const helmWheel = new THREE.Mesh(wheelGeo, stainlessMat);
  helmWheel.position.set(0, 4.3, -1.05);
  bodyGroup.add(helmWheel);

  // Captain's Double Helm Bench
  const benchGeo = new THREE.BoxGeometry(1.8, 0.6, 0.8);
  const bench = new THREE.Mesh(benchGeo, leatherMat);
  bench.position.set(0, 3.95, -0.3);
  bodyGroup.add(bench);

  // 5. Radar Arch & Spinning Marine Radar Scanner
  const archGeo = new THREE.BoxGeometry(3.3, 1.2, 0.5);
  const arch = new THREE.Mesh(archGeo, hullMat);
  arch.position.set(0, 4.65, 1.4);
  bodyGroup.add(arch);

  // Spinning Marine Radar Scanner
  const radarScannerGeo = new THREE.BoxGeometry(1.6, 0.14, 0.28);
  const radarScanner = new THREE.Mesh(radarScannerGeo, new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }));
  radarScanner.position.set(0, 5.35, 1.4);
  bodyGroup.add(radarScanner);

  // Dual Satellite Domes
  [-0.9, 0.9].forEach(dx => {
    const domeGeo = new THREE.SphereGeometry(0.32, 12, 12);
    const dome = new THREE.Mesh(domeGeo, new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    dome.position.set(dx, 5.4, 1.4);
    bodyGroup.add(dome);
  });

  // Marine VHF Whip Antennas
  [-1.4, 1.4].forEach(dx => {
    const antGeo = new THREE.CylinderGeometry(0.02, 0.02, 2.5);
    antGeo.rotateX(0.18);
    const ant = new THREE.Mesh(antGeo, stainlessMat);
    ant.position.set(dx, 5.85, 1.4);
    bodyGroup.add(ant);
  });

  // 6. Stainless Steel Bow Pulpit & Deck Railings
  const bowRailGeo = new THREE.BoxGeometry(3.9, 0.65, 7.5);
  const bowRail = new THREE.Mesh(bowRailGeo, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, wireframe: true }));
  bowRail.position.set(0, 2.35, -4.5);
  bodyGroup.add(bowRail);

  // 7. Stern Swim Platform & Twin Bronze Propellers
  const swimPlatformGeo = new THREE.BoxGeometry(4.2, 0.16, 1.6);
  const swimPlatform = new THREE.Mesh(swimPlatformGeo, teakMat);
  swimPlatform.position.set(0, 0.9, 7.8);
  bodyGroup.add(swimPlatform);

  [-1.1, 1.1].forEach(px => {
    const propGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 6);
    propGeo.rotateX(Math.PI / 2);
    const prop = new THREE.Mesh(propGeo, bronzeMat);
    prop.position.set(px, 0.38, 7.2);
    bodyGroup.add(prop);
    propellers.push(prop);
  });

  // 8. Navigation Lights & Underwater Aqua LED Lights
  // Port Red light
  const portLight = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.0 }));
  portLight.position.set(-2.1, 2.35, -2.5);
  bodyGroup.add(portLight);

  // Starboard Green light
  const starLight = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.15), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.0 }));
  starLight.position.set(2.1, 2.35, -2.5);
  bodyGroup.add(starLight);

  // Dual underwater aqua LED glow bars at stern (zero dynamic WebGL light cost)
  const aquaGlowMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  [-1.4, 1.4].forEach(lx => {
    const aquaBar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.15), aquaGlowMat);
    aquaBar.position.set(lx, 0.45, 8.0);
    bodyGroup.add(aquaBar);
  });

  return {
    id: `boat_${Math.random().toString(36).substring(2, 7)}`,
    name: customName,
    type: 'boat',
    group,
    bodyGroup,
    wheels,
    propellers,
    radarDome: radarScanner,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 24.0, // ~86 km/h / 46 knots
    accel: 9.5,
    turnSpeed: 1.1,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: 'D',
    rpm: 650,
    driftSlip: 0,
    slipAngle: 0
  };
}

// Cached GLB Loader for the 2025 BMW M5 Sedan 3D Model (single self-contained binary with embedded textures)
let bmwM5TemplatePromise: Promise<THREE.Group> | null = null;

function loadBMWM5Template(): Promise<THREE.Group> {
  if (!bmwM5TemplatePromise) {
    const loader = new GLTFLoader();
    const modelUrl = new URL('./assets/models/bmw_m5_2025.glb', window.location.href).href;
    bmwM5TemplatePromise = fetch(modelUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${modelUrl}`);
        }
        return res.arrayBuffer();
      })
      .then(
        (buffer) =>
          new Promise<THREE.Group>((resolve, reject) => {
            loader.parse(
              buffer,
              '',
              (gltf) => resolve(gltf.scene),
              (err) => reject(err)
            );
          })
      )
      .catch((err) => {
        bmwM5TemplatePromise = null;
        throw err;
      });
  }
  return bmwM5TemplatePromise;
}

// 2025 BMW M5 Sedan (Real 3D GLTF Model with Articulated Steering & Spinning Wheels)
function createBMWM5Mesh(customName = 'BMW M5 Competition', paintHex = 0x1d4ed8): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Object3D[] = [];
  const headlights: THREE.SpotLight[] = [];

  // Steering pivots for front wheels (repositioned to exact GLTF hub coordinates once loaded)
  const frontLeftSteerPivot = new THREE.Group();
  frontLeftSteerPivot.position.set(0.776, 0.217, 1.604);
  group.add(frontLeftSteerPivot);

  const frontRightSteerPivot = new THREE.Group();
  frontRightSteerPivot.position.set(-0.776, 0.217, 1.604);
  group.add(frontRightSteerPivot);

  // Lightweight temporary placeholder while the 2025 BMW M5 GLB loads
  const placeholderGroup = new THREE.Group();
  const placeholderMat = new THREE.MeshStandardMaterial({
    color: paintHex,
    roughness: 0.22,
    metalness: 0.78
  });
  const placeholderChassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.52, 4.9), placeholderMat);
  placeholderChassis.position.set(0, 0.42, 0);
  placeholderChassis.castShadow = true;
  placeholderGroup.add(placeholderChassis);
  const placeholderCabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.5, 2.3),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.9 })
  );
  placeholderCabin.position.set(0, 0.9, -0.2);
  placeholderGroup.add(placeholderCabin);
  bodyGroup.add(placeholderGroup);

  // Load and attach the optimized 2025 BMW M5 Sedan 3D model
  loadBMWM5Template()
    .then((template) => {
      const model = template.clone(true);
      const clonedMaterials = new Map<THREE.Material, THREE.Material>();

      // Clone and tune PBR materials per vehicle instance so each M5 has its own paint color
      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          // Disable high-poly shadow casting on the 210K-tri GLB (a 12-tri shadow proxy handles crisp ground shadows at 60 FPS)
          mesh.castShadow = false;
          mesh.receiveShadow = true;

          const processMat = (mat: THREE.Material): THREE.Material => {
            const existing = clonedMaterials.get(mat);
            if (existing) return existing;

            const cloned = mat.clone();
            const matName = cloned.name || '';

            if (cloned instanceof THREE.MeshStandardMaterial) {
              if (matName.includes('Paint_Material')) {
                cloned.color.setHex(paintHex);
                cloned.metalness = 0.78;
                cloned.roughness = 0.18;
              } else if (matName.includes('Window_Material')) {
                cloned.color.setHex(0x050914);
                cloned.transparent = true;
                cloned.opacity = 0.76;
                cloned.roughness = 0.05;
                cloned.metalness = 0.94;
                cloned.depthWrite = false;
              } else if (matName === 'red_glass') {
                cloned.transparent = true;
                cloned.opacity = 0.78;
                cloned.emissive.setHex(0xb91c1c);
                cloned.emissiveIntensity = 0.85;
                cloned.depthWrite = false;
              } else if (matName === 'Light_emis' || matName === 'emis') {
                cloned.emissiveIntensity = 1.8;
              }
            }

            clonedMaterials.set(mat, cloned);
            return cloned;
          };

          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(processMat);
          } else if (mesh.material) {
            mesh.material = processMat(mesh.material);
          }
        }
      });

      // Normalize model scale to real-world 2025 BMW G90 M5 length (5.05m) — fixes 0.01x FBX/Sketchfab export scale!
      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
      if (maxDim > 0.0001) {
        const scaleFactor = 5.05 / maxDim;
        model.scale.multiplyScalar(scaleFactor);
      }

      // Recompute scaled bounds and rest tires flush on ground (compensating for +0.15 groundY vehicle clearance)
      model.updateMatrixWorld(true);
      const bbox = new THREE.Box3().setFromObject(model);
      const xOffset = -(bbox.min.x + bbox.max.x) * 0.5;
      const zOffset = -(bbox.min.z + bbox.max.z) * 0.5;
      const yOffset = -bbox.min.y - 0.15;
      model.position.set(xOffset, yOffset, zOffset);

      // Lightweight dark interior liner & 12-triangle shadow caster tucked cleanly inside the 5.05m BMW hull
      const interiorShadowMat = new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.9, metalness: 0.05 });
      const cabinLiner = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.48, 1.85), interiorShadowMat);
      cabinLiner.position.set(0, 0.72, -0.22);
      cabinLiner.castShadow = true;
      bodyGroup.add(cabinLiner);

      const underbodyShadow = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 4.15), interiorShadowMat);
      underbodyShadow.position.set(0, 0.22, 0.0);
      underbodyShadow.castShadow = true;
      bodyGroup.add(underbodyShadow);

      // Save and temporarily zero body/steer rotations in case the car is already being driven while loading
      const savedBodyRot = bodyGroup.rotation.clone();
      const savedSteerL = frontLeftSteerPivot.rotation.y;
      const savedSteerR = frontRightSteerPivot.rotation.y;
      bodyGroup.rotation.set(0, 0, 0);
      frontLeftSteerPivot.rotation.y = 0;
      frontRightSteerPivot.rotation.y = 0;

      // Attach full car body to bodyGroup so suspension pitch & roll articulate the chassis
      bodyGroup.add(model);
      group.updateMatrixWorld(true);

      // Helper to convert any model node's world position into group's local space
      const getLocalPosInGroup = (obj: THREE.Object3D): THREE.Vector3 => {
        const worldPos = new THREE.Vector3();
        obj.getWorldPosition(worldPos);
        return group.worldToLocal(worldPos);
      };

      // Detach wheels & brake calipers into unsprung steer/spin pivots on `group`
      // GLTFLoader sanitizes spaces to underscores in node names, so check both forms
      const findNode = (primary: string, fallback: string) =>
        model.getObjectByName(primary) || model.getObjectByName(fallback);

      const flWheel = findNode('3DWheel_Front_L', '3DWheel Front L');
      const frWheel = findNode('3DWheel_Front_R', '3DWheel Front R');
      const rlWheel = findNode('3DWheel_Rear_L', '3DWheel Rear L');
      const rrWheel = findNode('3DWheel_Rear_R', '3DWheel Rear R');

      const flCal = findNode('Calliper_Front_L', 'Calliper Front L');
      const frCal = findNode('Calliper_Front_R', 'Calliper Front R');
      const rlCal = findNode('Calliper_Rear_L', 'Calliper Rear L');
      const rrCal = findNode('Calliper_Rear_R', 'Calliper Rear R');

      wheels.length = 0;

      if (flWheel) {
        frontLeftSteerPivot.position.copy(getLocalPosInGroup(flWheel));
        const flSpinPivot = new THREE.Group();
        frontLeftSteerPivot.add(flSpinPivot);
        group.updateMatrixWorld(true);
        flSpinPivot.attach(flWheel);
        if (flCal) frontLeftSteerPivot.attach(flCal);
        wheels.push(flSpinPivot);
      }

      if (frWheel) {
        frontRightSteerPivot.position.copy(getLocalPosInGroup(frWheel));
        const frSpinPivot = new THREE.Group();
        frontRightSteerPivot.add(frSpinPivot);
        group.updateMatrixWorld(true);
        frSpinPivot.attach(frWheel);
        if (frCal) frontRightSteerPivot.attach(frCal);
        wheels.push(frSpinPivot);
      }

      if (rlWheel) {
        const rlSpinPivot = new THREE.Group();
        rlSpinPivot.position.copy(getLocalPosInGroup(rlWheel));
        group.add(rlSpinPivot);
        group.updateMatrixWorld(true);
        rlSpinPivot.attach(rlWheel);
        if (rlCal) group.attach(rlCal);
        wheels.push(rlSpinPivot);
      }

      if (rrWheel) {
        const rrSpinPivot = new THREE.Group();
        rrSpinPivot.position.copy(getLocalPosInGroup(rrWheel));
        group.add(rrSpinPivot);
        group.updateMatrixWorld(true);
        rrSpinPivot.attach(rrWheel);
        if (rrCal) group.attach(rrCal);
        wheels.push(rrSpinPivot);
      }

      // Restore body and steer rotations
      bodyGroup.rotation.copy(savedBodyRot);
      frontLeftSteerPivot.rotation.y = savedSteerL;
      frontRightSteerPivot.rotation.y = savedSteerR;

      // Remove temporary placeholder once real 3D model is mounted
      bodyGroup.remove(placeholderGroup);
      placeholderGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
    })
    .catch((err) => {
      console.error('Failed to load 2025 BMW M5 GLTF model:', err);
    });

  return {
    id: `m5_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: customName,
    type: 'car',
    group,
    bodyGroup,
    frontLeftSteerPivot,
    frontRightSteerPivot,
    wheels,
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 98, // ~353 km/h base (~415 km/h with M-Sport Boost for the 100km circuit!)
    accel: 38,
    turnSpeed: 2.5,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: '1',
    rpm: 900,
    driftSlip: 0,
    slipAngle: 0
  };
}

// Procedural High-Detail Kawasaki Ninja S2R / H2R Superbike
function createKawasakiNinjaMesh(customName = 'Kawasaki Ninja S2R'): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Mesh[] = [];
  const headlights: THREE.SpotLight[] = [];

  const kawasakiGreen = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    metalness: 0.6,
    roughness: 0.25
  });

  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.35, metalness: 0.6 });
  const blackGlossMat = new THREE.MeshPhysicalMaterial({ color: 0x09090b, roughness: 0.12, metalness: 0.9, clearcoat: 1.0 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.1, metalness: 0.95 });
  const goldAnodizedMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.85 });
  const burntTitaniumMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.9 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, metalness: 0.85, roughness: 0.25 }); // Green racing rim

  // 1. Signature Kawasaki Lime Green Trellis Frame
  // Tubular triangular structure cradling the engine block
  const trellisGroup = new THREE.Group();
  [
    { p1: [-0.18, 0.85, 0.4], p2: [-0.22, 0.45, 0.0] },
    { p1: [0.18, 0.85, 0.4], p2: [0.22, 0.45, 0.0] },
    { p1: [-0.22, 0.45, 0.0], p2: [-0.18, 0.40, -0.45] },
    { p1: [0.22, 0.45, 0.0], p2: [0.18, 0.40, -0.45] },
    { p1: [-0.18, 0.85, 0.4], p2: [-0.18, 0.70, -0.3] },
    { p1: [0.18, 0.85, 0.4], p2: [0.18, 0.70, -0.3] },
  ].forEach(tube => {
    const v1 = new THREE.Vector3(tube.p1[0], tube.p1[1], tube.p1[2]);
    const v2 = new THREE.Vector3(tube.p2[0], tube.p2[1], tube.p2[2]);
    const dist = v1.distanceTo(v2);
    const tGeo = new THREE.CylinderGeometry(0.022, 0.022, dist, 8);
    const tMesh = new THREE.Mesh(tGeo, kawasakiGreen);
    tMesh.position.copy(v1).add(v2).multiplyScalar(0.5);
    tMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v2.clone().sub(v1).normalize());
    trellisGroup.add(tMesh);
  });
  bodyGroup.add(trellisGroup);

  // 2. Supercharged 998cc Inline-4 Engine & Green Supercharger Housing
  const engineGeo = new THREE.BoxGeometry(0.38, 0.38, 0.52);
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.4, metalness: 0.8 });
  const engine = new THREE.Mesh(engineGeo, engineMat);
  engine.position.set(0, 0.44, 0.05);
  bodyGroup.add(engine);

  // Supercharger Impeller Housing (Kawasaki green logo cover)
  const scGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16);
  scGeo.rotateZ(Math.PI / 2);
  const scMesh = new THREE.Mesh(scGeo, kawasakiGreen);
  scMesh.position.set(-0.21, 0.52, 0.02);
  bodyGroup.add(scMesh);

  // 3. Sculpted Aerodynamic Fuel Tank with Knee Indentations
  const tankGeo = new THREE.BoxGeometry(0.48, 0.34, 0.72);
  const tank = new THREE.Mesh(tankGeo, blackGlossMat);
  tank.position.set(0, 0.82, 0.12);
  bodyGroup.add(tank);

  // Green tank accent fairings
  [-0.23, 0.23].forEach(tx => {
    const tankWing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.65), kawasakiGreen);
    tankWing.position.set(tx, 0.82, 0.12);
    bodyGroup.add(tankWing);
  });

  // 4. Solo Racing Saddle & High Aerodynamic Tail Cowl
  const seatGeo = new THREE.BoxGeometry(0.32, 0.08, 0.38);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.set(0, 0.72, -0.28);
  bodyGroup.add(seat);

  // Tail Cowl
  const tailGeo = new THREE.BoxGeometry(0.28, 0.22, 0.62);
  const tail = new THREE.Mesh(tailGeo, blackGlossMat);
  tail.position.set(0, 0.80, -0.68);
  tail.rotation.x = -0.15;
  bodyGroup.add(tail);

  // Sharp under-tail LED taillight strip
  const tailLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.03, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 2.0 })
  );
  tailLight.position.set(0, 0.78, -0.98);
  bodyGroup.add(tailLight);

  // 5. Aggressive Front Cowling, Smoked Windshield & Carbon Downforce Winglets
  const noseGeo = new THREE.BoxGeometry(0.46, 0.38, 0.52);
  const nose = new THREE.Mesh(noseGeo, blackGlossMat);
  nose.position.set(0, 0.84, 0.75);
  bodyGroup.add(nose);

  // Front Ram-Air induction duct snout
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.18), carbonMat);
  snout.position.set(0, 0.76, 1.02);
  bodyGroup.add(snout);

  // Smoked Racing Bubble Windscreen
  const screenGeo = new THREE.BoxGeometry(0.34, 0.28, 0.32);
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.08, metalness: 0.9, opacity: 0.85, transparent: true });
  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.position.set(0, 1.08, 0.68);
  screen.rotation.x = -Math.PI / 5.5;
  bodyGroup.add(screen);

  // Iconic H2R/S2R Dual Aerodynamic Carbon Downforce Winglets on both flanks!
  [-0.32, 0.32].forEach(wx => {
    // Top Winglet
    const wing1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.25), carbonMat);
    wing1.position.set(wx, 0.85, 0.82);
    wing1.rotation.z = wx > 0 ? 0.25 : -0.25;
    wing1.rotation.y = wx > 0 ? -0.2 : 0.2;
    bodyGroup.add(wing1);

    // Lower Winglet
    const wing2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.20), carbonMat);
    wing2.position.set(wx, 0.72, 0.78);
    wing2.rotation.z = wx > 0 ? 0.20 : -0.20;
    bodyGroup.add(wing2);
  });

  // Twin Projector LED Headlights
  [-0.12, 0.12].forEach(lx => {
    const lightMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
    lightMesh.position.set(lx, 0.78, 0.99);
    bodyGroup.add(lightMesh);
  });

  // Active vehicle headlight SpotLights are managed dynamically by GTAScene for optimal WebGL performance

  // 6. Massive Upswept Titanium Megaphone Racing Exhaust (Right Side)
  const pipeGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.65, 10);
  pipeGeo.rotateX(Math.PI / 2.8);
  const pipe = new THREE.Mesh(pipeGeo, chromeMat);
  pipe.position.set(0.24, 0.35, -0.15);
  bodyGroup.add(pipe);

  const canGeo = new THREE.CylinderGeometry(0.09, 0.065, 0.58, 12);
  canGeo.rotateX(Math.PI / 3.0);
  const canister = new THREE.Mesh(canGeo, chromeMat);
  canister.position.set(0.28, 0.48, -0.62);
  bodyGroup.add(canister);

  // Heat-treated Burnt Blue Titanium Tip
  const tipGeo = new THREE.CylinderGeometry(0.095, 0.088, 0.12, 12);
  tipGeo.rotateX(Math.PI / 3.0);
  const burnTip = new THREE.Mesh(tipGeo, burntTitaniumMat);
  burnTip.position.set(0.31, 0.62, -0.86);
  bodyGroup.add(burnTip);

  // 7. Single-Sided Rear Swingarm & Rear Racing Wheel
  const swingarmGeo = new THREE.BoxGeometry(0.10, 0.14, 0.68);
  const swingarm = new THREE.Mesh(swingarmGeo, chromeMat);
  swingarm.position.set(-0.16, 0.34, -0.42);
  swingarm.rotation.x = -0.15;
  bodyGroup.add(swingarm);

  // Rear Monoshock Damper with Green Spring
  const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), kawasakiGreen);
  shock.position.set(0, 0.52, -0.32);
  shock.rotation.x = 0.45;
  bodyGroup.add(shock);

  // Rear Wheel (17-inch superbike tire, 200/55 section) — rim & star spokes attached INSIDE rrWheel so they visibly spin!
  const rearWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16);
  rearWheelGeo.rotateZ(Math.PI / 2);
  const rrWheel = new THREE.Mesh(rearWheelGeo, tireMat);
  rrWheel.position.set(0, 0.34, -0.75);
  rrWheel.castShadow = true;
  bodyGroup.add(rrWheel);

  const rrRim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.23, 12).rotateZ(Math.PI / 2), rimMat);
  rrWheel.add(rrRim);
  for (let s = 0; s < 5; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.44, 0.036), kawasakiGreen);
    spoke.rotation.x = (s / 5) * Math.PI;
    rrWheel.add(spoke);
  }
  wheels.push(rrWheel);

  // 8. Steerable Front Fork Assembly (`forkPivot`) with Handlebars, Controls & Front Wheel
  const forkPivot = new THREE.Group();
  forkPivot.position.set(0, 0.34, 0.85);
  bodyGroup.add(forkPivot);

  // Inverted Telescopic Forks (Gold upper tubes, chrome lower stanchions)
  [-0.14, 0.14].forEach(fx => {
    // Upper gold fork stanchions
    const upFork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 10), goldAnodizedMat);
    upFork.position.set(fx, 0.45, -0.06);
    upFork.rotation.x = 0.32; // Rake angle (~24 degrees)
    forkPivot.add(upFork);

    // Lower chrome slider tubes
    const downFork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 10), chromeMat);
    downFork.position.set(fx, 0.18, 0.03);
    downFork.rotation.x = 0.32;
    forkPivot.add(downFork);
  });

  // Top Triple Clamp & Clip-On Handlebars
  const clampGeo = new THREE.BoxGeometry(0.36, 0.04, 0.10);
  const clamp = new THREE.Mesh(clampGeo, blackGlossMat);
  clamp.position.set(0, 0.68, -0.12);
  forkPivot.add(clamp);

  // Clip-On Bars with Rubber Grips
  [-0.26, 0.26].forEach(hx => {
    const barGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8);
    barGeo.rotateZ(Math.PI / 2);
    const bar = new THREE.Mesh(barGeo, carbonMat);
    bar.position.set(hx > 0 ? hx - 0.04 : hx + 0.04, 0.67, -0.15);
    forkPivot.add(bar);

    // Brake / Clutch Levers
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.12), chromeMat);
    lever.position.set(hx, 0.66, -0.08);
    forkPivot.add(lever);
  });

  // Full-color digital TFT dashboard screen
  const dashScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.08, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  dashScreen.position.set(0, 0.72, -0.14);
  dashScreen.rotation.x = -Math.PI / 4;
  forkPivot.add(dashScreen);

  // Front Wheel — rim, star spokes & slotted brake discs attached INSIDE frWheel so everything rotates cleanly!
  const frontWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.16, 16);
  frontWheelGeo.rotateZ(Math.PI / 2);
  const frWheel = new THREE.Mesh(frontWheelGeo, tireMat);
  frWheel.castShadow = true;
  forkPivot.add(frWheel);

  const frRim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.17, 12).rotateZ(Math.PI / 2), rimMat);
  frWheel.add(frRim);
  for (let s = 0; s < 5; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.44, 0.032), kawasakiGreen);
    spoke.rotation.x = (s / 5) * Math.PI;
    frWheel.add(spoke);
  }
  wheels.push(frWheel);

  // Dual Slotted Front Brake Discs (spin with wheel) with fixed Gold Calipers (mounted to forkPivot)
  [-0.10, 0.10].forEach(dx => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 14).rotateZ(Math.PI / 2), chromeMat);
    disc.position.set(dx, 0, 0);
    frWheel.add(disc);

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.10), goldAnodizedMat);
    caliper.position.set(dx, 0.12, -0.05);
    forkPivot.add(caliper);
  });

  return {
    id: `ninja_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: customName,
    type: 'bike',
    group,
    bodyGroup,
    forkPivot,
    wheels,
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 98,
    accel: 42,
    turnSpeed: 3.4,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: '1',
    rpm: 1200,
    driftSlip: 0,
    slipAngle: 0,
    leanAngle: 0,
    wheelieAngle: 0
  };
}

// Procedural All-Terrain Electric Mobility Rover
function createMobilityRoverMesh(): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Mesh[] = [];
  const headlights: THREE.SpotLight[] = [];

  const chassisGeo = new THREE.BoxGeometry(1.4, 0.45, 1.8);
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.2, metalness: 0.6 });
  const chassis = new THREE.Mesh(chassisGeo, chassisMat);
  chassis.position.y = 0.45;
  bodyGroup.add(chassis);

  const seatGeo = new THREE.BoxGeometry(0.85, 0.75, 0.75);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
  const seat = new THREE.Mesh(seatGeo, seatMat);
  seat.position.set(0, 0.85, -0.15);
  bodyGroup.add(seat);

  const consoleGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.5);
  const consoleMesh = new THREE.Mesh(consoleGeo, new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7 }));
  consoleMesh.position.set(0.4, 0.95, 0.25);
  bodyGroup.add(consoleMesh);

  const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.28, 14);
  wGeo.rotateZ(Math.PI / 2);
  const wMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8 });

  // Steering pivots for front wheels
  const frontLeftSteerPivot = new THREE.Group();
  frontLeftSteerPivot.position.set(-0.75, 0.32, 0.65);
  group.add(frontLeftSteerPivot);

  const frontRightSteerPivot = new THREE.Group();
  frontRightSteerPivot.position.set(0.75, 0.32, 0.65);
  group.add(frontRightSteerPivot);

  const flWheel = new THREE.Mesh(wGeo, wMat);
  frontLeftSteerPivot.add(flWheel);
  wheels.push(flWheel);

  const frWheel = new THREE.Mesh(wGeo, wMat);
  frontRightSteerPivot.add(frWheel);
  wheels.push(frWheel);

  const rlWheel = new THREE.Mesh(wGeo, wMat);
  rlWheel.position.set(-0.75, 0.32, -0.65);
  group.add(rlWheel);
  wheels.push(rlWheel);

  const rrWheel = new THREE.Mesh(wGeo, wMat);
  rrWheel.position.set(0.75, 0.32, -0.65);
  group.add(rrWheel);
  wheels.push(rrWheel);

  // Glowing LED front light bar (no per-vehicle SpotLight needed)
  const lightBarMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.12, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  lightBarMesh.position.set(0, 0.62, 0.92);
  bodyGroup.add(lightBarMesh);

  return {
    id: `rover_${Date.now()}`,
    name: 'High-Tech Mobility Rover',
    type: 'rover',
    group,
    bodyGroup,
    frontLeftSteerPivot,
    frontRightSteerPivot,
    wheels,
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 58,
    accel: 30,
    turnSpeed: 3.2,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: '1',
    rpm: 1000,
    driftSlip: 0,
    slipAngle: 0
  };
}

// Procedural Twin-Turbine Luxury Executive Helicopter (GTA Buckingham Swift / Maverick style)
export function createHelicopterMesh(
  customName: string = 'Buckingham Swift Executive Helicopter',
  fuselageColor: number = 0x0f172a, // Deep obsidian black / navy
  accentColor: number = 0xf59e0b    // Gold / amber luxury stripe
): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const headlights: THREE.SpotLight[] = [];

  // PBR Materials
  const bodyMat = new THREE.MeshStandardMaterial({ color: fuselageColor, roughness: 0.22, metalness: 0.75 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3, metalness: 0.8 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.6 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.95 });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.9 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45, metalness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0c4a6e,
    roughness: 0.08,
    metalness: 0.85,
    transparent: true,
    opacity: 0.65
  });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.5 });
  const rotorBladeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35, metalness: 0.6 });
  const yellowTipMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });

  const fallbackGroup = new THREE.Group();
  bodyGroup.add(fallbackGroup);

  // 1. Lightweight Procedural Fallback Fuselage (replaced automatically when Kamov Ka-60 Kasatka GLB loads)
  const cabinGeo = new THREE.BoxGeometry(2.1, 1.85, 4.4);
  const cabin = new THREE.Mesh(cabinGeo, bodyMat);
  cabin.position.set(0, 1.45, 0.2);
  cabin.castShadow = true;
  fallbackGroup.add(cabin);

  const noseGeo = new THREE.ConeGeometry(1.05, 1.8, 16);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, bodyMat);
  nose.position.set(0, 1.35, 2.8);
  nose.scale.set(1.0, 0.85, 1.0);
  fallbackGroup.add(nose);

  const stripeGeo = new THREE.BoxGeometry(2.14, 0.08, 4.2);
  const stripe = new THREE.Mesh(stripeGeo, accentMat);
  stripe.position.set(0, 1.25, 0.2);
  fallbackGroup.add(stripe);

  const canopyGeo = new THREE.SphereGeometry(1.15, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.45);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, 1.55, 1.7);
  canopy.scale.set(0.92, 0.82, 1.35);
  fallbackGroup.add(canopy);

  const boomGeo = new THREE.CylinderGeometry(0.24, 0.55, 6.5, 12);
  boomGeo.rotateX(Math.PI / 2);
  const tailBoom = new THREE.Mesh(boomGeo, bodyMat);
  tailBoom.position.set(0, 1.65, -4.8);
  tailBoom.castShadow = true;
  fallbackGroup.add(tailBoom);

  const finGeo = new THREE.BoxGeometry(0.14, 1.9, 1.1);
  const tailFin = new THREE.Mesh(finGeo, bodyMat);
  tailFin.position.set(0, 2.45, -7.8);
  tailFin.rotation.x = -0.32;
  fallbackGroup.add(tailFin);

  // 5. Anti-Torque Shrouded Fenestron Tail Rotor (`tailRotor`)
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.18, 2.55, -8.0);
  bodyGroup.add(tailRotor);

  const tHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.15, 10).rotateZ(Math.PI / 2), titaniumMat);
  tailRotor.add(tHub);

  [-0.65, 0.65].forEach(ty => {
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.65, 0.12), carbonMat);
    tBlade.position.y = ty;
    tailRotor.add(tBlade);

    const tTip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.12, 0.122), yellowTipMat);
    tTip.position.y = ty > 0 ? ty + 0.28 : ty - 0.28;
    tailRotor.add(tTip);
  });

  // 6. High-Performance Main Rotor Assembly (`mainRotor`)
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 3.05, 0.2);
  bodyGroup.add(mainRotor);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.7, 12), titaniumMat);
  mast.position.y = -0.15;
  mainRotor.add(mast);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 12), titaniumMat);
  hub.position.y = 0.2;
  mainRotor.add(hub);

  const bladeRadius = 5.25;
  for (let i = 0; i < 4; i++) {
    const bladeAngle = (i / 4) * Math.PI * 2;
    const bladeGroup = new THREE.Group();
    bladeGroup.rotation.y = bladeAngle;

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 8).rotateZ(Math.PI / 2), titaniumMat);
    cuff.position.x = 0.6;
    cuff.position.y = 0.2;
    bladeGroup.add(cuff);

    const bladeGeo = new THREE.BoxGeometry(bladeRadius - 0.7, 0.035, 0.32);
    const blade = new THREE.Mesh(bladeGeo, rotorBladeMat);
    blade.position.set(0.7 + (bladeRadius - 0.7) / 2, 0.2, 0);
    blade.castShadow = true;
    bladeGroup.add(blade);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.038, 0.322), yellowTipMat);
    tip.position.set(bladeRadius - 0.22, 0.2, 0);
    bladeGroup.add(tip);

    mainRotor.add(bladeGroup);
  }

  // Load Real Uploaded Kamov Ka-60 Kasatka Stealth Helicopter GLB and split its 4-blade main rotor for live spin!
  loadKamovHeloTemplate()
    .then((template) => {
      const model = template.clone(true);
      const kamovScale = 0.94;
      model.scale.setScalar(kamovScale);
      model.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(model);
      const yOffset = -box.min.y;
      const xOffset = -(box.min.x + box.max.x) * 0.5;
      model.position.set(xOffset, yOffset, 0);
      model.updateMatrixWorld(true);

      // Rotor mast world coordinates in local bodyGroup space (verified from Object_3 blade vertices)
      const mastX = 0.015 * kamovScale + xOffset;
      const mastY = 2.044 * kamovScale + yOffset;
      const mastZ = -0.231 * kamovScale;

      const rotorMeshesToAdd: THREE.Mesh[] = [];
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();
      const vC = new THREE.Vector3();

      model.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        // Tune PBR materials cleanly
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = 0.85;
            if (m.roughness < 0.2 && m.metalness < 0.2) m.roughness = 0.45;
            m.needsUpdate = true;
          }
        });

        // Split the 4-blade Main Rotor geometry out of Object_3 (triangles near top rotor disc, excluding rear tail fin!)
        const geo = mesh.geometry as THREE.BufferGeometry;
        const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
        if (!pos) return;

        // Check if this mesh spans the rotor blade width (|worldX| > 4.0)
        const meshBox = new THREE.Box3().setFromObject(mesh);
        if (meshBox.max.x - meshBox.min.x > 8.0) {
          const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
          const nPos = nonIndexed.attributes.position as THREE.BufferAttribute;
          const nNorm = nonIndexed.attributes.normal as THREE.BufferAttribute | undefined;
          const nUv = nonIndexed.attributes.uv as THREE.BufferAttribute | undefined;

          const bodyPos: number[] = [];
          const bodyNorm: number[] = [];
          const bodyUv: number[] = [];
          const rotPos: number[] = [];
          const rotNorm: number[] = [];
          const rotUv: number[] = [];

          const invMat = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
          const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
          const nTmp = new THREE.Vector3();

          for (let i = 0; i < nPos.count; i += 3) {
            vA.fromBufferAttribute(nPos, i).applyMatrix4(mesh.matrixWorld);
            vB.fromBufferAttribute(nPos, i + 1).applyMatrix4(mesh.matrixWorld);
            vC.fromBufferAttribute(nPos, i + 2).applyMatrix4(mesh.matrixWorld);

            const cy = (vA.y + vB.y + vC.y) / 3;
            const cz = (vA.z + vB.z + vC.z) / 3;
            const maxAbsX = Math.max(Math.abs(vA.x), Math.abs(vB.x), Math.abs(vC.x));

            // Rotor blades & hub disc sit above y = mastY - 0.14 and forward of tail fin (cz > -6.5 * kamovScale)
            const isRotorTri =
              cz > -6.5 * kamovScale &&
              ((cy > mastY - 0.14 && cy < mastY + 0.25) || (maxAbsX > 1.85 * kamovScale && cy > mastY - 0.25));

            if (isRotorTri) {
              // Store rotor triangle in mainRotor local coordinates (centered on mastX, mastY, mastZ)
              const verts = [vA, vB, vC];
              for (let k = 0; k < 3; k++) {
                rotPos.push(verts[k].x - mastX, verts[k].y - mastY, verts[k].z - mastZ);
                if (nNorm) {
                  nTmp.fromBufferAttribute(nNorm, i + k).applyMatrix3(normalMat).normalize();
                  rotNorm.push(nTmp.x, nTmp.y, nTmp.z);
                }
                if (nUv) {
                  rotUv.push(nUv.getX(i + k), nUv.getY(i + k));
                }
              }
            } else {
              // Keep fuselage triangle in original mesh local coordinates
              const verts = [vA, vB, vC];
              for (let k = 0; k < 3; k++) {
                const lv = verts[k].clone().applyMatrix4(invMat);
                bodyPos.push(lv.x, lv.y, lv.z);
                if (nNorm) {
                  bodyNorm.push(nNorm.getX(i + k), nNorm.getY(i + k), nNorm.getZ(i + k));
                }
                if (nUv) {
                  bodyUv.push(nUv.getX(i + k), nUv.getY(i + k));
                }
              }
            }
          }

          if (rotPos.length > 0 && bodyPos.length > 0) {
            const newBodyGeo = new THREE.BufferGeometry();
            newBodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(bodyPos, 3));
            if (bodyNorm.length > 0) newBodyGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bodyNorm, 3));
            else newBodyGeo.computeVertexNormals();
            if (bodyUv.length > 0) newBodyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bodyUv, 2));
            mesh.geometry = newBodyGeo;

            const rotorGeo = new THREE.BufferGeometry();
            rotorGeo.setAttribute('position', new THREE.Float32BufferAttribute(rotPos, 3));
            if (rotNorm.length > 0) rotorGeo.setAttribute('normal', new THREE.Float32BufferAttribute(rotNorm, 3));
            else rotorGeo.computeVertexNormals();
            if (rotUv.length > 0) rotorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rotUv, 2));

            const rotorMesh = new THREE.Mesh(rotorGeo, mesh.material);
            rotorMesh.castShadow = true;
            rotorMeshesToAdd.push(rotorMesh);
          }
          nonIndexed.dispose();
        }
      });

      // Replace fallback procedural fuselage with real Kamov Ka-60 Kasatka!
      bodyGroup.remove(fallbackGroup);
      bodyGroup.add(model);

      // Re-mount mainRotor with the split real Ka-60 4-blade main rotor + subtle rotor blur disc
      if (rotorMeshesToAdd.length > 0) {
        mainRotor.clear();
        mainRotor.position.set(mastX, mastY, mastZ);
        rotorMeshesToAdd.forEach((rm) => mainRotor.add(rm));

        const blurDisc = new THREE.Mesh(
          new THREE.RingGeometry(0.55, 6.2 * kamovScale, 36),
          new THREE.MeshBasicMaterial({
            color: 0x0f172a,
            transparent: true,
            opacity: 0.12,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        blurDisc.rotation.x = -Math.PI / 2;
        blurDisc.position.y = 0.02;
        mainRotor.add(blurDisc);
      }

      // Mount authentic 8-blade Shrouded Fenestron Tail Rotor inside the Ka-60 tail duct
      tailRotor.clear();
      tailRotor.position.set(0, 0.88 * kamovScale + yOffset, -8.28 * kamovScale);
      const fenHub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.22, 12).rotateZ(Math.PI / 2),
        titaniumMat
      );
      tailRotor.add(fenHub);
      for (let b = 0; b < 8; b++) {
        const ang = (b / 8) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.1), carbonMat);
        blade.position.set(0, Math.cos(ang) * 0.25, Math.sin(ang) * 0.25);
        blade.rotation.x = ang;
        tailRotor.add(blade);
      }

      // Aviation Nav Lights & Tail Strobe Beacon matched cleanly to Kamov Ka-60 hull
      const portLed = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      portLed.position.set(-1.35 * kamovScale, 0.45 * kamovScale + yOffset, 0.3 * kamovScale);
      bodyGroup.add(portLed);

      const starLed = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
      starLed.position.set(1.35 * kamovScale, 0.45 * kamovScale + yOffset, 0.3 * kamovScale);
      bodyGroup.add(starLed);

      const tailStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      tailStrobe.position.set(0, 2.75 * kamovScale + yOffset, -8.8 * kamovScale);
      bodyGroup.add(tailStrobe);

      const noseLandingLed = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      noseLandingLed.position.set(0, 0.02 * kamovScale + yOffset, 4.15 * kamovScale);
      bodyGroup.add(noseLandingLed);
    })
    .catch((err) => {
      console.warn('Kamov Ka-60 Kasatka GLB fallback active:', err);
    });

  return {
    id: `helo_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: customName,
    type: 'helicopter',
    group,
    bodyGroup,
    wheels: [],
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 48, // ~173 km/h stealth cruise
    accel: 22,
    turnSpeed: 1.9,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: 'FLY',
    rpm: 0,
    driftSlip: 0,
    slipAngle: 0,
    mainRotor,
    tailRotor,
    rotorRpm: 0,
    targetRpm: 0,
    rotorAngle: 0,
    altitude: 0,
    verticalSpeed: 0,
    pitchAngle: 0,
    rollAngle: 0,
    isFlying: false,
    isGrounded: true
  };
}

// Cached GLB Loader for Kamov Ka-60 Kasatka Stealth Helicopter
let kamovHeloTemplatePromise: Promise<THREE.Group> | null = null;

function loadKamovHeloTemplate(): Promise<THREE.Group> {
  if (!kamovHeloTemplatePromise) {
    const loader = new GLTFLoader();
    const modelUrl = new URL('./assets/models/kamov_ka-60_kasatka.glb', window.location.href).href;
    kamovHeloTemplatePromise = fetch(modelUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${modelUrl}`);
        return res.arrayBuffer();
      })
      .then(
        (buffer) =>
          new Promise<THREE.Group>((resolve, reject) => {
            loader.parse(
              buffer,
              '',
              (gltf) => resolve(gltf.scene),
              (err) => reject(err)
            );
          })
      )
      .catch((err) => {
        kamovHeloTemplatePromise = null;
        throw err;
      });
  }
  return kamovHeloTemplatePromise;
}

// Cached GLB Loader for Yamaha Raptor 700R Off-Road Quad ATV
let yamahaRaptorTemplatePromise: Promise<THREE.Group> | null = null;

function loadYamahaRaptorTemplate(): Promise<THREE.Group> {
  if (!yamahaRaptorTemplatePromise) {
    const loader = new GLTFLoader();
    const modelUrl = new URL('./assets/models/yamaha_raptor_atv/source/model.glb', window.location.href).href;
    yamahaRaptorTemplatePromise = fetch(modelUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${modelUrl}`);
        return res.arrayBuffer();
      })
      .then(
        (buffer) =>
          new Promise<THREE.Group>((resolve, reject) => {
            loader.parse(
              buffer,
              '',
              (gltf) => resolve(gltf.scene),
              (err) => reject(err)
            );
          })
      )
      .catch((err) => {
        yamahaRaptorTemplatePromise = null;
        throw err;
      });
  }
  return yamahaRaptorTemplatePromise;
}

// Yamaha Raptor 700R Off-Road Quad ATV (Real 3D GLB Model with Grounded Knobby Tires & Trail Lighting)
function createYamahaRaptorATVMesh(customName = 'Yamaha Raptor 700R ATV'): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Object3D[] = [];
  const headlights: THREE.SpotLight[] = [];

  // Lightweight placeholder while Yamaha Raptor GLB streams in
  const placeholder = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.55, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.32, metalness: 0.55 })
  );
  frame.position.set(0, 0.52, 0);
  frame.castShadow = true;
  placeholder.add(frame);
  bodyGroup.add(placeholder);

  loadYamahaRaptorTemplate()
    .then((template) => {
      const model = template.clone(true);
      const scaleFactor = 1.14; // Real-world Yamaha Raptor 700R: ~1.44m wide, 1.23m tall, 2.27m long
      model.scale.setScalar(scaleFactor);
      model.updateMatrixWorld(true);

      model.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.envMapIntensity = 0.82;
            if (m.roughness < 0.25 && m.metalness < 0.2) m.roughness = 0.42;
            m.needsUpdate = true;
          }
        });
      });

      const bbox = new THREE.Box3().setFromObject(model);
      const xOffset = -(bbox.min.x + bbox.max.x) * 0.5;
      const yOffset = -bbox.min.y - 0.14; // Flush on terrain compensating for +0.15 groundY clearance
      const zOffset = -(bbox.min.z + bbox.max.z) * 0.5;
      model.position.set(xOffset, yOffset, zOffset);

      bodyGroup.remove(placeholder);
      bodyGroup.add(model);

      // Twin Front Off-Road LED Headlight Lenses & Rear Red Brake Lamp
      const ledWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
      [-0.24, 0.24].forEach((lx) => {
        const headLens = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.06), ledWhiteMat);
        headLens.position.set(lx, 0.72, 0.86);
        bodyGroup.add(headLens);
      });
      const tailLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.08, 0.05),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      tailLed.position.set(0, 0.76, -0.98);
      bodyGroup.add(tailLed);
    })
    .catch((err) => {
      console.warn('Yamaha Raptor ATV GLB fallback active:', err);
    });

  return {
    id: `atv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: customName,
    type: 'atv',
    group,
    bodyGroup,
    wheels,
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: 36, // ~130 km/h high-torque off-road quad
    accel: 24,
    turnSpeed: 2.85,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: '1',
    rpm: 1400,
    driftSlip: 0,
    slipAngle: 0,
    spinAngle: 0,
    leanAngle: 0,
    wheelieAngle: 0,
  };
}
