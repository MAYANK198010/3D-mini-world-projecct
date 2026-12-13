/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterSkinId } from '../types';
import {
  CMSMotionInput,
  CMSPoseMode,
  CMSSkeletonBinding,
  CharacterMotionController,
  UnifiedHumanoidPose,
  applyUnifiedPoseToSkeleton,
  autoSkinStaticHumanoid,
  captureCMSSkeletonBinding,
} from './characterMotionSystem';

export type UploadedCharacterModelId = Exclude<CharacterSkinId, 'classic'>;
export type CharacterPoseMode = CMSPoseMode;
export type CharacterPoseInput = CMSMotionInput;

export interface CharacterModelMeta {
  id: CharacterSkinId;
  name: string;
  shortName: string;
  role: string;
  url?: string;
  targetHeight: number;
  facingOffsetY: number;
  accentColor: string;
}

const MODEL_BASE = `${import.meta.env.BASE_URL}assets/models/`;

export const CHARACTER_ROSTER: CharacterModelMeta[] = [
  {
    id: 'luffy',
    name: 'Monkey D. Luffy',
    shortName: 'Luffy',
    role: 'Straw Hat Captain · Pirate Explorer',
    url: `${MODEL_BASE}luffy.glb`,
    targetHeight: 1.76,
    facingOffsetY: 0,
    accentColor: '#ef4444',
  },
  {
    id: 'luffy_wano',
    name: 'Luffy (Wano Kimono)',
    shortName: 'Wano Luffy',
    role: 'Wano Country Samurai · Straw Hat Captain',
    url: `${MODEL_BASE}luffy_wano/scene.gltf`,
    targetHeight: 1.78,
    facingOffsetY: 0,
    accentColor: '#f43f5e',
  },
  {
    id: 'maxim',
    name: 'Maxim Street Runner',
    shortName: 'Maxim',
    role: 'Urban Parkour & Street Racer',
    url: `${MODEL_BASE}free_fire_maxim_character_blender_prisma_3d_free.glb`,
    targetHeight: 1.80,
    facingOffsetY: 0,
    accentColor: '#38bdf8',
  },
  {
    id: 'soldier',
    name: 'Black Squad Operator',
    shortName: 'Operator',
    role: 'Tactical Special Forces Unit',
    url: `${MODEL_BASE}black_squad_soldier_character.glb`,
    targetHeight: 1.84,
    facingOffsetY: 0,
    accentColor: '#f59e0b',
  },
  {
    id: 'sharu',
    name: 'Sharu (World\'s Richest)',
    shortName: 'Sharu',
    role: 'World\'s #1 Billionaire · $480B Sovereign Island',
    url: `${MODEL_BASE}sheru_bhai.glb`,
    targetHeight: 1.84,
    facingOffsetY: -Math.PI / 2,
    accentColor: '#fbbf24',
  },
  {
    id: 'classic',
    name: 'Tactical Agent',
    shortName: 'Agent',
    role: 'Classic Articulated Operative',
    targetHeight: 1.80,
    facingOffsetY: 0,
    accentColor: '#10b981',
  },
];

export interface CharacterInstance {
  id: UploadedCharacterModelId;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  cmsBinding: CMSSkeletonBinding | null;
  cmsController: CharacterMotionController;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  moveAction: THREE.AnimationAction | null;
  activeClip: 'idle' | 'move' | null;
}

const gltfLoader = new GLTFLoader();
const templateCache = new Map<UploadedCharacterModelId, Promise<GLTF>>();

// Alternate expression / attack meshes bundled in Wano Luffy that overlap the default face & arm
const WANO_HIDDEN_MESH_RX = /_-|-Arms|-Eyes|-Faces|-Teeth/i;

function getMeta(id: UploadedCharacterModelId): CharacterModelMeta {
  const found = CHARACTER_ROSTER.find((c) => c.id === id);
  if (!found || !found.url) {
    throw new Error(`Unknown uploaded character id: ${id}`);
  }
  return found;
}

function sharpenTexture(tex: THREE.Texture | null | undefined, isColor: boolean): void {
  if (!tex) return;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.max(tex.anisotropy || 1, 8);
  tex.needsUpdate = true;
}

