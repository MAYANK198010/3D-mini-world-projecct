/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chunkKey, STREAM_CHUNK_SIZE, worldToChunk } from '../shared/grid';

export interface StaticChunkRecord {
  key: string;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  isCore: boolean;
  /** Compact serialized/retained geometry payloads for on-demand GPU upload & real disposal */
  batches: ChunkBatchBlueprint[];
  lod1Batches: ChunkBatchBlueprint[];
  /** Live GPU group when ACTIVE; null when UNLOADED/DISPOSED */
  liveGroup: THREE.Group | null;
  liveLod: 0 | 1 | 2;
  cooldownTimer: number;
}

export interface ChunkBatchBlueprint {
  materialKey: string;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  /** Compact typed-array geometry data retained in CPU RAM (or rebuilt) so GPU BufferGeometry can be disposed/recreated cleanly */
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint16Array | Uint32Array | null;
  boundingSphere: THREE.Sphere;
}

export interface OptimizationStats {
  originalMeshes: number;
  mergedBatches: number;
  deduplicatedMaterials: number;
  originalMaterials: number;
  chunksCreated: number;
  shadowCastersBefore: number;
  shadowCastersAfter: number;
}

/**
 * Reference-counted shared material & GPU resource registry (Phase 1.2 & 1.4).
 */
export class AssetRegistry {
  private readonly materials = new Map<string, { mat: THREE.Material; refs: number }>();
  private readonly textures = new Set<THREE.Texture>();

  public internMaterial(mat: THREE.Material): { key: string; material: THREE.Material } {
    const key = computeMaterialSignature(mat);
    const existing = this.materials.get(key);
    if (existing) {
      existing.refs++;
      if (existing.mat !== mat) {
        mat.dispose();
      }
      return { key, material: existing.mat };
    }

    // Downgrade expensive MeshPhysicalMaterial on static props to MeshStandardMaterial
    let canonical: THREE.Material = mat;
    const hasCustomCompile = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
    if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial && !hasCustomCompile) {
      const phys = mat as THREE.MeshPhysicalMaterial;
      const std = new THREE.MeshStandardMaterial({
        color: phys.color.clone(),
        roughness: phys.roughness,
        metalness: phys.metalness,
        map: phys.map,
        normalMap: phys.normalMap,
        roughnessMap: phys.roughnessMap,
        metalnessMap: phys.metalnessMap,
        emissive: phys.emissive.clone(),
        emissiveIntensity: phys.emissiveIntensity,
        transparent: phys.transparent,
        opacity: phys.opacity,
        side: phys.side,
        vertexColors: phys.vertexColors,
      });
      phys.dispose();
      canonical = std;
    }

    // Track referenced textures for full disposal on shutdown
    const anyMat = canonical as unknown as Record<string, unknown>;
    for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
      const tex = anyMat[slot];
      if (tex && (tex as THREE.Texture).isTexture) {
        this.textures.add(tex as THREE.Texture);
      }
    }

    this.materials.set(key, { mat: canonical, refs: 1 });
    return { key, material: canonical };
  }

  public releaseMaterial(key: string): void {
    const entry = this.materials.get(key);
    if (!entry) return;
    entry.refs = Math.max(0, entry.refs - 1);
  }

  public getMaterialCount(): number {
    return this.materials.size;
  }

  public disposeAll(): void {
    for (const entry of this.materials.values()) {
      entry.mat.dispose();
    }
    this.materials.clear();
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.clear();
  }
}

