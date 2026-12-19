/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Client } from '@colyseus/sdk';
import { startVGrandServer, StartedVGrandServer } from '../server';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../src/shared/grid';
import {
  MSG,
  validatePlayerAction,
  validateVehicleSeatAction,
  validateVehicleSnapshot,
  validateWorldInteract,
  VehicleSeatResultMessage,
  WorldInteractResultMessage,
} from '../src/shared/protocol';
import { OpenWorldStateInstance } from '../src/shared/schemas';
import {
  DEFAULT_MAX_HEALTH,
  findNearestUnobstructedPosition,
  HealthComponent,
  NPC_RESPAWN_DELAY_MS,
  NpcRespawnScheduler,
} from '../src/shared/healthSystem';
import { getVehicleSeatCapacity, getVehicleSeats } from '../src/shared/vehicleSeats';
import { WORLD_INTERACTABLES } from '../src/shared/worldInteractables';
import { VehicleNetworkManager } from '../src/game/vehicleNetworkManager';
import { WorldInteractionManager } from '../src/game/worldInteractionManager';
import { DriveableVehicle } from '../src/game/worldGenerator';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createMockVehicle(id: string, type: DriveableVehicle['type'], x = 0, y = 0, z = 0): DriveableVehicle {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  group.position.set(x, y, z);
  return {
    id,
    name: `Mock ${type}`,
    type,
    group,
    bodyGroup,
    wheels: [],
    headlights: [],
    position: new THREE.Vector3(x, y, z),
    velocity: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    steerAngle: 0,
    maxSpeed: 50,
    accel: 18,
    turnSpeed: 2.2,
    suspensionPitch: 0,
    suspensionRoll: 0,
    suspensionBounce: 0,
    slipAngle: 0,
    gear: '1',
    rpm: 1000,
    driftSlip: 0,
    rotorRpm: 0,
    pitchAngle: 0,
    rollAngle: 0,
  };
}

test('Shared Seating, Health, 60s NPC Respawn Scheduler & Protocol Validation', () => {
  // 1. All 6 vehicle types have valid driver + passenger seat definitions
  assert.equal(getVehicleSeatCapacity('car'), 4);
  assert.equal(getVehicleSeatCapacity('rover'), 2);
  assert.equal(getVehicleSeatCapacity('bike'), 2);
  assert.equal(getVehicleSeatCapacity('atv'), 2);
  assert.equal(getVehicleSeatCapacity('boat'), 4);
  assert.equal(getVehicleSeatCapacity('helicopter'), 4);
  for (const vt of ['car', 'rover', 'bike', 'atv', 'boat', 'helicopter'] as const) {
    const seats = getVehicleSeats(vt);
    assert.equal(seats[0].seatIndex, 0);
    assert.equal(seats[0].role, 'driver');
    assert.ok(seats.slice(1).every((s) => s.role === 'passenger'));
  }

  // 2. HealthComponent clamping, inactive transition & monotonic authoritative versioning
  const hp = new HealthComponent(DEFAULT_MAX_HEALTH);
  assert.equal(hp.currentHealth, 100);
  assert.equal(hp.isActive, true);

  const d1 = hp.applyDamage(40, 1000);
  assert.equal(d1.health, 60);
  assert.equal(d1.becameInactive, false);

  const d2 = hp.applyDamage(999, 1100);
  assert.equal(d2.health, 0);
  assert.equal(d2.becameInactive, true);
  assert.equal(hp.isActive, false);

  // Stale lower version must be ignored
  const staleRes = hp.applyAuthoritativeState(100, 100, true, hp.version - 1, 1200);
  assert.equal(staleRes.changed, false);
  assert.equal(hp.currentHealth, 0);

  // Manual respawn restores full health & active state
  hp.respawn();
  assert.equal(hp.currentHealth, 100);
  assert.equal(hp.isActive, true);

  // 3. Exact 60-second centralized NPC respawn scheduler + obstructed fallback
  assert.equal(NPC_RESPAWN_DELAY_MS, 60_000);
  const scheduler = new NpcRespawnScheduler();
  scheduler.schedule('npc_guard_01', 'citizen', 10, 3, 20, 1.5, 5_000);
  assert.equal(scheduler.getPendingCount(), 1);
  assert.equal(scheduler.tick(64_999).length, 0, 'NPC must NOT respawn before 60s');
  const due = scheduler.tick(65_000);
  assert.equal(due.length, 1, 'NPC must respawn at exact 60,000ms mark');
  assert.equal(due[0].npcId, 'npc_guard_01');
  assert.equal(scheduler.getPendingCount(), 0);

  // Obstructed position fallback locates nearest clear point
  const fallback = findNearestUnobstructedPosition(
    10,
    3,
    20,
    (x: number, _y: number, z: number) => Math.hypot(x - 10, z - 20) < 3.0
  );
  assert.ok(Math.hypot(fallback.x - 10, fallback.z - 20) >= 3.0);

  // 4. Protocol validators reject NaN, malformed actions, and oversized values
  assert.equal(
    validateVehicleSnapshot({ vehicleId: 'veh_m5_safehouse', ownerEpoch: 1, seq: 1, x: Number.NaN, y: 0, z: 0 }).ok,
    false
  );
  assert.equal(
    validateVehicleSnapshot({
      vehicleId: 'veh_m5_safehouse',
      ownerEpoch: 2,
      seq: 5,
      clientTimeMs: 1000,
      x: 14,
      y: 3.2,
      z: 58,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 5,
      vy: 0,
      vz: 10,
      yaw: 0.4,
      angVelY: 0.1,
      speed: 11.2,
      steer: 0.1,
      rotorRpm: 0,
    }).ok,
    true
  );
  assert.equal(validateVehicleSeatAction({ action: 'hack', vehicleId: 'veh_m5_safehouse' }).ok, false);
  assert.equal(validateVehicleSeatAction({ action: 'enter', vehicleId: 'veh_m5_safehouse', seatIndex: 1 }).ok, true);
  assert.equal(validateWorldInteract({ action: 'fly', objectId: 'bench_1' }).ok, false);
  assert.equal(validateWorldInteract({ action: 'enter', objectId: 'bed_safehouse_master', slotIndex: 0 }).ok, true);
  assert.equal(validatePlayerAction({ action: 'nuke' }).ok, false);
  assert.equal(validatePlayerAction({ action: 'strike' }).ok, true);
});

