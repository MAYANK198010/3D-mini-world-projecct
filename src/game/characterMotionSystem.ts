/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Unified Character Motion System (CMS)
 * -------------------------------------
 * Single source of truth for ALL humanoid locomotion, aquatic swimming/diving,
 * vehicle riding (superbike, ATV, helicopter, yacht), and NPC work/sitting poses.
 *
 * Every character model (Luffy, Wano Luffy, Maxim, Soldier, and Classic Tactical)
 * consumes the exact same rig-agnostic `UnifiedHumanoidPose` in normalized model space
 * (+Y up, +Z forward, +X character left), smoothly damped between state transitions
 * with zero per-frame heap allocations.
 */

export type CMSPoseMode =
  | 'idle'
  | 'move'
  | 'jump'
  | 'bike'
  | 'atv'
  | 'pilot'
  | 'boat'
  | 'drive'
  | 'passenger'
  | 'sit'
  | 'rest'
  | 'work'
  | 'wave'
  | 'action_strike'
  | 'action_guard'
  | 'inactive'
  | 'float'
  | 'swim'
  | 'dive';

export interface CMSMotionInput {
  mode: CMSPoseMode;
  time: number;
  walkCycle: number;
  speedRatio: number;      // 0..1 normalized horizontal speed
  isSprinting: boolean;
  slopeLean: number;       // uphill (>0) / downhill (<0) radians
  steerAngle: number;      // bike / ATV / vehicle steering angle
  landingImpact: number;   // 0..1 landing squash impulse
  lookYaw?: number;        // subtle head turn toward target
  workVariant?: number;    // 0: inspect/repair, 1: tactical comms, 2: athletic stretch
  swimPhase?: number;      // continuous aquatic stroke phase
  swimPitch?: number;      // horizontal swim / dive body pitch
  verticalSpeed?: number;  // jump velocity or dive/surface rate
  bikeTorsoPitch?: number; // dynamic superbike tuck pitch
}

export interface UnifiedHumanoidPose {
  // Root transform offset (in model space: +Y up, +Z forward, +X left)
  rootYOffset: number;
  rootZOffset: number;
  rootPitch: number;
  rootRoll: number;

  // Core axial chain
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;

  // Lower limbs (negative pitch = leg swings FORWARD +Z; positive knee = bends BACK -Z)
  thighLPitch: number;
  thighLRoll: number;
  thighRPitch: number;
  thighRRoll: number;
  kneeL: number;
  kneeR: number;
  ankleL: number;
  ankleR: number;

  // Upper limbs (negative pitch = arm swings FORWARD +Z; positive elbow = bends FORWARD +Z;
  // positive armLRoll = Left arm flares OUT +X; negative armRRoll = Right arm flares OUT -X)
  armLPitch: number;
  armLYaw: number;
  armLRoll: number;
  armRPitch: number;
  armRYaw: number;
  armRRoll: number;
  elbowL: number;
  elbowR: number;

  // Subtle breathing chest scale
  breathScale: number;
}

export interface ClassicRigRefs {
  rigGroup: THREE.Group;
  chestGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
  leftCalf: THREE.Group;
  rightCalf: THREE.Group;
}

export interface CMSBindBone {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  parentBindWorldQuat: THREE.Quaternion;
  parentBindWorldInv: THREE.Quaternion;
}

export interface CMSSkeletonBinding {
  pelvis: CMSBindBone | null;
  spine: CMSBindBone | null;
  chest: CMSBindBone | null;
  neck: CMSBindBone | null;
  head: CMSBindBone | null;
  thighL: CMSBindBone | null;
  thighR: CMSBindBone | null;
  kneeL: CMSBindBone | null;
  kneeR: CMSBindBone | null;
  ankleL: CMSBindBone | null;
  ankleR: CMSBindBone | null;
  shoulderL: CMSBindBone | null;
  shoulderR: CMSBindBone | null;
  upperArmL: CMSBindBone | null;
  upperArmR: CMSBindBone | null;
  lowerArmL: CMSBindBone | null;
  lowerArmR: CMSBindBone | null;
  // Measured bind-pose arm flare from straight-down (-Y) in model space:
  // +PI/2 for T-pose left arm (+X), -PI/2 for T-pose right arm (-X), ~0.75 for A-pose.
  restArmOutL: number;
  restArmOutR: number;
  qRestToDownL: THREE.Quaternion;
  qRestToDownInvL: THREE.Quaternion;
  qRestToDownR: THREE.Quaternion;
  qRestToDownInvR: THREE.Quaternion;
  // Model-space height scale factor so pelvis vertical offsets match character scale
  pelvisUnitScale: number;
  // Root-space offset to pelvis Y
  isLuffyRig: boolean;
}

export function createNeutralPose(): UnifiedHumanoidPose {
  return {
    rootYOffset: 0,
    rootZOffset: 0,
    rootPitch: 0,
    rootRoll: 0,
    pelvisPitch: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    thighLPitch: 0,
    thighLRoll: 0.03,
    thighRPitch: 0,
    thighRRoll: -0.03,
    kneeL: 0.04,
    kneeR: 0.04,
    ankleL: 0,
    ankleR: 0,
    armLPitch: -0.04,
    armLYaw: 0,
    armLRoll: 0.09,
    armRPitch: -0.04,
    armRYaw: 0,
    armRRoll: -0.09,
    elbowL: 0.16,
    elbowR: 0.16,
    breathScale: 1.0,
  };
}

/**
 * Evaluates a biomechanically accurate humanoid gait phase (walk -> jog -> sprint).
 * Writes directly into `out` to guarantee zero heap allocations per frame.
 */
function evaluateLocomotionPose(
  out: UnifiedHumanoidPose,
  walkCycle: number,
  runBlend: number,
  slopeLean: number,
  strideAmp: number,
  landingImpact: number,
  lookYaw: number
): void {
  const rb = THREE.MathUtils.clamp(runBlend, 0, 1);
  const amp = THREE.MathUtils.clamp(strideAmp, 0, 1.15);

  const phL = walkCycle;
  const phR = walkCycle + Math.PI;
  const sinL = Math.sin(phL);
  const cosL = Math.cos(phL);
  const sinR = Math.sin(phR);
  const cosR = Math.cos(phR);

  // Biomechanical hip flexion/extension:
  // Negative thigh pitch swings the leg FORWARD (+Z); positive swings BACKWARD (-Z)
  const forwardReach = THREE.MathUtils.lerp(0.58, 1.04, rb) * amp;
  const backPush = THREE.MathUtils.lerp(0.44, 0.80, rb) * amp;
  const climbLift = slopeLean > 0.06 ? Math.min(0.36, slopeLean * 0.68) : 0;

  let thighL = -(sinL >= 0 ? sinL * forwardReach : sinL * backPush);
  let thighR = -(sinR >= 0 ? sinR * forwardReach : sinR * backPush);
  if (thighL < 0) thighL -= climbLift;
  if (thighR < 0) thighR -= climbLift;

  // Two-peak human knee flexion curve:
  // 1) Peak swing flexion (when cos > 0, leg sweeping forward under hip) for natural foot clearance
  // 2) Subtle loading-response cushion right after heel strike (sin > 0, cos < 0)
  // 3) Near-straight leg at push-off & terminal swing before heel strike
  const calcKnee = (s: number, c: number): number => {
    const swingWave = Math.max(0, c + 0.14);
    const swingClearance = swingWave * THREE.MathUtils.lerp(0.76, 1.44, rb);
    const loadingCushion = Math.max(0, s) * Math.max(0, -c) * THREE.MathUtils.lerp(0.28, 0.42, rb);
    const baseStance = THREE.MathUtils.lerp(0.05, 0.14, rb);
    return THREE.MathUtils.clamp(
      (baseStance + swingClearance + loadingCushion) * amp + climbLift * 0.40,
      0.04,
      1.62
    );
  };

  const kneeL = calcKnee(sinL, cosL);
  const kneeR = calcKnee(sinR, cosR);

  // Natural ankle roll: toe-off plantarflexion (+X) & heel-strike dorsiflexion (-X)
  const ankleL = (-cosL * 0.24 - Math.max(0, sinL) * 0.16) * amp;
  const ankleR = (-cosR * 0.24 - Math.max(0, sinR) * 0.16) * amp;

  // Contralateral human arm swing (Left arm swings forward when Right leg drives forward!)
  const armFwd = THREE.MathUtils.lerp(0.50, 1.02, rb) * amp;
  const armBack = THREE.MathUtils.lerp(0.38, 0.88, rb) * amp;
  const armL = sinR >= 0 ? sinR * armFwd : sinR * armBack;
  const armR = sinL >= 0 ? sinL * armFwd : sinL * armBack;

  // Natural elbow flexion: relaxed ~16-32 deg swing during walk, athletic ~75-105 deg pump during sprint
  const elbowBase = THREE.MathUtils.lerp(0.26, 1.24, rb);
  const elbowL = THREE.MathUtils.clamp(
    elbowBase + Math.max(0, sinR) * THREE.MathUtils.lerp(0.28, 0.46, rb) - Math.max(0, -sinR) * THREE.MathUtils.lerp(0.10, 0.18, rb),
    0.16,
    1.68
  );
  const elbowR = THREE.MathUtils.clamp(
    elbowBase + Math.max(0, sinL) * THREE.MathUtils.lerp(0.28, 0.46, rb) - Math.max(0, -sinL) * THREE.MathUtils.lerp(0.10, 0.18, rb),
    0.16,
    1.68
  );

  // Contralateral pelvis & torso twist:
  // When Left leg drives forward (sinL > 0), Left hip (+X) advances forward (+Z) -> negative Y yaw!
  // Upper spine counter-rotates opposite to pelvis so shoulders match opposite arm swing while head stays level!
  const pelvisYaw = -sinL * THREE.MathUtils.lerp(0.10, 0.18, rb) * amp;
  const pelvisRoll = cosL * THREE.MathUtils.lerp(0.042, 0.075, rb) * amp;
  const spineYaw = -pelvisYaw * 1.32;
  const spineRoll = -pelvisRoll * 0.78;
  const spinePitch = THREE.MathUtils.lerp(0.06, 0.24, rb) * amp + slopeLean * 0.78;

  // Double-frequency vertical gait bounce (two smooth arcs per full stride cycle)
  const bobAmp = THREE.MathUtils.lerp(0.032, 0.078, rb) * amp;
  const hipBobY = -Math.abs(Math.sin(walkCycle)) * bobAmp + bobAmp * 0.52 - landingImpact * 0.14;

  out.rootYOffset = hipBobY;
  out.rootZOffset = 0;
  out.rootPitch = 0;
  out.rootRoll = 0;

  out.pelvisPitch = spinePitch * 0.24;
  out.pelvisYaw = pelvisYaw;
  out.pelvisRoll = pelvisRoll;

  out.spinePitch = spinePitch;
  out.spineYaw = spineYaw;
  out.spineRoll = spineRoll;

  out.headPitch = -spinePitch * 0.50;
  out.headYaw = -spineYaw * 0.58 + lookYaw;
  out.headRoll = -spineRoll * 0.40;

  out.thighLPitch = thighL;
  out.thighLRoll = 0.032;
  out.thighRPitch = thighR;
  out.thighRRoll = -0.032;
  out.kneeL = kneeL;
  out.kneeR = kneeR;
  out.ankleL = ankleL;
  out.ankleR = ankleR;

  out.armLPitch = -armL;
  out.armLYaw = -Math.max(0, sinR) * 0.06 * rb;
  out.armLRoll = 0.11 + rb * 0.06;
  out.armRPitch = -armR;
  out.armRYaw = Math.max(0, sinL) * 0.06 * rb;
  out.armRRoll = -(0.11 + rb * 0.06);
  out.elbowL = elbowL;
  out.elbowR = elbowR;
  out.breathScale = 1.0;
}

