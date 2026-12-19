/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  PlayerStats,
  ControlMode,
  CharacterSkinId,
  SimulationMode,
  ActiveInteractableState,
  NearbyInteractableUI,
  NearbyVehicleSeatUI,
} from '../types';
import { DriveableVehicle, InteractiveDoor, WalkableSurface, INFRASTRUCTURE_BUILDING_THEMES, getTerrainElevation, getWaveHeight, getDistanceOutsideCoast } from './worldGenerator';
import { RaceTrackData } from './raceTrack';
import { gameAudio } from '../audio/soundEngine';
import { ParticleSystem } from './particles';
import { SpatialColliderGrid, SolidCollisionResult } from '../shared/spatialGrid';
import {
  InputFlag,
  PLAYER_ACTION_COOLDOWN_MS,
  PLAYER_STRIKE_DAMAGE,
  PLAYER_STRIKE_RANGE_M,
  VehicleSeatResultMessage,
  WorldInteractResultMessage,
} from '../shared/protocol';
import { clampToCoastalBarrier, SHARU_ISLAND, SAPU_ISLAND } from '../shared/terrainMath';
import { DEFAULT_MAX_HEALTH, HealthComponent } from '../shared/healthSystem';
import { getVehicleSeatDef, getVehicleSeats } from '../shared/vehicleSeats';
import { InteractableSlotDef, WorldInteractableDef } from '../shared/worldInteractables';
import {
  CHARACTER_ROSTER,
  UploadedCharacterModelId,
  CharacterInstance,
  createCharacterInstance,
  applyPoseDirectToCharacter,
  createCharacterShadowDisc,
} from './characterAssets';
import {
  CharacterMotionController,
  ClassicRigRefs,
  CMSPoseMode,
  applyUnifiedPoseToClassicRig,
} from './characterMotionSystem';

// Invisible Coastal Perimeter Barrier: exactly 100m beyond BOTH the City Coastline AND the Extended Eastern 100km Racing Valley
// City Zone + 100m: x [-168..260], z [-290..300]
// Eastern Parkland & 100km Track + 100m: x [50..6700], z [-2900..2900]
export const COAST_BARRIER_CITY = { minX: -168, maxX: 260, minZ: -290, maxZ: 300 } as const;
export const COAST_BARRIER_EAST = { minX: 50, maxX: 6700, minZ: -2900, maxZ: 2900 } as const;

export class PlayerController {
  public characterGroup: THREE.Group;
  public camera: THREE.PerspectiveCamera;
  public playerPosition: THREE.Vector3 = new THREE.Vector3(14, 3.25, 60); // Starts outside on Safehouse Motor Court
  public playerVelocity: THREE.Vector3 = new THREE.Vector3();
  public playerHeading: number = Math.PI; // Pointing forward down the driveway towards BMW M5 & Kawasaki Ninja
  private currentSpeed: number = 0; // True forward momentum locked to facing direction

  // High-Fidelity Character Rig Parts (Classic Articulated Operator + Uploaded 3D GLB Avatars)
  private classicRigGroup: THREE.Group;
  private uploadedAvatarContainer: THREE.Group;
  private playerShadowDisc: THREE.Mesh;
  private uploadedAvatars = new Map<UploadedCharacterModelId, CharacterInstance>();
  private loadingAvatars = new Set<UploadedCharacterModelId>();
  public activeCharacter: CharacterSkinId = 'luffy';
  private activeCharacterRequest: CharacterSkinId = 'luffy';
  private avatarElapsedTime: number = 0;
  private currentSlopeLean: number = 0;
  public isCurrentlySwimming: boolean = false;
  public isUnderwater: boolean = false;
  private swimPoseMode: 'float' | 'swim' | 'dive' = 'float';
  private swimPitch: number = 0;
  private swimStrokePhase: number = 0;
  private verticalSwimVel: number = 0;
  private swimSplashAccum: number = 0;
  private oxygenLevel: number = 100;
  public onCharacterChange?: (skin: CharacterSkinId) => void;
  public onVehicleStateChange?: (action: 'enter' | 'exit', vehicleId: string) => void;
  public onVehicleSeatAction?: (action: 'enter' | 'exit' | 'switch', vehicleId: string, seatIndex?: number) => void;
  public onWorldInteractAction?: (action: 'enter' | 'exit', objectId: string, slotIndex?: number) => void;
  public onPlayerAction?: (action: 'strike' | 'guard', active?: boolean, targetNpcId?: string) => void;
  public onRequestRespawn?: () => void;
  public onDoorToggled?: (doorId: string, isOpen: boolean) => void;
  public canEnterVehicle?: (vehicleId: string, seatIndex?: number) => boolean;
  public buildNearbyVehicleSeatUI?: (vehicle: DriveableVehicle, localSeatIndex: number) => NearbyVehicleSeatUI;
  public setOfflineVehicleSeat?: (vehicleId: string, seatIndex: number, occupied: boolean) => void;
  public findNearestInteractable?: (pos: THREE.Vector3) => { def: WorldInteractableDef; ui: NearbyInteractableUI; distance: number } | null;
  public getInteractableDef?: (objectId: string) => WorldInteractableDef | undefined;
  public getInteractableSlot?: (objectId: string, slotIndex: number) => InteractableSlotDef | undefined;
  public occupyOfflineInteractable?: (objectId: string, preferredSlot?: number) => number;
  public releaseOfflineInteractable?: (objectId: string) => void;
  public onLocalStrikeHitCheck?: (origin: THREE.Vector3, forwardX: number, forwardZ: number, rangeM: number, damage: number) => { hitNpcId: string | null };

  // Simulation Mode, Multi-Seat, World Interaction, Stylized Action & Health State
  public simulationMode: SimulationMode = 'OFFLINE';
  public readonly health = new HealthComponent(DEFAULT_MAX_HEALTH);
  public vehicleSeatIndex: number = -1;
  public vehicleSeatRole: 'driver' | 'passenger' | 'none' = 'none';
  public activeInteractable: ActiveInteractableState | null = null;
  private nearestInteractable: { def: WorldInteractableDef; ui: NearbyInteractableUI; distance: number } | null = null;
  private actionState: 'none' | 'strike' | 'guard' = 'none';
  private actionStrikeTimer: number = 0;
  private actionCooldownTimer: number = 0;
  private isGuarding: boolean = false;
  private respawnRequestPending: boolean = false;
  private pendingSeatRequestAtMs: number = 0;
  private pendingSeatGuard: { expectedInVehicle: boolean; untilMs: number } | null = null;
  private readonly scratchSeatOffset = new THREE.Vector3();
  private chestGroup: THREE.Group;
  private headGroup: THREE.Group;
  private leftArmGroup: THREE.Group;
  private rightArmGroup: THREE.Group;
  private leftForearm: THREE.Group;
  private rightForearm: THREE.Group;
  private leftLegGroup: THREE.Group;
  private rightLegGroup: THREE.Group;
  private leftCalf: THREE.Group;
  private rightCalf: THREE.Group;

  // Unified Character Motion System (CMS) driving Classic + ALL Uploaded 3D Avatars identically
  private readonly playerCMS = new CharacterMotionController();
  private classicRigRefs!: ClassicRigRefs;

  // Animation values
  private walkCycle: number = 0;
  private bankAngle: number = 0;
  private smoothRunBlend: number = 0;
  private smoothThrottle: number = 0;
  private smoothBrake: number = 0;
  private readonly smoothLookTarget = new THREE.Vector3();
  private hasInitLookTarget: boolean = false;

  // State
  public isSprinting: boolean = false;
  public isJumping: boolean = false;
  public inVehicle: boolean = false;
  public activeVehicle: DriveableVehicle | null = null;
  public stats: PlayerStats = {
    health: DEFAULT_MAX_HEALTH,
    maxHealth: DEFAULT_MAX_HEALTH,
    isActive: true,
    armor: 100,
    cash: 1250000,
    wantedLevel: 0,
    zoneName: 'Universal Safehouse',
    speedKmh: 0,
    inVehicle: false,
    vehicleType: 'none',
    vehicleSeatIndex: -1,
    vehicleSeatRole: 'none',
    activeCharacter: 'luffy',
    gear: '1',
    rpm: 900,
    clockTime: '12:00',
    isDrifting: false,
    actionState: 'none',
    isGuardActive: false,
    nearInteractable: null,
    activeInteractable: null,
    nearbyVehicleSeatUI: null,
  };

  // Realism Physics & Dynamics Systems
  public particleSystem?: ParticleSystem;
  private currentMoveVel: THREE.Vector2 = new THREE.Vector2(0, 0); // Smooth horizontal momentum
  private landingImpact: number = 0; // Landing crouch shock absorption
  private cameraTrauma: number = 0; // Impact camera vibration
  private footstepTimer: number = 0;
  private prevVehicleSpeed: number = 0;
  private brakeStopHoldTimer: number = 0;
  private driftDirection: number = 0;
  private driftDuration: number = 0;
  private driftChainCount: number = 0;
  private driftChainTimer: number = 0;
  private activeSpinMode: 'none' | '360' | 'jturn' = 'none';
  private spinDir: number = 1;
  private spinTargetAngle: number = 0;
  private spinCompletedCount: number = 0;
  private driftCalloutText: string = '';
  private driftCalloutTimer: number = 0;
  private skidMarkAccum: number = 0;
  private prevVehicleGear: string = '1';
  private wasBoostActive: boolean = false;
  private readonly riderLocalPos = new THREE.Vector3();
  private clockMinutes: number = 720; // 12:00 PM start

  // Input & Camera Control States
  private keys: Record<string, boolean> = {};
  public controlMode: ControlMode = 'pc';
  private virtualJoyX: number = 0; // -1 (left) to +1 (right)
  private virtualJoyY: number = 0; // -1 (back) to +1 (forward)
  private virtualSprint: boolean = false;
  public mouseDeltaX: number = 0;
  public mouseDeltaY: number = 0;
  private camYaw: number = 0;
  private camPitch: number = 0.22;
  private camZoomScale: number = 1.0;
  private cameraMode: number = 0; // 0 = Chase, 1 = Sport Close, 2 = Wide Cinematic
  private manualLookTimer: number = 0;
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private cleanupInputs: (() => void) | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  public isPlaying: boolean = false;
  private pointerLockBlocked: boolean = false;
  public onPointerLockChange?: (locked: boolean) => void;

  // Collision, Walkable Surfaces & 100km Racing Circuit
  private colliders: THREE.Box3[] = [];
  private colliderGrid: SpatialColliderGrid<THREE.Box3>;
  private readonly collisionScratch: SolidCollisionResult = {
    x: 0,
    z: 0,
    collided: false,
    normalX: 0,
    normalZ: 0,
  };
  private walkableSurfaces: WalkableSurface[] = [];
  private raceTrack?: RaceTrackData;
  private playerRadius: number = 0.55;

