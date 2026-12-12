/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MapBlip } from '../types';
import type { DriveableVehicle, InteractiveDoor, WalkableSurface } from './worldGenerator';

// ============================================================================
// 1. SHARED KAWASAKI NINJA ZX-6R PBR TEXTURE PACK (ALL 16 UPLOADED ASSETS)
// Loaded once and shared across all motorcycles to keep VRAM & draw calls tiny.
// ============================================================================

interface BikePBRMaterials {
  panels: THREE.MeshPhysicalMaterial;
  panelsRed: THREE.MeshPhysicalMaterial;
  panelsCream: THREE.MeshPhysicalMaterial;
  engine: THREE.MeshStandardMaterial;
  decal: THREE.MeshStandardMaterial;
  meshGrill: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  goldFork: THREE.MeshStandardMaterial;
  burntTi: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  seatLeather: THREE.MeshStandardMaterial;
  tanLeather: THREE.MeshStandardMaterial;
}

let cachedBikeMats: BikePBRMaterials | null = null;

function loadTex(loader: THREE.TextureLoader, path: string, isColor: boolean): THREE.Texture {
  const tex = loader.load(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function getSharedBikePBRMaterials(): BikePBRMaterials {
  if (cachedBikeMats) return cachedBikeMats;

  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}assets/aistudio/`;

  // Panels PBR set (4 uploaded textures)
  const panelsBase = loadTex(loader, `${base}Panels_baseColor_565eab43.png`, true);
  const panelsNormal = loadTex(loader, `${base}Panels_normal_d3d0553e.png`, false);
  const panelsMR = loadTex(loader, `${base}Panels_metallicRoughness_c9e8aa9b.png`, false);
  const panelsEmissive = loadTex(loader, `${base}Panels_emissive_6b6d54fd.png`, true);

  // Engine PBR set (4 uploaded textures)
  const engineBase = loadTex(loader, `${base}Engine_baseColor_e29b02f5.png`, true);
  const engineNormal = loadTex(loader, `${base}Engine_normal_b41104a8.png`, false);
  const engineMR = loadTex(loader, `${base}Engine_metallicRoughness_45ca79e9.png`, false);
  const engineEmissive = loadTex(loader, `${base}Engine_emissive_6b6d54fd.png`, true);

  // Decal PBR set (4 uploaded textures)
  const decalBase = loadTex(loader, `${base}Decal_baseColor_577e5d3e.png`, true);
  const decalNormal = loadTex(loader, `${base}Decal_normal_ef79076a.png`, false);
  const decalMR = loadTex(loader, `${base}Decal_metallicRoughness_a2d87dc6.png`, false);
  const decalEmissive = loadTex(loader, `${base}Decal_emissive_6b6d54fd.png`, true);

  // Mesh / Radiator Grill PBR set (4 uploaded textures)
  const meshBase = loadTex(loader, `${base}Mesh_baseColor_a08273f8.png`, true);
  const meshNormal = loadTex(loader, `${base}Mesh_normal_b74fc961.png`, false);
  const meshMR = loadTex(loader, `${base}Mesh_metallicRoughness_bb7c116c.png`, false);
  const meshEmissive = loadTex(loader, `${base}Mesh_emissive_6b6d54fd.png`, true);

  cachedBikeMats = {
    panels: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: panelsBase,
      normalMap: panelsNormal,
      metalnessMap: panelsMR,
      roughnessMap: panelsMR,
      emissive: 0xffffff,
      emissiveMap: panelsEmissive,
      emissiveIntensity: 0.25,
      metalness: 0.45,
      roughness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    }),
    panelsRed: new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      map: panelsBase,
      normalMap: panelsNormal,
      metalnessMap: panelsMR,
      roughnessMap: panelsMR,
      metalness: 0.52,
      roughness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    }),
    panelsCream: new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      normalMap: panelsNormal,
      roughnessMap: panelsMR,
      metalness: 0.62,
      roughness: 0.26,
      clearcoat: 0.75,
    }),
    engine: new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      map: engineBase,
      normalMap: engineNormal,
      metalnessMap: engineMR,
      roughnessMap: engineMR,
      emissive: 0xffffff,
      emissiveMap: engineEmissive,
      emissiveIntensity: 0.2,
      metalness: 0.82,
      roughness: 0.42,
    }),
    decal: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: decalBase,
      normalMap: decalNormal,
      metalnessMap: decalMR,
      roughnessMap: decalMR,
      emissive: 0xffffff,
      emissiveMap: decalEmissive,
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.3,
    }),
    meshGrill: new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: meshBase,
      normalMap: meshNormal,
      metalnessMap: meshMR,
      roughnessMap: meshMR,
      emissive: 0xffffff,
      emissiveMap: meshEmissive,
      emissiveIntensity: 0.2,
      metalness: 0.75,
      roughness: 0.45,
    }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.36, metalness: 0.62 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.92 }),
    goldFork: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.24, metalness: 0.86 }),
    burntTi: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.28, metalness: 0.9 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.92, metalness: 0.04 }),
    seatLeather: new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.78 }),
    tanLeather: new THREE.MeshStandardMaterial({ color: 0x7c3f1d, roughness: 0.74 }),
  };

  return cachedBikeMats;
}

export type BikeModelStyle = 'zx6r' | 'streetfighter' | 'scrambler';

/**
 * Builds one of 3 distinct, detailed, PBR-textured drivable motorcycles:
 * - 'zx6r': Kawasaki Ninja ZX-6R KRT Superbike (full fairings + all 16 uploaded PBR maps)
 * - 'streetfighter': Kawasaki Z-H2 Hyper-Naked Streetfighter (exposed trellis + twin-pipe + wide bars)
 * - 'scrambler': Vinewood 900 Café Scrambler (teardrop tank + halo LED + stitched tan leather saddle)
 */
export function createUpgradedMotorcycleMesh(
  customName: string,
  style: BikeModelStyle = 'zx6r',
  accentHex = 0x22c55e
): DriveableVehicle {
  const mats = getSharedBikePBRMaterials();
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const wheels: THREE.Mesh[] = [];
  const headlights: THREE.SpotLight[] = [];

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.62,
    roughness: 0.25,
  });

  const primaryFairingMat =
    style === 'zx6r' ? mats.panels : style === 'streetfighter' ? mats.panelsRed : mats.panelsCream;

  // 1. Tubular Perimeter / Trellis Frame
  const trellisTubes: Array<{ p1: [number, number, number]; p2: [number, number, number] }> = [
    { p1: [-0.18, 0.84, 0.40], p2: [-0.21, 0.44, 0.0] },
    { p1: [0.18, 0.84, 0.40], p2: [0.21, 0.44, 0.0] },
    { p1: [-0.21, 0.44, 0.0], p2: [-0.17, 0.40, -0.44] },
    { p1: [0.21, 0.44, 0.0], p2: [0.17, 0.40, -0.44] },
    { p1: [-0.18, 0.84, 0.40], p2: [-0.17, 0.70, -0.28] },
    { p1: [0.18, 0.84, 0.40], p2: [0.17, 0.70, -0.28] },
  ];
  const upVec = new THREE.Vector3(0, 1, 0);
  trellisTubes.forEach((tube) => {
    const v1 = new THREE.Vector3(...tube.p1);
    const v2 = new THREE.Vector3(...tube.p2);
    const dist = v1.distanceTo(v2);
    const tMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, dist, 7),
      style === 'scrambler' ? mats.carbon : accentMat
    );
    tMesh.position.copy(v1).add(v2).multiplyScalar(0.5);
    tMesh.quaternion.setFromUnitVectors(upVec, v2.clone().sub(v1).normalize());
    bodyGroup.add(tMesh);
  });

  // 2. Detailed Inline-4 Engine Core + Radiator Mesh Grille (Engine & Mesh PBR Maps!)
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.40, 0.54), mats.engine);
  engineBlock.position.set(0, 0.45, 0.06);
  engineBlock.castShadow = true;
  bodyGroup.add(engineBlock);

  // Textured radiator mesh core behind front wheel
  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.06), mats.meshGrill);
  radiator.position.set(0, 0.50, 0.42);
  radiator.rotation.x = 0.28;
  bodyGroup.add(radiator);

  // Engine stator / clutch housing covers
  [-0.21, 0.21].forEach((sx) => {
    const cover = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.055, 12).rotateZ(Math.PI / 2),
      sx < 0 ? accentMat : mats.engine
    );
    cover.position.set(sx, 0.48, 0.02);
    bodyGroup.add(cover);
  });

  // 3. Fuel Tank + Style-Specific Fairing / Side Shrouds (Panels + Decal PBR Maps!)
  if (style === 'scrambler') {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.68, 12).rotateX(Math.PI / 2), primaryFairingMat);
    tank.scale.set(1.15, 0.78, 1);
    tank.position.set(0, 0.84, 0.14);
    tank.castShadow = true;
    bodyGroup.add(tank);

    // Classic leather tank strap & knee pads
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.66), mats.tanLeather);
    strap.position.set(0, 0.85, 0.14);
    bodyGroup.add(strap);
  } else {
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.70), primaryFairingMat);
    tank.position.set(0, 0.83, 0.12);
    tank.castShadow = true;
    bodyGroup.add(tank);

    // Sculpted side cowlings with uploaded Decal PBR livery
    [-0.24, 0.24].forEach((sx) => {
      const cowl = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, style === 'zx6r' ? 0.42 : 0.26, style === 'zx6r' ? 0.82 : 0.50),
        mats.decal
      );
      cowl.position.set(sx, style === 'zx6r' ? 0.64 : 0.76, style === 'zx6r' ? 0.32 : 0.28);
      cowl.rotation.z = sx > 0 ? -0.10 : 0.10;
      bodyGroup.add(cowl);

      // Vent mesh insert on fairing flanks
      if (style === 'zx6r') {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.14, 0.28), mats.meshGrill);
        vent.position.set(sx, 0.58, 0.30);
        bodyGroup.add(vent);
      }
    });
  }

  // Belly pan lower aerodynamic fairing (ZX-6R & Streetfighter)
  if (style !== 'scrambler') {
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.66), mats.carbon);
    belly.position.set(0, 0.25, 0.12);
    bodyGroup.add(belly);
  }

  // 4. Saddle & Tail Section
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.09, style === 'scrambler' ? 0.64 : 0.42),
    style === 'scrambler' ? mats.tanLeather : mats.seatLeather
  );
  seat.position.set(0, 0.73, style === 'scrambler' ? -0.36 : -0.28);
  bodyGroup.add(seat);

  if (style !== 'scrambler') {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.60), primaryFairingMat);
    tail.position.set(0, 0.81, -0.68);
    tail.rotation.x = -0.18;
    bodyGroup.add(tail);
  } else {
    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.42), mats.chrome);
    rearFender.position.set(0, 0.68, -0.78);
    rearFender.rotation.x = 0.22;
    bodyGroup.add(rearFender);
  }

  const tailLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.035, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  tailLight.position.set(0, style === 'scrambler' ? 0.72 : 0.80, -0.96);
  bodyGroup.add(tailLight);

  // 5. Front Nose / Headlight Styling
  if (style === 'zx6r') {
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.54), primaryFairingMat);
    nose.position.set(0, 0.84, 0.74);
    nose.castShadow = true;
    bodyGroup.add(nose);

    const ramAir = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.18), mats.meshGrill);
    ramAir.position.set(0, 0.76, 1.02);
    bodyGroup.add(ramAir);

    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.28, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.08, metalness: 0.9, opacity: 0.82, transparent: true })
    );
    screen.position.set(0, 1.09, 0.68);
    screen.rotation.x = -Math.PI / 5.5;
    bodyGroup.add(screen);

    // Carbon Downforce Winglets
    [-0.31, 0.31].forEach((wx) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.24), mats.carbon);
      wing.position.set(wx, 0.84, 0.82);
      wing.rotation.z = wx > 0 ? 0.24 : -0.24;
      wing.rotation.y = wx > 0 ? -0.18 : 0.18;
      bodyGroup.add(wing);
    });

    [-0.12, 0.12].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.04), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      lamp.position.set(lx, 0.79, 1.0);
      bodyGroup.add(lamp);
    });
  } else if (style === 'streetfighter') {
    // Sharp angular Streetfighter nose mask + twin fang DRLs
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.26), primaryFairingMat);
    mask.position.set(0, 0.85, 0.76);
    mask.rotation.x = 0.18;
    bodyGroup.add(mask);

    [-0.10, 0.10].forEach((lx) => {
      const fang = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.04), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      fang.position.set(lx, 0.84, 0.89);
      bodyGroup.add(fang);
    });
  } else {
    // Retro Round Halo LED Headlight
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.10, 0.14, 14).rotateX(Math.PI / 2), mats.carbon);
    bucket.position.set(0, 0.87, 0.78);
    bodyGroup.add(bucket);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 14).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfffbeb }));
    lens.position.set(0, 0.87, 0.85);
    bodyGroup.add(lens);
  }

  // 6. Exhaust Architecture
  const exhaustSides = style === 'scrambler' ? [-0.24, 0.24] : [0.25];
  exhaustSides.forEach((ex) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.64, 8).rotateX(Math.PI / 2.8), mats.chrome);
    pipe.position.set(ex, 0.35, -0.14);
    bodyGroup.add(pipe);

    const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.06, 0.56, 10).rotateX(Math.PI / 3.0), style === 'streetfighter' ? mats.carbon : mats.chrome);
    canister.position.set(ex + Math.sign(ex) * 0.03, 0.48, -0.60);
    bodyGroup.add(canister);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.08, 0.11, 10).rotateX(Math.PI / 3.0), style === 'scrambler' ? mats.chrome : mats.burntTi);
    tip.position.set(ex + Math.sign(ex) * 0.05, 0.61, -0.84);
    bodyGroup.add(tip);
  });

  // 7. Rear Swingarm, Monoshock & Rear Wheel
  const swingarm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 0.68), mats.chrome);
  swingarm.position.set(-0.16, 0.34, -0.42);
  swingarm.rotation.x = -0.14;
  bodyGroup.add(swingarm);

  const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), accentMat);
  shock.position.set(0, 0.52, -0.32);
  shock.rotation.x = 0.45;
  bodyGroup.add(shock);

  const rrWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16).rotateZ(Math.PI / 2), mats.tire);
  rrWheel.position.set(0, 0.34, -0.75);
  rrWheel.castShadow = true;
  bodyGroup.add(rrWheel);

  const rrRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.23, 12).rotateZ(Math.PI / 2),
    style === 'scrambler' ? mats.chrome : accentMat
  );
  rrWheel.add(rrRim);
  for (let s = 0; s < 5; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.44, 0.034), style === 'scrambler' ? mats.chrome : accentMat);
    spoke.rotation.x = (s / 5) * Math.PI;
    rrWheel.add(spoke);
  }
  wheels.push(rrWheel);

  // 8. Steerable Front Fork Assembly (`forkPivot`) + Handlebars + Front Wheel
  const forkPivot = new THREE.Group();
  forkPivot.position.set(0, 0.34, 0.85);
  bodyGroup.add(forkPivot);

  [-0.14, 0.14].forEach((fx) => {
    const upFork = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.44, 8),
      style === 'scrambler' ? mats.carbon : mats.goldFork
    );
    upFork.position.set(fx, 0.45, -0.06);
    upFork.rotation.x = 0.32;
    forkPivot.add(upFork);

    const downFork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), mats.chrome);
    downFork.position.set(fx, 0.18, 0.03);
    downFork.rotation.x = 0.32;
    forkPivot.add(downFork);
  });

  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.10), mats.carbon);
  clamp.position.set(0, 0.68, -0.12);
  forkPivot.add(clamp);

  const barSpread = style === 'zx6r' ? 0.26 : 0.32;
  const barHeight = style === 'zx6r' ? 0.67 : 0.74;
  [-barSpread, barSpread].forEach((hx) => {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8).rotateZ(Math.PI / 2), mats.carbon);
    bar.position.set(hx > 0 ? hx - 0.04 : hx + 0.04, barHeight, -0.15);
    forkPivot.add(bar);

    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.12), mats.chrome);
    lever.position.set(hx, barHeight - 0.01, -0.08);
    forkPivot.add(lever);
  });

  const dashScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.08, 0.02),
    new THREE.MeshBasicMaterial({ color: style === 'scrambler' ? 0xfbbf24 : 0x38bdf8 })
  );
  dashScreen.position.set(0, 0.73, -0.14);
  dashScreen.rotation.x = -Math.PI / 4;
  forkPivot.add(dashScreen);

  const frWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 16).rotateZ(Math.PI / 2), mats.tire);
  frWheel.castShadow = true;
  forkPivot.add(frWheel);

  const frRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.17, 12).rotateZ(Math.PI / 2),
    style === 'scrambler' ? mats.chrome : accentMat
  );
  frWheel.add(frRim);
  for (let s = 0; s < 5; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.44, 0.032), style === 'scrambler' ? mats.chrome : accentMat);
    spoke.rotation.x = (s / 5) * Math.PI;
    frWheel.add(spoke);
  }
  wheels.push(frWheel);

  [-0.10, 0.10].forEach((dx) => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 12).rotateZ(Math.PI / 2), mats.chrome);
    disc.position.set(dx, 0, 0);
    frWheel.add(disc);

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.10), mats.goldFork);
    caliper.position.set(dx, 0.12, -0.05);
    forkPivot.add(caliper);
  });

  const statsByStyle = {
    zx6r: { maxSpeed: 98, accel: 42, turnSpeed: 3.45 },
    streetfighter: { maxSpeed: 92, accel: 45, turnSpeed: 3.65 },
    scrambler: { maxSpeed: 76, accel: 34, turnSpeed: 3.85 },
  }[style];

  return {
    id: `bike_${style}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: customName,
    type: 'bike',
    group,
    bodyGroup,
    forkPivot,
    wheels,
    position: group.position,
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    maxSpeed: statsByStyle.maxSpeed,
    accel: statsByStyle.accel,
    turnSpeed: statsByStyle.turnSpeed,
    headlights,
    steerAngle: 0,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    gear: '1',
    rpm: 1200,
    driftSlip: 0,
    slipAngle: 0,
    leanAngle: 0,
    wheelieAngle: 0,
  };
}