/**
 * Evaluates the target `UnifiedHumanoidPose` for ANY game state.
 */
export function evaluateUnifiedPose(input: CMSMotionInput, out: UnifiedHumanoidPose, smoothRunBlend: number): void {
  const t = input.time;
  const lookYaw = input.lookYaw ?? 0;

  if (input.mode === 'move') {
    const strideAmp = THREE.MathUtils.clamp(input.speedRatio * 1.45, 0.28, 1.08);
    evaluateLocomotionPose(out, input.walkCycle, smoothRunBlend, input.slopeLean, strideAmp, input.landingImpact, lookYaw);
    return;
  }

  if (input.mode === 'jump') {
    const vy = input.verticalSpeed ?? 0;
    const ascend = THREE.MathUtils.clamp(vy / 8.5, -1, 1);
    out.rootYOffset = 0.04;
    out.rootZOffset = 0;
    out.rootPitch = -ascend * 0.08;
    out.rootRoll = 0;
    out.pelvisPitch = 0.10;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = 0.16 - ascend * 0.06;
    out.spineYaw = 0;
    out.spineRoll = 0;
    out.headPitch = -0.10;
    out.headYaw = lookYaw;
    out.headRoll = 0;
    // Athletic staggered airborne tuck
    out.thighLPitch = -0.78 - ascend * 0.18;
    out.thighLRoll = 0.10;
    out.thighRPitch = -0.28 + ascend * 0.14;
    out.thighRRoll = -0.10;
    out.kneeL = 1.05;
    out.kneeR = 0.65;
    out.ankleL = 0.25;
    out.ankleR = 0.18;
    // Arms lifted slightly for airborne balance
    out.armLPitch = -0.65 - ascend * 0.35;
    out.armLYaw = 0;
    out.armLRoll = 0.42;
    out.armRPitch = -0.45 - ascend * 0.25;
    out.armRYaw = 0;
    out.armRRoll = -0.42;
    out.elbowL = 0.72;
    out.elbowR = 0.62;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'bike') {
    const steer = input.steerAngle;
    const torso = input.bikeTorsoPitch ?? THREE.MathUtils.lerp(0.56, 0.68, input.speedRatio);
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = 0.12;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = torso;
    out.spineYaw = steer * 0.16;
    out.spineRoll = -steer * 0.08;
    out.headPitch = -torso * 0.78;
    out.headYaw = steer * 0.36;
    out.headRoll = 0;
    // Sportbike knee-grip & rearset footpeg stance
    out.thighLPitch = -0.86;
    out.thighLRoll = 0.22;
    out.thighRPitch = -0.86;
    out.thighRRoll = -0.22;
    out.kneeL = 1.24;
    out.kneeR = 1.24;
    out.ankleL = 0.22;
    out.ankleR = 0.22;
    // Forward clip-on handlebar grip reacting cleanly to fork steer
    out.armLPitch = -(1.05 - steer * 0.24);
    out.armLYaw = -0.10;
    out.armLRoll = 0.14;
    out.armRPitch = -(1.05 + steer * 0.24);
    out.armRYaw = 0.10;
    out.armRRoll = -0.14;
    out.elbowL = 0.46 + Math.max(0, -steer) * 0.22;
    out.elbowR = 0.46 + Math.max(0, steer) * 0.22;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'atv') {
    const steer = input.steerAngle;
    const torso = THREE.MathUtils.lerp(0.26, 0.38, input.speedRatio);
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = 0.06;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = torso;
    out.spineYaw = steer * 0.18;
    out.spineRoll = -steer * 0.10;
    out.headPitch = -torso * 0.68;
    out.headYaw = steer * 0.38;
    out.headRoll = 0;
    out.thighLPitch = -0.98;
    out.thighLRoll = 0.28;
    out.thighRPitch = -0.98;
    out.thighRRoll = -0.28;
    out.kneeL = 1.08;
    out.kneeR = 1.08;
    out.ankleL = 0.10;
    out.ankleR = 0.10;
    out.armLPitch = -(0.92 - steer * 0.26);
    out.armLYaw = 0;
    out.armLRoll = 0.24;
    out.armRPitch = -(0.92 + steer * 0.26);
    out.armRYaw = 0;
    out.armRRoll = -0.24;
    out.elbowL = 0.48;
    out.elbowR = 0.48;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'pilot') {
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = 0.02;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = 0.10;
    out.spineYaw = 0;
    out.spineRoll = 0;
    out.headPitch = -0.04;
    out.headYaw = lookYaw;
    out.headRoll = 0;
    out.thighLPitch = -1.16;
    out.thighLRoll = 0.10;
    out.thighRPitch = -1.16;
    out.thighRRoll = -0.10;
    out.kneeL = 1.20;
    out.kneeR = 1.20;
    out.ankleL = 0;
    out.ankleR = 0;
    out.armLPitch = -0.62;
    out.armLYaw = 0;
    out.armLRoll = 0.14;
    out.armRPitch = -0.58;
    out.armRYaw = 0;
    out.armRRoll = -0.14;
    out.elbowL = 0.56;
    out.elbowR = 0.56;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'boat') {
    const steer = input.steerAngle;
    const sway = Math.sin(t * 1.9) * 0.03;
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = sway;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = -sway * 0.5;
    out.spinePitch = 0.08;
    out.spineYaw = steer * 0.12;
    out.spineRoll = 0;
    out.headPitch = -0.04;
    out.headYaw = steer * 0.25;
    out.headRoll = 0;
    out.thighLPitch = -0.08;
    out.thighLRoll = 0.08;
    out.thighRPitch = 0.08;
    out.thighRRoll = -0.08;
    out.kneeL = 0.08;
    out.kneeR = 0.08;
    out.ankleL = 0;
    out.ankleR = 0;
    out.armLPitch = -0.72 + steer * 0.16;
    out.armLYaw = 0;
    out.armLRoll = 0.16;
    out.armRPitch = -0.72 - steer * 0.16;
    out.armRYaw = 0;
    out.armRRoll = -0.16;
    out.elbowL = 0.44;
    out.elbowR = 0.44;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'float') {
    const tread = t * 2.55;
    const scull = Math.sin(tread);
    const kick = Math.sin(tread * 1.15);
    out.rootYOffset = 0.06 + Math.sin(t * 1.9) * 0.05;
    out.rootZOffset = 0;
    out.rootPitch = -0.14;
    out.rootRoll = Math.sin(tread * 0.5) * 0.04;
    out.pelvisPitch = 0.04;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = -0.06;
    out.spineYaw = scull * 0.06;
    out.spineRoll = 0;
    out.headPitch = 0.14;
    out.headYaw = Math.sin(t * 0.85) * 0.14;
    out.headRoll = 0;
    out.thighLPitch = -0.34 + kick * 0.28;
    out.thighLRoll = 0.10;
    out.thighRPitch = -0.34 - kick * 0.28;
    out.thighRRoll = -0.10;
    out.kneeL = 0.55 + Math.max(0, -kick) * 0.34;
    out.kneeR = 0.55 + Math.max(0, kick) * 0.34;
    out.ankleL = 0.35;
    out.ankleR = 0.35;
    out.armLPitch = -0.45 - Math.cos(tread) * 0.22;
    out.armLYaw = 0;
    out.armLRoll = 0.72 + scull * 0.22;
    out.armRPitch = -0.45 + Math.cos(tread) * 0.22;
    out.armRYaw = 0;
    out.armRRoll = -(0.72 - scull * 0.22);
    out.elbowL = 0.62 + scull * 0.14;
    out.elbowR = 0.62 - scull * 0.14;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'swim') {
    const phase = input.swimPhase ?? t * 4.5;
    const sL = Math.sin(phase);
    const cL = Math.cos(phase);
    const sR = Math.sin(phase + Math.PI);
    const cR = Math.cos(phase + Math.PI);
    const kick = Math.sin(phase * 2.0);
    const bodyRoll = sL * 0.20;
    const swimPitch = input.swimPitch ?? 1.34;

    out.rootYOffset = 0.96;
    out.rootZOffset = 0;
    out.rootPitch = swimPitch;
    out.rootRoll = bodyRoll;
    out.pelvisPitch = 0;
    out.pelvisYaw = -bodyRoll * 0.35;
    out.pelvisRoll = 0;
    out.spinePitch = -0.10;
    out.spineYaw = -bodyRoll * 0.40;
    out.spineRoll = 0;
    out.headPitch = -0.82;
    out.headYaw = bodyRoll * 0.42;
    out.headRoll = 0;
    out.thighLPitch = 0.08 + kick * 0.38;
    out.thighLRoll = 0.05;
    out.thighRPitch = 0.08 - kick * 0.38;
    out.thighRRoll = -0.05;
    out.kneeL = 0.22 + Math.max(0, kick) * 0.34;
    out.kneeR = 0.22 + Math.max(0, -kick) * 0.34;
    out.ankleL = 0.45;
    out.ankleR = 0.45;
    out.armLPitch = -(1.10 + cL * 1.55);
    out.armLYaw = 0;
    out.armLRoll = 0.22 + Math.max(0, sL) * 0.48;
    out.armRPitch = -(1.10 + cR * 1.55);
    out.armRYaw = 0;
    out.armRRoll = -(0.22 + Math.max(0, sR) * 0.48);
    out.elbowL = 0.26 + Math.max(0, sL) * 0.88;
    out.elbowR = 0.26 + Math.max(0, sR) * 0.88;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'dive') {
    const isMoving = input.speedRatio > 0.08 || Math.abs(input.verticalSpeed ?? 0) > 0.25;
    if (!isMoving) {
      const hover = Math.sin(t * 2.0);
      out.rootYOffset = 0.20 + hover * 0.06;
      out.rootZOffset = 0;
      out.rootPitch = 0.26;
      out.rootRoll = 0;
      out.pelvisPitch = 0;
      out.pelvisYaw = 0;
      out.pelvisRoll = 0;
      out.spinePitch = 0.04;
      out.spineYaw = 0;
      out.spineRoll = 0;
      out.headPitch = -0.18;
      out.headYaw = Math.sin(t * 0.7) * 0.14;
      out.headRoll = 0;
      out.thighLPitch = -0.32 + hover * 0.22;
      out.thighLRoll = 0.09;
      out.thighRPitch = -0.32 - hover * 0.22;
      out.thighRRoll = -0.09;
      out.kneeL = 0.52;
      out.kneeR = 0.52;
      out.ankleL = 0.35;
      out.ankleR = 0.35;
      out.armLPitch = -0.48 - Math.cos(t * 2.0) * 0.20;
      out.armLYaw = 0;
      out.armLRoll = 0.68 + hover * 0.16;
      out.armRPitch = -0.48 + Math.cos(t * 2.0) * 0.20;
      out.armRYaw = 0;
      out.armRRoll = -(0.68 - hover * 0.16);
      out.elbowL = 0.55;
      out.elbowR = 0.55;
      out.breathScale = 1.0;
      return;
    }

    const phase = input.swimPhase ?? t * 3.8;
    const glide = Math.sin(phase);
    const cosG = Math.cos(phase);
    const frogTuck = Math.max(0, -cosG);
    const divePitch = input.swimPitch ?? 1.48;

    out.rootYOffset = 0.92;
    out.rootZOffset = 0;
    out.rootPitch = divePitch;
    out.rootRoll = 0;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = -0.08 + glide * 0.08;
    out.spineYaw = 0;
    out.spineRoll = 0;
    out.headPitch = -0.68;
    out.headYaw = 0;
    out.headRoll = 0;
    out.thighLPitch = -0.05 - frogTuck * 0.76;
    out.thighLRoll = 0.08 + frogTuck * 0.34;
    out.thighRPitch = -0.05 - frogTuck * 0.76;
    out.thighRRoll = -(0.08 + frogTuck * 0.34);
    out.kneeL = 0.16 + frogTuck * 1.14;
    out.kneeR = 0.16 + frogTuck * 1.14;
    out.ankleL = 0.42;
    out.ankleR = 0.42;
    const armReach = 0.5 + 0.5 * cosG;
    const armOpen = Math.max(0, glide) * 0.88;
    out.armLPitch = -(0.55 + armReach * 1.85);
    out.armLYaw = 0;
    out.armLRoll = 0.14 + armOpen;
    out.armRPitch = -(0.55 + armReach * 1.85);
    out.armRYaw = 0;
    out.armRRoll = -(0.14 + armOpen);
    out.elbowL = 0.18 + (1 - armReach) * 0.80;
    out.elbowR = 0.18 + (1 - armReach) * 0.80;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'sit' || input.mode === 'passenger') {
    const breath = Math.sin(t * 1.8) * 0.025;
    const glance = Math.sin(t * 0.72) * 0.22 + lookYaw;
    out.rootYOffset = input.mode === 'passenger' ? -0.34 : -0.40;
    out.rootZOffset = 0.04;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = -0.08;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = -0.06 + breath;
    out.spineYaw = glance * 0.22;
    out.spineRoll = 0;
    out.headPitch = 0.04;
    out.headYaw = glance * 0.72;
    out.headRoll = 0;
    out.thighLPitch = -1.48;
    out.thighLRoll = 0.14;
    out.thighRPitch = -1.48;
    out.thighRRoll = -0.14;
    out.kneeL = 1.46;
    out.kneeR = 1.46;
    out.ankleL = 0.05;
    out.ankleR = 0.05;
    out.armLPitch = -0.40;
    out.armLYaw = 0;
    out.armLRoll = 0.14;
    out.armRPitch = -0.40;
    out.armRYaw = 0;
    out.armRRoll = -0.14;
    out.elbowL = 0.76;
    out.elbowR = 0.76;
    out.breathScale = 1.0 + breath * 0.5;
    return;
  }

  if (input.mode === 'drive') {
    const steer = input.steerAngle;
    out.rootYOffset = -0.34;
    out.rootZOffset = 0.04;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = -0.06;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = 0.06;
    out.spineYaw = steer * 0.14;
    out.spineRoll = -steer * 0.06;
    out.headPitch = -0.03;
    out.headYaw = steer * 0.28 + lookYaw * 0.4;
    out.headRoll = 0;
    out.thighLPitch = -1.36;
    out.thighLRoll = 0.14;
    out.thighRPitch = -1.36;
    out.thighRRoll = -0.14;
    out.kneeL = 1.24;
    out.kneeR = 1.24;
    out.ankleL = 0.14;
    out.ankleR = 0.14;
    out.armLPitch = -(0.96 - steer * 0.22);
    out.armLYaw = -0.12;
    out.armLRoll = 0.12;
    out.armRPitch = -(0.96 + steer * 0.22);
    out.armRYaw = 0.12;
    out.armRRoll = -0.12;
    out.elbowL = 0.62;
    out.elbowR = 0.62;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'rest') {
    // Calm horizontal resting / sleeping posture aligned along bed surface
    const breath = Math.sin(t * 1.15) * 0.022;
    out.rootYOffset = 0.16;
    out.rootZOffset = 0;
    out.rootPitch = -Math.PI * 0.48;
    out.rootRoll = 0;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = breath * 0.5;
    out.spineYaw = 0;
    out.spineRoll = 0;
    out.headPitch = 0.08;
    out.headYaw = Math.sin(t * 0.35) * 0.08;
    out.headRoll = 0.06;
    out.thighLPitch = -0.08;
    out.thighLRoll = 0.06;
    out.thighRPitch = -0.05;
    out.thighRRoll = -0.06;
    out.kneeL = 0.16;
    out.kneeR = 0.12;
    out.ankleL = 0.12;
    out.ankleR = 0.12;
    out.armLPitch = -0.22;
    out.armLYaw = -0.18;
    out.armLRoll = 0.18;
    out.armRPitch = -0.22;
    out.armRYaw = 0.18;
    out.armRRoll = -0.18;
    out.elbowL = 0.65;
    out.elbowR = 0.65;
    out.breathScale = 1.0 + breath;
    return;
  }

  if (input.mode === 'action_strike') {
    // Stylized non-graphic arcade martial forward strike pose
    const snap = Math.sin(Math.min(Math.PI, (t * 11.5) % Math.PI));
    out.rootYOffset = -0.06;
    out.rootZOffset = 0.08 * snap;
    out.rootPitch = 0.06;
    out.rootRoll = 0;
    out.pelvisPitch = 0.08;
    out.pelvisYaw = -0.45 * snap;
    out.pelvisRoll = 0;
    out.spinePitch = 0.16;
    out.spineYaw = -0.58 * snap;
    out.spineRoll = 0.08;
    out.headPitch = -0.12;
    out.headYaw = 0.42 * snap;
    out.headRoll = 0;
    out.thighLPitch = -0.48;
    out.thighLRoll = 0.12;
    out.thighRPitch = 0.34;
    out.thighRRoll = -0.12;
    out.kneeL = 0.56;
    out.kneeR = 0.38;
    out.ankleL = 0;
    out.ankleR = 0.18;
    // Right arm drives clean stylized forward punch; left arm holds balanced martial guard
    out.armLPitch = -0.78;
    out.armLYaw = -0.35;
    out.armLRoll = 0.24;
    out.armRPitch = -(1.42 + snap * 0.22);
    out.armRYaw = 0.12;
    out.armRRoll = -0.14;
    out.elbowL = 1.48;
    out.elbowR = 0.18;
    out.breathScale = 1.02;
    return;
  }

  if (input.mode === 'action_guard') {
    // Stylized defensive martial guard / block stance
    const pulse = Math.sin(t * 2.6) * 0.02;
    out.rootYOffset = -0.09 + pulse;
    out.rootZOffset = -0.04;
    out.rootPitch = 0.05;
    out.rootRoll = 0;
    out.pelvisPitch = 0.08;
    out.pelvisYaw = 0.24;
    out.pelvisRoll = 0;
    out.spinePitch = 0.14;
    out.spineYaw = -0.18;
    out.spineRoll = 0;
    out.headPitch = -0.10;
    out.headYaw = lookYaw * 0.5;
    out.headRoll = 0;
    out.thighLPitch = -0.36;
    out.thighLRoll = 0.14;
    out.thighRPitch = 0.24;
    out.thighRRoll = -0.14;
    out.kneeL = 0.48;
    out.kneeR = 0.44;
    out.ankleL = 0.08;
    out.ankleR = 0.08;
    out.armLPitch = -1.16;
    out.armLYaw = -0.42;
    out.armLRoll = 0.22;
    out.armRPitch = -1.18;
    out.armRYaw = 0.42;
    out.armRRoll = -0.22;
    out.elbowL = 1.62;
    out.elbowR = 1.62;
    out.breathScale = 1.0 + pulse;
    return;
  }

  if (input.mode === 'inactive') {
    // Non-graphic inactive state (character resting flat on ground awaiting respawn)
    out.rootYOffset = 0.12;
    out.rootZOffset = 0;
    out.rootPitch = -Math.PI * 0.49;
    out.rootRoll = 0.06;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = 0;
    out.spineYaw = 0;
    out.spineRoll = 0;
    out.headPitch = 0.06;
    out.headYaw = 0.18;
    out.headRoll = 0.12;
    out.thighLPitch = -0.04;
    out.thighLRoll = 0.12;
    out.thighRPitch = -0.04;
    out.thighRRoll = -0.12;
    out.kneeL = 0.10;
    out.kneeR = 0.10;
    out.ankleL = 0.14;
    out.ankleR = 0.14;
    out.armLPitch = -0.08;
    out.armLYaw = 0;
    out.armLRoll = 0.34;
    out.armRPitch = -0.08;
    out.armRYaw = 0;
    out.armRRoll = -0.34;
    out.elbowL = 0.28;
    out.elbowR = 0.28;
    out.breathScale = 1.0;
    return;
  }

  if (input.mode === 'work') {
    const variant = input.workVariant ?? 0;
    const pulse = Math.sin(t * 3.1);
    const slow = Math.sin(t * 1.4);
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.thighLPitch = -0.05;
    out.thighLRoll = 0.08;
    out.thighRPitch = 0.05;
    out.thighRRoll = -0.08;
    out.kneeL = 0.08;
    out.kneeR = 0.08;
    out.ankleL = 0;
    out.ankleR = 0;
    out.breathScale = 1.0;

    if (variant === 0) {
      // Inspecting / wrenching / checking equipment
      out.spinePitch = 0.16 + slow * 0.04;
      out.spineYaw = slow * 0.10;
      out.spineRoll = 0;
      out.headPitch = 0.20;
      out.headYaw = slow * 0.18 + lookYaw * 0.4;
      out.headRoll = 0;
      out.armLPitch = -0.78 + pulse * 0.14;
      out.armLYaw = -0.12;
      out.armLRoll = 0.14;
      out.armRPitch = -0.84 - pulse * 0.16;
      out.armRYaw = 0.12;
      out.armRRoll = -0.14;
      out.elbowL = 0.92 + pulse * 0.18;
      out.elbowR = 0.98 - pulse * 0.18;
    } else if (variant === 1) {
      // Tactical patrol / radio comms scan
      out.spinePitch = 0.04;
      out.spineYaw = slow * 0.14;
      out.spineRoll = 0;
      out.headPitch = -0.02;
      out.headYaw = Math.sin(t * 0.95) * 0.38 + lookYaw * 0.35;
      out.headRoll = 0;
      out.armLPitch = -0.30;
      out.armLYaw = 0;
      out.armLRoll = 0.10;
      out.armRPitch = -1.06 + pulse * 0.05;
      out.armRYaw = 0.18;
      out.armRRoll = -0.18;
      out.elbowL = 0.40;
      out.elbowR = 1.32;
    } else {
      // Athletic warmup / stretching
      const lift = 0.5 + 0.5 * Math.sin(t * 1.9);
      out.spinePitch = -0.06 + lift * 0.10;
      out.spineYaw = Math.sin(t * 0.9) * 0.18;
      out.spineRoll = 0;
      out.headPitch = -0.05;
      out.headYaw = lookYaw * 0.5;
      out.headRoll = 0;
      out.armLPitch = -(0.55 + lift * 0.85);
      out.armLYaw = 0;
      out.armLRoll = 0.28 + lift * 0.25;
      out.armRPitch = -(0.55 + lift * 0.85);
      out.armRYaw = 0;
      out.armRRoll = -(0.28 + lift * 0.25);
      out.elbowL = 0.35 + (1 - lift) * 0.35;
      out.elbowR = 0.35 + (1 - lift) * 0.35;
    }
    return;
  }

  if (input.mode === 'wave') {
    const waveOsc = Math.sin(t * 6.8);
    out.rootYOffset = 0;
    out.rootZOffset = 0;
    out.rootPitch = 0;
    out.rootRoll = 0;
    out.pelvisPitch = 0;
    out.pelvisYaw = 0;
    out.pelvisRoll = 0;
    out.spinePitch = 0.03;
    out.spineYaw = 0.06;
    out.spineRoll = -0.04;
    out.headPitch = -0.04;
    out.headYaw = lookYaw * 0.7;
    out.headRoll = 0.06;
    out.thighLPitch = -0.03;
    out.thighLRoll = 0.04;
    out.thighRPitch = 0.03;
    out.thighRRoll = -0.04;
    out.kneeL = 0.05;
    out.kneeR = 0.05;
    out.ankleL = 0;
    out.ankleR = 0;
    out.armLPitch = -0.06;
    out.armLYaw = 0;
    out.armLRoll = 0.10;
    out.armRPitch = -2.25;
    out.armRYaw = 0;
    out.armRRoll = -(0.34 + waveOsc * 0.28);
    out.elbowL = 0.18;
    out.elbowR = 0.45 + Math.abs(waveOsc) * 0.25;
    out.breathScale = 1.0;
    return;
  }

  // Default: Natural Idle Breathing & Subtle Weight Shift
  const breath = Math.sin(t * 2.1);
  const shift = Math.sin(t * 0.75);
  out.rootYOffset = -input.landingImpact * 0.15;
  out.rootZOffset = 0;
  out.rootPitch = 0;
  out.rootRoll = 0;
  out.pelvisPitch = 0;
  out.pelvisYaw = shift * 0.025;
  out.pelvisRoll = shift * 0.015;
  out.spinePitch = 0.025 + breath * 0.02;
  out.spineYaw = -shift * 0.02;
  out.spineRoll = -shift * 0.012;
  out.headPitch = -breath * 0.012;
  out.headYaw = Math.sin(t * 0.65) * 0.07 + lookYaw;
  out.headRoll = 0;
  out.thighLPitch = 0;
  out.thighLRoll = 0.035;
  out.thighRPitch = 0;
  out.thighRRoll = -0.035;
  out.kneeL = 0.04 + input.landingImpact * 0.28;
  out.kneeR = 0.04 + input.landingImpact * 0.28;
  out.ankleL = 0;
  out.ankleR = 0;
  out.armLPitch = -0.05 + breath * 0.025;
  out.armLYaw = 0;
  out.armLRoll = 0.08 + breath * 0.015;
  out.armRPitch = -0.05 + breath * 0.025;
  out.armRYaw = 0;
  out.armRRoll = -(0.08 + breath * 0.015);
  out.elbowL = 0.18;
  out.elbowR = 0.18;
  out.breathScale = 1.0 + breath * 0.018;
}

