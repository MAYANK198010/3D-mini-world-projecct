/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Canonical VGrand Open-World Coordinate Mapping
 * Shared identically across:
 *   1. Client world chunk streaming (160m x 160m chunks)
 *   2. Static AABB collision spatial hash (32m x 32m sub-cells, exact 5x5 per chunk)
 *   3. Server multiplayer interest-management grid (160m x 160m chunks)
 */

export const WORLD_VERSION = 'vgrand-world-2026.1';
export const PROTOCOL_VERSION = 1;

export const STREAM_CHUNK_SIZE = 160; // meters
export const COLLISION_CELL_SIZE = 32; // exact divisor: 160 / 32 = 5 cells per chunk

export interface ChunkCoord {
  cx: number;
  cz: number;
}

export function worldToChunk(x: number, z: number): ChunkCoord {
  return {
    cx: Math.floor(x / STREAM_CHUNK_SIZE),
    cz: Math.floor(z / STREAM_CHUNK_SIZE),
  };
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function chunkKeyFromWorld(x: number, z: number): string {
  return `${Math.floor(x / STREAM_CHUNK_SIZE)},${Math.floor(z / STREAM_CHUNK_SIZE)}`;
}

export function chunkCenter(cx: number, cz: number): { x: number; z: number } {
  return {
    x: (cx + 0.5) * STREAM_CHUNK_SIZE,
    z: (cz + 0.5) * STREAM_CHUNK_SIZE,
  };
}

export function worldToCollisionCell(x: number, z: number): { gx: number; gz: number } {
  return {
    gx: Math.floor(x / COLLISION_CELL_SIZE),
    gz: Math.floor(z / COLLISION_CELL_SIZE),
  };
}

/**
 * Integer hash key for 2D cell coordinates (supports +/- 32,768 cells with zero string allocs).
 */
export function packCellKey(gx: number, gz: number): number {
  return ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
}

/**
 * Computes chunk coordinates within a radius around (x, z), optionally biased
 * forward along a velocity vector (vx, vz) for high-speed vehicle prefetching.
 */
export function getChunksInRadius(
  x: number,
  z: number,
  radiusMeters: number,
  vx = 0,
  vz = 0,
  lookaheadSeconds = 0
): ChunkCoord[] {
  const speed = Math.hypot(vx, vz);
  const lookDist = Math.min(480, speed * lookaheadSeconds);
  const biasX = speed > 1 ? (vx / speed) * (lookDist * 0.5) : 0;
  const biasZ = speed > 1 ? (vz / speed) * (lookDist * 0.5) : 0;
  const effRadius = radiusMeters + lookDist * 0.5;

  const minCx = Math.floor((x + biasX - effRadius) / STREAM_CHUNK_SIZE);
  const maxCx = Math.floor((x + biasX + effRadius) / STREAM_CHUNK_SIZE);
  const minCz = Math.floor((z + biasZ - effRadius) / STREAM_CHUNK_SIZE);
  const maxCz = Math.floor((z + biasZ + effRadius) / STREAM_CHUNK_SIZE);

  const out: ChunkCoord[] = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const center = chunkCenter(cx, cz);
      const dx = center.x - (x + biasX);
      const dz = center.z - (z + biasZ);
      const dist = Math.hypot(dx, dz);
      if (dist <= effRadius + STREAM_CHUNK_SIZE * 0.71) {
        out.push({ cx, cz });
      }
    }
  }
  return out;
}