export function loadCharacterTemplate(id: UploadedCharacterModelId): Promise<GLTF> {
  const existing = templateCache.get(id);
  if (existing) return existing;

  const meta = getMeta(id);
  const promise = new Promise<GLTF>((resolve, reject) => {
    gltfLoader.load(
      meta.url!,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            // Hide alternate overlapping face/arm variants on Wano Luffy for clean visuals
            if (
              id === 'luffy_wano' &&
              (WANO_HIDDEN_MESH_RX.test(mesh.name) ||
                (mesh.parent && WANO_HIDDEN_MESH_RX.test(mesh.parent.name)))
            ) {
              mesh.visible = false;
            }

            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;

            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              if (m instanceof THREE.MeshStandardMaterial) {
                sharpenTexture(m.map, true);
                sharpenTexture(m.emissiveMap, true);
                sharpenTexture(m.normalMap, false);
                sharpenTexture(m.roughnessMap, false);
                sharpenTexture(m.metalnessMap, false);

                m.roughness = Math.max(0.32, Math.min(0.86, m.roughness ?? 0.62));
                m.metalness = Math.min(0.55, m.metalness ?? 0.06);
                m.envMapIntensity = 0.95;
                m.needsUpdate = true;
              }
            });
          }
        });
        resolve(gltf);
      },
      undefined,
      (err) => {
        console.warn(`[CharacterAssets] Failed to load ${meta.url}:`, err);
        reject(err);
      }
    );
  });

  templateCache.set(id, promise);
  return promise;
}

export function preloadAllUploadedCharacters(): void {
  (['luffy', 'luffy_wano', 'maxim', 'soldier', 'sharu'] as UploadedCharacterModelId[]).forEach((id) => {
    loadCharacterTemplate(id).catch(() => {
      // Handled per-instance on fallback
    });
  });
}

function collectBones(root: THREE.Object3D): THREE.Bone[] {
  const bones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      bones.push(obj as THREE.Bone);
    }
  });
  return bones;
}

function findBone(bones: THREE.Bone[], patterns: RegExp[], exclude?: RegExp): THREE.Bone | null {
  for (const rx of patterns) {
    const match = bones.find((b) => rx.test(b.name) && (!exclude || !exclude.test(b.name)));
    if (match) return match;
  }
  return null;
}

/**
 * Extracts semantic humanoid bone references from ANY uploaded GLTF/GLB character
 * (`luffy.glb`, `luffy_wano`, `maxim`, `soldier`) and binds them into the single CMS.
 * For static multi-mesh characters (`luffy_wano`, `maxim`, `soldier`), automatically
 * generates a smooth 14-bone GPU-skinned skeleton so ALL characters have full human motion!
 */
