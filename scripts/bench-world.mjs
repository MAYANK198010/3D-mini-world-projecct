#!/usr/bin/env node
/**
 * VGrand Headless World & Payload Benchmark Script (Phase 0.1 / 1.7)
 * Measures reproducible static scene graph counts, collider spatialization,
 * JS/CSS transfer sizes, and deployment vs active asset byte breakdowns.
 * Note: Real GPU FPS and post-frustum-culling draw calls require a live WebGL
 * browser (see scripts/bench-browser.mjs and window.__VGRAND_BENCH__).
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import * as THREE from 'three';
import { createServer } from 'vite';

const noop = () => {};
const fakeCtx = new Proxy(
  {
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    measureText: () => ({ width: 50 }),
  },
  {
    get(t, k) {
      return k in t ? t[k] : noop;
    },
    set(t, k, v) {
      t[k] = v;
      return true;
    },
  }
);

const makeEl = (tag) => ({
  tagName: String(tag).toUpperCase(),
  width: 256,
  height: 256,
  style: {},
  getContext: () => fakeCtx,
  addEventListener: noop,
  removeEventListener: noop,
  set src(_) {},
});

globalThis.document = {
  createElement: makeEl,
  createElementNS: (_ns, tag) => makeEl(tag),
};
globalThis.window = {
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener: noop,
  removeEventListener: noop,
};
globalThis.Image = class {
  set src(_) {}
  addEventListener() {}
  removeEventListener() {}
};
globalThis.fetch = () => new Promise(() => {});

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walkFiles(full));
    else out.push({ path: full, size: fs.statSync(full).size });
  }
  return out;
}

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'silent',
});

try {
  const { buildGTAWorld } = await vite.ssrLoadModule('/src/game/worldGenerator.ts');
  const memBefore = process.memoryUsage();
  const t0 = performance.now();
  const scene = new THREE.Scene();
  const world = buildGTAWorld(scene);
  const buildMs = performance.now() - t0;
  const memAfter = process.memoryUsage();

  let regularMeshes = 0;
  let instancedMeshes = 0;
  let totalInstances = 0;
  let shadowCasters = 0;
  let shadowReceivers = 0;
  let totalTriangles = 0;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.castShadow) shadowCasters++;
    if (obj.receiveShadow) shadowReceivers++;
    const geo = obj.geometry;
    let tris = 0;
    if (geo) {
      geometries.add(geo.uuid);
      if (geo.index) tris = geo.index.count / 3;
      else if (geo.attributes?.position) tris = geo.attributes.position.count / 3;
    }
    if (obj.isInstancedMesh) {
      instancedMeshes++;
      totalInstances += obj.count;
      totalTriangles += tris * obj.count;
    } else {
      regularMeshes++;
      totalTriangles += tris;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      materials.add(m.uuid);
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
        if (m[k]?.uuid) textures.add(m[k].uuid);
      }
    }
  });

  const pPos = new THREE.Vector3(0, 0, 0);
  const tn0 = performance.now();
  for (let i = 0; i < 60; i++) world.updateNPCs?.(i * 0.033, 0.033, pPos, 'medium');
  const npcMsPerCall = (performance.now() - tn0) / 60;

  // Measure dist JS/CSS & public asset sizes
  const distAssets = walkFiles('dist/assets').filter((f) => f.path.endsWith('.js') || f.path.endsWith('.css'));
  let jsRaw = 0;
  let jsGzip = 0;
  let cssRaw = 0;
  let cssGzip = 0;
  for (const f of distAssets) {
    const buf = fs.readFileSync(f.path);
    const gz = zlib.gzipSync(buf).length;
    if (f.path.endsWith('.js')) {
      jsRaw += buf.length;
      jsGzip += gz;
    } else {
      cssRaw += buf.length;
      cssGzip += gz;
    }
  }
  const publicFiles = walkFiles('public');
  const publicTotalBytes = publicFiles.reduce((s, f) => s + f.size, 0);

  const report = {
    timestamp: new Date().toISOString(),
    environment: `Node ${process.version} (headless scene graph audit)`,
    sceneGraph: {
      buildMs: +buildMs.toFixed(1),
      heapDeltaMB: +((memAfter.heapUsed - memBefore.heapUsed) / 1048576).toFixed(2),
      regularMeshes,
      instancedMeshes,
      totalInstances,
      sceneObjectDrawFloor: regularMeshes + instancedMeshes,
      shadowCasters,
      shadowReceivers,
      uniqueGeometries: geometries.size,
      uniqueMaterials: materials.size,
      uniqueTextures: textures.size,
      proceduralTriangles: Math.round(totalTriangles),
      colliders: world.colliders?.length ?? 0,
      walkableSurfaces: world.walkableSurfaces?.length ?? 0,
      vehicles: world.vehicles?.length ?? 0,
      doors: world.doors?.length ?? 0,
      npcUpdateMsPerTick: +npcMsPerCall.toFixed(3),
    },
    payload: {
      jsChunksCount: distAssets.filter((f) => f.path.endsWith('.js')).length,
      jsRawMB: +(jsRaw / 1048576).toFixed(2),
      jsGzipMB: +(jsGzip / 1048576).toFixed(2),
      cssRawKB: +(cssRaw / 1024).toFixed(1),
      cssGzipKB: +(cssGzip / 1024).toFixed(1),
      publicDeploymentMB: +(publicTotalBytes / 1048576).toFixed(2),
    },
    unavailableInHeadless: [
      'Live GPU FPS (p50/p95/1% low)',
      'Post-frustum-culling WebGL renderer.info.render.calls',
      'Actual GPU VRAM / decoded texture memory',
      'Physical budget phone / integrated GPU soak performance',
    ],
  };

  console.log(JSON.stringify(report, null, 2));
} finally {
  await vite.close();
}
process.exit(0);