/**
 * Stateful per-character CMS controller: smoothly blends between ANY motion states
 * (idle <-> walk <-> sprint <-> jump <-> float <-> swim <-> dive <-> bike/atv/pilot/sit/work/wave)
 * using zero per-frame allocations.
 */
export class CharacterMotionController {
  public readonly pose: UnifiedHumanoidPose = createNeutralPose();
  private readonly targetPose: UnifiedHumanoidPose = createNeutralPose();
  private smoothRunBlend = 0;

  public reset(): void {
    const neutral = createNeutralPose();
    Object.assign(this.pose, neutral);
    Object.assign(this.targetPose, neutral);
    this.smoothRunBlend = 0;
  }

  public update(input: CMSMotionInput, delta: number): UnifiedHumanoidPose {
    const dt = Math.min(Math.max(delta, 0.001), 0.05);

    const targetRun =
      input.mode === 'move'
        ? input.isSprinting
          ? THREE.MathUtils.clamp((input.speedRatio - 0.35) / 0.55, 0.55, 1.0)
          : THREE.MathUtils.clamp((input.speedRatio - 0.55) / 0.45, 0, 0.28)
        : 0;
    this.smoothRunBlend = THREE.MathUtils.damp(this.smoothRunBlend, targetRun, 10.5, dt);

    evaluateUnifiedPose(input, this.targetPose, this.smoothRunBlend);

    // Snappy responsiveness during active locomotion/driving; silky cross-fade across state transitions
    const isActiveCycle = input.mode === 'move' || input.mode === 'swim' || input.mode === 'dive';
    const limbLambda = isActiveCycle ? 28.0 : 13.5;
    const rootLambda = isActiveCycle ? 16.0 : 11.0;
    const p = this.pose;
    const g = this.targetPose;

    p.rootYOffset = THREE.MathUtils.damp(p.rootYOffset, g.rootYOffset, rootLambda, dt);
    p.rootZOffset = THREE.MathUtils.damp(p.rootZOffset, g.rootZOffset, rootLambda, dt);
    p.rootPitch = THREE.MathUtils.damp(p.rootPitch, g.rootPitch, rootLambda, dt);
    p.rootRoll = THREE.MathUtils.damp(p.rootRoll, g.rootRoll, rootLambda, dt);

    p.pelvisPitch = THREE.MathUtils.damp(p.pelvisPitch, g.pelvisPitch, limbLambda, dt);
    p.pelvisYaw = THREE.MathUtils.damp(p.pelvisYaw, g.pelvisYaw, limbLambda, dt);
    p.pelvisRoll = THREE.MathUtils.damp(p.pelvisRoll, g.pelvisRoll, limbLambda, dt);
    p.spinePitch = THREE.MathUtils.damp(p.spinePitch, g.spinePitch, limbLambda, dt);
    p.spineYaw = THREE.MathUtils.damp(p.spineYaw, g.spineYaw, limbLambda, dt);
    p.spineRoll = THREE.MathUtils.damp(p.spineRoll, g.spineRoll, limbLambda, dt);
    p.headPitch = THREE.MathUtils.damp(p.headPitch, g.headPitch, limbLambda, dt);
    p.headYaw = THREE.MathUtils.damp(p.headYaw, g.headYaw, limbLambda, dt);
    p.headRoll = THREE.MathUtils.damp(p.headRoll, g.headRoll, limbLambda, dt);

    p.thighLPitch = THREE.MathUtils.damp(p.thighLPitch, g.thighLPitch, limbLambda, dt);
    p.thighLRoll = THREE.MathUtils.damp(p.thighLRoll, g.thighLRoll, limbLambda, dt);
    p.thighRPitch = THREE.MathUtils.damp(p.thighRPitch, g.thighRPitch, limbLambda, dt);
    p.thighRRoll = THREE.MathUtils.damp(p.thighRRoll, g.thighRRoll, limbLambda, dt);
    p.kneeL = THREE.MathUtils.damp(p.kneeL, g.kneeL, limbLambda, dt);
    p.kneeR = THREE.MathUtils.damp(p.kneeR, g.kneeR, limbLambda, dt);
    p.ankleL = THREE.MathUtils.damp(p.ankleL, g.ankleL, limbLambda, dt);
    p.ankleR = THREE.MathUtils.damp(p.ankleR, g.ankleR, limbLambda, dt);

    p.armLPitch = THREE.MathUtils.damp(p.armLPitch, g.armLPitch, limbLambda, dt);
    p.armLYaw = THREE.MathUtils.damp(p.armLYaw, g.armLYaw, limbLambda, dt);
    p.armLRoll = THREE.MathUtils.damp(p.armLRoll, g.armLRoll, limbLambda, dt);
    p.armRPitch = THREE.MathUtils.damp(p.armRPitch, g.armRPitch, limbLambda, dt);
    p.armRYaw = THREE.MathUtils.damp(p.armRYaw, g.armRYaw, limbLambda, dt);
    p.armRRoll = THREE.MathUtils.damp(p.armRRoll, g.armRRoll, limbLambda, dt);
    p.elbowL = THREE.MathUtils.damp(p.elbowL, g.elbowL, limbLambda, dt);
    p.elbowR = THREE.MathUtils.damp(p.elbowR, g.elbowR, limbLambda, dt);
    p.breathScale = THREE.MathUtils.damp(p.breathScale, g.breathScale, 8.0, dt);

    return p;
  }
}

