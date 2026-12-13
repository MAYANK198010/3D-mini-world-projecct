/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { CharacterSkinId } from '../types';
import {
  INTERPOLATION_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
  MAX_INTERPOLATION_DELAY_MS,
  MIN_INTERPOLATION_DELAY_MS,
  STALE_EXTRAPOLATION_CUTOFF_MS,
} from '../shared/protocol';
import { getTerrainElevation } from '../shared/terrainMath';
import {
  applyPoseDirectToCharacter,
  CharacterInstance,
  createCharacterInstance,
  createCharacterShadowDisc,
  UploadedCharacterModelId,
} from './characterAssets';
import { CharacterMotionController, CMSPoseMode } from './characterMotionSystem';
import { getVehicleSeatDef } from '../shared/vehicleSeats';
import type { SharedVehicleType } from '../shared/physicsStep';

export interface RemotePlayerSnapshot {
  sessionId: string;
  name: string;
  skin: CharacterSkinId;
  isHost: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  poseMode: string;
  inVehicleId: string;
  vehicleType: string;
  seatIndex?: number;
  seatRole?: 'driver' | 'passenger' | 'none';
  interactObjectId?: string;
  interactSlot?: number;
  swimState: string;
  health?: number;
  maxHealth?: number;
  isActive?: boolean;
  actionState?: string;
  receivedAtMs: number;
}

export interface VehicleTransformLookup {
  x: number;
  y: number;
  z: number;
  yaw: number;
  type: string;
  quaternion?: THREE.Quaternion;
}

interface BufferedSample {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  poseMode: string;
  inVehicleId: string;
  vehicleType: string;
  seatIndex: number;
  seatRole: string;
  interactObjectId: string;
  isActive: boolean;
  actionState: string;
}

interface RemoteAvatarEntity {
  sessionId: string;
  name: string;
  skin: CharacterSkinId;
  isHost: boolean;
  root: THREE.Group;
  avatarSlot: THREE.Group;
  fallbackGroup: THREE.Group;
  nametag: THREE.Sprite;
  nametagTexture: THREE.CanvasTexture;
  shadowDisc: THREE.Mesh;
  characterInstance: CharacterInstance | null;
  loadingSkin: CharacterSkinId | null;
  cms: CharacterMotionController;
  samples: BufferedSample[];
  renderX: number;
  renderY: number;
  renderZ: number;
  renderYaw: number;
  walkCycle: number;
  swimPhase: number;
  animAccum: number;
  blocked: boolean;
  hasInitializedPos: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = ((target - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function createNametagSprite(name: string, isHost: boolean): {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 320, 72);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
  ctx.beginPath();
  ctx.roundRect(10, 10, 300, 52, 14);
  ctx.fill();

  ctx.strokeStyle = isHost ? 'rgba(251, 191, 36, 0.88)' : 'rgba(56, 189, 248, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = '800 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isHost ? '#fde68a' : '#f8fafc';
  const label = isHost ? `★ ${name}` : name;
  ctx.fillText(label.slice(0, 18), 160, 37);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.52, 1);
  sprite.position.set(0, 2.28, 0);
  sprite.renderOrder = 20;
  return { sprite, texture };
}

/**
 * Manages 3D avatars for remote multiplayer peers with:
 *  - Smooth 110ms interpolation buffer + bounded <=150ms extrapolation + exponential damping
 *  - Continuous per-peer walkCycle & swimPhase (zero limb-snap on walk/run transitions)
 *  - Vehicle-aware mounting (hides inside enclosed car/helicopter cabins, seats on bike/ATV/boat)
 *  - Depth-safe crisp nametags with distance scaling & clean GPU resource disposal.
 */
export class RemotePlayerManager {
  private readonly scene: THREE.Scene;
  private readonly peers = new Map<string, RemoteAvatarEntity>();
  private readonly blockedIds = new Set<string>();
  private interpolationDelayMs = INTERPOLATION_DELAY_MS;
  private vehicleLookup: ((vehicleId: string) => VehicleTransformLookup | null) | null = null;