function computeMaterialSignature(mat: THREE.Material): string {
  // Never merge custom shaders or custom onBeforeCompile materials
  if ((mat as THREE.ShaderMaterial).isShaderMaterial) {
    return `shader:${mat.uuid}`;
  }
  const hasCustomCompile = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
  if (hasCustomCompile) {
    return `custom:${mat.uuid}`;
  }

  const m = mat as THREE.MeshStandardMaterial & THREE.MeshBasicMaterial;
  const type = (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
    ? 'MeshStandardMaterial'
    : mat.type;
  const color = m.color ? m.color.getHexString() : 'none';
  const emissive = m.emissive ? m.emissive.getHexString() : 'none';
  const emissiveInt = m.emissiveIntensity !== undefined ? m.emissiveIntensity.toFixed(2) : '0';
  const rough = m.roughness !== undefined ? m.roughness.toFixed(2) : 'x';
  const metal = m.metalness !== undefined ? m.metalness.toFixed(2) : 'x';
  const map = m.map?.uuid ?? '-';
  const norm = m.normalMap?.uuid ?? '-';
  const rMap = m.roughnessMap?.uuid ?? '-';
  const eMap = m.emissiveMap?.uuid ?? '-';
  const op = mat.opacity.toFixed(2);
  const tr = mat.transparent ? '1' : '0';
  const at = mat.alphaTest.toFixed(2);
  const vc = mat.vertexColors ? '1' : '0';
  const side = mat.side;
  const dw = mat.depthWrite ? '1' : '0';

  return `${type}|${color}|${emissive}:${emissiveInt}|r${rough}|m${metal}|${map}|${norm}|${rMap}|${eMap}|o${op}t${tr}a${at}v${vc}s${side}d${dw}`;
}

function normalizeGeometryForMerge(
  sourceGeo: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4,
  needsUv: boolean,
  needsColor: boolean
): THREE.BufferGeometry | null {
  const posAttr = sourceGeo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  // Convert to non-indexed with baked world transform for guaranteed safe merging
  const cloned = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  cloned.applyMatrix4(worldMatrix);

  const count = cloned.getAttribute('position').count;
  if (!cloned.getAttribute('normal')) {
    cloned.computeVertexNormals();
  }

  // Strip non-standard attributes so mergeGeometries never rejects mismatched schemas
  const keep = new Set<string>(['position', 'normal']);
  if (needsUv) keep.add('uv');
  if (needsColor) keep.add('color');

  for (const attrName of Object.keys(cloned.attributes)) {
    if (!keep.has(attrName)) {
      cloned.deleteAttribute(attrName);
    }
  }

  if (needsUv && !cloned.getAttribute('uv')) {
    cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (needsColor && !cloned.getAttribute('color')) {
    const arr = new Float32Array(count * 3);
    arr.fill(1);
    cloned.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }

  return cloned;
}

function geometryToBlueprint(
  geo: THREE.BufferGeometry,
  materialKey: string,
  material: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean
): ChunkBatchBlueprint {
  geo.computeBoundingSphere();
  const sphere = geo.boundingSphere ? geo.boundingSphere.clone() : new THREE.Sphere();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const col = geo.getAttribute('color');
  const idx = geo.index;

  return {
    materialKey,
    material,
    castShadow,
    receiveShadow,
    positions: new Float32Array(pos.array as Float32Array),
    normals: norm ? new Float32Array(norm.array as Float32Array) : null,
    uvs: uv ? new Float32Array(uv.array as Float32Array) : null,
    colors: col ? new Float32Array(col.array as Float32Array) : null,
    indices: idx
      ? idx.array instanceof Uint32Array
        ? new Uint32Array(idx.array)
        : new Uint16Array(idx.array)
      : null,
    boundingSphere: sphere,
  };
}

export function buildMeshFromBlueprint(bp: ChunkBatchBlueprint): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(bp.positions, 3));
  if (bp.normals) geo.setAttribute('normal', new THREE.BufferAttribute(bp.normals, 3));
  if (bp.uvs) geo.setAttribute('uv', new THREE.BufferAttribute(bp.uvs, 2));
  if (bp.colors) geo.setAttribute('color', new THREE.BufferAttribute(bp.colors, 3));
  if (bp.indices) geo.setIndex(new THREE.BufferAttribute(bp.indices, 1));
  geo.boundingSphere = bp.boundingSphere.clone();

  const mesh = new THREE.Mesh(geo, bp.material);
  mesh.castShadow = bp.castShadow;
  mesh.receiveShadow = bp.receiveShadow;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  mesh.frustumCulled = true;
  return mesh;
}

/**
 * Traverses the built worldGroup, skips dynamic subtrees (vehicles, doors, NPCs, ocean, raceTrack),
 * deduplicates materials into `registry`, partitions static meshes into 160m x 160m chunks,
 * merges compatible static geometries per (chunk, material, shadowFlags), and returns streamable
 * `StaticChunkRecord` blueprints while removing & disposing the original unbatched static meshes!
 */
