/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MapBlip } from '../types';
import { SHARU_ISLAND, SAPU_ISLAND, getTerrainElevation, getWaveHeight } from '../shared/terrainMath';
import type { DriveableVehicle, InteractiveDoor, WalkableSurface } from './worldGenerator';
import {
  CharacterInstance,
  CharacterPoseMode,
  applyCharacterPose,
  createCharacterInstance,
  createCharacterShadowDisc,
} from './characterAssets';
import {
  CharacterMotionController,
  ClassicRigRefs,
  applyUnifiedPoseToClassicRig,
} from './characterMotionSystem';
import { createUpgradedMotorcycleMesh } from './worldUpgrades';

export interface IslandVehicleFactories {
  createBMWM5Mesh: (customName?: string, paintHex?: number) => DriveableVehicle;
  createSuperYachtMesh: (customName?: string, hullColor?: number) => DriveableVehicle;
  createHelicopterMesh: (customName?: string, bodyColor?: number, accentColor?: number) => DriveableVehicle;
  createYamahaRaptorATVMesh: (customName?: string) => DriveableVehicle;
}

export interface BillionaireIslandsResult {
  dynamicRoots: THREE.Object3D[];
  update: (time: number, delta: number, playerPos: THREE.Vector3) => void;
}

interface FloatingShipAnim {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  baseY: number;
  baseYaw: number;
  phase: number;
}

type BrainLocation = 'palace' | 'vault' | 'plaza' | 'garage' | 'pool' | 'harbor';

interface BrainWaypoint {
  x: number;
  y: number;
  z: number;
  location: BrainLocation;
  lookYaw?: number;
  dwellSec: number;
}

interface SpeechBubbleRef {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastText: string;
}

interface BillionaireBrainAgent {
  id: 'sharu' | 'sapu';
  displayName: string;
  titleBadge: string;
  netWorthLabel: string;
  accentHex: string;
  group: THREE.Group;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  walkCycle: number;
  waypoints: BrainWaypoint[];
  waypointIndex: number;
  state: 'walking' | 'inspecting' | 'greeting';
  stateTimer: number;
  speechTimer: number;
  dialogueIndex: number;
  greetLines: string[];
  locationThoughts: Record<BrainLocation, string[]>;
  bubble: SpeechBubbleRef;
  // Sharu uses uploaded sheru_bhai.glb (CharacterInstance); Sapu uses luxury articulated procedural rig
  uploadedInstance?: CharacterInstance;
  proceduralController?: CharacterMotionController;
  proceduralRefs?: ClassicRigRefs;
}

// ============================================================================
// Reusable Canvas Signage & Speech Bubble Helpers
// ============================================================================

function createLuxurySignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  titleHex: string,
  subHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = titleHex;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 48);

  ctx.fillStyle = subHex;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(subtitle, 256, 90);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBillionaireBubble(
  titleBadge: string,
  initialText: string,
  accentHex: string
): SpeechBubbleRef {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 176;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.6, 1.26, 1);
  sprite.position.set(0, 2.75, 0);

  const ref: SpeechBubbleRef = {
    sprite,
    canvas,
    ctx,
    texture,
    lastText: '',
  };
  redrawBillionaireBubble(ref, titleBadge, initialText, accentHex);
  return ref;
}

function redrawBillionaireBubble(
  ref: SpeechBubbleRef,
  titleBadge: string,
  text: string,
  accentHex: string
): void {
  const key = `${titleBadge}|${text}`;
  if (ref.lastText === key) return;
  ref.lastText = key;

  const { ctx, canvas } = ref;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Rounded dark luxury glass pill card
  const x = 14;
  const y = 12;
  const w = canvas.width - 28;
  const h = canvas.height - 32;
  const r = 22;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + w * 0.5 + 14, y + h);
  ctx.lineTo(x + w * 0.5, y + h + 16);
  ctx.lineTo(x + w * 0.5 - 14, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = 'rgba(10, 15, 28, 0.88)';
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Header badge (Name + Net Worth)
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleBadge, canvas.width / 2, 44);

  // Wrapped speech line (max 2 lines)
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 22px system-ui, sans-serif';
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > w - 44 && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);

  const visible = lines.slice(0, 2);
  if (visible.length === 1) {
    ctx.fillText(visible[0], canvas.width / 2, 102);
  } else if (visible.length === 2) {
    ctx.fillText(visible[0], canvas.width / 2, 86);
    ctx.fillText(visible[1], canvas.width / 2, 118);
  }

  ref.texture.needsUpdate = true;
}

// ============================================================================
// Helper to Add Wall / Solid Box + Matching AABB Collider
// ============================================================================

function addSolidBox(
  parent: THREE.Group,
  colliders: THREE.Box3[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);

  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(x - w * 0.5, y - h * 0.5, z - d * 0.5),
      new THREE.Vector3(x + w * 0.5, y + h * 0.5, z + d * 0.5)
    )
  );
  return mesh;
}

function addDecoBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = false,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

// ============================================================================
// Dedicated High-Res Sculpted Island Terrain Disc & Instanced Tropical Flora
// ============================================================================

function buildSculptedIslandTerrain(
  worldGroup: THREE.Group,
  island: { x: number; z: number; radius: number; plateauRadius: number; plateauY: number },
  isSharu: boolean
): void {
  const span = (island.radius + 18) * 2;
  const segs = isSharu ? 60 : 48;
  const geo = new THREE.PlaneGeometry(span, span, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  const sandCol = new THREE.Color(isSharu ? 0xe7d29e : 0xdcc89a);
  const grassCol = new THREE.Color(isSharu ? 0x2f7d42 : 0x2b6e49);
  const lawnCol = new THREE.Color(isSharu ? 0x3b8f4c : 0x327d55);
  const rockCol = new THREE.Color(0x6b685e);

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = island.x + lx;
    const wz = island.z + lz;
    const elev = getTerrainElevation(wx, wz);
    pos.setY(i, elev);

    const dist = Math.hypot(lx, lz);
    const noise = Math.sin(wx * 0.14) * Math.cos(wz * 0.14) * 0.5 + 0.5;
    if (elev < 0.75) {
      c.copy(sandCol).multiplyScalar(0.9 + noise * 0.14);
    } else if (dist > island.plateauRadius + 3) {
      const slopeT = THREE.MathUtils.clamp((elev - 0.75) / (island.plateauY - 0.75), 0, 1);
      c.copy(sandCol).lerp(grassCol, slopeT).lerp(rockCol, (1 - Math.abs(slopeT - 0.5) * 2) * 0.22);
    } else {
      c.copy(grassCol).lerp(lawnCol, noise * 0.65);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = isSharu ? 'SharuIslandTerrain' : 'SapuIslandTerrain';
  mesh.position.set(island.x, 0, island.z);
  mesh.receiveShadow = true;
  worldGroup.add(mesh);

  // Instanced Tropical Palm Groves ringing the island shoreline (single draw call per part!)
  const palmCount = isSharu ? 34 : 22;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 6.2, 7);
  trunkGeo.translate(0, 3.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5433, roughness: 0.92 });
  const frondGeo = new THREE.ConeGeometry(2.8, 1.8, 7);
  frondGeo.translate(0, 6.5, 0);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x1f7a3e, roughness: 0.75 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCount);
  trunks.castShadow = true;
  fronds.castShadow = true;

  const dummy = new THREE.Object3D();
  let placed = 0;
  for (let i = 0; i < palmCount; i++) {
    const angle = (i / palmCount) * Math.PI * 2 + 0.17;
    // Leave east harbor corridor clear (|sin(angle)| small & cos(angle) > 0)
    if (Math.cos(angle) > 0.78 && Math.abs(Math.sin(angle)) < 0.34) {
      dummy.scale.set(0, 0, 0);
      dummy.position.set(island.x, -20, island.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      fronds.setMatrixAt(i, dummy.matrix);
      continue;
    }
    const r = island.plateauRadius + 2.5 + ((i * 7) % 10) * 1.05;
    const px = island.x + Math.cos(angle) * r;
    const pz = island.z + Math.sin(angle) * r;
    const py = getTerrainElevation(px, pz);
    const sc = 0.85 + ((i * 13) % 10) * 0.045;

    dummy.position.set(px, py - 0.15, pz);
    dummy.rotation.set(
      Math.sin(i * 2.1) * 0.12,
      angle + i * 0.7,
      Math.cos(i * 1.7) * 0.12
    );
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    fronds.setMatrixAt(i, dummy.matrix);
    placed++;
  }
  if (placed > 0) {
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    fronds.computeBoundingSphere();
    worldGroup.add(trunks);
    worldGroup.add(fronds);
  }
}

// ============================================================================
// Coastal Luxury Mega-Ship Builder (Multi-Deck Composite PBR Yacht/Cruise Ship)
// ============================================================================

