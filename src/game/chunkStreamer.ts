/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { chunkKey, getChunksInRadius } from '../shared/grid';
import { buildMeshFromBlueprint, StaticChunkRecord } from './assetRegistry';

export interface DeferredAssetEntry {
  id: string;
  x: number;
  z: number;
  triggerRadius: number;
  loaded: boolean;
  load: () => void;
}

export interface StreamerBudgetConfig {
  chunkRadius: number;
  lod0Distance: number;
  lod1Distance: number;
  shadowsEnabled: boolean;
  maxUploadMsPerFrame?: number;
}

/**
 * Real World Chunk Streamer & Distance LOD Manager (Phase 1.5).
 *
 * Unlike simple visibility toggling, this manager:
 *  - Activates chunks on demand within a time-sliced CPU budget (<= 4ms/frame)
 *  - Prefetches chunks ahead of high-speed vehicle velocity (no racing circuit stalls)
 *  - Transitions chunks between LOD0 (full interiors + props) and LOD1 (simplified exterior)
 *  - Actually disposes GPU BufferGeometries when chunks leave active radius after cooldown
 *  - Triggers proximity-deferred GLB loads for distant vehicles/structures so initial
 *    runtime downloads stay small while preserving full world content on approach.
 */
export class WorldChunkStreamer {
  private readonly rootGroup = new THREE.Group();
  private readonly chunks: Map<string, StaticChunkRecord>;
  private readonly deferredAssets: DeferredAssetEntry[] = [];
  private readonly desiredSet = new Set<string>();
  private readonly pendingActivationQueue: StaticChunkRecord[] = [];
  private activeChunkCount = 0;
  private disposedCount = 0;

  constructor(parentScene: THREE.Scene, chunks: Map<string, StaticChunkRecord>) {
    this.rootGroup.name = 'VGrand_StreamedChunks';
    parentScene.add(this.rootGroup);
    this.chunks = chunks;
  }

  public registerDeferredAsset(entry: DeferredAssetEntry): void {
    this.deferredAssets.push(entry);
  }

  public getActiveChunkCount(): number {
    return this.activeChunkCount;
  }

  public getTotalChunkCount(): number {
    return this.chunks.size;
  }

  public getDisposedChunkCount(): number {
    return this.disposedCount;
  }

  /**
   * Synchronously hydrates the spawn core chunks on startup so frame 1 is complete immediately.
   */
  public warmSpawnArea(spawnX: number, spawnZ: number, config: StreamerBudgetConfig): void {
    const initialCoords = getChunksInRadius(spawnX, spawnZ, config.chunkRadius, 0, 0, 0);
    for (const coord of initialCoords) {
      const rec = this.chunks.get(chunkKey(coord.cx, coord.cz));
      if (!rec) continue;
      const dist = Math.hypot(rec.centerX - spawnX, rec.centerZ - spawnZ);
      const lod: 0 | 1 = dist <= config.lod0Distance ? 0 : 1;
      this.activateChunk(rec, lod, config.shadowsEnabled);
    }
    this.checkDeferredAssets(spawnX, spawnZ, 0, 0);
  }