function buildCMSSkeletonForModel(
  root: THREE.Group,
  modelRoot: THREE.Object3D,
  id: UploadedCharacterModelId
): CMSSkeletonBinding | null {
  const bones = collectBones(modelRoot);

  // Unrigged static humanoid model (Wano Luffy, Maxim, Black Squad Operator) -> Auto-Skin into CMS!
  if (bones.length === 0) {
    return autoSkinStaticHumanoid(root, modelRoot, id);
  }

  if (id === 'luffy') {
    // Explicit semantic bone lookup for Luffy's 452-bone Blender rig.
    // Note: GLTFLoader sanitizes node names by stripping dots ('.'), so "thigh.L" -> "thighL_19".
    // Using optional dot `\.?` matches BOTH raw and sanitized bone names!
    const pelvis = findBone(bones, [/^pelvis/i, /root.*hips/i]);
    const spine = findBone(bones, [/spine.*lower/i, /spine.*middle/i]);
    const chest = findBone(bones, [/spine.*upper/i]);
    const neck = findBone(bones, [/head.*neck.*lower/i]);
    const head = findBone(bones, [/head.*neck.*upper/i]);

    const thighL = findBone(bones, [/leg.*thigh\.?L(?=_|$|\d)/i], /adj/i);
    const thighR = findBone(bones, [/leg.*thigh\.?R(?=_|$|\d)/i], /adj/i);
    const kneeL = findBone(bones, [/leg.*knee\.?L(?=_|$|\d)/i], /adj/i);
    const kneeR = findBone(bones, [/leg.*knee\.?R(?=_|$|\d)/i], /adj/i);
    const ankleRootL = findBone(bones, [/leg.*ankle\.?L\.?004/i], /ctrl/i);
    const ankleRootR = findBone(bones, [/leg.*ankle\.?R\.?004/i], /ctrl/i);
    const ankleL = findBone(bones, [/leg.*ankle\.?L(?=_|$)/i], /ctrl|adj|00/i);
    const ankleR = findBone(bones, [/leg.*ankle\.?R(?=_|$)/i], /ctrl|adj|00/i);

    const shoulderL = findBone(bones, [/arm.*shoulder.*1\.?L(?=_|$|\d)/i], /adj/i);
    const shoulderR = findBone(bones, [/arm.*shoulder.*1\.?R(?=_|$|\d)/i], /adj/i);
    const upperArmL = findBone(bones, [/arm.*shoulder.*2\.?L(?=_|$|\d)/i], /adj/i);
    const upperArmR = findBone(bones, [/arm.*shoulder.*2\.?R(?=_|$|\d)/i], /adj/i);
    const lowerArmL = findBone(bones, [/arm.*elbow\.?L(?=_|$|\d)/i], /adj/i);
    const lowerArmR = findBone(bones, [/arm.*elbow\.?R(?=_|$|\d)/i], /adj/i);
    const wristL = findBone(bones, [/arm.*wrist\.?L(?=_|$|\d)/i], /adj|ctrl/i);
    const wristR = findBone(bones, [/arm.*wrist\.?R(?=_|$|\d)/i], /adj|ctrl/i);

    return captureCMSSkeletonBinding(
      root,
      {
        pelvis,
        spine,
        chest,
        neck,
        head,
        thighL,
        thighR,
        kneeL,
        kneeR,
        ankleL,
        ankleR,
        shoulderL,
        shoulderR,
        upperArmL,
        upperArmR,
        lowerArmL,
        lowerArmR,
        wristL,
        wristR,
        ankleRootL,
        ankleRootR,
      },
      true
    );
  }

  // Standard Humanoid Rig Auto-Discovery (Mixamo, Unreal, Unity, Blender)
  const noHelper = /adj|ctrl|pole|twist|roll|finger|thumb|index|middle|ring|pinky|toe|cloth|skirt|kimono|coat|cape|hair|ribbon|belt|sash|hat|sword|katana|sheath|weapon/i;

  const pelvis = findBone(bones, [/(^|[_\s:.])(hips|pelvis|bip01_pelvis|mixamorig.*hips)/i], noHelper);
  const spine = findBone(bones, [/spine(?!.*2|.*upper)/i, /abdomen/i], noHelper);
  const chest = findBone(bones, [/spine2|spine_02|spine_03|spine.*upper|chest|upperchest/i], noHelper);
  const neck = findBone(bones, [/neck/i], noHelper);
  const head = findBone(bones, [/head/i], noHelper);

  const thighL = findBone(bones, [/leftupleg|thigh[_.\s-]*l(?=_|$|\d)|l[_.\s-]*thigh|upleg[_.\s-]*l|left[_.\s-]*thigh|leg[_.\s-]*l\b|l[_.\s-]*leg\b/i], noHelper);
  const thighR = findBone(bones, [/rightupleg|thigh[_.\s-]*r(?=_|$|\d)|r[_.\s-]*thigh|upleg[_.\s-]*r|right[_.\s-]*thigh|leg[_.\s-]*r\b|r[_.\s-]*leg\b/i], noHelper);
  const kneeL = findBone(bones, [/leftleg\b|shin[_.\s-]*l(?=_|$|\d)|calf[_.\s-]*l(?=_|$|\d)|knee[_.\s-]*l(?=_|$|\d)|l[_.\s-]*calf|l[_.\s-]*shin|left[_.\s-]*shin|left[_.\s-]*calf|left[_.\s-]*knee/i], noHelper);
  const kneeR = findBone(bones, [/rightleg\b|shin[_.\s-]*r(?=_|$|\d)|calf[_.\s-]*r(?=_|$|\d)|knee[_.\s-]*r(?=_|$|\d)|r[_.\s-]*calf|r[_.\s-]*shin|right[_.\s-]*shin|right[_.\s-]*calf|right[_.\s-]*knee/i], noHelper);
  const ankleL = findBone(bones, [/leftfoot|foot[_.\s-]*l(?=_|$|\d)|ankle[_.\s-]*l(?=_|$|\d)|l[_.\s-]*foot/i], noHelper);
  const ankleR = findBone(bones, [/rightfoot|foot[_.\s-]*r(?=_|$|\d)|ankle[_.\s-]*r(?=_|$|\d)|r[_.\s-]*foot/i], noHelper);

  const shoulderL = findBone(bones, [/leftshoulder|clavicle[_.\s-]*l(?=_|$|\d)|l[_.\s-]*clavicle|shoulder[_.\s-]*l(?=_|$|\d)/i], noHelper);
  const shoulderR = findBone(bones, [/rightshoulder|clavicle[_.\s-]*r(?=_|$|\d)|r[_.\s-]*clavicle|shoulder[_.\s-]*r(?=_|$|\d)/i], noHelper);
  const upperArmL = findBone(bones, [/leftarm\b|upperarm[_.\s-]*l(?=_|$|\d)|upper[_.\s-]*arm[_.\s-]*l|l[_.\s-]*upperarm|arm[_.\s-]*l\b|left[_.\s-]*upper[_.\s-]*arm/i], noHelper);
  const upperArmR = findBone(bones, [/rightarm\b|upperarm[_.\s-]*r(?=_|$|\d)|upper[_.\s-]*arm[_.\s-]*r|r[_.\s-]*upperarm|arm[_.\s-]*r\b|right[_.\s-]*upper[_.\s-]*arm/i], noHelper);
  const lowerArmL = findBone(bones, [/leftforearm|forearm[_.\s-]*l(?=_|$|\d)|lowerarm[_.\s-]*l(?=_|$|\d)|elbow[_.\s-]*l(?=_|$|\d)|l[_.\s-]*forearm|left[_.\s-]*lower[_.\s-]*arm/i], noHelper);
  const lowerArmR = findBone(bones, [/rightforearm|forearm[_.\s-]*r(?=_|$|\d)|lowerarm[_.\s-]*r(?=_|$|\d)|elbow[_.\s-]*r(?=_|$|\d)|r[_.\s-]*forearm|right[_.\s-]*lower[_.\s-]*arm/i], noHelper);

  if (!thighL && !thighR && !upperArmL && !upperArmR && !spine && !pelvis) {
    return null;
  }

  return captureCMSSkeletonBinding(
    root,
    {
      pelvis,
      spine,
      chest,
      neck,
      head,
      thighL,
      thighR,
      kneeL,
      kneeR,
      ankleL,
      ankleR,
      shoulderL,
      shoulderR,
      upperArmL,
      upperArmR,
      lowerArmL,
      lowerArmR,
    },
    false
  );
}