function buildCoastalMegaShip(
  worldGroup: THREE.Group,
  x: number,
  z: number,
  yaw: number,
  shipLength: number,
  isSharuFlagship: boolean
): FloatingShipAnim {
  const ship = new THREE.Group();
  ship.name = isSharuFlagship ? 'MegaShip_SharuEmpire' : 'MegaShip_SapuRoyal';
  const baseY = 0.05;
  ship.position.set(x, baseY, z);
  ship.rotation.y = yaw;

  const s = shipLength / 48; // 1.0 for Sharu's 48m flagship, ~0.67 for Sapu's 32m super-ship

  const hullMat = new THREE.MeshStandardMaterial({
    color: isSharuFlagship ? 0xf8fafc : 0x0f2544,
    roughness: 0.22,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isSharuFlagship ? 0xeab308 : 0xcbd5e1,
    roughness: 0.18,
    metalness: 0.92,
  });
  const upperMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.15,
  });
  const teakMat = new THREE.MeshStandardMaterial({
    color: 0x92582a,
    roughness: 0.72,
    metalness: 0.04,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x091524,
    roughness: 0.08,
    metalness: 0.9,
    emissive: isSharuFlagship ? 0x3b2a08 : 0x08223d,
    emissiveIntensity: 0.45,
  });
  const waterPoolMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.12,
    metalness: 0.15,
    emissive: 0x0891b2,
    emissiveIntensity: 0.4,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: isSharuFlagship ? 0xfef08a : 0xbae6fd,
    emissive: isSharuFlagship ? 0xf59e0b : 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // 1. Main Ocean-Going Hull + Tapered Bow + Transom Swim Platform
  const hullBody = new THREE.Mesh(new THREE.BoxGeometry(10.6 * s, 4.2 * s, 34 * s), hullMat);
  hullBody.position.set(0, 1.8 * s, 2 * s);
  hullBody.castShadow = true;
  hullBody.receiveShadow = true;
  ship.add(hullBody);

  // Metallic gold / chrome waterline sheer stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.85 * s, 0.55 * s, 34.4 * s), trimMat);
  stripe.position.set(0, 3.2 * s, 2 * s);
  ship.add(stripe);

  // Sculpted raked bow cone
  const bowGeo = new THREE.ConeGeometry(5.5 * s, 14.5 * s, 4);
  bowGeo.rotateX(-Math.PI / 2);
  bowGeo.rotateZ(Math.PI / 4);
  const bow = new THREE.Mesh(bowGeo, hullMat);
  bow.scale.set(1.0, 0.56, 1.0);
  bow.position.set(0, 2.0 * s, -20.5 * s);
  bow.castShadow = true;
  ship.add(bow);

  // Teak Main Deck & Aft Beach Club Swim Platform
  const teakDeck = new THREE.Mesh(new THREE.BoxGeometry(10.2 * s, 0.22 * s, 33.4 * s), teakMat);
  teakDeck.position.set(0, 4.0 * s, 2 * s);
  ship.add(teakDeck);

  const aftClub = new THREE.Mesh(new THREE.BoxGeometry(9.6 * s, 0.6 * s, 4.2 * s), teakMat);
  aftClub.position.set(0, 0.85 * s, 20.6 * s);
  ship.add(aftClub);

  // 2. Superstructure Tier 1 (Main Salon + Panoramic Windows)
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(9.2 * s, 3.2 * s, 23 * s), upperMat);
  deck1.position.set(0, 5.7 * s, 1.5 * s);
  deck1.castShadow = true;
  ship.add(deck1);

  const glass1 = new THREE.Mesh(new THREE.BoxGeometry(9.42 * s, 1.5 * s, 20.4 * s), glassMat);
  glass1.position.set(0, 5.85 * s, 1.0 * s);
  ship.add(glass1);

  // Aft Deck Swimming Pool on Mega-Ship!
  const shipPool = new THREE.Mesh(new THREE.BoxGeometry(5.2 * s, 0.35 * s, 4.6 * s), waterPoolMat);
  shipPool.position.set(0, 4.25 * s, 15.6 * s);
  ship.add(shipPool);

  // 3. Superstructure Tier 2 (Owner's Penthouse Deck & Bridge)
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(7.8 * s, 2.9 * s, 16.5 * s), upperMat);
  deck2.position.set(0, 8.7 * s, -0.2 * s);
  deck2.castShadow = true;
  ship.add(deck2);

  const glass2 = new THREE.Mesh(new THREE.BoxGeometry(8.02 * s, 1.35 * s, 14.2 * s), glassMat);
  glass2.position.set(0, 8.85 * s, -0.8 * s);
  ship.add(glass2);

  // Gold/silver deck accent trim bands
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(8.1 * s, 0.24 * s, 16.8 * s), trimMat);
  band2.position.set(0, 7.35 * s, -0.2 * s);
  ship.add(band2);

  // 4. Tier 3 Sky-Lounge, Funnel & Twin Radar Masts (Extra Deck on Sharu's Flagship!)
  const deck3 = new THREE.Mesh(new THREE.BoxGeometry(6.0 * s, 2.4 * s, 10.2 * s), upperMat);
  deck3.position.set(0, 11.3 * s, -1.2 * s);
  deck3.castShadow = true;
  ship.add(deck3);

  const bridgeGlass = new THREE.Mesh(new THREE.BoxGeometry(6.2 * s, 1.1 * s, 6.2 * s), glassMat);
  bridgeGlass.position.set(0, 11.45 * s, -2.5 * s);
  ship.add(bridgeGlass);

  // Sculpted Luxury Funnel + Radar Mast + Satellite Domes
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * s, 1.55 * s, 3.6 * s, 10), trimMat);
  funnel.position.set(0, 13.8 * s, 2.0 * s);
  ship.add(funnel);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.32 * s, 6.2 * s, 8), upperMat);
  mast.position.set(0, 15.2 * s, -2.2 * s);
  ship.add(mast);

  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(4.2 * s, 0.25 * s, 0.45 * s), trimMat);
  radarBar.position.set(0, 16.6 * s, -2.2 * s);
  ship.add(radarBar);

  [-1.6 * s, 1.6 * s].forEach((dx) => {
    const sat = new THREE.Mesh(new THREE.SphereGeometry(0.72 * s, 10, 10), upperMat);
    sat.position.set(dx, 13.1 * s, -0.2 * s);
    ship.add(sat);
  });

  // Bow Helipad Circle on Sharu's 48m Sovereign Flagship!
  if (isSharuFlagship) {
    const bowPad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.4, 0.2, 20),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    bowPad.position.set(0, 4.18, -12.8);
    ship.add(bowPad);

    const bowRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 20), trimMat);
    bowRing.rotation.x = -Math.PI / 2;
    bowRing.position.set(0, 4.3, -12.8);
    ship.add(bowRing);
  }

  // Warm illuminated hull strip & lifeboats on port/starboard
  [-5.35 * s, 5.35 * s].forEach((sideX) => {
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 0.24 * s, 28 * s), glowMat);
    glowStrip.position.set(sideX, 3.85 * s, 2 * s);
    ship.add(glowStrip);

    const lifeboat = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.55 * s, 2.2 * s, 4, 8),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
    );
    lifeboat.rotation.x = Math.PI / 2;
    lifeboat.position.set(sideX * 0.92, 5.3 * s, 6.5 * s);
    ship.add(lifeboat);
  });

  // Ship Nameplate Banner on both sides
  const nameTex = createLuxurySignTexture(
    isSharuFlagship ? 'S.Y. SHARU EMPIRE' : 'S.Y. SAPU ROYAL',
    isSharuFlagship ? '48M SOVEREIGN FLAGSHIP · $480B' : '32M LUXURY SUPERYACHT · $95B',
    isSharuFlagship ? '#1c1506' : '#08182e',
    isSharuFlagship ? '#facc15' : '#38bdf8',
    isSharuFlagship ? '#fde047' : '#e0f2fe',
    '#ffffff'
  );
  const nameMat = new THREE.MeshBasicMaterial({ map: nameTex });
  [-5.38 * s, 5.38 * s].forEach((sideX) => {
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(9.2 * s, 2.1 * s), nameMat);
    plaque.position.set(sideX, 2.2 * s, -4.5 * s);
    plaque.rotation.y = sideX > 0 ? Math.PI / 2 : -Math.PI / 2;
    ship.add(plaque);
  });

  worldGroup.add(ship);
  return {
    group: ship,
    baseX: x,
    baseZ: z,
    baseY,
    baseYaw: yaw,
    phase: isSharuFlagship ? 0.4 : 2.3,
  };
}

// ============================================================================
// Luxury Grand Palace Builder (Complete Walkable Outer & Inner Interiors!)
// ============================================================================

interface PalaceSpec {
  id: 'sharu' | 'sapu';
  title: string;
  vaultTitle: string;
  cx: number;
  cz: number;
  baseY: number;
  widthX: number; // East-West span
  depthZ: number; // North-South span
  floorH: number;
  domeRadius: number;
  accentColor: number;
  domeColor: number;
  carpetColor: number;
  goldStacks: number;
}

