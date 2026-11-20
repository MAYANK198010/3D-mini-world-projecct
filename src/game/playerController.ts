/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { PlayerStats } from '../types';
import { DriveableVehicle, InteractiveDoor, WalkableSurface, INFRASTRUCTURE_BUILDING_THEMES, getTerrainElevation, getWaveHeight } from './worldGenerator';
import { gameAudio } from '../audio/soundEngine';
import { ParticleSystem } from './particles';

export class PlayerController {
  public characterGroup: THREE.Group;
  public camera: THREE.PerspectiveCamera;
  public playerPosition: THREE.Vector3 = new THREE.Vector3(14, 3.25, 60); // Starts outside on Safehouse Motor Court
  public playerVelocity: THREE.Vector3 = new THREE.Vector3();
  public playerHeading: number = Math.PI; // Pointing forward down the driveway towards BMW M5 & Kawasaki Ninja
  private currentSpeed: number = 0; // True forward momentum locked to facing direction

  // High-Fidelity Character Rig Parts
  private chestGroup: THREE.Group;
  private headGroup: THREE.Group;
  private leftArmGroup: THREE.Group;
  private rightArmGroup: THREE.Group;
  private leftForearm: THREE.Mesh;
  private rightForearm: THREE.Mesh;
  private leftLegGroup: THREE.Group;
  private rightLegGroup: THREE.Group;
  private leftCalf: THREE.Mesh;
  private rightCalf: THREE.Mesh;

  // Animation values
  private walkCycle: number = 0;
  private idleTime: number = 0;
  private bankAngle: number = 0;

  // State
  public isSprinting: boolean = false;
  public isJumping: boolean = false;
  public inVehicle: boolean = false;
  public activeVehicle: DriveableVehicle | null = null;
  public stats: PlayerStats = {
    health: 100,
    armor: 100,
    cash: 1250000,
    wantedLevel: 0,
    zoneName: 'Universal Safehouse',
    speedKmh: 0,
    inVehicle: false,
    vehicleType: 'none',
    gear: '1',
    rpm: 900,
    clockTime: '12:00',
    isDrifting: false
  };

  // Realism Physics & Dynamics Systems
  public particleSystem?: ParticleSystem;
  private currentMoveVel: THREE.Vector2 = new THREE.Vector2(0, 0); // Smooth horizontal momentum
  private landingImpact: number = 0; // Landing crouch shock absorption
  private cameraTrauma: number = 0; // Impact camera vibration
  private footstepTimer: number = 0;
  private prevVehicleSpeed: number = 0;
  private clockMinutes: number = 720; // 12:00 PM start

  // Input states
  private keys: Record<string, boolean> = {};
  public mouseDeltaX: number = 0;
  public mouseDeltaY: number = 0;
  private camYaw: number = 0;
  private camPitch: number = 0.25;

  // Collision & Walkable Surfaces
  private colliders: THREE.Box3[] = [];
  private walkableSurfaces: WalkableSurface[] = [];
  private playerRadius: number = 0.55;