  // Shared fallback humanoid geometries & materials (used while GLB loads or for 'classic' skin)
  private readonly headGeo = new THREE.SphereGeometry(0.18, 12, 10);
  private readonly torsoGeo = new THREE.BoxGeometry(0.46, 0.62, 0.24);
  private readonly limbGeo = new THREE.BoxGeometry(0.15, 0.68, 0.16);
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  private readonly jacketMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.45, metalness: 0.15 });
  private readonly pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  private readonly scratchSeatOffset = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public setVehicleTransformProvider(fn: (vehicleId: string) => VehicleTransformLookup | null): void {
    this.vehicleLookup = fn;
  }

  public setInterpolationDelayMs(delayMs: number): void {
    this.interpolationDelayMs = Math.max(
      MIN_INTERPOLATION_DELAY_MS,
      Math.min(MAX_INTERPOLATION_DELAY_MS, delayMs)
    );
  }

  /**
   * Clears snapshot history for all peers on reconnect/room change so avatars snap
   * cleanly to fresh authoritative positions instead of gliding across stale gaps.
   */
  public resetBuffers(): void {
    for (const peer of this.peers.values()) {
      peer.samples.length = 0;
      peer.hasInitializedPos = false;
    }
  }

  public setBlockedPlayers(ids: Iterable<string>): void {
    this.blockedIds.clear();
    for (const id of ids) this.blockedIds.add(id);
    for (const [id, peer] of this.peers.entries()) {
      peer.blocked = this.blockedIds.has(id);
      peer.root.visible = !peer.blocked;
    }
  }

  public upsertSnapshot(snap: RemotePlayerSnapshot): void {
    let peer = this.peers.get(snap.sessionId);
    if (!peer) {
      peer = this.createPeer(snap);
      this.peers.set(snap.sessionId, peer);
    }

    if (peer.skin !== snap.skin) {
      peer.skin = snap.skin;
      this.loadSkinForPeer(peer, snap.skin);
    }

    if (peer.name !== snap.name || peer.isHost !== snap.isHost) {
      peer.name = snap.name;
      peer.isHost = snap.isHost;
      peer.root.remove(peer.nametag);
      peer.nametagTexture.dispose();
      (peer.nametag.material as THREE.SpriteMaterial).dispose();
      const { sprite, texture } = createNametagSprite(snap.name, snap.isHost);
      peer.nametag = sprite;
      peer.nametagTexture = texture;
      peer.root.add(sprite);
    }

    peer.samples.push({
      t: snap.receivedAtMs,
      x: snap.x,
      y: snap.y,
      z: snap.z,
      vx: snap.vx,
      vz: snap.vz,
      yaw: snap.yaw,
      speed: snap.speed,
      poseMode: snap.poseMode,
      inVehicleId: snap.inVehicleId,
      vehicleType: snap.vehicleType,
      seatIndex: snap.seatIndex ?? -1,
      seatRole: snap.seatRole ?? 'none',
      interactObjectId: snap.interactObjectId ?? '',
      isActive: snap.isActive !== false,
      actionState: snap.actionState ?? 'none',
    });

    if (peer.samples.length > 18) {
      peer.samples.splice(0, peer.samples.length - 18);
    }
  }

  public removePeer(sessionId: string): void {
    const peer = this.peers.get(sessionId);
    if (!peer) return;
    this.disposePeer(peer);
    this.peers.delete(sessionId);
  }

  public clearAll(): void {
    for (const peer of this.peers.values()) {
      this.disposePeer(peer);
    }
    this.peers.clear();
  }

  public getRemotePositions(): Array<{ sessionId: string; name: string; x: number; z: number; isHost: boolean }> {
    const out: Array<{ sessionId: string; name: string; x: number; z: number; isHost: boolean }> = [];
    for (const peer of this.peers.values()) {
      if (peer.blocked) continue;
      out.push({
        sessionId: peer.sessionId,
        name: peer.name,
        x: peer.renderX,
        z: peer.renderZ,
        isHost: peer.isHost,
      });
    }
    return out;
  }

  public update(deltaSec: number, nowMs: number, cameraPos?: THREE.Vector3): void {
    const dt = Math.min(0.1, Math.max(0.001, deltaSec));
    const renderTime = nowMs - this.interpolationDelayMs;

    for (const peer of this.peers.values()) {
      if (peer.blocked || peer.samples.length === 0) continue;

      const samples = peer.samples;
      let targetX = peer.renderX;
      let targetY = peer.renderY;
      let targetZ = peer.renderZ;
      let targetYaw = peer.renderYaw;
      let speed = 0;
      let poseMode = 'idle';
      let inVehicleId = '';
      let vehicleType = 'none';
      let seatIndex = -1;
      let seatRole = 'none';
      let interactObjectId = '';
      let isActive = true;
      let actionState = 'none';

      if (samples.length === 1 || renderTime <= samples[0].t) {
        const s = samples[0];
        targetX = s.x;
        targetY = s.y;
        targetZ = s.z;
        targetYaw = s.yaw;
        speed = s.speed;
        poseMode = s.poseMode;
        inVehicleId = s.inVehicleId;
        vehicleType = s.vehicleType;
        seatIndex = s.seatIndex;
        seatRole = s.seatRole;
        interactObjectId = s.interactObjectId;
        isActive = s.isActive;
        actionState = s.actionState;
      } else if (renderTime >= samples[samples.length - 1].t) {
        const last = samples[samples.length - 1];
        const ageSinceLastMs = Math.max(0, renderTime - last.t);
        // Bounded extrapolation that cleanly stops when a peer's stream goes stale
        const isStale = ageSinceLastMs > STALE_EXTRAPOLATION_CUTOFF_MS;
        const extrapSec = isStale ? 0 : Math.min(MAX_EXTRAPOLATION_MS, ageSinceLastMs) / 1000;
        targetX = last.x + last.vx * extrapSec;
        targetY = last.y;
        targetZ = last.z + last.vz * extrapSec;
        targetYaw = last.yaw;
        speed = isStale ? 0 : last.speed;
        poseMode = isStale && last.poseMode !== 'drive' && last.poseMode !== 'passenger' ? 'idle' : last.poseMode;
        inVehicleId = last.inVehicleId;
        vehicleType = last.vehicleType;
        seatIndex = last.seatIndex;
        seatRole = last.seatRole;
        interactObjectId = last.interactObjectId;
        isActive = last.isActive;
        actionState = last.actionState;
      } else {
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          if (renderTime >= a.t && renderTime <= b.t) {
            const span = Math.max(1, b.t - a.t);
            const alpha = (renderTime - a.t) / span;
            targetX = a.x + (b.x - a.x) * alpha;
            targetY = a.y + (b.y - a.y) * alpha;
            targetZ = a.z + (b.z - a.z) * alpha;
            targetYaw = lerpAngle(a.yaw, b.yaw, alpha);
            speed = a.speed + (b.speed - a.speed) * alpha;
            poseMode = b.poseMode;
            inVehicleId = b.inVehicleId;
            vehicleType = b.vehicleType;
            seatIndex = b.seatIndex;
            seatRole = b.seatRole;
            interactObjectId = b.interactObjectId;
            isActive = b.isActive;
            actionState = b.actionState;
            break;
          }
        }
      }

      const inVehicle = Boolean(inVehicleId) || poseMode === 'drive' || poseMode === 'passenger';
      const liveVehicle = inVehicle && inVehicleId && this.vehicleLookup ? this.vehicleLookup(inVehicleId) : null;
      const effVehicleType = (liveVehicle?.type ?? vehicleType) as SharedVehicleType;

      if (inVehicle && liveVehicle) {
        // Derive remote occupant transform DIRECTLY from synchronized vehicle transform + seat offset!
        // Zero competing world-space interpolation while seated (eliminates driver/passenger drift!).
        const seatDef = getVehicleSeatDef(effVehicleType, seatIndex >= 0 ? seatIndex : 0);
        const lx = seatDef?.localX ?? 0;
        const ly = seatDef?.localY ?? 0.4;
        const lz = seatDef?.localZ ?? 0;

        if (liveVehicle.quaternion) {
          this.scratchSeatOffset.set(lx, ly, lz).applyQuaternion(liveVehicle.quaternion);
          peer.renderX = liveVehicle.x + this.scratchSeatOffset.x;
          peer.renderY = liveVehicle.y + this.scratchSeatOffset.y;
          peer.renderZ = liveVehicle.z + this.scratchSeatOffset.z;
          peer.renderYaw = liveVehicle.yaw;
          peer.root.position.set(peer.renderX, peer.renderY, peer.renderZ);
          peer.root.quaternion.copy(liveVehicle.quaternion);
        } else {
          const sinH = Math.sin(liveVehicle.yaw);
          const cosH = Math.cos(liveVehicle.yaw);
          peer.renderX = liveVehicle.x + cosH * lx + sinH * lz;
          peer.renderY = liveVehicle.y + ly;
          peer.renderZ = liveVehicle.z - sinH * lx + cosH * lz;
          peer.renderYaw = liveVehicle.yaw;
          peer.root.position.set(peer.renderX, peer.renderY, peer.renderZ);
          peer.root.rotation.set(0, liveVehicle.yaw, 0);
        }

        peer.hasInitializedPos = true;
        peer.shadowDisc.visible = false;

        if (seatDef?.hideBodyInCabin) {
          peer.avatarSlot.visible = false;
          peer.nametag.position.set(0, effVehicleType === 'helicopter' ? 2.9 : 2.1, 0);
        } else {
          peer.avatarSlot.visible = true;
          peer.avatarSlot.position.set(0, 0, 0);
          peer.nametag.position.set(0, 2.35, 0);
        }
      } else {
        // Snap cleanly on first sample or large teleport; smooth damp otherwise
        const jumpDist = Math.hypot(targetX - peer.renderX, targetZ - peer.renderZ);
        if (!peer.hasInitializedPos || jumpDist > 16 || interactObjectId) {
          peer.renderX = targetX;
          peer.renderY = targetY;
          peer.renderZ = targetZ;
          peer.renderYaw = targetYaw;
          peer.hasInitializedPos = true;
        } else {
          peer.renderX = THREE.MathUtils.damp(peer.renderX, targetX, 18, dt);
          peer.renderY = THREE.MathUtils.damp(peer.renderY, targetY, 18, dt);
          peer.renderZ = THREE.MathUtils.damp(peer.renderZ, targetZ, 18, dt);
          peer.renderYaw = dampAngle(peer.renderYaw, targetYaw, 18, dt);
        }

        const isWaterPose = poseMode === 'swim' || poseMode === 'float' || poseMode === 'dive';
        const isInteracting = Boolean(interactObjectId) || poseMode === 'sit' || poseMode === 'rest';
        let finalY = peer.renderY;
        if (!isWaterPose && !isInteracting && poseMode !== 'jump') {
          const terrainY = getTerrainElevation(peer.renderX, peer.renderZ);
          if (Math.abs(finalY - terrainY) < 1.2) {
            finalY = Math.max(terrainY, finalY);
          }
        }
        peer.root.position.set(peer.renderX, finalY, peer.renderZ);
        peer.root.rotation.set(0, peer.renderYaw, 0);
        peer.avatarSlot.visible = true;
        peer.avatarSlot.position.set(0, 0, 0);
        peer.shadowDisc.visible = !isWaterPose && !isInteracting && isActive;
        peer.nametag.position.set(0, poseMode === 'rest' || !isActive ? 1.35 : 2.28, 0);
      }

      // Distance-responsive nametag scaling + remote animation LOD budget
      let camDist = 0;
      if (cameraPos) {
        camDist = cameraPos.distanceTo(peer.root.position);
        peer.nametag.visible = camDist < 210;
        if (peer.nametag.visible) {
          const scaleBoost = THREE.MathUtils.clamp(0.85 + camDist * 0.015, 0.9, 2.4);
          peer.nametag.scale.set(2.2 * scaleBoost, 0.5 * scaleBoost, 1);
        }
        if (camDist > 200) {
          peer.avatarSlot.visible = false;
          peer.shadowDisc.visible = false;
          continue;
        }
      }

      // Continuous phase accumulation
      if (speed > 0.25 && !inVehicle && !interactObjectId && isActive) {
        const strideFactor = poseMode === 'run' ? 1.08 : 1.45;
        peer.walkCycle += dt * Math.min(16, speed) * strideFactor;
      }
      peer.swimPhase += dt * 3.8;

      // Throttle skeletal CMS & mixer work for distant peers to save CPU on low-end GPUs/phones
      const animBudgetSec = camDist > 130 ? 0.166 : camDist > 65 ? 0.066 : 0;
      peer.animAccum += dt;
      if (animBudgetSec > 0 && peer.animAccum < animBudgetSec) {
        continue;
      }
      const animDt = peer.animAccum;
      peer.animAccum = 0;

      let cmsMode: CMSPoseMode = 'idle';
      if (!isActive || poseMode === 'inactive') {
        cmsMode = 'inactive';
      } else if (inVehicle) {
        if (seatRole === 'passenger' || poseMode === 'passenger') {
          cmsMode = 'passenger';
        } else if (effVehicleType === 'boat') {
          cmsMode = 'boat';
        } else if (effVehicleType === 'atv') {
          cmsMode = 'atv';
        } else if (effVehicleType === 'helicopter') {
          cmsMode = 'pilot';
        } else if (effVehicleType === 'bike') {
          cmsMode = 'bike';
        } else {
          cmsMode = 'drive';
        }
      } else if (poseMode === 'rest') {
        cmsMode = 'rest';
      } else if (poseMode === 'sit') {
        cmsMode = 'sit';
      } else if (actionState === 'strike' || poseMode === 'action_strike') {
        cmsMode = 'action_strike';
      } else if (actionState === 'guard' || poseMode === 'action_guard') {
        cmsMode = 'action_guard';
      } else if (poseMode === 'dive') {
        cmsMode = 'dive';
      } else if (poseMode === 'swim') {
        cmsMode = 'swim';
      } else if (poseMode === 'float') {
        cmsMode = 'float';
      } else if (poseMode === 'jump') {
        cmsMode = 'jump';
      } else if (poseMode === 'run' || poseMode === 'walk') {
        cmsMode = 'move';
      }

      const elapsed = nowMs * 0.001;
      const speedRatio = Math.min(1, speed / 14.0);
      const pose = peer.cms.update(
        {
          mode: cmsMode,
          time: elapsed,
          walkCycle: peer.walkCycle,
          speedRatio,
          isSprinting: poseMode === 'run',
          slopeLean: 0,
          steerAngle: 0,
          landingImpact: 0,
          swimPhase: peer.swimPhase,
          swimPitch: cmsMode === 'dive' ? 0.55 : cmsMode === 'swim' ? 0.25 : 0,
        },
        animDt
      );

      if (peer.characterInstance && peer.avatarSlot.visible) {
        if (peer.characterInstance.mixer) {
          peer.characterInstance.mixer.update(animDt);
        }
        applyPoseDirectToCharacter(peer.characterInstance, pose);
      }
    }
  }

  public dispose(): void {
    this.clearAll();
    this.headGeo.dispose();
    this.torsoGeo.dispose();
    this.limbGeo.dispose();
    this.skinMat.dispose();
    this.jacketMat.dispose();
    this.pantsMat.dispose();
  }

  private buildFallbackHumanoid(): THREE.Group {
    const g = new THREE.Group();
    const head = new THREE.Mesh(this.headGeo, this.skinMat);
    head.position.y = 1.56;
    const torso = new THREE.Mesh(this.torsoGeo, this.jacketMat);
    torso.position.y = 1.08;
    const armL = new THREE.Mesh(this.limbGeo, this.jacketMat);
    armL.position.set(-0.32, 1.02, 0);
    const armR = new THREE.Mesh(this.limbGeo, this.jacketMat);
    armR.position.set(0.32, 1.02, 0);
    const legL = new THREE.Mesh(this.limbGeo, this.pantsMat);
    legL.position.set(-0.13, 0.38, 0);
    const legR = new THREE.Mesh(this.limbGeo, this.pantsMat);
    legR.position.set(0.13, 0.38, 0);
    g.add(head, torso, armL, armR, legL, legR);
    return g;
  }

  private createPeer(snap: RemotePlayerSnapshot): RemoteAvatarEntity {
    const root = new THREE.Group();
    root.name = `RemotePlayer_${snap.sessionId}`;
    root.position.set(snap.x, snap.y, snap.z);
    root.rotation.y = snap.yaw;

    const avatarSlot = new THREE.Group();
    root.add(avatarSlot);

    const fallbackGroup = this.buildFallbackHumanoid();
    avatarSlot.add(fallbackGroup);

    const shadowDisc = createCharacterShadowDisc();
    root.add(shadowDisc);

    const { sprite: nametag, texture: nametagTexture } = createNametagSprite(snap.name, snap.isHost);
    root.add(nametag);

    const blocked = this.blockedIds.has(snap.sessionId);
    root.visible = !blocked;
    this.scene.add(root);

    const peer: RemoteAvatarEntity = {
      sessionId: snap.sessionId,
      name: snap.name,
      skin: snap.skin,
      isHost: snap.isHost,
      root,
      avatarSlot,
      fallbackGroup,
      nametag,
      nametagTexture,
      shadowDisc,
      characterInstance: null,
      loadingSkin: null,
      cms: new CharacterMotionController(),
      samples: [],
      renderX: snap.x,
      renderY: snap.y,
      renderZ: snap.z,
      renderYaw: snap.yaw,
      walkCycle: 0,
      swimPhase: 0,
      animAccum: 0,
      blocked,
      hasInitializedPos: false,
    };

    this.loadSkinForPeer(peer, snap.skin);
    return peer;
  }

  private detachCharacterInstance(peer: RemoteAvatarEntity): void {
    if (!peer.characterInstance) return;
    if (peer.characterInstance.mixer) {
      peer.characterInstance.mixer.stopAllAction();
    }
    peer.avatarSlot.remove(peer.characterInstance.root);
    peer.characterInstance = null;
  }

  private loadSkinForPeer(peer: RemoteAvatarEntity, skin: CharacterSkinId): void {
    if (skin === 'classic') {
      peer.loadingSkin = null;
      this.detachCharacterInstance(peer);
      peer.fallbackGroup.visible = true;
      return;
    }

    peer.loadingSkin = skin;
    createCharacterInstance(skin as UploadedCharacterModelId)
      .then((instance) => {
        if (!this.peers.has(peer.sessionId) || peer.loadingSkin !== skin) {
          if (instance.mixer) instance.mixer.stopAllAction();
          return;
        }
        this.detachCharacterInstance(peer);
        peer.characterInstance = instance;
        peer.avatarSlot.add(instance.root);
        peer.fallbackGroup.visible = false;
      })
      .catch(() => {
        peer.fallbackGroup.visible = true;
      });
  }

  private disposePeer(peer: RemoteAvatarEntity): void {
    peer.loadingSkin = null;
    this.detachCharacterInstance(peer);
    this.scene.remove(peer.root);
    peer.nametagTexture.dispose();
    (peer.nametag.material as THREE.SpriteMaterial).dispose();
    if (peer.shadowDisc.geometry) peer.shadowDisc.geometry.dispose();
    if (peer.shadowDisc.material && !Array.isArray(peer.shadowDisc.material)) {
      peer.shadowDisc.material.dispose();
    }
  }
}