// ============================================================================
// RIG ADAPTER 1: Classic Articulated Procedural Character
// ============================================================================

export function applyUnifiedPoseToClassicRig(classic: ClassicRigRefs, pose: UnifiedHumanoidPose): void {
  classic.rigGroup.position.set(0, pose.rootYOffset > 0.3 ? pose.rootYOffset : 0, pose.rootZOffset);
  classic.rigGroup.rotation.set(pose.rootPitch, 0, pose.rootRoll);

  const bobY = pose.rootYOffset <= 0.3 ? pose.rootYOffset : 0;
  classic.chestGroup.position.y = 1.0 + bobY;
  classic.chestGroup.scale.set(
    1.0 + (pose.breathScale - 1.0) * 0.5,
    pose.breathScale,
    1.0 + (pose.breathScale - 1.0) * 0.5
  );
  classic.chestGroup.rotation.set(pose.spinePitch, pose.spineYaw, pose.spineRoll);

  classic.headGroup.position.y = 0.85 + Math.max(0, bobY) * 0.45;
  classic.headGroup.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);

  classic.leftLegGroup.position.y = 0.95 + bobY * 0.75;
  classic.rightLegGroup.position.y = 0.95 + bobY * 0.75;
  classic.leftLegGroup.rotation.set(pose.thighLPitch, 0, -pose.thighLRoll);
  classic.rightLegGroup.rotation.set(pose.thighRPitch, 0, -pose.thighRRoll);
  classic.leftCalf.rotation.set(pose.kneeL, 0, 0);
  classic.rightCalf.rotation.set(pose.kneeR, 0, 0);

  // Note: ClassicRig places leftArmGroup at -X and rightArmGroup at +X, so invert Z roll to flare arms outward
  classic.leftArmGroup.rotation.set(pose.armLPitch, pose.armLYaw, -pose.armLRoll);
  classic.rightArmGroup.rotation.set(pose.armRPitch, pose.armRYaw, -pose.armRRoll);
  classic.leftForearm.rotation.set(-pose.elbowL, 0, 0);
  classic.rightForearm.rotation.set(-pose.elbowR, 0, 0);
}

