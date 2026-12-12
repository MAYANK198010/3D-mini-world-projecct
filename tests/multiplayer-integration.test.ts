/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';
import { startVGrandServer, StartedVGrandServer } from '../server';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../src/shared/grid';
import { InputFlag, MSG } from '../src/shared/protocol';
import { OpenWorldStateInstance } from '../src/shared/schemas';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('Colyseus 0.18 multiplayer integration: health, rooms, sync, private code, vehicles, doors, and kick', async (t) => {
  const server: StartedVGrandServer = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    enableDevVite: false,
  });

  t.after(async () => {
    await server.close();
  });

  const baseHttp = `http://127.0.0.1:${server.port}`;
  const baseWs = `ws://127.0.0.1:${server.port}`;

  // 1. Verify /health endpoint
  const healthRes = await fetch(`${baseHttp}/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as { status: string; worldVersion: string; protocolVersion: number };
  assert.equal(health.status, 'ok');
  assert.equal(health.worldVersion, WORLD_VERSION);
  assert.equal(health.protocolVersion, PROTOCOL_VERSION);

  const clientA = new Client(baseWs);
  const clientB = new Client(baseWs);

  // 2. Client A creates a public room
  const roomA = await clientA.create<OpenWorldStateInstance>('open_world', {
    name: 'HostAlice',
    skin: 'luffy',
    roomName: 'Test City Lobby',
    isPrivate: false,
    maxPlayers: 8,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_alice_1234',
  });

  // 3. Verify public room appears in /api/rooms
  const listRes = await fetch(`${baseHttp}/api/rooms`);
  const listJson = (await listRes.json()) as { rooms: Array<{ roomId: string; name: string }> };
  assert.ok(listJson.rooms.some((r) => r.roomId === roomA.roomId));

  // 4. Client B joins the same room
  const roomB = await clientB.joinById<OpenWorldStateInstance>(roomA.roomId, {
    name: 'DriverBob',
    skin: 'soldier',
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_bob_5678',
  });

  await wait(250);
  assert.equal(roomA.state.players.size, 2);
  assert.equal(roomB.state.players.size, 2);

  // 5. Client A sends movement inputs and verifies server processes sequence & moves player
  const startZ = roomA.state.players.get(roomA.sessionId)?.z ?? 0;
  for (let seq = 1; seq <= 8; seq++) {
    roomA.send(MSG.INPUT_BATCH, {
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      inputs: [{ seq, clientTick: seq, moveX: 0, moveZ: 1, yaw: 0, flags: InputFlag.SPRINT }],
    });
  }
  await wait(350);

  const aliceOnServer = roomA.state.players.get(roomA.sessionId);
  const aliceSeenByBob = roomB.state.players.get(roomA.sessionId);
  assert.ok(aliceOnServer, 'Alice missing from roomA state');
  assert.ok(aliceSeenByBob, 'Alice missing from roomB state');
  assert.ok(aliceOnServer!.lastProcessedSeq >= 8, `expected ack >= 8, got ${aliceOnServer!.lastProcessedSeq}`);
  assert.ok(Math.abs(aliceOnServer!.z - startZ) > 0.5, 'Alice should have moved on server');
  assert.ok(Math.abs(aliceSeenByBob!.z - aliceOnServer!.z) < 0.2, 'Bob should receive Alice synced position');

  // 6. Anti-cheat proximity check: remote door toggle >8m away must be rejected, skin change syncs cleanly
  roomA.send(MSG.DOOR_TOGGLE, { doorId: 'door_bank_vault' });
  roomA.send(MSG.SKIN_CHANGE, { skin: 'luffy_wano' });
  await wait(200);
  assert.equal(roomB.state.doors.get('door_bank_vault')?.isOpen, false);
  assert.equal(roomB.state.players.get(roomA.sessionId)?.skin, 'luffy_wano');

  // 7. Vehicle ownership exclusivity & live vehicle movement sync (Alice boards & drives Safehouse BMW M5, Bob sees it move & cannot steal it)
  roomA.send(MSG.VEHICLE_ACTION, { action: 'enter', vehicleId: 'veh_m5_safehouse' });
  await wait(200);
  assert.equal(roomA.state.vehicles.get('veh_m5_safehouse')?.driverSessionId, roomA.sessionId);
  assert.equal(roomB.state.vehicles.get('veh_m5_safehouse')?.driverSessionId, roomA.sessionId);
  roomB.send(MSG.VEHICLE_ACTION, { action: 'enter', vehicleId: 'veh_m5_safehouse' });
  await wait(150);
  assert.equal(roomA.state.vehicles.get('veh_m5_safehouse')?.driverSessionId, roomA.sessionId);

  const carStartZ = roomB.state.vehicles.get('veh_m5_safehouse')?.z ?? 58;
  for (let seq = 9; seq <= 20; seq++) {
    roomA.send(MSG.INPUT_BATCH, {
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      inputs: [{ seq, clientTick: seq, moveX: 0, moveZ: 1, yaw: Math.PI, flags: 0 }],
    });
  }
  await wait(350);
  const carEndZ = roomB.state.vehicles.get('veh_m5_safehouse')?.z ?? 58;
  assert.ok(Math.abs(carEndZ - carStartZ) > 0.5, `Bob should see Alice's BMW M5 move (start=${carStartZ}, end=${carEndZ})`);

  // 8. Host kick removes Bob cleanly
  let bobLeftCode: number | null = null;
  roomB.onLeave((code) => {
    bobLeftCode = code;
  });
  roomA.send(MSG.ADMIN_KICK, { targetSessionId: roomB.sessionId });
  await wait(250);
  assert.notEqual(bobLeftCode, null, 'Bob should have been kicked by host');

  await roomA.leave(true);

  // 9. Private room code enforcement
  const privRoom = await clientA.create<OpenWorldStateInstance>('open_world', {
    name: 'PrivateHost',
    skin: 'luffy_wano',
    roomName: 'Secret Squad',
    isPrivate: true,
    maxPlayers: 4,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_priv_1',
  });
  await wait(150);
  const realCode = privRoom.state.roomCode;
  assert.equal(realCode.length, 6);

  // Wrong code must fail
  await assert.rejects(
    () =>
      clientB.joinById(privRoom.roomId, {
        name: 'Intruder',
        skin: 'maxim',
        roomCode: 'WRONG1',
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: 'tok_priv_2',
      }),
    /Invalid private room code/i
  );

  // Correct code succeeds
  const privJoined = await clientB.joinById<OpenWorldStateInstance>(privRoom.roomId, {
    name: 'Friend',
    skin: 'maxim',
    roomCode: realCode,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'tok_priv_2',
  });
  await wait(150);
  assert.equal(privJoined.state.players.size, 2);

  await privJoined.leave(true);
  await privRoom.leave(true);
});

