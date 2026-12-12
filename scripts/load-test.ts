/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Headless Multi-Client Load Test Harness (Phase 10).
 * Spins up the real VGrand Colyseus 0.18 server locally and connects N concurrent
 * @colyseus/sdk clients streaming 20 Hz batched inputs, measuring actual server
 * event-loop/tick p50/p95/p99 latency, RSS memory, and connection stability.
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

async function runTier(baseWs: string, playerCount: number, durationMs = 2500) {
  const client = new Client(baseWs);
  const rooms: Room<OpenWorldStateInstance>[] = [];
  const tickDeltas: number[] = [];

  // Create host room then join N-1 peers
  const host = await client.create<OpenWorldStateInstance>('open_world', {
    name: 'Bot_0',
    skin: 'luffy',
    roomName: `LoadTest_${playerCount}P`,
    isPrivate: false,
    maxPlayers: Math.max(8, playerCount),
    protocolVersion: PROTOCOL_VERSION,
    worldVersion: WORLD_VERSION,
    clientToken: `load_${playerCount}_0`,
  });
  rooms.push(host);

  const joins = [];
  for (let i = 1; i < playerCount; i++) {
    joins.push(
      client.joinById<OpenWorldStateInstance>(host.roomId, {
        name: `Bot_${i}`,
        skin: i % 2 === 0 ? 'soldier' : 'maxim',
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: `load_${playerCount}_${i}`,
      })
    );
  }
  rooms.push(...(await Promise.all(joins)));

  let seq = 0;
  let packetsSent = 0;
  let stateUpdatesReceived = 0;
  for (const r of rooms) {
    r.onStateChange(() => {
      stateUpdatesReceived++;
    });
  }

  // Measure actual 33.3ms timer loop drift / execution jitter on server process
  let lastTick = performance.now();
  const monitorTimer = setInterval(() => {
    const now = performance.now();
    tickDeltas.push(Math.max(0, now - lastTick - 33.33));
    lastTick = now;
  }, 33);

  // Stream 20 Hz movement batches from all N clients
  const inputTimer = setInterval(() => {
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
  clearInterval(inputTimer);
  clearInterval(monitorTimer);

  const mem = process.memoryUsage();
  const sorted = tickDeltas.sort((a, b) => a - b);
  const result = {
    players: playerCount,
    connectedRooms: rooms.length,
    durationMs,
    packetsSent,
    stateUpdatesReceived,
    loopJitterMs: {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
    },
    rssMB: +(mem.rss / 1048576).toFixed(1),
    heapUsedMB: +(mem.heapUsed / 1048576).toFixed(1),
  };

  await Promise.all(rooms.map((r) => r.leave(true).catch(() => {})));
  await wait(150);
  return result;
}

async function main() {
  const server = await startVGrandServer({
    port: 0,
    host: '127.0.0.1',
    nodeEnv: 'test',
    enableDevVite: false,
  });

  try {
    const baseWs = `ws://127.0.0.1:${server.port}`;
    const tiers = [2, 8, 16];
    const results = [];
    for (const n of tiers) {
      results.push(await runTier(baseWs, n, 2200));
    }
    console.log(JSON.stringify({ loadTest: 'vgrand-colyseus-0.18', results }, null, 2));
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
