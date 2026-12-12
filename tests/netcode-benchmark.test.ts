/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, Room } from '@colyseus/sdk';
import { startVGrandServer } from '../server';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../src/shared/grid';
import {
  computeAdaptiveInterpolationDelayMs,
  InputFlag,
  MAX_INTERPOLATION_DELAY_MS,
  MIN_INTERPOLATION_DELAY_MS,
  MSG,
  PongMessage,
} from '../src/shared/protocol';
import { OpenWorldStateInstance } from '../src/shared/schemas';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('Adaptive interpolation delay scales with patch rate and jitter within 140-260ms bounds', () => {
  const steady12Hz = computeAdaptiveInterpolationDelayMs(12, 0);
  assert.ok(steady12Hz >= 150 && steady12Hz <= 170, `expected 150..170ms, got ${steady12Hz}`);

  const moderateJitter = computeAdaptiveInterpolationDelayMs(12, 20);
  assert.ok(moderateJitter > steady12Hz && moderateJitter <= 220);

  const extremeJitter = computeAdaptiveInterpolationDelayMs(12, 120);
  assert.equal(extremeJitter, MAX_INTERPOLATION_DELAY_MS);

  const highPatchSteady = computeAdaptiveInterpolationDelayMs(30, 0);
  assert.equal(highPatchSteady, MIN_INTERPOLATION_DELAY_MS);
});