export function partitionAndBatchStaticWorld(
  worldGroup: THREE.Group,
  registry: AssetRegistry,
  dynamicRoots: Set<THREE.Object3D>
): { chunks: Map<string, StaticChunkRecord>; stats: OptimizationStats } {
  worldGroup.updateMatrixWorld(true);

  const isInsideDynamic = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (dynamicRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  interface PendingMesh {
    mesh: THREE.Mesh;
    materialKey: string;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    chunkKey: string;
    cx: number;
    cz: number;
    isLargeExterior: boolean;
  }

  const pending: PendingMesh[] = [];
  const seenOriginalMaterials = new Set<string>();
  let shadowCastersBefore = 0;

  const tempBox = new THREE.Box3();
  const tempCenter = new THREE.Vector3();
  const tempSize = new THREE.Vector3();

  worldGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if ((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (isInsideDynamic(mesh)) return;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material as THREE.Material;
    if (!mat) return;

    // Leave custom terrain/sea ShaderMaterials & onBeforeCompile terrain planes untouched
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return;
    if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return;

    // Skip huge global meshes (e.g. terrain/race track) larger than 180m so chunk bounds stay tight
    if (!mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    tempBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    tempBox.getSize(tempSize);
    if (tempSize.x > 180 || tempSize.z > 180) return;

    seenOriginalMaterials.add(mat.uuid);
    if (mesh.castShadow) shadowCastersBefore++;

    tempBox.getCenter(tempCenter);
    const { cx, cz } = worldToChunk(tempCenter.x, tempCenter.z);
    const ck = chunkKey(cx, cz);

    const { key: materialKey, material } = registry.internMaterial(mat);
    // Only significant architectural structures (>2.4m height or >4m footprint) cast shadows
    const castShadow = mesh.castShadow && (tempSize.y >= 2.4 || Math.max(tempSize.x, tempSize.z) >= 4.0);
    const isLargeExterior = tempSize.y >= 2.2 || Math.max(tempSize.x, tempSize.z) >= 3.2;

    pending.push({
      mesh,
      materialKey,
      material,
      castShadow,
      receiveShadow: mesh.receiveShadow,
      chunkKey: ck,
      cx,
      cz,
      isLargeExterior,
    });
  });

  // Group by chunk -> (materialKey + shadow flags)
  const chunkBuckets = new Map<
    string,
    {
      cx: number;
      cz: number;
      groups: Map<
        string,
        {
          materialKey: string;
          material: THREE.Material;
          castShadow: boolean;
          receiveShadow: boolean;
          items: PendingMesh[];
        }
      >;
    }
  >();

  for (const item of pending) {
    let cb = chunkBuckets.get(item.chunkKey);
    if (!cb) {
      cb = { cx: item.cx, cz: item.cz, groups: new Map() };
      chunkBuckets.set(item.chunkKey, cb);
    }
    const gKey = `${item.materialKey}|c${item.castShadow ? 1 : 0}|r${item.receiveShadow ? 1 : 0}`;
    let g = cb.groups.get(gKey);
    if (!g) {
      g = {
        materialKey: item.materialKey,
        material: item.material,
        castShadow: item.castShadow,
        receiveShadow: item.receiveShadow,
        items: [],
      };
      cb.groups.set(gKey, g);
    }
    g.items.push(item);
  }

  const chunks = new Map<string, StaticChunkRecord>();
  let mergedBatches = 0;
  let shadowCastersAfter = 0;

  for (const [ck, cb] of chunkBuckets.entries()) {
    const batches: ChunkBatchBlueprint[] = [];
    const lod1Batches: ChunkBatchBlueprint[] = [];

    for (const grp of cb.groups.values()) {
      const m = grp.material as THREE.MeshStandardMaterial;
      const needsUv = Boolean(m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.emissiveMap);
      const needsColor = Boolean(m.vertexColors);

      const fullGeos: THREE.BufferGeometry[] = [];
      const lod1Geos: THREE.BufferGeometry[] = [];

      for (const item of grp.items) {
        const norm = normalizeGeometryForMerge(item.mesh.geometry, item.mesh.matrixWorld, needsUv, needsColor);
        if (!norm) continue;
        fullGeos.push(norm);
        if (item.isLargeExterior) {
          lod1Geos.push(norm);
        }
      }

      if (fullGeos.length > 0) {
        const merged = fullGeos.length === 1 ? fullGeos[0] : mergeGeometries(fullGeos, false);
        if (merged) {
          batches.push(
            geometryToBlueprint(merged, grp.materialKey, grp.material, grp.castShadow, grp.receiveShadow)
          );
          mergedBatches++;
          if (grp.castShadow) shadowCastersAfter++;
          if (fullGeos.length > 1) merged.dispose();
        }
      }

      // LOD1 drops small interior clutter/micro props when chunk is distant (140m-380m)
      if (lod1Geos.length > 0 && lod1Geos.length < fullGeos.length) {
        const mergedLod1 = lod1Geos.length === 1 ? lod1Geos[0] : mergeGeometries(lod1Geos, false);
        if (mergedLod1) {
          lod1Batches.push(
            geometryToBlueprint(mergedLod1, grp.materialKey, grp.material, false, grp.receiveShadow)
          );
          if (lod1Geos.length > 1) mergedLod1.dispose();
        }
      }

      for (const g of fullGeos) g.dispose();
    }

    // Core downtown + safehouse chunks around origin stay immediately warm on startup
    const centerX = (cb.cx + 0.5) * STREAM_CHUNK_SIZE;
    const centerZ = (cb.cz + 0.5) * STREAM_CHUNK_SIZE;
    const isCore = Math.hypot(centerX, centerZ) <= STREAM_CHUNK_SIZE * 1.5;

    chunks.set(ck, {
      key: ck,
      cx: cb.cx,
      cz: cb.cz,
      centerX,
      centerZ,
      isCore,
      batches,
      lod1Batches: lod1Batches.length > 0 ? lod1Batches : batches,
      liveGroup: null,
      liveLod: 2,
      cooldownTimer: 0,
    });
  }

  // Remove original unbatched meshes from the scene graph and dispose their unshared geometries
  const disposedGeos = new Set<string>();
  for (const item of pending) {
    item.mesh.parent?.remove(item.mesh);
    if (!disposedGeos.has(item.mesh.geometry.uuid)) {
      disposedGeos.add(item.mesh.geometry.uuid);
      item.mesh.geometry.dispose();
    }
  }

  return {
    chunks,
    stats: {
      originalMeshes: pending.length,
      mergedBatches,
      deduplicatedMaterials: registry.getMaterialCount(),
      originalMaterials: seenOriginalMaterials.size,
      chunksCreated: chunks.size,
      shadowCastersBefore,
      shadowCastersAfter,
    },
  };
}