function buildLuxuryPalace(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  doors: InteractiveDoor[],
  walkableSurfaces: WalkableSurface[],
  spec: PalaceSpec
): void {
  const palace = new THREE.Group();
  palace.name = spec.id === 'sharu' ? 'SharuSovereignPalace' : 'SapuRoyalPalace';
  const isSharu = spec.id === 'sharu';

  const floorY = spec.baseY + 0.35;
  const upperY = floorY + spec.floorH;
  const roofY = upperY + spec.floorH;
  const halfW = spec.widthX * 0.5;
  const halfD = spec.depthZ * 0.5;
  const minX = spec.cx - halfW;
  const maxX = spec.cx + halfW;
  const minZ = spec.cz - halfD;
  const maxZ = spec.cz + halfD;
  const wallT = 0.55;

  // Shared Luxury Architectural PBR Materials
  const marbleMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xfcf8ee : 0xf1f5f9,
    roughness: 0.26,
    metalness: 0.08,
  });
  const floorMarbleMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xf5ecd6 : 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.14,
  });
  const innerWallMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xfbf3e0 : 0xedf2f7,
    roughness: 0.48,
    metalness: 0.05,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.18,
    metalness: 0.92,
  });
  const domeMat = new THREE.MeshStandardMaterial({
    color: spec.domeColor,
    roughness: 0.16,
    metalness: isSharu ? 0.94 : 0.72,
    emissive: isSharu ? 0x3b2600 : 0x071e3d,
    emissiveIntensity: 0.25,
  });
  const carpetMat = new THREE.MeshStandardMaterial({
    color: spec.carpetColor,
    roughness: 0.88,
    metalness: 0.02,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.38,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0x7f1d1d : 0x1e3a8a,
    roughness: 0.82,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0x451a03 : 0x334155,
    roughness: 0.42,
    metalness: 0.1,
  });
  const crystalGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: isSharu ? 0xfde047 : 0xe0f2fe,
    emissiveIntensity: 1.5,
    roughness: 0.12,
  });
  const goldBullionMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.14,
    metalness: 0.97,
    emissive: 0x422006,
    emissiveIntensity: 0.22,
  });

  // 1. Grand Marble Plinth & Walkable Ground Floor Slab + East Ceremonial Steps
  addDecoBox(palace, spec.widthX + 2.4, 0.5, spec.depthZ + 2.4, spec.cx, spec.baseY + 0.1, spec.cz, marbleMat, false, true);
  addDecoBox(palace, spec.widthX - 0.6, 0.08, spec.depthZ - 0.6, spec.cx, floorY - 0.04, spec.cz, floorMarbleMat, false, true);

  walkableSurfaces.push({
    minX: minX - 1.5,
    maxX: maxX + 1.5,
    minZ: minZ - 1.5,
    maxZ: maxZ + 1.5,
    baseHeight: floorY,
  });

  // East Ceremonial Entrance Staircase (from plateau baseY up to floorY)
  const stepXStart = maxX + 4.4;
  const stepXEnd = maxX + 0.8;
  for (let s = 0; s < 3; s++) {
    const t = (s + 1) / 3;
    const sx = stepXStart - t * (stepXStart - stepXEnd);
    addDecoBox(palace, 1.35, 0.14 * (s + 1), 11.2, sx, spec.baseY + 0.07 * (s + 1), spec.cz, marbleMat, false, true);
  }
  walkableSurfaces.push({
    minX: stepXEnd,
    maxX: stepXStart + 0.8,
    minZ: spec.cz - 6.0,
    maxZ: spec.cz + 6.0,
    baseHeight: spec.baseY,
    isStair: true,
    stairAxis: 'x',
    stairStartCoord: stepXStart + 0.5,
    stairEndCoord: stepXEnd,
    stairStartHeight: spec.baseY,
    stairEndHeight: floorY,
  });

  // Grand Portico Colonnade (Fluted Marble Pillars + Gold/Silver Capitals)
  const porticoX = maxX + 3.2;
  const colCount = isSharu ? 8 : 6;
  const colGeo = new THREE.CylinderGeometry(0.46, 0.54, spec.floorH * 1.95, 12);
  const capGeo = new THREE.BoxGeometry(1.38, 0.42, 1.38);
  for (let i = 0; i < colCount; i++) {
    const cz = minZ + 2.0 + (i / (colCount - 1)) * (spec.depthZ - 4.0);
    if (Math.abs(cz - spec.cz) < 3.4) continue; // Keep grand entry clear
    const col = new THREE.Mesh(colGeo, marbleMat);
    col.position.set(porticoX, floorY + spec.floorH * 0.975, cz);
    col.castShadow = true;
    palace.add(col);

    const cap = new THREE.Mesh(capGeo, accentMat);
    cap.position.set(porticoX, floorY + spec.floorH * 1.96, cz);
    palace.add(cap);

    const basePed = new THREE.Mesh(capGeo, accentMat);
    basePed.position.set(porticoX, floorY + 0.15, cz);
    palace.add(basePed);
  }

  // Portico Pediment Arch & Glowing Palace Signboard
  addDecoBox(palace, 4.4, 0.75, spec.depthZ + 1.6, maxX + 1.8, roofY - 0.1, spec.cz, marbleMat, true, true);
  addDecoBox(palace, 4.6, 0.28, spec.depthZ + 2.0, maxX + 1.8, roofY + 0.36, spec.cz, accentMat);

  const palaceSignTex = createLuxurySignTexture(
    spec.title,
    isSharu ? 'WORLD\'S #1 RICHEST · $480 BILLION SOVEREIGN PALACE' : 'BILLIONAIRE MOGUL · $95 BILLION ROYAL PALACE',
    isSharu ? '#1b1404' : '#08182e',
    isSharu ? '#facc15' : '#38bdf8',
    isSharu ? '#fde047' : '#e0f2fe',
    '#f8fafc'
  );
  const palaceSign = new THREE.Mesh(
    new THREE.PlaneGeometry(isSharu ? 14.0 : 11.0, 2.7),
    new THREE.MeshBasicMaterial({ map: palaceSignTex })
  );
  palaceSign.position.set(maxX + 4.15, roofY - 0.1, spec.cz);
  palaceSign.rotation.y = Math.PI / 2;
  palace.add(palaceSign);

  // 2. Ground Floor Outer Walls (Wide Open East Grand Entry + Panoramic Glass Windows)
  const h1 = spec.floorH;
  const wallMidY1 = floorY + h1 * 0.5;
  const entryHalfGap = 2.6;

  // East Front Wall (North & South of Grand Entrance Doorway)
  const eastSegLen = halfD - entryHalfGap;
  addSolidBox(palace, colliders, wallT, h1, eastSegLen, maxX, wallMidY1, minZ + eastSegLen * 0.5, marbleMat);
  addSolidBox(palace, colliders, wallT, h1, eastSegLen, maxX, wallMidY1, maxZ - eastSegLen * 0.5, marbleMat);
  // Transom arch lintel above entrance door
  addDecoBox(palace, wallT + 0.3, 1.35, entryHalfGap * 2 + 0.6, maxX, floorY + h1 - 0.675, spec.cz, accentMat);

  // West Back Wall (with panoramic tinted bay glass band)
  addSolidBox(palace, colliders, wallT, 1.25, spec.depthZ, minX, floorY + 0.625, spec.cz, marbleMat);
  addDecoBox(palace, wallT * 0.45, h1 - 2.0, spec.depthZ - 2.4, minX, floorY + 1.25 + (h1 - 2.0) * 0.5, spec.cz, glassMat);
  addSolidBox(palace, colliders, wallT, 0.75, spec.depthZ, minX, floorY + h1 - 0.375, spec.cz, marbleMat);
  // Solid West wall collision barrier so player can't walk through glass
  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(minX - wallT * 0.5, floorY, minZ),
      new THREE.Vector3(minX + wallT * 0.5, roofY, maxZ)
    )
  );

  // North & South Outer Walls (lower marble + panoramic glass + upper cornice)
  [minZ, maxZ].forEach((wz) => {
    addSolidBox(palace, colliders, spec.widthX, 1.3, wallT, spec.cx, floorY + 0.65, wz, marbleMat);
    addDecoBox(palace, spec.widthX - 3.0, h1 - 2.1, wallT * 0.45, spec.cx, floorY + 1.3 + (h1 - 2.1) * 0.5, wz, glassMat);
    addSolidBox(palace, colliders, spec.widthX, 0.8, wallT, spec.cx, floorY + h1 - 0.4, wz, marbleMat);
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(minX, floorY, wz - wallT * 0.5),
        new THREE.Vector3(maxX, roofY, wz + wallT * 0.5)
      )
    );
  });

  // 3. Interactive Double Palace Entrance Doors (Openable with [E]!)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(maxX, floorY, spec.cz);
  palace.add(doorGroup);

  const doorLeafH = h1 - 1.35;
  const doorLeafW = entryHalfGap - 0.1;
  const doorLeafMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0x5c2408 : 0x1e293b,
    roughness: 0.32,
    metalness: 0.25,
  });

  const leftPivot = new THREE.Group();
  leftPivot.position.set(0, 0, -entryHalfGap);
  const leftPanel = new THREE.Mesh(new THREE.BoxGeometry(0.18, doorLeafH, doorLeafW), doorLeafMat);
  leftPanel.position.set(0, doorLeafH * 0.5, doorLeafW * 0.5);
  leftPivot.add(leftPanel);
  const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, doorLeafH - 0.4, 0.22), accentMat);
  leftTrim.position.set(0, doorLeafH * 0.5, doorLeafW - 0.22);
  leftPivot.add(leftTrim);
  doorGroup.add(leftPivot);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0, 0, entryHalfGap);
  const rightPanel = new THREE.Mesh(new THREE.BoxGeometry(0.18, doorLeafH, doorLeafW), doorLeafMat);
  rightPanel.position.set(0, doorLeafH * 0.5, -doorLeafW * 0.5);
  rightPivot.add(rightPanel);
  const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24, doorLeafH - 0.4, 0.22), accentMat);
  rightTrim.position.set(0, doorLeafH * 0.5, -(doorLeafW - 0.22));
  rightPivot.add(rightTrim);
  doorGroup.add(rightPivot);

  doors.push({
    id: isSharu ? 'door_sharu_palace' : 'door_sapu_palace',
    name: isSharu ? 'Sharu Sovereign Palace Gates' : 'Sapu Royal Palace Doors',
    group: doorGroup,
    doorLeafLeft: leftPivot,
    doorLeafRight: rightPivot,
    position: new THREE.Vector3(maxX, floorY + 1.5, spec.cz),
    isOpen: true, // Start welcomingly open so players & billionaire AI walk right through!
    currentProgress: 1,
    targetProgress: 1,
    type: 'swing',
  });
  leftPivot.rotation.y = Math.PI * 0.58;
  rightPivot.rotation.y = -Math.PI * 0.58;

  // 4. COMPLETE INNER INTERIORS (Wing Partition Walls with Wide Archways!)
  const wingOffsetZ = halfD * 0.46; // Separates Central Grand Hall from North Vault Wing & South Banquet/Suite Wing
  const archCenterX = spec.cx + 2.5;
  const archHalfGap = 2.6;

  [spec.cz - wingOffsetZ, spec.cz + wingOffsetZ].forEach((partZ) => {
    const westLen = archCenterX - archHalfGap - minX;
    if (westLen > 0.5) {
      addSolidBox(palace, colliders, westLen, h1, 0.36, minX + westLen * 0.5, wallMidY1, partZ, innerWallMat, false, true);
    }
    const eastLen = maxX - (archCenterX + archHalfGap);
    if (eastLen > 0.5) {
      addSolidBox(palace, colliders, eastLen, h1, 0.36, maxX - eastLen * 0.5, wallMidY1, partZ, innerWallMat, false, true);
    }
    // Gilded archway header
    addDecoBox(palace, archHalfGap * 2 + 0.4, 0.9, 0.48, archCenterX, floorY + h1 - 0.45, partZ, accentMat);
  });

  // 4A. Grand Foyer Royal Carpet Runner + Multi-Tier Crystal & Gold Chandelier
  addDecoBox(palace, spec.widthX - 5.0, 0.04, 3.6, spec.cx, floorY + 0.02, spec.cz, carpetMat);
  addDecoBox(palace, spec.widthX - 5.0, 0.045, 0.26, spec.cx, floorY + 0.025, spec.cz - 1.7, accentMat);
  addDecoBox(palace, spec.widthX - 5.0, 0.045, 0.26, spec.cx, floorY + 0.025, spec.cz + 1.7, accentMat);

  // Giant Grand Chandelier suspended in double-height central atrium
  const chandX = spec.cx + 3.2;
  const chandY = upperY + 1.4;
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, spec.floorH - 1.4, 8), accentMat);
  chain.position.set(chandX, chandY + (spec.floorH - 1.4) * 0.5, spec.cz);
  palace.add(chain);

  const ringRadii = isSharu ? [2.3, 1.6, 0.9] : [1.7, 1.05];
  ringRadii.forEach((rad, idx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.09, 8, 24), accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(chandX, chandY - idx * 0.55, spec.cz);
    palace.add(ring);

    const bulbCount = 8;
    for (let b = 0; b < bulbCount; b++) {
      const a = (b / bulbCount) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), crystalGlowMat);
      bulb.position.set(chandX + Math.cos(a) * rad, chandY - idx * 0.55 - 0.16, spec.cz + Math.sin(a) * rad);
      palace.add(bulb);
    }
  });

  // 4B. Executive Sovereign Throne & VIP Lounge (West Central Hall)
  const throneX = minX + 4.2;
  addDecoBox(palace, 4.4, 0.32, 6.2, throneX, floorY + 0.16, spec.cz, marbleMat);
  addDecoBox(palace, 4.6, 0.08, 6.4, throneX, floorY + 0.34, spec.cz, accentMat);
  // Sovereign Throne / Executive Chair
  addDecoBox(palace, 1.5, 0.7, 1.8, throneX - 0.4, floorY + 0.7, spec.cz, velvetMat);
  addDecoBox(palace, 0.32, 2.3, 1.9, throneX - 1.05, floorY + 1.5, spec.cz, accentMat);
  addDecoBox(palace, 0.22, 1.9, 1.5, throneX - 0.92, floorY + 1.45, spec.cz, velvetMat);
  // Executive Marble Desk in front of throne
  addSolidBox(palace, colliders, 1.3, 0.95, 3.6, throneX + 1.8, floorY + 0.65, spec.cz, woodMat, false, true);
  addDecoBox(palace, 1.42, 0.09, 3.72, throneX + 1.8, floorY + 1.15, spec.cz, accentMat);

  // Twin VIP Velvet Sofas + Coffee Table in Foyer Lounge
  [-3.8, 3.8].forEach((dz) => {
    const sx = spec.cx + 1.5;
    addDecoBox(palace, 3.6, 0.58, 1.15, sx, floorY + 0.29, spec.cz + dz, velvetMat);
    addDecoBox(palace, 3.6, 0.65, 0.26, sx, floorY + 0.78, spec.cz + dz + (dz > 0 ? 0.45 : -0.45), velvetMat);
  });
  addDecoBox(palace, 2.4, 0.46, 1.35, spec.cx + 1.5, floorY + 0.23, spec.cz, accentMat);

  // 4C. NORTH WING: Billionaire Gold & Gem Treasury Vault!
  const vaultZ = (minZ + (spec.cz - wingOffsetZ)) * 0.5;
  const vaultSignTex = createLuxurySignTexture(
    spec.vaultTitle,
    isSharu ? '24K GOLD RESERVES · WORLD\'S #1 FORTUNE' : 'PRIVATE RESERVES & GEM COLLECTION',
    '#140e04',
    isSharu ? '#facc15' : '#38bdf8',
    isSharu ? '#fde047' : '#7dd3fc',
    '#ffffff'
  );
  const vaultPlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.5),
    new THREE.MeshBasicMaterial({ map: vaultSignTex })
  );
  vaultPlaque.position.set(spec.cx - 2.0, floorY + 3.0, minZ + 0.42);
  palace.add(vaultPlaque);

  // Stacked 24K Gold Bullion Pyramids (far more in Sharu's $480B vault than Sapu's $95B vault!)
  const barGeo = new THREE.BoxGeometry(0.85, 0.34, 0.42);
  const stackCols = Math.min(spec.goldStacks, 8);
  for (let i = 0; i < stackCols; i++) {
    const gx = minX + 3.4 + (i / Math.max(1, stackCols - 1)) * (spec.widthX - 8.5);
    const gz = vaultZ - 1.2 + (i % 2) * 2.2;
    // Marble display plinth
    addDecoBox(palace, 1.7, 0.55, 1.2, gx, floorY + 0.275, gz, marbleMat);
    // 3-layer pyramid of gold bars
    const layers = isSharu ? 3 : 2;
    for (let ly = 0; ly < layers; ly++) {
      const count = layers - ly;
      for (let b = 0; b < count; b++) {
        const bar = new THREE.Mesh(barGeo, goldBullionMat);
        bar.position.set(
          gx + (b - (count - 1) * 0.5) * 0.48,
          floorY + 0.72 + ly * 0.34,
          gz
        );
        palace.add(bar);
      }
    }
  }

  // Illuminated Jewel Display Pedestals (Diamond, Emerald, Ruby)
  const gemColors = isSharu ? [0x38bdf8, 0x10b981, 0xf43f5e, 0xfacc15] : [0x38bdf8, 0x10b981];
  const gemGeo = new THREE.OctahedronGeometry(0.38, 0);
  gemColors.forEach((gc, idx) => {
    const jx = maxX - 3.6 - idx * 2.4;
    addDecoBox(palace, 0.9, 1.15, 0.9, jx, floorY + 0.575, vaultZ, marbleMat);
    const gem = new THREE.Mesh(
      gemGeo,
      new THREE.MeshStandardMaterial({
        color: gc,
        emissive: gc,
        emissiveIntensity: 0.75,
        roughness: 0.08,
        metalness: 0.3,
      })
    );
    gem.position.set(jx, floorY + 1.55, vaultZ);
    palace.add(gem);
    addDecoBox(palace, 0.92, 0.95, 0.92, jx, floorY + 1.62, vaultZ, glassMat);
  });

  // 4D. SOUTH WING: Imperial Banquet Hall & Royal Master Bedroom Suite!
  const southZ = (maxZ + (spec.cz + wingOffsetZ)) * 0.5;
  // Banquet Table & Chairs (East half of South Wing)
  const tableX = spec.cx + 4.8;
  const tableLen = isSharu ? 7.6 : 5.4;
  addSolidBox(palace, colliders, tableLen, 0.85, 2.0, tableX, floorY + 0.425, southZ, woodMat, false, true);
  addDecoBox(palace, tableLen + 0.16, 0.08, 2.12, tableX, floorY + 0.88, southZ, marbleMat);
  const chairsPerSide = isSharu ? 4 : 3;
  for (let c = 0; c < chairsPerSide; c++) {
    const chX = tableX - tableLen * 0.36 + (c / Math.max(1, chairsPerSide - 1)) * (tableLen * 0.72);
    [-1.45, 1.45].forEach((dz) => {
      addDecoBox(palace, 0.58, 0.5, 0.58, chX, floorY + 0.25, southZ + dz, velvetMat);
      addDecoBox(palace, 0.58, 0.65, 0.12, chX, floorY + 0.75, southZ + dz + (dz > 0 ? 0.24 : -0.24), accentMat);
    });
  }

  // Royal Canopy King Bed Suite (West half of South Wing)
  const bedX = minX + 5.2;
  addSolidBox(palace, colliders, 3.4, 0.75, 2.9, bedX, floorY + 0.375, southZ, woodMat, false, true);
  addDecoBox(palace, 3.1, 0.32, 2.6, bedX, floorY + 0.88, southZ, marbleMat);
  addDecoBox(palace, 2.2, 0.16, 2.62, bedX + 0.35, floorY + 1.02, southZ, velvetMat);
  // 4 Canopy Gold/Silver Bed Posts
  [-1.6, 1.6].forEach((dx) => {
    [-1.35, 1.35].forEach((dz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 8), accentMat);
      post.position.set(bedX + dx, floorY + 1.5, southZ + dz);
      palace.add(post);
    });
  });

  // 5. GRAND INTERIOR MARBLE STAIRCASE -> UPPER ROYAL GALLERY & OCEAN BALCONY!
  const stairZ = spec.cz - wingOffsetZ + 2.1;
  const stairXStart = spec.cx - 1.5;
  const stairXEnd = minX + 3.2;
  const stepCount = 12;
  const stairSpan = stairXStart - stairXEnd;
  for (let s = 0; s < stepCount; s++) {
    const t = (s + 0.5) / stepCount;
    const sx = stairXStart - t * stairSpan;
    const sy = floorY + t * spec.floorH;
    addDecoBox(palace, stairSpan / stepCount + 0.12, 0.22, 2.6, sx, sy - 0.11, stairZ, marbleMat);
  }
  walkableSurfaces.push({
    minX: stairXEnd - 0.6,
    maxX: stairXStart + 0.8,
    minZ: stairZ - 1.5,
    maxZ: stairZ + 1.5,
    baseHeight: floorY,
    isStair: true,
    stairAxis: 'x',
    stairStartCoord: stairXStart + 0.4,
    stairEndCoord: stairXEnd,
    stairStartHeight: floorY,
    stairEndHeight: upperY,
  });

  // Upper Gallery Floor Slabs (Leaving central chandelier atrium open, with walkable West, North, South galleries + East Ocean Balcony!)
  // West Upper Deck
  const westDeckMaxX = stairXEnd + 2.4;
  addDecoBox(palace, westDeckMaxX - minX, 0.28, spec.depthZ - 0.8, (minX + westDeckMaxX) * 0.5, upperY - 0.14, spec.cz, floorMarbleMat);
  walkableSurfaces.push({ minX: minX + 0.4, maxX: westDeckMaxX, minZ: minZ + 0.4, maxZ: maxZ - 0.4, baseHeight: upperY });

  // North & South Upper Wings
  [
    { z0: minZ + 0.4, z1: spec.cz - wingOffsetZ + 0.6 },
    { z0: spec.cz + wingOffsetZ - 0.6, z1: maxZ - 0.4 },
  ].forEach(({ z0, z1 }) => {
    addDecoBox(palace, spec.widthX - 0.8, 0.28, z1 - z0, spec.cx, upperY - 0.14, (z0 + z1) * 0.5, floorMarbleMat);
    walkableSurfaces.push({ minX: minX + 0.4, maxX: maxX - 0.4, minZ: z0, maxZ: z1, baseHeight: upperY });
  });

  // East Upper Walk-Out Oceanfront Balcony Terrace (Overlooking Fountain, Garage & Mega-Ships!)
  addDecoBox(palace, 5.2, 0.28, spec.depthZ - 2.0, maxX + 1.2, upperY - 0.14, spec.cz, marbleMat);
  addDecoBox(palace, 0.22, 1.05, spec.depthZ - 2.0, maxX + 3.7, upperY + 0.525, spec.cz, accentMat);
  walkableSurfaces.push({
    minX: maxX - 1.4,
    maxX: maxX + 3.6,
    minZ: minZ + 1.0,
    maxZ: maxZ - 1.0,
    baseHeight: upperY,
  });

  // Upper Story Exterior Facade (leaving wide East balcony walk-out archways open!)
  const wallMidY2 = upperY + spec.floorH * 0.5;
  addDecoBox(palace, wallT, spec.floorH, spec.depthZ, minX, wallMidY2, spec.cz, marbleMat, true, true);
  [minZ, maxZ].forEach((wz) => {
    addDecoBox(palace, spec.widthX, spec.floorH, wallT, spec.cx, wallMidY2, wz, marbleMat, true, true);
    // Exterior decorative windows on upper story
    addDecoBox(palace, spec.widthX - 6.0, 2.2, wallT + 0.12, spec.cx, wallMidY2, wz, glassMat);
  });
  // East upper facade with 2 wide open walk-out doors onto the Ocean Balcony
  addDecoBox(palace, wallT, spec.floorH, 5.5, maxX, wallMidY2, spec.cz, marbleMat, true, true);
  addDecoBox(palace, wallT, 1.2, spec.depthZ, maxX, roofY - 0.6, spec.cz, marbleMat);

  // 6. GRAND ROOF, CORNICE BALUSTRADES & TOWERING LUXURY DOMES!
  addDecoBox(palace, spec.widthX + 1.2, 0.45, spec.depthZ + 1.2, spec.cx, roofY + 0.1, spec.cz, marbleMat, true, true);
  addDecoBox(palace, spec.widthX + 1.6, 0.35, spec.depthZ + 1.6, spec.cx, roofY + 0.45, spec.cz, accentMat);

  // Central Royal Dome (Huge gleaming 24K gold dome for Sharu; sleek Sapphire dome for Sapu!)
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.domeRadius * 0.96, spec.domeRadius * 1.04, 2.2, 20),
    marbleMat
  );
  drum.position.set(spec.cx, roofY + 1.4, spec.cz);
  palace.add(drum);

  const mainDome = new THREE.Mesh(
    new THREE.SphereGeometry(spec.domeRadius, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    domeMat
  );
  mainDome.position.set(spec.cx, roofY + 2.2, spec.cz);
  mainDome.castShadow = true;
  palace.add(mainDome);

  // Crown Spire atop Central Dome
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.42, isSharu ? 4.4 : 2.8, 10), accentMat);
  spire.position.set(spec.cx, roofY + 2.2 + spec.domeRadius + (isSharu ? 2.0 : 1.2), spec.cz);
  palace.add(spire);

  // Twin Flanking Pavilion Domes (Extra grand silhouette for Sharu's Sovereign Palace!)
  const flankOffsets = isSharu
    ? [
        [spec.cx - halfW * 0.58, spec.cz - halfD * 0.58],
        [spec.cx - halfW * 0.58, spec.cz + halfD * 0.58],
        [spec.cx + halfW * 0.52, spec.cz - halfD * 0.58],
        [spec.cx + halfW * 0.52, spec.cz + halfD * 0.58],
      ]
    : [
        [spec.cx, spec.cz - halfD * 0.58],
        [spec.cx, spec.cz + halfD * 0.58],
      ];
  const subDomeGeo = new THREE.SphereGeometry(isSharu ? 3.2 : 2.3, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  flankOffsets.forEach(([fx, fz]) => {
    const sub = new THREE.Mesh(subDomeGeo, domeMat);
    sub.position.set(fx, roofY + 0.55, fz);
    palace.add(sub);
  });

  // Warm Interior Architectural Point Light (1 per palace so interiors glow warmly at dusk/night!)
  const palaceLight = new THREE.PointLight(isSharu ? 0xffe4a0 : 0xdbeafe, isSharu ? 28 : 20, 42, 1.6);
  palaceLight.position.set(chandX, chandY - 1.0, spec.cz);
  palace.add(palaceLight);

  worldGroup.add(palace);
}

