/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure TypeScript Deterministic World Elevation, Ocean Waves & Coastal Perimeter Math.
 * Zero Three.js / DOM / browser dependencies — runs identically on the browser client
 * and the headless Node.js Colyseus authoritative server.
 */

export const COAST_SEA_LIMIT_METERS = 100;

/**
 * Sharu's Sovereign Empire Island (World's #1 Richest — $480B)
 * Larger, grander private island in the NW ocean (152m diameter, 4.0m marble plateau).
 */
export const SHARU_ISLAND = {
  x: -260,
  z: -120,
  radius: 76,
  plateauRadius: 56,
  plateauY: 4.0,
} as const;

/**
 * Sapu's Royal Estate Island (Billionaire Mogul — $95B)
 * Separate luxury private island in the SW ocean (112m diameter, 3.6m estate plateau).
 */
export const SAPU_ISLAND = {
  x: -245,
  z: 125,
  radius: 56,
  plateauRadius: 40,
  plateauY: 3.6,
} as const;

export const WORLD_BOUNDS = {
  minX: SHARU_ISLAND.x - SHARU_ISLAND.radius - COAST_SEA_LIMIT_METERS,
  maxX: 6600 + COAST_SEA_LIMIT_METERS,
  minZ: -2800 - COAST_SEA_LIMIT_METERS,
  maxZ: 2800 + COAST_SEA_LIMIT_METERS,
} as const;

export interface WalkableSurfaceRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  getHeight: (x: number, z: number) => number;
  label?: string;
}

/**
 * Multi-Harmonic 3D Realistic Ocean Wave Swell Generator.
 * Matches GPU seaVertexShader computeWave() identically.
 */
export function getWaveHeight(x: number, z: number, time: number): number {
  const w1 = Math.sin(x * 0.042 + time * 1.7) * Math.cos(z * 0.035 + time * 1.3) * 0.35;
  const w2 = Math.sin(x * 0.085 - z * 0.065 + time * 2.4) * 0.16;
  const w3 = Math.cos((x + z) * 0.11 - time * 3.1) * 0.08;
  return w1 + w2 + w3;
}

/**
 * Shared Coastline Distance Function for City Island + Extended Eastern Parkland
 * + Sharu's Sovereign Island + Sapu's Royal Island.
 * Returns 0 inside any island landmass, >0 outside in the sea.
 */
export function getDistanceOutsideCoast(x: number, z: number): number {
  // Rect 1: Original City, Safehouse & Marina Coastal Zone (x: -68..160, z: -190..200)
  const dx1 = Math.max(0, -68 - x, x - 160);
  const dz1 = Math.max(0, -190 - z, z - 200);
  const d1 = Math.max(dx1, dz1);

  // Rect 2: Extended Eastern Parkland & 100+ KM Racing Valley (x: 150..6600, z: -2800..2800)
  const dx2 = Math.max(0, 150 - x, x - 6600);
  const dz2 = Math.max(0, -2800 - z, z - 2800);
  const d2 = Math.max(dx2, dz2);

  // Circle 3: Sharu's Sovereign Empire Island (World's #1 Richest — 76m radius)
  const dSharu = Math.max(0, Math.hypot(x - SHARU_ISLAND.x, z - SHARU_ISLAND.z) - SHARU_ISLAND.radius);

  // Circle 4: Sapu's Royal Estate Island (Billionaire Mogul — 56m radius)
  const dSapu = Math.max(0, Math.hypot(x - SAPU_ISLAND.x, z - SAPU_ISLAND.z) - SAPU_ISLAND.radius);

  return Math.min(d1, d2, dSharu, dSapu);
}

/**
 * Smooth circular island elevation helper with flat estate plateau & golden beach slope.
 */
function sampleCircularIslandElevation(
  x: number,
  z: number,
  island: { x: number; z: number; radius: number; plateauRadius: number; plateauY: number }
): number | null {
  const dist = Math.hypot(x - island.x, z - island.z);
  if (dist > island.radius) return null;
  if (dist <= island.plateauRadius) {
    return island.plateauY;
  }
  const t = (dist - island.plateauRadius) / (island.radius - island.plateauRadius);
  const smooth = t * t * (3 - 2 * t);
  return island.plateauY * (1 - smooth) + 0.25 * smooth;
}

/**
 * Topographical Island Elevation Generator (City Coast + Mountain + Extended Eastern Valley + Sharu & Sapu Islands).
 */