  constructor(
    camera: THREE.PerspectiveCamera,
    colliders: THREE.Box3[],
    walkableSurfaces: WalkableSurface[] = [],
    canvasElement?: HTMLCanvasElement,
    raceTrack?: RaceTrackData,
    colliderGrid?: SpatialColliderGrid<THREE.Box3>
  ) {
    this.camera = camera;
    this.colliders = colliders;
    this.colliderGrid = colliderGrid ?? new SpatialColliderGrid<THREE.Box3>(colliders);
    this.walkableSurfaces = walkableSurfaces;
    this.canvasElement = canvasElement ?? null;
    this.raceTrack = raceTrack;
    if (raceTrack) {
      this.stats.trackTotalKm = raceTrack.totalLengthKm;
    }

    // 1. Build High-Fidelity 3D Game Character Model (Classic fallback + Uploaded 3D GLB Avatar Slot)
    this.characterGroup = new THREE.Group();
    this.characterGroup.name = 'GTA_Hero_Character';

    this.classicRigGroup = new THREE.Group();
    this.classicRigGroup.name = 'Classic_Tactical_Rig';
    this.characterGroup.add(this.classicRigGroup);

    this.uploadedAvatarContainer = new THREE.Group();
    this.uploadedAvatarContainer.name = 'Uploaded_3D_Avatar_Slot';
    this.characterGroup.add(this.uploadedAvatarContainer);

    this.playerShadowDisc = createCharacterShadowDisc();
    this.characterGroup.add(this.playerShadowDisc);

    // Free Fire & GTA 5 High-Realism PBR Materials
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd59b69, roughness: 0.62 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.7 });
    const tacticalVestMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 });
    const pouchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const cargoPantsMat = new THREE.MeshStandardMaterial({ color: 0x1e2836, roughness: 0.65 });
    const kneePadMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35, metalness: 0.6 });
    const bootLeatherMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.4 });
    const bootSoleMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });
    const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.2, metalness: 0.85 });
    const metalBuckleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.95 });
    const headsetMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
    const glassesMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.05, metalness: 0.95 });
    const holsterMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.4, metalness: 0.4 });
    const goldPistolMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.2, metalness: 0.9 });

    // (A) Torso / Chest, Tactical Assault Plate Carrier & Combat Rig
    this.chestGroup = new THREE.Group();
    this.chestGroup.position.y = 1.0;

    // Muscular athletic core compression shirt
    const shirtGeo = new THREE.BoxGeometry(0.76, 0.72, 0.42);
    const shirtMesh = new THREE.Mesh(shirtGeo, shirtMat);
    shirtMesh.position.y = 0.38;
    shirtMesh.castShadow = true;
    this.chestGroup.add(shirtMesh);

    // Ballistic Plate Carrier Vest (Layered over compression shirt)
    const vestGeo = new THREE.BoxGeometry(0.82, 0.58, 0.48);
    const vestMesh = new THREE.Mesh(vestGeo, tacticalVestMat);
    vestMesh.position.set(0, 0.42, 0);
    vestMesh.castShadow = true;
    this.chestGroup.add(vestMesh);

    // Front Molle Ammo & Utility Pouches
    [-0.22, 0, 0.22].forEach(px => {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.09), pouchMat);
      pouch.position.set(px, 0.32, 0.26);
      this.chestGroup.add(pouch);
    });

    // Shoulder Tactical Comms Radio with Antenna (Left Strap)
    const radioMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.08), headsetMat);
    radioMesh.position.set(-0.32, 0.62, 0.22);
    this.chestGroup.add(radioMesh);

    const radioAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), headsetMat);
    radioAntenna.position.set(-0.32, 0.82, 0.22);
    this.chestGroup.add(radioAntenna);

    // Heavy Duty Tactical Combat Duty Belt
    const beltGeo = new THREE.BoxGeometry(0.80, 0.12, 0.46);
    const belt = new THREE.Mesh(beltGeo, tacticalVestMat);
    belt.position.y = 0.04;
    this.chestGroup.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.06), metalBuckleMat);
    buckle.position.set(0, 0.04, 0.25);
    this.chestGroup.add(buckle);

    // Rear Utility Medic Pouch on Belt
    const backPouch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.10), pouchMat);
    backPouch.position.set(0, 0.04, -0.26);
    this.chestGroup.add(backPouch);

    // Sculpted Tactical Pelvis / Hip Bridge (joins torso cleanly to thighs with zero gap in any stride)
    const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.24, 0.40), cargoPantsMat);
    pelvisMesh.position.set(0, -0.07, 0);
    pelvisMesh.castShadow = true;
    this.chestGroup.add(pelvisMesh);

    // (B) Head, Neck, Styled Hair, Tactical Comms Headset & Mirrored Shades
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.85, 0);

    // Neck
    const neckGeo = new THREE.CylinderGeometry(0.12, 0.13, 0.22, 10);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.y = -0.06;
    this.headGroup.add(neck);

    // Sculpted Head with Defined Jawline
    const headGeo = new THREE.SphereGeometry(0.24, 16, 16);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 0.16;
    head.scale.set(0.96, 1.05, 1.0);
    head.castShadow = true;
    this.headGroup.add(head);

    // Modern Undercut Fade Hair Style
    const hairGeo = new THREE.SphereGeometry(0.25, 14, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.22, -0.02);
    this.headGroup.add(hair);

    // Tactical Operator Comms Headset (Free Fire / GTA Spec-Ops Look)
    // Headband over crown
    const headbandGeo = new THREE.TorusGeometry(0.25, 0.025, 8, 20, Math.PI);
    headbandGeo.rotateX(Math.PI / 2);
    const headband = new THREE.Mesh(headbandGeo, headsetMat);
    headband.position.set(0, 0.32, 0);
    this.headGroup.add(headband);

    // Earcups
    [-0.24, 0.24].forEach(ex => {
      const earcup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10).rotateZ(Math.PI / 2), headsetMat);
      earcup.position.set(ex, 0.16, 0);
      this.headGroup.add(earcup);
    });

    // Flexible Microphone Boom wrapping to mouth
    const boomGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6).rotateZ(Math.PI / 3);
    const micBoom = new THREE.Mesh(boomGeo, headsetMat);
    micBoom.position.set(-0.16, 0.10, 0.18);
    this.headGroup.add(micBoom);

    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), headsetMat);
    micHead.position.set(-0.06, 0.08, 0.24);
    this.headGroup.add(micHead);

    // Reflective Aviator Tactical Shades
    const glassesGeo = new THREE.BoxGeometry(0.34, 0.09, 0.08);
    const glasses = new THREE.Mesh(glassesGeo, glassesMat);
    glasses.position.set(0, 0.18, 0.22);
    this.headGroup.add(glasses);

    this.chestGroup.add(this.headGroup);

    // (C) Articulated Arms with Proper Elbow Joint Groups so Forearms, Watch & Gloves Move Together!
    const armUpperGeo = new THREE.CylinderGeometry(0.10, 0.09, 0.42, 10);
    const armLowerGeo = new THREE.CylinderGeometry(0.088, 0.076, 0.36, 10);
    const handGeo = new THREE.BoxGeometry(0.11, 0.13, 0.09);

    // Left Arm Hierarchy (Shoulder at -0.46, Elbow pivot at y = -0.38)
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(-0.46, 0.70, 0);

    const leftUpper = new THREE.Mesh(armUpperGeo, shirtMat);
    leftUpper.position.y = -0.20;
    this.leftArmGroup.add(leftUpper);

    this.leftForearm = new THREE.Group();
    this.leftForearm.position.set(0, -0.38, 0);

    const leftForearmMesh = new THREE.Mesh(armLowerGeo, skinMat);
    leftForearmMesh.position.y = -0.17;
    this.leftForearm.add(leftForearmMesh);

    // Tactical GPS Smartwatch / Comms Bracer on Left Forearm
    const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.08, 12), headsetMat);
    watchBand.position.y = -0.24;
    this.leftForearm.add(watchBand);

    const watchScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    watchScreen.position.set(0, -0.24, 0.095);
    this.leftForearm.add(watchScreen);

    // Fingerless Assault Combat Glove
    const leftHand = new THREE.Mesh(handGeo, gloveMat);
    leftHand.position.y = -0.35;
    this.leftForearm.add(leftHand);

    // Titanium Knuckle Plates
    const leftKnuckles = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.03), knuckleMat);
    leftKnuckles.position.set(0, -0.35, 0.05);
    this.leftForearm.add(leftKnuckles);

    this.leftArmGroup.add(this.leftForearm);
    this.chestGroup.add(this.leftArmGroup);

    // Right Arm Hierarchy (Shoulder at +0.46, Elbow pivot at y = -0.38)
    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(0.46, 0.70, 0);

    const rightUpper = new THREE.Mesh(armUpperGeo, shirtMat);
    rightUpper.position.y = -0.20;
    this.rightArmGroup.add(rightUpper);

    this.rightForearm = new THREE.Group();
    this.rightForearm.position.set(0, -0.38, 0);

    const rightForearmMesh = new THREE.Mesh(armLowerGeo, skinMat);
    rightForearmMesh.position.y = -0.17;
    this.rightForearm.add(rightForearmMesh);

    const rightHand = new THREE.Mesh(handGeo, gloveMat);
    rightHand.position.y = -0.35;
    this.rightForearm.add(rightHand);

    const rightKnuckles = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.03), knuckleMat);
    rightKnuckles.position.set(0, -0.35, 0.05);
    this.rightForearm.add(rightKnuckles);

    this.rightArmGroup.add(this.rightForearm);
    this.chestGroup.add(this.rightArmGroup);
    this.classicRigGroup.add(this.chestGroup);

    // (D) Articulated Legs with Proper Knee Joint Groups so Shins, Knee Pads & Boots Bend Together!
    const legThighGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.50, 10);
    const legCalfGeo = new THREE.CylinderGeometry(0.13, 0.11, 0.46, 10);
    const bootFootGeo = new THREE.BoxGeometry(0.22, 0.16, 0.38);
    const bootLugSoleGeo = new THREE.BoxGeometry(0.24, 0.06, 0.40);

    // Left Leg Hierarchy (hip pivot at y=0.95, knee pivot at y=-0.48)
    this.leftLegGroup = new THREE.Group();
    this.leftLegGroup.position.set(-0.22, 0.95, 0);

    const leftHipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), cargoPantsMat);
    leftHipJoint.position.y = 0;
    this.leftLegGroup.add(leftHipJoint);

    const leftThigh = new THREE.Mesh(legThighGeo, cargoPantsMat);
    leftThigh.position.y = -0.25;
    this.leftLegGroup.add(leftThigh);

    // Cargo Pocket Left
    const leftPocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.14), cargoPantsMat);
    leftPocket.position.set(-0.16, -0.22, 0);
    this.leftLegGroup.add(leftPocket);

    this.leftCalf = new THREE.Group();
    this.leftCalf.position.set(0, -0.48, 0);

    const leftCalfMesh = new THREE.Mesh(legCalfGeo, cargoPantsMat);
    leftCalfMesh.position.y = -0.20;
    this.leftCalf.add(leftCalfMesh);

    const leftKnee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), kneePadMat);
    leftKnee.position.set(0, 0, 0.12);
    this.leftCalf.add(leftKnee);

    const leftBoot = new THREE.Mesh(bootFootGeo, bootLeatherMat);
    leftBoot.position.set(0, -0.44, 0.06);
    this.leftCalf.add(leftBoot);

    const leftLugSole = new THREE.Mesh(bootLugSoleGeo, bootSoleMat);
    leftLugSole.position.set(0, -0.53, 0.06);
    this.leftCalf.add(leftLugSole);

    this.leftLegGroup.add(this.leftCalf);
    this.classicRigGroup.add(this.leftLegGroup);

    // Right Leg Hierarchy (hip pivot at y=0.95, knee pivot at y=-0.48)
    this.rightLegGroup = new THREE.Group();
    this.rightLegGroup.position.set(0.22, 0.95, 0);

    const rightHipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), cargoPantsMat);
    rightHipJoint.position.y = 0;
    this.rightLegGroup.add(rightHipJoint);

    const rightThigh = new THREE.Mesh(legThighGeo, cargoPantsMat);
    rightThigh.position.y = -0.25;
    this.rightLegGroup.add(rightThigh);

    // Spec-Ops Drop-Leg Tactical Holster with Sidearm Pistol (Right Thigh)
    const holster = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.26, 0.16), holsterMat);
    holster.position.set(0.17, -0.24, 0);
    this.rightLegGroup.add(holster);

    const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.10, 0.08), goldPistolMat);
    pistolGrip.position.set(0.17, -0.09, -0.02);
    pistolGrip.rotation.x = -0.3;
    this.rightLegGroup.add(pistolGrip);

    this.rightCalf = new THREE.Group();
    this.rightCalf.position.set(0, -0.48, 0);

    const rightCalfMesh = new THREE.Mesh(legCalfGeo, cargoPantsMat);
    rightCalfMesh.position.y = -0.20;
    this.rightCalf.add(rightCalfMesh);

    const rightKnee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), kneePadMat);
    rightKnee.position.set(0, 0, 0.12);
    this.rightCalf.add(rightKnee);

    const rightBoot = new THREE.Mesh(bootFootGeo, bootLeatherMat);
    rightBoot.position.set(0, -0.44, 0.06);
    this.rightCalf.add(rightBoot);

    const rightLugSole = new THREE.Mesh(bootLugSoleGeo, bootSoleMat);
    rightLugSole.position.set(0, -0.53, 0.06);
    this.rightCalf.add(rightLugSole);

    this.rightLegGroup.add(this.rightCalf);
    this.classicRigGroup.add(this.rightLegGroup);

    this.classicRigRefs = {
      rigGroup: this.classicRigGroup,
      chestGroup: this.chestGroup,
      headGroup: this.headGroup,
      leftArmGroup: this.leftArmGroup,
      rightArmGroup: this.rightArmGroup,
      leftForearm: this.leftForearm,
      rightForearm: this.rightForearm,
      leftLegGroup: this.leftLegGroup,
      rightLegGroup: this.rightLegGroup,
      leftCalf: this.leftCalf,
      rightCalf: this.rightCalf,
    };

    this.characterGroup.position.copy(this.playerPosition);

    // Load saved character preference (defaulting to fully-rigged Monkey D. Luffy 3D model)
    let initialSkin: CharacterSkinId = 'luffy';
    try {
      const saved = window.localStorage.getItem('vgrand_hero_character') as CharacterSkinId | null;
      if (saved && CHARACTER_ROSTER.some((c) => c.id === saved)) {
        initialSkin = saved;
      }
    } catch {
      // Ignore storage access errors in restricted iframes
    }
    this.setCharacterSkin(initialSkin);

    // 2. Setup Keyboard, Mouse, Wheel & Touch Listeners
    this.setupInputs();
  }

  public setCharacterSkin(skin: CharacterSkinId) {
    this.activeCharacter = skin;
    this.activeCharacterRequest = skin;
    this.stats.activeCharacter = skin;
    try {
      window.localStorage.setItem('vgrand_hero_character', skin);
    } catch {
      // Ignore storage errors
    }

    // Hide all loaded GLB avatars first
    this.uploadedAvatars.forEach((inst) => {
      inst.root.visible = false;
    });

    if (skin === 'classic') {
      this.classicRigGroup.visible = true;
      this.onCharacterChange?.(skin);
      return;
    }

    const existing = this.uploadedAvatars.get(skin);
    if (existing) {
      existing.root.visible = true;
      this.classicRigGroup.visible = false;
      this.onCharacterChange?.(skin);
      return;
    }

    // Show classic rig gracefully while the GLB streams in, then swap seamlessly
    this.classicRigGroup.visible = true;
    this.onCharacterChange?.(skin);

    if (this.loadingAvatars.has(skin)) return;
    this.loadingAvatars.add(skin);

    createCharacterInstance(skin)
      .then((inst) => {
        this.loadingAvatars.delete(skin);
        this.uploadedAvatars.set(skin, inst);
        this.uploadedAvatarContainer.add(inst.root);
        if (this.activeCharacterRequest === skin) {
          this.uploadedAvatars.forEach((other, key) => {
            other.root.visible = key === skin;
          });
          this.classicRigGroup.visible = false;
        } else {
          inst.root.visible = false;
        }
      })
      .catch(() => {
        this.loadingAvatars.delete(skin);
      });
  }

  public cycleCharacterSkin(): CharacterSkinId {
    const idx = CHARACTER_ROSTER.findIndex((c) => c.id === this.activeCharacter);
    const next = CHARACTER_ROSTER[(idx + 1) % CHARACTER_ROSTER.length].id;
    this.setCharacterSkin(next);
    return next;
  }

  /**
   * Unified Character Motion System (CMS) Pose Dispatcher:
   * Evaluates ONE rig-agnostic humanoid pose and applies it identically to
   * whichever player model is active (Luffy, Wano Luffy, Maxim, Operator, or Classic).
   */
  private updatePlayerCMSPose(delta: number) {
    this.avatarElapsedTime += delta;
    this.playerShadowDisc.visible = !this.inVehicle && !this.isCurrentlySwimming && this.health.isActive;

    const v = this.activeVehicle;
    let mode: CMSPoseMode = 'idle';
    let speedRatio = 0;
    let steerAngle = 0;
    let verticalSpeed = 0;
    let bikeTorsoPitch: number | undefined;

    if (!this.health.isActive) {
      mode = 'inactive';
    } else if (this.inVehicle && v) {
      if (this.vehicleSeatRole === 'passenger') {
        mode = v.type === 'bike' ? 'bike' : 'passenger';
        speedRatio = Math.min(1, Math.abs(v.speed) / Math.max(1, v.maxSpeed));
        bikeTorsoPitch = v.type === 'bike' ? 0.34 : undefined;
      } else if (v.type === 'bike') {
        mode = 'bike';
        speedRatio = Math.min(1, Math.abs(v.speed) / Math.max(1, v.maxSpeed));
        steerAngle = v.forkPivot ? v.forkPivot.rotation.y : v.steerAngle;
        bikeTorsoPitch = THREE.MathUtils.lerp(0.58, 0.70, speedRatio);
      } else if (v.type === 'atv') {
        mode = 'atv';
        speedRatio = Math.min(1, Math.abs(v.speed) / Math.max(1, v.maxSpeed));
        steerAngle = v.steerAngle;
      } else if (v.type === 'helicopter') {
        mode = 'pilot';
      } else if (v.type === 'boat') {
        mode = 'boat';
        steerAngle = v.steerAngle;
      } else {
        mode = 'drive';
        steerAngle = v.steerAngle;
      }
    } else if (this.activeInteractable) {
      mode = this.activeInteractable.kind === 'bed' ? 'rest' : 'sit';
    } else if (this.actionStrikeTimer > 0) {
      mode = 'action_strike';
      speedRatio = 1 - Math.min(1, this.actionStrikeTimer / 0.34);
    } else if (this.isGuarding) {
      mode = 'action_guard';
    } else if (this.isCurrentlySwimming) {
      mode = this.swimPoseMode;
      const swimSpeedMag = Math.hypot(this.currentSpeed, this.verticalSwimVel);
      speedRatio = Math.min(1, swimSpeedMag / 8.0);
      verticalSpeed = this.verticalSwimVel;
    } else if (this.isJumping) {
      mode = 'jump';
      verticalSpeed = this.playerVelocity.y;
    } else if (this.currentSpeed > 0.12) {
      mode = 'move';
      speedRatio = Math.min(1, this.currentSpeed / 14.0);
    } else {
      mode = 'idle';
    }

    const pose = this.playerCMS.update(
      {
        mode,
        time: this.avatarElapsedTime,
        walkCycle: this.walkCycle,
        speedRatio,
        isSprinting: this.isCurrentlySwimming ? this.isSprinting : this.smoothRunBlend > 0.35,
        slopeLean: this.currentSlopeLean,
        steerAngle,
        landingImpact: this.landingImpact,
        swimPitch: this.swimPitch,
        swimPhase: this.swimStrokePhase,
        verticalSpeed,
        bikeTorsoPitch,
      },
      delta
    );

    // Apply the exact same unified pose to whichever visual rig is currently active
    const inst = this.activeCharacter !== 'classic' ? this.uploadedAvatars.get(this.activeCharacter) : undefined;
    if (inst && inst.root.visible) {
      applyPoseDirectToCharacter(inst, pose);
    } else {
      applyUnifiedPoseToClassicRig(this.classicRigRefs, pose);
    }
  }

  public updateIdleAvatar(delta: number) {
    this.updatePlayerCMSPose(delta);
  }

  public setControlMode(mode: ControlMode) {
    this.controlMode = mode;
    this.clearVirtualInputs();
    if (mode === 'mobile') {
      this.exitPointerLock();
    }
  }

  public setVirtualKey(code: string, active: boolean) {
    this.keys[code] = active;
  }

  public setVirtualJoystick(x: number, y: number) {
    this.virtualJoyX = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualJoyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setVirtualSprint(active: boolean) {
    this.virtualSprint = active;
  }

  public clearVirtualInputs() {
    this.keys = {};
    this.virtualJoyX = 0;
    this.virtualJoyY = 0;
    this.virtualSprint = false;
    this.isGuarding = false;
  }

  public triggerJump() {
    if (!this.health.isActive) return;
    if (this.activeInteractable) {
      this.exitInteractable(true);
      return;
    }
    if (!this.inVehicle && !this.isJumping) {
      this.isJumping = true;
      this.playerVelocity.y = 7.5;
      gameAudio.playJumpSound();
    }
  }

  public triggerDoorInteract() {
    if (!this.health.isActive) return;
    this.triggerUnifiedInteract();
  }

  public triggerWorldInteract() {
    if (!this.health.isActive) return;
    if (this.activeInteractable) {
      this.exitInteractable(true);
      return;
    }
    if (!this.inVehicle && this.nearestInteractable && !this.nearestInteractable.ui.isFull) {
      this.requestEnterInteractable(this.nearestInteractable.def);
    }
  }

  public triggerActionStrike() {
    if (!this.health.isActive || this.inVehicle || this.activeInteractable || this.isCurrentlySwimming) return;
    if (this.actionCooldownTimer > 0) return;

    this.actionCooldownTimer = PLAYER_ACTION_COOLDOWN_MS / 1000;
    this.actionStrikeTimer = 0.34;
    this.actionState = 'strike';
    this.isGuarding = false;

    const fwdX = Math.sin(this.playerHeading);
    const fwdZ = Math.cos(this.playerHeading);
    if (this.particleSystem) {
      this.particleSystem.emitCollisionSparks(
        this.playerPosition.x + fwdX * 0.9,
        this.playerPosition.y + 1.2,
        this.playerPosition.z + fwdZ * 0.9,
        4
      );
    }

    const hit = this.onLocalStrikeHitCheck?.(
      this.playerPosition,
      fwdX,
      fwdZ,
      PLAYER_STRIKE_RANGE_M,
      PLAYER_STRIKE_DAMAGE
    );
    this.onPlayerAction?.('strike', true, hit?.hitNpcId ?? undefined);
  }

  public setActionGuard(active: boolean) {
    if (!this.health.isActive || this.inVehicle || this.activeInteractable || this.isCurrentlySwimming) {
      if (this.isGuarding) {
        this.isGuarding = false;
        this.onPlayerAction?.('guard', false);
      }
      return;
    }
    if (this.isGuarding === active) return;
    this.isGuarding = active;
    this.actionState = active ? 'guard' : 'none';
    this.onPlayerAction?.('guard', active);
  }

  public triggerHorn() {
    if (this.inVehicle && this.activeVehicle && this.vehicleSeatRole === 'driver') {
      gameAudio.playHorn(this.activeVehicle.type);
    }
  }

  public applyCameraLookDelta(dx: number, dy: number) {
    if (!this.isPlaying) return;
    this.camYaw -= dx * 0.0052;
    this.camPitch = Math.max(-0.22, Math.min(1.08, this.camPitch + dy * 0.0046));
    this.manualLookTimer = 1.8;
  }

  public triggerEnterExitVehicle() {
    if (!this.health.isActive) return;
    this.toggleVehicleEnterExit();
  }

  public triggerSelectVehicleSeat(seatIndex: number) {
    if (!this.health.isActive) return;
    if (this.inVehicle && this.activeVehicle) {
      this.switchVehicleSeat(seatIndex);
    } else if (this.closestVehicle) {
      const maxDist = this.closestVehicle.type === 'boat' ? 8.5 : (this.closestVehicle.type === 'helicopter' ? 6.5 : 4.8);
      if (this.closestDistance < maxDist) {
        this.enterVehicleSeat(this.closestVehicle, seatIndex);
      }
    }
  }

  public triggerEnterPassengerOrSwitchSeat() {
    if (!this.health.isActive) return;
    if (this.inVehicle && this.activeVehicle) {
      this.switchVehicleSeat();
      return;
    }
    if (this.closestVehicle) {
      const maxDist = this.closestVehicle.type === 'boat' ? 8.5 : (this.closestVehicle.type === 'helicopter' ? 6.5 : 4.8);
      if (this.closestDistance < maxDist) {
        const seats = getVehicleSeats(this.closestVehicle.type);
        const passengerSeat = seats.find(
          (s) => s.role === 'passenger' && (!this.canEnterVehicle || this.canEnterVehicle(this.closestVehicle!.id, s.seatIndex))
        );
        if (passengerSeat) {
          this.enterVehicleSeat(this.closestVehicle, passengerSeat.seatIndex);
        }
      }
    }
  }

  public applyLocalDamage(amount: number): void {
    const res = this.health.applyDamage(amount, Date.now());
    this.stats.health = res.health;
    this.stats.maxHealth = this.health.maxHealth;
    this.stats.isActive = this.health.isActive;
    if (res.becameInactive) {
      this.handleBecameInactive();
    }
  }

  public requestRespawn(): void {
    if (this.health.isActive) return;
    if (this.simulationMode === 'ONLINE') {
      if (this.respawnRequestPending) return;
      this.respawnRequestPending = true;
      this.onRequestRespawn?.();
    } else {
      this.respawnLocalPlayer(14, 3.25, 60, Math.PI);
    }
  }

  public respawnLocalPlayer(x = 14, y = 3.25, z = 60, yaw = Math.PI): void {
    this.respawnRequestPending = false;
    this.health.respawn();
    this.clearAttachmentsLocal();
    this.reconcilePendingOffset.set(0, 0, 0);
    const groundY = this.sampleGroundHeight(x, z);
    const safeY = Math.max(groundY, y);
    this.playerPosition.set(x, safeY, z);
    this.playerHeading = yaw;
    this.currentSpeed = 0;
    this.playerVelocity.set(0, 0, 0);
    this.actionState = 'none';
    this.actionStrikeTimer = 0;
    this.isGuarding = false;
    this.resetCharacterPose();
    this.characterGroup.position.copy(this.playerPosition);
    this.characterGroup.rotation.y = this.playerHeading;
    this.stats.health = this.health.currentHealth;
    this.stats.maxHealth = this.health.maxHealth;
    this.stats.isActive = true;
    this.snapCameraBehindTarget();
  }

  private handleBecameInactive(): void {
    this.clearVirtualInputs();
    this.currentSpeed = 0;
    this.playerVelocity.set(0, 0, 0);
    this.actionState = 'none';
    this.actionStrikeTimer = 0;
    this.isGuarding = false;
    if (this.inVehicle) {
      this.exitVehicle(this.simulationMode === 'ONLINE');
    }
    if (this.activeInteractable) {
      this.exitInteractable(this.simulationMode === 'ONLINE');
    }
    this.stats.isActive = false;
    this.stats.health = 0;
    gameAudio.stopVehicleEngine();
    this.exitPointerLock();
  }

  private clearAttachmentsLocal(): void {
    if (this.inVehicle && this.activeVehicle) {
      if (this.simulationMode === 'OFFLINE' && this.vehicleSeatIndex >= 0) {
        this.setOfflineVehicleSeat?.(this.activeVehicle.id, this.vehicleSeatIndex, false);
      }
      this.inVehicle = false;
      this.activeVehicle = null;
      this.vehicleSeatIndex = -1;
      this.vehicleSeatRole = 'none';
      this.stats.inVehicle = false;
      this.stats.vehicleType = 'none';
      this.stats.vehicleName = '';
      this.stats.vehicleSeatIndex = -1;
      this.stats.vehicleSeatRole = 'none';
    }
    if (this.activeInteractable) {
      if (this.simulationMode === 'OFFLINE') {
        this.releaseOfflineInteractable?.(this.activeInteractable.objectId);
      }
      this.activeInteractable = null;
      this.stats.activeInteractable = null;
    }
  }

  public cycleCameraMode() {
    this.cameraMode = (this.cameraMode + 1) % 3;
    const names = ['CHASE', 'SPORT', 'WIDE'];
    this.stats.cameraModeName = names[this.cameraMode];
    this.manualLookTimer = 0;
  }

  public snapCameraBehindTarget() {
    const heading = this.inVehicle && this.activeVehicle ? this.activeVehicle.heading : this.playerHeading;
    this.camYaw = heading + Math.PI;
    this.camPitch = 0.22;
    this.manualLookTimer = 0;
  }

  public requestPointerLock() {
    if (this.controlMode === 'mobile') return;
    const el = this.canvasElement;
    if (!el || typeof el.requestPointerLock !== 'function') {
      this.pointerLockBlocked = true;
      return;
    }
    if (document.pointerLockElement === el) return;
    try {
      const result = el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          this.pointerLockBlocked = true;
        });
      }
    } catch {
      this.pointerLockBlocked = true;
    }
  }

  public exitPointerLock() {
    if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore browser exit errors
      }
    }
  }

  public syncClockFromCycle(timeCycle: number) {
    const totalMinutes = Math.floor(((timeCycle % 1) + 1) % 1 * 1440);
    const hrs = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    this.stats.clockTime = `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
    if (hrs >= 5 && hrs < 8) this.stats.timeOfDayLabel = 'DAWN';
    else if (hrs >= 8 && hrs < 17) this.stats.timeOfDayLabel = 'DAY';
    else if (hrs >= 17 && hrs < 20) this.stats.timeOfDayLabel = 'SUNSET';
    else this.stats.timeOfDayLabel = 'NIGHT';
  }

  private setupInputs() {
    const preventKeys = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

    const onKeyDown = (e: KeyboardEvent) => {
      if (preventKeys.has(e.code)) {
        e.preventDefault();
      }
      const wasDown = this.keys[e.code];
      this.keys[e.code] = true;
      if (wasDown) return;

      if (!this.health.isActive) return;

      // Enter / Exit Vehicle (F or Enter)
      if (e.code === 'KeyF' || e.code === 'Enter') {
        this.toggleVehicleEnterExit();
      }

      // Enter Passenger Seat or Switch Vehicle Seat (G)
      if (e.code === 'KeyG') {
        this.triggerEnterPassengerOrSwitchSeat();
      }

      // Unified Interact: Stand/Wake OR Door OR Bench/Chair/Bed (E)
      if (e.code === 'KeyE') {
        this.triggerUnifiedInteract();
      }

      // Stylized Non-Graphic Action Strike (J) & Guard Hold (K)
      if (e.code === 'KeyJ') {
        this.triggerActionStrike();
      }
      if (e.code === 'KeyK') {
        this.setActionGuard(true);
      }

      // Cycle Camera Angle (V always, or C when not descending in helicopter)
      if (e.code === 'KeyV' || (e.code === 'KeyC' && (!this.inVehicle || this.activeVehicle?.type !== 'helicopter'))) {
        this.cycleCameraMode();
      }

      // Switch Playable 3D Hero Character (U)
      if (e.code === 'KeyU') {
        this.cycleCharacterSkin();
      }

      // Car / Bike / Boat Horn (H)
      if (e.code === 'KeyH' && this.inVehicle && this.activeVehicle && this.vehicleSeatRole === 'driver') {
        gameAudio.playHorn(this.activeVehicle.type);
      }

      // Radio Station Switch (R)
      if (e.code === 'KeyR' && this.inVehicle) {
        gameAudio.switchRadioStation('Next');
      }

      // Jump or Stand/Wake from Furniture (Space when on foot)
      if (e.code === 'Space' && !this.inVehicle) {
        if (this.activeInteractable) {
          this.exitInteractable(true);
        } else if (!this.isJumping) {
          this.isJumping = true;
          this.playerVelocity.y = 7.5;
          gameAudio.playJumpSound();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
      if (e.code === 'KeyK') {
        this.setActionGuard(false);
      }
    };

    const clearAllKeys = () => {
      this.keys = {};
      if (this.isGuarding) {
        this.setActionGuard(false);
      }
    };

    // PC Pointer Lock + Smooth Mouse Look + Drag Fallback + Scroll Zoom + Touch Look
    let isDragging = false;
    let prevMouseX = 0;
    let prevMouseY = 0;
    let hasFreeCursorSample = false;

    const onPointerLockChange = () => {
      const locked = !!document.pointerLockElement;
      this.stats.isPointerLocked = locked;
      this.onPointerLockChange?.(locked);
      if (locked) {
        this.pointerLockBlocked = false;
      }
    };

    const onPointerLockError = () => {
      this.pointerLockBlocked = true;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.controlMode === 'mobile') return;
      const target = e.target as HTMLElement | null;
      if (target && target.tagName !== 'CANVAS') return;

      // Attach PC mouse motion to camera via Pointer Lock on canvas click during gameplay (PC mode only)
      if (this.controlMode === 'pc' && this.isPlaying && !document.pointerLockElement && !this.pointerLockBlocked) {
        this.requestPointerLock();
      }

      isDragging = true;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    };

    const onMouseUp = () => {
      isDragging = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!this.isPlaying || this.controlMode === 'mobile') {
        hasFreeCursorSample = false;
        return;
      }

      if (document.pointerLockElement) {
        // Native 1:1 PC Pointer Lock mouse motion (clamped against rare browser spike jumps)
        const mx = THREE.MathUtils.clamp(e.movementX, -140, 140);
        const my = THREE.MathUtils.clamp(e.movementY, -140, 140);
        this.camYaw -= mx * 0.0028;
        this.camPitch = Math.max(-0.22, Math.min(1.08, this.camPitch + my * 0.0024));
        this.manualLookTimer = 1.6;
      } else if (isDragging && e.buttons > 0) {
        const dx = e.clientX - prevMouseX;
        const dy = e.clientY - prevMouseY;
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
        if (Math.abs(dx) < 120 && Math.abs(dy) < 120) {
          this.camYaw -= dx * 0.0045;
          this.camPitch = Math.max(-0.22, Math.min(1.08, this.camPitch + dy * 0.0042));
          this.manualLookTimer = 1.6;
        }
      } else if (this.pointerLockBlocked && (e.target as HTMLElement | null)?.tagName === 'CANVAS') {
        // Seamless PC mouse-look fallback if browser/iframe sandbox blocks Pointer Lock
        if (hasFreeCursorSample) {
          const dx = e.clientX - prevMouseX;
          const dy = e.clientY - prevMouseY;
          if (Math.abs(dx) < 90 && Math.abs(dy) < 90) {
            this.camYaw -= dx * 0.0038;
            this.camPitch = Math.max(-0.22, Math.min(1.08, this.camPitch + dy * 0.0032));
            this.manualLookTimer = 1.4;
          }
        }
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
        hasFreeCursorSample = true;
      } else {
        hasFreeCursorSample = false;
      }
    };

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName !== 'CANVAS') return;
      this.camZoomScale = THREE.MathUtils.clamp(this.camZoomScale + e.deltaY * 0.0007, 0.65, 1.55);
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'CANVAS') {
        e.preventDefault();
      }
    };

    // Multi-touch safe swipe look controls for mobile / touch devices (never interferes with HUD buttons or joystick)
    let touchStartX = 0;
    let touchStartY = 0;
    let touchLookEngaged = false;
    let activeTouchId: number | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (!this.isPlaying) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== 'CANVAS' || target.closest('[data-touch-control]')) return;
      if (e.changedTouches.length > 0 && activeTouchId === null) {
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        touchLookEngaged = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || !this.isPlaying) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          const dx = t.clientX - touchStartX;
          const dy = t.clientY - touchStartY;
          if (!touchLookEngaged) {
            if (Math.hypot(dx, dy) < 6) break;
            touchLookEngaged = true;
          }
          e.preventDefault();
          touchStartX = t.clientX;
          touchStartY = t.clientY;
          this.camYaw -= dx * 0.0052;
          this.camPitch = Math.max(-0.2, Math.min(1.05, this.camPitch + dy * 0.0044));
          this.manualLookTimer = 1.4;
          break;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          activeTouchId = null;
          touchLookEngaged = false;
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllKeys);
    document.addEventListener('visibilitychange', clearAllKeys);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    this.cleanupInputs = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllKeys);
      document.removeEventListener('visibilitychange', clearAllKeys);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }

  public dispose() {
    this.exitPointerLock();
    this.cleanupInputs?.();
    this.cleanupInputs = null;
  }

  // Enforce invisible coastal perimeter barrier (100m beyond City, Eastern Valley, Sharu Island & Sapu Island)
  private enforceCoastalBarrier(pos: THREE.Vector3): boolean {
    const clamped = clampToCoastalBarrier(pos.x, pos.z);
    if (clamped.hitBoundary) {
      pos.x = clamped.x;
      pos.z = clamped.z;
    }

    const coastOutDist = getDistanceOutsideCoast(pos.x, pos.z);
    this.stats.nearWorldBoundary = coastOutDist >= 94;
    return clamped.hitBoundary;
  }

  private activeDoors: InteractiveDoor[] = [];
  private nearestDoor: InteractiveDoor | null = null;
  private reconcilePendingOffset = new THREE.Vector3();

  public update(delta: number, vehicles: DriveableVehicle[], doors: InteractiveDoor[] = []) {
    // Tick stylized action timers
    if (this.actionCooldownTimer > 0) {
      this.actionCooldownTimer = Math.max(0, this.actionCooldownTimer - delta);
    }
    if (this.actionStrikeTimer > 0) {
      this.actionStrikeTimer = Math.max(0, this.actionStrikeTimer - delta);
      if (this.actionStrikeTimer <= 0 && !this.isGuarding) {
        this.actionState = 'none';
      }
    }

    // Keep player health & role telemetry synchronized to HUD stats
    this.stats.health = this.health.currentHealth;
    this.stats.maxHealth = this.health.maxHealth;
    this.stats.isActive = this.health.isActive;
    this.stats.actionState = this.actionStrikeTimer > 0 ? 'strike' : this.isGuarding ? 'guard' : 'none';
    this.stats.isGuardActive = this.isGuarding;
    this.stats.vehicleSeatIndex = this.vehicleSeatIndex;
    this.stats.vehicleSeatRole = this.vehicleSeatRole;
    this.stats.activeInteractable = this.activeInteractable;

    // Inactive player (0 HP): freeze movement/driving/actions until manual RESPAWN
    if (!this.health.isActive) {
      gameAudio.stopVehicleEngine();
      this.stats.nearDoorPrompt = null;
      this.stats.nearVehiclePrompt = null;
      this.stats.nearbyVehicleSeatUI = null;
      this.stats.nearInteractable = null;
      this.updatePlayerCMSPose(delta);
      this.animateDoors(delta, doors);
      this.updateZoneName();
      this.updateCamera(delta);
      return;
    }

    // Smoothly bleed any pending minor server reconciliation offset ONLY when on-foot & free
    if (!this.inVehicle && !this.activeInteractable && this.reconcilePendingOffset.lengthSq() > 0.0001) {
      const factor = 1 - Math.exp(-12 * Math.min(0.1, delta));
      const stepX = this.reconcilePendingOffset.x * factor;
      const stepZ = this.reconcilePendingOffset.z * factor;
      this.reconcilePendingOffset.x -= stepX;
      this.reconcilePendingOffset.z -= stepZ;
      this.playerPosition.x += stepX;
      this.playerPosition.z += stepZ;
      if (this.reconcilePendingOffset.lengthSq() < 0.0004) {
        this.reconcilePendingOffset.set(0, 0, 0);
      }
    } else if (this.inVehicle || this.activeInteractable) {
      this.reconcilePendingOffset.set(0, 0, 0);
    }

    const joyMag = Math.hypot(this.virtualJoyX, this.virtualJoyY);
    this.isSprinting = !!(
      this.keys['ShiftLeft'] ||
      this.keys['ShiftRight'] ||
      this.virtualSprint ||
      (!this.inVehicle && !this.activeInteractable && joyMag > 0.9)
    );
    this.activeDoors = doors;

    if (this.inVehicle && this.activeVehicle) {
      if (this.vehicleSeatRole === 'driver') {
        this.updateVehicleDriving(delta);
      } else {
        // Passenger strictly attaches to vehicle's synchronized transform — NEVER simulates vehicle physics!
        this.updateVehiclePassenger(delta);
      }
      this.stats.nearDoorPrompt = null;
      this.stats.nearVehiclePrompt = null;
      this.stats.nearInteractable = null;
      this.stats.nearbyVehicleSeatUI = this.buildNearbyVehicleSeatUI
        ? this.buildNearbyVehicleSeatUI(this.activeVehicle, this.vehicleSeatIndex)
        : null;
    } else if (this.activeInteractable) {
      // Seated on bench/chair/sofa or resting on bed: lock walking, keep smooth pose & camera orbit
      gameAudio.stopVehicleEngine();
      this.updateWorldInteractablePose(delta);
      this.stats.nearDoorPrompt = null;
      this.stats.nearVehiclePrompt = null;
      this.stats.nearbyVehicleSeatUI = null;
      this.stats.nearInteractable = null;
    } else {
      // Strictly silence vehicle engine audio whenever the player is NOT driving
      gameAudio.stopVehicleEngine();
      // Smooth keyboard camera orbit on foot with Q/E (when not interacting with a door/furniture)
      if (this.keys['KeyQ']) {
        this.camYaw += delta * 2.1;
        this.manualLookTimer = 1.2;
      }
      if (this.keys['KeyE'] && !this.nearestDoor && !this.nearestInteractable) {
        this.camYaw -= delta * 2.1;
        this.manualLookTimer = 1.2;
      }
      this.updateOnFootMovement(delta, vehicles);
      this.checkDoorProximity(doors);
      this.checkNearbyInteractable();
    }

    // Drive active player character (Classic OR Uploaded 3D Avatar) via the single Unified CMS
    this.updatePlayerCMSPose(delta);

    // Animate all doors smoothly towards their target progress
    this.animateDoors(delta, doors);

    // Update Zone Name & Speed
    this.updateZoneName();

    // Update Third-Person GTA Camera (online passengers update camera at render FPS after remote interpolation)
    if (!this.isOnlinePassenger()) {
      this.updateCamera(delta);
    }
  }

  public isOnlinePassenger(): boolean {
    return (
      this.simulationMode === 'ONLINE' &&
      this.inVehicle &&
      this.vehicleSeatRole === 'passenger' &&
      this.activeVehicle !== null
    );
  }

  /**
   * Synchronizes seated online passenger position, avatar pose, and camera immediately
   * after render-rate remote vehicle interpolation so passengers never lag behind at 30 Hz.
   */
  public syncPassengerAfterRemoteUpdate(renderDeltaSec: number): void {
    if (!this.isOnlinePassenger() || !this.health.isActive) return;
    this.updateVehiclePassenger(renderDeltaSec);
    this.updatePlayerCMSPose(renderDeltaSec);
    this.updateCamera(renderDeltaSec);
  }

  private updateVehiclePassenger(_delta: number) {
    const v = this.activeVehicle;
    if (!v) return;
    gameAudio.stopVehicleEngine();

    const seatDef = getVehicleSeatDef(v.type, this.vehicleSeatIndex);
    v.group.updateMatrixWorld(false);

    if (seatDef) {
      this.scratchSeatOffset.set(seatDef.localX, seatDef.localY, seatDef.localZ);
      this.scratchSeatOffset.applyQuaternion(v.group.quaternion);
      this.playerPosition.copy(v.group.position).add(this.scratchSeatOffset);
      this.characterGroup.visible = !seatDef.hideBodyInCabin;
    } else {
      this.playerPosition.copy(v.position);
      this.characterGroup.visible = v.type === 'bike' || v.type === 'atv' || v.type === 'boat';
    }

    this.playerHeading = v.heading;
    this.characterGroup.position.copy(this.playerPosition);
    this.characterGroup.quaternion.copy(v.group.quaternion);
    this.currentSpeed = Math.abs(v.speed);
    this.stats.speedKmh = Math.round(Math.abs(v.speed) * 3.6);
    this.stats.gear = v.type === 'helicopter' ? 'FLY' : 'PAX';
    this.stats.rpm = Math.round(1200 + Math.abs(v.speed) * 85);
    this.stats.rotorRpm = Math.round(v.rotorRpm ?? 0);
    this.stats.isDrifting = false;
    this.stats.driftLabel = '';
  }

  private updateWorldInteractablePose(_delta: number) {
    if (!this.activeInteractable) return;
    const slot = this.getInteractableSlot?.(
      this.activeInteractable.objectId,
      this.activeInteractable.slotIndex
    );
    this.characterGroup.visible = true;
    this.currentSpeed = 0;
    this.playerVelocity.set(0, 0, 0);
    this.stats.speedKmh = 0;
    if (slot) {
      this.playerPosition.set(slot.x, slot.y, slot.z);
      this.playerHeading = slot.yaw;
      this.characterGroup.position.copy(this.playerPosition);
      this.characterGroup.rotation.set(0, slot.yaw, 0);
    }
  }

  private checkNearbyInteractable() {
    if (!this.findNearestInteractable || this.isCurrentlySwimming) {
      this.nearestInteractable = null;
      this.stats.nearInteractable = null;
      return;
    }
    const found = this.findNearestInteractable(this.playerPosition);
    this.nearestInteractable = found;
    this.stats.nearInteractable = found ? found.ui : null;
  }

  private triggerUnifiedInteract() {
    if (this.activeInteractable) {
      this.exitInteractable(true);
      return;
    }
    if (this.inVehicle) return;

    const doorDist = this.nearestDoor ? this.playerPosition.distanceTo(this.nearestDoor.position) : Infinity;
    const itemDist = this.nearestInteractable ? this.nearestInteractable.distance : Infinity;

    if (this.nearestDoor && doorDist <= itemDist) {
      this.interactWithNearbyDoor();
    } else if (this.nearestInteractable && !this.nearestInteractable.ui.isFull) {
      this.requestEnterInteractable(this.nearestInteractable.def);
    } else if (this.nearestDoor) {
      this.interactWithNearbyDoor();
    }
  }

  private requestEnterInteractable(def: WorldInteractableDef) {
    if (this.simulationMode === 'ONLINE') {
      this.onWorldInteractAction?.('enter', def.id);
      return;
    }
    const slotIdx = this.occupyOfflineInteractable?.(def.id) ?? 0;
    if (slotIdx < 0) return;
    this.applyInteractableEnter(def, slotIdx);
  }

  private applyInteractableEnter(def: WorldInteractableDef, slotIndex: number) {
    const slot = def.slots[slotIndex] ?? def.slots[0];
    if (!slot) return;
    this.isGuarding = false;
    this.actionState = 'none';
    this.activeInteractable = {
      objectId: def.id,
      slotIndex,
      kind: def.kind,
      name: def.name,
    };
    this.playerPosition.set(slot.x, slot.y, slot.z);
    this.playerHeading = slot.yaw;
    this.currentSpeed = 0;
    this.playerVelocity.set(0, 0, 0);
    this.characterGroup.position.copy(this.playerPosition);
    this.characterGroup.rotation.set(0, slot.yaw, 0);
    this.stats.activeInteractable = this.activeInteractable;
  }

  public exitInteractable(notifyNetwork = true) {
    if (!this.activeInteractable) return;
    const prev = this.activeInteractable;
    const slot = this.getInteractableSlot?.(prev.objectId, prev.slotIndex);
    if (this.simulationMode === 'OFFLINE') {
      this.releaseOfflineInteractable?.(prev.objectId);
    } else if (notifyNetwork) {
      this.onWorldInteractAction?.('exit', prev.objectId, prev.slotIndex);
    }
    this.activeInteractable = null;
    this.stats.activeInteractable = null;
    if (slot) {
      const safeY = Math.max(this.sampleGroundHeight(slot.exitX, slot.exitZ), slot.exitY);
      this.playerPosition.set(slot.exitX, safeY, slot.exitZ);
      this.characterGroup.position.copy(this.playerPosition);
    }
    this.resetCharacterPose();
  }

  public applyWorldInteractResult(res: WorldInteractResultMessage) {
    if (!res.accepted) return;
    if (res.action === 'exit' || !res.objectId || res.slotIndex < 0) {
      this.exitInteractable(false);
      return;
    }
    const def = this.getInteractableDef?.(res.objectId);
    if (def) {
      this.applyInteractableEnter(def, res.slotIndex);
    }
  }

  // --- Door Proximity Check & Prompt ---
  private checkDoorProximity(doors: InteractiveDoor[]) {
    let closest: InteractiveDoor | null = null;
    let minDist = 3.6; // 3.6 meters interaction radius

    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      const dist = this.playerPosition.distanceTo(d.position);
      if (dist < minDist) {
        minDist = dist;
        closest = d;
      }
    }

    this.nearestDoor = closest;
    if (closest) {
      this.stats.nearDoorPrompt = `[E] ${closest.isOpen ? 'CLOSE' : 'OPEN'} ${closest.name.toUpperCase()}`;
    } else {
      this.stats.nearDoorPrompt = null;
    }
  }

  // --- Interact with Nearest Door ---
  private interactWithNearbyDoor() {
    if (!this.nearestDoor) return;

    this.nearestDoor.isOpen = !this.nearestDoor.isOpen;
    this.nearestDoor.targetProgress = this.nearestDoor.isOpen ? 1.0 : 0.0;
    gameAudio.playDoorSlam();
    this.onDoorToggled?.(this.nearestDoor.id, this.nearestDoor.isOpen);

    this.stats.nearDoorPrompt = `[E] ${this.nearestDoor.isOpen ? 'CLOSE' : 'OPEN'} ${this.nearestDoor.name.toUpperCase()}`;
  }

  // --- Animate Doors ---
  private animateDoors(delta: number, doors: InteractiveDoor[]) {
    for (let i = 0; i < doors.length; i++) {
      const door = doors[i];
      if (Math.abs(door.currentProgress - door.targetProgress) > 0.001) {
        const speed = door.type === 'garage' ? 3.0 : 6.0;
        door.currentProgress = THREE.MathUtils.damp(door.currentProgress, door.targetProgress, speed, delta);

        if (door.type === 'swing') {
          door.doorLeafLeft.rotation.y = -door.currentProgress * 1.5;
          if (door.doorLeafRight) {
            door.doorLeafRight.rotation.y = door.currentProgress * 1.5;
          }
        } else if (door.type === 'garage') {
          // Lifts upward
          door.doorLeafLeft.position.y = door.currentProgress * 3.2;
        }
      }
    }
  }

  // --- On Foot Movement with Realistic Momentum, Slope Awareness & Step Smoothing ---
  // --- Free Fire / Battle Royale Responsive On-Foot Movement Mechanics ---
  private updateOnFootMovement(delta: number, vehicles: DriveableVehicle[]) {
    this.characterGroup.visible = true;

    // Movement direction relative to camera yaw
    let moveX = 0;
    let moveZ = 0;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) moveZ -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) moveZ += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) moveX -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) moveX += 1;

    // Blend smooth 360° mobile analog virtual joystick
    if (Math.abs(this.virtualJoyX) > 0.08 || Math.abs(this.virtualJoyY) > 0.08) {
      moveX += this.virtualJoyX;
      moveZ -= this.virtualJoyY;
    }

    const inputLen = Math.hypot(moveX, moveZ);
    if (inputLen > 0.01) {
      // Normalize input vector
      const nx = moveX / inputLen;
      const nz = moveZ / inputLen;

      // In Free Fire / Third-person action:
      // W (0, -1) -> Math.PI (forward into distance, away from camera)
      // S (0, 1) -> 0 (towards camera, facing viewer)
      // D (1, 0) -> Math.PI / 2 (right relative to camera)
      // A (-1, 0) -> -Math.PI / 2 (left relative to camera)
      const inputAngle = Math.atan2(nx, nz);
      const targetHeading = this.camYaw + inputAngle;

      // AUTOMATIC IMMEDIATE FACING DIRECTION (Free Fire style)
      // The character instantly and responsively turns to face the direction of movement
      let angleDiff = targetHeading - this.playerHeading;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      // Snappy, ultra-responsive turn without lag (Free Fire / Battle Royale mechanics)
      const turnSpeed = Math.abs(angleDiff) > 2.6 ? 50.0 : 36.0;
      this.playerHeading += angleDiff * Math.min(1.0, delta * turnSpeed);
      this.characterGroup.rotation.y = this.playerHeading;

      // Athletic lean into turns
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle, -angleDiff * 0.32, 14.0, delta);
      this.characterGroup.rotation.z = this.bankAngle;

      // Slope-Aware Mechanics
      const aheadX = this.playerPosition.x + Math.sin(this.playerHeading) * 0.85;
      const aheadZ = this.playerPosition.z + Math.cos(this.playerHeading) * 0.85;
      const currentGroundY = this.sampleGroundHeight(this.playerPosition.x, this.playerPosition.z);
      const aheadGroundY = this.sampleGroundHeight(aheadX, aheadZ);
      const slopeGrade = (aheadGroundY - currentGroundY) / 0.85;

      let slopeFactor = 1.0;
      if (slopeGrade > 0.08) {
        slopeFactor = Math.max(0.65, 1.0 - slopeGrade * 0.55);
      } else if (slopeGrade < -0.08) {
        slopeFactor = Math.min(1.25, 1.0 - slopeGrade * 0.35);
      }

      // Fast, responsive speeds (Land: Sprint ~50 km/h, Jog ~24 km/h; Sea: Fast Swim ~29 km/h, Steady Swim ~17 km/h)
      const baseSpeed = this.isCurrentlySwimming
        ? (this.isSprinting ? 8.2 : 4.7)
        : (this.isSprinting ? 14.0 : 6.6);
      const targetSpeed = this.isCurrentlySwimming ? baseSpeed : baseSpeed * slopeFactor;
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, this.isCurrentlySwimming ? 11.0 : 35.0, delta);
    } else {
      // Smooth water drag when swimming, crisp zero-skate stop on land
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, this.isCurrentlySwimming ? 6.5 : 30.0, delta);
      if (this.currentSpeed < 0.08) this.currentSpeed = 0;
    }

    if (this.currentSpeed > 0.08) {
      // MOVEMENT DIRECTION IS 100% MATHEMATICALLY LOCKED TO FACING DIRECTION!
      const moveVx = Math.sin(this.playerHeading) * this.currentSpeed;
      const moveVz = Math.cos(this.playerHeading) * this.currentSpeed;

      const newX = this.playerPosition.x + moveVx * delta;
      const newZ = this.playerPosition.z + moveVz * delta;

      // SOLID SLIDING COLLISION RESOLUTION (Buildings, Trees, Boulders, Pier Foundations & Parked Vehicles)
      const resolved = this.resolveSolidCollision(newX, newZ, this.playerPosition.x, this.playerPosition.z, this.playerRadius);
      const vehResolved = this.resolveVehicleCollisions(resolved.x, resolved.z, this.playerRadius, vehicles);
      this.playerPosition.x = vehResolved.x;
      this.playerPosition.z = vehResolved.z;

      if (resolved.collided || vehResolved.collided) {
        this.currentSpeed *= 0.45;
      }

      if (!this.isCurrentlySwimming) {
        // Natural limb swing with mountain climbing / downhill bracing kinematics
        const climbAheadX = this.playerPosition.x + Math.sin(this.playerHeading) * 0.9;
        const climbAheadZ = this.playerPosition.z + Math.cos(this.playerHeading) * 0.9;
        const climbBehindX = this.playerPosition.x - Math.sin(this.playerHeading) * 0.9;
        const climbBehindZ = this.playerPosition.z - Math.cos(this.playerHeading) * 0.9;
        const slopeAngle = Math.atan2(
          this.sampleGroundHeight(climbAheadX, climbAheadZ) - this.sampleGroundHeight(climbBehindX, climbBehindZ),
          1.8
        );
        const isClimbingUp = slopeAngle > 0.08;
        const isDescending = slopeAngle < -0.08;

        const targetRunBlend = this.isSprinting
          ? THREE.MathUtils.clamp((this.currentSpeed - 6.0) / 7.5, 0.55, 1.0)
          : THREE.MathUtils.clamp((this.currentSpeed - 6.8) / 5.0, 0, 0.25);
        this.smoothRunBlend = THREE.MathUtils.damp(this.smoothRunBlend, targetRunBlend, 10.0, delta);

        const stridePerMeter = THREE.MathUtils.lerp(1.55, 1.08, this.smoothRunBlend) * (isClimbingUp ? 0.92 : (isDescending ? 1.08 : 1.0));
        this.walkCycle += delta * this.currentSpeed * stridePerMeter;

        const slopeLean = isClimbingUp
          ? THREE.MathUtils.clamp(slopeAngle * 0.95, 0, 0.42)
          : (isDescending ? THREE.MathUtils.clamp(slopeAngle * 0.55, -0.22, 0) : 0);
        this.currentSlopeLean = slopeLean;

        this.footstepTimer += delta * this.currentSpeed * stridePerMeter / Math.PI;
        if (this.footstepTimer >= 1.0) {
          this.footstepTimer = 0;
          gameAudio.playFootstep(this.isSprinting);
          if (this.isSprinting && this.particleSystem) {
            this.particleSystem.emitFootstepDust(this.playerPosition.x, this.playerPosition.y, this.playerPosition.z);
          }
        }
      }

      this.stats.speedKmh = Math.round(this.currentSpeed * 3.6);
    } else {
      // Idle recovery (all limb & breathing motion is driven centrally by Unified CMS)
      this.smoothRunBlend = THREE.MathUtils.damp(this.smoothRunBlend, 0, 12, delta);
      if (!this.isCurrentlySwimming) {
        this.characterGroup.rotation.z = THREE.MathUtils.damp(this.characterGroup.rotation.z, 0, 14, delta);
      }
      this.currentSlopeLean = 0;
      this.stats.speedKmh = 0;
    }

    // Step-Up, Solid Ground Floor, Sea Floating, Surface Swimming & Underwater Diving!
    const sampleY = this.sampleGroundHeight(this.playerPosition.x, this.playerPosition.z);
    const timeSec = performance.now() * 0.001;
    const waveY = getWaveHeight(this.playerPosition.x, this.playerPosition.z, timeSec);
    const waterDepthAvailable = waveY - sampleY;

    // Enter swimming/floating once water is waist-deep (>0.82m) and player is not standing on a dry pier/deck
    const wasSwimming = this.isCurrentlySwimming;
    const isSwimming = waterDepthAvailable > 0.82 && sampleY < waveY - 0.55;
    this.isCurrentlySwimming = isSwimming;

    if (isSwimming) {
      this.isJumping = false;
      this.playerVelocity.y = 0;
      this.landingImpact = 0;

      // Dive-in entry splash when jumping/walking into the sea
      if (!wasSwimming && this.particleSystem) {
        this.particleSystem.emitWaterSplash(this.playerPosition.x, waveY, this.playerPosition.z, 14, 1.45);
      }

      const diveHeld = Boolean(this.keys['KeyC'] || this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyQ']);
      const surfaceHeld = Boolean(this.keys['Space'] || this.keys['KeyE']);

      const isMovingHoriz = this.currentSpeed > 0.25;
      const surfaceFloatY = waveY - (isMovingHoriz ? 1.12 : 1.38);
      const seabedMinY = sampleY + 0.20;
      const currentSubDepth = Math.max(0, surfaceFloatY - this.playerPosition.y);

      // Vertical diving & surfacing hydrodynamics
      let targetVertVel = 0;
      if (diveHeld && waterDepthAvailable > 1.45) {
        targetVertVel = this.isSprinting ? -5.4 : -3.8;
      } else if (surfaceHeld) {
        targetVertVel = this.isSprinting ? 5.6 : 4.2;
      } else if (this.oxygenLevel <= 2 && currentSubDepth > 0.4) {
        // Auto-buoyancy safety ascent if oxygen runs out underwater
        targetVertVel = 3.2;
      } else if (currentSubDepth < 0.72) {
        // Natural surface buoyancy keeps floating / surface swimmers riding smoothly on the ocean waves!
        targetVertVel = (surfaceFloatY - this.playerPosition.y) * 5.2;
      } else {
        // Neutral underwater buoyancy lets divers hover & cruise cleanly at any depth
        targetVertVel = Math.sin(timeSec * 1.8) * 0.14;
      }

      this.verticalSwimVel = THREE.MathUtils.damp(this.verticalSwimVel, targetVertVel, 7.5, delta);
      this.playerPosition.y += this.verticalSwimVel * delta;

      // Clamp strictly between solid seabed floor and wave surface (never clip through seabed!)
      if (this.playerPosition.y < seabedMinY) {
        this.playerPosition.y = seabedMinY;
        if (this.verticalSwimVel < 0) this.verticalSwimVel = 0;
      }
      if (this.playerPosition.y > surfaceFloatY + 0.14) {
        this.playerPosition.y = surfaceFloatY + 0.14;
        if (this.verticalSwimVel > 0) this.verticalSwimVel = 0;
      }

      // Determine aquatic sub-mode: underwater dive vs surface freestyle swim vs buoyant surface float
      const depthBelowWaves = Math.max(0, waveY - (this.playerPosition.y + 1.25));
      this.isUnderwater = depthBelowWaves > 0.45 || (diveHeld && waterDepthAvailable > 1.55);

      if (this.isUnderwater) {
        this.swimPoseMode = 'dive';
        // Oxygen gradually depletes underwater (~3.2%/sec -> >30s dive time)
        this.oxygenLevel = Math.max(0, this.oxygenLevel - delta * 3.2);
      } else if (isMovingHoriz) {
        this.swimPoseMode = 'swim';
        this.oxygenLevel = Math.min(100, this.oxygenLevel + delta * 32.0);
      } else {
        this.swimPoseMode = 'float';
        this.oxygenLevel = Math.min(100, this.oxygenLevel + delta * 36.0);
      }

      // Dynamic pitch matching dive / level swim / surface ascent
      let targetSwimPitch = 0;
      if (this.swimPoseMode === 'swim') {
        targetSwimPitch = this.isSprinting ? 1.40 : 1.30;
      } else if (this.swimPoseMode === 'dive') {
        if (diveHeld) targetSwimPitch = 1.92;
        else if (surfaceHeld) targetSwimPitch = 0.88;
        else targetSwimPitch = isMovingHoriz ? 1.48 : 0.28;
      } else {
        targetSwimPitch = -0.14;
      }
      this.swimPitch = THREE.MathUtils.damp(this.swimPitch, targetSwimPitch, 7.5, delta);

      // Advance continuous swimming stroke phase proportional to aquatic speed
      const swimSpeedMag = Math.hypot(this.currentSpeed, Math.abs(this.verticalSwimVel));
      const strokeRate = this.swimPoseMode === 'float'
        ? 2.2
        : (this.isSprinting ? 7.2 : 4.6) * THREE.MathUtils.clamp(swimSpeedMag / 4.2, 0.55, 1.35);
      this.swimStrokePhase += delta * strokeRate;

      // Water splash droplets (surface) & rising air bubbles (underwater)
      this.swimSplashAccum += delta * (isMovingHoriz || diveHeld || surfaceHeld ? 1.0 : 0.35);
      if (this.particleSystem && this.swimSplashAccum >= (this.isUnderwater ? 0.14 : 0.12)) {
        this.swimSplashAccum = 0;
        if (this.isUnderwater) {
          this.particleSystem.emitUnderwaterBubbles(
            this.playerPosition.x + Math.sin(this.playerHeading) * 0.4,
            this.playerPosition.y + 1.0,
            this.playerPosition.z + Math.cos(this.playerHeading) * 0.4,
            this.isSprinting ? 3 : 2
          );
        } else if (isMovingHoriz || diveHeld) {
          this.particleSystem.emitWaterSplash(
            this.playerPosition.x,
            waveY,
            this.playerPosition.z,
            this.isSprinting ? 4 : 2,
            this.isSprinting ? 1.15 : 0.78
          );
        }
      }

      // Sync aquatic stats for HUD & Mobile Controls (all aquatic animations are driven by Unified CMS)
      this.stats.isSwimming = true;
      this.stats.isUnderwater = this.isUnderwater;
      this.stats.swimState = this.swimPoseMode;
      this.stats.waterDepth = Number(Math.max(0, waveY - (this.playerPosition.y + 1.15)).toFixed(1));
      this.stats.oxygen = Math.round(this.oxygenLevel);
      this.stats.speedKmh = Math.round(swimSpeedMag * 3.6);
    } else {
      // Back on solid dry land / pier / interior floor
      if (wasSwimming) {
        this.verticalSwimVel = 0;
        this.isUnderwater = false;
        this.swimPitch = 0;
      }
      this.oxygenLevel = Math.min(100, this.oxygenLevel + delta * 45.0);
      this.stats.isSwimming = false;
      this.stats.isUnderwater = false;
      this.stats.swimState = 'none';
      this.stats.waterDepth = 0;
      this.stats.oxygen = Math.round(this.oxygenLevel);

      const groundY = sampleY;
      if (this.isJumping) {
        this.playerVelocity.y -= 22.0 * delta; // Realistic GTA Gravity
        this.playerPosition.y += this.playerVelocity.y * delta;

        if (this.playerPosition.y <= groundY) {
          this.playerPosition.y = groundY;
          this.landingImpact = Math.min(1.0, Math.abs(this.playerVelocity.y) / 12.0);
          this.playerVelocity.y = 0;
          this.isJumping = false;
          gameAudio.playFootstep(true);
          if (this.particleSystem) {
            this.particleSystem.emitFootstepDust(this.playerPosition.x, groundY, this.playerPosition.z);
          }
        }
      } else {
        const heightDiff = groundY - this.playerPosition.y;
        if (Math.abs(heightDiff) < 0.75) {
          this.playerPosition.y = THREE.MathUtils.damp(this.playerPosition.y, groundY, 22.0, delta);
        } else if (heightDiff < -0.75) {
          this.isJumping = true;
          this.playerVelocity.y = 0;
        } else {
          this.playerPosition.y = groundY;
        }
        // Strict solid ground floor clamp: never sink below terrain or floor slab
        if (this.playerPosition.y < groundY) {
          this.playerPosition.y = groundY;
        }
      }

      // Landing Compression Recovery (passed directly into Unified CMS)
      if (this.landingImpact > 0.01) {
        this.landingImpact = THREE.MathUtils.damp(this.landingImpact, 0, 12.0, delta);
      } else {
        this.landingImpact = 0;
      }
    }

    // Invisible Coastal Perimeter Barrier (100m outside sea coastline around the entire city)
    if (this.enforceCoastalBarrier(this.playerPosition)) {
      this.currentSpeed *= 0.25;
    }

    this.characterGroup.position.copy(this.playerPosition);

    // Check nearby vehicle interaction proximity prompt
    this.checkForNearbyVehicle(vehicles);
  }

  // --- Helicopter Flight Mechanics with Collective Lift, Cyclic Pitch/Roll, Rotor Spool & Ground Cushion ---
  private updateHelicopterFlight(v: DriveableVehicle, delta: number) {
    this.characterGroup.visible = true;

    // Pilot seated in cockpit left/front seat (limbs driven centrally by Unified CMS 'pilot' state)
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const pilotX = v.position.x - sinH * 0.45 - cosH * 0.45;
    const pilotZ = v.position.z - cosH * 0.45 + sinH * 0.45;
    this.characterGroup.position.set(pilotX, v.position.y + 0.55, pilotZ);
    this.characterGroup.rotation.y = v.heading;
    this.characterGroup.rotation.z = v.bodyGroup.rotation.z;
    this.characterGroup.rotation.x = v.bodyGroup.rotation.x;

    // 1. Turbine Spool-Up & Rotor Physics
    v.targetRpm = 450; // Operational 450 RPM
    v.rotorRpm = THREE.MathUtils.damp(v.rotorRpm ?? 0, v.targetRpm, 1.8, delta);
    const rpmRatio = (v.rotorRpm ?? 0) / 450;

    v.rotorAngle = (v.rotorAngle ?? 0) + ((v.rotorRpm ?? 0) * (Math.PI * 2 / 60)) * delta;
    if (v.mainRotor) v.mainRotor.rotation.y = v.rotorAngle;
    if (v.tailRotor) v.tailRotor.rotation.z = v.rotorAngle * 4.5; // Tail rotor spins 4.5x faster

    // 2. Flight Inputs (Keyboard + Mobile Analog Cyclic Stick)
    const collectiveUp = this.keys['Space'] ? 1 : 0;
    const collectiveDown = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.keys['KeyC']) ? 1 : 0;
    const pitchForward = (this.keys['KeyW'] || this.keys['ArrowUp']) ? 1 : Math.max(0, this.virtualJoyY);
    const pitchBack = (this.keys['KeyS'] || this.keys['ArrowDown']) ? 1 : Math.max(0, -this.virtualJoyY);
    const rollLeft = (this.keys['KeyA'] || this.keys['ArrowLeft']) ? 1 : Math.max(0, -this.virtualJoyX);
    const rollRight = (this.keys['KeyD'] || this.keys['ArrowRight']) ? 1 : Math.max(0, this.virtualJoyX);
    const yawLeft = this.keys['KeyQ'] ? 1 : 0;
    const yawRight = this.keys['KeyE'] ? 1 : 0;

    // 3. Ground Elevation & Touchdown Detection
    const groundY = this.sampleGroundHeight(v.position.x, v.position.z);
    const currentAltitude = Math.max(0, v.position.y - groundY);
    v.altitude = currentAltitude;

    // 4. Vertical Lift & Collective Dynamics
    let targetVerticalSpeed = 0;
    if (rpmRatio > 0.65) {
      if (collectiveUp) {
        targetVerticalSpeed = 12.0 * rpmRatio; // Climb rate +12 m/s
      } else if (collectiveDown) {
        targetVerticalSpeed = -8.0; // Controlled descent -8 m/s
      } else {
        // Hover mode: auto-level hold or slight settling
        targetVerticalSpeed = currentAltitude > 1.0 ? -0.2 : 0;
      }
    } else {
      // Rotors not up to operational speed: gravity settles helicopter
      targetVerticalSpeed = -5.0;
    }

    // Ground effect cushion (within 3m of ground, air cushion softens touchdown)
    if (currentAltitude < 3.0 && targetVerticalSpeed < 0) {
      const cushion = (3.0 - currentAltitude) / 3.0;
      targetVerticalSpeed *= (1.0 - cushion * 0.65);
    }

    v.verticalSpeed = THREE.MathUtils.damp(v.verticalSpeed ?? 0, targetVerticalSpeed, 4.0, delta);
    v.position.y += (v.verticalSpeed ?? 0) * delta;

    // Landed check
    if (v.position.y <= groundY + 0.1) {
      v.position.y = groundY + 0.1;
      v.verticalSpeed = 0;
      v.isGrounded = true;
      v.isFlying = false;
    } else {
      v.isGrounded = false;
      v.isFlying = true;
    }

    // 5. Cyclic Pitch & Roll Dynamics (Tilt angles)
    const targetPitch = (pitchForward - pitchBack) * (v.isGrounded ? 0.05 : -0.32); // Negative pitch = nose down
    const targetRoll = (rollRight - rollLeft) * (v.isGrounded ? 0.05 : 0.28); // Positive roll = bank right
    v.pitchAngle = THREE.MathUtils.damp(v.pitchAngle ?? 0, targetPitch, 6.0, delta);
    v.rollAngle = THREE.MathUtils.damp(v.rollAngle ?? 0, targetRoll, 6.0, delta);

    // 6. Yaw Heading (Tail Rotor Authority)
    const targetYaw = (yawLeft - yawRight) * 1.8 * Math.max(0.4, rpmRatio);
    v.heading += targetYaw * delta;

    // 7. Aerodynamic Velocity Integration
    if (v.isFlying) {
      // Forward thrust from rotor disk tilt
      const forwardAccel = -(v.pitchAngle ?? 0) * 48.0 * rpmRatio;
      const strafeAccel = (v.rollAngle ?? 0) * 32.0 * rpmRatio;

      v.speed = THREE.MathUtils.damp(v.speed, forwardAccel, 3.5, delta);
      const strafeSpeed = strafeAccel;

      const vx = sinH * v.speed + cosH * strafeSpeed;
      const vz = cosH * v.speed - sinH * strafeSpeed;

      v.position.x += vx * delta;
      v.position.z += vz * delta;
    } else {
      // On ground: friction stops horizontal slide quickly
      v.speed = THREE.MathUtils.damp(v.speed, 0, 10.0, delta);
      v.pitchAngle = THREE.MathUtils.damp(v.pitchAngle ?? 0, 0, 8.0, delta);
      v.rollAngle = THREE.MathUtils.damp(v.rollAngle ?? 0, 0, 8.0, delta);
    }

    // Invisible Coastal Perimeter Barrier (100m beyond sea coastline) & Altitude Ceiling
    if (this.enforceCoastalBarrier(v.position)) {
      v.speed *= 0.4;
    }
    v.position.y = Math.min(320, v.position.y); // Ceiling: 320m

    // Update Three.js transforms
    v.group.position.copy(v.position);
    v.group.rotation.set(0, v.heading, 0);
    v.bodyGroup.rotation.x = v.pitchAngle ?? 0;
    v.bodyGroup.rotation.z = v.rollAngle ?? 0;

    // Rotor downwash dust / water spray particle emission
    if (this.particleSystem && (v.rotorRpm ?? 0) > 200 && currentAltitude < 25.0) {
      const sprayCount = Math.round((1.0 - currentAltitude / 25.0) * 3);
      if (groundY < 0) {
        this.particleSystem.emitBoatWake(v.position.x, 0.1, v.position.z, sprayCount);
      } else if (sprayCount > 0) {
        this.particleSystem.emitFootstepDust(v.position.x, groundY, v.position.z);
      }
    }

    // Telemetry & Sound Update
    const speedKmh = Math.round(Math.hypot(v.speed, (v.verticalSpeed ?? 0)) * 3.6);
    this.stats.speedKmh = speedKmh;
    this.stats.altitudeMeters = Math.round(v.position.y);
    this.stats.rotorRpm = Math.round(v.rotorRpm ?? 0);
    this.stats.verticalSpeedMps = Math.round((v.verticalSpeed ?? 0) * 10) / 10;
    this.stats.gear = v.isFlying ? 'AIR' : 'GND';
    this.stats.rpm = Math.round((v.rotorRpm ?? 0) * 10);

    this.playerPosition.copy(v.position);
    const heloThrottle = Boolean(collectiveUp || pitchForward || pitchBack || rollLeft || rollRight);
    gameAudio.updateVehicleEngine(speedKmh, true, this.stats.gear, this.stats.rpm, 'helicopter', heloThrottle);
  }

  // --- Vehicle Driving with Frame-Rate Independent Sub-Stepping, Silky Suspension & Drift Kinematics ---
  private updateVehicleDriving(delta: number) {
    if (!this.activeVehicle) return;
    if (this.activeVehicle.type === 'helicopter') {
      this.updateHelicopterFlight(this.activeVehicle, delta);
      return;
    }
    // Sub-step on low-FPS devices (>22ms frames) so steering, suspension & drifts remain silky smooth!
    const subSteps = delta > 0.022 ? 2 : 1;
    const stepDt = delta / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.updateVehicleDrivingStep(stepDt, s === subSteps - 1);
    }
  }

  private updateVehicleDrivingStep(delta: number, emitFx: boolean) {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;

    const isBike = v.type === 'bike';
    const isAtv = v.type === 'atv';
    const isBoat = v.type === 'boat';

    // Character visibility & boat helm anchor (all limb poses are driven by Unified CMS!)
    if (isBike || isAtv) {
      this.characterGroup.visible = true;
    } else if (isBoat) {
      this.characterGroup.visible = true;
      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const helmX = v.position.x - sinH * 0.4;
      const helmZ = v.position.z - cosH * 0.4;
      this.characterGroup.position.set(helmX, v.position.y + 1.85, helmZ);
      this.characterGroup.rotation.y = v.heading;
      this.characterGroup.rotation.z = v.bodyGroup.rotation.z;
      this.characterGroup.rotation.x = v.bodyGroup.rotation.x;
    } else {
      this.characterGroup.visible = false;
    }

    const throttleRaw = (this.keys['KeyW'] || this.keys['ArrowUp']) ? 1 : 0;
    const brakeRaw = (this.keys['KeyS'] || this.keys['ArrowDown']) ? 1 : 0;
    const steerLeft = (this.keys['KeyA'] || this.keys['ArrowLeft']) ? 1 : 0;
    const steerRight = (this.keys['KeyD'] || this.keys['ArrowRight']) ? 1 : 0;
    const handbrake = this.keys['Space'] ? 1 : 0;
    const boostKey = !isBoat && (this.keys['ShiftLeft'] || this.keys['ShiftRight']) ? 1 : 0;

    // Smooth pedal ramp-in so digital taps glide smoothly instead of jerking the chassis
    const effectiveThrottleRaw = throttleRaw || boostKey ? 1 : 0;
    this.smoothThrottle = THREE.MathUtils.damp(this.smoothThrottle, effectiveThrottleRaw, effectiveThrottleRaw ? 9.5 : 14.0, delta);
    this.smoothBrake = THREE.MathUtils.damp(this.smoothBrake, brakeRaw, brakeRaw ? 11.0 : 16.0, delta);
    const throttle = throttleRaw;
    const brake = brakeRaw;
    const effectiveThrottle = effectiveThrottleRaw;

    const speedRatio = Math.min(1.0, Math.abs(v.speed) / v.maxSpeed);
    const speedKmh = Math.round(Math.abs(v.speed) * 3.6);

    // 1. Progressive Speed-Sensitive Steering (Velvety micro-corrections on straights + crisp cornering)
    const maxLock = isBoat
      ? 0.40
      : isBike
      ? THREE.MathUtils.lerp(0.42, 0.14, Math.pow(speedRatio, 0.68))
      : isAtv
      ? THREE.MathUtils.lerp(0.50, 0.18, Math.pow(speedRatio, 0.65))
      : THREE.MathUtils.lerp(0.54, 0.15, Math.pow(speedRatio, 0.65));
    const analogSteer = Math.abs(this.virtualJoyX) > 0.06 ? -this.virtualJoyX : 0;
    const steerInput = THREE.MathUtils.clamp((steerLeft - steerRight) + analogSteer, -1, 1);
    const targetSteerAngle = steerInput * maxLock;
    // Smooth progressive ramp-in + rapid self-centering on release
    const isSteeringActive = Math.abs(steerInput) > 0.02;
    const steerLambda = isBoat
      ? (isSteeringActive ? 4.8 : 6.5)
      : isBike
      ? (isSteeringActive ? 6.0 : 12.0)
      : isAtv
      ? (isSteeringActive ? 6.4 : 11.5)
      : (isSteeringActive ? 5.4 : 11.0);
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle ?? 0, targetSteerAngle, steerLambda, delta);

    // 2. Progressive Torque Acceleration, M-Sport / Superbike / Raptor Boost, Clean Stop-Before-Reverse & Coasting
    const boostActive = Boolean(boostKey);
    const effectiveMaxSpeed = boostActive ? v.maxSpeed * (isBike ? 1.15 : isAtv ? 1.20 : 1.18) : v.maxSpeed;
    // Modulate low-speed launch torque so city cruising & bike control are silky smooth (never jerky), while full pulls roar!
    const launchSmoothness = isBoat ? 1.0 : THREE.MathUtils.lerp(isAtv ? 0.64 : 0.52, 1.0, Math.min(1.0, Math.abs(v.speed) / 18.0));
    const effectiveAccel = v.accel * launchSmoothness * (boostActive ? (isBike ? 1.28 : isAtv ? 1.32 : 1.35) : 1.0);

    const prevSpeed = v.speed;
    if (effectiveThrottle && !brake) {
      this.brakeStopHoldTimer = 0;
      const resistance = 1.0 - Math.pow(speedRatio, 1.8) * (isBoat ? 0.28 : 0.34);
      const pedalScale = Math.max(0.28, this.smoothThrottle);
      v.speed = Math.min(effectiveMaxSpeed, v.speed + effectiveAccel * pedalScale * resistance * delta);
    } else if (brake) {
      if (v.speed > 0.35) {
        // Strong progressive braking to a clean stop without accidentally throwing the vehicle into reverse
        const brakeDecel = v.accel * (isBoat ? 1.55 : (isBike ? 1.65 : isAtv ? 1.70 : 1.75)) * Math.max(0.35, this.smoothBrake);
        v.speed = Math.max(0, v.speed - brakeDecel * delta);
        this.brakeStopHoldTimer = 0.22;
      } else if (this.brakeStopHoldTimer > 0) {
        // Brief pause at 0 km/h before engaging reverse gear
        v.speed = 0;
        this.brakeStopHoldTimer = Math.max(0, this.brakeStopHoldTimer - delta);
      } else {
        // Smooth, controllable reverse gear
        const maxReverse = isBoat ? -10 : (isBike ? -7 : isAtv ? -14 : -18);
        const reverseAccel = (isBoat ? 6.5 : (isBike ? 8.0 : isAtv ? 12.0 : 14.0)) * Math.max(0.35, this.smoothBrake);
        v.speed = Math.max(maxReverse, v.speed - reverseAccel * delta);
      }
    } else {
      this.brakeStopHoldTimer = 0;
      // Natural smooth coasting when off the pedals
      v.speed = THREE.MathUtils.damp(v.speed, 0, isBoat ? 0.85 : 1.15, delta);
      if (Math.abs(v.speed) < 0.08) v.speed = 0;
    }

    // 3. Full Drift Physics Suite: 360° Drift Spins, Donut Burnouts, 180° J-Turns, Scandinavian Flicks & Deep Powerslides
    let driftExitPop = false;
    let isDonutNow = false;
    if (this.driftCalloutTimer > 0) {
      this.driftCalloutTimer = Math.max(0, this.driftCalloutTimer - delta);
      if (this.driftCalloutTimer <= 0) this.driftCalloutText = '';
    }
    if (this.driftChainTimer > 0) {
      this.driftChainTimer = Math.max(0, this.driftChainTimer - delta);
      if (this.driftChainTimer <= 0) {
        this.driftChainCount = 0;
        this.spinCompletedCount = 0;
      }
    }

    if (!isBoat) {
      const forwardSpeed = Math.max(0, v.speed);
      const steerSign = Math.abs(steerInput) > 0.25 ? Math.sign(steerInput) : 0;

      // A. Trigger 180° Reverse J-Turn (Reversing fast + DRIFT + STEER)
      if (this.activeSpinMode === 'none' && handbrake && v.speed < -5.2 && steerSign !== 0) {
        this.activeSpinMode = 'jturn';
        this.spinDir = steerSign;
        this.spinTargetAngle = steerSign * Math.PI;
        v.spinAngle = 0;
        driftExitPop = true;
      }

      // B. Trigger Full 360° Drift Spin (High-speed DRIFT + BOOST + STEER, OR sustained full-lock high-speed drift!)
      const wantTurbo360 = handbrake && boostActive && forwardSpeed > 11.0 && steerSign !== 0;
      const wantDeep360 = handbrake && forwardSpeed > 15.5 && Math.abs(steerInput) > 0.72 && this.driftDuration > 1.05;
      if (this.activeSpinMode === 'none' && (wantTurbo360 || wantDeep360)) {
        this.activeSpinMode = '360';
        this.spinDir = steerSign || Math.sign(this.driftDirection || 1);
        this.spinTargetAngle = this.spinDir * Math.PI * 2;
        v.spinAngle = 0;
        driftExitPop = true;
      }

      // C. Execute Active 360° Drift Spin or 180° J-Turn Motion
      if (this.activeSpinMode === '360') {
        const currentSpin = v.spinAngle ?? 0;
        const remaining = Math.abs(this.spinTargetAngle - currentSpin);
        // Smooth velocity-curved 360° rotation with graceful ease-out into straight exit
        const spinRate = THREE.MathUtils.clamp(remaining * 3.4 + 2.8, 2.9, isBike ? 6.2 : 5.6);
        const step = Math.min(remaining, spinRate * delta);
        v.spinAngle = currentSpin + this.spinDir * step;

        // Preserve smooth forward glide down the road/track while spinning 360°
        const glideFloor = Math.max(12.5, v.speed * 0.96);
        v.speed = THREE.MathUtils.damp(v.speed, glideFloor, 0.55, delta);
        v.slipAngle = THREE.MathUtils.damp(v.slipAngle ?? 0, this.spinDir * (isBike ? 0.24 : 0.36), 5.0, delta);
        v.driftSlip = 1.0;
        this.driftDuration += delta;

        if (remaining <= 0.04) {
          v.spinAngle = 0;
          this.activeSpinMode = 'none';
          this.driftDuration = 0.20;
          this.spinCompletedCount += 1;
          this.driftChainTimer = 3.2;
          this.stats.cash += 500;
          this.driftCalloutText =
            this.spinCompletedCount >= 2 ? `${this.spinCompletedCount * 360}° SUPER SPIN!` : '360° DRIFT!';
          this.driftCalloutTimer = 1.9;
          driftExitPop = true;
        }
      } else if (this.activeSpinMode === 'jturn') {
        const currentSpin = v.spinAngle ?? 0;
        const remaining = Math.abs(this.spinTargetAngle - currentSpin);
        const spinRate = THREE.MathUtils.clamp(remaining * 4.2 + 3.2, 3.2, 6.4);
        const step = Math.min(remaining, spinRate * delta);
        v.spinAngle = currentSpin + this.spinDir * step;
        v.driftSlip = 1.0;

        if (remaining <= 0.04) {
          // Snap cleanly onto the reversed forward heading and launch forward!
          v.heading += this.spinDir * Math.PI;
          v.spinAngle = 0;
          v.slipAngle = 0;
          v.speed = Math.max(8.5, Math.abs(v.speed) * 0.92);
          this.activeSpinMode = 'none';
          this.driftChainTimer = 2.6;
          this.stats.cash += 250;
          this.driftCalloutText = '180° J-TURN!';
          this.driftCalloutTimer = 1.7;
          driftExitPop = true;
        }
      } else {
        v.spinAngle = THREE.MathUtils.damp(v.spinAngle ?? 0, 0, 12.0, delta);
        if (Math.abs(v.spinAngle) < 0.002) v.spinAngle = 0;

        // D. Low-Speed / Standstill Donut Burnout Spin (GAS/BOOST + DRIFT + STEER)
        isDonutNow = Boolean(handbrake && effectiveThrottle && steerSign !== 0 && v.speed >= -2.0 && v.speed <= 8.5);

        if (isDonutNow) {
          this.driftDirection = THREE.MathUtils.damp(this.driftDirection, steerSign, 8.0, delta);
          const donutSpeed = isBike ? 4.4 : 5.6;
          v.speed = THREE.MathUtils.damp(v.speed, donutSpeed, 4.5, delta);
          v.heading += steerSign * (isBike ? 3.25 : 2.95) * delta;
          v.slipAngle = THREE.MathUtils.damp(v.slipAngle ?? 0, steerSign * (isBike ? 0.42 : 0.70), 6.2, delta);
          v.driftSlip = THREE.MathUtils.damp(v.driftSlip ?? 0, 1.0, 8.0, delta);
          this.driftDuration += delta;
          this.driftChainTimer = 2.2;
        } else {
          // E. Sweeping Powerslide, Deep Drift & Scandinavian Flick Drift Chain Transitions
          const intentionalDrift = Boolean(handbrake && forwardSpeed > 4.5);
          const highSpeedSlide = Math.abs(v.steerAngle) > maxLock * 0.85 && speedKmh > 122 && effectiveThrottle > 0;
          const isDriftingNow = intentionalDrift || highSpeedSlide;

          if (isDriftingNow) {
            // Detect Scandinavian Flick / rapid side-to-side drift transition!
            if (
              steerSign !== 0 &&
              Math.abs(this.driftDirection) > 0.45 &&
              steerSign !== Math.sign(this.driftDirection) &&
              Math.abs(v.slipAngle ?? 0) > 0.22
            ) {
              this.driftChainCount = Math.min(8, this.driftChainCount + 1);
              this.driftChainTimer = 3.0;
              this.driftCalloutText =
                this.driftChainCount >= 2 ? `DRIFT CHAIN x${this.driftChainCount}` : 'TRANSITION DRIFT!';
              this.driftCalloutTimer = 1.4;
              driftExitPop = true;
            }

            if (Math.abs(steerInput) > 0.08) {
              this.driftDirection = THREE.MathUtils.damp(this.driftDirection, Math.sign(steerInput), 7.8, delta);
            } else if (Math.abs(this.driftDirection) < 0.15) {
              this.driftDirection = Math.sign(v.steerAngle || 0);
            }

            const hasSlideDir = Math.abs(this.driftDirection) > 0.18;
            if (handbrake) {
              const driftDrag = hasSlideDir ? (effectiveThrottle ? 0.30 : 0.68) : 2.8;
              const driftFloorSpeed = hasSlideDir ? Math.max(11.5, v.speed * (effectiveThrottle ? 0.95 : 0.88)) : 0;
              v.speed = THREE.MathUtils.damp(v.speed, driftFloorSpeed, driftDrag, delta);
            }

            // Deep controllable drift angles (~45° max for cars, ~26° for superbikes)
            const speedSlipScale = THREE.MathUtils.clamp((forwardSpeed - 4.0) / 20.0, 0.32, 1.0);
            const maxSlipRad = isBike ? 0.46 : 0.78;
            const steerBoost = 0.68 + Math.abs(steerInput) * 0.32;
            const targetSlipAngle = this.driftDirection * maxSlipRad * speedSlipScale * steerBoost;

            v.slipAngle = THREE.MathUtils.damp(v.slipAngle ?? 0, targetSlipAngle, 4.9, delta);
            v.driftSlip = THREE.MathUtils.damp(v.driftSlip ?? 0, hasSlideDir ? 1.0 : 0.48, 5.8, delta);
            this.driftDuration += delta;
            this.driftChainTimer = Math.max(this.driftChainTimer, 1.8);
          } else {
            // Crisp drift-exit traction surge + exhaust backfire when snapping cleanly out of a drift!
            if (this.driftDuration > 0.42 && v.speed > 8.5) {
              if (effectiveThrottle) {
                v.speed = Math.min(effectiveMaxSpeed, v.speed + (isBike ? 2.8 : 3.5));
              }
              driftExitPop = true;
            }
            this.driftDuration = 0;
            this.driftDirection = THREE.MathUtils.damp(this.driftDirection, 0, 5.8, delta);
            v.slipAngle = THREE.MathUtils.damp(v.slipAngle ?? 0, 0, 5.4, delta);
            v.driftSlip = THREE.MathUtils.damp(v.driftSlip ?? 0, 0, 5.0, delta);
            if (Math.abs(v.slipAngle) < 0.002) v.slipAngle = 0;
          }
        }
      }

      const activeSlipIntensity = Math.min(
        1.0,
        Math.max(
          v.driftSlip ?? 0,
          Math.abs(v.slipAngle ?? 0) / (isBike ? 0.34 : 0.56),
          this.activeSpinMode !== 'none' ? 1.0 : 0
        )
      );
      const showingDrift =
        (activeSlipIntensity > 0.24 && (forwardSpeed > 4.0 || isDonutNow || this.activeSpinMode !== 'none')) ||
        this.driftCalloutTimer > 0;
      this.stats.isDrifting = showingDrift;
      if (this.activeSpinMode === '360') {
        this.stats.driftLabel = '360° DRIFT SPIN';
      } else if (this.activeSpinMode === 'jturn') {
        this.stats.driftLabel = '180° J-TURN';
      } else if (this.driftCalloutTimer > 0 && this.driftCalloutText) {
        this.stats.driftLabel = this.driftCalloutText;
      } else if (isDonutNow) {
        this.stats.driftLabel = 'DONUT BURNOUT';
      } else if (Math.abs(v.slipAngle ?? 0) > (isBike ? 0.30 : 0.48)) {
        this.stats.driftLabel = 'DEEP DRIFT';
      } else if (showingDrift) {
        this.stats.driftLabel = 'POWER DRIFT';
      } else {
        this.stats.driftLabel = '';
      }

      // Continuous realistic tire screech synced smoothly to slip angle, donuts & 360° spins
      const screechSpeedKmh = isDonutNow ? Math.max(speedKmh, 58) : speedKmh;
      gameAudio.updateTireDriftSound(activeSlipIntensity, screechSpeedKmh, isBike);
    } else {
      v.slipAngle = 0;
      v.spinAngle = 0;
      v.driftSlip = 0;
      this.activeSpinMode = 'none';
      this.driftDirection = 0;
      this.driftDuration = 0;
      this.stats.isDrifting = false;
      this.stats.driftLabel = '';
      gameAudio.updateTireDriftSound(0, 0, false);
    }

    // Articulate front wheels / bike fork with authentic automatic drift counter-steer (stays locked cleanly inside wheel arches!)
    const counterSteerOffset =
      !isBoat
        ? this.activeSpinMode !== 'none'
          ? -this.spinDir * 0.52
          : -(v.slipAngle ?? 0) * (isBike ? 0.68 : 0.90)
        : 0;
    const visualFrontSteer = THREE.MathUtils.clamp(v.steerAngle + counterSteerOffset, -0.62, 0.62);
    if (v.frontLeftSteerPivot) v.frontLeftSteerPivot.rotation.y = visualFrontSteer;
    if (v.frontRightSteerPivot) v.frontRightSteerPivot.rotation.y = visualFrontSteer;
    if (v.forkPivot) v.forkPivot.rotation.y = visualFrontSteer * 0.72;

    // Smooth non-linear yaw heading steering (disabled during 360°/J-turn/donut overrides so trajectories stay rock-steady!)
    if (Math.abs(v.speed) > 0.12 && this.activeSpinMode === 'none' && !isDonutNow) {
      const lowSpeedRamp = Math.min(1.0, Math.abs(v.speed) / 2.8);
      const turnMultiplier = v.speed >= 0 ? 1 : -1;
      const steerNorm = THREE.MathUtils.clamp((v.steerAngle ?? 0) / Math.max(0.01, maxLock), -1, 1);
      const curvedSteer = Math.sign(steerNorm) * Math.pow(Math.abs(steerNorm), 1.2) * maxLock;
      const slipBias = !isBoat ? (v.slipAngle ?? 0) * 0.36 : 0;
      const turnEffect = isBoat
        ? (speedRatio * 0.65 + 0.42)
        : (1.0 + (v.driftSlip ?? 0) * 0.30) * (0.68 + speedRatio * 0.34);
      v.heading += (curvedSteer * v.turnSpeed * turnEffect + slipBias) * lowSpeedRamp * turnMultiplier * delta;
    }

    // 4. Transmission & Engine RPM Simulation
    if (isBoat) {
      // Twin Marine Inboard Turbodiesel
      let gear = 'FWD';
      let rpm = 700;
      if (v.speed < -0.5) {
        gear = 'REV';
        rpm = 1050 + (Math.abs(v.speed) / 8) * 1500;
      } else if (Math.abs(v.speed) < 0.6 && !throttle) {
        gear = 'NEU';
        rpm = 700 + Math.sin(Date.now() * 0.003) * 35;
      } else {
        gear = 'FWD';
        rpm = 1000 + speedRatio * 2400;
      }
      rpm = Math.min(3500, Math.max(650, Math.round(rpm)));
      v.gear = gear;
      v.rpm = rpm;
      this.stats.gear = gear;
      this.stats.rpm = rpm;
    } else if (isBike) {
      // Kawasaki Ninja S2R 6-speed quickshifter gearbox revving to 14,000 RPM
      let gear = '1';
      let rpm = 1200;
      if (v.speed < -0.5) {
        gear = 'R';
        rpm = 1600;
      } else if (Math.abs(v.speed) < 0.8 && !throttle) {
        gear = 'N';
        rpm = 1150 + Math.sin(Date.now() * 0.008) * 50;
      } else if (speedKmh < 45) {
        gear = '1';
        rpm = 2500 + (speedKmh / 45) * 11500;
      } else if (speedKmh < 90) {
        gear = '2';
        rpm = 6500 + ((speedKmh - 45) / 45) * 7500;
      } else if (speedKmh < 140) {
        gear = '3';
        rpm = 7500 + ((speedKmh - 90) / 50) * 6500;
      } else if (speedKmh < 190) {
        gear = '4';
        rpm = 8500 + ((speedKmh - 140) / 50) * 5500;
      } else if (speedKmh < 240) {
        gear = '5';
        rpm = 9500 + ((speedKmh - 190) / 50) * 4500;
      } else {
        gear = '6';
        rpm = 10000 + ((speedKmh - 240) / 70) * 4000;
      }
      rpm = Math.min(14000, Math.max(1100, Math.round(rpm)));
      v.gear = gear;
      v.rpm = rpm;
      this.stats.gear = gear;
      this.stats.rpm = rpm;
    } else if (isAtv) {
      // Yamaha Raptor 700R 5-Speed Off-Road Sport Quad Gearbox revving to 9,000 RPM
      let gear = '1';
      let rpm = 1400;
      if (v.speed < -0.5) {
        gear = 'R';
        rpm = 1800 + (Math.abs(v.speed) / 14) * 3200;
      } else if (Math.abs(v.speed) < 0.7 && !throttle) {
        gear = 'N';
        rpm = 1350 + Math.sin(Date.now() * 0.009) * 55;
      } else if (speedKmh < 26) {
        gear = '1';
        rpm = 2200 + (speedKmh / 26) * 6800;
      } else if (speedKmh < 54) {
        gear = '2';
        rpm = 3800 + ((speedKmh - 26) / 28) * 5200;
      } else if (speedKmh < 84) {
        gear = '3';
        rpm = 4300 + ((speedKmh - 54) / 30) * 4700;
      } else if (speedKmh < 116) {
        gear = '4';
        rpm = 4800 + ((speedKmh - 84) / 32) * 4200;
      } else {
        gear = '5';
        rpm = 5200 + ((speedKmh - 116) / 48) * 3800;
      }
      rpm = Math.min(9000, Math.max(1300, Math.round(rpm)));
      v.gear = gear;
      v.rpm = rpm;
      this.stats.gear = gear;
      this.stats.rpm = rpm;
    } else {
      // BMW M5 / Rover Transmission Simulation
      let gear = '1';
      let rpm = 900;
      if (v.speed < -0.5) {
        gear = 'R';
        rpm = 1000 + (Math.abs(v.speed) / 20) * 3600;
      } else if (Math.abs(v.speed) < 0.8 && !throttle) {
        gear = 'P';
        rpm = 850 + Math.sin(Date.now() * 0.005) * 40;
      } else if (speedKmh < 28) {
        gear = '1';
        rpm = 1200 + (speedKmh / 28) * 5200;
      } else if (speedKmh < 60) {
        gear = '2';
        rpm = 2800 + ((speedKmh - 28) / 32) * 4000;
      } else if (speedKmh < 98) {
        gear = '3';
        rpm = 3100 + ((speedKmh - 60) / 38) * 3800;
      } else if (speedKmh < 140) {
        gear = '4';
        rpm = 3400 + ((speedKmh - 98) / 42) * 3600;
      } else {
        gear = '5';
        rpm = 3600 + ((speedKmh - 140) / 50) * 3400;
      }
      rpm = Math.min(7200, Math.max(850, Math.round(rpm)));
      v.gear = gear;
      v.rpm = rpm;
      this.stats.gear = gear;
      this.stats.rpm = rpm;
    }

    // 5. Suspension Dynamics (Planing Hull, Pitch, Wheelie, & Motorcycle Inward Lean)
    const accelCurrent = (v.speed - prevSpeed) / Math.max(0.001, delta);

    if (isBoat) {
      const timeNow = performance.now() * 0.001;
      // Planing bow lift (rises up as superyacht planes over waves) + dynamic wave pitch
      const planingLift = -speedRatio * 0.12;
      const wavePitch = Math.cos(timeNow * 1.5 + v.position.z * 0.05) * 0.025;
      v.suspensionPitch = THREE.MathUtils.damp(v.suspensionPitch ?? 0, planingLift + wavePitch, 7.0, delta);

      // Inward list into rudder turns + gentle wave roll
      const inwardTurnList = -v.steerAngle * speedRatio * 0.32;
      const waveRoll = Math.sin(timeNow * 1.8 + v.position.x * 0.05) * 0.03;
      v.suspensionRoll = THREE.MathUtils.damp(v.suspensionRoll ?? 0, inwardTurnList + waveRoll, 8.0, delta);

      if (v.bodyGroup) {
        v.bodyGroup.rotation.x = v.suspensionPitch;
        v.bodyGroup.rotation.z = v.suspensionRoll;
      }

      // Spin twin bronze propellers
      if (v.propellers) {
        const propRot = (v.speed * 14 + (throttle ? 25 : 5)) * delta;
        v.propellers.forEach(p => { p.rotation.z += propRot; });
      }

      // Spin 360-degree marine radar scanner
      if (v.radarDome) {
        v.radarDome.rotation.y += delta * 4.5;
      }

      // Foamy white wake from stern
      if (this.particleSystem && Math.abs(v.speed) > 1.2) {
        const sinH = Math.sin(v.heading);
        const cosH = Math.cos(v.heading);
        const wakeX = v.position.x - sinH * 6.5;
        const wakeZ = v.position.z - cosH * 6.5;
        const waveH = getWaveHeight(wakeX, wakeZ, timeNow);
        this.particleSystem.emitBoatWake(wakeX, waveH, wakeZ, Math.round(2 + speedRatio * 4));
      }
    } else if (isBike) {
      // Kawasaki Ninja Superbike Inward Cornering Lean + Wheelie (Yaw drift & 360° spin stay on v.group!)
      const slipLeanBoost = -(v.slipAngle ?? 0) * 0.62;
      const targetLean = THREE.MathUtils.clamp(
        -(v.steerAngle / Math.max(0.01, maxLock)) * Math.min(1.0, Math.abs(v.speed) / 10.0) * 0.56 + slipLeanBoost,
        -0.72,
        0.72
      );
      v.leanAngle = THREE.MathUtils.damp(v.leanAngle ?? 0, targetLean, 9.5, delta);
      v.bodyGroup.rotation.order = 'YXZ';
      v.bodyGroup.rotation.y = 0; // Keep yaw on v.group so chassis, wheels & rider remain 100% locked!
      v.bodyGroup.rotation.z = v.leanAngle;

      // Wheelie Mechanics (lifts front wheel smoothly on WHEEL/Shift boost or hard low-speed launch)
      const wheelieTarget =
        boostActive && v.speed > 1.5 && v.speed < 42 && (v.driftSlip ?? 0) < 0.25 && this.activeSpinMode === 'none'
          ? 0.38
          : effectiveThrottle && v.speed > 1.0 && v.speed < 10 && (v.driftSlip ?? 0) < 0.25 && this.activeSpinMode === 'none'
          ? 0.16
          : 0;
      v.wheelieAngle = THREE.MathUtils.damp(v.wheelieAngle ?? 0, wheelieTarget, 6.5, delta);
      v.bodyGroup.rotation.x = -v.wheelieAngle;
    } else if (isAtv) {
      // Yamaha Raptor 700R Long-Travel Off-Road Quad Suspension (Nose Lift on Boost + Outward Drift Roll)
      const boostLift = boostActive && v.speed > 1.5 && (v.driftSlip ?? 0) < 0.35 ? -0.14 : 0;
      const driftSquat = (v.driftSlip ?? 0) * -0.032;
      const pitchTarget = THREE.MathUtils.clamp(-accelCurrent * 0.005 + driftSquat + boostLift, -0.20, 0.11);
      v.suspensionPitch = THREE.MathUtils.damp(v.suspensionPitch ?? 0, pitchTarget, 9.5, delta);

      const spinRoll = this.activeSpinMode !== 'none' ? this.spinDir * 0.16 : 0;
      const driftRoll = (v.slipAngle ?? 0) * 0.24 + spinRoll;
      const rollTarget = THREE.MathUtils.clamp(
        Math.sin(v.steerAngle) * (Math.abs(v.speed) / v.maxSpeed) * 0.16 + driftRoll,
        -0.25,
        0.25
      );
      v.suspensionRoll = THREE.MathUtils.damp(v.suspensionRoll ?? 0, rollTarget, 9.0, delta);
      const offroadBuzz = Math.abs(v.speed) > 3 ? Math.sin(performance.now() * 0.055) * 0.009 * Math.min(1, speedRatio + (v.driftSlip ?? 0)) : 0;

      if (v.bodyGroup) {
        v.bodyGroup.rotation.order = 'YXZ';
        v.bodyGroup.rotation.y = 0;
        v.bodyGroup.rotation.x = v.suspensionPitch + offroadBuzz;
        v.bodyGroup.rotation.z = v.suspensionRoll;
      }
    } else {
      // Car Suspension (Dive/Squat Pitch, Outward Centrifugal Roll & Tire Vibration)
      // CRITICAL FIX: bodyGroup.rotation.y MUST stay 0! Drift yaw & 360° spin are applied on v.group so ALL 4 wheels stay 100% inside their wheel arches!
      const driftSquat = (v.driftSlip ?? 0) * -0.028;
      const pitchTarget = THREE.MathUtils.clamp(-accelCurrent * 0.0035 + driftSquat, -0.11, 0.085);
      v.suspensionPitch = THREE.MathUtils.damp(v.suspensionPitch ?? 0, pitchTarget, 10.0, delta);
      // Pronounced weight-transfer roll during sideways drifts & 360° spins
      const spinRoll = this.activeSpinMode !== 'none' ? this.spinDir * 0.14 : 0;
      const driftRoll = (v.slipAngle ?? 0) * 0.22 + spinRoll;
      const rollTarget = THREE.MathUtils.clamp(
        Math.sin(v.steerAngle) * (Math.abs(v.speed) / v.maxSpeed) * 0.12 + driftRoll,
        -0.21,
        0.21
      );
      v.suspensionRoll = THREE.MathUtils.damp(v.suspensionRoll ?? 0, rollTarget, 8.5, delta);
      const driftRipple = (v.driftSlip ?? 0) > 0.25 ? Math.sin(performance.now() * 0.048) * 0.012 * (v.driftSlip ?? 0) : 0;

      if (v.bodyGroup) {
        v.bodyGroup.rotation.order = 'YXZ';
        v.bodyGroup.rotation.y = 0;
        v.bodyGroup.rotation.x = v.suspensionPitch + driftRipple;
        v.bodyGroup.rotation.z = v.suspensionRoll;
      }
    }

    // Boost engine RPM dramatically during donuts & 360° burnout spins for roaring sound!
    if (!isBoat && (isDonutNow || this.activeSpinMode !== 'none')) {
      const targetBurnoutRpm = isBike ? 11800 : isAtv ? 7900 : 6250;
      v.rpm = Math.max(v.rpm, Math.round(targetBurnoutRpm + Math.sin(performance.now() * 0.03) * 450));
      this.stats.rpm = v.rpm;
    }

    // 6. Kinematic Position Integration (True Lateral Velocity Drift Arc — stays straight during 360° spins!)
    const moveHeading =
      !isBoat && this.activeSpinMode === 'none'
        ? v.heading - (v.slipAngle ?? 0) * (isDonutNow ? 0.65 : 0.48)
        : v.heading;
    const forwardVx = Math.sin(moveHeading) * v.speed;
    const forwardVz = Math.cos(moveHeading) * v.speed;

    const candX = v.position.x + forwardVx * delta;
    const candZ = v.position.z + forwardVz * delta;

    if (isBoat) {
      // 1. Strict Water & Shoreline Boundary Limitation
      const terrAtCand = getTerrainElevation(candX, candZ);
      const isWater = terrAtCand < -0.15; // Water shoreline threshold

      if (!isWater) {
        // BOAT RUN AGROUND / BEACHED ON SHORE
        v.isGrounded = true;
        this.stats.isBoatGrounded = true;

        // Block forward movement onto dry land
        if (v.speed > 0) {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 18.0, delta);
          gameAudio.playBoatGrounded();
          if (this.particleSystem) {
            this.particleSystem.emitFootstepDust(candX, 0.2, candZ);
          }
        }

        // ONLY Reverse gear (KeyS / ArrowDown) is allowed to back off the beach
        if (brake) {
          v.speed = Math.max(-10, v.speed - v.accel * 0.7 * delta);
          v.position.x += Math.sin(v.heading) * v.speed * delta;
          v.position.z += Math.cos(v.heading) * v.speed * delta;
        }
      } else {
        v.isGrounded = false;
        this.stats.isBoatGrounded = false;

        // 2. Keel Draft & Shallow Water Speed Limitation
        // In shallow surf (-0.65m to -0.15m), boat experiences keel drag & cavitation (max ~18 km/h)
        const waterDepth = Math.abs(terrAtCand);
        let maxAllowedSpeed = v.maxSpeed;
        if (waterDepth < 0.65) {
          maxAllowedSpeed = Math.min(v.maxSpeed, 5.0); // ~18 km/h (9.7 knots) in shallows
        } else if (waterDepth < 1.5) {
          maxAllowedSpeed = Math.min(v.maxSpeed, 12.5); // ~45 km/h in mid-depth
        }

        if (v.speed > maxAllowedSpeed) {
          v.speed = THREE.MathUtils.damp(v.speed, maxAllowedSpeed, 3.5, delta);
        }

        v.position.x = candX;
        v.position.z = candZ;
      }

      // 3. Invisible Coastal Perimeter Barrier (100m outside sea coastline)
      const hitOceanBarrier = this.enforceCoastalBarrier(v.position);
      if (hitOceanBarrier) {
        this.stats.isBoatInAbyss = true;
        v.speed = THREE.MathUtils.damp(v.speed, 0, 8.0, delta);
      } else {
        this.stats.isBoatInAbyss = !!this.stats.nearWorldBoundary;
      }

      // Dynamic ocean wave buoyancy & hull immersion
      const timeNow = performance.now() * 0.001;
      const waveY = getWaveHeight(v.position.x, v.position.z, timeNow);
      v.position.y = waveY + 0.12;
      v.group.position.copy(v.position);
      v.group.rotation.y = v.heading;

      this.prevVehicleSpeed = v.speed;
      this.playerPosition.copy(v.position);
      this.stats.speedKmh = Math.round(Math.abs(v.speed) * 3.6);
      gameAudio.updateVehicleEngine(this.stats.speedKmh, true, v.gear, v.rpm, 'boat', Boolean(throttle || brake));
      return;
    }

    // 7. Smooth Wall-Slide & Solid Collision Resolution (Cars, ATVs & Bikes)
    const resolved = this.resolveSolidCollision(candX, candZ, v.position.x, v.position.z, isBike ? 0.9 : isAtv ? 1.05 : 1.4);
    if (resolved.collided) {
      const impactSpeed = Math.abs(v.speed);
      const moveDirX = Math.sin(v.heading) * (v.speed >= 0 ? 1 : -1);
      const moveDirZ = Math.cos(v.heading) * (v.speed >= 0 ? 1 : -1);
      // Alignment with wall normal: 0 = grazing wall slide, 1 = direct head-on hit
      const headOnFactor = Math.max(0, -(moveDirX * resolved.normalX + moveDirZ * resolved.normalZ));

      if (headOnFactor < 0.48) {
        // Smooth wall-graze slide instead of jerky pinball bounce
        v.speed *= 0.85;
        this.cameraTrauma = Math.max(this.cameraTrauma, Math.min(0.35, impactSpeed / 55.0));
        if (impactSpeed > 8 && this.particleSystem) {
          this.particleSystem.emitCollisionSparks(resolved.x, v.position.y + 0.5, resolved.z, 8);
        }
      } else {
        // Direct impact: damped shock + sparks + sound
        v.suspensionPitch = (Math.random() - 0.5) * 0.22;
        v.suspensionRoll = (Math.random() - 0.5) * 0.22;
        this.cameraTrauma = Math.min(0.85, impactSpeed / 28.0);
        if (impactSpeed > 4) {
          gameAudio.playCrashImpact(Math.min(1.4, impactSpeed / 22.0));
          if (this.particleSystem) {
            this.particleSystem.emitCollisionSparks(resolved.x, v.position.y + 0.5, resolved.z, 18);
          }
        }
        v.speed = -v.speed * 0.18;
        if (impactSpeed > 28) {
          this.stats.armor = Math.max(0, this.stats.armor - Math.round(impactSpeed * 0.18));
        }
      }
    }

    v.position.x = resolved.x;
    v.position.z = resolved.z;

    // Invisible Coastal Perimeter Barrier (100m outside sea coastline)
    if (this.enforceCoastalBarrier(v.position)) {
      v.speed *= 0.35;
    }

    // 4-Wheel Terrain-Aligned Mountain Climbing & Descending Kinematics (Uses true visualYaw so wheels hug hills even mid-drift/360°!)
    const totalVisualYaw = v.heading + (v.slipAngle ?? 0) + (v.spinAngle ?? 0);
    const sinH = Math.sin(totalVisualYaw);
    const cosH = Math.cos(totalVisualYaw);
    const halfWheelbase = isBike ? 0.85 : isAtv ? 0.78 : 1.55;
    const halfTrack = isBike ? 0.28 : isAtv ? 0.62 : 0.92;

    // Local +Z = (sinH, cosH) front, Local +X = (cosH, -sinH) left
    const flY = this.sampleGroundHeight(v.position.x + sinH * halfWheelbase + cosH * halfTrack, v.position.z + cosH * halfWheelbase - sinH * halfTrack);
    const frY = this.sampleGroundHeight(v.position.x + sinH * halfWheelbase - cosH * halfTrack, v.position.z + cosH * halfWheelbase + sinH * halfTrack);
    const rlY = this.sampleGroundHeight(v.position.x - sinH * halfWheelbase + cosH * halfTrack, v.position.z - cosH * halfWheelbase - sinH * halfTrack);
    const rrY = this.sampleGroundHeight(v.position.x - sinH * halfWheelbase - cosH * halfTrack, v.position.z - cosH * halfWheelbase + sinH * halfTrack);

    const frontAvgY = (flY + frY) * 0.5;
    const rearAvgY = (rlY + rrY) * 0.5;
    const leftAvgY = (flY + rlY) * 0.5;
    const rightAvgY = (frY + rrY) * 0.5;
    const centerGroundY = this.sampleGroundHeight(v.position.x, v.position.z);
    const avgWheelY = Math.max(centerGroundY - 0.12, (frontAvgY + rearAvgY) * 0.5);

    // Negative X-rotation tilts front (+Z) UP when climbing; positive X-rotation tilts nose DOWN when descending!
    const targetTerrainPitch = THREE.MathUtils.clamp(-Math.atan2(frontAvgY - rearAvgY, halfWheelbase * 2), -0.58, 0.58);
    const targetTerrainRoll = THREE.MathUtils.clamp(Math.atan2(leftAvgY - rightAvgY, halfTrack * 2), -0.38, 0.38);

    v.terrainPitch = THREE.MathUtils.damp(v.terrainPitch ?? 0, targetTerrainPitch, 12.0, delta);
    v.terrainRoll = THREE.MathUtils.damp(v.terrainRoll ?? 0, targetTerrainRoll, 11.0, delta);

    // Realistic mountain hill-climb gravity (slight pull going uphill, crisp acceleration going downhill)
    const uphillSine = Math.sin(-v.terrainPitch);
    if (Math.abs(uphillSine) > 0.04 && (Math.abs(v.speed) > 0.25 || throttle || brake) && this.activeSpinMode === 'none') {
      v.speed -= uphillSine * (isAtv ? 4.8 : 6.8) * delta;
    }

    // Apply full terrain-aligned YXZ orientation with damped suspension grounding (zero hill micro-jitter!)
    const targetVehicleY = avgWheelY + (isBike ? 0.08 : isAtv ? 0.06 : 0.15);
    v.position.y = THREE.MathUtils.damp(v.position.y, targetVehicleY, 22.0, delta);
    if (v.position.y < centerGroundY - 0.05) v.position.y = targetVehicleY;
    v.group.position.copy(v.position);
    v.group.rotation.order = 'YXZ';
    v.group.rotation.set(v.terrainPitch, totalVisualYaw, v.terrainRoll);

    // Lock Bike / ATV Rider Seat Anchor directly to saddle in bodyGroup space (limbs driven cleanly by Unified CMS!)
    if (isBike) {
      v.group.updateMatrixWorld(true);
      this.riderLocalPos.set(0, -0.22, -0.26).applyMatrix4(v.bodyGroup.matrixWorld);
      this.characterGroup.position.copy(this.riderLocalPos);
      this.characterGroup.rotation.order = 'YXZ';
      this.characterGroup.rotation.set(
        v.terrainPitch + v.bodyGroup.rotation.x,
        totalVisualYaw,
        v.terrainRoll + v.bodyGroup.rotation.z
      );
    } else if (isAtv) {
      v.group.updateMatrixWorld(true);
      this.riderLocalPos.set(0, 0.02, -0.24).applyMatrix4(v.bodyGroup.matrixWorld);
      this.characterGroup.position.copy(this.riderLocalPos);
      this.characterGroup.rotation.order = 'YXZ';
      const riderTurnLean = THREE.MathUtils.clamp(-v.steerAngle * 0.32 - (v.slipAngle ?? 0) * 0.18, -0.26, 0.26);
      this.characterGroup.rotation.set(
        v.terrainPitch + v.bodyGroup.rotation.x,
        totalVisualYaw,
        v.terrainRoll + v.bodyGroup.rotation.z + riderTurnLean
      );
    }

    // Spin wheels accurately: rear drive wheels light up faster during drifts/donuts/360° spins while front wheels roll smoothly with forward velocity!
    const slipCos = Math.cos(Math.min(Math.PI * 0.45, Math.abs(v.slipAngle ?? 0)));
    const frontRollSpeed = this.activeSpinMode !== 'none' ? v.speed * 0.45 : v.speed * Math.max(0.25, slipCos);
    const rearSpinSpeed = isDonutNow
      ? 22.0
      : this.activeSpinMode !== 'none'
      ? Math.max(18.0, Math.abs(v.speed) * 1.35) * (v.speed >= 0 ? 1 : -1)
      : v.speed * (1 + (v.driftSlip ?? 0) * (effectiveThrottle ? 0.85 : 0.25));

    v.wheels.forEach((wheel, idx) => {
      // Bike wheels: [0]=rear, [1]=front. Car/Rover wheels: [0,1]=front, [2,3]=rear.
      const isRearWheel = isBike ? idx === 0 : idx >= 2;
      const wheelLinearSpeed = isRearWheel ? rearSpinSpeed : frontRollSpeed;
      wheel.rotation.x += wheelLinearSpeed * delta * 2.55;
    });

    // 8. Rich Drift Visual FX: Asphalt Tire Skid Marks, Billowing Directional Smoke, Drift Sparks & Exhaust Flames (once per rendered frame)
    if (emitFx && this.particleSystem) {
      const visualYaw = totalVisualYaw;
      const sinV = Math.sin(visualYaw);
      const cosV = Math.cos(visualYaw);
      const sinMove = Math.sin(moveHeading);
      const cosMove = Math.cos(moveHeading);
      const activeSlip = Math.min(
        1.0,
        Math.max(
          v.driftSlip ?? 0,
          Math.abs(v.slipAngle ?? 0) / (isBike ? 0.30 : 0.48),
          this.activeSpinMode !== 'none' || isDonutNow ? 1.0 : 0
        )
      );

      if (activeSlip > 0.20 && (Math.abs(v.speed) > 3.5 || isDonutNow || this.activeSpinMode !== 'none')) {
        // Compute directional smoke drift velocity flowing smoothly outward behind rear fenders
        const outSign = Math.sign(v.slipAngle || this.driftDirection || this.spinDir || 1);
        const smokeVx = -sinMove * Math.min(8, Math.abs(v.speed) * 0.22) - cosV * outSign * (isDonutNow ? 2.6 : 1.9);
        const smokeVz = -cosMove * Math.min(8, Math.abs(v.speed) * 0.22) + sinV * outSign * (isDonutNow ? 2.6 : 1.9);

        const skidRateSpeed = isDonutNow ? 12.0 : Math.max(6.0, Math.abs(v.speed));
        this.skidMarkAccum += skidRateSpeed * delta;
        const stampSkid = this.skidMarkAccum >= 0.36;
        if (stampSkid) this.skidMarkAccum = 0;

        // Skid mark tangent aligns with travel direction (or tangential wheel sweep during donuts/360°!)
        const skidYaw = isDonutNow || this.activeSpinMode !== 'none' ? visualYaw : moveHeading;

        if (isBike) {
          const rearX = v.position.x - sinV * 0.85;
          const rearZ = v.position.z - cosV * 0.85;
          const rearY = this.sampleGroundHeight(rearX, rearZ);
          this.particleSystem.emitTireSmoke(rearX, rearY, rearZ, activeSlip > 0.6 ? 2 : 1, smokeVx, smokeVz, activeSlip * 0.95);
          if (stampSkid) {
            this.particleSystem.emitSkidMark(rearX, rearY, rearZ, skidYaw, 0.72, 0.20, v.terrainPitch ?? 0, v.terrainRoll ?? 0);
          }
        } else {
          const rearDist = isAtv ? 0.78 : 1.38;
          const trackHalf = isAtv ? 0.56 : 0.92;
          const leftRearX = v.position.x - sinV * rearDist + cosV * trackHalf;
          const leftRearZ = v.position.z - cosV * rearDist - sinV * trackHalf;
          const rightRearX = v.position.x - sinV * rearDist - cosV * trackHalf;
          const rightRearZ = v.position.z - cosV * rearDist + sinV * trackHalf;
          const leftY = this.sampleGroundHeight(leftRearX, leftRearZ);
          const rightY = this.sampleGroundHeight(rightRearX, rightRearZ);

          const puffsPerWheel = isDonutNow || this.activeSpinMode !== 'none' ? 3 : (activeSlip > 0.65 ? 2 : 1);
          this.particleSystem.emitTireSmoke(leftRearX, leftY, leftRearZ, puffsPerWheel, smokeVx, smokeVz, activeSlip);
          this.particleSystem.emitTireSmoke(rightRearX, rightY, rightRearZ, puffsPerWheel, smokeVx, smokeVz, activeSlip);

          if (stampSkid) {
            const markLen = isDonutNow ? 0.62 : Math.min(1.4, Math.max(0.55, Math.abs(v.speed) * 0.045));
            const markW = isAtv ? 0.25 : 0.28;
            this.particleSystem.emitSkidMark(leftRearX, leftY, leftRearZ, skidYaw, markLen, markW, v.terrainPitch ?? 0, v.terrainRoll ?? 0);
            this.particleSystem.emitSkidMark(rightRearX, rightY, rightRearZ, skidYaw, markLen, markW, v.terrainPitch ?? 0, v.terrainRoll ?? 0);
          }

          // Subtle hot sparks kicking off asphalt on deep high-speed powerslides & 360° spins
          if ((activeSlip > 0.75 && speedKmh > 85 || this.activeSpinMode === '360') && Math.random() < delta * 18) {
            const sparkX = outSign > 0 ? rightRearX : leftRearX;
            const sparkZ = outSign > 0 ? rightRearZ : leftRearZ;
            this.particleSystem.emitCollisionSparks(sparkX, Math.min(leftY, rightY), sparkZ, 2);
          }
        }
      }

      // Exhaust Backfire Pops & Flames on Gear Upshift, Boost Ignition, or Drift Exit Surge!
      const numericPrevGear = parseInt(this.prevVehicleGear, 10);
      const numericCurrGear = parseInt(v.gear, 10);
      const upshifted =
        !Number.isNaN(numericPrevGear) &&
        !Number.isNaN(numericCurrGear) &&
        numericCurrGear > numericPrevGear &&
        effectiveThrottle > 0;
      const boostJustEngaged = boostActive && !this.wasBoostActive && v.speed > 4;

      if ((upshifted || boostJustEngaged || driftExitPop) && v.type !== 'rover') {
        gameAudio.playExhaustPop(v.type, boostJustEngaged || driftExitPop ? 1.1 : 0.85);
        const exhaustDist = isBike ? 1.05 : isAtv ? 0.98 : 2.25;
        const exhaustY = v.position.y + (isBike ? 0.55 : isAtv ? 0.66 : 0.34);
        if (isBike || isAtv) {
          const lateralOff = isAtv ? -0.22 : 0;
          this.particleSystem.emitExhaustFlame(
            v.position.x - sinV * exhaustDist + cosV * lateralOff,
            exhaustY,
            v.position.z - cosV * exhaustDist - sinV * lateralOff,
            -sinV,
            -cosV,
            boostActive
          );
        } else {
          // Twin/Quad M-Sport Exhaust Tips
          const leftExX = v.position.x - sinV * exhaustDist + cosV * 0.58;
          const leftExZ = v.position.z - cosV * exhaustDist - sinV * 0.58;
          const rightExX = v.position.x - sinV * exhaustDist - cosV * 0.58;
          const rightExZ = v.position.z - cosV * exhaustDist + sinV * 0.58;
          this.particleSystem.emitExhaustFlame(leftExX, exhaustY, leftExZ, -sinV, -cosV, boostActive);
          this.particleSystem.emitExhaustFlame(rightExX, exhaustY, rightExZ, -sinV, -cosV, boostActive);
        }
      } else if (boostActive && v.type !== 'rover' && Math.random() < delta * 24) {
        // Continuous blue-orange turbo/nitro flame flicker while holding BOOST
        const exhaustDist = isBike ? 1.05 : isAtv ? 0.98 : 2.25;
        const exhaustY = v.position.y + (isBike ? 0.55 : isAtv ? 0.66 : 0.34);
        if (isBike || isAtv) {
          const lateralOff = isAtv ? -0.22 : 0;
          this.particleSystem.emitExhaustFlame(
            v.position.x - sinV * exhaustDist + cosV * lateralOff,
            exhaustY,
            v.position.z - cosV * exhaustDist - sinV * lateralOff,
            -sinV,
            -cosV,
            true
          );
        } else {
          const side = Math.random() > 0.5 ? 0.58 : -0.58;
          this.particleSystem.emitExhaustFlame(
            v.position.x - sinV * exhaustDist + cosV * side,
            exhaustY,
            v.position.z - cosV * exhaustDist - sinV * side,
            -sinV,
            -cosV,
            true
          );
        }
      }
    }

    this.prevVehicleGear = v.gear;
    this.wasBoostActive = boostActive;
    this.prevVehicleSpeed = v.speed;
    this.playerPosition.copy(v.position);
    this.stats.speedKmh = speedKmh;
    if (emitFx) {
      gameAudio.updateVehicleEngine(
        this.stats.speedKmh,
        true,
        v.gear,
        v.rpm,
        v.type,
        Boolean(effectiveThrottle || brake),
        boostActive
      );
    }
  }

  // --- Solid Wall, Tree, Boulder & Structure Collision Resolution (O(1) 32m Spatial Grid, 2-Pass Corner-Safe Sliding) ---
  private resolveSolidCollision(
    newX: number,
    newZ: number,
    _oldX: number,
    _oldZ: number,
    radius: number
  ): { x: number; z: number; collided: boolean; normalX: number; normalZ: number } {
    const feetY = this.playerPosition.y;
    const headY = this.playerPosition.y + 1.85;
    return this.colliderGrid.resolveSolid(newX, newZ, feetY, headY, radius, this.collisionScratch);
  }

  // Solid collision against parked vehicles so characters never walk or swim through cars, bikes, helos, or boats
  private resolveVehicleCollisions(
    x: number,
    z: number,
    radius: number,
    vehicles: DriveableVehicle[]
  ): { x: number; z: number; collided: boolean } {
    let rx = x;
    let rz = z;
    let collided = false;
    const py = this.playerPosition.y;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const vHeight = v.type === 'helicopter' ? 3.4 : (v.type === 'boat' ? 3.8 : (v.type === 'bike' ? 1.4 : (v.type === 'atv' ? 1.35 : 1.7)));
      if (py > v.position.y + vHeight || py + 1.85 < v.position.y - 1.2) continue;

      const vRad = v.type === 'boat' ? 3.2 : (v.type === 'helicopter' ? 2.6 : (v.type === 'bike' ? 0.95 : (v.type === 'atv' ? 1.15 : 1.85)));
      const minDist = radius + vRad;
      const dx = rx - v.position.x;
      const dz = rz - v.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
        collided = true;
      }
    }

    return { x: rx, z: rz, collided };
  }

  // --- Toggle Enter/Exit Vehicle ---
  private toggleVehicleEnterExit() {
    if (this.inVehicle) {
      if (this.activeVehicle) {
        if (this.activeVehicle.type === 'helicopter' && this.vehicleSeatRole === 'driver') {
          const groundY = this.sampleGroundHeight(this.activeVehicle.position.x, this.activeVehicle.position.z);
          if (this.activeVehicle.position.y - groundY > 3.0) {
            return; // In flight, cannot safely disembark as pilot!
          }
        }
        this.exitVehicle(true);
      }
    } else {
      // Try to enter closest vehicle (within 8.5m for boat, 6.5m for helicopter, 4.8m for car/bike)
      const maxDist = (this.closestVehicle && this.closestVehicle.type === 'boat')
        ? 8.5
        : (this.closestVehicle && this.closestVehicle.type === 'helicopter' ? 6.5 : 4.8);
      if (this.closestVehicle && this.closestDistance < maxDist) {
        // Prefer driver seat (0) if free, otherwise first free passenger seat
        const seats = getVehicleSeats(this.closestVehicle.type);
        let preferredSeat = -1;
        for (let i = 0; i < seats.length; i++) {
          if (!this.canEnterVehicle || this.canEnterVehicle(this.closestVehicle.id, seats[i].seatIndex)) {
            preferredSeat = seats[i].seatIndex;
            break;
          }
        }
        if (preferredSeat < 0) return;
        this.enterVehicleSeat(this.closestVehicle, preferredSeat);
      }
    }
  }

  public enterVehicleSeat(vehicle: DriveableVehicle, seatIndex: number) {
    if (!this.health.isActive) return;
    if (this.activeInteractable) {
      this.exitInteractable(true);
    }
    if (this.canEnterVehicle && !this.canEnterVehicle(vehicle.id, seatIndex)) {
      return;
    }

    if (this.simulationMode === 'ONLINE') {
      const now = performance.now();
      if (now - this.pendingSeatRequestAtMs < 180) return;
      this.pendingSeatRequestAtMs = now;
      this.pendingSeatGuard = { expectedInVehicle: true, untilMs: now + 1200 };
      this.onVehicleSeatAction?.('enter', vehicle.id, seatIndex);
      return;
    }

    const seatDef = getVehicleSeatDef(vehicle.type, seatIndex);
    const resolvedIdx = seatDef ? seatDef.seatIndex : 0;
    const resolvedRole: 'driver' | 'passenger' = seatDef?.role ?? 'driver';
    this.setOfflineVehicleSeat?.(vehicle.id, resolvedIdx, true);
    this.applyLocalVehicleMount(vehicle, resolvedIdx, resolvedRole);
    this.onVehicleStateChange?.('enter', vehicle.id);
  }

  public switchVehicleSeat(targetSeatIndex?: number) {
    if (!this.inVehicle || !this.activeVehicle) return;
    const v = this.activeVehicle;
    const seats = getVehicleSeats(v.type);
    let nextIdx = targetSeatIndex;

    if (nextIdx === undefined) {
      for (let step = 1; step < seats.length; step++) {
        const cand = seats[(this.vehicleSeatIndex + step) % seats.length];
        if (!this.canEnterVehicle || this.canEnterVehicle(v.id, cand.seatIndex)) {
          nextIdx = cand.seatIndex;
          break;
        }
      }
    }
    if (nextIdx === undefined || nextIdx === this.vehicleSeatIndex) return;

    if (this.simulationMode === 'ONLINE') {
      this.onVehicleSeatAction?.('switch', v.id, nextIdx);
      return;
    }

    const seatDef = getVehicleSeatDef(v.type, nextIdx);
    if (!seatDef) return;
    this.setOfflineVehicleSeat?.(v.id, this.vehicleSeatIndex, false);
    this.setOfflineVehicleSeat?.(v.id, seatDef.seatIndex, true);
    this.vehicleSeatIndex = seatDef.seatIndex;
    this.vehicleSeatRole = seatDef.role;
    this.stats.vehicleSeatIndex = seatDef.seatIndex;
    this.stats.vehicleSeatRole = seatDef.role;
    if (seatDef.role === 'passenger') {
      gameAudio.stopVehicleEngine();
    }
  }

  public exitVehicle(notifyNetwork = true) {
    if (!this.inVehicle || !this.activeVehicle) return;
    const v = this.activeVehicle;
    const seatDef = getVehicleSeatDef(v.type, this.vehicleSeatIndex);
    const exitSide = seatDef && seatDef.exitLocalX < 0 ? -1 : 1;

    if (v.type === 'helicopter' && v.position.y > this.sampleGroundHeight(v.position.x, v.position.z) + 2.5) {
      const gY = this.sampleGroundHeight(v.position.x + 2.8 * exitSide, v.position.z);
      this.playerPosition.set(v.position.x + 2.8 * exitSide, gY + 0.1, v.position.z);
      if (this.vehicleSeatRole === 'driver') {
        v.speed = 0;
      }
    } else if (v.type === 'boat') {
      const sideOffset = 3.2 * exitSide;
      const cosH = Math.cos(v.heading);
      const sinH = Math.sin(v.heading);
      const exitX = v.position.x + cosH * sideOffset;
      const exitZ = v.position.z - sinH * sideOffset;
      const groundY = this.sampleGroundHeight(exitX, exitZ);
      const waveY = getWaveHeight(exitX, exitZ, performance.now() * 0.001);
      const exitY = Math.max(groundY, waveY + 0.4);
      this.playerPosition.set(exitX, exitY, exitZ);
    } else {
      const sideOffset = (v.type === 'bike' ? 1.4 : (v.type === 'atv' ? 1.65 : 2.5)) * exitSide;
      const cosH = Math.cos(v.heading);
      const sinH = Math.sin(v.heading);
      const exitX = v.position.x + cosH * sideOffset;
      const exitZ = v.position.z - sinH * sideOffset;
      this.playerPosition.set(exitX, Math.max(this.sampleGroundHeight(exitX, exitZ), v.position.y), exitZ);
    }

    if (this.vehicleSeatRole === 'driver') {
      v.slipAngle = 0;
      v.spinAngle = 0;
      v.driftSlip = 0;
      v.suspensionPitch = 0;
      v.suspensionRoll = 0;
      v.pitchAngle = 0;
      v.rollAngle = 0;
      if (v.bodyGroup) {
        v.bodyGroup.rotation.set(0, 0, 0);
      }
      v.group.rotation.set(0, v.heading, 0);
    }
    this.characterGroup.position.copy(this.playerPosition);
    this.characterGroup.rotation.set(0, v.heading, 0);

    const exitedVehicleId = v.id;
    const prevSeatIndex = this.vehicleSeatIndex;
    if (this.simulationMode === 'OFFLINE' && prevSeatIndex >= 0) {
      this.setOfflineVehicleSeat?.(exitedVehicleId, prevSeatIndex, false);
    }

    this.activeSpinMode = 'none';
    this.driftDirection = 0;
    this.driftDuration = 0;
    this.driftChainCount = 0;
    this.driftChainTimer = 0;
    this.spinCompletedCount = 0;
    this.driftCalloutText = '';
    this.driftCalloutTimer = 0;
    this.wasBoostActive = false;
    this.resetCharacterPose();
    this.inVehicle = false;
    this.activeVehicle = null;
    this.vehicleSeatIndex = -1;
    this.vehicleSeatRole = 'none';
    this.stats.inVehicle = false;
    this.stats.vehicleType = 'none';
    this.stats.vehicleName = '';
    this.stats.vehicleSeatIndex = -1;
    this.stats.vehicleSeatRole = 'none';
    this.stats.isDrifting = false;
    this.stats.driftLabel = '';
    gameAudio.stopVehicleEngine();
    gameAudio.playDoorSlam();

    if (notifyNetwork) {
      if (this.simulationMode === 'ONLINE') {
        this.pendingSeatGuard = { expectedInVehicle: false, untilMs: performance.now() + 1200 };
        this.onVehicleSeatAction?.('exit', exitedVehicleId, prevSeatIndex);
      } else {
        this.onVehicleStateChange?.('exit', exitedVehicleId);
      }
    }
  }

  private applyLocalVehicleMount(vehicle: DriveableVehicle, seatIndex: number, seatRole: 'driver' | 'passenger') {
    this.isGuarding = false;
    this.actionState = 'none';
    this.inVehicle = true;
    this.activeVehicle = vehicle;
    this.vehicleSeatIndex = seatIndex;
    this.vehicleSeatRole = seatRole;
    this.stats.inVehicle = true;
    this.stats.vehicleType = vehicle.type;
    this.stats.vehicleName = vehicle.name;
    this.stats.vehicleSeatIndex = seatIndex;
    this.stats.vehicleSeatRole = seatRole;
    this.stats.nearVehiclePrompt = null;
    this.manualLookTimer = 0;
    this.reconcilePendingOffset.set(0, 0, 0);
    vehicle.suspensionPitch = 0;
    vehicle.suspensionRoll = 0;
    vehicle.pitchAngle = 0;
    vehicle.rollAngle = 0;
    if (vehicle.bodyGroup) {
      vehicle.bodyGroup.rotation.set(0, 0, 0);
    }
    gameAudio.playDoorSlam();
  }

  public applySeatResult(res: VehicleSeatResultMessage, vehicles: DriveableVehicle[]) {
    this.pendingSeatRequestAtMs = 0;
    this.pendingSeatGuard = null;
    if (!res.accepted) return;
    if (res.action === 'exit' || !res.vehicleId || res.seatIndex < 0) {
      if (this.inVehicle) {
        this.exitVehicle(false);
      }
      return;
    }
    const target = vehicles.find((v) => v.id === res.vehicleId);
    if (!target) return;
    const role: 'driver' | 'passenger' = res.seatRole === 'driver' ? 'driver' : 'passenger';
    if (this.inVehicle && this.activeVehicle?.id === target.id) {
      this.vehicleSeatIndex = res.seatIndex;
      this.vehicleSeatRole = role;
      this.stats.vehicleSeatIndex = res.seatIndex;
      this.stats.vehicleSeatRole = role;
      if (role === 'passenger') {
        gameAudio.stopVehicleEngine();
      }
    } else {
      this.applyLocalVehicleMount(target, res.seatIndex, role);
    }
  }

  private resetCharacterPose() {
    this.characterGroup.visible = true;
    this.characterGroup.rotation.z = 0;
    this.characterGroup.rotation.x = 0;
    this.playerCMS.reset();
  }

  private closestVehicle: DriveableVehicle | null = null;
  private closestDistance: number = 999;

  private checkForNearbyVehicle(vehicles: DriveableVehicle[]) {
    let nearest: DriveableVehicle | null = null;
    let minDist = 999;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const d = this.playerPosition.distanceTo(v.position);
      if (d < minDist) {
        minDist = d;
        nearest = v;
      }
    }

    this.closestVehicle = nearest;
    this.closestDistance = minDist;

    if (nearest) {
      const maxDist = nearest.type === 'boat' ? 8.5 : (nearest.type === 'helicopter' ? 6.5 : 4.8);
      if (minDist < maxDist) {
        const seatUI = this.buildNearbyVehicleSeatUI
          ? this.buildNearbyVehicleSeatUI(nearest, -1)
          : null;
        this.stats.nearbyVehicleSeatUI = seatUI;

        if (seatUI?.isFull) {
          this.stats.nearVehiclePrompt = `VEHICLE FULL · ${nearest.name.toUpperCase()}`;
          return;
        }
        if (seatUI && !seatUI.hasFreeDriverSeat && seatUI.hasFreePassengerSeat) {
          this.stats.nearVehiclePrompt = `[F / G] RIDE AS PASSENGER · ${nearest.name.toUpperCase()}`;
          return;
        }
        if (!seatUI && this.canEnterVehicle && !this.canEnterVehicle(nearest.id)) {
          this.stats.nearVehiclePrompt = `VEHICLE FULL · ${nearest.name.toUpperCase()}`;
          return;
        }
        const verb = nearest.type === 'helicopter' ? 'FLY' : (nearest.type === 'boat' ? 'PILOT' : (nearest.type === 'bike' || nearest.type === 'atv' ? 'RIDE' : 'DRIVE'));
        this.stats.nearVehiclePrompt = `[F] ${verb} ${nearest.name.toUpperCase()}`;
        return;
      }
    }
    this.stats.nearVehiclePrompt = null;
    this.stats.nearbyVehicleSeatUI = null;
  }

  // --- Multi-Surface & Staircase Terrain Height Sampling ---
  private sampleGroundHeight(x: number, z: number): number {
    const terrainY = getTerrainElevation(x, z);

    // Check Walkable Interior Surfaces (Multi-level floors and physical stairs)
    const currentY = this.playerPosition ? this.playerPosition.y : terrainY;
    let foundSurface = false;
    let highestBelowPlayer = -999;
    let lowestAbovePlayer = 999;

    for (let i = 0; i < this.walkableSurfaces.length; i++) {
      const s = this.walkableSurfaces[i];
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        let h = s.baseHeight;
        if (s.isStair && s.stairStartCoord !== undefined && s.stairEndCoord !== undefined) {
          const coord = s.stairAxis === 'x' ? x : z;
          const range = s.stairEndCoord - s.stairStartCoord;
          const t = Math.max(0, Math.min(1, (coord - s.stairStartCoord) / range));
          const startH = s.stairStartHeight ?? 0.3;
          const endH = s.stairEndHeight ?? 4.3;
          h = startH + t * (endH - startH);
        }

        foundSurface = true;
        // Check if surface is at or below player's step/stride range
        if (h <= currentY + 0.75) {
          if (h > highestBelowPlayer) {
            highestBelowPlayer = h;
          }
        } else {
          if (h < lowestAbovePlayer) {
            lowestAbovePlayer = h;
          }
        }
      }
    }

    if (foundSurface) {
      if (highestBelowPlayer > -900) {
        return highestBelowPlayer;
      } else if (lowestAbovePlayer < 900) {
        return lowestAbovePlayer;
      }
    }

    return terrainY;
  }

  // --- Dynamic GTA Camera Following ---
  // --- Dynamic GTA Camera with Auto-Follow Driving, Presets, Scroll Zoom & Zero Per-Frame Allocations ---
  private updateCamera(delta: number) {
    const targetPos = this.inVehicle && this.activeVehicle
      ? this.activeVehicle.position
      : this.playerPosition;

    if (this.manualLookTimer > 0) {
      const decayRate = this.inVehicle && this.activeVehicle && Math.abs(this.activeVehicle.speed) > 2.5 ? 2.4 : 1.0;
      this.manualLookTimer = Math.max(0, this.manualLookTimer - delta * decayRate);
    }

    // Frame-rate independent exponential camera auto-follow behind vehicle heading (buttery smooth at 30–144 FPS!)
    if (this.inVehicle && this.activeVehicle && this.manualLookTimer <= 0) {
      const driftCamSwing = (this.activeVehicle.slipAngle ?? 0) * 0.44;
      const targetYaw = this.activeVehicle.heading - driftCamSwing + Math.PI;
      const yawDiff = Math.atan2(Math.sin(targetYaw - this.camYaw), Math.cos(targetYaw - this.camYaw));
      const speedNorm = Math.min(1.0, Math.abs(this.activeVehicle.speed) / Math.max(1, this.activeVehicle.maxSpeed));
      const alignRate =
        Math.abs(this.activeVehicle.speed) > 1.0 || this.activeVehicle.type === 'helicopter'
          ? 6.4 + speedNorm * 3.0
          : 3.2;
      this.camYaw += yawDiff * (1 - Math.exp(-alignRate * delta));
      const desiredPitch = this.cameraMode === 1 ? 0.14 : 0.20;
      this.camPitch = THREE.MathUtils.damp(this.camPitch, desiredPitch, 4.2, delta);
    }

    const isBoat = this.inVehicle && this.activeVehicle?.type === 'boat';
    const isHelo = this.inVehicle && this.activeVehicle?.type === 'helicopter';
    const isBikeCam = this.inVehicle && (this.activeVehicle?.type === 'bike' || this.activeVehicle?.type === 'atv');
    const modeDistMult = this.cameraMode === 1 ? 0.72 : (this.cameraMode === 2 ? 1.32 : 1.0);
    const modeHeightMult = this.cameraMode === 1 ? 0.78 : (this.cameraMode === 2 ? 1.24 : 1.0);
    const baseDist = isHelo ? 15.5 : (isBoat ? 17.0 : (isBikeCam ? 5.6 : (this.inVehicle ? 7.1 : 4.8)));
    const baseHeight = isHelo ? 4.8 : (isBoat ? 6.0 : (isBikeCam ? 2.05 : (this.inVehicle ? 2.45 : 2.0)));
    const followDist = baseDist * modeDistMult * this.camZoomScale;
    const followHeight = baseHeight * modeHeightMult;

    // Adaptive Base FOV (Preserves wide 70° vertical phone view & 58° mobile landscape view + velocity & drift rush!)
    const isPortraitView = this.camera.aspect < 1.0;
    const baseFov =
      this.controlMode === 'mobile'
        ? (isPortraitView ? 70 : 58)
        : (isPortraitView ? 66 : 55);
    const driftFovBoost = this.inVehicle && this.activeVehicle ? Math.abs(this.activeVehicle.slipAngle ?? 0) * 8.5 : 0;
    const targetFov = this.inVehicle
      ? baseFov + Math.min(16, (this.stats.speedKmh / 200) * 15) + driftFovBoost
      : (this.isSprinting ? baseFov + 5 : baseFov);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, delta);
      this.camera.updateProjectionMatrix();
    }

    // Camera Trauma Vibration (Screen shake from collisions or high falls)
    this.cameraTrauma = Math.max(0, this.cameraTrauma - delta * 2.0);
    const shake = this.cameraTrauma * this.cameraTrauma;
    const shakeX = shake > 0.001 ? (Math.random() - 0.5) * shake * 0.55 : 0;
    const shakeY = shake > 0.001 ? (Math.random() - 0.5) * shake * 0.55 : 0;
    const shakeZ = shake > 0.001 ? (Math.random() - 0.5) * shake * 0.55 : 0;

    // Camera offset behind target based on camYaw and camPitch
    const cosPitch = Math.cos(this.camPitch);
    const offsetX = Math.sin(this.camYaw) * cosPitch * followDist;
    const offsetZ = Math.cos(this.camYaw) * cosPitch * followDist;
    const offsetY = Math.sin(this.camPitch) * followDist + followHeight;

    const candCamX = targetPos.x + offsetX + shakeX;
    const candCamZ = targetPos.z + offsetZ + shakeZ;
    const camGroundY = getTerrainElevation(candCamX, candCamZ);
    const minCamY = this.isCurrentlySwimming
      ? camGroundY + 0.55
      : Math.max(0.6, camGroundY + 0.55);

    this.desiredCamPos.set(
      candCamX,
      Math.max(minCamY, targetPos.y + offsetY + shakeY),
      candCamZ
    );

    // Silky damped chase camera position + damped look-target (eliminates vehicle hill/step micro-stutter!)
    const followTightness = this.inVehicle ? 13.5 : 9.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, followTightness, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, followTightness, delta);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, followTightness, delta);

    this.lookTarget.set(
      targetPos.x,
      targetPos.y + (isHelo ? 1.2 : (isBoat ? 1.6 : (this.inVehicle ? 1.05 : (this.isCurrentlySwimming ? 1.05 : 1.35)))),
      targetPos.z
    );
    if (!this.hasInitLookTarget || this.smoothLookTarget.distanceToSquared(this.lookTarget) > 400) {
      this.smoothLookTarget.copy(this.lookTarget);
      this.hasInitLookTarget = true;
    } else {
      const lookTightness = this.inVehicle ? 20.0 : 16.0;
      this.smoothLookTarget.x = THREE.MathUtils.damp(this.smoothLookTarget.x, this.lookTarget.x, lookTightness, delta);
      this.smoothLookTarget.y = THREE.MathUtils.damp(this.smoothLookTarget.y, this.lookTarget.y, lookTightness, delta);
      this.smoothLookTarget.z = THREE.MathUtils.damp(this.smoothLookTarget.z, this.lookTarget.z, lookTightness, delta);
    }
    this.camera.lookAt(this.smoothLookTarget);
  }

  // --- GTA Zone & Interior Room Detection ---
  private updateZoneName() {
    const x = this.playerPosition.x;
    const y = this.playerPosition.y;
    const z = this.playerPosition.z;

    if (this.inVehicle && this.activeVehicle?.type === 'boat') {
      this.stats.onRaceTrack = false;
      this.stats.zoneName = 'Pacific Ocean - Open Marine Waters';
      return;
    }

    if (getDistanceOutsideCoast(x, z) > 0) {
      this.stats.onRaceTrack = false;
      if (Math.hypot(x - (SHARU_ISLAND.x + SHARU_ISLAND.radius + 14), z - SHARU_ISLAND.z) < 42) {
        this.stats.zoneName = 'Sharu\'s Mega-Ship Harbor & Marina';
        return;
      }
      if (Math.hypot(x - (SAPU_ISLAND.x + SAPU_ISLAND.radius + 12), z - SAPU_ISLAND.z) < 34) {
        this.stats.zoneName = 'Sapu\'s Coastal Yacht Pier';
        return;
      }
      this.stats.zoneName = 'Endless Pacific Ocean';
      return;
    }

    // Sharu's Sovereign Empire Island (World's #1 Richest — $480B)
    if (Math.hypot(x - SHARU_ISLAND.x, z - SHARU_ISLAND.z) <= SHARU_ISLAND.radius + 4) {
      this.stats.onRaceTrack = false;
      if (x >= -293 && x <= -255 && z >= -137 && z <= -103) {
        if (y >= 8.5) {
          this.stats.zoneName = 'Sharu\'s Gold Palace - Royal Sky Balcony';
        } else if (z <= -127) {
          this.stats.zoneName = 'Sharu\'s Gold Palace - $480B Gold Treasury';
        } else if (z >= -113) {
          this.stats.zoneName = 'Sharu\'s Gold Palace - Imperial Suite & Banquet';
        } else {
          this.stats.zoneName = 'Sharu\'s Gold Palace - Sovereign Grand Hall';
        }
      } else if (x >= -260 && x <= -224 && z >= -162 && z <= -146) {
        this.stats.zoneName = 'Sharu\'s $480B Hypercar Mega-Garage';
      } else if (x >= -297 && x <= -279 && z >= -97 && z <= -79) {
        this.stats.zoneName = 'Sharu\'s Sovereign Helipad';
      } else if (x >= -206) {
        this.stats.zoneName = 'Sharu\'s Mega-Ship Harbor';
      } else {
        this.stats.zoneName = 'Sharu\'s Sovereign Island ($480B)';
      }
      return;
    }

    // Sapu's Royal Estate Island (Billionaire Mogul — $95B)
    if (Math.hypot(x - SAPU_ISLAND.x, z - SAPU_ISLAND.z) <= SAPU_ISLAND.radius + 4) {
      this.stats.onRaceTrack = false;
      if (x >= -270 && x <= -242 && z >= 112 && z <= 138) {
        if (y >= 7.8) {
          this.stats.zoneName = 'Sapu\'s Royal Palace - Ocean Balcony';
        } else if (z <= 119.5) {
          this.stats.zoneName = 'Sapu\'s Royal Palace - $95B Vault';
        } else if (z >= 130.5) {
          this.stats.zoneName = 'Sapu\'s Royal Palace - Banquet & Suite';
        } else {
          this.stats.zoneName = 'Sapu\'s Royal Palace - Grand Sapphire Hall';
        }
      } else if (x >= -247 && x <= -221 && z >= 94 && z <= 107) {
        this.stats.zoneName = 'Sapu\'s Luxury Motors Garage';
      } else if (x >= -207) {
        this.stats.zoneName = 'Sapu\'s Coastal Yacht Pier';
      } else {
        this.stats.zoneName = 'Sapu\'s Royal Island ($95B)';
      }
      return;
    }

    // Extended Eastern Parkland & 100+ KM Grand Racing Circuit Telemetry
    if (x > 160) {
      if (this.raceTrack) {
        const info = this.raceTrack.getNearestTrackInfo(x, z);
        this.stats.onRaceTrack = info.onTrack;
        this.stats.trackKmMark = info.kmMark;
        this.stats.trackTotalKm = this.raceTrack.totalLengthKm;
        if (info.onTrack) {
          this.stats.zoneName = `${this.raceTrack.totalLengthKm.toFixed(0)}KM Grand Racing Circuit · KM ${info.kmMark.toFixed(1)}`;
          return;
        }
      }
      this.stats.onRaceTrack = false;
      this.stats.zoneName = 'Eastern Grand Parkland Valley';
      return;
    }
    this.stats.onRaceTrack = false;

    // Inside any Downtown Enterable Infrastructure Building
    for (let i = 0; i < INFRASTRUCTURE_BUILDING_THEMES.length; i++) {
      const b = INFRASTRUCTURE_BUILDING_THEMES[i];
      if (x >= b.bx - 9.0 && x <= b.bx + 9.0 && z >= b.bz - 9.0 && z <= b.bz + 9.0) {
        if (y >= 3.8) {
          if (x >= b.bx + 1.5 && z <= b.bz - 1.5) {
            this.stats.zoneName = `${b.buildingName} - ${b.executiveRoomName}`;
          } else if (x < b.bx + 1.5 && z <= b.bz - 1.5) {
            this.stats.zoneName = `${b.buildingName} - Operations & CCTV Suite`;
          } else {
            this.stats.zoneName = `${b.buildingName} - Mezzanine Overlook`;
          }
        } else if (z <= b.bz - 0.8 && z >= b.bz - 7.6 && x >= b.bx - 1.5 && x <= b.bx + 1.5) {
          this.stats.zoneName = `${b.buildingName} - Central Stairwell`;
        } else if (x < b.bx - 1.5) {
          this.stats.zoneName = `${b.buildingName} - ${b.infrastructureRoomName}`;
        } else {
          this.stats.zoneName = `${b.buildingName} - Grand Reception Lobby`;
        }
        return;
      }
    }

    // Inside Universal Safehouse Estate & Motor Court
    if (x >= 2 && x <= 34 && z >= 54 && z <= 74) {
      this.stats.zoneName = 'Universal Safehouse Motor Court';
      return;
    }
    if (x >= 8 && x <= 32 && z >= 76 && z <= 98) {
      if (x >= 22 && z >= 88) {
        this.stats.zoneName = 'Safehouse Infinity Pool & Ocean Deck';
      } else {
        this.stats.zoneName = 'Universal Safehouse Oceanfront Villa';
      }
      return;
    }

    // New Landmark Districts: Wano Coastal Dojo Sanctuary & Mount Chiliad Tactical Airbase
    if (Math.hypot(x - 82, z - 122) < 34) {
      this.stats.zoneName = 'Wano Coastal Dojo & Torii Sanctuary';
      return;
    }
    if (Math.hypot(x - 118, z + 136) < 38) {
      this.stats.zoneName = 'Mount Chiliad Tactical Airbase & ATV Park';
      return;
    }

    if (x < -60) {
      this.stats.zoneName = 'Pacific Marina & Beach Pier';
    } else if (x > 40 && z < 20) {
      this.stats.zoneName = 'Mount Ridge Peak & Overlook';
    } else if (z > 50 && x > -10) {
      this.stats.zoneName = 'Universal Safehouse Hill';
    } else if (z < -40) {
      this.stats.zoneName = 'Downtown Financial District';
    } else {
      this.stats.zoneName = 'Vinewood Coastal Boulevard';
    }
  }

  // Teleport player (used by GTA Pause Map fast travel)
  public teleport(x: number, z: number) {
    const target = new THREE.Vector3(x, 0, z);
    this.enforceCoastalBarrier(target);
    const y = this.sampleGroundHeight(target.x, target.z);
    this.playerPosition.set(target.x, y + 0.25, target.z);
    if (this.inVehicle && this.activeVehicle) {
      this.activeVehicle.position.set(target.x, y + 0.25, target.z);
      this.activeVehicle.group.position.copy(this.activeVehicle.position);
      this.activeVehicle.speed = 0;
    }
    this.characterGroup.position.copy(this.playerPosition);
  }

  /**
   * Captures normalized movement input + bitfield flags for 30 Hz -> 20 Hz multiplayer sync.
   */
  public getNetworkInputState(): { moveX: number; moveZ: number; yaw: number; flags: number } {
    let moveX = this.virtualJoyX;
    let moveZ = this.virtualJoyY;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) moveZ += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) moveZ -= 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) moveX -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) moveX += 1;

    moveX = THREE.MathUtils.clamp(moveX, -1, 1);
    moveZ = THREE.MathUtils.clamp(moveZ, -1, 1);

    let flags = 0;
    if (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.virtualSprint) {
      flags |= InputFlag.SPRINT | InputFlag.DESCEND;
    }
    if (this.keys['Space']) {
      flags |= InputFlag.JUMP | InputFlag.DRIFT | InputFlag.ASCEND;
    }
    if (this.keys['KeyC'] || this.keys['KeyQ']) flags |= InputFlag.DIVE;
    if (this.keys['KeyE']) flags |= InputFlag.INTERACT_DOOR;
    if (this.keys['KeyF']) flags |= InputFlag.TOGGLE_VEHICLE;
    if (this.isGuarding) flags |= InputFlag.GUARD;

    // Camera-relative heading angle matching shared physicsStep convention
    const yaw = this.inVehicle && this.activeVehicle ? this.activeVehicle.heading : this.camYaw + Math.PI;
    return { moveX, moveZ, yaw, flags };
  }

  /**
   * Aligns local player position cleanly to the authoritative server spawn slot on room join.
   */
  public syncInitialSpawn(x: number, y: number, z: number, yaw: number) {
    this.clearAttachmentsLocal();
    this.health.reset();
    this.stats.health = this.health.currentHealth;
    this.stats.maxHealth = this.health.maxHealth;
    this.stats.isActive = true;
    this.reconcilePendingOffset.set(0, 0, 0);
    const groundY = this.sampleGroundHeight(x, z);
    const safeY = Math.max(groundY, y);
    this.playerPosition.set(x, safeY, z);
    this.playerHeading = yaw;
    this.currentSpeed = 0;
    this.playerVelocity.set(0, 0, 0);
    this.characterGroup.position.copy(this.playerPosition);
    this.characterGroup.rotation.y = this.playerHeading;
    this.snapCameraBehindTarget();
  }

  /**
   * Applies authoritative server health, active state, vehicle seat, and furniture state
   * for the local player in ONLINE mode.
   */
  public syncAuthoritativePlayerState(
    sync: {
      health: number;
      maxHealth: number;
      healthVersion: number;
      isActive: boolean;
      inVehicleId: string;
      seatIndex: number;
      seatRole: string;
      interactObjectId: string;
      interactSlot: number;
      x: number;
      y: number;
      z: number;
      yaw: number;
    },
    vehicles: DriveableVehicle[]
  ) {
    const hRes = this.health.applyAuthoritativeState(
      sync.health,
      sync.maxHealth,
      sync.isActive,
      sync.healthVersion,
      Date.now()
    );
    this.stats.health = this.health.currentHealth;
    this.stats.maxHealth = this.health.maxHealth;
    this.stats.isActive = this.health.isActive;

    if (hRes.becameInactive) {
      this.handleBecameInactive();
      return;
    }
    if (hRes.becameActive) {
      this.respawnLocalPlayer(sync.x, sync.y, sync.z, sync.yaw);
      return;
    }

    // Reconcile server-confirmed vehicle attachment while respecting in-flight seat requests
    const nowMs = performance.now();
    if (this.pendingSeatGuard && nowMs >= this.pendingSeatGuard.untilMs) {
      this.pendingSeatGuard = null;
    }

    if (sync.inVehicleId && sync.seatIndex >= 0) {
      if (!this.pendingSeatGuard || this.pendingSeatGuard.expectedInVehicle) {
        const target = vehicles.find((v) => v.id === sync.inVehicleId);
        const role: 'driver' | 'passenger' = sync.seatRole === 'driver' ? 'driver' : 'passenger';
        if (target && (!this.inVehicle || this.activeVehicle?.id !== target.id || this.vehicleSeatIndex !== sync.seatIndex || this.vehicleSeatRole !== role)) {
          this.applyLocalVehicleMount(target, sync.seatIndex, role);
        }
      }
    } else if (!sync.inVehicleId && this.inVehicle) {
      if (!this.pendingSeatGuard || !this.pendingSeatGuard.expectedInVehicle) {
        this.exitVehicle(false);
      }
    }

    // Reconcile server-confirmed bench/chair/bed attachment
    if (sync.interactObjectId && sync.interactSlot >= 0) {
      if (!this.activeInteractable || this.activeInteractable.objectId !== sync.interactObjectId || this.activeInteractable.slotIndex !== sync.interactSlot) {
        const def = this.getInteractableDef?.(sync.interactObjectId);
        if (def) this.applyInteractableEnter(def, sync.interactSlot);
      }
    } else if (!sync.interactObjectId && this.activeInteractable) {
      this.exitInteractable(false);
    }
  }

  /**
   * Smoothly blends minor on-foot server reconciliation corrections.
   * Deliberately skips vehicles and interactables because local drivers own their vehicle
   * simulation via validated VEHICLE_SNAPSHOTs and passengers inherit synchronized vehicle transforms.
   */
  public applyServerReconciliation(
    x: number,
    y: number,
    z: number,
    dx: number,
    _dy: number,
    dz: number,
    yaw: number,
    snap: boolean
  ) {
    if (this.inVehicle || this.activeInteractable || !this.health.isActive) {
      this.reconcilePendingOffset.set(0, 0, 0);
      return;
    }

    if (snap) {
      this.reconcilePendingOffset.set(0, 0, 0);
      const groundY = this.sampleGroundHeight(x, z);
      this.playerPosition.set(x, Math.max(groundY, y), z);
      this.playerHeading = yaw;
      this.characterGroup.position.copy(this.playerPosition);
    } else {
      this.reconcilePendingOffset.set(
        THREE.MathUtils.clamp(dx * 0.5, -3.5, 3.5),
        0,
        THREE.MathUtils.clamp(dz * 0.5, -3.5, 3.5)
      );
    }
  }
}