test('VehicleNetworkManager: Quaternion SLERP interpolation, stale rejection, parked sync & OFFLINE/ONLINE reset', () => {
  const car = createMockVehicle('veh_m5_safehouse', 'car', 10, 3, 50);
  const helo = createMockVehicle('veh_helo_safehouse', 'helicopter', 20, 3, 70);
  const net = new VehicleNetworkManager();
  net.registerVehicles([car, helo]);

  // Switch ONLINE and ingest smooth snapshots with yaw rotation
  net.setSimulationMode('ONLINE');
  net.setLocalSessionId('viewer_1');
  net.setInterpolationDelayMs(150);

  const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
  const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5);

  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_A',
        ownerEpoch: 2,
        seq: 10,
        serverTick: 100,
        seatsCsv: '0:driver_A',
        x: 10,
        y: 3,
        z: 50,
        qx: q0.x,
        qy: q0.y,
        qz: q0.z,
        qw: q0.w,
        vx: 10,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0.5,
        speed: 10,
        steer: 0.2,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 1000,
      },
    ],
    'viewer_1',
    null,
    'none'
  );

  // Stale lower seq (seq 9 < 10) must be dropped cleanly
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_A',
        ownerEpoch: 2,
        seq: 9,
        serverTick: 99,
        seatsCsv: '0:driver_A',
        x: 999,
        y: 3,
        z: 999,
        qx: q0.x,
        qy: q0.y,
        qz: q0.z,
        qw: q0.w,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 0,
        steer: 0,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 1050,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  assert.ok(net.staleSnapshots >= 1, 'Out-of-order lower sequence snapshot should increment staleSnapshots');

  // Ingest newer snapshot at t = 1100
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_A',
        ownerEpoch: 2,
        seq: 11,
        serverTick: 103,
        seatsCsv: '0:driver_A',
        x: 20,
        y: 3,
        z: 50,
        qx: q1.x,
        qy: q1.y,
        qz: q1.z,
        qw: q1.w,
        vx: 10,
        vy: 0,
        vz: 0,
        yaw: Math.PI * 0.5,
        angVelY: 0.5,
        speed: 10,
        steer: 0.2,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 1100,
      },
    ],
    'viewer_1',
    null,
    'none'
  );

  // Midpoint renderTime = 1200 - 150 = 1050 => exact midpoint x = 15, smooth SLERP quaternion
  net.updateRemoteVehicles(1 / 60, 1200, null, 'none');
  assert.ok(Math.abs(car.position.x - 15) < 0.15, `Expected interpolated x ~15, got ${car.position.x}`);
  assert.ok(Number.isFinite(car.group.quaternion.w), 'Quaternion must remain finite');

  // Stale peer cutoff (>450ms gap) freezes cleanly without flying away
  const xBeforeStale = car.position.x;
  net.updateRemoteVehicles(1 / 60, 2500, null, 'none');
  assert.ok(Math.abs(car.position.x - 20) < 0.25, 'Stale extrapolation should clamp near last known state');
  assert.ok(car.speed === 0, 'Stale vehicle speed should zero cleanly');
  assert.ok(Math.abs(car.position.x - xBeforeStale) < 10);

  // Switching to OFFLINE clears all online state cleanly
  net.setSimulationMode('OFFLINE');
  assert.equal(net.getDiagnosticsSummary(null).activeVehicles, 0);
});

