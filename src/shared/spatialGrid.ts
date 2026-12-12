/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { COLLISION_CELL_SIZE, packCellKey } from './grid';

/**
 * Pure TypeScript Axis-Aligned Bounding Box compatible with both
 * THREE.Box3 (structural typing on min/max x,y,z) and headless Node.js server colliders.
 */
export interface AABB3 {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

export interface SolidCollisionResult {
  x: number;
  z: number;
  collided: boolean;
  normalX: number;
  normalZ: number;
}

/**
 * Uniform 2D Spatial Hash Grid (32m x 32m cells) for fast O(1) static AABB collision queries.
 * Eliminates O(N) linear scans across 544+ world colliders per player/vehicle/NPC step
 * while preserving exact 2-pass corner-safe sliding semantics.
 */
export class SpatialColliderGrid<T extends AABB3 = AABB3> {
  private readonly cellSize: number;
  private readonly cells = new Map<number, T[]>();
  private readonly allBoxes: T[] = [];
  // Stamp array avoids Set allocation during multi-cell deduplication
  private readonly boxIndices = new Map<T, number>();
  private visitedStamp: Uint32Array = new Uint32Array(0);
  private currentStamp = 1;
  private readonly scratchCandidates: T[] = [];

  constructor(boxes: readonly T[] = [], cellSize = COLLISION_CELL_SIZE) {
    this.cellSize = cellSize;
    if (boxes.length > 0) {
      this.rebuild(boxes);
    }
  }

  public get size(): number {
    return this.allBoxes.length;
  }

  public get cellCount(): number {
    return this.cells.size;
  }

  public clear(): void {
    this.cells.clear();
    this.allBoxes.length = 0;
    this.boxIndices.clear();
    this.visitedStamp = new Uint32Array(0);
    this.currentStamp = 1;
  }

  public rebuild(boxes: readonly T[]): void {
    this.cells.clear();
    this.allBoxes.length = 0;
    this.boxIndices.clear();
    for (let i = 0; i < boxes.length; i++) {
      this.insert(boxes[i]);
    }
    this.visitedStamp = new Uint32Array(Math.max(16, this.allBoxes.length));
    this.currentStamp = 1;
  }

  public insert(box: T): void {
    const idx = this.allBoxes.length;
    this.allBoxes.push(box);
    this.boxIndices.set(box, idx);

    if (idx >= this.visitedStamp.length) {
      const next = new Uint32Array(Math.max(64, this.visitedStamp.length * 2));
      next.set(this.visitedStamp);
      this.visitedStamp = next;
    }

    const minGx = Math.floor(box.min.x / this.cellSize);
    const maxGx = Math.floor(box.max.x / this.cellSize);
    const minGz = Math.floor(box.min.z / this.cellSize);
    const maxGz = Math.floor(box.max.z / this.cellSize);

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const key = packCellKey(gx, gz);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(box);
      }
    }
  }

  /**
   * Populates `out` with deduplicated candidate AABBs overlapping the query square.
   * Zero per-query allocations when reusing a scratch array.
   */
  public queryCircle(x: number, z: number, radius: number, out: T[] = this.scratchCandidates): T[] {
    out.length = 0;
    const minGx = Math.floor((x - radius) / this.cellSize);
    const maxGx = Math.floor((x + radius) / this.cellSize);
    const minGz = Math.floor((z - radius) / this.cellSize);
    const maxGz = Math.floor((z + radius) / this.cellSize);

    this.currentStamp++;
    if (this.currentStamp >= 0xffffffff) {
      this.visitedStamp.fill(0);
      this.currentStamp = 1;
    }
    const stamp = this.currentStamp;

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const bucket = this.cells.get(packCellKey(gx, gz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const box: T = bucket[i];
          const idx = this.boxIndices.get(box)!;
          if (this.visitedStamp[idx] !== stamp) {
            this.visitedStamp[idx] = stamp;
            out.push(box);
          }
        }
      }
    }
    return out;
  }

  /**
   * 2-Pass corner-safe sliding collision resolution matching legacy PlayerController behavior
   * identically, running in O(k) local neighborhood instead of O(N) global world scan.
   */
  public resolveSolid(
    newX: number,
    newZ: number,
    feetY: number,
    headY: number,
    radius: number,
    out?: SolidCollisionResult
  ): SolidCollisionResult {
    let resolvedX = newX;
    let resolvedZ = newZ;
    let collided = false;
    let normalX = 0;
    let normalZ = 0;

    // Query with generous margin so a push during pass 0 stays within candidate list for pass 1
    const candidates = this.queryCircle(resolvedX, resolvedZ, radius + 3.0, this.scratchCandidates);

    // Preserve deterministic insertion order when multiple boxes overlap a corner
    if (candidates.length > 1) {
      candidates.sort((a, b) => (this.boxIndices.get(a) ?? 0) - (this.boxIndices.get(b) ?? 0));
    }

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < candidates.length; i++) {
        const box = candidates[i];
        if (feetY + 0.18 >= box.max.y || headY <= box.min.y) {
          continue;
        }

        const minX = box.min.x - radius;
        const maxX = box.max.x + radius;
        const minZ = box.min.z - radius;
        const maxZ = box.max.z + radius;

        if (resolvedX >= minX && resolvedX <= maxX && resolvedZ >= minZ && resolvedZ <= maxZ) {
          collided = true;

          const pushLeft = Math.abs(resolvedX - minX);
          const pushRight = Math.abs(maxX - resolvedX);
          const pushTop = Math.abs(resolvedZ - minZ);
          const pushBottom = Math.abs(maxZ - resolvedZ);

          const minPush = Math.min(pushLeft, pushRight, pushTop, pushBottom);
          if (minPush === pushLeft) {
            resolvedX = minX;
            normalX = -1;
          } else if (minPush === pushRight) {
            resolvedX = maxX;
            normalX = 1;
          } else if (minPush === pushTop) {
            resolvedZ = minZ;
            normalZ = -1;
          } else {
            resolvedZ = maxZ;
            normalZ = 1;
          }
        }
      }
    }

    if (out) {
      out.x = resolvedX;
      out.z = resolvedZ;
      out.collided = collided;
      out.normalX = normalX;
      out.normalZ = normalZ;
      return out;
    }

    return { x: resolvedX, z: resolvedZ, collided, normalX, normalZ };
  }
}