// ============================================================================
// RIG ADAPTER 2: Universal Skinned GLTF/GLB Skeleton Binding
// Uses exact Bind-Pose Model-Space Quaternion Conjugation:
//   qBoneLocal = parentBindWorldInv * qModelDelta * parentBindWorld * restQuat
// Guarantees 100% anatomically accurate world-space motion across ANY Blender,
// Mixamo, Sketchfab, or custom rig (including Luffy's 452-bone Blender rig!).
// ============================================================================

const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

const _qTmpA = new THREE.Quaternion();
const _qTmpB = new THREE.Quaternion();
const _qTmpC = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const _vPosA = new THREE.Vector3();
const _vPosB = new THREE.Vector3();
const _vDir = new THREE.Vector3();

function makeBindBone(bone: THREE.Bone | null): CMSBindBone | null {
  if (!bone) return null;
  const parentBindWorldQuat = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentBindWorldQuat);
  }
  return {
    bone,
    restQuat: bone.quaternion.clone(),
    restPos: bone.position.clone(),
    parentBindWorldQuat,
    parentBindWorldInv: parentBindWorldQuat.clone().invert(),
  };
}

/**
 * Applies a normalized model-space delta rotation `qModelDelta` to a bound bone
 * using exact parent-space conjugation so Blender/Mixamo bone rolls NEVER twist or invert axes!
 */
function applyModelDelta(bind: CMSBindBone | null, qModelDelta: THREE.Quaternion): void {
  if (!bind) return;
  bind.bone.quaternion
    .copy(bind.parentBindWorldInv)
    .multiply(qModelDelta)
    .multiply(bind.parentBindWorldQuat)
    .multiply(bind.restQuat);
}

function setModelEulerDelta(bind: CMSBindBone | null, rx: number, ry: number, rz: number): void {
  if (!bind) return;
  _qEuler.set(rx, ry, rz, 'YXZ');
  _qDelta.setFromEuler(_qEuler);
  applyModelDelta(bind, _qDelta);
}

/**
 * Captures bind-pose world transforms for ALL driven skeleton bones after the model
 * has been normalized to stand at y=0 facing +Z with +Y up.
 * For `luffy.glb`, automatically re-attaches the detached Blender IK wrist & ankle chains
 * directly onto their true FK elbow and knee bones so hands and feet NEVER float or stretch!
 */