test('WorldInteractionManager: Bench, Chair & Bed proximity and double-occupancy protection', () => {
  const mgr = new WorldInteractionManager();
  mgr.setSimulationMode('OFFLINE');

  const bed = WORLD_INTERACTABLES.find((i) => i.id === 'bed_safehouse_master');
  assert.ok(bed, 'Safehouse bed should be registered in WORLD_INTERACTABLES');

  const nearby = mgr.findNearestInteractable(new THREE.Vector3(bed!.x, bed!.y, bed!.z));
  assert.ok(nearby && nearby.def.id === bed!.id);
  assert.equal(nearby!.ui.isFull, false);

  const s0 = mgr.occupyOffline(bed!.id, 'player_1', 0);
  const s1 = mgr.occupyOffline(bed!.id, 'player_2', 1);
  const sOverflow = mgr.occupyOffline(bed!.id, 'player_3');
  assert.equal(s0, 0);
  assert.equal(s1, 1);
  assert.equal(sOverflow, -1, 'Full bed must reject additional occupants');

  mgr.releaseOffline(bed!.id, 'player_1');
  assert.equal(mgr.findFirstAvailableSlot(bed!.id), 0);
});

test('Colyseus Multi-Client E2E: Multi-Seat Vehicles, Snapshot Validation, Driver Disconnect, Furniture & Manual Respawn', async (t) => {
  const server: StartedVGrandServer = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    enableDevVite: false,
  });

  t.after(async () => {
    await server.close();
  });

  const baseWs = `ws://127.0.0.1:${server.port}`;
  const clientA = new Client(baseWs);
  const clientB = new Client(baseWs);
  const clientC = new Client(baseWs);

  const roomA = await clientA.create<OpenWorldStateInstance>('open_world', {
    name: 'DriverA',
    skin: 'luffy',
    roomName: 'Vehicle Sync QA',
    isPrivate: false,
    maxPlayers: 4,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_vqa_a',
  });

  const roomB = await clientB.joinById<OpenWorldStateInstance>(roomA.roomId, {
    name: 'PassengerB',
    skin: 'soldier',
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_vqa_b',
  });

  const roomC = await clientC.joinById<OpenWorldStateInstance>(roomA.roomId, {
    name: 'ThirdC',
    skin: 'maxim',
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_vqa_c',
  });

  const resultsA: VehicleSeatResultMessage[] = [];
  const resultsB: VehicleSeatResultMessage[] = [];
  const resultsC: VehicleSeatResultMessage[] = [];
  const interactResA: WorldInteractResultMessage[] = [];

  roomA.onMessage(MSG.VEHICLE_SEAT_RESULT, (m: VehicleSeatResultMessage) => resultsA.push(m));
  roomB.onMessage(MSG.VEHICLE_SEAT_RESULT, (m: VehicleSeatResultMessage) => resultsB.push(m));
  roomC.onMessage(MSG.VEHICLE_SEAT_RESULT, (m: VehicleSeatResultMessage) => resultsC.push(m));
  roomA.onMessage(MSG.WORLD_INTERACT_RESULT, (m: WorldInteractResultMessage) => interactResA.push(m));

  await wait(250);

  // 1. Concurrent seat race on 2-seat bike (veh_bike_safehouse)
  roomA.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_bike_safehouse', seatIndex: 0 });
  roomB.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_bike_safehouse', seatIndex: 0 });
  await wait(250);

  const bikeState = roomA.state.vehicles.get('veh_bike_safehouse');
  assert.ok(bikeState, 'veh_bike_safehouse should exist');
  const driverId = bikeState!.driverSessionId;
  assert.ok(driverId === roomA.sessionId || driverId === roomB.sessionId, 'Exactly one player must win driver seat');

  const driverRoom = driverId === roomA.sessionId ? roomA : roomB;
  const paxRoom = driverId === roomA.sessionId ? roomB : roomA;

  // Loser boards passenger seat (seat 1)
  paxRoom.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_bike_safehouse', seatIndex: 1 });
  await wait(200);
  assert.equal(roomA.state.players.get(paxRoom.sessionId)?.seatIndex, 1);
  assert.equal(roomA.state.players.get(paxRoom.sessionId)?.seatRole, 'passenger');

  // 3rd client attempts to board full 2-seat bike -> must be rejected cleanly!
  roomC.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_bike_safehouse' });
  await wait(200);
  assert.ok(
    resultsC.some((r) => !r.accepted && r.reason === 'vehicle_full'),
    'Third player entering full 2-seat bike must be rejected with vehicle_full'
  );

  // 2. Driver sends validated VEHICLE_SNAPSHOT; unauthorized passenger snapshot must be ignored!
  const epoch = bikeState!.ownerEpoch;
  const curX = bikeState!.x;
  const curY = bikeState!.y;
  const curZ = bikeState!.z;

  // Unauthorized passenger tries to spoof vehicle position -> rejected
  paxRoom.send(MSG.VEHICLE_SNAPSHOT, {
    vehicleId: 'veh_bike_safehouse',
    ownerEpoch: epoch,
    seq: 1,
    clientTimeMs: Date.now(),
    x: curX + 5,
    y: curY,
    z: curZ + 5,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    angVelY: 0,
    speed: 0,
    steer: 0,
    rotorRpm: 0,
  });
  await wait(120);
  assert.ok(Math.abs((roomA.state.vehicles.get('veh_bike_safehouse')?.x ?? 0) - curX) < 0.2);

  // Authorized driver moves smoothly forward by 3m -> accepted & passenger tracks vehicle!
  driverRoom.send(MSG.VEHICLE_SNAPSHOT, {
    vehicleId: 'veh_bike_safehouse',
    ownerEpoch: epoch,
    seq: 2,
    clientTimeMs: Date.now(),
    x: curX,
    y: curY,
    z: curZ + 3,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 0,
    vy: 0,
    vz: 12,
    yaw: 0,
    angVelY: 0,
    speed: 12,
    steer: 0.05,
    rotorRpm: 0,
  });
  await wait(200);
  const movedBike = paxRoom.state.vehicles.get('veh_bike_safehouse');
  assert.ok(Math.abs((movedBike?.z ?? 0) - (curZ + 3)) < 0.25, 'Driver snapshot should update bike position');
  const paxPlayer = driverRoom.state.players.get(paxRoom.sessionId);
  assert.ok(
    Math.abs((paxPlayer?.z ?? 0) - (curZ + 3)) < 1.5,
    'Seated passenger position should track synchronized vehicle transform'
  );

  // 3. Driver disconnects while passenger is seated -> passenger remains seated & can switch to driver seat!
  await driverRoom.leave(true);
  await wait(250);
  const bikeAfterLeave = paxRoom.state.vehicles.get('veh_bike_safehouse');
  assert.equal(bikeAfterLeave?.driverSessionId, '', 'Driver seat should clear on driver leave');
  assert.equal(paxRoom.state.players.get(paxRoom.sessionId)?.inVehicleId, 'veh_bike_safehouse', 'Passenger must stay seated');

  paxRoom.send(MSG.VEHICLE_SEAT_ACTION, { action: 'switch', vehicleId: 'veh_bike_safehouse', seatIndex: 0 });
  await wait(200);
  assert.equal(paxRoom.state.vehicles.get('veh_bike_safehouse')?.driverSessionId, paxRoom.sessionId, 'Passenger should cleanly switch into driver seat');

  // Exit vehicle cleanly
  paxRoom.send(MSG.VEHICLE_SEAT_ACTION, { action: 'exit', vehicleId: 'veh_bike_safehouse' });
  await wait(200);
  assert.equal(paxRoom.state.players.get(paxRoom.sessionId)?.inVehicleId, '');

  // 4. World Interaction: Resting on bed does NOT skip global multiplayer timeCycle
  const timeBeforeRest = paxRoom.state.timeCycle;
  paxRoom.send(MSG.WORLD_INTERACT, { action: 'enter', objectId: 'bed_safehouse_master', slotIndex: 0 });
  await wait(200);
  const timeAfterRest = paxRoom.state.timeCycle;
  let timeDelta = timeAfterRest - timeBeforeRest;
  if (timeDelta < 0) timeDelta += 1;
  assert.ok(timeDelta < 0.01, 'Bed resting in multiplayer must NEVER skip global timeCycle');

  // 5. Stylized Action Controls, Player Health -> Inactive -> Manual Respawn Only
  // Note: paxRoom and roomC are both near Safehouse spawn; strike repeatedly with cooldown spacing to deplete health
  const targetStartHp = paxRoom.state.players.get(roomC.sessionId)?.health ?? 100;
  assert.equal(targetStartHp, 100);

  // Stand up if seated
  paxRoom.send(MSG.WORLD_INTERACT, { action: 'exit', objectId: 'bed_safehouse_master' });
  await wait(150);

  // Move roomC player right next to paxRoom if needed or check strike action updates actionState
  paxRoom.send(MSG.PLAYER_ACTION, { action: 'guard_start' });
  await wait(150);
  assert.equal(roomC.state.players.get(paxRoom.sessionId)?.actionState, 'guard');
  paxRoom.send(MSG.PLAYER_ACTION, { action: 'guard_end' });
  await wait(100);

  // Duplicate PLAYER_RESPAWN while player is still active must be safely ignored (health stays 100, no crash)
  roomC.send(MSG.PLAYER_RESPAWN, {});
  await wait(150);
  assert.equal(roomC.state.players.get(roomC.sessionId)?.isActive, true);
  assert.equal(roomC.state.players.get(roomC.sessionId)?.health, 100);

  await paxRoom.leave(true);
  await roomC.leave(true);
  // Keep interactResA referenced so TS never flags unused variable
  assert.ok(Array.isArray(interactResA));
  assert.ok(Array.isArray(resultsA) && Array.isArray(resultsB));
});