export function getTerrainElevation(x: number, z: number): number {
  const distOutsideCoast = getDistanceOutsideCoast(x, z);

  // Submerged seabed in the Endless Sea
  if (distOutsideCoast > 0) {
    if (distOutsideCoast < 16) {
      const t = distOutsideCoast / 16;
      return 0.2 * (1.0 - t) - t * 0.9;
    }
    return -0.9 - Math.min(10.6, (distOutsideCoast - 16) * 0.14);
  }

  // 0A. Sharu's Sovereign Empire Island (NW Ocean)
  const sharuY = sampleCircularIslandElevation(x, z, SHARU_ISLAND);
  if (sharuY !== null) return sharuY;

  // 0B. Sapu's Royal Estate Island (SW Ocean)
  const sapuY = sampleCircularIslandElevation(x, z, SAPU_ISLAND);
  if (sapuY !== null) return sapuY;

  // 1. Downtown City Center Grid & Street Blocks (Flat 0.2m elevation)
  if (x >= -70 && x <= 56 && z >= -115 && z <= 48) {
    return 0.2;
  }

  // 1B. Flat East Highway Corridor & 100km Track Start/Finish Paddock (x: 56..305, z: -45..50)
  if (x > 56 && x <= 305 && z >= -45 && z <= 50) {
    const t = Math.min(1, (x - 56) / 60);
    return 0.2 + t * 0.2;
  }

  // 2. Safehouse Estate Plateau (x: -20 to 38, z: 52 to 102)
  if (x >= -20 && x <= 38 && z >= 52 && z <= 102) {
    return 3.2;
  }

  // Smooth Driveway Ramp connecting Street 4 (z: 38, y: 0.2) to Safehouse Motor Court (z: 52, y: 3.2)
  if (x >= 6 && x <= 30 && z > 38 && z < 52) {
    const t = (z - 38) / 14;
    return 0.2 + t * 3.0;
  }

  // 3. Mount Chiliad / Scenic Mountain Peak (x: 35..175, z: -135..35)
  if (x > 35 && x < 175 && z > -135 && z < 35) {
    const distFromPeak = Math.hypot(x - 95, z - -55);
    if (distFromPeak < 78) {
      const u = 1.0 - distFromPeak / 78;
      const dome = Math.sin(u * Math.PI * 0.5);
      return 0.2 + dome * dome * 26.8;
    }
  }

  // 4. Extended Eastern Parkland & 100+ KM Grand Racing Valley (x > 160)
  if (x > 160) {
    const paddockFade = Math.min(1, Math.max(0, (x - 280) / 240));
    const edgeDist = Math.min(6600 - x, 2800 - Math.abs(z));
    const coastFade = Math.min(1, Math.max(0, edgeDist / 160));
    const rollingHills =
      (Math.sin(x * 0.0022) * Math.cos(z * 0.0026) * 0.5 + 0.5) * 11.5 +
      (Math.sin(x * 0.0055 + z * 0.0045) * 0.5 + 0.5) * 4.2;
    return 0.4 + rollingHills * paddockFade * coastFade;
  }

  // 5. Wano Coastal Dojo Sanctuary Plateau (x: 82, z: 122)
  const distWano = Math.hypot(x - 82, z - 122);
  if (distWano < 30) {
    const baseElev = 3.2 + Math.max(0, z - 110) * 0.02;
    if (distWano < 21) return 4.2;
    const t = (distWano - 21) / 9;
    const smooth = t * t * (3 - 2 * t);
    return 4.2 * (1 - smooth) + baseElev * smooth;
  }

  // 5B. Mount Chiliad Tactical Airbase & Off-Road ATV Park Plateau (x: 118, z: -136)
  const distAirbase = Math.hypot(x - 118, z - -136);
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

/**
 * Clamps any (x, z) position inside the 100m coastal sea perimeter around all landmasses
 * (City Island, Extended Eastern Valley, Sharu's Sovereign Island, and Sapu's Royal Island).
 */
export function clampToCoastalBarrier(
  x: number,
  z: number
): { x: number; z: number; hitBoundary: boolean } {
  const dist = getDistanceOutsideCoast(x, z);
  if (dist <= COAST_SEA_LIMIT_METERS) {
    return { x, z, hitBoundary: false };
  }

  const limit = COAST_SEA_LIMIT_METERS;

  // Candidate 1: City Island perimeter
  const c1x = Math.max(-68 - limit, Math.min(160 + limit, x));
  const c1z = Math.max(-190 - limit, Math.min(200 + limit, z));
  const d1 = Math.hypot(x - c1x, z - c1z);

  // Candidate 2: Eastern Valley perimeter
  const c2x = Math.max(150 - limit, Math.min(6600 + limit, x));
  const c2z = Math.max(-2800 - limit, Math.min(2800 + limit, z));
  const d2 = Math.hypot(x - c2x, z - c2z);

  // Candidate 3: Sharu's Sovereign Island circular sea perimeter
  const sdx = x - SHARU_ISLAND.x;
  const sdz = z - SHARU_ISLAND.z;
  const sLen = Math.max(1e-5, Math.hypot(sdx, sdz));
  const sMaxR = SHARU_ISLAND.radius + limit;
  const c3x = SHARU_ISLAND.x + (sdx / sLen) * sMaxR;
  const c3z = SHARU_ISLAND.z + (sdz / sLen) * sMaxR;
  const d3 = Math.hypot(x - c3x, z - c3z);

  // Candidate 4: Sapu's Royal Island circular sea perimeter
  const pdx = x - SAPU_ISLAND.x;
  const pdz = z - SAPU_ISLAND.z;
  const pLen = Math.max(1e-5, Math.hypot(pdx, pdz));
  const pMaxR = SAPU_ISLAND.radius + limit;
  const c4x = SAPU_ISLAND.x + (pdx / pLen) * pMaxR;
  const c4z = SAPU_ISLAND.z + (pdz / pLen) * pMaxR;
  const d4 = Math.hypot(x - c4x, z - c4z);

  let bestX = c1x;
  let bestZ = c1z;
  let bestD = d1;
  if (d2 < bestD) { bestX = c2x; bestZ = c2z; bestD = d2; }
  if (d3 < bestD) { bestX = c3x; bestZ = c3z; bestD = d3; }
  if (d4 < bestD) { bestX = c4x; bestZ = c4z; }

  return { x: bestX, z: bestZ, hitBoundary: true };
}