export function captureCMSSkeletonBinding(
  root: THREE.Group,
  bones: {
    pelvis?: THREE.Bone | null;
    spine?: THREE.Bone | null;
    chest?: THREE.Bone | null;
    neck?: THREE.Bone | null;
    head?: THREE.Bone | null;
    thighL?: THREE.Bone | null;
    thighR?: THREE.Bone | null;
    kneeL?: THREE.Bone | null;
    kneeR?: THREE.Bone | null;
    ankleL?: THREE.Bone | null;
    ankleR?: THREE.Bone | null;
    shoulderL?: THREE.Bone | null;
    shoulderR?: THREE.Bone | null;
    upperArmL?: THREE.Bone | null;
    upperArmR?: THREE.Bone | null;
    lowerArmL?: THREE.Bone | null;
    lowerArmR?: THREE.Bone | null;
    wristL?: THREE.Bone | null;
    wristR?: THREE.Bone | null;
    ankleRootL?: THREE.Bone | null;
    ankleRootR?: THREE.Bone | null;
  },
  isLuffyRig: boolean
): CMSSkeletonBinding {
  // Ensure bind-pose world matrices are completely up-to-date before re-attaching IK chains
  root.updateMatrixWorld(true);

  if (isLuffyRig) {
    // CRITICAL LUFFY RIG FIX:
    // In luffy.glb, Blender exported wrist.L/R under arm.ctrl.l/r (sibling of elbow!)
    // and ankle.L.004/R.004 under root ground (detached from knee.L/R!).
    // Re-attaching them at bind pose via .attach() preserves their EXACT bind-pose matrixWorld
    // (zero mesh distortion at rest!) while locking hands & sandals solidly onto FK elbows & knees!
    if (bones.lowerArmL && bones.wristL && bones.wristL.parent !== bones.lowerArmL) {
      bones.lowerArmL.attach(bones.wristL);
    }
    if (bones.lowerArmR && bones.wristR && bones.wristR.parent !== bones.lowerArmR) {
      bones.lowerArmR.attach(bones.wristR);
    }
    if (bones.kneeL && bones.ankleRootL && bones.ankleRootL.parent !== bones.kneeL) {
      bones.kneeL.attach(bones.ankleRootL);
    }
    if (bones.kneeR && bones.ankleRootR && bones.ankleRootR.parent !== bones.kneeR) {
      bones.kneeR.attach(bones.ankleRootR);
    }
    root.updateMatrixWorld(true);
  }

  // Automatically measure each character's actual bind-pose arm angle from straight-down (-Y)
  // so T-pose, A-pose, and relaxed-pose models all map identically to our unified CMS pose!
  const measureArmOutAngle = (
    upper: THREE.Bone | null | undefined,
    lower: THREE.Bone | null | undefined,
    fallback: number
  ): number => {
    if (!upper || !lower) return fallback;
    upper.getWorldPosition(_vPosA);
    lower.getWorldPosition(_vPosB);
    _vDir.subVectors(_vPosB, _vPosA);
    if (_vDir.lengthSq() < 1e-5) return fallback;
    _vDir.normalize();
    // Angle around +Z from straight down (0, -1, 0) toward +X (left) or -X (right)
    return Math.atan2(_vDir.x, -_vDir.y);
  };

  const restArmOutL = measureArmOutAngle(bones.upperArmL, bones.lowerArmL, isLuffyRig ? Math.PI * 0.48 : 0.85);
  const restArmOutR = measureArmOutAngle(bones.upperArmR, bones.lowerArmR, isLuffyRig ? -Math.PI * 0.48 : -0.85);

  const qRestToDownL = new THREE.Quaternion().setFromAxisAngle(_axisZ, -restArmOutL);
  const qRestToDownInvL = qRestToDownL.clone().invert();
  const qRestToDownR = new THREE.Quaternion().setFromAxisAngle(_axisZ, -restArmOutR);
  const qRestToDownInvR = qRestToDownR.clone().invert();

  // Compute model-space scale of pelvis so rootYOffset moves the model in accurate meters
  let pelvisUnitScale = 1.0;
  if (bones.pelvis && bones.pelvis.parent) {
    bones.pelvis.parent.getWorldScale(_vDir);
    pelvisUnitScale = Math.max(0.001, Math.abs(_vDir.y));
  }

  return {
    pelvis: makeBindBone(bones.pelvis ?? null),
    spine: makeBindBone(bones.spine ?? null),
    chest: makeBindBone(bones.chest ?? null),
    neck: makeBindBone(bones.neck ?? null),
    head: makeBindBone(bones.head ?? null),
    thighL: makeBindBone(bones.thighL ?? null),
    thighR: makeBindBone(bones.thighR ?? null),
    kneeL: makeBindBone(bones.kneeL ?? null),
    kneeR: makeBindBone(bones.kneeR ?? null),
    ankleL: makeBindBone(bones.ankleL ?? null),
    ankleR: makeBindBone(bones.ankleR ?? null),
    shoulderL: makeBindBone(bones.shoulderL ?? null),
    shoulderR: makeBindBone(bones.shoulderR ?? null),
    upperArmL: makeBindBone(bones.upperArmL ?? null),
    upperArmR: makeBindBone(bones.upperArmR ?? null),
    lowerArmL: makeBindBone(bones.lowerArmL ?? null),
    lowerArmR: makeBindBone(bones.lowerArmR ?? null),
    restArmOutL,
    restArmOutR,
    qRestToDownL,
    qRestToDownInvL,
    qRestToDownR,
    qRestToDownInvR,
    pelvisUnitScale,
    isLuffyRig,
  };
}

/**
 * Applies the single `UnifiedHumanoidPose` onto ANY bound GLTF/GLB skeleton
 * (Luffy, Wano Luffy, Maxim, Black Squad Soldier) with exact world-space kinematics.
 */
export function applyUnifiedPoseToSkeleton(
  root: THREE.Group,
  binding: CMSSkeletonBinding,
  pose: UnifiedHumanoidPose
): void {
  // 1. Root aquatic / sitting / stride-bob offsets
  root.position.set(0, pose.rootYOffset, pose.rootZOffset);
  root.rotation.set(pose.rootPitch, 0, pose.rootRoll);

  // 2. Axial chain: Pelvis -> Spine -> Chest -> Neck/Head
  setModelEulerDelta(binding.pelvis, pose.pelvisPitch, pose.pelvisYaw, pose.pelvisRoll);

  const hasChest = Boolean(binding.chest && binding.chest !== binding.spine);
  const spineShare = hasChest ? 0.55 : 1.0;
  setModelEulerDelta(
    binding.spine,
    pose.spinePitch * spineShare,
    pose.spineYaw * spineShare,
    pose.spineRoll * spineShare
  );
  if (hasChest) {
    setModelEulerDelta(
      binding.chest,
      pose.spinePitch * 0.45,
      pose.spineYaw * 0.45,
      pose.spineRoll * 0.45
    );
  }

  const hasNeck = Boolean(binding.neck && binding.neck !== binding.head);
  if (hasNeck) {
    setModelEulerDelta(binding.neck, pose.headPitch * 0.4, pose.headYaw * 0.4, pose.headRoll * 0.4);
    setModelEulerDelta(binding.head, pose.headPitch * 0.6, pose.headYaw * 0.6, pose.headRoll * 0.6);
  } else {
    setModelEulerDelta(binding.head ?? binding.neck, pose.headPitch, pose.headYaw, pose.headRoll);
  }

  // 3. Lower limbs: Thigh -> Knee -> Ankle (straight-down bind pose in model space)
  setModelEulerDelta(binding.thighL, pose.thighLPitch, 0, pose.thighLRoll);
  setModelEulerDelta(binding.thighR, pose.thighRPitch, 0, pose.thighRRoll);
  setModelEulerDelta(binding.kneeL, pose.kneeL, 0, 0);
  setModelEulerDelta(binding.kneeR, pose.kneeR, 0, 0);
  if (binding.ankleL) setModelEulerDelta(binding.ankleL, pose.ankleL, 0, 0);
  if (binding.ankleR) setModelEulerDelta(binding.ankleR, pose.ankleR, 0, 0);

  // 4. Upper limbs: Lower from measured T-pose/A-pose to neutral down (-Y), then apply unified shoulder & elbow flexion!
  //    qUpperModel = (qOut * qYaw * qPitch) * qRestToDown
  //    qElbowInBindFrame = qRestToDownInv * rotX(-elbow) * qRestToDown
  if (binding.shoulderL) {
    setModelEulerDelta(binding.shoulderL, pose.armLPitch * 0.08, 0, 0);
  }
  if (binding.upperArmL) {
    _qTmpA.setFromAxisAngle(_axisZ, pose.armLRoll);
    _qTmpB.setFromAxisAngle(_axisY, pose.armLYaw);
    _qTmpC.setFromAxisAngle(_axisX, pose.armLPitch);
    _qDelta
      .copy(_qTmpA)
      .multiply(_qTmpB)
      .multiply(_qTmpC)
      .multiply(binding.qRestToDownL);
    applyModelDelta(binding.upperArmL, _qDelta);
  }
  if (binding.lowerArmL) {
    _qTmpA.setFromAxisAngle(_axisX, -pose.elbowL);
    _qDelta.copy(binding.qRestToDownInvL).multiply(_qTmpA).multiply(binding.qRestToDownL);
    applyModelDelta(binding.lowerArmL, _qDelta);
  }

  if (binding.shoulderR) {
    setModelEulerDelta(binding.shoulderR, pose.armRPitch * 0.08, 0, 0);
  }
  if (binding.upperArmR) {
    _qTmpA.setFromAxisAngle(_axisZ, pose.armRRoll);
    _qTmpB.setFromAxisAngle(_axisY, pose.armRYaw);
    _qTmpC.setFromAxisAngle(_axisX, pose.armRPitch);
    _qDelta
      .copy(_qTmpA)
      .multiply(_qTmpB)
      .multiply(_qTmpC)
      .multiply(binding.qRestToDownR);
    applyModelDelta(binding.upperArmR, _qDelta);
  }
  if (binding.lowerArmR) {
    _qTmpA.setFromAxisAngle(_axisX, -pose.elbowR);
    _qDelta.copy(binding.qRestToDownInvR).multiply(_qTmpA).multiply(binding.qRestToDownR);
    applyModelDelta(binding.lowerArmR, _qDelta);
  }
}

// ============================================================================
// RIG ADAPTER 3: Anatomical Auto-Skinner for Static Multi-Mesh Humanoids
// Automatically builds a 14-bone THREE.Skeleton and smooth GPU-skinned weights
// for unrigged GLTF/GLB characters (`luffy_wano`, `maxim`, `soldier`) so ALL
// characters share the exact same realistic human walk, run, swim, sit & ride CMS!
// ============================================================================

const BONE_PELVIS = 0;
const BONE_SPINE = 1;
const BONE_CHEST = 2;
const BONE_HEAD = 3;
const BONE_THIGH_L = 4;
const BONE_KNEE_L = 5;
const BONE_ANKLE_L = 6;
const BONE_THIGH_R = 7;
const BONE_KNEE_R = 8;
const BONE_ANKLE_R = 9;
const BONE_UPPER_ARM_L = 10;
const BONE_LOWER_ARM_L = 11;
const BONE_UPPER_ARM_R = 12;
const BONE_LOWER_ARM_R = 13;

interface AutoRigLandmarks {
  hipY: number;
  hipZ: number;
  spineY: number;
  chestY: number;
  headY: number;
  hipX: number;
  thighY: number;
  kneeY: number;
  ankleY: number;
  shoulderX: number;
  shoulderY: number;
  shoulderZ: number;
  elbowX: number;
  elbowY: number;
  handX: number;
  handY: number;
  isAPose: boolean;
}