test('Server /health telemetry, idle schema suppression, latency tiers (30-400ms RTT), and 8-client/2-room Render Free scale', async () => {
  const srv = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    enableDevVite: false,
    maxGlobalConnections: 8,
    maxRooms: 2,
    defaultMaxPlayersPerRoom: 4,
    hardMaxPlayersPerRoom: 4,
    serverPatchHz: 12,
    emptyRoomGraceSeconds: 1,
    reconnectGraceSeconds: 5,
  });

  const wsUrl = `ws://127.0.0.1:${srv.port}`;
  const httpUrl = `http://127.0.0.1:${srv.port}`;
  const client = new Client(wsUrl);

  try {
    // 1. PONG metadata + idle schema suppression + /health operational telemetry
    const idleRoom = await client.create<OpenWorldStateInstance>('open_world', {
      name: 'IdleProbe',
      skin: 'luffy',
      roomName: 'IdleBench',
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: 'tok_idle_probe_1',
    });

    const pongPromise = new Promise<PongMessage>((resolve) => {
      idleRoom.onMessage(MSG.PONG, (msg: PongMessage) => {
        resolve(msg);
      });
    });
    idleRoom.send(MSG.PING, { clientTime: Date.now() });
    const pong = await pongPromise;
    await wait(650);

    assert.equal(pong.patchHz, 12);
    assert.equal(pong.simHz, 30);

    const idleHealthRes = await fetch(`${httpUrl}/health`);
    assert.equal(idleHealthRes.status, 200);
    const idleHealth = (await idleHealthRes.json()) as {
      status: string;
      simHz: number;
      patchHz: number;
      eventLoopDelayMs: { p50: number; p95: number; max: number };
      simTickMs: { p50: number; p95: number };
      missedTicks: number;
      suppressedSchemaWrites: number;
      memoryMB: { rss: number; heapUsed: number };
    };
    assert.equal(idleHealth.status, 'ok');
    assert.equal(idleHealth.simHz, 30);
    assert.equal(idleHealth.patchHz, 12);
    assert.ok(idleHealth.eventLoopDelayMs.p95 >= 0);
    assert.ok(idleHealth.simTickMs.p95 < 33.3);
    assert.ok(
      idleHealth.suppressedSchemaWrites > 0,
      `Expected idle schema write suppression > 0, got ${idleHealth.suppressedSchemaWrites}`
    );
    assert.ok(idleHealth.memoryMB.rss < 512);

    // 2. Simulated RTT tiers (30ms, 100ms, 150ms, 250ms, 400ms) + jittered batches
    const startPlayer = idleRoom.state.players.get(idleRoom.sessionId);
    assert.ok(startPlayer, 'Local player state should exist');
    const startZ = startPlayer!.z;

    const rttTiersMs = [30, 100, 150, 250, 400];
    let seq = 0;
    for (const rttMs of rttTiersMs) {
      const oneWayMs = Math.round(rttMs / 2);
      const jitterMs = Math.round((rttMs % 40) * 0.35);
      const batch = [];
      for (let k = 0; k < 3; k++) {
        seq++;
        batch.push({
          seq,
          clientTick: seq,
          moveX: 0,
          moveZ: 1,
          yaw: 0,
          flags: InputFlag.SPRINT,
        });
      }
      await wait(Math.min(180, oneWayMs + jitterMs));
      idleRoom.send(MSG.INPUT_BATCH, {
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        inputs: batch,
      });
    }

    await wait(350);
    const endPlayer = idleRoom.state.players.get(idleRoom.sessionId);
    assert.ok(endPlayer);
    assert.equal(endPlayer!.lastProcessedSeq, seq);
    assert.ok(endPlayer!.z > startZ + 1.5, 'Expected authoritative forward displacement');

    await idleRoom.leave(true);
    await wait(200);

    // 3. Full Render Free scale: 8 concurrent players across 2 rooms (4 + 4) + 9th rejected
    const activeRooms: Room<OpenWorldStateInstance>[] = [];
    try {
      const r1Host = await client.create<OpenWorldStateInstance>('open_world', {
        name: 'R1_Host',
        skin: 'luffy',
        roomName: 'RenderRoom1',
        maxPlayers: 4,
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: 'cap_r1_0',
      });
      activeRooms.push(r1Host);
      for (let i = 1; i < 4; i++) {
        activeRooms.push(
          await client.joinById<OpenWorldStateInstance>(r1Host.roomId, {
            name: `R1_P${i}`,
            skin: 'maxim',
            protocolVersion: PROTOCOL_VERSION,
            worldVersion: WORLD_VERSION,
            clientToken: `cap_r1_${i}`,
          })
        );
      }

      const r2Host = await client.create<OpenWorldStateInstance>('open_world', {
        name: 'R2_Host',
        skin: 'soldier',
        roomName: 'RenderRoom2',
        maxPlayers: 4,
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: 'cap_r2_0',
      });
      activeRooms.push(r2Host);
      for (let i = 1; i < 4; i++) {
        activeRooms.push(
          await client.joinById<OpenWorldStateInstance>(r2Host.roomId, {
            name: `R2_P${i}`,
            skin: 'luffy_wano',
            protocolVersion: PROTOCOL_VERSION,
            worldVersion: WORLD_VERSION,
            clientToken: `cap_r2_${i}`,
          })
        );
      }

      assert.equal(activeRooms.length, 8);

      await assert.rejects(() =>
        client.joinOrCreate<OpenWorldStateInstance>('open_world', {
          name: 'OverflowPlayer',
          skin: 'classic',
          protocolVersion: PROTOCOL_VERSION,
          worldVersion: WORLD_VERSION,
          clientToken: 'cap_overflow_9',
        })
      );

      for (let step = 1; step <= 4; step++) {
        for (let i = 0; i < activeRooms.length; i++) {
          activeRooms[i].send(MSG.INPUT_BATCH, {
            protocolVersion: PROTOCOL_VERSION,
            worldVersion: WORLD_VERSION,
            inputs: [
              {
                seq: step,
                clientTick: step,
                moveX: 0.25,
                moveZ: 0.85,
                yaw: i * 0.5,
                flags: 0,
              },
            ],
          });
        }
        await wait(55);
      }

      await wait(200);
      const scaleHealthRes = await fetch(`${httpUrl}/health`);
      const scaleHealth = (await scaleHealthRes.json()) as {
        rooms: number;
        players: number;
        simTickMs: { p95: number };
      };
      assert.equal(scaleHealth.rooms, 2);
      assert.equal(scaleHealth.players, 8);
      assert.ok(scaleHealth.simTickMs.p95 < 33.3);
    } finally {
      await Promise.all(activeRooms.map((r) => r.leave(true).catch(() => {})));
      await wait(150);
    }
  } finally {
    await srv.close();
  }
});
