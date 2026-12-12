/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import express from 'express';
import { AuthContext, Server, ServerError, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  getActiveRoomsDiagnostics,
  OpenWorldRoom,
  setActiveRoomServerConfig,
} from './server/rooms/OpenWorldRoom';
import { isOriginAllowed, loadServerConfig, logJson, ServerConfig } from './server/config';
import { PROTOCOL_VERSION, WORLD_VERSION } from './src/shared/grid';
import { sanitizeRoomCode, SIM_TICK_HZ } from './src/shared/protocol';

const originalInvokeMethod = matchMaker.controller.invokeMethod.bind(matchMaker.controller);

export interface StartedVGrandServer {
  gameServer: Server;
  config: ServerConfig;
  port: number;
  close: () => Promise<void>;
}

/**
 * Builds and starts the Express + Colyseus 0.18 multiplayer server.
 * - Production headless mode (Render Free 0.1 CPU / 512 MB RAM): binds 0.0.0.0:$PORT, skips Vite,
 *   disables WS perMessageDeflate, caps frames at 8 KB, enforces strict ALLOWED_ORIGINS, and
 *   enforces global connection / room / per-room player limits (default 8 / 2 / 4).
 * - Local dev mode (`npm run dev`): mounts Vite dev middleware on port 3000 for multi-tab testing.
 */
