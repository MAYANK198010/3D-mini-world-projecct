/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { CharacterSkinId } from '../types';
import {
  INTERPOLATION_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
} from '../shared/protocol';
import {
  applyPoseDirectToCharacter,
  CharacterInstance,
  createCharacterInstance,
  createCharacterShadowDisc,
  UploadedCharacterModelId,
} from './characterAssets';
import { CharacterMotionController, CMSPoseMode } from './characterMotionSystem';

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
  swimState: string;
  receivedAtMs: number;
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
}

interface RemoteAvatarEntity {
  sessionId: string;
  name: string;
  skin: CharacterSkinId;
  isHost: boolean;
  root: THREE.Group;
  avatarSlot: THREE.Group;
  fallbackMesh: THREE.Mesh;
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
  blocked: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

function createNametagSprite(name: string, isHost: boolean): {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 232, 40, 12);
  ctx.fill();

  ctx.strokeStyle = isHost ? 'rgba(251, 191, 36, 0.75)' : 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isHost ? '#fde68a' : '#f8fafc';
  const label = isHost ? `★ ${name}` : name;
  ctx.fillText(label.slice(0, 18), 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.1, 0.52, 1);
  sprite.position.set(0, 2.25, 0);
  return { sprite, texture };
}

/**
 * Manages 3D avatars for remote multiplayer peers with:
 *  - 100ms render interpolation buffer (smooth even on jittery Wi-Fi / 4G)
 *  - Bounded extrapolation clamped strictly to <= 150ms
 *  - Reuse of VGrand's existing unified CharacterMotionSystem (CMS) & GLB hero cache
 *  - Client-side player blocklist hiding & complete GPU resource disposal.
 */
export class RemotePlayerManager {
  private readonly scene: THREE.Scene;
  private readonly peers = new Map<string, RemoteAvatarEntity>();
  private readonly blockedIds = new Set<string>();
  private interpolationDelayMs = INTERPOLATION_DELAY_MS;

  private readonly fallbackGeo = new THREE.CapsuleGeometry(0.32, 1.05, 6, 10);
  private readonly fallbackMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.45,
    metalness: 0.2,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public setInterpolationDelayMs(delayMs: number): void {
    this.interpolationDelayMs = Math.max(80, Math.min(200, delayMs));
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
    });

    // Retain at most 16 recent snapshots (~1s at 15 Hz)
    if (peer.samples.length > 16) {
      peer.samples.splice(0, peer.samples.length - 16);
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

  public update(deltaSec: number, nowMs: number): void {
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

      if (samples.length === 1 || renderTime <= samples[0].t) {
        const s = samples[0];
        targetX = s.x;
        targetY = s.y;
        targetZ = s.z;
        targetYaw = s.yaw;
        speed = s.speed;
        poseMode = s.poseMode;
      } else if (renderTime >= samples[samples.length - 1].t) {
        // Bounded dead-reckoning extrapolation strictly clamped to MAX_EXTRAPOLATION_MS (150ms)
        const last = samples[samples.length - 1];
        const extrapSec = Math.min(MAX_EXTRAPOLATION_MS, Math.max(0, renderTime - last.t)) / 1000;
        targetX = last.x + last.vx * extrapSec;
        targetY = last.y;
        targetZ = last.z + last.vz * extrapSec;
        targetYaw = last.yaw;
        speed = last.speed;
        poseMode = last.poseMode;
      } else {
        // Interpolate cleanly between bracketing snapshots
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
            break;
          }
        }
      }

      peer.renderX = targetX;
      peer.renderY = targetY;
      peer.renderZ = targetZ;
      peer.renderYaw = targetYaw;

      peer.root.position.set(targetX, targetY, targetZ);
      peer.root.rotation.y = targetYaw;

      // Drive existing VGrand CMS gait & swimming/driving animations
      const cmsMode: CMSPoseMode =
        poseMode === 'drive'
          ? 'bike'
          : poseMode === 'dive'
          ? 'dive'
          : poseMode === 'swim'
          ? 'swim'
          : poseMode === 'float'
          ? 'float'
          : poseMode === 'jump'
          ? 'jump'
          : poseMode === 'run' || poseMode === 'walk'
          ? 'move'
          : 'idle';

      const elapsed = nowMs * 0.001;
      const speedRatio = Math.min(1, speed / 9.4);
      const pose = peer.cms.update(
        {
          mode: cmsMode,
          time: elapsed,
          walkCycle: elapsed * (poseMode === 'run' ? 11.5 : 7.2),
          speedRatio,
          isSprinting: poseMode === 'run',
          slopeLean: 0,
          steerAngle: 0,
          landingImpact: 0,
          swimPhase: elapsed * 3.8,
          swimPitch: cmsMode === 'dive' ? 0.55 : cmsMode === 'swim' ? 0.25 : 0,
        },
        deltaSec
      );

      if (peer.characterInstance) {
        applyPoseDirectToCharacter(peer.characterInstance, pose);
      }
    }
  }

  public dispose(): void {
    this.clearAll();
    this.fallbackGeo.dispose();
    this.fallbackMat.dispose();
  }

  private createPeer(snap: RemotePlayerSnapshot): RemoteAvatarEntity {
    const root = new THREE.Group();
    root.name = `RemotePlayer_${snap.sessionId}`;
    root.position.set(snap.x, snap.y, snap.z);
    root.rotation.y = snap.yaw;

    const avatarSlot = new THREE.Group();
    root.add(avatarSlot);

    const fallbackMesh = new THREE.Mesh(this.fallbackGeo, this.fallbackMat);
    fallbackMesh.position.y = 0.9;
    avatarSlot.add(fallbackMesh);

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
      fallbackMesh,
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
      blocked,
    };

    this.loadSkinForPeer(peer, snap.skin);
    return peer;
  }

  private loadSkinForPeer(peer: RemoteAvatarEntity, skin: CharacterSkinId): void {
    if (skin === 'classic') {
      if (peer.characterInstance) {
        peer.avatarSlot.remove(peer.characterInstance.root);
        peer.characterInstance = null;
      }
      peer.fallbackMesh.visible = true;
      return;
    }

    peer.loadingSkin = skin;
    createCharacterInstance(skin as UploadedCharacterModelId)
      .then((instance) => {
        if (!this.peers.has(peer.sessionId) || peer.loadingSkin !== skin) return;
        if (peer.characterInstance) {
          peer.avatarSlot.remove(peer.characterInstance.root);
        }
        peer.characterInstance = instance;
        peer.avatarSlot.add(instance.root);
        peer.fallbackMesh.visible = false;
      })
      .catch(() => {
        peer.fallbackMesh.visible = true;
      });
  }

  private disposePeer(peer: RemoteAvatarEntity): void {
    this.scene.remove(peer.root);
    peer.nametagTexture.dispose();
    (peer.nametag.material as THREE.SpriteMaterial).dispose();
    if (peer.shadowDisc.geometry) peer.shadowDisc.geometry.dispose();
    if (peer.shadowDisc.material && !Array.isArray(peer.shadowDisc.material)) {
      peer.shadowDisc.material.dispose();
    }
  }
}
