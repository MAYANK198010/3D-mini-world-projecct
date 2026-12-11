/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterSkinId } from '../types';

export type UploadedCharacterModelId = 'luffy' | 'luffy_wano' | 'maxim' | 'soldier';

export interface CharacterModelMeta {
  id: CharacterSkinId;
  name: string;
  shortName: string;
  role: string;
  accentColor: string;
}

export const CHARACTER_ROSTER: CharacterModelMeta[] = [
  {
    id: 'luffy',
    name: 'Monkey D. Luffy',
    shortName: 'Luffy',
    role: 'Rigged 3D Hero · Pirate Captain',
    accentColor: '#ef4444',
  },
  {
    id: 'luffy_wano',
    name: 'Luffy (Wano Kimono)',
    shortName: 'Wano Luffy',
    role: 'Wano Kimono · Nidai Kitetsu Katana',
    accentColor: '#f43f5e',
  },
  {
    id: 'maxim',
    name: 'Free Fire Maxim',
    shortName: 'Maxim',
    role: 'Rigged Street Racer · Paddock Crew',
    accentColor: '#f59e0b',
  },
  {
    id: 'soldier',
    name: 'Black Squad Soldier',
    shortName: 'Soldier',
    role: 'Rigged Spec-Ops Tactical Operator',
    accentColor: '#38bdf8',
  },
  {
    id: 'classic',
    name: 'V-Grand Operator',
    shortName: 'Classic',
    role: 'Articulated Tactical Rig',
    accentColor: '#10b981',
  },
];

const MODEL_FILES: Record<UploadedCharacterModelId, string> = {
  luffy: 'luffy.glb',
  luffy_wano: 'luffy_wano/scene.gltf',
  maxim: 'free_fire_maxim_character_blender_prisma_3d_free.glb',
  soldier: 'black_squad_soldier_character.glb',
};

const TARGET_HEIGHTS: Record<UploadedCharacterModelId, number> = {
  luffy: 1.82,
  luffy_wano: 1.82,
  maxim: 1.84,
  soldier: 1.88,
};

// Bone indices for auto-rigged 14-bone humanoid skeleton (Maxim & Black Squad Soldier)
const BONE_HIPS = 0;
const BONE_SPINE = 1;
const BONE_CHEST = 2;
const BONE_HEAD = 3;
const BONE_UPPER_ARM_L = 4;
const BONE_FOREARM_L = 5;
const BONE_UPPER_ARM_R = 6;
const BONE_FOREARM_R = 7;
const BONE_THIGH_L = 8;
const BONE_SHIN_L = 9;
const BONE_FOOT_L = 10;
const BONE_THIGH_R = 11;
const BONE_SHIN_R = 12;
const BONE_FOOT_R = 13;

interface CachedTemplate {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  scale: number;
  offset: THREE.Vector3;
  isAutoRigged: boolean;
}

export interface BoneRestState {
  bone: THREE.Object3D;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
}

export interface LuffyRigHandle {
  hips?: BoneRestState;
  pelvis?: BoneRestState;
  thighL?: BoneRestState;
  kneeL?: BoneRestState;
  ankleL?: BoneRestState;
  thighR?: BoneRestState;
  kneeR?: BoneRestState;
  ankleR?: BoneRestState;
  spineLower?: BoneRestState;
  spineMid?: BoneRestState;
  spineUpper?: BoneRestState;
  neckLower?: BoneRestState;
  neckUpper?: BoneRestState;
  shoulderL1?: BoneRestState;
  shoulderL2?: BoneRestState;
  elbowL?: BoneRestState;
  wristL?: BoneRestState;
  shoulderR1?: BoneRestState;
  shoulderR2?: BoneRestState;
  elbowR?: BoneRestState;
  wristR?: BoneRestState;
}

export interface AutoHumanoidRigHandle {
  hips?: BoneRestState;
  spine?: BoneRestState;
  chest?: BoneRestState;
  head?: BoneRestState;
  upperArmL?: BoneRestState;
  foreArmL?: BoneRestState;
  upperArmR?: BoneRestState;
  foreArmR?: BoneRestState;
  thighL?: BoneRestState;
  shinL?: BoneRestState;
  footL?: BoneRestState;
  thighR?: BoneRestState;
  shinR?: BoneRestState;
  footR?: BoneRestState;
}

export interface CharacterInstance {
  id: UploadedCharacterModelId;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  luffyRig?: LuffyRigHandle;
  humanoidRig?: AutoHumanoidRigHandle;
}

export type CharacterPoseMode =
  | 'idle'
  | 'move'
  | 'jump'
  | 'float'
  | 'swim'
  | 'dive'
  | 'bike'
  | 'pilot'
  | 'wave'
  | 'sit'
  | 'work';

export interface CharacterPoseParams {
  mode: CharacterPoseMode;
  time: number;
  walkCycle: number;
  speedRatio: number; // 0..1 (0 = standstill, ~0.45 = brisk walk, 1.0 = full sprint)
  isSprinting: boolean;
  slopeLean: number;
  steerAngle: number;
  landingImpact: number;
  lookYaw?: number;
  workVariant?: number; // 0 = inspect/clipboard, 1 = radio/scan, 2 = stretch/warmup
  swimPitch?: number; // Dynamic body pitch when diving / swimming underwater (radians: ~1.3 horizontal, >1.6 diving down, <0.9 surfacing)
  swimStrokePhase?: number; // Dedicated continuous swimming stroke phase
}

/**
 * Biomechanical human locomotion sample shared across ALL rigs (Luffy, Maxim, Soldier, Classic).
 * Models real human gait phases: heel strike, stance shock-absorption, toe-off push, swing knee lift,
 * pelvis vertical vault + lateral drop + axial yaw twist, opposite chest counter-rotation, and phase-lagged elbows.
 */
export interface BiomechanicalGaitSample {
  hipBobY: number;
  hipLateralX: number;
  hipYaw: number;
  hipRoll: number;
  spinePitch: number;
  chestYaw: number;
  chestRoll: number;
  headPitch: number;
  headYaw: number;
  thighL: number;   // negative = swings forward (+Z), positive = extends backward (-Z)
  thighR: number;
  kneeL: number;    // positive = bends shin backward (-Z)
  kneeR: number;
  ankleL: number;   // negative = dorsiflexion (toes up), positive = plantarflexion (push off)
  ankleR: number;
  armL: number;     // positive = swings forward (+Z), negative = swings backward (-Z)
  armR: number;
  elbowL: number;   // positive = bends forearm forward (+Z)
  elbowR: number;
}

export function computeHumanGait(
  phase: number,
  runBlend: number,
  slopeLean: number,
  strideScale = 1.0
): BiomechanicalGaitSample {
  const r = THREE.MathUtils.clamp(runBlend, 0, 1);
  const s = THREE.MathUtils.clamp(strideScale, 0, 1);

  // Leg gait curve helper: phase = 0 is mid-swing forward, phase = PI is push-off behind
  const evalLeg = (p: number) => {
    const sinP = Math.sin(p);
    const cosP = Math.cos(p);

    // Thigh pitch: forward flex (negative) slightly stronger than rear extension (positive)
    const fwdAmp = THREE.MathUtils.lerp(0.56, 1.12, r) * s;
    const backAmp = THREE.MathUtils.lerp(0.42, 0.82, r) * s;
    const thigh = sinP >= 0 ? -sinP * fwdAmp : -sinP * backAmp;

    // Realistic two-peak knee flexion:
    // Peak 1: Deep swing-phase fold right after toe-off (centered around cosP < 0, sinP transitioning - to +)
    const swingLift = Math.pow(Math.max(0, Math.sin(p + 0.72)), 1.45);
    const swingKnee = swingLift * THREE.MathUtils.lerp(0.92, 1.62, r) * s;

    // Peak 2: Subtle stance loading cushion right after heel strike
    const stanceShock = Math.pow(Math.max(0, Math.sin(p - 1.25)), 2.0) * THREE.MathUtils.lerp(0.18, 0.34, r) * s;
    const knee = Math.min(1.85, swingKnee + stanceShock + r * 0.14 * s);

    // Ankle roll: dorsiflexion approaching heel strike, plantarflexion push-off at rear
    const ankle = (-Math.sin(p - 0.35) * THREE.MathUtils.lerp(0.22, 0.36, r) + Math.max(0, -cosP) * 0.12) * s;

    return { thigh, knee, ankle };
  };

  const left = evalLeg(phase);
  const right = evalLeg(phase + Math.PI);

  // Pelvis vertical vault: double-frequency oscillation (lowest at double-support, highest at mid-stance / flight)
  const doubleWave = -Math.cos(phase * 2.0 - 0.25);
  const hipBobY = (doubleWave * THREE.MathUtils.lerp(0.032, 0.082, r) + r * 0.025) * s;

  // Subtle lateral weight shift over the planted stance foot + natural hip drop on swing side
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);
  const hipLateralX = -cosP * THREE.MathUtils.lerp(0.024, 0.015, r) * s;
  const hipRoll = sinP * THREE.MathUtils.lerp(0.055, 0.075, r) * s;

  // Pelvis rotates forward with the advancing leg; chest counter-rotates to balance angular momentum
  const hipYaw = sinP * THREE.MathUtils.lerp(0.10, 0.17, r) * s;
  const chestYaw = -sinP * THREE.MathUtils.lerp(0.15, 0.28, r) * s;
  const chestRoll = -sinP * THREE.MathUtils.lerp(0.035, 0.06, r) * s;

  // Forward dynamic torso lean (subtle while walking, athletic drive while sprinting)
  const spinePitch = (THREE.MathUtils.lerp(0.065, 0.26, r) + slopeLean * 0.72) * s;

  // Head counter-stabilization keeps eyes level and forward
  const headPitch = -spinePitch * 0.58;
  const headYaw = -chestYaw * 0.65;

  // Counter-swinging arms (left arm swings forward when right leg swings forward, i.e., -sin(phase))
  const armFwd = THREE.MathUtils.lerp(0.46, 0.96, r) * s;
  const armBack = THREE.MathUtils.lerp(0.36, 0.86, r) * s;
  const armL = (-sinP >= 0 ? -sinP * armFwd : -sinP * armBack);
  const armR = (sinP >= 0 ? sinP * armFwd : sinP * armBack);

  // Natural phase-lagged elbow flexion (bends deeper on forward drive, relaxes on backswing; ~90° base during run)
  const elbowBase = THREE.MathUtils.lerp(0.24, 1.18, r) * s;
  const elbowSwingAmp = THREE.MathUtils.lerp(0.38, 0.42, r) * s;
  const elbowL = elbowBase + Math.max(0, Math.sin(phase + Math.PI - 0.35)) * elbowSwingAmp;
  const elbowR = elbowBase + Math.max(0, Math.sin(phase - 0.35)) * elbowSwingAmp;

  return {
    hipBobY,
    hipLateralX,
    hipYaw,
    hipRoll,
    spinePitch,
    chestYaw,
    chestRoll,
    headPitch,
    headYaw,
    thighL: left.thigh,
    thighR: right.thigh,
    kneeL: left.knee,
    kneeR: right.knee,
    ankleL: left.ankle,
    ankleR: right.ankle,
    armL,
    armR,
    elbowL,
    elbowR,
  };
}