// ============================================================================
// Luxury Open-Front Supercar & Superbike Garage Pavilion
// ============================================================================

function buildLuxuryGarage(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  walkableSurfaces: WalkableSurface[],
  x: number,
  y: number,
  z: number,
  widthX: number,
  depthZ: number,
  isSharu: boolean
): void {
  const garage = new THREE.Group();
  garage.name = isSharu ? 'SharuMegaGarage' : 'SapuLuxuryGarage';

  const floorMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0x1e293b : 0x0f172a,
    roughness: 0.22,
    metalness: 0.35,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xf8f3e6 : 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xeab308 : 0x38bdf8,
    roughness: 0.18,
    metalness: 0.9,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: isSharu ? 0xfef08a : 0xbae6fd,
    emissiveIntensity: 1.4,
  });

  const h = 5.4;
  // Glossy Showroom Slab
  addDecoBox(garage, widthX, 0.16, depthZ, x, y + 0.08, z, floorMat, false, true);
  walkableSurfaces.push({
    minX: x - widthX * 0.5,
    maxX: x + widthX * 0.5,
    minZ: z - depthZ * 0.5,
    maxZ: z + depthZ * 0.5,
    baseHeight: y + 0.16,
  });

  // Back (North) wall + Side (West & East) walls — South front is 100% OPEN so vehicles drive straight out!
  addSolidBox(garage, colliders, widthX, h, 0.5, x, y + h * 0.5, z - depthZ * 0.5, wallMat);
  addSolidBox(garage, colliders, 0.5, h, depthZ, x - widthX * 0.5, y + h * 0.5, z, wallMat);
  addSolidBox(garage, colliders, 0.5, h, depthZ, x + widthX * 0.5, y + h * 0.5, z, wallMat);

  // Cantilevered Showroom Roof + Glowing LED Light Strips
  addDecoBox(garage, widthX + 1.4, 0.55, depthZ + 2.2, x, y + h + 0.25, z + 0.5, wallMat, true, true);
  addDecoBox(garage, widthX + 1.6, 0.24, depthZ + 2.4, x, y + h + 0.62, z + 0.5, accentMat);
  addDecoBox(garage, widthX - 2.4, 0.12, 0.35, x, y + h - 0.1, z - 1.0, ledMat);
  addDecoBox(garage, widthX - 2.4, 0.12, 0.35, x, y + h - 0.1, z + 2.5, ledMat);

  // Parking bay divider stripes
  const bays = isSharu ? 7 : 5;
  for (let b = 0; b <= bays; b++) {
    const bx = x - widthX * 0.45 + (b / bays) * (widthX * 0.9);
    addDecoBox(garage, 0.14, 0.02, depthZ - 2.0, bx, y + 0.17, z + 0.4, accentMat);
  }

  // Front Fascia Illuminated Showroom Sign
  const signTex = createLuxurySignTexture(
    isSharu ? 'SHARU HYPER GARAGE' : 'SAPU LUXURY MOTORS',
    isSharu ? 'WORLD\'S #1 COLLECTION · SUPERCARS & SUPERBIKES' : 'ELITE SPORTS CARS & SUPERBIKES',
    isSharu ? '#1c1506' : '#08182e',
    isSharu ? '#facc15' : '#38bdf8',
    isSharu ? '#fde047' : '#e0f2fe',
    '#f8fafc'
  );
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(isSharu ? 13.5 : 10.5, 2.2),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  sign.position.set(x, y + h + 0.35, z + depthZ * 0.5 + 1.72);
  garage.add(sign);

  worldGroup.add(garage);
}