function computeVisibleBounds(obj: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.visible) {
      box.expandByObject(mesh);
    }
  });
  return box;
}

/**
 * Instantiates a normalized, grounded, CMS-rigged clone of any uploaded 3D character model.
 * Guarantees feet touch y = 0, facing +Z, scaled to real-world height, and driven by ONE Unified CMS.
 */
export async function createCharacterInstance(id: UploadedCharacterModelId): Promise<CharacterInstance> {
  const meta = getMeta(id);
  const gltf = await loadCharacterTemplate(id);

  const root = new THREE.Group();
  root.name = `Character_${id}`;

  const clone = SkeletonUtils.clone(gltf.scene);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, meta.facingOffsetY, 0);
  clone.scale.set(1, 1, 1);

  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (
        id === 'luffy_wano' &&
        (WANO_HIDDEN_MESH_RX.test(mesh.name) ||
          (mesh.parent && WANO_HIDDEN_MESH_RX.test(mesh.parent.name)))
      ) {
        mesh.visible = false;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });

  root.add(clone);
  root.updateMatrixWorld(true);

  const box = computeVisibleBounds(clone);
  const size = new THREE.Vector3();
  box.getSize(size);

  if (size.y > 0.001 && Number.isFinite(size.y)) {
    const scale = meta.targetHeight / size.y;
    clone.scale.multiplyScalar(scale);
    root.updateMatrixWorld(true);

    const scaledBox = computeVisibleBounds(clone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    clone.position.x -= scaledCenter.x;
    clone.position.z -= scaledCenter.z;
    clone.position.y -= scaledBox.min.y;
  }

  root.updateMatrixWorld(true);

  // Bind ANY uploaded character directly into our single Unified Character Motion System (CMS)
  const cmsBinding = buildCMSSkeletonForModel(root, clone, id);
  const cmsController = new CharacterMotionController();

  // Optional embedded clips only used if the GLB has no humanoid skeleton at all
  let mixer: THREE.AnimationMixer | null = null;
  let idleAction: THREE.AnimationAction | null = null;
  let moveAction: THREE.AnimationAction | null = null;

  if (!cmsBinding && gltf.animations && gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(clone);
    const idleClip =
      gltf.animations.find((a) => /idle|stand|breath/i.test(a.name)) ?? gltf.animations[0];
    const moveClip =
      gltf.animations.find((a) => /run|walk|jog|sprint|move/i.test(a.name)) ??
      (gltf.animations.length > 1 ? gltf.animations[1] : null);

    if (idleClip) {
      idleAction = mixer.clipAction(idleClip);
      idleAction.play();
    }
    if (moveClip && moveClip !== idleClip) {
      moveAction = mixer.clipAction(moveClip);
    }
  }

  return {
    id,
    root,
    modelRoot: clone,
    cmsBinding,
    cmsController,
    mixer,
    idleAction,
    moveAction,
    activeClip: idleAction ? 'idle' : null,
  };
}