const templateCache = new Map<UploadedCharacterModelId, Promise<CachedTemplate>>();
const sharedLoader = new GLTFLoader();

// Reusable math temporaries (zero per-frame GC allocations)
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Converts a static humanoid GLB (Free Fire Maxim or Black Squad Soldier) into a
 * normalized, grounded 14-bone `THREE.SkinnedMesh` character so legs, knees, ankles,
 * hips, spine, chest, shoulders, elbows, and head animate smoothly for realistic walking,
 * running, sitting, working, and riding!
 */
function buildAutoRiggedHumanoid(
  rawScene: THREE.Object3D,
  id: 'maxim' | 'soldier' | 'luffy_wano',
  targetHeight: number
): THREE.Group {
  const isWano = id === 'luffy_wano';
  const isSoldier = id === 'soldier';

  // For XPS-exported Wano Luffy, hide optional alternate meshes prefixed with "_-" (sad face, mad eyes, hawk rifle, broken teeth)
  const isHiddenWanoVariant = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.name && /_-/.test(cur.name)) return true;
      cur = cur.parent;
    }
    return false;
  };

  if (isWano) {
    rawScene.traverse((obj) => {
      if (isHiddenWanoVariant(obj)) {
        obj.visible = false;
      }
    });
  }

  rawScene.updateMatrixWorld(true);

  const rawBox = new THREE.Box3();
  if (isWano) {
    rawScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !isHiddenWanoVariant(obj)) {
        rawBox.expandByObject(obj);
      }
    });
  } else {
    rawBox.setFromObject(rawScene);
  }
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());
  const safeH = Math.max(0.05, rawSize.y);
  const scale = targetHeight / safeH;

  // Normalization transform: places feet flush at y = 0, centered on X = 0, Z = 0, height = H
  const normMatrix = new THREE.Matrix4().makeTranslation(
    -rawCenter.x * scale,
    -rawBox.min.y * scale,
    -rawCenter.z * scale
  );
  const scaleMatrix = new THREE.Matrix4().makeScale(scale, scale, scale);
  normMatrix.multiply(scaleMatrix);

  const H = targetHeight;

  // Exact anatomical joint coordinates in normalized meters (Y up, +Z forward, +X character left)
  const hipY = H * (isWano ? 0.50 : 0.51);
  const spineY = H * (isWano ? 0.60 : 0.60);
  const chestY = H * (isWano ? 0.72 : 0.72);
  const headY = H * (isWano ? 0.835 : 0.855);
  const shoulderX = H * (isSoldier ? 0.122 : isWano ? 0.105 : 0.112);
  const shoulderY = H * (isSoldier ? 0.785 : isWano ? 0.775 : 0.768);
  const elbowX = H * (isSoldier ? 0.158 : isWano ? 0.152 : 0.168);
  const elbowY = H * (isSoldier ? 0.635 : isWano ? 0.625 : 0.605);
  const thighX = H * (isWano ? 0.062 : 0.068);
  const kneeY = H * (isWano ? 0.255 : 0.27);
  const ankleY = H * (isWano ? 0.055 : 0.065);

  // 1. Construct 14-Bone Humanoid Skeleton Hierarchy
  const bones: THREE.Bone[] = new Array(14);
  const makeBone = (idx: number, name: string, px: number, py: number, pz: number, parent?: THREE.Bone) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(px, py, pz);
    if (parent) parent.add(b);
    bones[idx] = b;
    return b;
  };

  const hips = makeBone(BONE_HIPS, 'Auto_Hips', 0, hipY, 0);
  const spine = makeBone(BONE_SPINE, 'Auto_Spine', 0, spineY - hipY, 0, hips);
  const chest = makeBone(BONE_CHEST, 'Auto_Chest', 0, chestY - spineY, 0, spine);
  makeBone(BONE_HEAD, 'Auto_Head', 0, headY - chestY, 0, chest);

  const upperArmL = makeBone(BONE_UPPER_ARM_L, 'Auto_UpperArm_L', shoulderX, shoulderY - chestY, 0, chest);
  makeBone(BONE_FOREARM_L, 'Auto_ForeArm_L', elbowX - shoulderX, elbowY - shoulderY, 0, upperArmL);

  const upperArmR = makeBone(BONE_UPPER_ARM_R, 'Auto_UpperArm_R', -shoulderX, shoulderY - chestY, 0, chest);
  makeBone(BONE_FOREARM_R, 'Auto_ForeArm_R', -(elbowX - shoulderX), elbowY - shoulderY, 0, upperArmR);

  const thighL = makeBone(BONE_THIGH_L, 'Auto_Thigh_L', thighX, -0.02, 0, hips);
  const shinL = makeBone(BONE_SHIN_L, 'Auto_Shin_L', 0, kneeY - (hipY - 0.02), 0, thighL);
  makeBone(BONE_FOOT_L, 'Auto_Foot_L', 0, ankleY - kneeY, 0, shinL);

  const thighR = makeBone(BONE_THIGH_R, 'Auto_Thigh_R', -thighX, -0.02, 0, hips);
  const shinR = makeBone(BONE_SHIN_R, 'Auto_Shin_R', 0, kneeY - (hipY - 0.02), 0, thighR);
  makeBone(BONE_FOOT_R, 'Auto_Foot_R', 0, ankleY - kneeY, 0, shinR);

  const riggedRoot = new THREE.Group();
  riggedRoot.name = `RiggedHumanoid_${id}`;
  riggedRoot.add(hips);
  riggedRoot.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);

  // 2. Collect all visible source meshes, bake into normalized space, lower T-pose arms cleanly, and compute smooth 4-bone skin weights!
  const sourceMeshes: THREE.Mesh[] = [];
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      if (isWano && isHiddenWanoVariant(obj)) return;
      sourceMeshes.push(obj as THREE.Mesh);
    }
  });

  const vPos = new THREE.Vector3();
  const bakeMatrix = new THREE.Matrix4();

  // T-pose lowering parameters for Soldier & Wano Luffy
  const solShoulderX = H * (isWano ? 0.095 : 0.118);
  const solShoulderY = H * (isWano ? 0.775 : 0.785);
  const solElbowX = H * (isWano ? 0.255 : 0.285);
  const solDownAngle = isWano ? 1.24 : 1.24; // ~71° down to natural arms-at-side bind pose!
  const solForwardCant = 0.08;

  for (let mIdx = 0; mIdx < sourceMeshes.length; mIdx++) {
    const srcMesh = sourceMeshes[mIdx];
    const partName = `${srcMesh.parent?.name || ''} ${srcMesh.name || ''}`;
    const bakedGeo = srcMesh.geometry.clone();
    bakeMatrix.multiplyMatrices(normMatrix, srcMesh.matrixWorld);
    bakedGeo.applyMatrix4(bakeMatrix);

    const posAttr = bakedGeo.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr) continue;

    const vertCount = posAttr.count;
    const skinIndices = new Uint16Array(vertCount * 4);
    const skinWeights = new Float32Array(vertCount * 4);

    // Semantic part classification for Wano Luffy's 24 visible submeshes
    const wanoIsArmL = isWano && /(Arm Left|Sleeve Left)/i.test(partName);
    const wanoIsArmR = isWano && /(Arm Right|Sleeve Right)/i.test(partName);
    const wanoIsHead = isWano && /(Face|Eyes|Teeth|Hair)/i.test(partName);
    const wanoIsBackHat = isWano && /StrawHat Back|HatRope/i.test(partName);
    const wanoIsKatanaOrObi = isWano && /(Katana|Kimono Wrap)/i.test(partName);
    const wanoIsLegL = isWano && /(LegL|SandalL)/i.test(partName);
    const wanoIsLegR = isWano && /(LegR|SandalR)/i.test(partName);
    const wanoIsKimonoLower = isWano && /Kimono Lower/i.test(partName);
    const wanoIsTorso = isWano && /(Kimono Torso|\.Torso)/i.test(partName);

    // Detect if this Soldier submesh holds the T-pose arms
    bakedGeo.computeBoundingBox();
    const bb = bakedGeo.boundingBox;
    const isSoldierArmMesh = isSoldier && bb !== null && (bb.max.x > H * 0.22 || bb.min.x < -H * 0.22);

    for (let i = 0; i < vertCount; i++) {
      vPos.fromBufferAttribute(posAttr, i);
      let x = vPos.x;
      let y = vPos.y;
      let z = vPos.z;

      let armMask = 0;
      let armSign = 0;
      let forearmFactor = 0;

      if (isWano) {
        if (wanoIsArmL || wanoIsArmR) {
          armSign = wanoIsArmL ? 1 : -1;
          const absX = Math.abs(x);
          armMask = smoothstep(H * 0.072, H * 0.115, absX);
          forearmFactor = smoothstep(solElbowX - H * 0.04, solElbowX + H * 0.04, absX);

          // Rotate Wano Luffy's T-pose arms + kimono sleeves cleanly down into natural arms-at-side pose
          const dx = x - armSign * solShoulderX;
          const dy = y - solShoulderY;
          const angle = -armSign * solDownAngle * armMask;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const nx = dx * cosA - dy * sinA;
          const ny = dx * sinA + dy * cosA;
          x = armSign * solShoulderX + nx;
          y = solShoulderY + ny;
          z += Math.max(0, -ny) * solForwardCant * armMask;
          posAttr.setXYZ(i, x, y, z);
        }
      } else if (isSoldier) {
        // Identify arm vertices cleanly BEFORE lowering from T-pose!
        if (isSoldierArmMesh && Math.abs(x) > H * 0.105 && y > H * 0.68) {
          armSign = Math.sign(x);
          const absX = Math.abs(x);
          armMask = smoothstep(H * 0.105, H * 0.165, absX) * smoothstep(H * 0.68, H * 0.74, y);
          forearmFactor = smoothstep(solElbowX - H * 0.04, solElbowX + H * 0.04, absX);

          // Rotate T-pose arm vertex smoothly downward into natural arms-at-sides bind pose!
          const dx = x - armSign * solShoulderX;
          const dy = y - solShoulderY;
          const angle = -armSign * solDownAngle * armMask;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const nx = dx * cosA - dy * sinA;
          const ny = dx * sinA + dy * cosA;
          x = armSign * solShoulderX + nx;
          y = solShoulderY + ny;
          z += Math.max(0, -ny) * solForwardCant * armMask;
          posAttr.setXYZ(i, x, y, z);
        }
      } else {
        // Free Fire Maxim: arms hang naturally along sides from y = 0.40*H..0.80*H outside torso width!
        // Measure dynamic torso half-width envelope across height so pockets/jacket stay on spine while arms detach cleanly
        const relY = y / H;
        if (relY > 0.39 && relY < 0.82) {
          const torsoHalfW = relY > 0.70 ? H * 0.095 : relY > 0.56 ? H * 0.088 : H * 0.108;
          const absX = Math.abs(x);
          if (absX > torsoHalfW) {
            armSign = Math.sign(x);
            armMask =
              smoothstep(torsoHalfW, torsoHalfW + H * 0.038, absX) *
              smoothstep(0.39, 0.43, relY) *
              (1 - smoothstep(0.78, 0.83, relY));
            forearmFactor = 1.0 - smoothstep(elbowY - H * 0.045, elbowY + H * 0.045, y);
          }
        }
      }

      // Compute clean normalized weights (up to 4 bone influences per vertex)
      const weights = new Float32Array(14);

      if (isWano && (wanoIsHead || wanoIsBackHat || wanoIsKatanaOrObi || wanoIsLegL || wanoIsLegR || wanoIsKimonoLower || wanoIsTorso)) {
        if (wanoIsHead) {
          weights[BONE_HEAD] = 1.0;
        } else if (wanoIsBackHat) {
          weights[BONE_CHEST] = 1.0;
        } else if (wanoIsKatanaOrObi) {
          // Keep Nidai Kitetsu Katana & Obi sash rigid at waist without rubber bending
          weights[BONE_HIPS] = 0.75;
          weights[BONE_SPINE] = 0.25;
        } else if (wanoIsLegL || wanoIsLegR) {
          const belowKnee = 1.0 - smoothstep(kneeY - H * 0.04, kneeY + H * 0.04, y);
          const belowAnkle = 1.0 - smoothstep(ankleY - H * 0.025, ankleY + H * 0.025, y);
          const tW = 1.0 - belowKnee;
          const sW = belowKnee * (1.0 - belowAnkle);
          const fW = belowKnee * belowAnkle;
          if (wanoIsLegL) {
            weights[BONE_THIGH_L] = tW;
            weights[BONE_SHIN_L] = sW;
            weights[BONE_FOOT_L] = fW;
          } else {
            weights[BONE_THIGH_R] = tW;
            weights[BONE_SHIN_R] = sW;
            weights[BONE_FOOT_R] = fW;
          }
        } else if (wanoIsKimonoLower) {
          // Kimono skirt flows smoothly from hips waist down over thighs
          const hipShare = smoothstep(H * 0.22, H * 0.54, y);
          const thighShare = (1.0 - hipShare) * 0.82;
          const leftShare = smoothstep(-H * 0.04, H * 0.04, x);
          weights[BONE_HIPS] = hipShare + (1.0 - hipShare) * 0.18;
          weights[BONE_THIGH_L] = thighShare * leftShare;
          weights[BONE_THIGH_R] = thighShare * (1.0 - leftShare);
        } else if (wanoIsTorso) {
          const wChest = smoothstep(spineY - H * 0.03, chestY + H * 0.03, y);
          const wHead = smoothstep(headY - H * 0.02, headY + H * 0.03, y);
          weights[BONE_SPINE] = 1.0 - wChest;
          weights[BONE_CHEST] = wChest * (1.0 - wHead);
          weights[BONE_HEAD] = wChest * wHead;
        }
      } else {
        if (armMask > 0.001) {
          const upIdx = armSign > 0 ? BONE_UPPER_ARM_L : BONE_UPPER_ARM_R;
          const foreIdx = armSign > 0 ? BONE_FOREARM_L : BONE_FOREARM_R;
          weights[upIdx] += armMask * (1.0 - forearmFactor);
          weights[foreIdx] += armMask * forearmFactor;
        }

        const bodyMask = 1.0 - armMask;
        if (bodyMask > 0.001) {
          if (y < hipY + H * 0.04) {
            // Lower body: Pelvis -> Thigh -> Shin -> Foot with smoothstep hip/knee/ankle blends
            const pelvisBlend = smoothstep(hipY - H * 0.06, hipY + H * 0.035, y);
            const legMask = bodyMask * (1.0 - pelvisBlend);
            weights[BONE_HIPS] += bodyMask * pelvisBlend;

            // Smooth left/right leg split (clean around x = 0 so inner thighs never tear!)
            const leftShare = smoothstep(-H * 0.014, H * 0.014, x);
            const rightShare = 1.0 - leftShare;

            const belowKnee = 1.0 - smoothstep(kneeY - H * 0.042, kneeY + H * 0.042, y);
            const belowAnkle = 1.0 - smoothstep(ankleY - H * 0.025, ankleY + H * 0.025, y);

            const thighW = 1.0 - belowKnee;
            const shinW = belowKnee * (1.0 - belowAnkle);
            const footW = belowKnee * belowAnkle;

            if (leftShare > 0.001) {
              weights[BONE_THIGH_L] += legMask * leftShare * thighW;
              weights[BONE_SHIN_L] += legMask * leftShare * shinW;
              weights[BONE_FOOT_L] += legMask * leftShare * footW;
            }
            if (rightShare > 0.001) {
              weights[BONE_THIGH_R] += legMask * rightShare * thighW;
              weights[BONE_SHIN_R] += legMask * rightShare * shinW;
              weights[BONE_FOOT_R] += legMask * rightShare * footW;
            }
          } else {
            // Upper body: Hips -> Spine -> Chest -> Head smooth vertical gradient
            const wSpine = smoothstep(hipY - H * 0.02, spineY + H * 0.03, y);
            const wChest = smoothstep(spineY, chestY + H * 0.04, y);
            const wHead = smoothstep(headY - H * 0.035, headY + H * 0.03, y);

            const hipsPart = 1.0 - wSpine;
            const spinePart = wSpine * (1.0 - wChest);
            const chestPart = wChest * (1.0 - wHead);
            const headPart = wChest * wHead;

            weights[BONE_HIPS] += bodyMask * hipsPart;
            weights[BONE_SPINE] += bodyMask * spinePart;
            weights[BONE_CHEST] += bodyMask * chestPart;
            weights[BONE_HEAD] += bodyMask * headPart;
          }
        }
      }

      // Pick top 4 bone weights and normalize sum to 1.0
      const topIdx = [0, 0, 0, 0];
      const topW = [0, 0, 0, 0];
      for (let b = 0; b < 14; b++) {
        const w = weights[b];
        if (w <= 0.0001) continue;
        // Find smallest slot
        let minSlot = 0;
        for (let k = 1; k < 4; k++) {
          if (topW[k] < topW[minSlot]) minSlot = k;
        }
        if (w > topW[minSlot]) {
          topW[minSlot] = w;
          topIdx[minSlot] = b;
        }
      }

      let sum = topW[0] + topW[1] + topW[2] + topW[3];
      if (sum <= 0.0001) {
        topIdx[0] = BONE_HIPS;
        topW[0] = 1.0;
        sum = 1.0;
      }
      const invSum = 1.0 / sum;
      const base4 = i * 4;
      for (let k = 0; k < 4; k++) {
        skinIndices[base4 + k] = topIdx[k];
        skinWeights[base4 + k] = topW[k] * invSum;
      }
    }

    posAttr.needsUpdate = true;
    bakedGeo.computeVertexNormals();
    bakedGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    bakedGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    bakedGeo.computeBoundingBox();
    bakedGeo.computeBoundingSphere();

    // Clone material safely so skinning shaders compile cleanly without mutating source
    const mat = Array.isArray(srcMesh.material)
      ? srcMesh.material.map((m) => m.clone())
      : srcMesh.material.clone();
    if (isWano && /(Kimono|Sleeve|Hat)/i.test(partName)) {
      const mats = Array.isArray(mat) ? mat : [mat];
      mats.forEach((m) => {
        m.side = THREE.DoubleSide;
      });
    }

    const skinnedMesh = new THREE.SkinnedMesh(bakedGeo, mat);
    skinnedMesh.name = `${srcMesh.name || 'Part'}_Skinned`;
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;
    skinnedMesh.frustumCulled = false;
    skinnedMesh.bind(skeleton);
    riggedRoot.add(skinnedMesh);
  }

  return riggedRoot;
}

function configureMaterialsAndShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((mat) => {
      if (!mat) return;
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        mat.envMapIntensity = 0.78;
        if (mat.roughness < 0.25 && mat.metalness < 0.2) {
          mat.roughness = 0.55;
        }
        mat.needsUpdate = true;
      }
    });
  });
}

export function loadCharacterTemplate(id: UploadedCharacterModelId): Promise<CachedTemplate> {
  const existing = templateCache.get(id);
  if (existing) return existing;

  const url = new URL(`./assets/models/${MODEL_FILES[id]}`, window.location.href).href;

  const promise = new Promise<CachedTemplate>((resolve, reject) => {
    sharedLoader.load(
      url,
      (gltf) => {
        if (id === 'maxim' || id === 'soldier' || id === 'luffy_wano') {
          // Convert static humanoid GLB/GLTF into a full 14-bone SkinnedMesh rig!
          const rigged = buildAutoRiggedHumanoid(gltf.scene, id, TARGET_HEIGHTS[id]);
          configureMaterialsAndShadows(rigged);
          resolve({
            scene: rigged,
            animations: [],
            scale: 1,
            offset: new THREE.Vector3(0, 0, 0),
            isAutoRigged: true,
          });
          return;
        }

        // Luffy already ships with an authentic 452-bone Blender rig + blink animation
        const sceneRoot = gltf.scene;
        configureMaterialsAndShadows(sceneRoot);
        sceneRoot.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(sceneRoot);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const targetH = TARGET_HEIGHTS[id];
        const safeH = Math.max(0.05, size.y);
        const scale = targetH / safeH;
        const offset = new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale);

        resolve({
          scene: sceneRoot,
          animations: gltf.animations ?? [],
          scale,
          offset,
          isAutoRigged: false,
        });
      },
      undefined,
      (err) => {
        console.warn(`[CharacterAssets] Failed to load ${id} (${url}):`, err);
        templateCache.delete(id);
        reject(err);
      }
    );
  });

  templateCache.set(id, promise);
  return promise;
}

