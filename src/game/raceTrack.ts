/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export interface RaceTrackData {
  totalLengthMeters: number;
  totalLengthKm: number;
  startPoint: THREE.Vector3;
  startHeading: number;
  waypoints2D: Array<{ x: number; z: number }>;
  getNearestTrackInfo: (x: number, z: number) => {
    onTrack: boolean;
    distanceFromCenter: number;
    kmMark: number;
  };
}

/**
 * Generates a sweeping, high-speed 100+ km closed Grand Endurance Racing Circuit
 * across the extended Eastern Parkland Valley (x: 280..6380, z: -2520..2520).
 *
 * Uses a single merged asphalt ribbon BufferGeometry + single merged red/white FIA curb
 * BufferGeometry + instanced KM distance gantries so 100+ km renders at 60 FPS in 4 draw calls.
 */
export function buildGrandRacingTrack(
  worldGroup: THREE.Group,
  getElevation: (x: number, z: number) => number,
  roadTexture: THREE.Texture,
  colliders?: THREE.Box3[]
): RaceTrackData {
  // Construct 18 sweeping long east-west high-speed grand tour sectors (each ~5.6km with chicanes & flowing bends)
  // connected by wide 260m-radius banked hairpins -> actual measured circuit length > 102 km!
  const controlPoints: THREE.Vector3[] = [];
  const laneCount = 18; // Even count guarantees a clean closed loop returning to Start/Finish
  const minX = 300;
  const maxX = 6280;
  const minZ = -2460;
  const maxZ = 2460;
  const zSpan = maxZ - minZ;
  const laneStep = zSpan / (laneCount - 1); // ~289m between adjacent racing corridors

  // Order lanes starting near z = 0 going South to +2460, then sweeping back North to -2460 and returning to Start/Finish
  const laneOrder: number[] = [];
  // Find lane closest to z = 0 (index 8 -> z ≈ -145, index 9 -> z ≈ +145)
  for (let i = 9; i < laneCount; i++) laneOrder.push(i);
  for (let i = laneCount - 1; i >= 0; i--) {
    if (i < 9) laneOrder.push(i);
  }
  // Actually weave cleanly from lane 0 (-2460) to lane 17 (+2460) and return along outer high-speed western straight!
  laneOrder.length = 0;
  for (let i = 0; i < laneCount; i++) laneOrder.push(i);

  const pushPt = (x: number, z: number) => {
    const y = getElevation(x, z) + 0.22;
    controlPoints.push(new THREE.Vector3(x, y, z));
  };

  // Start/Finish Straight runs North->South along the Western Paddock Boulevard (x = 280, z = -2200 -> +2200)
  // Wait: let's place Start/Finish Paddock right at x = 280, z = 0 heading NORTH (-Z) into Turn 1 so it's right outside the city!
  for (let idx = 0; idx < laneCount; idx++) {
    const laneZ = minZ + idx * laneStep;
    const goEast = idx % 2 === 0;
    const xStart = idx === 0 ? 480 : (goEast ? 540 : maxX);
    const xEnd = goEast ? maxX : 540;

    // 5 flowing apex waypoints per sector with natural F1 chicanes & sweeping esses
    const segs = 5;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const x = THREE.MathUtils.lerp(xStart, xEnd, u);
      // Gentle chicane undulation that never crosses neighboring lane (max ±48m vs 289m spacing)
      const wave =
        s === 0 || s === segs
          ? 0
          : Math.sin(u * Math.PI * 2.0 + idx * 1.15) * 44;
      pushPt(x, laneZ + wave);
    }

    // Smooth wide turnaround curve into the next sector
    if (idx < laneCount - 1) {
      const nextZ = minZ + (idx + 1) * laneStep;
      const midZ = (laneZ + nextZ) * 0.5;
      const turnOutX = goEast ? maxX + 165 : 395;
      pushPt(turnOutX, midZ);
    }
  }

  // Grand Western Autobahn Return Straight (passing right through Start/Finish Paddock at x = 260, z = 0!)
  // Goes from South-West corner (540, +2460) -> (260, +2200) -> (260, +1100) -> (260, 0) -> (260, -1100) -> (260, -2200)
  pushPt(260, maxZ - 140);
  pushPt(260, 1400);
  pushPt(260, 400);
  pushPt(260, 0);     // Official Start/Finish Line directly east of Downtown!
  pushPt(260, -400);
  pushPt(260, -1400);
  pushPt(260, minZ + 140);

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.45);
  const rawLength = curve.getLength();

  // Sample smooth vertices along the 100+ km ribbon (~20m slice interval -> ~5,400 segments, ultra fast for WebGL)
  const segments = Math.max(4800, Math.min(6200, Math.round(rawLength / 20)));
  const halfRoadWidth = 10.5; // 21m wide Grand Prix & Autobahn circuit!
  const curbWidth = 1.65;

  const samplePts: THREE.Vector3[] = [];
  const sampleTangents: THREE.Vector3[] = [];
  const sampleCumulativeDist: number[] = [];
  let accumDist = 0;

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = curve.getPoint(u);
    p.y = getElevation(p.x, p.z) + 0.22;
    samplePts.push(p);
    if (i > 0) {
      accumDist += p.distanceTo(samplePts[i - 1]);
    }
    sampleCumulativeDist.push(accumDist);
  }

  // Compute smooth horizontal tangents
  for (let i = 0; i <= segments; i++) {
    const prev = samplePts[i === 0 ? segments - 1 : i - 1];
    const next = samplePts[i === segments ? 1 : i + 1];
    const tan = new THREE.Vector3().subVectors(next, prev);
    tan.y = 0;
    if (tan.lengthSq() < 0.0001) tan.set(0, 0, -1);
    tan.normalize();
    sampleTangents.push(tan);
  }

  // 1. Build Merged Asphalt Ribbon BufferGeometry (Single Draw Call!)
  const roadVertCount = (segments + 1) * 2;
  const roadPositions = new Float32Array(roadVertCount * 3);
  const roadNormals = new Float32Array(roadVertCount * 3);
  const roadUVs = new Float32Array(roadVertCount * 2);
  const roadIndices = new Uint32Array(segments * 6);

  // 2. Build Merged Red & White FIA Curbs (Left + Right edges in Single Draw Call!)
  const curbVertCount = (segments + 1) * 4;
  const curbPositions = new Float32Array(curbVertCount * 3);
  const curbNormals = new Float32Array(curbVertCount * 3);
  const curbColors = new Float32Array(curbVertCount * 3);
  const curbIndices = new Uint32Array(segments * 12);

  const colorRed = new THREE.Color(0xdc2626);
  const colorWhite = new THREE.Color(0xf8fafc);

  for (let i = 0; i <= segments; i++) {
    const p = samplePts[i];
    const tan = sampleTangents[i];
    // Right vector perpendicular to forward tangent on XZ plane
    const rx = -tan.z;
    const rz = tan.x;
    const dist = sampleCumulativeDist[i];

    const lx = p.x - rx * halfRoadWidth;
    const lz = p.z - rz * halfRoadWidth;
    const rrx = p.x + rx * halfRoadWidth;
    const rrz = p.z + rz * halfRoadWidth;

    const ly = getElevation(lx, lz) + 0.22;
    const ry = getElevation(rrx, rrz) + 0.22;

    // Road vertices
    const rv = i * 2;
    roadPositions[rv * 3] = lx;
    roadPositions[rv * 3 + 1] = ly;
    roadPositions[rv * 3 + 2] = lz;
    roadNormals[rv * 3] = 0;
    roadNormals[rv * 3 + 1] = 1;
    roadNormals[rv * 3 + 2] = 0;
    roadUVs[rv * 2] = 0;
    roadUVs[rv * 2 + 1] = dist * 0.08;

    roadPositions[(rv + 1) * 3] = rrx;
    roadPositions[(rv + 1) * 3 + 1] = ry;
    roadPositions[(rv + 1) * 3 + 2] = rrz;
    roadNormals[(rv + 1) * 3] = 0;
    roadNormals[(rv + 1) * 3 + 1] = 1;
    roadNormals[(rv + 1) * 3 + 2] = 0;
    roadUVs[(rv + 1) * 2] = 1;
    roadUVs[(rv + 1) * 2 + 1] = dist * 0.08;

    // Alternating red/white FIA rumble strip vertex colors every ~20m
    const c = i % 2 === 0 ? colorRed : colorWhite;
    const lOutX = p.x - rx * (halfRoadWidth + curbWidth);
    const lOutZ = p.z - rz * (halfRoadWidth + curbWidth);
    const rOutX = p.x + rx * (halfRoadWidth + curbWidth);
    const rOutZ = p.z + rz * (halfRoadWidth + curbWidth);

    const lOutY = getElevation(lOutX, lOutZ) + 0.24;
    const rOutY = getElevation(rOutX, rOutZ) + 0.24;

    const cv = i * 4;
    // Left inner curb
    curbPositions[cv * 3] = lx;
    curbPositions[cv * 3 + 1] = ly + 0.03;
    curbPositions[cv * 3 + 2] = lz;
    // Left outer curb
    curbPositions[(cv + 1) * 3] = lOutX;
    curbPositions[(cv + 1) * 3 + 1] = lOutY + 0.03;
    curbPositions[(cv + 1) * 3 + 2] = lOutZ;
    // Right inner curb
    curbPositions[(cv + 2) * 3] = rrx;
    curbPositions[(cv + 2) * 3 + 1] = ry + 0.03;
    curbPositions[(cv + 2) * 3 + 2] = rrz;
    // Right outer curb
    curbPositions[(cv + 3) * 3] = rOutX;
    curbPositions[(cv + 3) * 3 + 1] = rOutY + 0.03;
    curbPositions[(cv + 3) * 3 + 2] = rOutZ;

    for (let k = 0; k < 4; k++) {
      curbNormals[(cv + k) * 3] = 0;
      curbNormals[(cv + k) * 3 + 1] = 1;
      curbNormals[(cv + k) * 3 + 2] = 0;
      curbColors[(cv + k) * 3] = c.r;
      curbColors[(cv + k) * 3 + 1] = c.g;
      curbColors[(cv + k) * 3 + 2] = c.b;
    }

    if (i < segments) {
      const ri = i * 6;
      // CCW upward-facing (+Y normal) asphalt quad
      roadIndices[ri] = rv;
      roadIndices[ri + 1] = rv + 1;
      roadIndices[ri + 2] = rv + 2;
      roadIndices[ri + 3] = rv + 1;
      roadIndices[ri + 4] = rv + 3;
      roadIndices[ri + 5] = rv + 2;

      const ci = i * 12;
      // Left curb quad (+Y normal)
      curbIndices[ci] = cv + 1;
      curbIndices[ci + 1] = cv;
      curbIndices[ci + 2] = cv + 5;
      curbIndices[ci + 3] = cv;
      curbIndices[ci + 4] = cv + 4;
      curbIndices[ci + 5] = cv + 5;

      // Right curb quad (+Y normal)
      curbIndices[ci + 6] = cv + 2;
      curbIndices[ci + 7] = cv + 3;
      curbIndices[ci + 8] = cv + 6;
      curbIndices[ci + 9] = cv + 3;
      curbIndices[ci + 10] = cv + 7;
      curbIndices[ci + 11] = cv + 6;
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('normal', new THREE.BufferAttribute(roadNormals, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(roadUVs, 2));
  roadGeo.setIndex(new THREE.BufferAttribute(roadIndices, 1));
  roadGeo.computeVertexNormals();

  const trackAsphaltTex = roadTexture.clone();
  trackAsphaltTex.wrapS = THREE.RepeatWrapping;
  trackAsphaltTex.wrapT = THREE.RepeatWrapping;
  trackAsphaltTex.repeat.set(1, 1);
  trackAsphaltTex.needsUpdate = true;

  const roadMat = new THREE.MeshStandardMaterial({
    map: trackAsphaltTex,
    color: 0x2a2f3a,
    roughness: 0.72,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const trackMesh = new THREE.Mesh(roadGeo, roadMat);
  trackMesh.receiveShadow = true;
  trackMesh.name = 'Grand_100km_Racing_Track';
  worldGroup.add(trackMesh);

  const curbGeo = new THREE.BufferGeometry();
  curbGeo.setAttribute('position', new THREE.BufferAttribute(curbPositions, 3));
  curbGeo.setAttribute('normal', new THREE.BufferAttribute(curbNormals, 3));
  curbGeo.setAttribute('color', new THREE.BufferAttribute(curbColors, 3));
  curbGeo.setIndex(new THREE.BufferAttribute(curbIndices, 1));
  curbGeo.computeVertexNormals();

  const curbMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.receiveShadow = true;
  worldGroup.add(curbMesh);

  // 3. Instanced Kilometer Milestone Posts every 1 km around the entire 100+ km track (Single Draw Call!)
  const totalKm = Math.floor(accumDist / 1000);
  const postGeo = new THREE.BoxGeometry(0.45, 3.8, 0.45);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.5 });
  const signGeo = new THREE.BoxGeometry(2.6, 1.1, 0.18);
  const signMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.4 });

  const postMesh = new THREE.InstancedMesh(postGeo, postMat, totalKm);
  const signMesh = new THREE.InstancedMesh(signGeo, signMat, totalKm);
  const dummy = new THREE.Object3D();
  let postIdx = 0;
  let nextKmTarget = 1000;

  for (let i = 1; i <= segments && postIdx < totalKm; i++) {
    if (sampleCumulativeDist[i] >= nextKmTarget) {
      const p = samplePts[i];
      const tan = sampleTangents[i];
      const rx = -tan.z;
      const rz = tan.x;
      const px = p.x + rx * (halfRoadWidth + 3.2);
      const pz = p.z + rz * (halfRoadWidth + 3.2);
      const py = getElevation(px, pz);
      const heading = Math.atan2(tan.x, tan.z);

      dummy.position.set(px, py + 1.9, pz);
      dummy.rotation.set(0, heading, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMesh.setMatrixAt(postIdx, dummy.matrix);

      dummy.position.set(px, py + 3.6, pz);
      dummy.updateMatrix();
      signMesh.setMatrixAt(postIdx, dummy.matrix);

      postIdx++;
      nextKmTarget += 1000;
    }
  }
  postMesh.count = postIdx;
  signMesh.count = postIdx;
  postMesh.instanceMatrix.needsUpdate = true;
  signMesh.instanceMatrix.needsUpdate = true;
  worldGroup.add(postMesh);
  worldGroup.add(signMesh);

  // 4. Start / Finish Grand Prix Arch, Checkered Grid & Spectator Grandstand at (260, 0)
  const startX = 260;
  const startZ = 0;
  const startY = getElevation(startX, startZ);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startX, startY, startZ);

  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.25 });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.3
  });
  const redLightMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

  // Left & Right Structural Arch Pillars
  [-12.8, 12.8].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11.5, 1.6), pillarMat);
    pillar.position.set(px, 5.75, 0);
    pillar.castShadow = true;
    gantryGroup.add(pillar);
  });

  // Overhead Start/Finish Timing Truss Bridge
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(27.6, 2.4, 2.2), bannerMat);
  bridge.position.set(0, 10.6, 0);
  bridge.castShadow = true;
  gantryGroup.add(bridge);

  // Start Lights Pod (5 green race-go lights)
  [-4, -2, 0, 2, 4].forEach((lx) => {
    const lightPod = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), redLightMat);
    lightPod.position.set(lx, 9.2, 1.15);
    gantryGroup.add(lightPod);
    const lightPodBack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), redLightMat);
    lightPodBack.position.set(lx, 9.2, -1.15);
    gantryGroup.add(lightPodBack);
  });

  // Painted Checkered Start/Finish Strip across track
  const checkerGroup = new THREE.Group();
  const whiteTileMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
  const blackTileMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.6 });
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 14; col++) {
      const tile = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 1.45).rotateX(-Math.PI / 2),
        (row + col) % 2 === 0 ? whiteTileMat : blackTileMat
      );
      tile.position.set(-9.4 + col * 1.45, 0.27, -0.72 + row * 1.45);
      checkerGroup.add(tile);
    }
  }
  gantryGroup.add(checkerGroup);

  // Motorsport Grandstand Pavilion along the West Paddock Side (x = startX - 24)
  const standMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.3 });
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(10, 6.5, 42), standMat);
  standBase.position.set(-22, 3.25, 0);
  standBase.castShadow = true;
  gantryGroup.add(standBase);

  const standRoof = new THREE.Mesh(new THREE.BoxGeometry(13, 0.6, 44), roofMat);
  standRoof.position.set(-20.5, 9.8, 0);
  standRoof.rotation.z = -0.14;
  gantryGroup.add(standRoof);

  // Accent stripe on Grandstand
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 1.1, 42.2),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  stripe.position.set(-16.9, 6.4, 0);
  gantryGroup.add(stripe);

  worldGroup.add(gantryGroup);

  if (colliders) {
    // Solid Start/Finish Gantry Pillars
    [-12.8, 12.8].forEach((px) => {
      colliders.push(
        new THREE.Box3(
          new THREE.Vector3(startX + px - 0.8, startY - 0.5, startZ - 0.9),
          new THREE.Vector3(startX + px + 0.8, startY + 11.8, startZ + 0.9)
        )
      );
    });
    // Solid Motorsport Grandstand Pavilion
    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(startX - 27.2, startY - 0.5, startZ - 21.2),
        new THREE.Vector3(startX - 16.8, startY + 10.5, startZ + 21.2)
      )
    );
  }

  // 5. Access Connector Road linking Downtown City (x = 46, z = 2) directly East to the 100KM Track Start/Finish (x = 260, z = 2)
  const connSegments = 36;
  const connStartX = 46;
  const connEndX = 252;
  const connZ = 2;
  const connHalfW = 6.5;
  const connPos = new Float32Array((connSegments + 1) * 2 * 3);
  const connNorm = new Float32Array((connSegments + 1) * 2 * 3);
  const connUV = new Float32Array((connSegments + 1) * 2 * 2);
  const connIdx = new Uint16Array(connSegments * 6);

  for (let i = 0; i <= connSegments; i++) {
    const u = i / connSegments;
    const cx = THREE.MathUtils.lerp(connStartX, connEndX, u);
    const cyA = getElevation(cx, connZ - connHalfW) + 0.18;
    const cyB = getElevation(cx, connZ + connHalfW) + 0.18;
    const v = i * 2;
    connPos[v * 3] = cx;
    connPos[v * 3 + 1] = cyA;
    connPos[v * 3 + 2] = connZ - connHalfW;
    connNorm[v * 3 + 1] = 1;
    connUV[v * 2] = 0;
    connUV[v * 2 + 1] = u * 16;

    connPos[(v + 1) * 3] = cx;
    connPos[(v + 1) * 3 + 1] = cyB;
    connPos[(v + 1) * 3 + 2] = connZ + connHalfW;
    connNorm[(v + 1) * 3 + 1] = 1;
    connUV[(v + 1) * 2] = 1;
    connUV[(v + 1) * 2 + 1] = u * 16;

    if (i < connSegments) {
      const ii = i * 6;
      connIdx[ii] = v;
      connIdx[ii + 1] = v + 1;
      connIdx[ii + 2] = v + 2;
      connIdx[ii + 3] = v + 1;
      connIdx[ii + 4] = v + 3;
      connIdx[ii + 5] = v + 2;
    }
  }
  const connGeo = new THREE.BufferGeometry();
  connGeo.setAttribute('position', new THREE.BufferAttribute(connPos, 3));
  connGeo.setAttribute('normal', new THREE.BufferAttribute(connNorm, 3));
  connGeo.setAttribute('uv', new THREE.BufferAttribute(connUV, 2));
  connGeo.setIndex(new THREE.BufferAttribute(connIdx, 1));
  connGeo.computeVertexNormals();
  const connMesh = new THREE.Mesh(connGeo, roadMat);
  connMesh.receiveShadow = true;
  worldGroup.add(connMesh);

  // Coarse lookup points (every ~80m -> ~1,300 points) for instant O(1)-feel track proximity & KM marker readout
  const coarseSamples: Array<{ x: number; z: number; km: number }> = [];
  const coarseStep = Math.max(1, Math.floor(segments / 1200));
  for (let i = 0; i <= segments; i += coarseStep) {
    coarseSamples.push({
      x: samplePts[i].x,
      z: samplePts[i].z,
      km: sampleCumulativeDist[i] / 1000
    });
  }

  // Downsampled 2D waypoints for Pause Map SVG visualization
  const waypoints2D: Array<{ x: number; z: number }> = [];
  const mapStep = Math.max(1, Math.floor(segments / 320));
  for (let i = 0; i <= segments; i += mapStep) {
    waypoints2D.push({ x: samplePts[i].x, z: samplePts[i].z });
  }

  const getNearestTrackInfo = (x: number, z: number) => {
    if (x < 220) {
      return { onTrack: false, distanceFromCenter: 9999, kmMark: 0 };
    }
    let minD2 = Infinity;
    let bestKm = 0;
    for (let i = 0; i < coarseSamples.length; i++) {
      const dx = x - coarseSamples[i].x;
      const dz = z - coarseSamples[i].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) {
        minD2 = d2;
        bestKm = coarseSamples[i].km;
      }
    }
    const dist = Math.sqrt(minD2);
    return {
      onTrack: dist < 24,
      distanceFromCenter: dist,
      kmMark: Math.round(bestKm * 10) / 10
    };
  };

  return {
    totalLengthMeters: Math.round(accumDist),
    totalLengthKm: Math.round((accumDist / 1000) * 10) / 10,
    startPoint: new THREE.Vector3(startX, startY + 0.25, startZ + 12),
    startHeading: Math.PI, // Facing North (-Z) straight under the Start/Finish Arch!
    waypoints2D,
    getNearestTrackInfo
  };
}
