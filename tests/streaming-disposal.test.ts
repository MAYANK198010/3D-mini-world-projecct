/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { AssetRegistry, partitionAndBatchStaticWorld } from '../src/game/assetRegistry';
import { WorldChunkStreamer } from '../src/game/chunkStreamer';
import { ParticleSystem } from '../src/game/particles';
import { PerformanceMonitor } from '../src/game/perfMonitor';
import { GraphicsSettings } from '../src/types';

test('AssetRegistry deduplicates materials and WorldChunkStreamer activates & disposes chunks', () => {
  const scene = new THREE.Scene();
  const root = new THREE.Group();

  // Create 40 static boxes spanning 4 different 160m chunks with identical-colored separate materials
  for (let i = 0; i < 40; i++) {
    const chunkIdx = i % 4;
    const mat = new THREE.MeshPhysicalMaterial({ color: 0x336699, roughness: 0.6, metalness: 0.2 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 8, 4), mat);
    mesh.position.set(chunkIdx * 240 + (i % 5) * 6, 4, (i % 3) * 6);
    mesh.castShadow = true;
    root.add(mesh);
  }

  const registry = new AssetRegistry();
  const { chunks, stats } = partitionAndBatchStaticWorld(root, registry, new Set());
  assert.ok(stats.mergedBatches > 0, 'expected static meshes to be batched');
  assert.ok(stats.deduplicatedMaterials < 40, 'expected material deduplication');
  assert.ok(chunks.size >= 3, 'expected multi-chunk partitioning');

  const streamer = new WorldChunkStreamer(scene, chunks);
  const budget = { chunkRadius: 220, lod0Distance: 180, lod1Distance: 360, shadowsEnabled: false };

  // Stand near origin -> chunks near (0,0) activate
  for (let i = 0; i < 10; i++) {
    streamer.update(0, 0, 0, 0, 0.033, budget);
  }
  assert.ok(streamer.getActiveChunkCount() >= 1, 'origin chunk should activate');

  // Move 1,200m away and advance time past eviction cooldown -> origin chunk must truly dispose
  for (let i = 0; i < 30; i++) {
    streamer.update(1200, 0, 0, 0, 0.5, budget);
  }
  assert.ok(streamer.getDisposedChunkCount() >= 1, 'distant chunks must be truly unloaded and disposed');

  streamer.disposeAll();
  registry.disposeAll();
});

test('ParticleSystem enforces fixed pool cap with zero unbounded allocations', () => {
  const scene = new THREE.Scene();
  const ps = new ParticleSystem(scene);
  ps.setBudgetScale(0.5);

  for (let i = 0; i < 200; i++) {
    ps.emitExhaustFlame(0, 1, 0, 0, 1, true);
  }
  assert.ok(ps.getActiveCount() <= 210, `active particles ${ps.getActiveCount()} exceeded 50% cap`);
  ps.update(0.1);
  ps.dispose();
});

test('PerformanceMonitor frame-time budget does not falsely downgrade a 30 FPS capped device', () => {
  const auto30: GraphicsSettings = {
    quality: 'auto',
    fpsCap: 30,
    resolutionScale: 1.0,
    shadowsEnabled: true,
    viewDistance: 460,
    showPerfOverlay: false,
  };

  // Device capped at 30 FPS running smoothly at 33.3ms (exact cap budget) must NOT downgrade
  const monitor = new PerformanceMonitor('low', 0.85);
  let downgraded = false;
  for (let i = 0; i < 180; i++) {
    const res = monitor.recordFrame(33.3, 14.0, auto30);
    if (res.changed && (res.nextDpr < 0.85 || res.nextTier === 'ultra_low')) {
      downgraded = true;
    }
  }
  assert.equal(downgraded, false, '30 FPS capped healthy device must not downgrade');

  // Device struggling at 55ms frame times (well over 33.3ms * 1.18 budget) SHOULD downgrade after 3s
  const stressed = new PerformanceMonitor('medium', 1.15);
  let didDowngrade = false;
  for (let i = 0; i < 120; i++) {
    const res = stressed.recordFrame(55.0, 22.0, auto30);
    if (res.changed && (res.nextDpr < 1.15 || res.nextTier === 'low')) {
      didDowngrade = true;
      break;
    }
  }
  assert.equal(didDowngrade, true, 'sustained over-budget device should gracefully downgrade');
});