// ============================================================================
// 2. ENTERABLE RESIDENTIAL HOUSES (COMPLETE INNER + OUTER ARCHITECTURE)
// Solid exterior walls, pitched roofs, porches, working interactive doors,
// AND fully furnished interior Living Rooms, Kitchens & Bedrooms!
// ============================================================================

interface HousePlacement {
  id: string;
  name: string;
  x: number;
  z: number;
  facingYaw: number; // 0 = front door faces +Z, PI = faces -Z, -PI/2 = faces -X
  stuccoColor: number;
  roofColor: number;
  accentColor: number;
}

export function buildEnterableResidentialDistrict(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[],
  doors: InteractiveDoor[],
  walkableSurfaces: WalkableSurface[],
  blips: MapBlip[],
  getTerrainElevation: (x: number, z: number) => number
): void {
  const placements: HousePlacement[] = [
    {
      id: 'villa_sunrise',
      name: 'Vinewood Sunrise Residence',
      x: 62,
      z: 24,
      facingYaw: -Math.PI / 2, // Faces West onto Mountain Foothill Parkway (x = 46)
      stuccoColor: 0xf8fafc,
      roofColor: 0x9a3412,
      accentColor: 0x0f766e,
    },
    {
      id: 'villa_terracotta',
      name: 'Foothill Terracotta House',
      x: 62,
      z: -12,
      facingYaw: -Math.PI / 2,
      stuccoColor: 0xfef3c7,
      roofColor: 0x7c2d12,
      accentColor: 0x1e40af,
    },
    {
      id: 'villa_modern',
      name: 'Pinecrest Modern Home',
      x: 62,
      z: -48,
      facingYaw: -Math.PI / 2,
      stuccoColor: 0xe2e8f0,
      roofColor: 0x1e293b,
      accentColor: 0xb45309,
    },
    {
      id: 'villa_coastal',
      name: 'Pacific Breeze Cottage',
      x: -44,
      z: 56,
      facingYaw: Math.PI, // Faces North toward Safehouse Hill Parkway (z = 38)
      stuccoColor: 0xf1f5f9,
      roofColor: 0x334155,
      accentColor: 0x0284c7,
    },
  ];

  // Shared materials across all 4 houses for super low draw-call & shader overhead
  const foundationMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
  const floorWoodMat = new THREE.MeshStandardMaterial({ color: 0x92623a, roughness: 0.62 });
  const innerWallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.12,
    metalness: 0.75,
    transparent: true,
    opacity: 0.55,
  });
  const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.58 });
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
  const bedSheetMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.82 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x3f2c1f, roughness: 0.55 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.15 });
  const tvMat = new THREE.MeshStandardMaterial({ color: 0x09090b, emissive: 0x1e3a8a, emissiveIntensity: 0.55, roughness: 0.2 });
  const warmGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });

  // Helper to transform a local box inside the rotated house into a world AABB collider
  const addLocalCollider = (
    hx: number,
    hy: number,
    hz: number,
    yaw: number,
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const wx = hx + lx * cosY + lz * sinY;
    const wz = hz - lx * sinY + lz * cosY;
    const halfX = (Math.abs(cosY) * sx + Math.abs(sinY) * sz) * 0.5;
    const halfZ = (Math.abs(sinY) * sx + Math.abs(cosY) * sz) * 0.5;
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(wx - halfX, hy + ly - sy * 0.5, wz - halfZ),
        new THREE.Vector3(wx + halfX, hy + ly + sy * 0.5, wz + halfZ)
      )
    );
  };

  placements.forEach((h) => {
    const baseY = Math.max(0.25, getTerrainElevation(h.x, h.z));
    const houseGroup = new THREE.Group();
    houseGroup.name = `House_${h.id}`;
    houseGroup.position.set(h.x, baseY, h.z);
    houseGroup.rotation.y = h.facingYaw;

    const extMat = new THREE.MeshStandardMaterial({ color: h.stuccoColor, roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ color: h.roofColor, roughness: 0.72 });
    const rugMat = new THREE.MeshStandardMaterial({ color: h.accentColor, roughness: 0.92 });

    // Dimensions: 12m wide (X: -6..+6) x 10m deep (Z: -5..+5), wall height 3.8m, porch at Z: +5..+7.4
    // --- OUTER STRUCTURE ---
    // 1. Foundation plinth + front porch deck + steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.45, 10.6), foundationMat);
    plinth.position.set(0, 0.225, 0);
    plinth.receiveShadow = true;
    houseGroup.add(plinth);

    const porch = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.35, 2.6), foundationMat);
    porch.position.set(0, 0.175, 6.2);
    porch.receiveShadow = true;
    houseGroup.add(porch);

    // Porch Roof Canopy + 4 Timber Columns
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.22, 2.8), roofMat);
    porchRoof.position.set(0, 3.55, 6.25);
    houseGroup.add(porchRoof);

    [-3.8, -1.6, 1.6, 3.8].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.2, 0.22), trimMat);
      col.position.set(px, 1.95, 7.25);
      houseGroup.add(col);
      addLocalCollider(h.x, baseY, h.z, h.facingYaw, px, 1.95, 7.25, 0.30, 3.2, 0.30);
    });

    // Porch Lantern
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), warmGlowMat);
    lantern.position.set(1.35, 2.75, 5.15);
    houseGroup.add(lantern);

    // Front garden shrubs
    [-4.8, 4.8].forEach((sx) => {
      const shrub = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 1.0), hedgeMat);
      shrub.position.set(sx, 0.45, 6.2);
      houseGroup.add(shrub);
      addLocalCollider(h.x, baseY, h.z, h.facingYaw, sx, 0.45, 6.2, 1.8, 0.9, 1.0);
    });

    // 2. Exterior Walls (Front Wall split cleanly for 2.2m Doorway at X: -1.1..+1.1, Z: +4.9)
    const wallH = 3.8;
    const wallY = 0.45 + wallH * 0.5;

    // Front Left & Front Right Wall Segments
    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(4.9, wallH, 0.32), extMat);
    frontLeft.position.set(-3.55, wallY, 4.9);
    frontLeft.castShadow = true;
    frontLeft.receiveShadow = true;
    houseGroup.add(frontLeft);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, -3.55, wallY, 4.9, 4.9, wallH, 0.36);

    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(4.9, wallH, 0.32), extMat);
    frontRight.position.set(3.55, wallY, 4.9);
    frontRight.castShadow = true;
    frontRight.receiveShadow = true;
    houseGroup.add(frontRight);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 3.55, wallY, 4.9, 4.9, wallH, 0.36);

    // Door Header Transom above doorway
    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 0.34), extMat);
    doorHeader.position.set(0, 0.45 + 3.25, 4.9);
    houseGroup.add(doorHeader);

    // Rear Wall, Left Wall, Right Wall
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(12.0, wallH, 0.32), extMat);
    rearWall.position.set(0, wallY, -4.9);
    rearWall.castShadow = true;
    rearWall.receiveShadow = true;
    houseGroup.add(rearWall);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 0, wallY, -4.9, 12.0, wallH, 0.36);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH, 10.0), extMat);
    leftWall.position.set(-5.9, wallY, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    houseGroup.add(leftWall);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, -5.9, wallY, 0, 0.36, wallH, 10.0);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, wallH, 10.0), extMat);
    rightWall.position.set(5.9, wallY, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    houseGroup.add(rightWall);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 5.9, wallY, 0, 0.36, wallH, 10.0);

    // Framed Exterior Windows (Front & Sides)
    [-3.55, 3.55].forEach((wx) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 0.38), trimMat);
      frame.position.set(wx, 2.35, 4.9);
      houseGroup.add(frame);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.32, 0.41), glassMat);
      pane.position.set(wx, 2.35, 4.9);
      houseGroup.add(pane);
    });
    [-1.8, 1.8].forEach((wz) => {
      [-5.9, 5.9].forEach((wx) => {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.40, 1.35, 1.8), glassMat);
        pane.position.set(wx, 2.35, wz);
        houseGroup.add(pane);
      });
    });

    // 3. Pitched Gable Roof + Chimney + Interior Ceiling
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.22, 10.2), innerWallMat);
    ceiling.position.set(0, 4.30, 0);
    houseGroup.add(ceiling);

    const roofPitchL = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.24, 6.2), roofMat);
    roofPitchL.position.set(0, 5.35, -2.55);
    roofPitchL.rotation.x = -0.40;
    roofPitchL.castShadow = true;
    houseGroup.add(roofPitchL);

    const roofPitchR = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.24, 6.2), roofMat);
    roofPitchR.position.set(0, 5.35, 2.55);
    roofPitchR.rotation.x = 0.40;
    roofPitchR.castShadow = true;
    houseGroup.add(roofPitchR);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.2, 1.0), foundationMat);
    chimney.position.set(4.0, 5.8, -2.2);
    houseGroup.add(chimney);

    // 4. Hinged Interactive Front Entry Door
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-1.05, 0.45, 4.92);
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.05, 2.68, 0.10), doorWoodMat);
    doorLeaf.position.set(1.025, 1.34, 0);
    doorPivot.add(doorLeaf);
    const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), counterTopMat);
    doorKnob.position.set(1.82, 1.25, 0.08);
    doorPivot.add(doorKnob);
    houseGroup.add(doorPivot);

    const sinY = Math.sin(h.facingYaw);
    const cosY = Math.cos(h.facingYaw);
    const doorWorldX = h.x + 4.92 * sinY;
    const doorWorldZ = h.z + 4.92 * cosY;
    doors.push({
      id: `door_${h.id}`,
      name: `${h.name} Door`,
      group: doorPivot,
      position: new THREE.Vector3(doorWorldX, baseY + 0.5, doorWorldZ),
      doorLeafLeft: doorPivot,
      type: 'swing',
      isOpen: true, // Start welcomingly open so player can walk right in or close it with [E]!
      currentProgress: 1.0,
      targetProgress: 1.0,
    });
    doorPivot.rotation.y = -1.5;

    // --- INNER STRUCTURE (FURNISHED MULTI-ROOM INTERIOR) ---
    // Polished Hardwood Interior Floor
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.06, 9.6), floorWoodMat);
    floorMesh.position.set(0, 0.46, 0);
    floorMesh.receiveShadow = true;
    houseGroup.add(floorMesh);

    // Warm glowing interior ceiling light fixtures (zero WebGL dynamic lights -> 60 FPS on low-end GPUs!)
    [-3.0, 3.0].forEach((lx) => {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 12), warmGlowMat);
      lamp.position.set(lx, 4.16, 0);
      houseGroup.add(lamp);
    });

    // Interior Partition Wall separating Living Room (Left, X < 0) & Bedroom/Kitchen (Right, X > 0), with open archway at Z: 1.5..4.5
    const partWall = new THREE.Mesh(new THREE.BoxGeometry(0.20, 3.7, 5.4), innerWallMat);
    partWall.position.set(0.5, wallY, -2.0);
    houseGroup.add(partWall);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 0.5, wallY, -2.0, 0.26, 3.7, 5.4);

    // Living Lounge (Left side: Area Rug, L-Sofa, Coffee Table, Entertainment Console & TV)
    const rug = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.03, 3.4), rugMat);
    rug.position.set(-3.1, 0.495, 0.2);
    houseGroup.add(rug);

    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 0.95), sofaMat);
    sofaBase.position.set(-3.1, 0.74, -1.6);
    houseGroup.add(sofaBase);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 0.22), sofaMat);
    sofaBack.position.set(-3.1, 1.08, -1.96);
    houseGroup.add(sofaBack);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, -3.1, 0.85, -1.6, 2.8, 0.9, 1.0);

    const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.8), cabinetMat);
    coffeeTable.position.set(-3.1, 0.68, 0.1);
    houseGroup.add(coffeeTable);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, -3.1, 0.68, 0.1, 1.5, 0.5, 0.8);

    const tvUnit = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 2.4), cabinetMat);
    tvUnit.position.set(-5.4, 0.76, 0.1);
    houseGroup.add(tvUnit);
    const tvScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 1.85), tvMat);
    tvScreen.position.set(-5.65, 1.65, 0.1);
    houseGroup.add(tvScreen);

    // Kitchen Counter + Island (Rear-Left)
    const kitchenCounter = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.92, 0.75), cabinetMat);
    kitchenCounter.position.set(-3.6, 0.92, -4.35);
    houseGroup.add(kitchenCounter);
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.08, 0.82), counterTopMat);
    counterTop.position.set(-3.6, 1.40, -4.35);
    houseGroup.add(counterTop);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, -3.6, 0.95, -4.35, 3.6, 1.0, 0.85);

    // Master Bedroom (Right side: Queen Bed, Headboard, Pillows & Nightstand)
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.42, 2.4), cabinetMat);
    bedFrame.position.set(3.4, 0.68, -2.5);
    houseGroup.add(bedFrame);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.28, 2.25), bedSheetMat);
    mattress.position.set(3.4, 0.96, -2.5);
    houseGroup.add(mattress);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.15, 0.16), cabinetMat);
    headboard.position.set(3.4, 1.15, -3.68);
    houseGroup.add(headboard);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 3.4, 0.85, -2.5, 2.35, 0.9, 2.45);

    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.78, 0.72), cabinetMat);
    desk.position.set(3.5, 0.86, 2.8);
    houseGroup.add(desk);
    addLocalCollider(h.x, baseY, h.z, h.facingYaw, 3.5, 0.86, 2.8, 1.6, 0.8, 0.75);

    // Freeze static sub-meshes (except moving doorPivot) for ultra-fast low-config CPU frame times!
    houseGroup.updateMatrixWorld(true);
    houseGroup.traverse((obj) => {
      if (obj === doorPivot || obj === doorLeaf || obj === doorKnob) return;
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    });

    worldGroup.add(houseGroup);

    // Register Walkable Interior & Porch Floor Slab (aligned to world AABB of house footprint)
    const spanX = Math.abs(cosY) * 6.0 + Math.abs(sinY) * 7.2;
    const spanZ = Math.abs(sinY) * 6.0 + Math.abs(cosY) * 7.2;
    walkableSurfaces.push({
      minX: h.x - spanX,
      maxX: h.x + spanX,
      minZ: h.z - spanZ,
      maxZ: h.z + spanZ,
      baseHeight: baseY + 0.48,
    });

    blips.push({
      id: `blip_${h.id}`,
      name: h.name,
      type: 'safehouse',
      x: h.x,
      z: h.z,
      color: '#34d399',
      description: 'Enterable furnished residence with porch, living lounge, kitchen, and bedroom.',
    });
  });
}

