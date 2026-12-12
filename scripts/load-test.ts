/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Headless Multi-Client Load & Netcode Benchmark Harness (Phase 15).
 * Spins up the real VGrand Colyseus 0.18 server configured to Render Free limits
 * (4 players/room, 2 rooms, 8 global connections, 12 Hz patches, 30 Hz sim)
 * and benchmarks 1, 2, 4 (1 room) and 8 (2 rooms x 4) active players streaming
 * 20 Hz batched inputs, plus an idle-suppression tier.
 */

import { performance } from 'node:perf_hooks';
import { Client, Room } from '@colyseus/sdk';
import { startVGrandServer } from '../server';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../src/shared/grid';
import { InputFlag, MSG } from '../src/shared/protocol';
import { OpenWorldStateInstance } from '../src/shared/schemas';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return +sorted[idx].toFixed(2);
}

interface HealthSnapshot {
  rooms: number;
  players: number;
  simHz: number;
  patchHz: number;
  cpuPercent: number;
  eventLoopDelayMs: { p50: number; p95: number; max: number };
  simTickMs: { p50: number; p95: number };
  missedTicks: number;
  messagesPerSec: number;
  suppressedSchemaWrites: number;
  memoryMB: { rss: number; heapUsed: number };
}

async function runTier(
  baseWs: string,
  baseHttp: string,
  totalPlayers: number,
  roomCount: number,
  durationMs = 2500,
  idleMode = false
) {
  const client = new Client(baseWs);
  const rooms: Room<OpenWorldStateInstance>[] = [];
  const tickDeltas: number[] = [];

  const perRoom = Math.ceil(totalPlayers / roomCount);
  let created = 0;

  for (let rIdx = 0; rIdx < roomCount; rIdx++) {
    const countForThisRoom = Math.min(perRoom, totalPlayers - created);
    if (countForThisRoom <= 0) break;

    const host = await client.create<OpenWorldStateInstance>('open_world', {
      name: `Bot_${rIdx}_0`,
      skin: 'luffy',
      roomName: `Bench_${totalPlayers}P_R${rIdx}`,
      isPrivate: false,
      maxPlayers: 4,
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      clientToken: `bench_${totalPlayers}_${rIdx}_0_${idleMode ? 'idle' : 'act'}`,
    });
    rooms.push(host);
    created++;

    const joins: Promise<Room<OpenWorldStateInstance>>[] = [];
    for (let i = 1; i < countForThisRoom; i++) {
      joins.push(
        client.joinById<OpenWorldStateInstance>(host.roomId, {
          name: `Bot_${rIdx}_${i}`,
          skin: i % 2 === 0 ? 'soldier' : 'maxim',
          protocolVersion: PROTOCOL_VERSION,
          worldVersion: WORLD_VERSION,
          clientToken: `bench_${totalPlayers}_${rIdx}_${i}_${idleMode ? 'idle' : 'act'}`,
        })
      );
      created++;
    }
    if (joins.length > 0) {
      rooms.push(...(await Promise.all(joins)));
    }
  }

  let seq = 0;
  let packetsSent = 0;
  let stateUpdatesReceived = 0;
  for (const r of rooms) {
    r.onStateChange(() => {
      stateUpdatesReceived++;
    });
  }

  let lastTick = performance.now();
  const monitorTimer = setInterval(() => {
    const now = performance.now();
    tickDeltas.push(Math.max(0, now - lastTick - 33.33));
    lastTick = now;
  }, 33);

  const inputTimer = idleMode
    ? null
    : setInterval(() => {
        seq++;
        for (let i = 0; i < rooms.length; i++) {
          const yaw = (seq * 0.08 + i) % (Math.PI * 2);
          rooms[i].send(MSG.INPUT_BATCH, {
            protocolVersion: PROTOCOL_VERSION,
            worldVersion: WORLD_VERSION,
            inputs: [
              {
                seq,
                clientTick: seq,
                moveX: Math.sin(yaw),
                moveZ: Math.cos(yaw),
                yaw,
                flags: i % 3 === 0 ? InputFlag.SPRINT : 0,
              },
            ],
          });
          packetsSent++;
        }
      }, 50);

  await wait(durationMs);

  // Sample real /health server telemetry while rooms & clients are active
  const healthRes = await fetch(`${baseHttp}/health`);
  const health = (await healthRes.json()) as HealthSnapshot;

  if (inputTimer) clearInterval(inputTimer);
  clearInterval(monitorTimer);

  const sorted = tickDeltas.sort((a, b) => a - b);
  const result = {
    label: idleMode ? `${totalPlayers}P_${roomCount}R_idle` : `${totalPlayers}P_${roomCount}R_active`,
    players: totalPlayers,
    rooms: roomCount,
    durationMs,
    packetsSent,
    stateUpdatesReceived,
    patchesPerClientPerSec: +(stateUpdatesReceived / Math.max(1, totalPlayers) / (durationMs / 1000)).toFixed(1),
    loopJitterMs: {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
    },
    server: {
      simHz: health.simHz,
      patchHz: health.patchHz,
      simTickMs: health.simTickMs,
      eventLoopDelayMs: health.eventLoopDelayMs,
      missedTicks: health.missedTicks,
      messagesPerSec: health.messagesPerSec,
      suppressedSchemaWrites: health.suppressedSchemaWrites,
      cpuPercent: health.cpuPercent,
      memoryMB: health.memoryMB,
    },
  };

  await Promise.all(rooms.map((r) => r.leave(true).catch(() => {})));
  await wait(200);
  return result;
}

async function main() {
  const server = await startVGrandServer({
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
  });

  try {
    const baseWs = `ws://127.0.0.1:${server.port}`;
    const baseHttp = `http://127.0.0.1:${server.port}`;
    const results = [];
    results.push(await runTier(baseWs, baseHttp, 1, 1, 2000, false));
    results.push(await runTier(baseWs, baseHttp, 2, 1, 2200, false));
    results.push(await runTier(baseWs, baseHttp, 4, 1, 2400, false));
    results.push(await runTier(baseWs, baseHttp, 4, 1, 2000, true));
    results.push(await runTier(baseWs, baseHttp, 8, 2, 2600, false));

    console.log(JSON.stringify({ loadTest: 'vgrand-colyseus-0.18-render-free', results }, null, 2));
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