function getLandmarksForStaticModel(id: string): AutoRigLandmarks {
  if (id === 'luffy_wano') {
    return {
      hipY: 0.94,
      hipZ: 0.06,
      spineY: 1.12,
      chestY: 1.32,
      headY: 1.48,
      hipX: 0.08,
      thighY: 0.88,
      kneeY: 0.45,
      ankleY: 0.09,
      shoulderX: 0.16,
      shoulderY: 1.39,
      shoulderZ: 0.045,
      elbowX: 0.45,
      elbowY: 1.39,
      handX: 0.80,
      handY: 1.39,
      isAPose: false,
    };
  }
  if (id === 'maxim') {
    return {
      hipY: 0.95,
      hipZ: 0.0,
      spineY: 1.11,
      chestY: 1.30,
      headY: 1.50,
      hipX: 0.095,
      thighY: 0.91,
      kneeY: 0.49,
      ankleY: 0.10,
      shoulderX: 0.19,
      shoulderY: 1.41,
      shoulderZ: 0.0,
      elbowX: 0.31,
      elbowY: 1.13,
      handX: 0.43,
      handY: 0.78,
      isAPose: true,
    };
  }
  if (id === 'sharu') {
    // Uploaded sheru_bhai.glb (normalized H=1.84m, horizontal T-pose arms at y~0.765*H = 1.41m)
    return {
      hipY: 0.94,
      hipZ: 0.0,
      spineY: 1.12,
      chestY: 1.32,
      headY: 1.54,
      hipX: 0.095,
      thighY: 0.90,
      kneeY: 0.48,
      ankleY: 0.09,
      shoulderX: 0.20,
      shoulderY: 1.41,
      shoulderZ: 0.0,
      elbowX: 0.49,
      elbowY: 1.41,
      handX: 0.80,
      handY: 1.41,
      isAPose: false,
    };
  }
  // Default / Black Squad Operator (`soldier`, H=1.84m, T-pose)
  return {
    hipY: 0.96,
    hipZ: 0.0,
    spineY: 1.12,
    chestY: 1.32,
    headY: 1.54,
    hipX: 0.105,
    thighY: 0.92,
    kneeY: 0.50,
    ankleY: 0.11,
    shoulderX: 0.20,
    shoulderY: 1.44,
    shoulderZ: -0.01,
    elbowX: 0.50,
    elbowY: 1.44,
    handX: 0.84,
    handY: 1.44,
    isAPose: false,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes clean, normalized 4-bone skin weights for a single vertex in normalized
 * character root space (+Y up, +Z forward, +X character left, feet at y=0).
 */
function computeVertexWeights(
  x: number,
  y: number,
  lm: AutoRigLandmarks,
  modelId: string,
  meshName: string,
  outIdx: [number, number, number, number],
  outW: [number, number, number, number]
): void {
  const n = meshName.toLowerCase();

  // Accumulate up to 4 weighted bone influences
  let count = 0;
  const add = (boneIdx: number, w: number) => {
    if (w <= 0.0001) return;
    for (let i = 0; i < count; i++) {
      if (outIdx[i] === boneIdx) {
        outW[i] += w;
        return;
      }
    }
    if (count < 4) {
      outIdx[count] = boneIdx;
      outW[count] = w;
      count++;
    } else {
      // Replace smallest influence if new weight is larger
      let minI = 0;
      for (let i = 1; i < 4; i++) {
        if (outW[i] < outW[minI]) minI = i;
      }
      if (w > outW[minI]) {
        outIdx[minI] = boneIdx;
        outW[minI] = w;
      }
    }
  };

  const assignLeg = (isLeft: boolean, weightScale = 1.0) => {
    const bThigh = isLeft ? BONE_THIGH_L : BONE_THIGH_R;
    const bKnee = isLeft ? BONE_KNEE_L : BONE_KNEE_R;
    const bAnkle = isLeft ? BONE_ANKLE_L : BONE_ANKLE_R;

    if (y >= lm.thighY - 0.02) {
      const tPelvis = smoothstep(lm.thighY - 0.02, lm.hipY + 0.06, y);
      add(BONE_PELVIS, tPelvis * weightScale);
      add(bThigh, (1 - tPelvis) * weightScale);
    } else if (y > lm.kneeY + 0.07) {
      add(bThigh, weightScale);
    } else if (y > lm.kneeY - 0.07) {
      const t = smoothstep(lm.kneeY - 0.07, lm.kneeY + 0.07, y);
      add(bThigh, t * weightScale);
      add(bKnee, (1 - t) * weightScale);
    } else if (y > lm.ankleY + 0.035) {
      add(bKnee, weightScale);
    } else if (y > lm.ankleY - 0.035) {
      const t = smoothstep(lm.ankleY - 0.035, lm.ankleY + 0.035, y);
      add(bKnee, t * weightScale);
      add(bAnkle, (1 - t) * weightScale);
    } else {
      add(bAnkle, weightScale);
    }
  };

  const assignArm = (isLeft: boolean) => {
    const bUpper = isLeft ? BONE_UPPER_ARM_L : BONE_UPPER_ARM_R;
    const bLower = isLeft ? BONE_LOWER_ARM_L : BONE_LOWER_ARM_R;
    const ax = Math.abs(x);

    if (lm.isAPose) {
      // Project onto shoulder -> hand segment for clean A-pose arm parameter t ∈ [0, 1]
      const dx = lm.handX - lm.shoulderX;
      const dy = lm.handY - lm.shoulderY;
      const lenSq = dx * dx + dy * dy;
      const tArm = ((ax - lm.shoulderX) * dx + (y - lm.shoulderY) * dy) / Math.max(0.0001, lenSq);
      const tElbow = ((lm.elbowX - lm.shoulderX) * dx + (lm.elbowY - lm.shoulderY) * dy) / Math.max(0.0001, lenSq);

      if (tArm < 0.14) {
        const blend = smoothstep(-0.04, 0.14, tArm);
        add(BONE_CHEST, 1 - blend);
        add(bUpper, blend);
      } else if (tArm < tElbow - 0.10) {
        add(bUpper, 1);
      } else if (tArm < tElbow + 0.10) {
        const blend = smoothstep(tElbow - 0.10, tElbow + 0.10, tArm);
        add(bUpper, 1 - blend);
        add(bLower, blend);
      } else {
        add(bLower, 1);
      }
    } else {
      // Horizontal T-pose arm along ±X
      if (ax < lm.shoulderX + 0.04) {
        const blend = smoothstep(lm.shoulderX - 0.03, lm.shoulderX + 0.04, ax);
        add(BONE_CHEST, 1 - blend);
        add(bUpper, blend);
      } else if (ax < lm.elbowX - 0.06) {
        add(bUpper, 1);
      } else if (ax < lm.elbowX + 0.06) {
        const blend = smoothstep(lm.elbowX - 0.06, lm.elbowX + 0.06, ax);
        add(bUpper, 1 - blend);
        add(bLower, blend);
      } else {
        add(bLower, 1);
      }
    }
  };

  const assignTorsoAndHead = () => {
    if (y >= lm.headY + 0.04) {
      add(BONE_HEAD, 1);
    } else if (y >= lm.headY - 0.05) {
      const t = smoothstep(lm.headY - 0.05, lm.headY + 0.04, y);
      add(BONE_HEAD, t);
      add(BONE_CHEST, 1 - t);
    } else if (y >= lm.chestY) {
      const t = smoothstep(lm.chestY - 0.06, lm.chestY + 0.06, y);
      add(BONE_CHEST, t);
      add(BONE_SPINE, 1 - t);
    } else if (y >= lm.spineY - 0.05) {
      const t = smoothstep(lm.spineY - 0.05, lm.chestY, y);
      add(BONE_CHEST, t * 0.5);
      add(BONE_SPINE, 1 - t * 0.5);
    } else if (y >= lm.hipY - 0.05) {
      const t = smoothstep(lm.hipY - 0.05, lm.spineY, y);
      add(BONE_SPINE, t);
      add(BONE_PELVIS, 1 - t);
    } else {
      add(BONE_PELVIS, 1);
    }
  };

  // --- MODEL-SPECIFIC PART-AWARE RULES (ZERO CROSS-LIMB BLEED!) ---
  if (modelId === 'luffy_wano') {
    if (n.includes('arm_left') || n.includes('sleeve_left')) {
      assignArm(true);
    } else if (n.includes('arm_right') || n.includes('sleeve_right')) {
      assignArm(false);
    } else if (n.includes('legl') || n.includes('sandall')) {
      assignLeg(true);
    } else if (n.includes('legr') || n.includes('sandalr')) {
      assignLeg(false);
    } else if (n.includes('face') || n.includes('eye') || n.includes('teeth') || n.includes('hair')) {
      add(BONE_HEAD, 1);
    } else if (n.includes('backhat')) {
      add(BONE_CHEST, 1);
    } else if (n.includes('katana') && !n.includes('wrap')) {
      add(BONE_PELVIS, 1);
    } else if (n.includes('kimono_lower')) {
      // Skirt flares naturally over striding thighs while waist stays locked to pelvis
      if (y >= 0.86) {
        add(BONE_PELVIS, 1);
      } else {
        const pelvisMix = smoothstep(0.62, 0.88, y);
        const legMix = 1 - pelvisMix;
        const leftFrac = smoothstep(-0.075, 0.075, x);
        const rightFrac = 1 - leftFrac;
        add(BONE_PELVIS, pelvisMix);
        if (leftFrac > 0.01) assignLeg(true, legMix * leftFrac);
        if (rightFrac > 0.01) assignLeg(false, legMix * rightFrac);
      }
    } else {
      assignTorsoAndHead();
    }
  } else if (modelId === 'soldier') {
    if (n.includes('polysurface289') || n.includes('polysurface186')) {
      // Helmet & Head meshes
      if (y < 1.50) {
        const t = smoothstep(1.44, 1.52, y);
        add(BONE_HEAD, t);
        add(BONE_CHEST, 1 - t);
      } else {
        add(BONE_HEAD, 1);
      }
    } else if (n.includes('polysurface363')) {
      // Tactical Vest + Pants + Boots (ZERO arm vertices in this mesh!)
      if (y < lm.thighY - 0.02) {
        const leftFrac = smoothstep(-0.035, 0.035, x);
        if (leftFrac >= 0.99) assignLeg(true, 1);
        else if (leftFrac <= 0.01) assignLeg(false, 1);
        else {
          assignLeg(true, leftFrac);
          assignLeg(false, 1 - leftFrac);
        }
      } else if (y < lm.hipY + 0.05) {
        const pMix = smoothstep(lm.thighY - 0.02, lm.hipY + 0.05, y);
        add(BONE_PELVIS, pMix);
        assignLeg(x >= 0, 1 - pMix);
      } else {
        assignTorsoAndHead();
      }
    } else {
      // polySurface180: Jacket + BOTH T-pose arms
      if (y >= 1.24 && Math.abs(x) >= lm.shoulderX - 0.02) {
        assignArm(x >= 0);
      } else {
        assignTorsoAndHead();
      }
    }
  } else if (modelId === 'maxim') {
    if (n.includes('mesh_0033')) {
      // Hair
      add(BONE_HEAD, 1);
    } else if (n.includes('mesh_0001')) {
      // Shoes
      assignLeg(x >= 0, 1);
    } else if (n.includes('mesh_0002')) {
      // Pants & Legs (ZERO arm vertices!)
      if (y < lm.thighY - 0.02) {
        const leftFrac = smoothstep(-0.035, 0.035, x);
        if (leftFrac >= 0.99) assignLeg(true, 1);
        else if (leftFrac <= 0.01) assignLeg(false, 1);
        else {
          assignLeg(true, leftFrac);
          assignLeg(false, 1 - leftFrac);
        }
      } else {
        const pMix = smoothstep(lm.thighY - 0.02, lm.hipY + 0.06, y);
        add(BONE_PELVIS, pMix);
        assignLeg(x >= 0, 1 - pMix);
      }
    } else {
      // Jacket (`Mesh_0003`) & Skin (`Mesh_0000`): cleanly separate A-pose arms from torso & legs!
      // For Maxim's 21° A-pose, at any y ∈ [0.68, 1.46], compute expected arm centerline X:
      const armT = THREE.MathUtils.clamp((lm.shoulderY - y) / Math.max(0.01, lm.shoulderY - lm.handY), 0, 1);
      const armCenterX = lm.shoulderX + (lm.handX - lm.shoulderX) * armT;
      // Boundary between torso side (~0.165) and inner arm surface (~armCenterX - 0.065)
      const armThresholdX = Math.max(0.175, armCenterX - 0.085);

      if (y >= 0.66 && y <= 1.48 && Math.abs(x) >= armThresholdX) {
        assignArm(x >= 0);
      } else if (y < lm.thighY - 0.02) {
        const leftFrac = smoothstep(-0.035, 0.035, x);
        if (leftFrac >= 0.99) assignLeg(true, 1);
        else if (leftFrac <= 0.01) assignLeg(false, 1);
        else {
          assignLeg(true, leftFrac);
          assignLeg(false, 1 - leftFrac);
        }
      } else {
        assignTorsoAndHead();
      }
    }
  } else {
    // Generic fallback humanoid auto-skinning
    if (y >= lm.shoulderY - 0.16 && Math.abs(x) >= lm.shoulderX) {
      assignArm(x >= 0);
    } else if (y < lm.thighY) {
      assignLeg(x >= 0, 1);
    } else {
      assignTorsoAndHead();
    }
  }

  // Normalize weights strictly to 1.0 (guaranteeing zero NaN / zero collapsed vertices)
  if (count === 0) {
    outIdx[0] = BONE_PELVIS;
    outW[0] = 1;
    count = 1;
  }
  let sum = 0;
  for (let i = 0; i < count; i++) sum += outW[i];
  const invSum = sum > 0 ? 1 / sum : 1;
  for (let i = 0; i < count; i++) outW[i] *= invSum;
  for (let i = count; i < 4; i++) {
    outIdx[i] = 0;
    outW[i] = 0;
  }
}

/**
 * Automatically converts ANY unrigged static GLTF/GLB humanoid (`luffy_wano`, `maxim`, `soldier`)
 * into a smooth 14-bone GPU-skinned character bound directly into the Unified CMS!
 */
export function autoSkinStaticHumanoid(
  root: THREE.Group,
  modelRoot: THREE.Object3D,
  modelId: string
): CMSSkeletonBinding | null {
  root.updateMatrixWorld(true);

  const lm = getLandmarksForStaticModel(modelId);

  // 1. Build clean 14-bone humanoid skeleton directly in normalized `root` space
  const bones: THREE.Bone[] = new Array(14);
  const mkBone = (idx: number, name: string, px: number, py: number, pz: number, parent?: THREE.Object3D) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(px, py, pz);
    (parent ?? root).add(b);
    bones[idx] = b;
    return b;
  };

  const pelvis = mkBone(BONE_PELVIS, 'CMS_Pelvis', 0, lm.hipY, lm.hipZ, root);
  const spine = mkBone(BONE_SPINE, 'CMS_Spine', 0, lm.spineY - lm.hipY, 0, pelvis);
  const chest = mkBone(BONE_CHEST, 'CMS_Chest', 0, lm.chestY - lm.spineY, 0, spine);
  const head = mkBone(BONE_HEAD, 'CMS_Head', 0, lm.headY - lm.chestY, 0, chest);

  const thighL = mkBone(BONE_THIGH_L, 'CMS_ThighL', lm.hipX, lm.thighY - lm.hipY, 0, pelvis);
  const kneeL = mkBone(BONE_KNEE_L, 'CMS_KneeL', 0, lm.kneeY - lm.thighY, 0, thighL);
  const ankleL = mkBone(BONE_ANKLE_L, 'CMS_AnkleL', 0, lm.ankleY - lm.kneeY, 0, kneeL);

  const thighR = mkBone(BONE_THIGH_R, 'CMS_ThighR', -lm.hipX, lm.thighY - lm.hipY, 0, pelvis);
  const kneeR = mkBone(BONE_KNEE_R, 'CMS_KneeR', 0, lm.kneeY - lm.thighY, 0, thighR);
  const ankleR = mkBone(BONE_ANKLE_R, 'CMS_AnkleR', 0, lm.ankleY - lm.kneeY, 0, kneeR);

  const upperArmL = mkBone(
    BONE_UPPER_ARM_L,
    'CMS_UpperArmL',
    lm.shoulderX,
    lm.shoulderY - lm.chestY,
    lm.shoulderZ - lm.hipZ,
    chest
  );
  const lowerArmL = mkBone(
    BONE_LOWER_ARM_L,
    'CMS_LowerArmL',
    lm.elbowX - lm.shoulderX,
    lm.elbowY - lm.shoulderY,
    0,
    upperArmL
  );

  const upperArmR = mkBone(
    BONE_UPPER_ARM_R,
    'CMS_UpperArmR',
    -lm.shoulderX,
    lm.shoulderY - lm.chestY,
    lm.shoulderZ - lm.hipZ,
    chest
  );
  const lowerArmR = mkBone(
    BONE_LOWER_ARM_R,
    'CMS_LowerArmR',
    -(lm.elbowX - lm.shoulderX),
    lm.elbowY - lm.shoulderY,
    0,
    upperArmR
  );

  root.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  // 2. Convert every visible static Mesh inside `modelRoot` into a GPU SkinnedMesh
  const staticMeshes: THREE.Mesh[] = [];
  modelRoot.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && m.visible && m.geometry) {
      staticMeshes.push(m);
    }
  });

  if (staticMeshes.length === 0) return null;

  const invRoot = root.matrixWorld.clone().invert();
  const mMeshToRoot = new THREE.Matrix4();
  const vRoot = new THREE.Vector3();
  const tmpIdx: [number, number, number, number] = [0, 0, 0, 0];
  const tmpW: [number, number, number, number] = [1, 0, 0, 0];

  for (let i = 0; i < staticMeshes.length; i++) {
    const mesh = staticMeshes[i];
    const parent = mesh.parent;
    if (!parent) continue;

    mMeshToRoot.multiplyMatrices(invRoot, mesh.matrixWorld);

    const geo = mesh.geometry.clone();
    const posAttr = geo.attributes.position;
    if (!posAttr) continue;

    const vCount = posAttr.count;
    const skinIndices = new Uint16Array(vCount * 4);
    const skinWeights = new Float32Array(vCount * 4);
    const meshHint = `${mesh.name} ${parent.name}`;

    for (let vi = 0; vi < vCount; vi++) {
      vRoot.fromBufferAttribute(posAttr, vi).applyMatrix4(mMeshToRoot);
      computeVertexWeights(vRoot.x, vRoot.y, lm, modelId, meshHint, tmpIdx, tmpW);
      const o = vi * 4;
      skinIndices[o] = tmpIdx[0];
      skinIndices[o + 1] = tmpIdx[1];
      skinIndices[o + 2] = tmpIdx[2];
      skinIndices[o + 3] = tmpIdx[3];
      skinWeights[o] = tmpW[0];
      skinWeights[o + 1] = tmpW[1];
      skinWeights[o + 2] = tmpW[2];
      skinWeights[o + 3] = tmpW[3];
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const skinned = new THREE.SkinnedMesh(geo, mesh.material);
    skinned.name = mesh.name;
    skinned.position.copy(mesh.position);
    skinned.quaternion.copy(mesh.quaternion);
    skinned.scale.copy(mesh.scale);
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;
    skinned.frustumCulled = false;

    parent.add(skinned);
    parent.remove(mesh);
    skinned.updateMatrixWorld(true);
    skinned.bind(skeleton, skinned.matrixWorld);
  }

  root.updateMatrixWorld(true);

  return captureCMSSkeletonBinding(
    root,
    {
      pelvis,
      spine,
      chest,
      head,
      thighL,
      thighR,
      kneeL,
      kneeR,
      ankleL,
      ankleR,
      upperArmL,
      upperArmR,
      lowerArmL,
      lowerArmR,
    },
    false
  );
}