  /**
   * Per-frame streaming update: velocity-aware prefetch, LOD transitions,
   * time-sliced GPU buffer creation, and real disposal of evicted distant chunks.
   */
  public update(
    playerX: number,
    playerZ: number,
    velX: number,
    velZ: number,
    deltaSec: number,
    config: StreamerBudgetConfig
  ): void {
    const maxBudgetMs = config.maxUploadMsPerFrame ?? 3.5;

    // 1. Velocity-aware chunk prefetch (lookahead up to 2.5s / 480m for 350+ km/h vehicles)
    const desiredCoords = getChunksInRadius(playerX, playerZ, config.chunkRadius, velX, velZ, 2.5);
    this.desiredSet.clear();
    this.pendingActivationQueue.length = 0;

    for (let i = 0; i < desiredCoords.length; i++) {
      const c = desiredCoords[i];
      const key = chunkKey(c.cx, c.cz);
      this.desiredSet.add(key);

      const rec = this.chunks.get(key);
      if (!rec) continue;

      rec.cooldownTimer = 0;
      const dist = Math.hypot(rec.centerX - playerX, rec.centerZ - playerZ);
      const targetLod: 0 | 1 = dist <= config.lod0Distance ? 0 : 1;

      if (!rec.liveGroup) {
        this.pendingActivationQueue.push(rec);
      } else if (rec.liveLod !== targetLod) {
        // Hysteresis band of 24m prevents LOD thrashing near boundary
        const hysteresis = 24;
        if (
          (targetLod === 0 && dist < config.lod0Distance - hysteresis * 0.5) ||
          (targetLod === 1 && dist > config.lod0Distance + hysteresis * 0.5)
        ) {
          this.pendingActivationQueue.push(rec);
        }
      }
    }

    // 2. Sort pending activations nearest-first so close geometry always appears first
    if (this.pendingActivationQueue.length > 1) {
      this.pendingActivationQueue.sort((a, b) => {
        const da = (a.centerX - playerX) ** 2 + (a.centerZ - playerZ) ** 2;
        const db = (b.centerX - playerX) ** 2 + (b.centerZ - playerZ) ** 2;
        return da - db;
      });
    }

    // 3. Time-sliced GPU buffer upload (never stalls frame budget)
    const tStart = performance.now();
    for (let i = 0; i < this.pendingActivationQueue.length; i++) {
      const rec = this.pendingActivationQueue[i];
      const dist = Math.hypot(rec.centerX - playerX, rec.centerZ - playerZ);
      const targetLod: 0 | 1 = dist <= config.lod0Distance ? 0 : 1;
      this.activateChunk(rec, targetLod, config.shadowsEnabled);
      if (i >= 1 && performance.now() - tStart >= maxBudgetMs) {
        break;
      }
    }

    // 4. Cooldown & real GPU BufferGeometry disposal for chunks outside active radius
    const cooldownSeconds = 6.0;
    for (const rec of this.chunks.values()) {
      if (!rec.liveGroup) continue;
      if (this.desiredSet.has(rec.key)) continue;

      rec.cooldownTimer += deltaSec;
      if (rec.cooldownTimer >= cooldownSeconds) {
        this.disposeChunkLiveGroup(rec);
      }
    }

    // 5. Trigger proximity-deferred GLB downloads along movement path
    this.checkDeferredAssets(playerX, playerZ, velX, velZ);
  }

  public setShadowsEnabled(enabled: boolean): void {
    for (const rec of this.chunks.values()) {
      if (!rec.liveGroup) continue;
      const source = rec.liveLod === 0 ? rec.batches : rec.lod1Batches;
      for (let i = 0; i < rec.liveGroup.children.length; i++) {
        const mesh = rec.liveGroup.children[i] as THREE.Mesh;
        const bp = source[i];
        if (mesh && bp) {
          mesh.castShadow = enabled && bp.castShadow;
        }
      }
    }
  }

  public disposeAll(): void {
    for (const rec of this.chunks.values()) {
      if (rec.liveGroup) {
        this.disposeChunkLiveGroup(rec);
      }
    }
    this.rootGroup.parent?.remove(this.rootGroup);
    this.deferredAssets.length = 0;
  }

  private activateChunk(rec: StaticChunkRecord, lod: 0 | 1, shadowsEnabled: boolean): void {
    if (rec.liveGroup) {
      this.disposeChunkLiveGroup(rec);
    }

    const group = new THREE.Group();
    group.name = `Chunk_${rec.key}_LOD${lod}`;
    const source = lod === 0 ? rec.batches : rec.lod1Batches;

    for (let i = 0; i < source.length; i++) {
      const mesh = buildMeshFromBlueprint(source[i]);
      if (!shadowsEnabled) mesh.castShadow = false;
      group.add(mesh);
    }

    this.rootGroup.add(group);
    rec.liveGroup = group;
    rec.liveLod = lod;
    rec.cooldownTimer = 0;
    this.activeChunkCount++;
  }

  private disposeChunkLiveGroup(rec: StaticChunkRecord): void {
    if (!rec.liveGroup) return;
    const grp = rec.liveGroup;
    for (let i = 0; i < grp.children.length; i++) {
      const child = grp.children[i] as THREE.Mesh;
      if (child.isMesh && child.geometry) {
        child.geometry.dispose();
      }
    }
    this.rootGroup.remove(grp);
    rec.liveGroup = null;
    rec.liveLod = 2;
    rec.cooldownTimer = 0;
    this.activeChunkCount = Math.max(0, this.activeChunkCount - 1);
    this.disposedCount++;
  }

  private checkDeferredAssets(px: number, pz: number, vx: number, vz: number): void {
    const lookX = px + vx * 2.0;
    const lookZ = pz + vz * 2.0;
    for (let i = 0; i < this.deferredAssets.length; i++) {
      const a = this.deferredAssets[i];
      if (a.loaded) continue;
      const dNow = Math.hypot(a.x - px, a.z - pz);
      const dAhead = Math.hypot(a.x - lookX, a.z - lookZ);
      if (Math.min(dNow, dAhead) <= a.triggerRadius) {
        a.loaded = true;
        a.load();
      }
    }
  }
}