function captureLuffyRig(modelRoot: THREE.Object3D): LuffyRigHandle {
  // Ensure all bind-pose world matrices are up to date BEFORE re-attaching Blender IK limbs
  modelRoot.updateMatrixWorld(true);

  const boneMap = new Map<string, THREE.Object3D>();
  modelRoot.traverse((obj) => {
    if (obj.name) boneMap.set(obj.name, obj);
  });

  const findObj = (pattern: RegExp): THREE.Object3D | undefined => {
    for (const [name, obj] of boneMap) {
      if (pattern.test(name)) return obj;
    }
    return undefined;
  };

  // CRITICAL FIX FOR LUFFY'S BLENDER IK RIG:
  // In luffy.glb, both hands (arm.ctrl.l/r -> wrist -> fingers) were parented to shoulder1 instead of elbow,
  // and both feet/sandals (ankle.L/R.004 -> ankle -> toes) were parented to root ground instead of knee!
  // Re-parenting them via .attach() preserves their EXACT bind-pose world transform (zero distortion)
  // while locking hands to forearms and feet/sandals to shins through every motion!
  const elbowLObj = findObj(/elbow\.L_\d+$/i) ?? findObj(/elbow\.L/i);
  const elbowRObj = findObj(/elbow\.R_\d+$/i) ?? findObj(/elbow\.R/i);
  const armCtrlL = findObj(/arm\.ctrl\.l/i);
  const armCtrlR = findObj(/arm\.ctrl\.r/i);
  if (elbowLObj && armCtrlL && armCtrlL.parent !== elbowLObj) {
    elbowLObj.attach(armCtrlL);
  }
  if (elbowRObj && armCtrlR && armCtrlR.parent !== elbowRObj) {
    elbowRObj.attach(armCtrlR);
  }

  const kneeLObj = findObj(/knee\.L_\d+$/i) ?? findObj(/knee\.L/i);
  const kneeRObj = findObj(/knee\.R_\d+$/i) ?? findObj(/knee\.R/i);
  const ankleRootL = findObj(/ankle\.L\.004/i);
  const ankleRootR = findObj(/ankle\.R\.004/i);
  if (kneeLObj && ankleRootL && ankleRootL.parent !== kneeLObj) {
    kneeLObj.attach(ankleRootL);
  }
  if (kneeRObj && ankleRootR && ankleRootR.parent !== kneeRObj) {
    kneeRObj.attach(ankleRootR);
  }

  modelRoot.updateMatrixWorld(true);

  const find = (pattern: RegExp): BoneRestState | undefined => {
    const obj = findObj(pattern);
    if (!obj) return undefined;
    return { bone: obj, restQuat: obj.quaternion.clone(), restPos: obj.position.clone() };
  };

  return {
    hips: find(/root.*hips/i),
    pelvis: find(/^pelvis/i),
    thighL: find(/thigh\.L_\d+$/i) ?? find(/thigh\.L/i),
    kneeL: find(/knee\.L_\d+$/i) ?? find(/knee\.L/i),
    ankleL: find(/ankle\.L_\d+$/i),
    thighR: find(/thigh\.R_\d+$/i) ?? find(/thigh\.R/i),
    kneeR: find(/knee\.R_\d+$/i) ?? find(/knee\.R/i),
    ankleR: find(/ankle\.R_\d+$/i),
    spineLower: find(/spine.*lower/i),
    spineMid: find(/spine.*middle/i),
    spineUpper: find(/spine.*upper/i),
    neckLower: find(/neck.*lower_\d+$/i),
    neckUpper: find(/neck.*upper_\d+$/i),
    shoulderL1: find(/shoulder 1\.L/i) ?? find(/shoulder.*1\.L/i),
    shoulderL2: find(/shoulder 2\.L/i) ?? find(/shoulder.*2\.L/i),
    elbowL: find(/elbow\.L_\d+$/i) ?? find(/elbow\.L/i),
    wristL: find(/wrist\.L_\d+$/i) ?? find(/wrist\.L/i),
    shoulderR1: find(/shoulder 1\.R/i) ?? find(/shoulder.*1\.R/i),
    shoulderR2: find(/shoulder 2\.R/i) ?? find(/shoulder.*2\.R/i),
    elbowR: find(/elbow\.R_\d+$/i) ?? find(/elbow\.R/i),
    wristR: find(/wrist\.R_\d+$/i) ?? find(/wrist\.R/i),
  };
}

function captureAutoHumanoidRig(modelRoot: THREE.Object3D): AutoHumanoidRigHandle {
  const find = (name: string): BoneRestState | undefined => {
    const obj = modelRoot.getObjectByName(name);
    if (!obj) return undefined;
    return { bone: obj, restQuat: obj.quaternion.clone(), restPos: obj.position.clone() };
  };

  return {
    hips: find('Auto_Hips'),
    spine: find('Auto_Spine'),
    chest: find('Auto_Chest'),
    head: find('Auto_Head'),
    upperArmL: find('Auto_UpperArm_L'),
    foreArmL: find('Auto_ForeArm_L'),
    upperArmR: find('Auto_UpperArm_R'),
    foreArmR: find('Auto_ForeArm_R'),
    thighL: find('Auto_Thigh_L'),
    shinL: find('Auto_Shin_L'),
    footL: find('Auto_Foot_L'),
    thighR: find('Auto_Thigh_R'),
    shinR: find('Auto_Shin_R'),
    footR: find('Auto_Foot_R'),
  };
}

export async function createCharacterInstance(id: UploadedCharacterModelId): Promise<CharacterInstance> {
  const tpl = await loadCharacterTemplate(id);
  const cloned = SkeletonUtils.clone(tpl.scene);
  configureMaterialsAndShadows(cloned);

  cloned.scale.setScalar(tpl.scale);
  cloned.position.copy(tpl.offset);

  const root = new THREE.Group();
  root.name = `Character_${id}`;
  root.add(cloned);

  const instance: CharacterInstance = {
    id,
    root,
    modelRoot: cloned,
  };

  if (id === 'luffy') {
    instance.luffyRig = captureLuffyRig(cloned);
    if (tpl.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(cloned);
      const blinkClip = tpl.animations.find((c) => /blink/i.test(c.name)) ?? tpl.animations[0];
      if (blinkClip) {
        const action = mixer.clipAction(blinkClip);
        action.loop = THREE.LoopRepeat;
        action.timeScale = 0.55;
        action.play();
      }
      instance.mixer = mixer;
    }
  } else if (tpl.isAutoRigged) {
    instance.humanoidRig = captureAutoHumanoidRig(cloned);
  }

  // Immediately apply relaxed idle stance so no character ever appears frozen in bind pose
  applyCharacterPose(instance, {
    mode: 'idle',
    time: 0,
    walkCycle: 0,
    speedRatio: 0,
    isSprinting: false,
    slopeLean: 0,
    steerAngle: 0,
    landingImpact: 0,
  });

  return instance;
}

function setBoneRotX(state: BoneRestState | undefined, angle: number): void {
  if (!state) return;
  _qA.setFromAxisAngle(_axisX, angle);
  state.bone.quaternion.copy(state.restQuat).multiply(_qA);
}

function setBoneRotEuler(state: BoneRestState | undefined, rx: number, ry: number, rz: number): void {
  if (!state) return;
  _eulerTmp.set(rx, ry, rz, 'YXZ');
  _qA.setFromEuler(_eulerTmp);
  state.bone.quaternion.copy(state.restQuat).multiply(_qA);
}

function setLuffyShoulder(
  state: BoneRestState | undefined,
  isLeft: boolean,
  lowerAngle: number,
  forwardSwing: number,
  inwardAngle = 0
): void {
  if (!state) return;
  const swingSigned = isLeft ? -forwardSwing : forwardSwing;
  const inwardSigned = isLeft ? -inwardAngle : inwardAngle;
  _qA.setFromAxisAngle(_axisY, swingSigned);
  _qB.setFromAxisAngle(_axisZ, inwardSigned);
  _qC.setFromAxisAngle(_axisX, -lowerAngle);
  state.bone.quaternion.copy(state.restQuat).multiply(_qA).multiply(_qB).multiply(_qC);
}

function setLuffyElbow(state: BoneRestState | undefined, isLeft: boolean, bendAngle: number): void {
  if (!state) return;
  const signed = isLeft ? -bendAngle : bendAngle;
  _qA.setFromAxisAngle(_axisZ, signed);
  state.bone.quaternion.copy(state.restQuat).multiply(_qA);
}

/**
 * Applies smooth, anatomically realistic skeletal animation to ALL uploaded 3D characters:
 * - Monkey D. Luffy (452-bone Blender skeleton + eye blink mixer)
 * - Free Fire Maxim (14-bone auto-rigged humanoid skeleton)
 * - Black Squad Soldier (14-bone auto-rigged humanoid skeleton)
 */