/**
 * Applies a precomputed Unified CMS pose directly onto an uploaded CharacterInstance.
 * Used by PlayerController so Player Classic + ALL uploaded player skins share ONE pose!
 */
export function applyPoseDirectToCharacter(instance: CharacterInstance, pose: UnifiedHumanoidPose): void {
  if (instance.cmsBinding) {
    applyUnifiedPoseToSkeleton(instance.root, instance.cmsBinding, pose);
  } else {
    // Fallback for unrigged/static mesh
    instance.root.position.set(0, pose.rootYOffset, pose.rootZOffset);
    instance.root.rotation.set(pose.rootPitch + pose.spinePitch * 0.4, 0, pose.rootRoll + pose.spineRoll);
  }
}

/**
 * Evaluates & applies the Unified CMS pose for an autonomous CharacterInstance (used by NPCs).
 */
export function applyCharacterPose(
  instance: CharacterInstance,
  input: CharacterPoseInput,
  delta: number
): void {
  const dt = Math.min(Math.max(delta, 0.001), 0.05);

  if (instance.cmsBinding) {
    const pose = instance.cmsController.update(input, dt);
    applyUnifiedPoseToSkeleton(instance.root, instance.cmsBinding, pose);
    return;
  }

  if (instance.mixer) {
    const wantMove = input.mode === 'move' && input.speedRatio > 0.08;
    if (wantMove && instance.moveAction) {
      if (instance.activeClip !== 'move') {
        instance.idleAction?.fadeOut(0.18);
        instance.moveAction.reset().fadeIn(0.18).play();
        instance.activeClip = 'move';
      }
      instance.moveAction.timeScale = THREE.MathUtils.clamp(
        0.65 + input.speedRatio * (input.isSprinting ? 1.05 : 0.65),
        0.5,
        1.8
      );
    } else if (instance.idleAction && instance.activeClip !== 'idle') {
      instance.moveAction?.fadeOut(0.2);
      instance.idleAction.reset().fadeIn(0.2).play();
      instance.activeClip = 'idle';
    }
    instance.mixer.update(dt);
    return;
  }

  const pose = instance.cmsController.update(input, dt);
  applyPoseDirectToCharacter(instance, pose);
}

/**
 * Creates a soft contact shadow disc beneath NPCs / characters so they always read grounded.
 */
export function createCharacterShadowDisc(): THREE.Mesh {
  const geo = new THREE.CircleGeometry(0.42, 16);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x05080f,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.position.y = 0.025;
  return disc;
}