// ============================================================================
// Luxury Pool, Fountain Plaza & Coastal Walkable Pier
// ============================================================================

function buildResortAmenitiesAndPier(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  walkableSurfaces: WalkableSurface[],
  island: { x: number; z: number; radius: number; plateauRadius: number; plateauY: number },
  isSharu: boolean
): void {
  const group = new THREE.Group();
  group.name = isSharu ? 'SharuResortAmenities' : 'SapuResortAmenities';

  const y = island.plateauY;
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf8f5ec, roughness: 0.3 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isSharu ? 0xeab308 : 0x38bdf8,
    roughness: 0.18,
    metalness: 0.92,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.08,
    metalness: 0.15,
    emissive: 0x0891b2,
    emissiveIntensity: 0.42,
  });
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.72 });
  const stonePierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });

  // 1. Royal Fountain Plaza directly East of Palace
  const fx = isSharu ? island.x + 18 : island.x + 13;
  const fz = island.z;
  const basinR = isSharu ? 5.2 : 3.6;

  const basin = new THREE.Mesh(new THREE.CylinderGeometry(basinR, basinR + 0.4, 0.75, 20), marbleMat);
  basin.position.set(fx, y + 0.375, fz);
  group.add(basin);

  const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(basinR - 0.35, basinR - 0.35, 0.12, 20), waterMat);
  basinWater.position.set(fx, y + 0.72, fz);
  group.add(basinWater);

  const fountainPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, isSharu ? 3.4 : 2.4, 12), marbleMat);
  fountainPillar.position.set(fx, y + (isSharu ? 1.8 : 1.3), fz);
  group.add(fountainPillar);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(isSharu ? 1.05 : 0.72, 16, 16), accentMat);
  orb.position.set(fx, y + (isSharu ? 3.9 : 2.85), fz);
  group.add(orb);

  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(fx - basinR * 0.75, y, fz - basinR * 0.75),
      new THREE.Vector3(fx + basinR * 0.75, y + 2.5, fz + basinR * 0.75)
    )
  );

  // 2. Luxury Infinity Swimming Pool & Sun Lounger Deck
  const poolX = isSharu ? island.x + 15 : island.x + 12;
  const poolZ = isSharu ? island.z + 28 : island.z + 20;
  const poolW = isSharu ? 18 : 12;
  const poolD = isSharu ? 9 : 6.5;

  addDecoBox(group, poolW + 3.0, 0.22, poolD + 3.0, poolX, y + 0.11, poolZ, marbleMat);
  addDecoBox(group, poolW, 0.26, poolD, poolX, y + 0.15, poolZ, waterMat);

  // Sun Loungers along North side of pool
  const loungerCount = isSharu ? 5 : 3;
  const loungerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  for (let i = 0; i < loungerCount; i++) {
    const lx = poolX - poolW * 0.38 + (i / Math.max(1, loungerCount - 1)) * (poolW * 0.76);
    addDecoBox(group, 1.0, 0.35, 2.2, lx, y + 0.35, poolZ - poolD * 0.5 - 2.2, loungerMat);
  }

  // 3. Sharu's Private Cliffside Helipad (West-South plateau overlook)
  if (isSharu) {
    const hx = island.x - 28;
    const hz = island.z + 32;
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.0, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 })
    );
    pad.position.set(hx, y + 0.175, hz);
    pad.receiveShadow = true;
    group.add(pad);

    const ring = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.6, 24), accentMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(hx, y + 0.37, hz);
    group.add(ring);

    // Big Golden "H" Marking
    addDecoBox(group, 0.7, 0.04, 5.2, hx - 1.8, y + 0.37, hz, accentMat);
    addDecoBox(group, 0.7, 0.04, 5.2, hx + 1.8, y + 0.37, hz, accentMat);
    addDecoBox(group, 3.6, 0.04, 0.7, hx, y + 0.37, hz, accentMat);

    walkableSurfaces.push({
      minX: hx - 8.5,
      maxX: hx + 8.5,
      minZ: hz - 8.5,
      maxZ: hz + 8.5,
      baseHeight: y + 0.35,
    });
  }

  // 4. Grand Coastal Boulevard & Walkable Harbor Pier jutting East into the Ocean!
  const rampStartX = island.x + island.plateauRadius - 2;
  const rampEndX = island.x + island.radius - 2;
  const pierEndX = island.x + island.radius + (isSharu ? 20 : 16);
  const pierY = 1.65;
  const pierHalfW = isSharu ? 4.4 : 3.5;

  // Walkable Promenade Ramp connecting estate plateau down to coastal pier
  const rampSteps = 8;
  const rampSpan = rampEndX - rampStartX;
  for (let s = 0; s < rampSteps; s++) {
    const t = (s + 0.5) / rampSteps;
    const rx = rampStartX + t * rampSpan;
    const ry = y * (1 - t) + pierY * t;
    addDecoBox(group, rampSpan / rampSteps + 0.3, 0.4, pierHalfW * 2, rx, ry - 0.2, island.z, marbleMat);
  }
  walkableSurfaces.push({
    minX: rampStartX - 0.5,
    maxX: rampEndX + 0.5,
    minZ: island.z - pierHalfW,
    maxZ: island.z + pierHalfW,
    baseHeight: pierY,
    isStair: true,
    stairAxis: 'x',
    stairStartCoord: rampStartX,
    stairEndCoord: rampEndX,
    stairStartHeight: y,
    stairEndHeight: pierY,
  });

  // Main Teak Pier Deck extending out into deep coastal water
  const pierLen = pierEndX - rampEndX;
  addDecoBox(group, pierLen, 0.36, pierHalfW * 2, (rampEndX + pierEndX) * 0.5, pierY - 0.18, island.z, teakMat, false, true);
  walkableSurfaces.push({
    minX: rampEndX - 0.5,
    maxX: pierEndX + 0.5,
    minZ: island.z - pierHalfW,
    maxZ: island.z + pierHalfW,
    baseHeight: pierY,
  });

  // Stone/Timber Pier Pilings anchored into seabed + Gold/Silver Mooring Bollards
  const pilingGeo = new THREE.CylinderGeometry(0.28, 0.34, 6.2, 8);
  const bollardGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.65, 8);
  const pilingSteps = 5;
  for (let p = 0; p < pilingSteps; p++) {
    const px = rampEndX + 2.0 + (p / (pilingSteps - 1)) * (pierLen - 3.0);
    [-pierHalfW + 0.45, pierHalfW - 0.45].forEach((dz) => {
      const piling = new THREE.Mesh(pilingGeo, stonePierMat);
      piling.position.set(px, pierY - 3.2, island.z + dz);
      group.add(piling);

      const bollard = new THREE.Mesh(bollardGeo, accentMat);
      bollard.position.set(px, pierY + 0.32, island.z + dz);
      group.add(bollard);
    });
  }

  worldGroup.add(group);
}