  constructor(camera: THREE.PerspectiveCamera, colliders: THREE.Box3[], walkableSurfaces: WalkableSurface[] = []) {
    this.camera = camera;
    this.colliders = colliders;
    this.walkableSurfaces = walkableSurfaces;

    // 1. Build High-Fidelity 3D Game Character Model
    this.characterGroup = new THREE.Group();
    this.characterGroup.name = 'GTA_Hero_Character';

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

    // (C) Articulated Arms, Deltoid Muscle Caps, Tactical Smartwatch & Knuckle Assault Gloves
    const armUpperGeo = new THREE.CylinderGeometry(0.10, 0.09, 0.42, 10);
    const armLowerGeo = new THREE.CylinderGeometry(0.09, 0.08, 0.40, 10);
    const handGeo = new THREE.BoxGeometry(0.11, 0.13, 0.09);

    // Left Arm Hierarchy
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(-0.50, 0.70, 0);

    // Deltoid shoulder cap (compression sleeve)
    const leftUpper = new THREE.Mesh(armUpperGeo, shirtMat);
    leftUpper.position.y = -0.21;
    this.leftArmGroup.add(leftUpper);

    this.leftForearm = new THREE.Mesh(armLowerGeo, skinMat);
    this.leftForearm.position.y = -0.42;
    this.leftArmGroup.add(this.leftForearm);

    // Tactical GPS Smartwatch / Comms Bracer on Left Forearm
    const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 12), headsetMat);
    watchBand.position.y = -0.52;
    this.leftArmGroup.add(watchBand);

    const watchScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    watchScreen.position.set(0, -0.52, 0.10);
    this.leftArmGroup.add(watchScreen);

    // Fingerless Assault Combat Glove
    const leftHand = new THREE.Mesh(handGeo, gloveMat);
    leftHand.position.y = -0.66;
    this.leftArmGroup.add(leftHand);

    // Titanium Knuckle Plates
    const leftKnuckles = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.03), knuckleMat);
    leftKnuckles.position.set(0, -0.66, 0.05);
    this.leftArmGroup.add(leftKnuckles);

    this.chestGroup.add(this.leftArmGroup);

    // Right Arm Hierarchy
    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(0.50, 0.70, 0);

    const rightUpper = new THREE.Mesh(armUpperGeo, shirtMat);
    rightUpper.position.y = -0.21;
    this.rightArmGroup.add(rightUpper);

    this.rightForearm = new THREE.Mesh(armLowerGeo, skinMat);
    this.rightForearm.position.y = -0.42;
    this.rightArmGroup.add(this.rightForearm);

    const rightHand = new THREE.Mesh(handGeo, gloveMat);
    rightHand.position.y = -0.66;
    this.rightArmGroup.add(rightHand);

    const rightKnuckles = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.04, 0.03), knuckleMat);
    rightKnuckles.position.set(0, -0.66, 0.05);
    this.rightArmGroup.add(rightKnuckles);

    this.chestGroup.add(this.rightArmGroup);
    this.characterGroup.add(this.chestGroup);

    // (D) Articulated Legs, Tactical Cargo Pants, Drop-Leg Pistol Holster & Combat Assault Boots
    const legThighGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.50, 10);
    const legCalfGeo = new THREE.CylinderGeometry(0.13, 0.11, 0.48, 10);
    const bootFootGeo = new THREE.BoxGeometry(0.22, 0.16, 0.38);
    const bootLugSoleGeo = new THREE.BoxGeometry(0.24, 0.06, 0.40);

    // Left Leg Hierarchy
    this.leftLegGroup = new THREE.Group();
    this.leftLegGroup.position.set(-0.25, 0.95, 0);

    const leftThigh = new THREE.Mesh(legThighGeo, cargoPantsMat);
    leftThigh.position.y = -0.25;
    this.leftLegGroup.add(leftThigh);

    // Cargo Pocket Left
    const leftPocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.14), cargoPantsMat);
    leftPocket.position.set(-0.16, -0.22, 0);
    this.leftLegGroup.add(leftPocket);

    this.leftCalf = new THREE.Mesh(legCalfGeo, cargoPantsMat);
    this.leftCalf.position.y = -0.65;
    this.leftLegGroup.add(this.leftCalf);

    // Tactical Polymer Knee Guard Pad (Left)
    const leftKnee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), kneePadMat);
    leftKnee.position.set(0, -0.48, 0.12);
    this.leftLegGroup.add(leftKnee);

    // Heavy Commando Assault Combat Boot (Left)
    const leftBoot = new THREE.Mesh(bootFootGeo, bootLeatherMat);
    leftBoot.position.set(0, -0.92, 0.06);
    this.leftLegGroup.add(leftBoot);

    const leftLugSole = new THREE.Mesh(bootLugSoleGeo, bootSoleMat);
    leftLugSole.position.set(0, -1.01, 0.06);
    this.leftLegGroup.add(leftLugSole);

    this.characterGroup.add(this.leftLegGroup);

    // Right Leg Hierarchy
    this.rightLegGroup = new THREE.Group();
    this.rightLegGroup.position.set(0.25, 0.95, 0);

    const rightThigh = new THREE.Mesh(legThighGeo, cargoPantsMat);
    rightThigh.position.y = -0.25;
    this.rightLegGroup.add(rightThigh);

    // Spec-Ops Drop-Leg Tactical Holster with Sidearm Pistol (Right Thigh)
    const holster = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.26, 0.16), holsterMat);
    holster.position.set(0.17, -0.24, 0);
    this.rightLegGroup.add(holster);

    // Gold/Titanium Pistol Grip in Holster
    const pistolGrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.10, 0.08), goldPistolMat);
    pistolGrip.position.set(0.17, -0.09, -0.02);
    pistolGrip.rotation.x = -0.3;
    this.rightLegGroup.add(pistolGrip);

    this.rightCalf = new THREE.Mesh(legCalfGeo, cargoPantsMat);
    this.rightCalf.position.y = -0.65;
    this.rightLegGroup.add(this.rightCalf);

    // Tactical Polymer Knee Guard Pad (Right)
    const rightKnee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), kneePadMat);
    rightKnee.position.set(0, -0.48, 0.12);
    this.rightLegGroup.add(rightKnee);

    // Heavy Commando Assault Combat Boot (Right)
    const rightBoot = new THREE.Mesh(bootFootGeo, bootLeatherMat);
    rightBoot.position.set(0, -0.92, 0.06);
    this.rightLegGroup.add(rightBoot);

    const rightLugSole = new THREE.Mesh(bootLugSoleGeo, bootSoleMat);
    rightLugSole.position.set(0, -1.01, 0.06);
    this.rightLegGroup.add(rightLugSole);

    this.characterGroup.add(this.rightLegGroup);

    this.characterGroup.add(this.rightLegGroup);

    this.characterGroup.position.copy(this.playerPosition);

    // 2. Setup Keyboard & Mouse Listeners
    this.setupInputs();
  }

  private setupInputs() {
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;

      // Enter / Exit Vehicle (F or Enter)
      if (e.code === 'KeyF' || e.code === 'Enter') {
        this.toggleVehicleEnterExit();
      }

      // Interact with nearby Door (E)
      if (e.code === 'KeyE') {
        this.interactWithNearbyDoor();
      }

      // Car Horn (H)
      if (e.code === 'KeyH' && this.inVehicle) {
        gameAudio.playHorn();
      }

      // Radio Station Switch (R)
      if (e.code === 'KeyR' && this.inVehicle) {
        gameAudio.switchRadioStation('Next');
      }

      // Jump (Space when on foot)
      if (e.code === 'Space' && !this.inVehicle && !this.isJumping) {
        this.isJumping = true;
        this.playerVelocity.y = 7.5;
        gameAudio.playJumpSound();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    // Smooth mouse drag look, pointer lock, and touch look
    let isDragging = false;
    let prevMouseX = 0;
    let prevMouseY = 0;

    window.addEventListener('mousedown', (e) => {
      isDragging = true;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement) {
        this.camYaw -= e.movementX * 0.0035;
        this.camPitch = Math.max(-0.25, Math.min(1.15, this.camPitch + e.movementY * 0.0035));
      } else if (isDragging || e.buttons > 0) {
        const dx = e.movementX || (e.clientX - prevMouseX);
        const dy = e.movementY || (e.clientY - prevMouseY);
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
        this.camYaw -= dx * 0.004;
        this.camPitch = Math.max(-0.25, Math.min(1.15, this.camPitch + dy * 0.004));
      }
    });

    // Touch swipe look controls for mobile / touch devices
    let touchStartX = 0;
    let touchStartY = 0;
    window.addEventListener('touchstart', (e) => {
      if (e.touches.length > 0) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (e.touches.length > 0) {
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        this.camYaw -= dx * 0.005;
        this.camPitch = Math.max(-0.25, Math.min(1.15, this.camPitch + dy * 0.005));
      }
    }, { passive: true });
  }

  private activeDoors: InteractiveDoor[] = [];
  private nearestDoor: InteractiveDoor | null = null;

  public update(delta: number, vehicles: DriveableVehicle[], doors: InteractiveDoor[] = []) {
    this.isSprinting = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight']);
    this.activeDoors = doors;

    // Advance 24-hour Los Santos world clock (1 game hour = 20 real seconds)
    this.clockMinutes = (this.clockMinutes + delta * 3.0) % 1440;
    const hrs = Math.floor(this.clockMinutes / 60);
    const mins = Math.floor(this.clockMinutes % 60);
    this.stats.clockTime = `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;

    if (this.inVehicle && this.activeVehicle) {
      this.updateVehicleDriving(delta);
      this.stats.nearDoorPrompt = null;
    } else {
      this.updateOnFootMovement(delta, vehicles);
      this.checkDoorProximity(doors);
    }

    // Animate all doors smoothly towards their target progress
    this.animateDoors(delta, doors);

    // Update Zone Name & Speed
    this.updateZoneName();

    // Update Third-Person GTA Camera with dynamic FOV and trauma shake
    this.updateCamera(delta);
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

      // Fast, responsive sprint speeds (Sprint ~50 km/h, Jog ~24 km/h)
      const baseSpeed = this.isSprinting ? 14.0 : 6.6;
      const targetSpeed = baseSpeed * slopeFactor;
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 35.0, delta);
    } else {
      // Immediate crisp deceleration when keys are released (zero ice-skating)
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 30.0, delta);
      if (this.currentSpeed < 0.08) this.currentSpeed = 0;
    }

    if (this.currentSpeed > 0.08) {
      // MOVEMENT DIRECTION IS 100% MATHEMATICALLY LOCKED TO FACING DIRECTION!
      // The character ALWAYS moves exactly where their body, chest, and face point
      const moveVx = Math.sin(this.playerHeading) * this.currentSpeed;
      const moveVz = Math.cos(this.playerHeading) * this.currentSpeed;

      // Candidate new position
      const newX = this.playerPosition.x + moveVx * delta;
      const newZ = this.playerPosition.z + moveVz * delta;

      // SOLID SLIDING COLLISION RESOLUTION
      const resolved = this.resolveSolidCollision(newX, newZ, this.playerPosition.x, this.playerPosition.z, this.playerRadius);
      this.playerPosition.x = resolved.x;
      this.playerPosition.z = resolved.z;

      if (resolved.collided) {
        this.currentSpeed *= 0.5;
      }

      // Natural limb swing with articulated knee flex
      const animRate = this.isSprinting ? 18.0 : 10.0;
      this.walkCycle += delta * animRate;
      const swing = Math.sin(this.walkCycle) * (this.isSprinting ? 0.95 : 0.52);

      this.leftLegGroup.rotation.x = swing;
      this.rightLegGroup.rotation.x = -swing;
      this.leftCalf.rotation.x = Math.max(0, -swing * 0.95);
      this.rightCalf.rotation.x = Math.max(0, swing * 0.95);

      this.leftArmGroup.rotation.x = -swing * 0.85;
      this.rightArmGroup.rotation.x = swing * 0.85;

      // Forward sprint lean (Free Fire athletic running posture)
      this.chestGroup.rotation.x = THREE.MathUtils.damp(
        this.chestGroup.rotation.x,
        this.isSprinting ? 0.20 : 0.06,
        14.0,
        delta
      );

      // Head bob & stride bounce
      this.headGroup.position.y = 0.85 + Math.abs(Math.sin(this.walkCycle * 2)) * (this.isSprinting ? 0.06 : 0.03);

      // Footstep audio and dust particles
      this.footstepTimer += delta * (this.isSprinting ? 4.5 : 2.6);
      if (this.footstepTimer >= 1.0) {
        this.footstepTimer = 0;
        gameAudio.playFootstep(this.isSprinting);
        if (this.isSprinting && this.particleSystem) {
          this.particleSystem.emitFootstepDust(this.playerPosition.x, this.playerPosition.y, this.playerPosition.z);
        }
      }

      this.stats.speedKmh = Math.round(this.currentSpeed * 3.6);
    } else {
      // Idle Breathing & Resting Rig
      this.idleTime += delta * 2.2;
      const breath = Math.sin(this.idleTime) * 0.02;
      this.chestGroup.scale.set(1.0 + breath * 0.5, 1.0 + breath, 1.0 + breath * 0.5);

      this.characterGroup.rotation.z = THREE.MathUtils.damp(this.characterGroup.rotation.z, 0, 14, delta);
      this.chestGroup.rotation.x = THREE.MathUtils.damp(this.chestGroup.rotation.x, 0, 14, delta);
      this.leftLegGroup.rotation.x = THREE.MathUtils.damp(this.leftLegGroup.rotation.x, 0, 14, delta);
      this.rightLegGroup.rotation.x = THREE.MathUtils.damp(this.rightLegGroup.rotation.x, 0, 14, delta);
      this.leftCalf.rotation.x = THREE.MathUtils.damp(this.leftCalf.rotation.x, 0, 14, delta);
      this.rightCalf.rotation.x = THREE.MathUtils.damp(this.rightCalf.rotation.x, 0, 14, delta);
      this.leftArmGroup.rotation.x = THREE.MathUtils.damp(this.leftArmGroup.rotation.x, 0.08, 14, delta);
      this.rightArmGroup.rotation.x = THREE.MathUtils.damp(this.rightArmGroup.rotation.x, -0.08, 14, delta);

      this.stats.speedKmh = 0;
    }

    // Step-Up & Stair Smoothing or Gravity
    const sampleY = this.sampleGroundHeight(this.playerPosition.x, this.playerPosition.z);
    const timeSec = performance.now() * 0.001;
    const waveY = getWaveHeight(this.playerPosition.x, this.playerPosition.z, timeSec);
    // If player enters deep ocean water without a pier or deck surface, tread water / swim
    const isSwimming = sampleY < -0.4;
    const groundY = isSwimming ? (waveY - 0.75) : sampleY;

    if (this.isJumping && !isSwimming) {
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
      if (Math.abs(heightDiff) < (isSwimming ? 1.5 : 0.75)) {
        this.playerPosition.y = THREE.MathUtils.damp(this.playerPosition.y, groundY, isSwimming ? 8.0 : 22.0, delta);
      } else if (heightDiff < -0.75 && !isSwimming) {
        this.isJumping = true;
        this.playerVelocity.y = 0;
      } else {
        this.playerPosition.y = groundY;
      }
    }

    // Landing Compression Recovery
    if (this.landingImpact > 0.01) {
      this.landingImpact = THREE.MathUtils.damp(this.landingImpact, 0, 12.0, delta);
      this.chestGroup.position.y = 1.0 - this.landingImpact * 0.22;
      this.leftLegGroup.position.y = -this.landingImpact * 0.12;
      this.rightLegGroup.position.y = -this.landingImpact * 0.12;
    } else {
      this.chestGroup.position.y = 1.0;
      this.leftLegGroup.position.y = 0;
      this.rightLegGroup.position.y = 0;
    }

    // Swimming posture and arm stroke when swimming in the ocean
    if (isSwimming && this.currentSpeed > 0.1) {
      this.chestGroup.rotation.x = 0.85;
      const stroke = Math.sin(this.walkCycle * 0.8) * 0.8;
      this.leftArmGroup.rotation.x = stroke;
      this.rightArmGroup.rotation.x = -stroke;
    }

    // World Boundary Clamping (Extends across vast 3D ocean in all 360 degrees)
    this.playerPosition.x = Math.max(-2000, Math.min(2000, this.playerPosition.x));
    this.playerPosition.z = Math.max(-2000, Math.min(2000, this.playerPosition.z));

    this.characterGroup.position.copy(this.playerPosition);

    // Check nearby vehicle interaction proximity prompt
    this.checkForNearbyVehicle(vehicles);
  }

  // --- Helicopter Flight Mechanics with Collective Lift, Cyclic Pitch/Roll, Rotor Spool & Ground Cushion ---
  private updateHelicopterFlight(v: DriveableVehicle, delta: number) {
    this.characterGroup.visible = true;

    // Pilot seated in cockpit left/front seat
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const pilotX = v.position.x - sinH * 0.45 - cosH * 0.45;
    const pilotZ = v.position.z - cosH * 0.45 + sinH * 0.45;
    this.characterGroup.position.set(pilotX, v.position.y + 0.55, pilotZ);
    this.characterGroup.rotation.y = v.heading;
    this.characterGroup.rotation.z = v.bodyGroup.rotation.z;
    this.characterGroup.rotation.x = v.bodyGroup.rotation.x;

    // Pilot seated pose gripping flight controls
    this.chestGroup.rotation.x = 0.12;
    this.headGroup.rotation.x = 0;
    this.leftArmGroup.rotation.x = 0.65;
    this.leftArmGroup.rotation.z = -0.15;
    this.leftForearm.rotation.x = 0.45; // Left hand on collective stick
    this.rightArmGroup.rotation.x = 0.55;
    this.rightArmGroup.rotation.z = 0.15;
    this.rightForearm.rotation.x = 0.45; // Right hand on cyclic stick
    this.leftLegGroup.rotation.x = 1.15;
    this.rightLegGroup.rotation.x = 1.15;
    this.leftCalf.rotation.x = -1.25;
    this.rightCalf.rotation.x = -1.25;

    // 1. Turbine Spool-Up & Rotor Physics
    v.targetRpm = 450; // Operational 450 RPM
    v.rotorRpm = THREE.MathUtils.damp(v.rotorRpm ?? 0, v.targetRpm, 1.8, delta);
    const rpmRatio = (v.rotorRpm ?? 0) / 450;

    v.rotorAngle = (v.rotorAngle ?? 0) + ((v.rotorRpm ?? 0) * (Math.PI * 2 / 60)) * delta;
    if (v.mainRotor) v.mainRotor.rotation.y = v.rotorAngle;
    if (v.tailRotor) v.tailRotor.rotation.z = v.rotorAngle * 4.5; // Tail rotor spins 4.5x faster

    // 2. Flight Inputs
    const collectiveUp = this.keys['Space'] ? 1 : 0;
    const collectiveDown = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.keys['KeyC']) ? 1 : 0;
    const pitchForward = (this.keys['KeyW'] || this.keys['ArrowUp']) ? 1 : 0;
    const pitchBack = (this.keys['KeyS'] || this.keys['ArrowDown']) ? 1 : 0;
    const rollLeft = (this.keys['KeyA'] || this.keys['ArrowLeft']) ? 1 : 0;
    const rollRight = (this.keys['KeyD'] || this.keys['ArrowRight']) ? 1 : 0;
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

    // World Boundaries
    v.position.x = Math.max(-1800, Math.min(1800, v.position.x));
    v.position.z = Math.max(-1800, Math.min(1800, v.position.z));
    v.position.y = Math.min(450, v.position.y); // Ceiling: 450m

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
    gameAudio.updateVehicleEngine(speedKmh, true, this.stats.gear, this.stats.rpm, 'helicopter');
  }

  // --- Vehicle Driving with Realistic Suspension, Marine Hydrodynamics & Motorcycle Lean ---
  private updateVehicleDriving(delta: number) {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    if (v.type === 'helicopter') {
      this.updateHelicopterFlight(v, delta);
      return;
    }

    const isBike = v.type === 'bike';
    const isBoat = v.type === 'boat';

    // Character visibility & position
    if (isBike) {
      this.characterGroup.visible = true;
      this.characterGroup.position.set(v.position.x, v.position.y + 0.05, v.position.z);
      this.characterGroup.rotation.y = v.heading;
      this.characterGroup.rotation.z = v.bodyGroup.rotation.z;
      this.characterGroup.rotation.x = v.bodyGroup.rotation.x;

      // Superbike racing tuck posture
      this.chestGroup.rotation.x = 0.55;
      this.headGroup.rotation.x = -0.45;
      this.leftArmGroup.rotation.x = 0.85;
      this.rightArmGroup.rotation.x = 0.85;
      this.leftArmGroup.rotation.z = -0.22;
      this.rightArmGroup.rotation.z = 0.22;
      this.leftForearm.rotation.x = 0.38;
      this.rightForearm.rotation.x = 0.38;
      this.leftLegGroup.rotation.x = 0.85;
      this.rightLegGroup.rotation.x = 0.85;
      this.leftCalf.rotation.x = -1.35;
      this.rightCalf.rotation.x = -1.35;
    } else if (isBoat) {
      // Captain standing at flybridge helm console
      this.characterGroup.visible = true;
      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const helmX = v.position.x - sinH * 0.4;
      const helmZ = v.position.z - cosH * 0.4;
      this.characterGroup.position.set(helmX, v.position.y + 1.85, helmZ);
      this.characterGroup.rotation.y = v.heading;
      this.characterGroup.rotation.z = v.bodyGroup.rotation.z;
      this.characterGroup.rotation.x = v.bodyGroup.rotation.x;

      // Standing captain posture at the helm
      this.chestGroup.rotation.x = 0.04;
      this.headGroup.rotation.x = 0;
      this.leftArmGroup.rotation.x = 0.65;
      this.rightArmGroup.rotation.x = 0.65;
      this.leftArmGroup.rotation.z = -0.15;
      this.rightArmGroup.rotation.z = 0.15;
      this.leftForearm.rotation.x = 0.35;
      this.rightForearm.rotation.x = 0.35;
      this.leftLegGroup.rotation.x = 0.08;
      this.rightLegGroup.rotation.x = -0.08;
      this.leftCalf.rotation.x = 0.04;
      this.rightCalf.rotation.x = 0.04;
    } else {
      this.characterGroup.visible = false;
    }

    const throttle = (this.keys['KeyW'] || this.keys['ArrowUp']) ? 1 : 0;
    const brake = (this.keys['KeyS'] || this.keys['ArrowDown']) ? 1 : 0;
    const steerLeft = (this.keys['KeyA'] || this.keys['ArrowLeft']) ? 1 : 0;
    const steerRight = (this.keys['KeyD'] || this.keys['ArrowRight']) ? 1 : 0;
    const handbrake = this.keys['Space'] ? 1 : 0;

    const speedRatio = Math.min(1.0, Math.abs(v.speed) / v.maxSpeed);
    const speedKmh = Math.round(Math.abs(v.speed) * 3.6);

    // 1. Steering Geometry with Speed-Sensitive Steering Lock
    const maxLock = isBoat ? 0.38 : (isBike ? 0.48 : THREE.MathUtils.lerp(0.58, 0.22, speedRatio));
    const targetSteerAngle = (steerLeft - steerRight) * maxLock;
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle ?? 0, targetSteerAngle, isBoat ? 5.5 : (isBike ? 14.0 : 11.0), delta);

    // Articulate front steering pivots or bike fork
    if (v.frontLeftSteerPivot) v.frontLeftSteerPivot.rotation.y = v.steerAngle;
    if (v.frontRightSteerPivot) v.frontRightSteerPivot.rotation.y = v.steerAngle;
    if (v.forkPivot) v.forkPivot.rotation.y = v.steerAngle * 0.7;

    // 2. Acceleration, Braking and Aerodynamic / Hydrodynamic Drag
    const prevSpeed = v.speed;
    if (throttle) {
      const resistance = 1.0 - Math.pow(speedRatio, 1.8) * (isBoat ? 0.32 : 0.42);
      v.speed = Math.min(v.maxSpeed, v.speed + v.accel * resistance * delta);
    } else if (brake) {
      if (v.speed > 1.0) {
        v.speed = Math.max(0, v.speed - v.accel * (isBoat ? 1.5 : (isBike ? 2.2 : 1.8)) * delta);
      } else {
        v.speed = Math.max(isBoat ? -8 : (isBike ? -8 : -20), v.speed - v.accel * (isBoat ? 0.6 : 0.7) * delta);
      }
    } else {
      v.speed = THREE.MathUtils.damp(v.speed, 0, isBoat ? 0.85 : 1.35, delta);
    }

    // Handbrake / Reverse Thruster
    if (handbrake && Math.abs(v.speed) > 5) {
      v.speed = THREE.MathUtils.damp(v.speed, 0, isBoat ? 3.0 : (isBike ? 5.5 : 3.8), delta);
    }

    // 3. Realistic Lateral Friction Circle, Drift Slip & Tire Smoke
    if (!isBoat) {
      const isDriftingNow = (handbrake && Math.abs(v.speed) > 6) || (Math.abs(v.steerAngle) > 0.22 && speedKmh > 36);
      v.driftSlip = THREE.MathUtils.damp(v.driftSlip ?? 0, isDriftingNow ? 1.0 : 0.0, isDriftingNow ? 8.0 : 3.5, delta);

      if (v.driftSlip > 0.28) {
        this.stats.isDrifting = true;
        gameAudio.playTireSkid();

        // Emit dynamic billowing tire smoke puffs behind rear tires
        if (this.particleSystem) {
          const sinH = Math.sin(v.heading);
          const cosH = Math.cos(v.heading);
          if (isBike) {
            const rearX = v.position.x - sinH * 0.8;
            const rearZ = v.position.z - cosH * 0.8;
            this.particleSystem.emitTireSmoke(rearX, v.position.y + 0.1, rearZ, 1);
          } else {
            const leftRearX = v.position.x - cosH * 1.05 - sinH * 1.3;
            const leftRearZ = v.position.z + sinH * 1.05 - cosH * 1.3;
            const rightRearX = v.position.x + cosH * 1.05 - sinH * 1.3;
            const rightRearZ = v.position.z - sinH * 1.05 - cosH * 1.3;
            this.particleSystem.emitTireSmoke(leftRearX, v.position.y + 0.1, leftRearZ, 1);
            this.particleSystem.emitTireSmoke(rightRearX, v.position.y + 0.1, rightRearZ, 1);
          }
        }
      } else {
        this.stats.isDrifting = false;
      }
    } else {
      this.stats.isDrifting = false;
    }

    // Yaw heading steering with drift oversteer / rudder multiplier
    if (Math.abs(v.speed) > 0.3) {
      const turnMultiplier = v.speed >= 0 ? 1 : -1;
      const turnEffect = isBoat
        ? (speedRatio * 0.75 + 0.35)
        : (1.0 + (v.driftSlip ?? 0) * 0.65) * (speedRatio * 0.6 + 0.4);
      v.heading += v.steerAngle * v.turnSpeed * turnEffect * turnMultiplier * delta;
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
      // Kawasaki Ninja Superbike Cornering Lean (leans INWARD into turns, up to 36 degrees)
      const targetLean = (v.steerAngle / maxLock) * Math.min(1.0, Math.abs(v.speed) / 10.0) * 0.62;
      v.leanAngle = THREE.MathUtils.damp(v.leanAngle ?? 0, targetLean, 12.0, delta);
      v.bodyGroup.rotation.z = v.leanAngle;

      // Wheelie Mechanics (lifts front wheel on launch or sprint key)
      const wheelieTarget = (this.isSprinting && throttle && v.speed < 25) ? 0.42 : (throttle && v.speed < 10 ? 0.22 : 0);
      v.wheelieAngle = THREE.MathUtils.damp(v.wheelieAngle ?? 0, wheelieTarget, 7.0, delta);
      v.bodyGroup.rotation.x = -v.wheelieAngle;
    } else {
      // Car Suspension (Pitch & Centrifugal Outward Roll)
      const pitchTarget = THREE.MathUtils.clamp(-accelCurrent * 0.004, -0.13, 0.09);
      v.suspensionPitch = THREE.MathUtils.damp(v.suspensionPitch ?? 0, pitchTarget, 10.0, delta);
      const rollTarget = -Math.sin(v.steerAngle) * (Math.abs(v.speed) / v.maxSpeed) * 0.16;
      v.suspensionRoll = THREE.MathUtils.damp(v.suspensionRoll ?? 0, rollTarget, 9.0, delta);

      if (v.bodyGroup) {
        v.bodyGroup.rotation.x = v.suspensionPitch;
        v.bodyGroup.rotation.z = v.suspensionRoll;
      }
    }

    // 6. Kinematic Position Integration
    const forwardVx = Math.sin(v.heading) * v.speed;
    const forwardVz = Math.cos(v.heading) * v.speed;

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

      // 3. Open Ocean Abyss Limitation & Boundary Current
      const distFromIslandCenter = Math.hypot(v.position.x - 45, v.position.z - 5);
      if (distFromIslandCenter > 1100) {
        this.stats.isBoatInAbyss = true;
        // Heavy open-ocean current gently turns boat back toward island if beyond 1350m
        if (distFromIslandCenter > 1350) {
          const angleToCenter = Math.atan2(45 - v.position.x, 5 - v.position.z);
          v.heading = THREE.MathUtils.damp(v.heading, angleToCenter, 1.2, delta);
        }
      } else {
        this.stats.isBoatInAbyss = false;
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
      gameAudio.updateVehicleEngine(this.stats.speedKmh, true, v.gear, v.rpm, 'boat');
      return;
    }

    // 7. Solid Collision Resolution with Impact Shockwave (Cars & Bikes)
    const resolved = this.resolveSolidCollision(candX, candZ, v.position.x, v.position.z, isBike ? 0.9 : 1.4);
    if (resolved.collided) {
      const impactSpeed = Math.abs(v.speed);

      // Jolt chassis suspension on crash
      v.suspensionPitch = (Math.random() - 0.5) * 0.35;
      v.suspensionRoll = (Math.random() - 0.5) * 0.35;

      // Camera trauma screen vibration
      this.cameraTrauma = Math.min(1.0, impactSpeed / 25.0);

      // Metal collision audio crunch and fiery spark burst
      gameAudio.playCrashImpact(Math.min(1.5, impactSpeed / 20.0));
      if (this.particleSystem) {
        this.particleSystem.emitCollisionSparks(resolved.x, v.position.y + 0.5, resolved.z, 22);
      }

      // Rebound elastic bounce
      v.speed = -v.speed * 0.32;

      // Crash damage on vehicle armor
      if (impactSpeed > 28) {
        this.stats.armor = Math.max(0, this.stats.armor - Math.round(impactSpeed * 0.22));
      }
    }

    v.position.x = resolved.x;
    v.position.z = resolved.z;

    // Boundaries (Expanded for vast open forest and island exploration)
    v.position.x = Math.max(-540, Math.min(540, v.position.x));
    v.position.z = Math.max(-540, Math.min(540, v.position.z));

    // Ground following with slight suspension clearance
    const groundY = this.sampleGroundHeight(v.position.x, v.position.z);
    v.position.y = groundY + (isBike ? 0.08 : 0.15);
    v.group.position.copy(v.position);
    v.group.rotation.y = v.heading;

    // Spin wheels according to true linear velocity
    v.wheels.forEach(wheel => {
      wheel.rotation.x += v.speed * delta * 2.5;
    });

    this.prevVehicleSpeed = v.speed;
    this.playerPosition.copy(v.position);
    this.stats.speedKmh = speedKmh;
    gameAudio.updateVehicleEngine(this.stats.speedKmh, true, v.gear, v.rpm, v.type);
  }

  // --- Solid Wall Collision Resolution with Sliding Normals & 3D Height Check ---
  private resolveSolidCollision(
    newX: number,
    newZ: number,
    oldX: number,
    oldZ: number,
    radius: number
  ): { x: number; z: number; collided: boolean; normalX: number; normalZ: number } {
    let resolvedX = newX;
    let resolvedZ = newZ;
    let collided = false;
    let normalX = 0;
    let normalZ = 0;

    const feetY = this.playerPosition.y;
    const headY = this.playerPosition.y + 1.85;

    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];

      // Vertical clearance: only collide if the player overlaps the box vertically
      if (feetY + 0.15 >= box.max.y || headY <= box.min.y) {
        continue;
      }

      // Check expanded box by radius
      const minX = box.min.x - radius;
      const maxX = box.max.x + radius;
      const minZ = box.min.z - radius;
      const maxZ = box.max.z + radius;

      // If inside collider box in X and Z
      if (resolvedX >= minX && resolvedX <= maxX && resolvedZ >= minZ && resolvedZ <= maxZ) {
        collided = true;

        // Determine shortest push-out vector
        const pushLeft = Math.abs(resolvedX - minX);
        const pushRight = Math.abs(maxX - resolvedX);
        const pushTop = Math.abs(resolvedZ - minZ);
        const pushBottom = Math.abs(maxZ - resolvedZ);

        const minPush = Math.min(pushLeft, pushRight, pushTop, pushBottom);

        if (minPush === pushLeft) {
          resolvedX = minX;
          normalX = -1;
        } else if (minPush === pushRight) {
          resolvedX = maxX;
          normalX = 1;
        } else if (minPush === pushTop) {
          resolvedZ = minZ;
          normalZ = -1;
        } else {
          resolvedZ = maxZ;
          normalZ = 1;
        }
      }
    }

    return { x: resolvedX, z: resolvedZ, collided, normalX, normalZ };
  }

  // --- Toggle Enter/Exit Vehicle ---
  private toggleVehicleEnterExit() {
    if (this.inVehicle) {
      // Exit Vehicle
      if (this.activeVehicle) {
        if (this.activeVehicle.type === 'helicopter') {
          // Safety check: can only disembark if landed or hovering close to ground (< 3.0m)
          const groundY = this.sampleGroundHeight(this.activeVehicle.position.x, this.activeVehicle.position.z);
          if (this.activeVehicle.position.y - groundY > 3.0) {
            return; // In flight, cannot safely disembark!
          }
          const sideOffset = 2.4;
          const cosH = Math.cos(this.activeVehicle.heading);
          const sinH = Math.sin(this.activeVehicle.heading);
          const exitX = this.activeVehicle.position.x - cosH * sideOffset;
          const exitZ = this.activeVehicle.position.z + sinH * sideOffset;
          const exitGroundY = this.sampleGroundHeight(exitX, exitZ);
          this.playerPosition.set(exitX, exitGroundY, exitZ);
        } else if (this.activeVehicle.type === 'boat') {
          const sideOffset = 3.6;
          const cosH = Math.cos(this.activeVehicle.heading);
          const sinH = Math.sin(this.activeVehicle.heading);
          const exitX = this.activeVehicle.position.x - cosH * sideOffset;
          const exitZ = this.activeVehicle.position.z + sinH * sideOffset;
          const groundY = this.sampleGroundHeight(exitX, exitZ);
          const waveY = getWaveHeight(exitX, exitZ, performance.now() * 0.001);
          const exitY = Math.max(groundY, waveY + 0.4);
          this.playerPosition.set(exitX, exitY, exitZ);
        } else {
          const sideOffset = this.activeVehicle.type === 'bike' ? 1.4 : 2.5;
          const cosH = Math.cos(this.activeVehicle.heading);
          const sinH = Math.sin(this.activeVehicle.heading);
          this.playerPosition.set(
            this.activeVehicle.position.x - cosH * sideOffset,
            this.activeVehicle.position.y,
            this.activeVehicle.position.z + sinH * sideOffset
          );
        }
        this.characterGroup.position.copy(this.playerPosition);
      }
      this.resetCharacterPose();
      this.inVehicle = false;
      this.activeVehicle = null;
      this.stats.inVehicle = false;
      this.stats.vehicleType = 'none';
      gameAudio.playDoorSlam();
    } else {
      // Try to enter closest vehicle (within 8.5m for boat, 6.5m for helicopter, 4.5m for car/bike)
      const maxDist = (this.closestVehicle && this.closestVehicle.type === 'boat')
        ? 8.5
        : (this.closestVehicle && this.closestVehicle.type === 'helicopter' ? 6.5 : 4.5);
      if (this.closestVehicle && this.closestDistance < maxDist) {
        this.inVehicle = true;
        this.activeVehicle = this.closestVehicle;
        this.stats.inVehicle = true;
        this.stats.vehicleType = this.closestVehicle.type;
        gameAudio.playDoorSlam();
      }
    }
  }

  private resetCharacterPose() {
    this.characterGroup.visible = true;
    this.chestGroup.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.leftArmGroup.rotation.set(0, 0, 0);
    this.rightArmGroup.rotation.set(0, 0, 0);
    this.leftForearm.rotation.set(0, 0, 0);
    this.rightForearm.rotation.set(0, 0, 0);
    this.leftLegGroup.rotation.set(0, 0, 0);
    this.rightLegGroup.rotation.set(0, 0, 0);
    this.leftCalf.rotation.set(0, 0, 0);
    this.rightCalf.rotation.set(0, 0, 0);
    this.characterGroup.rotation.z = 0;
    this.characterGroup.rotation.x = 0;
  }

  private closestVehicle: DriveableVehicle | null = null;
  private closestDistance: number = 999;

  private checkForNearbyVehicle(vehicles: DriveableVehicle[]) {
    let nearest: DriveableVehicle | null = null;
    let minDist = 999;

    vehicles.forEach(v => {
      const d = this.playerPosition.distanceTo(v.position);
      if (d < minDist) {
        minDist = d;
        nearest = v;
      }
    });

    this.closestVehicle = nearest;
    this.closestDistance = minDist;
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
  // --- Dynamic GTA Camera with Speed FOV Zoom & Trauma Vibration ---
  private updateCamera(delta: number) {
    const targetPos = this.inVehicle && this.activeVehicle
      ? this.activeVehicle.position
      : this.playerPosition;

    const isBoat = this.inVehicle && this.activeVehicle?.type === 'boat';
    const isHelo = this.inVehicle && this.activeVehicle?.type === 'helicopter';
    const followDist = isHelo ? 16.5 : (isBoat ? 18.0 : (this.inVehicle ? 8.6 : 4.8));
    const followHeight = isHelo ? 5.2 : (isBoat ? 6.5 : (this.inVehicle ? 3.4 : 2.0));

    // Dynamic FOV Zoom based on Velocity
    const targetFov = this.inVehicle
      ? 55 + (this.stats.speedKmh / 160) * 19
      : (this.isSprinting ? 62 : 55);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, delta);
    this.camera.updateProjectionMatrix();

    // Camera Trauma Vibration (Screen shake from collisions or high falls)
    this.cameraTrauma = Math.max(0, this.cameraTrauma - delta * 1.8);
    const shake = this.cameraTrauma * this.cameraTrauma;
    const shakeX = (Math.random() - 0.5) * shake * 0.75;
    const shakeY = (Math.random() - 0.5) * shake * 0.75;
    const shakeZ = (Math.random() - 0.5) * shake * 0.75;

    // Camera offset behind player based on camYaw and camPitch
    const offsetX = Math.sin(this.camYaw) * Math.cos(this.camPitch) * followDist;
    const offsetZ = Math.cos(this.camYaw) * Math.cos(this.camPitch) * followDist;
    const offsetY = Math.sin(this.camPitch) * followDist + followHeight;

    const desiredCamPos = new THREE.Vector3(
      targetPos.x + offsetX + shakeX,
      Math.max(0.6, targetPos.y + offsetY + shakeY),
      targetPos.z + offsetZ + shakeZ
    );

    // Smooth exponential damping
    const followTightness = this.inVehicle ? 7.5 : 6.0;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamPos.x, followTightness, delta);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamPos.y, followTightness, delta);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamPos.z, followTightness, delta);

    // Look at player chest / car / boat / helicopter center
    const lookTarget = new THREE.Vector3(
      targetPos.x,
      targetPos.y + (isHelo ? 1.2 : (isBoat ? 1.6 : (this.inVehicle ? 0.8 : 1.3))),
      targetPos.z
    );
    this.camera.lookAt(lookTarget);
  }

  // --- GTA Zone & Interior Room Detection ---
  private updateZoneName() {
    const x = this.playerPosition.x;
    const y = this.playerPosition.y;
    const z = this.playerPosition.z;

    if (this.inVehicle && this.activeVehicle?.type === 'boat') {
      this.stats.zoneName = 'Pacific Ocean - Open Marine Waters';
      return;
    }

    if (x < -68 || x > 160 || z < -190 || z > 200) {
      this.stats.zoneName = 'Endless Pacific Ocean';
      return;
    }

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
    const y = this.sampleGroundHeight(x, z);
    this.playerPosition.set(x, y + 0.2, z);
    if (this.inVehicle && this.activeVehicle) {
      this.activeVehicle.position.set(x, y + 0.2, z);
      this.activeVehicle.group.position.copy(this.activeVehicle.position);
    }
    this.characterGroup.position.copy(this.playerPosition);
  }
}
