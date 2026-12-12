/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Server Environment Configuration, Render Free (0.1 CPU / 512 MB RAM) Capacity Caps
 * & Structured JSON Logging.
 * Keeps all secrets strictly server-side and validates all runtime configuration on startup.
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

let envLoaded = false;
function loadDotEnvIfPresent(): void {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
  }
}

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: 'development' | 'production' | 'test';
  allowedOrigins: string[];
  maxGlobalConnections: number;
  maxRooms: number;
  defaultMaxPlayersPerRoom: number;
  hardMaxPlayersPerRoom: number;
  maxBufferedAmountBytes: number;
  emptyRoomGraceSeconds: number;
  reconnectGraceSeconds: number;
  serverPatchHz: number;
  wsPingIntervalMs: number;
  wsPingMaxRetries: number;
  enableDevVite: boolean;
}

function parseIntEnv(key: string, fallback: number, min: number, max: number): number {
  const raw = process.env[key];
  if (!raw || !raw.trim()) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`Invalid numeric env ${key}="${raw}" (expected ${min}..${max})`);
  }
  return n;
}

export function loadServerConfig(): ServerConfig {
  loadDotEnvIfPresent();

  const nodeEnvRaw = process.env.NODE_ENV || 'development';
  const nodeEnv: ServerConfig['nodeEnv'] =
    nodeEnvRaw === 'production' ? 'production' : nodeEnvRaw === 'test' ? 'test' : 'development';

  const defaultOrigins =
    nodeEnv === 'production'
      ? 'https://vgrand.uiapp.in'
      : 'https://vgrand.uiapp.in,http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173';

  const originsRaw = process.env.ALLOWED_ORIGINS || defaultOrigins;
  const allowedOrigins = originsRaw
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  // Engineered for Render Free initial envelope: 0.1 CPU, 512 MB RAM -> 4 players/room, 2 rooms, 8 global connections
  const defaultMaxPlayersPerRoom = parseIntEnv('DEFAULT_ROOM_MAX_PLAYERS', 4, 2, 16);
  const hardMaxPlayersPerRoom = Math.max(
    defaultMaxPlayersPerRoom,
    parseIntEnv('HARD_ROOM_MAX_PLAYERS', 4, 2, 32)
  );

  return {
    port: parseIntEnv('PORT', 3000, 1, 65535),
    host: process.env.HOST || '0.0.0.0',
    nodeEnv,
    allowedOrigins,
    maxGlobalConnections: parseIntEnv('MAX_GLOBAL_CONNECTIONS', 8, 2, 500),
    maxRooms: parseIntEnv('MAX_ROOMS', 2, 1, 100),
    defaultMaxPlayersPerRoom,
    hardMaxPlayersPerRoom,
    maxBufferedAmountBytes: parseIntEnv('MAX_WS_BUFFERED_BYTES', 32768, 8192, 1048576),
    emptyRoomGraceSeconds: parseIntEnv('EMPTY_ROOM_GRACE_SEC', 15, 5, 300),
    reconnectGraceSeconds: parseIntEnv('RECONNECT_GRACE_SEC', 15, 5, 120),
    serverPatchHz: parseIntEnv('SERVER_PATCH_HZ', 12, 8, 20),
    wsPingIntervalMs: parseIntEnv('WS_PING_INTERVAL_MS', 15000, 5000, 60000),
    wsPingMaxRetries: parseIntEnv('WS_PING_MAX_RETRIES', 3, 1, 10),
    enableDevVite: nodeEnv === 'development' && process.env.DISABLE_VITE_MIDDLEWARE !== 'true',
  };
}

export function isOriginAllowed(origin: string | undefined, config: ServerConfig): boolean {
  if (!origin) return true; // Non-browser / health probes / headless test clients
  if (config.nodeEnv !== 'production') return true;
  const normalized = origin.trim().replace(/\/$/, '');
  if (config.allowedOrigins.includes('*')) return true;
  return config.allowedOrigins.includes(normalized);
}

export function logJson(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  const line = JSON.stringify(payload);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}