// ============================================================================
// Bespoke Articulated Luxury Mogul Avatar for Sapu (Driven by Unified CMS!)
// ============================================================================

function createSapuLuxuryAvatar(): { root: THREE.Group; refs: ClassicRigRefs } {
  const root = new THREE.Group();
  root.name = 'SapuLuxuryAvatar';

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x0f2544, roughness: 0.42, metalness: 0.12 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.3, metalness: 0.25 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.18, metalness: 0.92 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd49b72, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.72 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.25, metalness: 0.35 });

  // Torso / Chest Group
  const chestGroup = new THREE.Group();
  chestGroup.position.set(0, 0.94, 0);
  root.add(chestGroup);

  const jacket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.26), suitMat);
  jacket.position.set(0, 0.28, 0);
  jacket.castShadow = true;
  chestGroup.add(jacket);

  const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.27), shirtMat);
  shirtV.position.set(0, 0.38, 0.01);
  chestGroup.add(shirtV);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.32, 0.285), tieMat);
  tie.position.set(0, 0.34, 0.015);
  chestGroup.add(tie);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.06, 0.27), shoeMat);
  belt.position.set(0, 0.02, 0);
  chestGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.28), goldMat);
  buckle.position.set(0, 0.02, 0.01);
  chestGroup.add(buckle);

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.6, 0);
  chestGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 10), skinMat);
  neck.position.set(0, 0.04, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.27, 0.24), skinMat);
  head.position.set(0, 0.2, 0);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.26), hairMat);
  hair.position.set(0, 0.34, -0.01);
  headGroup.add(hair);

  // Designer Sunglasses
  const shades = new THREE.Mesh(
    new THREE.BoxGeometry(0.21, 0.055, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.08, metalness: 0.9 })
  );
  shades.position.set(0, 0.22, 0.12);
  headGroup.add(shades);

  // Articulated Arms (with luxury gold watch on left wrist!)
  const makeArm = (side: number) => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.29, 0.51, 0);
    chestGroup.add(upper);

    const upperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.13), suitMat);
    upperMesh.position.set(0, -0.17, 0);
    upperMesh.castShadow = true;
    upper.add(upperMesh);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.34, 0);
    upper.add(forearm);

    const lowerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.3, 0.115), suitMat);
    lowerMesh.position.set(0, -0.15, 0);
    forearm.add(lowerMesh);

    if (side > 0) {
      const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.035, 10), goldMat);
      watch.position.set(0, -0.27, 0);
      forearm.add(watch);
    }

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), skinMat);
    hand.position.set(0, -0.34, 0);
    forearm.add(hand);

    return { upper, forearm };
  };

  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);

  // Articulated Legs
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.92, 0);
    root.add(leg);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.45, 0.17), suitMat);
    thigh.position.set(0, -0.225, 0);
    thigh.castShadow = true;
    leg.add(thigh);

    const calf = new THREE.Group();
    calf.position.set(0, -0.45, 0);
    leg.add(calf);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.42, 0.15), suitMat);
    shin.position.set(0, -0.21, 0);
    calf.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.26), shoeMat);
    shoe.position.set(0, -0.43, 0.04);
    calf.add(shoe);

    return { leg, calf };
  };

  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);

  return {
    root,
    refs: {
      rigGroup: root,
      chestGroup,
      headGroup,
      leftArmGroup: leftArm.upper,
      rightArmGroup: rightArm.upper,
      leftForearm: leftArm.forearm,
      rightForearm: rightArm.forearm,
      leftLegGroup: leftLeg.leg,
      rightLegGroup: rightLeg.leg,
      leftCalf: leftLeg.calf,
      rightCalf: rightLeg.calf,
    },
  };
}

// ============================================================================
// Master Builder: Sharu's Sovereign Island + Sapu's Royal Island
// ============================================================================