export function applyCharacterPose(instance: CharacterInstance, p: CharacterPoseParams, delta = 0): void {
  if (instance.mixer && delta > 0) {
    instance.mixer.update(delta);
  }

  const breath = Math.sin(p.time * 2.15) * 0.022;
  const lookYaw = THREE.MathUtils.clamp(p.lookYaw ?? 0, -0.72, 0.72);
  const runBlend = p.isSprinting
    ? THREE.MathUtils.clamp((p.speedRatio - 0.35) / 0.65, 0.55, 1.0)
    : THREE.MathUtils.clamp((p.speedRatio - 0.55) / 0.45, 0, 0.35);

  // =========================================================================
  // A. MONKEY D. LUFFY (Native 452-Bone Skeleton)
  // =========================================================================
  if (instance.id === 'luffy' && instance.luffyRig) {
    const rig = instance.luffyRig;
    instance.root.position.set(0, 0, 0);
    instance.root.rotation.set(0, 0, 0);

    if (p.mode === 'sit') {
      // Relaxed seated pose on benches, pier seats & loungers
      const legShift = Math.sin(p.time * 0.55) * 0.04;
      instance.root.position.set(0, -0.44, 0.08);
      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotEuler(rig.spineLower, -0.05, 0, 0);
      setBoneRotEuler(rig.spineMid, -0.03 + breath * 0.7, 0, 0);
      setBoneRotEuler(rig.spineUpper, 0.02 + breath, 0, 0);
      setBoneRotEuler(rig.neckLower, 0.04, lookYaw * 0.7 + Math.sin(p.time * 0.65) * 0.14, 0);
      setBoneRotX(rig.neckUpper, 0);

      // Thighs forward ~86°, knees bent ~88° down to ground
      setBoneRotEuler(rig.thighL, -1.48, 0, 0.11 + legShift);
      setBoneRotEuler(rig.thighR, -1.48, 0, -0.11 - legShift * 0.5);
      setBoneRotX(rig.kneeL, 1.46);
      setBoneRotX(rig.kneeR, 1.46);

      // Hands resting naturally on thighs / knees
      setLuffyShoulder(rig.shoulderL2, true, 1.16, 0.44, 0.12);
      setLuffyShoulder(rig.shoulderR2, false, 1.16, 0.44, 0.12);
      setLuffyElbow(rig.elbowL, true, 0.62);
      setLuffyElbow(rig.elbowR, false, 0.62);
      return;
    }

    if (p.mode === 'work') {
      const workOsc = Math.sin(p.time * 3.1);
      const workSub = Math.sin(p.time * 1.45);
      const variant = p.workVariant ?? 0;

      setBoneRotEuler(rig.pelvis, 0, workSub * 0.06, 0);
      setBoneRotEuler(rig.spineLower, 0.07, 0, 0);
      setBoneRotEuler(rig.spineMid, 0.06 + breath, workSub * 0.08, 0);
      setBoneRotEuler(rig.spineUpper, 0.05 + breath, 0, 0);
      setBoneRotEuler(rig.neckLower, 0.10, lookYaw * 0.5 + workSub * 0.28, 0);
      setBoneRotX(rig.neckUpper, 0.04);

      setBoneRotEuler(rig.thighL, -0.06, 0, 0.06);
      setBoneRotEuler(rig.thighR, 0.05, 0, -0.06);
      setBoneRotX(rig.kneeL, 0.10);
      setBoneRotX(rig.kneeR, 0.08);

      if (variant === 1) {
        // Scanning horizon / shading eyes like a ship lookout
        setLuffyShoulder(rig.shoulderL2, true, 1.24, 0.08, 0.06);
        setLuffyElbow(rig.elbowL, true, 0.26);
        setLuffyShoulder(rig.shoulderR2, false, 0.25, 0.92, 0.24);
        setLuffyElbow(rig.elbowR, false, 1.35 + workOsc * 0.08);
      } else {
        // Hands-on inspection / active gesture work
        setLuffyShoulder(rig.shoulderL2, true, 1.05, 0.56 + workOsc * 0.14, 0.22);
        setLuffyElbow(rig.elbowL, true, 0.92 + workOsc * 0.18);
        setLuffyShoulder(rig.shoulderR2, false, 1.05, 0.52 - workOsc * 0.16, 0.22);
        setLuffyElbow(rig.elbowR, false, 0.88 - workOsc * 0.18);
      }
      return;
    }

    if (p.mode === 'bike') {
      const tuck = THREE.MathUtils.lerp(0.56, 0.68, p.speedRatio);
      instance.root.position.set(0, 0.04, 0.02);

      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotX(rig.spineLower, tuck * 0.42);
      setBoneRotX(rig.spineMid, tuck * 0.34);
      setBoneRotX(rig.spineUpper, tuck * 0.26);
      setBoneRotEuler(rig.neckLower, -tuck * 0.48, lookYaw * 0.4 + p.steerAngle * 0.35, 0);
      setBoneRotX(rig.neckUpper, -tuck * 0.34);

      setBoneRotEuler(rig.thighL, -0.92, 0, 0.22);
      setBoneRotEuler(rig.thighR, -0.92, 0, -0.22);
      setBoneRotX(rig.kneeL, 1.32);
      setBoneRotX(rig.kneeR, 1.32);

      const steerShift = THREE.MathUtils.clamp(p.steerAngle * 0.42, -0.24, 0.24);
      setLuffyShoulder(rig.shoulderL2, true, 0.92, 0.86 - steerShift, 0.22);
      setLuffyShoulder(rig.shoulderR2, false, 0.92, 0.86 + steerShift, 0.22);
      setLuffyElbow(rig.elbowL, true, 0.46 + steerShift * 0.4);
      setLuffyElbow(rig.elbowR, false, 0.46 - steerShift * 0.4);
      return;
    }

    if (p.mode === 'pilot') {
      instance.root.position.set(0, -0.18, 0);
      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotX(rig.spineLower, 0.08);
      setBoneRotX(rig.spineMid, 0.06);
      setBoneRotX(rig.spineUpper, 0.04 + breath);
      setBoneRotEuler(rig.neckLower, -0.05, lookYaw * 0.5, 0);
      setBoneRotX(rig.neckUpper, 0);

      setBoneRotEuler(rig.thighL, -1.22, 0, 0.14);
      setBoneRotEuler(rig.thighR, -1.22, 0, -0.14);
      setBoneRotX(rig.kneeL, 1.18);
      setBoneRotX(rig.kneeR, 1.18);

      setLuffyShoulder(rig.shoulderL2, true, 1.02, 0.72, 0.18);
      setLuffyShoulder(rig.shoulderR2, false, 1.02, 0.72, 0.18);
      setLuffyElbow(rig.elbowL, true, 0.65);
      setLuffyElbow(rig.elbowR, false, 0.65);
      return;
    }

    if (p.mode === 'float') {
      // Relaxed buoyant floating & water treading on the sea surface
      const tread = p.time * 2.55;
      const scull = Math.sin(tread);
      const kick = Math.sin(tread * 1.15);
      const bob = Math.sin(p.time * 1.9) * 0.06;

      instance.root.position.set(0, 0.08 + bob, 0);
      instance.root.rotation.set(-0.14 + Math.sin(p.time * 1.4) * 0.04, 0, Math.sin(tread * 0.5) * 0.04);

      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotEuler(rig.spineLower, -0.05, 0, 0);
      setBoneRotEuler(rig.spineMid, -0.04 + breath, 0, 0);
      setBoneRotEuler(rig.spineUpper, -0.02 + breath, 0, 0);
      setBoneRotEuler(rig.neckLower, 0.14, lookYaw * 0.65 + Math.sin(p.time * 0.8) * 0.12, 0);
      setBoneRotX(rig.neckUpper, 0.08);

      // Gentle rhythmic scissor tread legs underwater
      setBoneRotEuler(rig.thighL, -0.34 + kick * 0.28, 0, 0.08);
      setBoneRotEuler(rig.thighR, -0.34 - kick * 0.28, 0, -0.08);
      setBoneRotX(rig.kneeL, 0.56 + Math.max(0, -kick) * 0.34);
      setBoneRotX(rig.kneeR, 0.56 + Math.max(0, kick) * 0.34);
      setBoneRotX(rig.ankleL, 0.38 + kick * 0.14);
      setBoneRotX(rig.ankleR, 0.38 - kick * 0.14);

      // Sculling hands out to sides keeping head buoyantly above waves
      setLuffyShoulder(rig.shoulderL2, true, 0.42 + scull * 0.16, 0.42 + Math.cos(tread) * 0.22, 0.08);
      setLuffyShoulder(rig.shoulderR2, false, 0.42 - scull * 0.16, 0.42 - Math.cos(tread) * 0.22, 0.08);
      setLuffyElbow(rig.elbowL, true, 0.62 + scull * 0.14);
      setLuffyElbow(rig.elbowR, false, 0.62 - scull * 0.14);
      return;
    }

    if (p.mode === 'swim') {
      // Realistic Prone Freestyle / Front-Crawl Swimming across the Sea Surface
      const phase = p.swimStrokePhase ?? p.walkCycle * 0.95;
      const sL = Math.sin(phase);
      const cL = Math.cos(phase);
      const sR = Math.sin(phase + Math.PI);
      const cR = Math.cos(phase + Math.PI);
      const kick = Math.sin(phase * 2.0);
      const bodyRoll = sL * 0.20;

      instance.root.position.set(0, 1.05, 0.12);
      instance.root.rotation.set(p.swimPitch ?? 1.32, 0, bodyRoll);

      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotEuler(rig.spineLower, -0.08, -bodyRoll * 0.35, 0);
      setBoneRotEuler(rig.spineMid, -0.10, -bodyRoll * 0.45, 0);
      setBoneRotEuler(rig.spineUpper, -0.08, -bodyRoll * 0.35, 0);
      // Lift chin forward above the wave line to breathe smoothly
      setBoneRotEuler(rig.neckLower, -0.68, lookYaw * 0.35 + bodyRoll * 0.5, 0);
      setBoneRotX(rig.neckUpper, -0.38);

      // Rapid rhythmic freestyle flutter kicks with pointed toes
      const kickAmp = THREE.MathUtils.lerp(0.28, 0.44, runBlend);
      setBoneRotEuler(rig.thighL, 0.08 + kick * kickAmp, 0, 0.05);
      setBoneRotEuler(rig.thighR, 0.08 - kick * kickAmp, 0, -0.05);
      setBoneRotX(rig.kneeL, 0.22 + Math.max(0, kick) * 0.38);
      setBoneRotX(rig.kneeR, 0.22 + Math.max(0, -kick) * 0.38);
      setBoneRotX(rig.ankleL, 0.58 + kick * 0.16);
      setBoneRotX(rig.ankleR, 0.58 - kick * 0.16);

      // Alternating 360° freestyle strokes: reach forward overhead (c>0) -> catch & pull under torso -> recover out of water!
      const swingL = 1.05 + cL * 1.45;
      const swingR = 1.05 + cR * 1.45;
      const lowerL = 1.12 - Math.max(0, sL) * 0.42; // Lifts clear out of water on recovery phase
      const lowerR = 1.12 - Math.max(0, sR) * 0.42;
      const elbowBendL = 0.28 + Math.max(0, sL) * 0.95 + Math.max(0, -cL) * 0.35;
      const elbowBendR = 0.28 + Math.max(0, sR) * 0.95 + Math.max(0, -cR) * 0.35;

      setLuffyShoulder(rig.shoulderL2, true, lowerL, swingL, 0.10);
      setLuffyShoulder(rig.shoulderR2, false, lowerR, swingR, 0.10);
      setLuffyElbow(rig.elbowL, true, elbowBendL);
      setLuffyElbow(rig.elbowR, false, elbowBendR);
      return;
    }

    if (p.mode === 'dive') {
      // Underwater Diving, Breaststroke Swim & Underwater Hovering
      const phase = p.swimStrokePhase ?? p.time * 3.0;
      const moving = p.speedRatio > 0.12;
      const pitch = p.swimPitch ?? 1.48;
      const glide = Math.sin(phase);
      const cosG = Math.cos(phase);

      if (!moving) {
        // Weightless underwater floating / hovering tread
        const hover = Math.sin(p.time * 2.0);
        instance.root.position.set(0, 0.22 + hover * 0.08, 0);
        instance.root.rotation.set(0.28 + Math.sin(p.time * 1.3) * 0.05, 0, Math.sin(p.time * 1.1) * 0.04);
        setBoneRotEuler(rig.pelvis, 0, 0, 0);
        setBoneRotX(rig.spineLower, 0.05);
        setBoneRotX(rig.spineMid, 0.04 + breath);
        setBoneRotX(rig.spineUpper, 0.04);
        setBoneRotEuler(rig.neckLower, -0.18, lookYaw * 0.6, 0);
        setBoneRotX(rig.neckUpper, -0.06);

        setBoneRotEuler(rig.thighL, -0.32 + hover * 0.22, 0, 0.09);
        setBoneRotEuler(rig.thighR, -0.32 - hover * 0.22, 0, -0.09);
        setBoneRotX(rig.kneeL, 0.54 + Math.max(0, -hover) * 0.28);
        setBoneRotX(rig.kneeR, 0.54 + Math.max(0, hover) * 0.28);
        setBoneRotX(rig.ankleL, 0.45);
        setBoneRotX(rig.ankleR, 0.45);

        setLuffyShoulder(rig.shoulderL2, true, 0.52 + hover * 0.18, 0.48 + Math.cos(p.time * 2.0) * 0.22, 0.08);
        setLuffyShoulder(rig.shoulderR2, false, 0.52 - hover * 0.18, 0.48 - Math.cos(p.time * 2.0) * 0.22, 0.08);
        setLuffyElbow(rig.elbowL, true, 0.58);
        setLuffyElbow(rig.elbowR, false, 0.58);
        return;
      }

      // Active underwater breaststroke / streamlined dolphin dive
      instance.root.position.set(0, 0.96, 0.08);
      instance.root.rotation.set(pitch, 0, 0);
      const undulate = Math.sin(phase) * 0.12;

      setBoneRotEuler(rig.pelvis, undulate * 0.6, 0, 0);
      setBoneRotX(rig.spineLower, -0.06 + undulate * 0.5);
      setBoneRotX(rig.spineMid, -0.08 + undulate * 0.4);
      setBoneRotX(rig.spineUpper, -0.08);
      setBoneRotEuler(rig.neckLower, -0.52, lookYaw * 0.4, 0);
      setBoneRotX(rig.neckUpper, -0.24);

      if (p.isSprinting) {
        // Fast underwater streamline flutter / dolphin kick
        const kick = Math.sin(phase * 1.9);
        setBoneRotEuler(rig.thighL, 0.05 + kick * 0.42, 0, 0.04);
        setBoneRotEuler(rig.thighR, 0.05 - kick * 0.42, 0, -0.04);
        setBoneRotX(rig.kneeL, 0.24 + Math.max(0, kick) * 0.45);
        setBoneRotX(rig.kneeR, 0.24 + Math.max(0, -kick) * 0.45);
        setBoneRotX(rig.ankleL, 0.68);
        setBoneRotX(rig.ankleR, 0.68);

        // Powerful sweeping breaststroke-pull strokes
        const sweep = 0.5 + 0.5 * cosG;
        setLuffyShoulder(rig.shoulderL2, true, 0.45 + (1 - sweep) * 0.75, 2.35 - (1 - sweep) * 1.55, 0.08);
        setLuffyShoulder(rig.shoulderR2, false, 0.45 + (1 - sweep) * 0.75, 2.35 - (1 - sweep) * 1.55, 0.08);
        setLuffyElbow(rig.elbowL, true, 0.22 + Math.max(0, glide) * 0.72);
        setLuffyElbow(rig.elbowR, false, 0.22 + Math.max(0, glide) * 0.72);
      } else {
        // Graceful underwater breaststroke: symmetric arm sweep + frog kick
        const frogTuck = Math.max(0, -cosG);
        setBoneRotEuler(rig.thighL, -0.05 - frogTuck * 0.78, 0, 0.06 + frogTuck * 0.34);
        setBoneRotEuler(rig.thighR, -0.05 - frogTuck * 0.78, 0, -0.06 - frogTuck * 0.34);
        setBoneRotX(rig.kneeL, 0.16 + frogTuck * 1.15);
        setBoneRotX(rig.kneeR, 0.16 + frogTuck * 1.15);
        setBoneRotX(rig.ankleL, 0.55 - frogTuck * 0.45);
        setBoneRotX(rig.ankleR, 0.55 - frogTuck * 0.45);

        const armReach = 0.5 + 0.5 * cosG; // 1 = extended forward, 0 = pulled back to hips
        const armOpen = Math.max(0, glide) * 0.85; // Sweeps wide outward during pull!
        setLuffyShoulder(rig.shoulderL2, true, 1.15 - armOpen, 0.55 + armReach * 1.85, 0.12);
        setLuffyShoulder(rig.shoulderR2, false, 1.15 - armOpen, 0.55 + armReach * 1.85, 0.12);
        setLuffyElbow(rig.elbowL, true, 0.18 + (1 - armReach) * 0.82);
        setLuffyElbow(rig.elbowR, false, 0.18 + (1 - armReach) * 0.82);
      }
      return;
    }

    if (p.mode === 'jump') {
      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotX(rig.spineLower, 0.08);
      setBoneRotX(rig.spineMid, 0.06);
      setBoneRotX(rig.spineUpper, 0.05);
      setBoneRotX(rig.neckLower, -0.06);
      setBoneRotX(rig.neckUpper, 0);

      setBoneRotEuler(rig.thighL, -0.62, 0, 0.08);
      setBoneRotEuler(rig.thighR, -0.22, 0, -0.08);
      setBoneRotX(rig.kneeL, 0.98);
      setBoneRotX(rig.kneeR, 0.42);
      setBoneRotX(rig.ankleL, 0.22);
      setBoneRotX(rig.ankleR, 0.28);

      setLuffyShoulder(rig.shoulderL2, true, 0.72, 0.42, 0.05);
      setLuffyShoulder(rig.shoulderR2, false, 0.72, -0.18, 0.05);
      setLuffyElbow(rig.elbowL, true, 0.62);
      setLuffyElbow(rig.elbowR, false, 0.48);
      return;
    }

    if (p.mode === 'move') {
      // Full realistic biomechanical human walking & running gait!
      // Note: pelvis_38 has local Y -> -Y_world and Z -> -Z_world, so hipYaw & hipRoll are negated on pelvis_38.
      const g = computeHumanGait(p.walkCycle, runBlend, p.slopeLean, Math.min(1, p.speedRatio * 1.45 + 0.25));
      instance.root.position.set(g.hipLateralX, g.hipBobY - p.landingImpact * 0.12, 0);

      setBoneRotEuler(rig.pelvis, 0, -g.hipYaw, -g.hipRoll);
      setBoneRotEuler(rig.spineLower, g.spinePitch * 0.42, g.chestYaw * 0.35, g.chestRoll * 0.4);
      setBoneRotEuler(rig.spineMid, g.spinePitch * 0.34, g.chestYaw * 0.42, g.chestRoll * 0.4);
      setBoneRotEuler(rig.spineUpper, g.spinePitch * 0.24 + breath * 0.4, g.chestYaw * 0.35, g.chestRoll * 0.2);
      setBoneRotEuler(rig.neckLower, g.headPitch * 0.65, g.headYaw + lookYaw * 0.35, 0);
      setBoneRotX(rig.neckUpper, g.headPitch * 0.35);

      setBoneRotEuler(rig.thighL, g.thighL, 0, 0.03);
      setBoneRotEuler(rig.thighR, g.thighR, 0, -0.03);
      setBoneRotX(rig.kneeL, g.kneeL);
      setBoneRotX(rig.kneeR, g.kneeR);
      setBoneRotX(rig.ankleL, g.ankleL);
      setBoneRotX(rig.ankleR, g.ankleR);

      setLuffyShoulder(rig.shoulderL2, true, 1.28, g.armL, 0.08 + runBlend * 0.08);
      setLuffyShoulder(rig.shoulderR2, false, 1.28, g.armR, 0.08 + runBlend * 0.08);
      setLuffyElbow(rig.elbowL, true, g.elbowL);
      setLuffyElbow(rig.elbowR, false, g.elbowR);
      return;
    }

    if (p.mode === 'wave') {
      const waveOsc = Math.sin(p.time * 6.5) * 0.32;
      setBoneRotEuler(rig.pelvis, 0, 0, 0);
      setBoneRotX(rig.spineLower, 0.02);
      setBoneRotX(rig.spineMid, 0.02 + breath);
      setBoneRotX(rig.spineUpper, -0.02 + breath);
      setBoneRotEuler(rig.neckLower, -0.03, lookYaw * 0.65, 0);
      setBoneRotX(rig.neckUpper, 0);

      setBoneRotEuler(rig.thighL, -0.04, 0, 0.04);
      setBoneRotEuler(rig.thighR, 0.03, 0, -0.04);
      setBoneRotX(rig.kneeL, 0.06);
      setBoneRotX(rig.kneeR, 0.04);
      setBoneRotX(rig.ankleL, 0);
      setBoneRotX(rig.ankleR, 0);

      setLuffyShoulder(rig.shoulderL2, true, 1.30, 0.04, 0.05);
      setLuffyElbow(rig.elbowL, true, 0.22);
      setLuffyShoulder(rig.shoulderR2, false, -0.42 + waveOsc * 0.5, 0.28, 0.08);
      setLuffyElbow(rig.elbowR, false, 0.55 + waveOsc * 0.75);
      return;
    }

    // Idle stance
    const crouch = p.landingImpact * 0.14;
    instance.root.position.y = -crouch;
    setBoneRotEuler(rig.pelvis, 0, -Math.sin(p.time * 0.65) * 0.025, 0);
    setBoneRotX(rig.spineLower, crouch * 0.6);
    setBoneRotX(rig.spineMid, breath * 0.8);
    setBoneRotX(rig.spineUpper, breath * 1.1);
    setBoneRotEuler(rig.neckLower, -breath * 0.5, lookYaw * 0.65 + Math.sin(p.time * 0.7) * 0.08, 0);
    setBoneRotX(rig.neckUpper, 0);

    setBoneRotEuler(rig.thighL, -0.03 - crouch * 1.4, 0, 0.035);
    setBoneRotEuler(rig.thighR, 0.02 - crouch * 1.4, 0, -0.035);
    setBoneRotX(rig.kneeL, 0.05 + crouch * 2.6);
    setBoneRotX(rig.kneeR, 0.04 + crouch * 2.6);
    setBoneRotX(rig.ankleL, -crouch * 0.65);
    setBoneRotX(rig.ankleR, -crouch * 0.65);

    setLuffyShoulder(rig.shoulderL2, true, 1.30, 0.04 + breath * 0.4, 0.06);
    setLuffyShoulder(rig.shoulderR2, false, 1.30, -0.03 + breath * 0.4, 0.06);
    setLuffyElbow(rig.elbowL, true, 0.20);
    setLuffyElbow(rig.elbowR, false, 0.22);
    return;
  }

  // =========================================================================
  // B. AUTO-RIGGED 14-BONE HUMANOIDS (Free Fire Maxim & Black Squad Soldier)
  // Standard Three.js Y-up, +Z forward bone space:
  // - Positive X rotation on Spine/Chest leans FORWARD (+Z)
  // - Negative X rotation on Thigh/UpperArm swings limb FORWARD (+Z)!
  // - Positive X rotation on Shin bends knee BACKWARD (-Z)!
  // - Negative X rotation on ForeArm bends elbow FORWARD (+Z)!
  // =========================================================================
  if (instance.humanoidRig) {
    const rig = instance.humanoidRig;
    instance.root.position.set(0, 0, 0);
    instance.root.rotation.set(0, 0, 0);
    if (rig.hips) rig.hips.bone.position.copy(rig.hips.restPos);

    if (p.mode === 'sit') {
      const shift = Math.sin(p.time * 0.55) * 0.035;
      instance.root.position.set(0, -0.45, 0.08);
      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, -0.06, 0, 0);
      setBoneRotEuler(rig.chest, -0.03 + breath * 0.9, 0, 0);
      setBoneRotEuler(rig.head, 0.05, lookYaw * 0.72 + Math.sin(p.time * 0.6) * 0.14, 0);

      // Thighs forward 85°, shins bent down 86°, feet flat
      setBoneRotEuler(rig.thighL, -1.46, 0, 0.08 + shift);
      setBoneRotEuler(rig.thighR, -1.46, 0, -0.08 - shift * 0.5);
      setBoneRotX(rig.shinL, 1.44);
      setBoneRotX(rig.shinR, 1.44);
      setBoneRotX(rig.footL, 0.04);
      setBoneRotX(rig.footR, 0.04);

      // Arms resting comfortably on thighs/lap
      setBoneRotEuler(rig.upperArmL, -0.46, 0, -0.08);
      setBoneRotEuler(rig.upperArmR, -0.46, 0, 0.08);
      setBoneRotX(rig.foreArmL, -0.58);
      setBoneRotX(rig.foreArmR, -0.58);
      return;
    }

    if (p.mode === 'work') {
      const workOsc = Math.sin(p.time * 3.0);
      const workSub = Math.sin(p.time * 1.35);
      const variant = p.workVariant ?? 0;

      setBoneRotEuler(rig.hips, 0, workSub * 0.07, 0);
      setBoneRotEuler(rig.spine, 0.07, workSub * 0.06, 0);
      setBoneRotEuler(rig.chest, 0.06 + breath, workSub * 0.08, 0);
      setBoneRotEuler(rig.head, 0.12, lookYaw * 0.55 + workSub * 0.30, 0);

      setBoneRotEuler(rig.thighL, -0.07, 0, 0.04);
      setBoneRotEuler(rig.thighR, 0.06, 0, -0.04);
      setBoneRotX(rig.shinL, 0.11);
      setBoneRotX(rig.shinR, 0.09);
      setBoneRotX(rig.footL, -0.04);
      setBoneRotX(rig.footR, -0.04);

      if (variant === 1) {
        // Tactical radio comms check (left hand raised to shoulder radio, right arm steady)
        setBoneRotEuler(rig.upperArmL, -0.78, 0, -0.22);
        setBoneRotX(rig.foreArmL, -1.25 + workOsc * 0.08);
        setBoneRotEuler(rig.upperArmR, -0.14, 0, 0.06);
        setBoneRotX(rig.foreArmR, -0.25);
      } else if (variant === 2) {
        // Athletic warmup / stretching arms
        setBoneRotEuler(rig.upperArmL, -0.35 + workOsc * 0.25, 0, 0.15);
        setBoneRotX(rig.foreArmL, -0.55);
        setBoneRotEuler(rig.upperArmR, -0.35 - workOsc * 0.25, 0, -0.15);
        setBoneRotX(rig.foreArmR, -0.55);
      } else {
        // Pit-crew / vehicle inspection / clipboard work
        setBoneRotEuler(rig.upperArmL, -0.56 - workOsc * 0.12, 0, -0.16);
        setBoneRotX(rig.foreArmL, -0.88 - workOsc * 0.16);
        setBoneRotEuler(rig.upperArmR, -0.52 + workOsc * 0.14, 0, 0.16);
        setBoneRotX(rig.foreArmR, -0.82 + workOsc * 0.16);
      }
      return;
    }

    if (p.mode === 'bike') {
      const tuck = THREE.MathUtils.lerp(0.50, 0.64, p.speedRatio);
      instance.root.position.set(0, 0.04, 0.0);
      setBoneRotEuler(rig.hips, 0.08, 0, 0);
      setBoneRotEuler(rig.spine, tuck * 0.55, 0, 0);
      setBoneRotEuler(rig.chest, tuck * 0.45, 0, 0);
      setBoneRotEuler(rig.head, -tuck * 0.78, p.steerAngle * 0.35, 0);

      setBoneRotEuler(rig.thighL, -0.92, 0, 0.16);
      setBoneRotEuler(rig.thighR, -0.92, 0, -0.16);
      setBoneRotX(rig.shinL, 1.28);
      setBoneRotX(rig.shinR, 1.28);
      setBoneRotX(rig.footL, 0.15);
      setBoneRotX(rig.footR, 0.15);

      const steerShift = THREE.MathUtils.clamp(p.steerAngle * 0.36, -0.22, 0.22);
      setBoneRotEuler(rig.upperArmL, -0.95 + steerShift, 0, -0.14);
      setBoneRotEuler(rig.upperArmR, -0.95 - steerShift, 0, 0.14);
      setBoneRotX(rig.foreArmL, -0.42);
      setBoneRotX(rig.foreArmR, -0.42);
      return;
    }

    if (p.mode === 'pilot') {
      instance.root.position.set(0, -0.20, 0);
      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, 0.08, 0, 0);
      setBoneRotEuler(rig.chest, 0.05 + breath, 0, 0);
      setBoneRotEuler(rig.head, -0.05, lookYaw * 0.45, 0);

      setBoneRotEuler(rig.thighL, -1.24, 0, 0.10);
      setBoneRotEuler(rig.thighR, -1.24, 0, -0.10);
      setBoneRotX(rig.shinL, 1.18);
      setBoneRotX(rig.shinR, 1.18);
      setBoneRotX(rig.footL, 0);
      setBoneRotX(rig.footR, 0);

      setBoneRotEuler(rig.upperArmL, -0.68, 0, -0.12);
      setBoneRotEuler(rig.upperArmR, -0.68, 0, 0.12);
      setBoneRotX(rig.foreArmL, -0.58);
      setBoneRotX(rig.foreArmR, -0.58);
      return;
    }

    if (p.mode === 'float') {
      // Relaxed buoyant floating & water treading on sea surface
      const tread = p.time * 2.55;
      const scull = Math.sin(tread);
      const kick = Math.sin(tread * 1.15);
      const bob = Math.sin(p.time * 1.9) * 0.06;

      instance.root.position.set(0, 0.08 + bob, 0);
      instance.root.rotation.set(-0.14 + Math.sin(p.time * 1.4) * 0.04, 0, Math.sin(tread * 0.5) * 0.04);

      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, -0.06, 0, 0);
      setBoneRotEuler(rig.chest, -0.04 + breath, 0, 0);
      setBoneRotEuler(rig.head, 0.16, lookYaw * 0.65 + Math.sin(p.time * 0.8) * 0.12, 0);

      setBoneRotEuler(rig.thighL, -0.34 + kick * 0.28, 0, 0.08);
      setBoneRotEuler(rig.thighR, -0.34 - kick * 0.28, 0, -0.08);
      setBoneRotX(rig.shinL, 0.56 + Math.max(0, -kick) * 0.34);
      setBoneRotX(rig.shinR, 0.56 + Math.max(0, kick) * 0.34);
      setBoneRotX(rig.footL, 0.38 + kick * 0.14);
      setBoneRotX(rig.footR, 0.38 - kick * 0.14);

      // Sculling hands out to sides keeping head buoyantly above waves
      setBoneRotEuler(rig.upperArmL, -0.45 - Math.cos(tread) * 0.22, 0, 0.72 + scull * 0.22);
      setBoneRotEuler(rig.upperArmR, -0.45 + Math.cos(tread) * 0.22, 0, -(0.72 - scull * 0.22));
      setBoneRotX(rig.foreArmL, -0.62 - scull * 0.14);
      setBoneRotX(rig.foreArmR, -0.62 + scull * 0.14);
      return;
    }

    if (p.mode === 'swim') {
      // Realistic Prone Freestyle / Front-Crawl Swimming across the Sea Surface
      const phase = p.swimStrokePhase ?? p.walkCycle * 0.95;
      const sL = Math.sin(phase);
      const cL = Math.cos(phase);
      const sR = Math.sin(phase + Math.PI);
      const cR = Math.cos(phase + Math.PI);
      const kick = Math.sin(phase * 2.0);
      const bodyRoll = sL * 0.20;

      instance.root.position.set(0, 1.05, 0.12);
      instance.root.rotation.set(p.swimPitch ?? 1.32, 0, bodyRoll);

      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, -0.10, -bodyRoll * 0.45, 0);
      setBoneRotEuler(rig.chest, -0.10, -bodyRoll * 0.45, 0);
      setBoneRotEuler(rig.head, -0.92, lookYaw * 0.35 + bodyRoll * 0.5, 0);

      const kickAmp = THREE.MathUtils.lerp(0.28, 0.44, runBlend);
      setBoneRotEuler(rig.thighL, 0.08 + kick * kickAmp, 0, 0.04);
      setBoneRotEuler(rig.thighR, 0.08 - kick * kickAmp, 0, -0.04);
      setBoneRotX(rig.shinL, 0.22 + Math.max(0, kick) * 0.38);
      setBoneRotX(rig.shinR, 0.22 + Math.max(0, -kick) * 0.38);
      setBoneRotX(rig.footL, 0.55 + kick * 0.16);
      setBoneRotX(rig.footR, 0.55 - kick * 0.16);

      // Alternating 360° freestyle strokes
      const armPitchL = -(1.10 + cL * 1.55);
      const armPitchR = -(1.10 + cR * 1.55);
      const armOutL = 0.22 + Math.max(0, sL) * 0.52;
      const armOutR = -(0.22 + Math.max(0, sR) * 0.52);
      setBoneRotEuler(rig.upperArmL, armPitchL, 0, armOutL);
      setBoneRotEuler(rig.upperArmR, armPitchR, 0, armOutR);
      setBoneRotX(rig.foreArmL, -(0.26 + Math.max(0, sL) * 0.92 + Math.max(0, -cL) * 0.30));
      setBoneRotX(rig.foreArmR, -(0.26 + Math.max(0, sR) * 0.92 + Math.max(0, -cR) * 0.30));
      return;
    }

    if (p.mode === 'dive') {
      // Underwater Diving, Breaststroke Swim & Underwater Hovering
      const phase = p.swimStrokePhase ?? p.time * 3.0;
      const moving = p.speedRatio > 0.12;
      const pitch = p.swimPitch ?? 1.48;
      const glide = Math.sin(phase);
      const cosG = Math.cos(phase);

      if (!moving) {
        const hover = Math.sin(p.time * 2.0);
        instance.root.position.set(0, 0.22 + hover * 0.08, 0);
        instance.root.rotation.set(0.28 + Math.sin(p.time * 1.3) * 0.05, 0, Math.sin(p.time * 1.1) * 0.04);
        setBoneRotEuler(rig.hips, 0, 0, 0);
        setBoneRotEuler(rig.spine, 0.05, 0, 0);
        setBoneRotEuler(rig.chest, 0.04 + breath, 0, 0);
        setBoneRotEuler(rig.head, -0.22, lookYaw * 0.6, 0);

        setBoneRotEuler(rig.thighL, -0.32 + hover * 0.22, 0, 0.08);
        setBoneRotEuler(rig.thighR, -0.32 - hover * 0.22, 0, -0.08);
        setBoneRotX(rig.shinL, 0.54 + Math.max(0, -hover) * 0.28);
        setBoneRotX(rig.shinR, 0.54 + Math.max(0, hover) * 0.28);
        setBoneRotX(rig.footL, 0.45);
        setBoneRotX(rig.footR, 0.45);

        setBoneRotEuler(rig.upperArmL, -0.48 - Math.cos(p.time * 2.0) * 0.22, 0, 0.68 + hover * 0.18);
        setBoneRotEuler(rig.upperArmR, -0.48 + Math.cos(p.time * 2.0) * 0.22, 0, -(0.68 - hover * 0.18));
        setBoneRotX(rig.foreArmL, -0.58);
        setBoneRotX(rig.foreArmR, -0.58);
        return;
      }

      instance.root.position.set(0, 0.96, 0.08);
      instance.root.rotation.set(pitch, 0, 0);
      const undulate = Math.sin(phase) * 0.12;

      setBoneRotEuler(rig.hips, undulate * 0.6, 0, 0);
      setBoneRotEuler(rig.spine, -0.08 + undulate * 0.5, 0, 0);
      setBoneRotEuler(rig.chest, -0.10 + undulate * 0.4, 0, 0);
      setBoneRotEuler(rig.head, -0.72, lookYaw * 0.4, 0);

      if (p.isSprinting) {
        const kick = Math.sin(phase * 1.9);
        setBoneRotEuler(rig.thighL, 0.05 + kick * 0.42, 0, 0.04);
        setBoneRotEuler(rig.thighR, 0.05 - kick * 0.42, 0, -0.04);
        setBoneRotX(rig.shinL, 0.24 + Math.max(0, kick) * 0.45);
        setBoneRotX(rig.shinR, 0.24 + Math.max(0, -kick) * 0.45);
        setBoneRotX(rig.footL, 0.65);
        setBoneRotX(rig.footR, 0.65);

        const sweep = 0.5 + 0.5 * cosG;
        setBoneRotEuler(rig.upperArmL, -(2.45 - (1 - sweep) * 1.65), 0, 0.15 + Math.max(0, glide) * 0.72);
        setBoneRotEuler(rig.upperArmR, -(2.45 - (1 - sweep) * 1.65), 0, -(0.15 + Math.max(0, glide) * 0.72));
        setBoneRotX(rig.foreArmL, -(0.20 + Math.max(0, glide) * 0.72));
        setBoneRotX(rig.foreArmR, -(0.20 + Math.max(0, glide) * 0.72));
      } else {
        // Underwater breaststroke: wide arm sweep + frog kick
        const frogTuck = Math.max(0, -cosG);
        setBoneRotEuler(rig.thighL, -0.05 - frogTuck * 0.78, 0, 0.06 + frogTuck * 0.34);
        setBoneRotEuler(rig.thighR, -0.05 - frogTuck * 0.78, 0, -0.06 - frogTuck * 0.34);
        setBoneRotX(rig.shinL, 0.16 + frogTuck * 1.15);
        setBoneRotX(rig.shinR, 0.16 + frogTuck * 1.15);
        setBoneRotX(rig.footL, 0.55 - frogTuck * 0.45);
        setBoneRotX(rig.footR, 0.55 - frogTuck * 0.45);

        const armReach = 0.5 + 0.5 * cosG;
        const armOpen = Math.max(0, glide) * 0.92;
        setBoneRotEuler(rig.upperArmL, -(0.55 + armReach * 1.95), 0, 0.12 + armOpen);
        setBoneRotEuler(rig.upperArmR, -(0.55 + armReach * 1.95), 0, -(0.12 + armOpen));
        setBoneRotX(rig.foreArmL, -(0.18 + (1 - armReach) * 0.85));
        setBoneRotX(rig.foreArmR, -(0.18 + (1 - armReach) * 0.85));
      }
      return;
    }

    if (p.mode === 'jump') {
      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, 0.09, 0, 0);
      setBoneRotEuler(rig.chest, 0.06, 0, 0);
      setBoneRotEuler(rig.head, -0.08, 0, 0);

      setBoneRotEuler(rig.thighL, -0.64, 0, 0.06);
      setBoneRotEuler(rig.thighR, -0.20, 0, -0.06);
      setBoneRotX(rig.shinL, 0.98);
      setBoneRotX(rig.shinR, 0.42);
      setBoneRotX(rig.footL, 0.20);
      setBoneRotX(rig.footR, 0.25);

      setBoneRotEuler(rig.upperArmL, -0.58, 0, 0.18);
      setBoneRotEuler(rig.upperArmR, 0.22, 0, -0.18);
      setBoneRotX(rig.foreArmL, -0.65);
      setBoneRotX(rig.foreArmR, -0.45);
      return;
    }

    if (p.mode === 'move') {
      // Full realistic biomechanical human walking & running gait!
      const g = computeHumanGait(p.walkCycle, runBlend, p.slopeLean, Math.min(1, p.speedRatio * 1.45 + 0.25));
      if (rig.hips) {
        rig.hips.bone.position.set(
          rig.hips.restPos.x + g.hipLateralX,
          rig.hips.restPos.y + g.hipBobY - p.landingImpact * 0.12,
          rig.hips.restPos.z
        );
      }

      setBoneRotEuler(rig.hips, 0, g.hipYaw, g.hipRoll);
      setBoneRotEuler(rig.spine, g.spinePitch * 0.55, g.chestYaw * 0.45, g.chestRoll * 0.5);
      setBoneRotEuler(rig.chest, g.spinePitch * 0.45 + breath * 0.4, g.chestYaw * 0.55, g.chestRoll * 0.5);
      setBoneRotEuler(rig.head, g.headPitch, g.headYaw + lookYaw * 0.35, 0);

      setBoneRotEuler(rig.thighL, g.thighL, 0, 0.02);
      setBoneRotEuler(rig.thighR, g.thighR, 0, -0.02);
      setBoneRotX(rig.shinL, g.kneeL);
      setBoneRotX(rig.shinR, g.kneeR);
      setBoneRotX(rig.footL, g.ankleL);
      setBoneRotX(rig.footR, g.ankleR);

      // Note: negative X rotates arm FORWARD (+Z) in standard humanoid coordinates
      setBoneRotEuler(rig.upperArmL, -g.armL, 0, 0.04 + runBlend * 0.06);
      setBoneRotEuler(rig.upperArmR, -g.armR, 0, -(0.04 + runBlend * 0.06));
      setBoneRotX(rig.foreArmL, -g.elbowL);
      setBoneRotX(rig.foreArmR, -g.elbowR);
      return;
    }

    if (p.mode === 'wave') {
      const waveOsc = Math.sin(p.time * 6.2) * 0.34;
      setBoneRotEuler(rig.hips, 0, 0, 0);
      setBoneRotEuler(rig.spine, 0.02, 0, 0);
      setBoneRotEuler(rig.chest, breath, 0, 0);
      setBoneRotEuler(rig.head, -0.02, lookYaw * 0.65, 0);

      setBoneRotEuler(rig.thighL, -0.03, 0, 0.03);
      setBoneRotEuler(rig.thighR, 0.03, 0, -0.03);
      setBoneRotX(rig.shinL, 0.05);
      setBoneRotX(rig.shinR, 0.04);
      setBoneRotX(rig.footL, 0);
      setBoneRotX(rig.footR, 0);

      setBoneRotEuler(rig.upperArmL, -0.06, 0, 0.04);
      setBoneRotX(rig.foreArmL, -0.18);
      setBoneRotEuler(rig.upperArmR, -2.25, 0, -0.28 + waveOsc * 0.45);
      setBoneRotX(rig.foreArmR, -0.45 - waveOsc * 0.45);
      return;
    }

    // Idle stance: grounded weight shift, breathing, gentle head scan
    const crouch = p.landingImpact * 0.14;
    if (rig.hips) {
      rig.hips.bone.position.set(
        rig.hips.restPos.x + Math.sin(p.time * 0.85) * 0.012,
        rig.hips.restPos.y - crouch,
        rig.hips.restPos.z
      );
    }
    setBoneRotEuler(rig.hips, 0, Math.sin(p.time * 0.65) * 0.03, Math.sin(p.time * 0.85) * 0.015);
    setBoneRotEuler(rig.spine, crouch * 0.5 + breath * 0.4, 0, 0);
    setBoneRotEuler(rig.chest, breath * 1.1, 0, 0);
    setBoneRotEuler(rig.head, -breath * 0.5, lookYaw * 0.68 + Math.sin(p.time * 0.7) * 0.09, 0);

    setBoneRotEuler(rig.thighL, -0.04 - crouch * 1.35, 0, 0.03);
    setBoneRotEuler(rig.thighR, 0.02 - crouch * 1.35, 0, -0.03);
    setBoneRotX(rig.shinL, 0.06 + crouch * 2.5);
    setBoneRotX(rig.shinR, 0.05 + crouch * 2.5);
    setBoneRotX(rig.footL, -crouch * 0.6);
    setBoneRotX(rig.footR, -crouch * 0.6);

    setBoneRotEuler(rig.upperArmL, -0.06 - breath * 0.5, 0, 0.03);
    setBoneRotEuler(rig.upperArmR, -0.04 + breath * 0.5, 0, -0.03);
    setBoneRotX(rig.foreArmL, -0.18);
    setBoneRotX(rig.foreArmR, -0.20);
  }
}

/**
 * Creates a soft grounded contact shadow disc so 3D characters never look floating.
 */
export function createCharacterShadowDisc(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.46)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.20)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}