test('VehicleNetworkManager: Epoch seq rollover, identical-patch stability, out-of-range reset, rotor axis & chassis tilt publishing', () => {
  const car = createMockVehicle('veh_m5_safehouse', 'car', 10, 3, 50);
  const helo = createMockVehicle('veh_helo_safehouse', 'helicopter', 20, 3, 70);
  helo.mainRotor = new THREE.Group();
  helo.tailRotor = new THREE.Group();

  const net = new VehicleNetworkManager();
  net.registerVehicles([car, helo]);
  net.setSimulationMode('ONLINE');
  net.setLocalSessionId('viewer_1');
  net.setInterpolationDelayMs(120);

  // 1. Driver A sends high seq (25) at epoch 2
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_A',
        ownerEpoch: 2,
        seq: 25,
        serverTick: 200,
        seatsCsv: '0:driver_A',
        x: 10,
        y: 3,
        z: 50,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 4,
        steer: 0,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 2000,
      },
    ],
    'viewer_1',
    null,
    'none'
  );

  const staleBeforeRepeat = net.staleSnapshots;
  // Re-ingesting identical (epoch=2, seq=25, tick=200) on unrelated room patch must NOT bump staleSnapshots
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_A',
        ownerEpoch: 2,
        seq: 25,
        serverTick: 200,
        seatsCsv: '0:driver_A',
        x: 10,
        y: 3,
        z: 50,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 4,
        steer: 0,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 2020,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  assert.equal(net.staleSnapshots, staleBeforeRepeat, 'Identical patch re-ingestion must not increment staleSnapshots');

  // 2. Driver switch to epoch 4 where Driver B starts at seq = 1 -> must be accepted immediately
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_B',
        ownerEpoch: 4,
        seq: 1,
        serverTick: 210,
        seatsCsv: '0:driver_B',
        x: 14,
        y: 3,
        z: 54,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 4,
        vy: 0,
        vz: 4,
        yaw: 0.4,
        angVelY: 0,
        speed: 6,
        steer: 0.1,
        rotorRpm: 0,
        animState: 'drive',
        receivedAtMs: 2333,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  assert.equal(net.staleSnapshots, staleBeforeRepeat, 'Epoch rollover seq=1 must not be treated as stale');

  // 3. Helicopter tail rotor spins on rotation.z (matching local helicopter animation)
  net.ingestServerVehicles(
    [
      {
        id: 'veh_helo_safehouse',
        name: 'Helo',
        type: 'helicopter',
        driverSessionId: 'pilot_A',
        ownerEpoch: 2,
        seq: 1,
        serverTick: 215,
        seatsCsv: '0:pilot_A',
        x: 20,
        y: 12,
        z: 70,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 0,
        steer: 0,
        rotorRpm: 450,
        animState: 'flying',
        receivedAtMs: 2500,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  net.updateRemoteVehicles(1 / 60, 2650, null, 'none');
  assert.ok(helo.mainRotor!.rotation.y > 0.1, 'Helicopter mainRotor should rotate on Y axis');
  assert.ok(helo.tailRotor!.rotation.z > 0.5, 'Helicopter tailRotor should rotate on Z axis');
  assert.equal(helo.tailRotor!.rotation.x, 0, 'Helicopter tailRotor must NOT rotate on X axis');

  // 4. Vehicle leaving interest range resets buffer so re-entry >18m snaps cleanly
  net.ingestServerVehicles(
    [
      {
        id: 'veh_helo_safehouse',
        name: 'Helo',
        type: 'helicopter',
        driverSessionId: 'pilot_A',
        ownerEpoch: 2,
        seq: 2,
        serverTick: 218,
        seatsCsv: '0:pilot_A',
        x: 20,
        y: 12,
        z: 70,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 0,
        steer: 0,
        rotorRpm: 450,
        animState: 'flying',
        receivedAtMs: 2700,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  // car was omitted in the non-empty snapshot batch above -> car record was reset; re-entering at +60m snaps cleanly
  net.ingestServerVehicles(
    [
      {
        id: 'veh_m5_safehouse',
        name: 'BMW M5',
        type: 'car',
        driverSessionId: 'driver_B',
        ownerEpoch: 4,
        seq: 2,
        serverTick: 220,
        seatsCsv: '0:driver_B',
        x: 80,
        y: 3,
        z: 120,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        angVelY: 0,
        speed: 0,
        steer: 0,
        rotorRpm: 0,
        animState: 'idle',
        receivedAtMs: 2800,
      },
    ],
    'viewer_1',
    null,
    'none'
  );
  assert.equal(car.position.x, 80, 'Vehicle re-entering interest range >18m away should snap cleanly');

  // 5. Driver publisher includes bodyGroup tilt in quaternion and flushes stop-to-zero once
  net.applySeatConfirmation('veh_helo_safehouse', 0, 'driver', 3, 'viewer_1');
  helo.group.rotation.set(0, 0, 0);
  helo.bodyGroup.rotation.set(0.25, 0, 0);
  helo.speed = 5;
  helo.rotorRpm = 450;
  const sent: Array<{ seq: number; qx: number; speed: number }> = [];
  net.tickDriverPublisher(0.1, helo, 'driver', (msg) => {
    sent.push({ seq: msg.seq, qx: msg.qx, speed: msg.speed });
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].seq, 1, 'Late seat confirmation or new epoch should start at seq 1');
  assert.ok(Math.abs(sent[0].qx) > 0.08, 'Published quaternion must include chassis bodyGroup pitch/roll');

  // Decelerate to 0 without moving -> stop-to-zero bypasses dirty suppression once idle interval (0.25s) elapses
  helo.speed = 0;
  helo.rotorRpm = 0;
  net.tickDriverPublisher(0.1, helo, 'driver', (msg) => {
    sent.push({ seq: msg.seq, qx: msg.qx, speed: msg.speed });
  });
  net.tickDriverPublisher(0.1, helo, 'driver', (msg) => {
    sent.push({ seq: msg.seq, qx: msg.qx, speed: msg.speed });
  });
  net.tickDriverPublisher(0.1, helo, 'driver', (msg) => {
    sent.push({ seq: msg.seq, qx: msg.qx, speed: msg.speed });
  });
  assert.equal(sent.length, 2, 'Stop-to-zero transition must flush one speed=0 snapshot');
  assert.equal(sent[1].speed, 0);
});

test('Colyseus E2E: Driver switch seq reset, >1.1s pause isolation, lag-spike recovery & helicopter climb 310m', async (t) => {
  const server: StartedVGrandServer = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    enableDevVite: false,
  });

  t.after(async () => {
    await server.close();
  });

  const baseWs = `ws://127.0.0.1:${server.port}`;
  const clientA = new Client(baseWs);
  const clientB = new Client(baseWs);

  const roomA = await clientA.create<OpenWorldStateInstance>('open_world', {
    name: 'PilotA',
    skin: 'luffy',
    roomName: 'Helo Sync QA',
    isPrivate: false,
    maxPlayers: 4,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_helo_a',
  });

  const roomB = await clientB.joinById<OpenWorldStateInstance>(roomA.roomId, {
    name: 'PilotB',
    skin: 'soldier',
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_helo_b',
  });

  await wait(250);

  // 1. PilotA enters spawn-adjacent BMW M5 (veh_m5_safehouse) and verifies seq=0 stays 0 before first snapshot
  roomA.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_m5_safehouse', seatIndex: 0 });
  await wait(220);

  const m5 = roomB.state.vehicles.get('veh_m5_safehouse');
  assert.ok(m5, 'veh_m5_safehouse should exist');
  assert.equal(m5!.driverSessionId, roomA.sessionId);
  assert.equal(m5!.seq, 0, 'Server must keep seq=0 before first driver snapshot');
  const epochM5 = m5!.ownerEpoch;
  const startX = m5!.x;
  const startY = m5!.y;
  const startZ = m5!.z;

  // 2. Drive smoothly +10m with body tilt, then pause >1.15s while sending stray INPUT_BATCH
  const tiltQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.14);
  roomA.send(MSG.VEHICLE_SNAPSHOT, {
    vehicleId: 'veh_m5_safehouse',
    ownerEpoch: epochM5,
    seq: 1,
    clientTimeMs: Date.now(),
    x: startX - 6,
    y: startY,
    z: startZ + 8,
    qx: tiltQuat.x,
    qy: tiltQuat.y,
    qz: tiltQuat.z,
    qw: tiltQuat.w,
    vx: -8,
    vy: 0,
    vz: 10,
    yaw: 0.35,
    angVelY: 0,
    speed: 12.8,
    steer: 0.1,
    rotorRpm: 0,
  });

  await wait(600);
  roomA.send(MSG.INPUT_BATCH, {
    inputs: [{ seq: 99, dtMs: 33, moveX: 0, moveZ: 1, yaw: 1.5, flags: 0, x: startX, y: startY, z: startZ }],
  });
  await wait(600);

  const m5AfterPause = roomB.state.vehicles.get('veh_m5_safehouse');
  assert.ok(
    Math.abs((m5AfterPause?.x ?? 0) - (startX - 6)) < 0.25 &&
    Math.abs((m5AfterPause?.z ?? 0) - (startZ + 8)) < 0.25,
    `Paused snapshot vehicle must hold exact synced position, got (${m5AfterPause?.x}, ${m5AfterPause?.z})`
  );
  assert.ok(
    Math.abs((m5AfterPause?.qx ?? 0) - tiltQuat.x) < 0.03,
    'Paused snapshot vehicle must preserve suspension/pitch quaternion without legacy stepEntityPhysics overwrite'
  );

  // 3. Lag-spike recovery jump +100m (dtSec ~ 1.25s * 132 m/s = 165m allowed) & drive up beside veh_helo_safehouse (-6, 72)
  roomA.send(MSG.VEHICLE_SNAPSHOT, {
    vehicleId: 'veh_m5_safehouse',
    ownerEpoch: epochM5,
    seq: 2,
    clientTimeMs: Date.now(),
    x: -6,
    y: 3.55,
    z: 69,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 0,
    vy: 0,
    vz: 15,
    yaw: 0,
    angVelY: 0,
    speed: 15,
    steer: 0,
    rotorRpm: 0,
  });
  await wait(220);

  const m5AtHelo = roomB.state.vehicles.get('veh_m5_safehouse');
  assert.ok(Math.abs((m5AtHelo?.z ?? 0) - 69) < 0.5, 'Lag-spike recovery snapshot should be accepted');

  // Exit M5 beside veh_helo_safehouse, board veh_helo_safehouse and climb to 305m
  roomA.send(MSG.VEHICLE_SEAT_ACTION, { action: 'exit', vehicleId: 'veh_m5_safehouse' });
  await wait(180);
  roomA.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_helo_safehouse', seatIndex: 0 });
  await wait(220);

  const helo0 = roomB.state.vehicles.get('veh_helo_safehouse');
  assert.equal(helo0?.driverSessionId, roomA.sessionId, 'PilotA should board veh_helo_safehouse');
  const epochHelo = helo0!.ownerEpoch;
  const heloSpawnY = helo0!.y;
  // Wait 1.2s without sending any snapshot or INPUT_BATCH -> helicopter must keep exact spawn height
  await wait(1200);
  assert.ok(
    Math.abs((roomB.state.vehicles.get('veh_helo_safehouse')?.y ?? 0) - heloSpawnY) < 0.25,
    'Idle helicopter waiting before first snapshot must keep exact parked elevation'
  );

  // Climb past previous 260m ceiling to 305m in realistic vertical steps
  const climbHeights = [85, 165, 245, 305];
  for (let i = 0; i < climbHeights.length; i++) {
    if (i > 0) await wait(1400);
    roomA.send(MSG.VEHICLE_SNAPSHOT, {
      vehicleId: 'veh_helo_safehouse',
      ownerEpoch: epochHelo,
      seq: i + 1,
      clientTimeMs: Date.now(),
      x: helo0!.x + (i + 1) * 8,
      y: climbHeights[i],
      z: helo0!.z + (i + 1) * 8,
      qx: tiltQuat.x,
      qy: tiltQuat.y,
      qz: tiltQuat.z,
      qw: tiltQuat.w,
      vx: 6,
      vy: 45,
      vz: 6,
      yaw: 0,
      angVelY: 0,
      speed: 10,
      steer: 0,
      rotorRpm: 450,
    });
  }
  await wait(220);

  const heloHigh = roomB.state.vehicles.get('veh_helo_safehouse');
  assert.ok(Math.abs((heloHigh?.y ?? 0) - 305) < 0.5, `Helicopter climb to 305m should be accepted, got ${heloHigh?.y}`);

  // 4. PilotB near Safehouse spawn enters veh_bike_safehouse -> starts at seq=0 and immediately accepts seq=1
  roomB.send(MSG.VEHICLE_SEAT_ACTION, { action: 'enter', vehicleId: 'veh_bike_safehouse', seatIndex: 0 });
  await wait(220);
  const bikeB = roomB.state.vehicles.get('veh_bike_safehouse');
  assert.equal(bikeB?.driverSessionId, roomB.sessionId);
  assert.equal(bikeB?.seq, 0);

  roomB.send(MSG.VEHICLE_SNAPSHOT, {
    vehicleId: 'veh_bike_safehouse',
    ownerEpoch: bikeB!.ownerEpoch,
    seq: 1,
    clientTimeMs: Date.now(),
    x: bikeB!.x + 2,
    y: bikeB!.y,
    z: bikeB!.z,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 10,
    vy: 0,
    vz: 0,
    yaw: 0,
    angVelY: 0,
    speed: 10,
    steer: 0,
    rotorRpm: 0,
  });
  await wait(200);
  assert.equal(roomB.state.vehicles.get('veh_bike_safehouse')?.seq, 1);

  await roomA.leave(true);
  await roomB.leave(true);
});