export async function startVGrandServer(
  overrides: Partial<ServerConfig> = {}
): Promise<StartedVGrandServer> {
  const config: ServerConfig = { ...loadServerConfig(), ...overrides };
  setActiveRoomServerConfig(config);

  const eventLoopMonitor = monitorEventLoopDelay({ resolution: 10 });
  eventLoopMonitor.enable();
  let lastCpuUsage = process.cpuUsage();
  let lastCpuSampleMs = performance.now();

  // Enforce strict CORS & origin allowlist on Colyseus 0.18 native /matchmake/* routes
  matchMaker.controller.getCorsHeaders = (headers: Headers): Record<string, string> => {
    const origin = headers.get('origin') || undefined;
    if (origin && isOriginAllowed(origin, config)) {
      return {
        'Access-Control-Allow-Origin': origin,
        Vary: 'Origin',
      };
    }
    return {};
  };

  // Enforce Render Free capacity caps (MAX_GLOBAL_CONNECTIONS, MAX_ROOMS) and origin policy
  // natively inside Colyseus matchMaker before any room is spawned or seat is reserved.
  matchMaker.controller.invokeMethod = async (
    method: string,
    roomName: string,
    clientOptions?: Record<string, unknown>,
    authOptions?: AuthContext
  ) => {
    const origin =
      authOptions?.headers && typeof authOptions.headers.get === 'function'
        ? authOptions.headers.get('origin') || undefined
        : undefined;
    if (origin && !isOriginAllowed(origin, config)) {
      throw new ServerError(403, 'Origin not permitted');
    }

    const rooms = await matchMaker.query({ name: 'open_world' });
    const activePlayers = rooms.reduce((sum, r) => sum + (r.clients || 0), 0);
    if (activePlayers >= config.maxGlobalConnections) {
      throw new ServerError(503, 'Server at capacity. Play Single-Player or retry shortly.');
    }

    const wantsNewRoom =
      method === 'create' ||
      (method === 'joinOrCreate' &&
        !rooms.some((r) => {
          const meta = (r.metadata || {}) as Record<string, unknown>;
          return !meta.isPrivate && !r.locked && r.clients < r.maxClients;
        }));

    if (wantsNewRoom && rooms.length >= config.maxRooms) {
      throw new ServerError(503, 'Maximum room limit reached. Join an existing room instead.');
    }

    return originalInvokeMethod(method, roomName, clientOptions, authOptions);
  };

  const transport = new WebSocketTransport({
    pingInterval: config.wsPingIntervalMs,
    pingMaxRetries: config.wsPingMaxRetries,
    maxPayload: 8 * 1024, // 8 KB hard WS frame cap
    perMessageDeflate: false, // Zero zlib CPU/RAM overhead on 0.1 CPU / 512 MB RAM
    verifyClient: (info, cb) => {
      if (!isOriginAllowed(info.origin, config)) {
        cb(false, 403, 'Forbidden Origin');
        return;
      }
      // Defense-in-depth WebSocket connection cap before upgrade completes
      const wssRef = (transport as unknown as { wss?: { clients?: Set<unknown> } }).wss;
      const wsClients = wssRef?.clients?.size ?? 0;
      if (wsClients >= config.maxGlobalConnections) {
        cb(false, 503, 'Server at capacity');
        return;
      }
      cb(true, 200, 'OK');
    },
  });

  const gameServer = new Server({
    transport,
    greet: false,
    express: async (app) => {
      app.disable('x-powered-by');
      app.set('trust proxy', 1);
      app.use(express.json({ limit: '16kb' }));

      // Security headers + strict CORS / Origin allowlist middleware
      app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');

        const origin = req.headers.origin;
        if (origin && isOriginAllowed(origin, config)) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        }
        if (req.method === 'OPTIONS') {
          if (origin && !isOriginAllowed(origin, config)) {
            res.status(403).end();
            return;
          }
          res.status(204).end();
          return;
        }
        next();
      });

      // Health & operational telemetry endpoint for Render / Docker / uptime probes
      app.get('/health', async (_req, res) => {
        try {
          const rooms = await matchMaker.query({ name: 'open_world' });
          const activePlayers = rooms.reduce((sum, r) => sum + (r.clients || 0), 0);
          const mem = process.memoryUsage();
          const roomDiag = getActiveRoomsDiagnostics();

          const nowMs = performance.now();
          const wallMs = Math.max(1, nowMs - lastCpuSampleMs);
          const cpuDelta = process.cpuUsage(lastCpuUsage);
          lastCpuUsage = process.cpuUsage();
          lastCpuSampleMs = nowMs;
          const cpuMs = (cpuDelta.user + cpuDelta.system) / 1000;
          const cpuPercent = +Math.min(100, (cpuMs / wallMs) * 100).toFixed(1);

          const eldP50 = Number.isFinite(eventLoopMonitor.percentile(50))
            ? +(eventLoopMonitor.percentile(50) / 1e6).toFixed(2)
            : 0;
          const eldP95 = Number.isFinite(eventLoopMonitor.percentile(95))
            ? +(eventLoopMonitor.percentile(95) / 1e6).toFixed(2)
            : 0;
          const eldMax = Number.isFinite(eventLoopMonitor.max)
            ? +(eventLoopMonitor.max / 1e6).toFixed(2)
            : 0;

          res.status(200).json({
            status: 'ok',
            service: 'vgrand-multiplayer',
            worldVersion: WORLD_VERSION,
            protocolVersion: PROTOCOL_VERSION,
            uptimeSec: Math.round(process.uptime()),
            rooms: rooms.length,
            maxRooms: config.maxRooms,
            players: activePlayers,
            maxPlayersPerRoom: config.defaultMaxPlayersPerRoom,
            hardMaxPlayersPerRoom: config.hardMaxPlayersPerRoom,
            maxGlobalConnections: config.maxGlobalConnections,
            simHz: SIM_TICK_HZ,
            patchHz: config.serverPatchHz,
            cpuPercent,
            eventLoopDelayMs: {
              p50: eldP50,
              p95: eldP95,
              max: eldMax,
            },
            simTickMs: {
              p50: roomDiag.tickP50Ms,
              p95: roomDiag.tickP95Ms,
            },
            missedTicks: roomDiag.missedTicks,
            messagesPerSec: roomDiag.messagesPerSec,
            suppressedSchemaWrites: roomDiag.suppressedSchemaWrites,
            memoryMB: {
              rss: +(mem.rss / 1048576).toFixed(1),
              heapUsed: +(mem.heapUsed / 1048576).toFixed(1),
            },
          });
        } catch (err) {
          logJson('error', 'health_check_failed', { error: String(err) });
          res.status(503).json({ status: 'degraded' });
        }
      });

      // Public room discovery endpoint (excludes private rooms except by explicit code lookup)
      app.get('/api/rooms', async (req, res) => {
        const origin = req.headers.origin;
        if (origin && !isOriginAllowed(origin, config)) {
          res.status(403).json({ error: 'Origin not permitted' });
          return;
        }
        try {
          const codeFilter = sanitizeRoomCode(req.query.code);
          const rooms = await matchMaker.query({ name: 'open_world' });
          const list = rooms
            .filter((r) => {
              const meta = (r.metadata || {}) as Record<string, unknown>;
              if (codeFilter) {
                return String(meta.roomCode || '') === codeFilter;
              }
              return !meta.isPrivate && !r.locked;
            })
            .map((r) => {
              const meta = (r.metadata || {}) as Record<string, unknown>;
              return {
                roomId: r.roomId,
                name: String(meta.name || 'VGrand Open World'),
                isPrivate: Boolean(meta.isPrivate),
                players: r.clients,
                maxPlayers: r.maxClients,
                hostName: String(meta.hostName || 'Host'),
              };
            });

          res.json({
            protocolVersion: PROTOCOL_VERSION,
            worldVersion: WORLD_VERSION,
            rooms: list,
          });
        } catch (err) {
          logJson('error', 'room_query_failed', { error: String(err) });
          res.status(500).json({ error: 'Unable to query active rooms' });
        }
      });

      // Global overload protection & strict origin check before Colyseus matchmaking routes
      app.use('/matchmake', async (req, res, next) => {
        const origin = req.headers.origin;
        if (origin && !isOriginAllowed(origin, config)) {
          res.status(403).json({ error: 'Origin not permitted' });
          return;
        }
        try {
          const rooms = await matchMaker.query({ name: 'open_world' });
          const activePlayers = rooms.reduce((sum, r) => sum + (r.clients || 0), 0);
          if (activePlayers >= config.maxGlobalConnections) {
            res.status(503).json({
              error: 'Server at capacity. Play Single-Player or retry shortly.',
            });
            return;
          }
          const wantsNewRoom =
            req.path.includes('/create') ||
            (req.path.includes('/joinOrCreate') &&
              !rooms.some((r) => {
                const meta = (r.metadata || {}) as Record<string, unknown>;
                return !meta.isPrivate && !r.locked && r.clients < r.maxClients;
              }));
          if (wantsNewRoom && rooms.length >= config.maxRooms) {
            res.status(503).json({
              error: 'Maximum room limit reached. Join an existing room instead.',
            });
            return;
          }
          next();
        } catch {
          next();
        }
      });

      // Mount Vite dev middleware only in local development; keep Render backend strictly headless
      if (config.enableDevVite) {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else if (config.nodeEnv === 'production') {
        const distDir = path.resolve(process.cwd(), 'dist');
        if (fs.existsSync(distDir) && process.env.DISABLE_VITE_MIDDLEWARE !== 'true') {
          app.use(express.static(distDir, { maxAge: '1h' }));
          app.get('*', (req, res, next) => {
            if (
              req.path.startsWith('/matchmake') ||
              req.path.startsWith('/api') ||
              req.path === '/health'
            ) {
              return next();
            }
            res.sendFile(path.join(distDir, 'index.html'));
          });
        } else {
          app.get('/', (_req, res) => {
            res.status(200).json({
              service: 'vgrand-multiplayer',
              status: 'ok',
              health: '/health',
            });
          });
        }
      }
    },
  });

  gameServer.define('open_world', OpenWorldRoom).filterBy(['roomCode']);
  await gameServer.listen(config.port, config.host);

  const addr = transport.server?.address();
  const boundPort = typeof addr === 'object' && addr && 'port' in addr ? addr.port : config.port;

  if (config.nodeEnv !== 'test') {
    logJson('info', 'server_started', {
      host: config.host,
      port: boundPort,
      nodeEnv: config.nodeEnv,
      devVite: config.enableDevVite,
      worldVersion: WORLD_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      maxGlobalConnections: config.maxGlobalConnections,
      maxRooms: config.maxRooms,
      maxPlayersPerRoom: config.defaultMaxPlayersPerRoom,
      hardMaxPlayersPerRoom: config.hardMaxPlayersPerRoom,
      patchHz: config.serverPatchHz,
    });
  }

  return {
    gameServer,
    config,
    port: boundPort,
    close: async () => {
      eventLoopMonitor.disable();
      await gameServer.gracefullyShutdown(false);
    },
  };
}

/**
 * CLI bootstrapper shared by direct `tsx server.ts` execution and `npm run start:server`.
 */
export async function bootVGrandServer(): Promise<StartedVGrandServer> {
  const started = await startVGrandServer();
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logJson('info', 'server_shutdown_start', { signal });
    try {
      await started.close();
      logJson('info', 'server_shutdown_complete', { signal });
      process.exit(0);
    } catch (err) {
      logJson('error', 'server_shutdown_error', { error: String(err) });
      process.exit(1);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  return started;
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  bootVGrandServer().catch((err) => {
    logJson('error', 'server_bootstrap_failed', { error: String(err) });
    process.exit(1);
  });
}