// ============================================================================
// 3. INSTANCED URBAN STREET STRUCTURES (LOW DRAW-CALL CITY STREETSCAPE)
// Adds traffic light gantries, bus shelters, sidewalk bollards, fire hydrants,
// and overhead directional highway signs using InstancedMesh for rock-solid FPS!
// ============================================================================

function makeHighwaySignTexture(topLine: string, subLine: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(topLine, 256, 72);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(subLine, 256, 122);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildUpgradedStreetStructures(
  worldGroup: THREE.Group,
  colliders: THREE.Box3[]
): void {
  const streetGroup = new THREE.Group();
  streetGroup.name = 'UpgradedStreetStructures';

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.78 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.35 });
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.45 });
  const shelterGlassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    roughness: 0.15,
    metalness: 0.5,
    transparent: true,
    opacity: 0.48,
  });
  const redSignalMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const amberSignalMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const greenSignalMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

  // A. Instanced Traffic Light Gantries at Downtown Avenue Intersections
  const avenuesX = [-62, -26, 10, 46];
  const streetsZ = [-70, -34, 2, 38];
  const trafficCoords: Array<{ x: number; z: number; rotY: number }> = [];
  avenuesX.forEach((ax) => {
    streetsZ.forEach((sz) => {
      trafficCoords.push({ x: ax + 6.4, z: sz + 6.4, rotY: 0 });
      trafficCoords.push({ x: ax - 6.4, z: sz - 6.4, rotY: Math.PI });
    });
  });

  const tCount = trafficCoords.length;
  const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.14, 5.6, 7), steelMat, tCount);
  const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(3.8, 0.14, 0.14), steelMat, tCount);
  const boxInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 1.05, 0.34), steelMat, tCount);
  const redInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 0.38), redSignalMat, tCount);
  const ambInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 0.38), amberSignalMat, tCount);
  const grnInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 0.38), greenSignalMat, tCount);

  const dummy = new THREE.Object3D();
  trafficCoords.forEach((tc, i) => {
    const dir = tc.rotY === 0 ? -1 : 1;
    // Vertical mast
    dummy.position.set(tc.x, 2.8, tc.z);
    dummy.rotation.set(0, tc.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    // Solid pole collider
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(tc.x - 0.22, 0, tc.z - 0.22),
        new THREE.Vector3(tc.x + 0.22, 5.6, tc.z + 0.22)
      )
    );

    // Cantilever arm reaching over the lane
    dummy.position.set(tc.x + dir * 1.85, 5.45, tc.z);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    // Signal housing + 3 lenses
    const hx = tc.x + dir * 3.1;
    dummy.position.set(hx, 4.95, tc.z);
    dummy.updateMatrix();
    boxInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(hx, 5.25, tc.z);
    dummy.updateMatrix();
    redInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(hx, 4.95, tc.z);
    dummy.updateMatrix();
    ambInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(hx, 4.65, tc.z);
    dummy.updateMatrix();
    grnInst.setMatrixAt(i, dummy.matrix);
  });

  [poleInst, armInst, boxInst, redInst, ambInst, grnInst].forEach((im) => {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false;
    im.updateMatrix();
    streetGroup.add(im);
  });

  // B. Instanced Sidewalk Safety Bollards & Fire Hydrants along Avenue Corners
  const bollardPoints: Array<[number, number]> = [];
  const hydrantPoints: Array<[number, number]> = [];
  avenuesX.forEach((ax) => {
    for (let z = -96; z <= 32; z += 18) {
      if (Math.abs((z + 34) % 36) < 7) continue; // Keep crosswalk intersections clear
      bollardPoints.push([ax - 6.1, z]);
      bollardPoints.push([ax + 6.1, z]);
      if (z % 36 === 0) {
        hydrantPoints.push([ax + 6.5, z + 3.2]);
      }
    }
  });

  const bollardInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.88, 7),
    bollardMat,
    bollardPoints.length
  );
  bollardPoints.forEach(([bx, bz], idx) => {
    dummy.position.set(bx, 0.64, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardInst.setMatrixAt(idx, dummy.matrix);
  });
  bollardInst.instanceMatrix.needsUpdate = true;
  bollardInst.computeBoundingSphere();
  bollardInst.matrixAutoUpdate = false;
  bollardInst.updateMatrix();
  streetGroup.add(bollardInst);

  const hydrantInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.72, 8),
    hydrantMat,
    hydrantPoints.length
  );
  hydrantPoints.forEach(([hx, hz], idx) => {
    dummy.position.set(hx, 0.56, hz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    hydrantInst.setMatrixAt(idx, dummy.matrix);
  });
  hydrantInst.instanceMatrix.needsUpdate = true;
  hydrantInst.computeBoundingSphere();
  hydrantInst.matrixAutoUpdate = false;
  hydrantInst.updateMatrix();
  streetGroup.add(hydrantInst);

  // C. Modern Glass & Steel Bus Stop Shelters (6 key commuter stops)
  const busStops: Array<{ x: number; z: number; rotY: number }> = [
    { x: -55.2, z: -18, rotY: -Math.PI / 2 },
    { x: -19.2, z: -52, rotY: -Math.PI / 2 },
    { x: 16.8, z: -18, rotY: -Math.PI / 2 },
    { x: 39.2, z: 18, rotY: Math.PI / 2 },
    { x: -10, z: 44.6, rotY: Math.PI },
    { x: 32, z: 44.6, rotY: Math.PI },
  ];
  const shelterRoofGeo = new THREE.BoxGeometry(4.4, 0.14, 1.8);
  const shelterBackGeo = new THREE.BoxGeometry(4.2, 2.4, 0.08);
  const shelterPostGeo = new THREE.BoxGeometry(0.12, 2.7, 0.12);
  const shelterBenchGeo = new THREE.BoxGeometry(3.2, 0.10, 0.45);
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.7 });

  busStops.forEach((bs) => {
    const g = new THREE.Group();
    g.position.set(bs.x, 0.25, bs.z);
    g.rotation.y = bs.rotY;

    const roof = new THREE.Mesh(shelterRoofGeo, steelMat);
    roof.position.set(0, 2.72, 0);
    g.add(roof);

    const backGlass = new THREE.Mesh(shelterBackGeo, shelterGlassMat);
    backGlass.position.set(0, 1.4, -0.78);
    g.add(backGlass);

    [-1.95, 1.95].forEach((px) => {
      const post = new THREE.Mesh(shelterPostGeo, steelMat);
      post.position.set(px, 1.35, -0.78);
      g.add(post);
    });

    const bench = new THREE.Mesh(shelterBenchGeo, benchWoodMat);
    bench.position.set(0, 0.52, -0.46);
    g.add(bench);

    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    streetGroup.add(g);

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(bs.x - 1.1, 0.2, bs.z - 1.1),
        new THREE.Vector3(bs.x + 1.1, 2.8, bs.z + 1.1)
      )
    );
  });

  // D. Overhead Directional Highway Sign Gantries
  const gantries: Array<{ x: number; z: number; rotY: number; top: string; sub: string }> = [
    { x: 10, z: 32, rotY: 0, top: 'SAFEHOUSE HILL  ▲', sub: 'VINEWOOD VILLAS  ▶  |  ◀  OCEAN MARINA' },
    { x: 46, z: -18, rotY: 0, top: '100KM GRAND CIRCUIT  ▶', sub: 'MOUNT CHILIAD AIRBASE  ▲' },
    { x: -26, z: -18, rotY: 0, top: 'DOWNTOWN FINANCIAL CTR', sub: 'SPEED LIMIT 120 KM/H · DRIFT ZONE' },
  ];
  const gantryPillarGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.4, 8);
  const gantryBeamGeo = new THREE.BoxGeometry(13.2, 0.28, 0.28);
  const signBoardGeo = new THREE.BoxGeometry(6.2, 1.85, 0.14);

  gantries.forEach((gt) => {
    const g = new THREE.Group();
    g.position.set(gt.x, 0.2, gt.z);
    g.rotation.y = gt.rotY;

    [-6.4, 6.4].forEach((px) => {
      const pillar = new THREE.Mesh(gantryPillarGeo, steelMat);
      pillar.position.set(px, 3.2, 0);
      g.add(pillar);
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(gt.x + px - 0.3, 0, gt.z - 0.3),
          new THREE.Vector3(gt.x + px + 0.3, 6.6, gt.z + 0.3)
        )
      );
    });

    const beam = new THREE.Mesh(gantryBeamGeo, steelMat);
    beam.position.set(0, 6.2, 0);
    g.add(beam);

    const signMat = new THREE.MeshStandardMaterial({
      map: makeHighwaySignTexture(gt.top, gt.sub),
      roughness: 0.4,
      metalness: 0.15,
    });
    const sign = new THREE.Mesh(signBoardGeo, signMat);
    sign.position.set(0, 6.0, 0.18);
    g.add(sign);

    g.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    streetGroup.add(g);
  });

  streetGroup.matrixAutoUpdate = false;
  streetGroup.updateMatrix();
  worldGroup.add(streetGroup);
}