export function buildBillionaireIslands(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  doors: InteractiveDoor[],
  walkableSurfaces: WalkableSurface[],
  vehicles: DriveableVehicle[],
  blips: MapBlip[],
  factories: IslandVehicleFactories
): BillionaireIslandsResult {
  const dynamicRoots: THREE.Object3D[] = [];
  const floatingShips: FloatingShipAnim[] = [];
  const brains: BillionaireBrainAgent[] = [];

  // ==========================================================================
  // ISLAND 1: SHARU'S SOVEREIGN EMPIRE ISLAND (WORLD'S #1 RICHEST — $480B)
  // ==========================================================================
  buildSculptedIslandTerrain(worldGroup, SHARU_ISLAND, true);

  buildLuxuryPalace(worldGroup, colliders, doors, walkableSurfaces, {
    id: 'sharu',
    title: 'SHARU SOVEREIGN PALACE',
    vaultTitle: '$480,000,000,000 · SHARU GOLD TREASURY',
    cx: SHARU_ISLAND.x - 14, // -274
    cz: SHARU_ISLAND.z,      // -120
    baseY: SHARU_ISLAND.plateauY,
    widthX: 36,
    depthZ: 32,
    floorH: 5.0,
    domeRadius: 8.5,
    accentColor: 0xeab308, // 24K Gold
    domeColor: 0xfacc15,   // Gleaming Gold Dome
    carpetColor: 0x991b1b, // Imperial Crimson
    goldStacks: 8,
  });

  buildLuxuryGarage(
    worldGroup,
    colliders,
    walkableSurfaces,
    SHARU_ISLAND.x + 18, // -242
    SHARU_ISLAND.plateauY,
    SHARU_ISLAND.z - 34, // -154
    34,
    12,
    true
  );

  buildResortAmenitiesAndPier(worldGroup, colliders, walkableSurfaces, SHARU_ISLAND, true);

  // Sharu's Colossal 48m Sovereign Flagship Mega-Ship at East Harbor
  const sharuFlagship = buildCoastalMegaShip(
    worldGroup,
    SHARU_ISLAND.x + SHARU_ISLAND.radius + 26, // -158
    SHARU_ISLAND.z - 28,                       // -148
    Math.PI * 0.42,
    48,
    true
  );
  floatingShips.push(sharuFlagship);
  dynamicRoots.push(sharuFlagship.group);

  // Sharu's Stocked Luxury Mega-Garage Fleet (4 BMW M5s + 2 Superbikes + 1 ATV + Rooftop Helicopter + 2 Coastal Yachts!)
  const sharuY = SHARU_ISLAND.plateauY + 0.26;
  const sharuGarageZ = SHARU_ISLAND.z - 32;
  const placeVehicle = (v: DriveableVehicle, id: string, x: number, y: number, z: number, heading: number) => {
    v.id = id;
    v.position.set(x, y, z);
    v.heading = heading;
    v.group.position.copy(v.position);
    v.group.rotation.y = heading;
    worldGroup.add(v.group);
    vehicles.push(v);
  };

  placeVehicle(factories.createBMWM5Mesh('Sharu 24K Gold BMW M5 Sovereign', 0xd97706), 'veh_sharu_m5_gold', -255, sharuY, sharuGarageZ, 0);
  placeVehicle(factories.createBMWM5Mesh('Sharu Obsidian Royal BMW M5', 0x111827), 'veh_sharu_m5_obsidian', -249.5, sharuY, sharuGarageZ, 0);
  placeVehicle(factories.createBMWM5Mesh('Sharu Imperial Ruby BMW M5', 0x991b1b), 'veh_sharu_m5_crimson', -244, sharuY, sharuGarageZ, 0);
  placeVehicle(factories.createBMWM5Mesh('Sharu Diamond Pearl BMW M5', 0xf8fafc), 'veh_sharu_m5_pearl', -238.5, sharuY, sharuGarageZ, 0);
  placeVehicle(createUpgradedMotorcycleMesh('Sharu Sovereign Ninja ZX-6R Gold', 'zx6r', 0xf59e0b), 'veh_sharu_bike_gold', -233.5, sharuY - 0.08, sharuGarageZ, 0);
  placeVehicle(createUpgradedMotorcycleMesh('Sharu Emperor Z-H2 Streetfighter', 'streetfighter', 0xdc2626), 'veh_sharu_bike_street', -230.2, sharuY - 0.08, sharuGarageZ, 0);
  placeVehicle(factories.createYamahaRaptorATVMesh('Sharu Sovereign Raptor 700R ATV'), 'veh_sharu_atv', -226.5, sharuY - 0.08, sharuGarageZ, 0);

  // Sharu's Private Island Helipad Helicopter
  placeVehicle(
    factories.createHelicopterMesh('Sharu Sovereign Ka-60 Gold Helicopter', 0x111827, 0xfacc15),
    'veh_sharu_helo',
    SHARU_ISLAND.x - 28,
    SHARU_ISLAND.plateauY + 0.55,
    SHARU_ISLAND.z + 32,
    Math.PI * 0.5
  );

  // Sharu's 2 Driveable Coastal Yachts moored at his Sovereign Harbor Pier
  placeVehicle(
    factories.createSuperYachtMesh('Sharu Sovereign 50 Gold Yacht', 0xfef3c7),
    'veh_sharu_yacht_1',
    SHARU_ISLAND.x + SHARU_ISLAND.radius + 18,
    0.1,
    SHARU_ISLAND.z + 10,
    Math.PI * 0.5
  );
  placeVehicle(
    factories.createSuperYachtMesh('Sharu Imperial 50 Obsidian Yacht', 0x0f172a),
    'veh_sharu_yacht_2',
    SHARU_ISLAND.x + SHARU_ISLAND.radius + 18,
    0.1,
    SHARU_ISLAND.z - 10,
    Math.PI * 0.5
  );

  // ==========================================================================
  // ISLAND 2: SAPU'S ROYAL ESTATE ISLAND (BILLIONAIRE MOGUL — $95B)
  // ==========================================================================
  buildSculptedIslandTerrain(worldGroup, SAPU_ISLAND, false);

  buildLuxuryPalace(worldGroup, colliders, doors, walkableSurfaces, {
    id: 'sapu',
    title: 'SAPU ROYAL PALACE',
    vaultTitle: '$95,000,000,000 · SAPU ROYAL VAULT',
    cx: SAPU_ISLAND.x - 11, // -256
    cz: SAPU_ISLAND.z,      // 125
    baseY: SAPU_ISLAND.plateauY,
    widthX: 26,
    depthZ: 24,
    floorH: 4.5,
    domeRadius: 5.6,
    accentColor: 0x38bdf8, // Royal Sapphire/Chrome
    domeColor: 0x1d4ed8,   // Deep Sapphire Dome
    carpetColor: 0x1e3a8a, // Royal Navy Velvet
    goldStacks: 5,
  });

  buildLuxuryGarage(
    worldGroup,
    colliders,
    walkableSurfaces,
    SAPU_ISLAND.x + 11, // -234
    SAPU_ISLAND.plateauY,
    SAPU_ISLAND.z - 25, // 100
    24,
    10,
    false
  );

  buildResortAmenitiesAndPier(worldGroup, colliders, walkableSurfaces, SAPU_ISLAND, false);

  // Sapu's 32m Sapphire Luxury Super-Ship moored off East Pier
  const sapuFlagship = buildCoastalMegaShip(
    worldGroup,
    SAPU_ISLAND.x + SAPU_ISLAND.radius + 22, // -167
    SAPU_ISLAND.z + 24,                      // 149
    Math.PI * 0.55,
    32,
    false
  );
  floatingShips.push(sapuFlagship);
  dynamicRoots.push(sapuFlagship.group);

  // Sapu's Stocked Luxury Motors Garage Fleet (2 BMW M5s + 2 Superbikes + 1 ATV + 1 Coastal Yacht!)
  const sapuY = SAPU_ISLAND.plateauY + 0.26;
  const sapuGarageZ = SAPU_ISLAND.z - 23;
  placeVehicle(factories.createBMWM5Mesh('Sapu Sapphire Blue BMW M5', 0x1d4ed8), 'veh_sapu_m5_sapphire', -243, sapuY, sapuGarageZ, 0);
  placeVehicle(factories.createBMWM5Mesh('Sapu Emerald Chrome BMW M5', 0x059669), 'veh_sapu_m5_emerald', -237, sapuY, sapuGarageZ, 0);
  placeVehicle(createUpgradedMotorcycleMesh('Sapu Apex Ninja ZX-6R', 'zx6r', 0x06b6d4), 'veh_sapu_bike_cyan', -231.5, sapuY - 0.08, sapuGarageZ, 0);
  placeVehicle(createUpgradedMotorcycleMesh('Sapu Royal Café Scrambler', 'scrambler', 0xf59e0b), 'veh_sapu_bike_retro', -228.0, sapuY - 0.08, sapuGarageZ, 0);
  placeVehicle(factories.createYamahaRaptorATVMesh('Sapu Island Raptor 700R ATV'), 'veh_sapu_atv', -224.2, sapuY - 0.08, sapuGarageZ, 0);

  // Sapu's Driveable Coastal Yacht moored at his Yacht Dock
  placeVehicle(
    factories.createSuperYachtMesh('Sapu Sapphire 50 Superyacht', 0x1e3a8a),
    'veh_sapu_yacht_1',
    SAPU_ISLAND.x + SAPU_ISLAND.radius + 16,
    0.1,
    SAPU_ISLAND.z - 9,
    Math.PI * 0.5
  );

  // ==========================================================================
  // AUTONOMOUS BILLIONAIRE CHARACTER BRAINS: SHARU (#1 RICHEST) & SAPU (MOGUL)
  // ==========================================================================

  // 1. SHARU — Loaded from uploaded `public/assets/models/sheru_bhai.glb`!
  const sharuGroup = new THREE.Group();
  sharuGroup.name = 'BillionaireBrain_Sharu';
  const sharuStartX = SHARU_ISLAND.x + 8;
  const sharuStartZ = SHARU_ISLAND.z;
  sharuGroup.position.set(sharuStartX, SHARU_ISLAND.plateauY, sharuStartZ);
  sharuGroup.add(createCharacterShadowDisc());

  const sharuBadge = '👑 SHARU · WORLD\'S #1 RICHEST ($480B)';
  const sharuBubble = createBillionaireBubble(
    sharuBadge,
    'Welcome to my Sovereign Island — $480B empire!',
    '#facc15'
  );
  sharuGroup.add(sharuBubble.sprite);
  worldGroup.add(sharuGroup);
  dynamicRoots.push(sharuGroup);

  const sharuBrain: BillionaireBrainAgent = {
    id: 'sharu',
    displayName: 'Sharu',
    titleBadge: sharuBadge,
    netWorthLabel: '$480 Billion (#1 Richest in the World)',
    accentHex: '#facc15',
    group: sharuGroup,
    position: new THREE.Vector3(sharuStartX, SHARU_ISLAND.plateauY, sharuStartZ),
    yaw: Math.PI * 0.5,
    speed: 0,
    walkCycle: 0,
    waypoints: [
      { x: -252, y: 4.0, z: -120, location: 'plaza', lookYaw: Math.PI * 0.5, dwellSec: 5.5 },
      { x: -264, y: 4.35, z: -120, location: 'palace', lookYaw: -Math.PI * 0.5, dwellSec: 6.0 },
      { x: -272, y: 4.35, z: -131, location: 'vault', lookYaw: Math.PI, dwellSec: 6.5 },
      { x: -252, y: 4.0, z: -120, location: 'plaza', dwellSec: 3.0 },
      { x: -242, y: 4.0, z: -143, location: 'garage', lookYaw: Math.PI, dwellSec: 6.5 },
      { x: -245, y: 4.0, z: -102, location: 'pool', lookYaw: 0, dwellSec: 5.5 },
      { x: -178, y: 1.65, z: -120, location: 'harbor', lookYaw: Math.PI * 0.35, dwellSec: 6.5 },
    ],
    waypointIndex: 0,
    state: 'inspecting',
    stateTimer: 3.5,
    speechTimer: 0,
    dialogueIndex: 0,
    greetLines: [
      'Welcome! I\'m Sharu — $480B net worth, richest person on Earth!',
      'Notice my island is bigger and richer than Sapu\'s? Pure 24K gold domes!',
      'Take any BMW M5, superbike, yacht, or my Ka-60 helicopter — all yours!',
      'Check my palace North Wing — stacks of 24K gold bullion & royal jewels!',
      'Look at S.Y. Sharu Empire at my coast — 48 meters of pure billionaire power!',
    ],
    locationThoughts: {
      palace: [
        'Nothing beats a 24K gold-domed grand palace with crystal chandeliers.',
        'Every marble slab here was flown in for the world\'s #1 billionaire.',
      ],
      vault: [
        'Counting another $12 Billion in 24K gold reserves today...',
        'Sapu\'s $95B vault is nice, but mine is five times larger!',
      ],
      plaza: [
        'My golden fountain plaza shines all the way to Downtown.',
        'Being the world\'s richest means owning the finest island on the sea.',
      ],
      garage: [
        'Four custom BMW M5s, two superbikes, an ATV — which one shall I drive?',
        'My 24K Gold BMW M5 Sovereign is always tuned and ready.',
      ],
      pool: [
        'Infinity pool overlooking the endless Pacific — pure sovereign life.',
        'Thinking about buying another continent after lunch...',
      ],
      harbor: [
        'S.Y. Sharu Empire — 48m flagship plus twin coastal superyachts!',
        'My coastal fleet rules every wave between here and the city.',
      ],
    },
    bubble: sharuBubble,
  };
  brains.push(sharuBrain);

  // Load real uploaded `sheru_bhai.glb` onto Sharu's Brain Agent!
  createCharacterInstance('sharu')
    .then((inst) => {
      sharuBrain.uploadedInstance = inst;
      sharuGroup.add(inst.root);
    })
    .catch((err) => {
      console.warn('[BillionaireIslands] Failed to load sheru_bhai.glb for Sharu AI:', err);
    });

  // 2. SAPU — Luxury Articulated Billionaire Rival Character ($95B Mogul)
  const sapuGroup = new THREE.Group();
  sapuGroup.name = 'BillionaireBrain_Sapu';
  const sapuStartX = SAPU_ISLAND.x + 6;
  const sapuStartZ = SAPU_ISLAND.z;
  sapuGroup.position.set(sapuStartX, SAPU_ISLAND.plateauY, sapuStartZ);
  sapuGroup.add(createCharacterShadowDisc());

  const sapuAvatar = createSapuLuxuryAvatar();
  sapuGroup.add(sapuAvatar.root);

  const sapuBadge = '💎 SAPU · BILLIONAIRE MOGUL ($95B)';
  const sapuBubble = createBillionaireBubble(
    sapuBadge,
    'Welcome to Sapu\'s Royal Island — $95B luxury estate!',
    '#38bdf8'
  );
  sapuGroup.add(sapuBubble.sprite);
  worldGroup.add(sapuGroup);
  dynamicRoots.push(sapuGroup);

  const sapuBrain: BillionaireBrainAgent = {
    id: 'sapu',
    displayName: 'Sapu',
    titleBadge: sapuBadge,
    netWorthLabel: '$95 Billion (Billionaire Mogul)',
    accentHex: '#38bdf8',
    group: sapuGroup,
    position: new THREE.Vector3(sapuStartX, SAPU_ISLAND.plateauY, sapuStartZ),
    yaw: Math.PI * 0.5,
    speed: 0,
    walkCycle: 0,
    waypoints: [
      { x: -239, y: 3.6, z: 125, location: 'plaza', lookYaw: Math.PI * 0.5, dwellSec: 5.0 },
      { x: -250, y: 3.95, z: 125, location: 'palace', lookYaw: -Math.PI * 0.5, dwellSec: 6.0 },
      { x: -256, y: 3.95, z: 117, location: 'vault', lookYaw: Math.PI, dwellSec: 6.0 },
      { x: -239, y: 3.6, z: 125, location: 'plaza', dwellSec: 3.0 },
      { x: -234, y: 3.6, z: 110, location: 'garage', lookYaw: Math.PI, dwellSec: 6.0 },
      { x: -233, y: 3.6, z: 138, location: 'pool', lookYaw: 0, dwellSec: 5.0 },
      { x: -182, y: 1.65, z: 125, location: 'harbor', lookYaw: Math.PI * 0.5, dwellSec: 6.0 },
    ],
    waypointIndex: 0,
    state: 'inspecting',
    stateTimer: 4.0,
    speechTimer: 0,
    dialogueIndex: 0,
    greetLines: [
      'Hey! I\'m Sapu — $95 Billion mogul. Welcome to my Royal Island!',
      'Sharu has a bigger island & $480B, sure — but my Sapphire Palace is pure elegance!',
      'Feel free to drive my Sapphire BMW M5, bikes, or sail my coastal yacht!',
      'Step inside my palace and see the North Vault — $95B and climbing fast!',
      'One day I\'ll build an island to rival Sharu\'s Sovereign Empire!',
    ],
    locationThoughts: {
      palace: [
        'White marble and sapphire domes — modern billionaire perfection.',
        'My palace is sleek, refined, and built for royalty.',
      ],
      vault: [
        '$95 Billion secured... closing the gap on Sharu one deal at a time!',
        'Gold bars and sapphire gems gleaming in my private vault.',
      ],
      plaza: [
        'Fresh sea breeze across Sapu\'s Royal Estate.',
        'Not everyone gets their own private paradise island!',
      ],
      garage: [
        'Sapphire M5, Emerald M5, Apex Ninja, Scrambler & Raptor ATV — ready to roll.',
        'Sharu may have more cars, but every machine in my garage is hand-picked.',
      ],
      pool: [
        'Relaxing by the sapphire pool before the next billion-dollar merger.',
        'Life at $95 Billion is pretty sweet!',
      ],
      harbor: [
        'S.Y. Sapu Royal looking sharp at 32 meters on the coastline!',
        'My Sapphire 50 Superyacht is fueled and ready to race across the sea.',
      ],
    },
    bubble: sapuBubble,
    proceduralController: new CharacterMotionController(),
    proceduralRefs: sapuAvatar.refs,
  };
  brains.push(sapuBrain);

  // ==========================================================================
  // GPS & FAST-TRAVEL MAP BLIPS FOR BOTH ISLANDS
  // ==========================================================================
  blips.unshift(
    {
      id: 'blip_sharu_island',
      name: 'Sharu\'s Sovereign Island ($480B Palace)',
      type: 'safehouse',
      x: SHARU_ISLAND.x + 12,
      z: SHARU_ISLAND.z,
      color: '#facc15',
      description: 'World\'s #1 Richest Person Sharu\'s massive private island with 24K Gold-Domed Grand Palace, $480B Gold Vault, 7-vehicle Mega-Garage, Helipad & 48m Mega-Ship Harbor.',
    },
    {
      id: 'blip_sharu_garage',
      name: 'Sharu\'s Hypercar Mega-Garage',
      type: 'garage',
      x: SHARU_ISLAND.x + 18,
      z: SHARU_ISLAND.z - 24,
      color: '#f59e0b',
      description: '4 custom BMW M5 supercars, 2 superbikes, and a Raptor ATV parked inside Sharu\'s golden showcase pavilion.',
    },
    {
      id: 'blip_sharu_harbor',
      name: 'Sharu\'s Mega-Ship Harbor & Yachts',
      type: 'marina',
      x: SHARU_ISLAND.x + SHARU_ISLAND.radius + 8,
      z: SHARU_ISLAND.z,
      color: '#eab308',
      description: 'Home to the 48m S.Y. Sharu Empire flagship cruise yacht and two driveable luxury coastal superyachts.',
    },
    {
      id: 'blip_sapu_island',
      name: 'Sapu\'s Royal Island ($95B Palace)',
      type: 'safehouse',
      x: SAPU_ISLAND.x + 10,
      z: SAPU_ISLAND.z,
      color: '#38bdf8',
      description: 'Billionaire mogul Sapu\'s separate luxury island featuring a Sapphire-Domed Grand Palace, $95B Vault, 5-vehicle Luxury Garage & 32m Super-Ship Pier.',
    },
    {
      id: 'blip_sapu_garage',
      name: 'Sapu\'s Luxury Motors Garage',
      type: 'garage',
      x: SAPU_ISLAND.x + 11,
      z: SAPU_ISLAND.z - 15,
      color: '#0ea5e9',
      description: 'Sapphire & Emerald BMW M5s, Apex Ninja superbike, Café Scrambler, and Raptor ATV ready to drive.',
    },
    {
      id: 'blip_sapu_harbor',
      name: 'Sapu\'s Coastal Yacht Pier',
      type: 'marina',
      x: SAPU_ISLAND.x + SAPU_ISLAND.radius + 6,
      z: SAPU_ISLAND.z,
      color: '#06b6d4',
      description: 'Private sapphire pier mooring the 32m S.Y. Sapu Royal luxury ship and a driveable Sapphire 50 Superyacht.',
    }
  );

  // ==========================================================================
  // ZERO-ALLOCATION FRAME UPDATE (SHIPS BOBBING + SHARU & SAPU AI BRAINS)
  // ==========================================================================
  const update = (time: number, delta: number, playerPos: THREE.Vector3) => {
    const dt = Math.min(Math.max(delta, 0.001), 0.05);

    // 1. Gentle realistic ocean wave bobbing & roll for coastal mega-ships
    for (let i = 0; i < floatingShips.length; i++) {
      const s = floatingShips[i];
      const waveY = getWaveHeight(s.baseX, s.baseZ, time) * 0.45;
      s.group.position.y = s.baseY + waveY;
      s.group.rotation.z = Math.sin(time * 0.9 + s.phase) * 0.018;
      s.group.rotation.x = Math.cos(time * 0.72 + s.phase) * 0.012;
    }

    // 2. Autonomous Billionaire AI Brains (Sharu & Sapu)
    for (let i = 0; i < brains.length; i++) {
      const agent = brains[i];
      const dxP = playerPos.x - agent.position.x;
      const dzP = playerPos.z - agent.position.z;
      const distPlayer = Math.hypot(dxP, dzP);

      // Show speech bubble crisply when player is within 55m, hide far away
      agent.bubble.sprite.visible = distPlayer < 58;

      let poseMode: CharacterPoseMode = 'idle';
      let speedRatio = 0;

      if (distPlayer < 13.5) {
        // GREET_PLAYER Brain State: stop, face player, wave & deliver billionaire dialogue!
        if (agent.state !== 'greeting') {
          agent.state = 'greeting';
          agent.speechTimer = 5.0;
          const line = agent.greetLines[agent.dialogueIndex % agent.greetLines.length];
          agent.dialogueIndex++;
          redrawBillionaireBubble(agent.bubble, agent.titleBadge, line, agent.accentHex);
        } else {
          agent.speechTimer -= dt;
          if (agent.speechTimer <= 0) {
            agent.speechTimer = 5.5;
            const line = agent.greetLines[agent.dialogueIndex % agent.greetLines.length];
            agent.dialogueIndex++;
            redrawBillionaireBubble(agent.bubble, agent.titleBadge, line, agent.accentHex);
          }
        }

        const targetYaw = Math.atan2(dxP, dzP);
        let diff = targetYaw - agent.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        agent.yaw += diff * Math.min(1, dt * 6.5);
        agent.speed = 0;
        poseMode = distPlayer < 9.5 ? 'wave' : 'idle';
      } else {
        if (agent.state === 'greeting') {
          agent.state = 'walking';
        }

        const wp = agent.waypoints[agent.waypointIndex];
        const dx = wp.x - agent.position.x;
        const dz = wp.z - agent.position.z;
        const distWp = Math.hypot(dx, dz);

        if (agent.state === 'walking') {
          if (distWp < 1.05) {
            agent.state = 'inspecting';
            agent.stateTimer = wp.dwellSec;
            agent.speed = 0;
            const thoughts = agent.locationThoughts[wp.location];
            const thought = thoughts[agent.dialogueIndex % thoughts.length];
            agent.dialogueIndex++;
            redrawBillionaireBubble(agent.bubble, agent.titleBadge, thought, agent.accentHex);
          } else {
            const walkSpeed = 2.65;
            const step = Math.min(distWp, walkSpeed * dt);
            agent.position.x += (dx / distWp) * step;
            agent.position.z += (dz / distWp) * step;

            // Sample smooth height (palace floor, pier ramp, or island terrain)
            const targetY = computeAgentSurfaceY(agent.id, agent.position.x, agent.position.z, wp.y);
            agent.position.y += (targetY - agent.position.y) * Math.min(1, dt * 10);

            const targetYaw = Math.atan2(dx, dz);
            let diff = targetYaw - agent.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            agent.yaw += diff * Math.min(1, dt * 7.0);
            agent.speed = walkSpeed;
            poseMode = 'move';
            speedRatio = 0.55;
          }
        } else {
          // Inspecting current estate location (vault, garage, harbor, pool, palace)
          agent.stateTimer -= dt;
          if (wp.lookYaw !== undefined) {
            let diff = wp.lookYaw - agent.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            agent.yaw += diff * Math.min(1, dt * 4.0);
          }
          agent.speed = 0;
          poseMode = 'idle';

          if (agent.stateTimer <= 0) {
            agent.waypointIndex = (agent.waypointIndex + 1) % agent.waypoints.length;
            agent.state = 'walking';
          }
        }
      }

      agent.group.position.copy(agent.position);
      agent.group.rotation.y = agent.yaw;

      if (poseMode === 'move') {
        agent.walkCycle += dt * 6.8;
      }

      const poseInput = {
        mode: poseMode,
        time,
        walkCycle: agent.walkCycle,
        speedRatio,
        isSprinting: false,
        slopeLean: 0,
        steerAngle: 0,
        landingImpact: 0,
        workVariant: 0,
      };

      if (agent.uploadedInstance) {
        applyCharacterPose(agent.uploadedInstance, poseInput, dt);
      } else if (agent.proceduralController && agent.proceduralRefs) {
        const pose = agent.proceduralController.update(poseInput, dt);
        applyUnifiedPoseToClassicRig(agent.proceduralRefs, pose);
      }
    }
  };

  return { dynamicRoots, update };
}