test('Render Free capacity caps enforce 4 players/room, 2 rooms, 8 global connections, and strict production origins', async (t) => {
  const server: StartedVGrandServer = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'production',
    allowedOrigins: ['https://vgrand.uiapp.in'],
    enableDevVite: false,
    maxGlobalConnections: 8,
    maxRooms: 2,
    defaultMaxPlayersPerRoom: 4,
    hardMaxPlayersPerRoom: 4,
    emptyRoomGraceSeconds: 5,
    reconnectGraceSeconds: 5,
  });

  t.after(async () => {
    await server.close();
  });

  const baseHttp = `http://127.0.0.1:${server.port}`;
  const baseWs = `ws://127.0.0.1:${server.port}`;

  // 1. Health reports Render Free capacity caps
  const healthRes = await fetch(`${baseHttp}/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as {
    status: string;
    maxRooms: number;
    maxGlobalConnections: number;
    maxPlayersPerRoom: number;
    hardMaxPlayersPerRoom: number;
  };
  assert.equal(health.status, 'ok');
  assert.equal(health.maxRooms, 2);
  assert.equal(health.maxGlobalConnections, 8);
  assert.equal(health.maxPlayersPerRoom, 4);
  assert.equal(health.hardMaxPlayersPerRoom, 4);

  // 2. Strict production CORS/Origin enforcement
  const allowedRes = await fetch(`${baseHttp}/api/rooms`, {
    headers: { Origin: 'https://vgrand.uiapp.in' },
  });
  assert.equal(allowedRes.status, 200);
  assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'https://vgrand.uiapp.in');

  const blockedRes = await fetch(`${baseHttp}/api/rooms`, {
    headers: { Origin: 'https://unauthorized.example.com' },
  });
  assert.equal(blockedRes.status, 403);

  // 3. Room 1 clamps maxPlayers to 4 even if client requests 16
  const client = new Client(baseWs);
  const openRooms: Array<{ leave: (consented?: boolean) => Promise<number> }> = [];
  t.after(async () => {
    for (const r of openRooms) {
      await r.leave(true).catch(() => {});
    }
  });

  const r1p1 = await client.create<OpenWorldStateInstance>('open_world', {
    name: 'R1P1',
    maxPlayers: 16,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'cap_r1_1',
  });
  openRooms.push(r1p1);
  await wait(150);
  assert.equal(r1p1.state.maxPlayers, 4);

  for (let i = 2; i <= 4; i++) {
    const joined = await client.joinById<OpenWorldStateInstance>(r1p1.roomId, {
      name: `R1P${i}`,
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: `cap_r1_${i}`,
    });
    openRooms.push(joined);
  }

  // 5th player into Room 1 must be rejected (4-player per-room cap)
  await assert.rejects(() =>
    client.joinById<OpenWorldStateInstance>(r1p1.roomId, {
      name: 'R1P5',
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: 'cap_r1_5',
    })
  );

  // 4. Room 2 succeeds (2 rooms total) and fills to 4 players (8 global connections total)
  const r2p1 = await client.create<OpenWorldStateInstance>('open_world', {
    name: 'R2P1',
    maxPlayers: 4,
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: 'cap_r2_1',
  });
  openRooms.push(r2p1);

  // 3rd room must be rejected by MAX_ROOMS=2 guard
  await assert.rejects(() =>
    client.create<OpenWorldStateInstance>('open_world', {
      name: 'R3P1',
      maxPlayers: 4,
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: 'cap_r3_1',
    })
  );

  for (let i = 2; i <= 4; i++) {
    const joined = await client.joinById<OpenWorldStateInstance>(r2p1.roomId, {
      name: `R2P${i}`,
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: `cap_r2_${i}`,
    });
    openRooms.push(joined);
  }

  // Verify live /health reflects 2 rooms & 8 active players
  const fullHealthRes = await fetch(`${baseHttp}/health`);
  const fullHealth = (await fullHealthRes.json()) as { rooms: number; players: number };
  assert.equal(fullHealth.rooms, 2);
  assert.equal(fullHealth.players, 8);

  // 9th global connection must be rejected by MAX_GLOBAL_CONNECTIONS=8
  await assert.rejects(() =>
    client.joinOrCreate<OpenWorldStateInstance>('open_world', {
      name: 'Overflow9',
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: 'cap_overflow_9',
    })
  );
});