function computeAgentSurfaceY(id: 'sharu' | 'sapu', x: number, z: number, fallbackY: number): number {
  if (id === 'sharu') {
    // Inside Sharu Palace footprint
    if (x >= -292 && x <= -255 && z >= -136 && z <= -104) return 4.35;
    // Coastal Pier Ramp & Pier Deck
    if (x >= -206 && x <= -164 && Math.abs(z - SHARU_ISLAND.z) <= 5.0) {
      if (x >= -186) return 1.65;
      const t = THREE.MathUtils.clamp((x - -206) / 20, 0, 1);
      return 4.0 * (1 - t) + 1.65 * t;
    }
  } else {
    // Inside Sapu Palace footprint
    if (x >= -269 && x <= -242 && z >= 113 && z <= 137) return 3.95;
    // Coastal Pier Ramp & Pier Deck
    if (x >= -207 && x <= -173 && Math.abs(z - SAPU_ISLAND.z) <= 4.2) {
      if (x >= -191) return 1.65;
      const t = THREE.MathUtils.clamp((x - -207) / 16, 0, 1);
      return 3.6 * (1 - t) + 1.65 * t;
    }
  }
  const terrain = getTerrainElevation(x, z);
  return Number.isFinite(terrain) && terrain > 0.2 ? terrain : fallbackY;
}
