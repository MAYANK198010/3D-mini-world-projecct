/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PROTOCOL_VERSION, WORLD_VERSION } from './grid';

export const SIM_TICK_HZ = 30;
export const SIM_FIXED_DT = 1 / SIM_TICK_HZ; // 33.3333ms
export const VEHICLE_PHYSICS_SUBSTEPS = 2; // 60 Hz effective deterministic substeps
export const INPUT_SEND_HZ = 20;
export const STATE_PATCH_HZ = 15;
export const FAR_ENTITY_SYNC_HZ = 4;

export const INTEREST_NEAR_RADIUS_M = 160;
export const INTEREST_SUBSCRIBE_RADIUS_M = 260;
export const INTEREST_UNSUBSCRIBE_RADIUS_M = 320; // 60m hysteresis band prevents boundary churn

export const INTERPOLATION_DELAY_MS = 165; // Tuned for 12 Hz server patches (~2x 83.3ms patch interval)
export const MIN_INTERPOLATION_DELAY_MS = 140;
export const MAX_INTERPOLATION_DELAY_MS = 260;
export const MAX_EXTRAPOLATION_MS = 150;
export const STALE_EXTRAPOLATION_CUTOFF_MS = 450; // Freeze extrapolation safely if peer stalls beyond cutoff
export const RECONCILE_SILENT_THRESHOLD_M = 0.06;
export const RECONCILE_SNAP_THRESHOLD_M = 3.2;

/**
 * Computes jitter-adaptive snapshot interpolation delay in ms.
 * Targets ~1.85x the server patch interval plus 2.5x measured RFC-3550 jitter,
 * clamped safely between MIN_INTERPOLATION_DELAY_MS (140ms) and MAX_INTERPOLATION_DELAY_MS (260ms).
 */
export function computeAdaptiveInterpolationDelayMs(patchHz: number, jitterMs: number): number {
  const safePatchHz = Math.max(4, Math.min(60, Number.isFinite(patchHz) ? patchHz : 12));
  const safeJitter = Math.max(0, Math.min(200, Number.isFinite(jitterMs) ? jitterMs : 0));
  const patchIntervalMs = 1000 / safePatchHz;
  const raw = Math.round(patchIntervalMs * 1.85 + safeJitter * 2.5);
  return Math.max(MIN_INTERPOLATION_DELAY_MS, Math.min(MAX_INTERPOLATION_DELAY_MS, raw));
}

export const DEFAULT_ROOM_MAX_PLAYERS = 4;
export const HARD_ROOM_MAX_PLAYERS = 16;
export const MAX_INPUT_BATCH_SIZE = 6;
export const MAX_WS_MESSAGE_BYTES = 1024;

export const InputFlag = {
  NONE: 0,
  SPRINT: 1 << 0,
  JUMP: 1 << 1,
  DIVE: 1 << 2,
  INTERACT_DOOR: 1 << 3,
  TOGGLE_VEHICLE: 1 << 4,
  DRIFT: 1 << 5,
  ASCEND: 1 << 6,
  DESCEND: 1 << 7,
} as const;

export interface InputCommand {
  seq: number;
  clientTick: number;
  moveX: number; // -1..1 (strafe / steer)
  moveZ: number; // -1..1 (forward / throttle)
  yaw: number;   // radians
  flags: number; // InputFlag bitmask
}

export interface InputBatchMessage {
  protocolVersion: number;
  worldVersion: string;
  inputs: InputCommand[];
}

export interface PingMessage {
  clientTime: number;
}

export interface PongMessage {
  clientTime: number;
  serverTime: number;
  serverTick: number;
  patchHz?: number;
  simHz?: number;
}

export interface DoorToggleMessage {
  doorId: string;
}

export interface VehicleActionMessage {
  action: 'enter' | 'exit';
  vehicleId?: string;
}

export interface SkinChangeMessage {
  skin: string;
}

export interface AdminKickMessage {
  targetSessionId: string;
}

export interface ReportPlayerMessage {
  targetSessionId: string;
  reason: string;
}

export const MSG = {
  INPUT_BATCH: 'input_batch',
  PING: 'ping',
  PONG: 'pong',
  DOOR_TOGGLE: 'door_toggle',
  VEHICLE_ACTION: 'vehicle_action',
  SKIN_CHANGE: 'skin_change',
  ADMIN_KICK: 'admin_kick',
  ADMIN_LOCK: 'admin_lock',
  REPORT_PLAYER: 'report_player',
  HANDSHAKE_ERROR: 'handshake_error',
} as const;

export const ALLOWED_SKINS = new Set(['luffy', 'luffy_wano', 'maxim', 'soldier', 'classic']);

const BLOCKED_TERMS = ['admin', 'moderator', 'fuck', 'shit', 'bitch', 'asshole', 'nigger', 'faggot'];

/**
 * Sanitizes guest usernames on both client and server:
 * strips unsafe chars, enforces 2..18 length, filters abusive terms.
 */
export function sanitizeUsername(raw: unknown, fallbackSeed?: number): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);

  if (cleaned.length < 2) {
    const suffix = String((fallbackSeed ?? Math.floor(1000 + Math.random() * 8999)) % 9000 + 1000);
    return `Player_${suffix}`;
  }

  const lower = cleaned.toLowerCase();
  for (const term of BLOCKED_TERMS) {
    if (lower.includes(term)) {
      const suffix = String((fallbackSeed ?? Math.floor(1000 + Math.random() * 8999)) % 9000 + 1000);
      return `Driver_${suffix}`;
    }
  }
  return cleaned;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/**
 * Quantization helpers for compact delta state encoding (cm precision on position, 0.001 rad on yaw).
 */
export function quantizePos(v: number): number {
  return Math.round(v * 100) / 100;
}

export function quantizeYaw(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return Math.round(a * 1000) / 1000;
}

export function quantizeVel(v: number): number {
  return Math.round(v * 50) / 50;
}

/**
 * Runtime validation for incoming WebSocket InputBatch payloads.
 * Rejects malformed, NaN, oversized, or protocol-incompatible packets.
 */
export function validateInputBatch(
  raw: unknown
): { ok: true; batch: InputBatchMessage } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'invalid_object' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.protocolVersion !== PROTOCOL_VERSION) {
    return { ok: false, reason: 'protocol_mismatch' };
  }
  if (obj.worldVersion !== WORLD_VERSION) {
    return { ok: false, reason: 'world_version_mismatch' };
  }
  if (!Array.isArray(obj.inputs) || obj.inputs.length === 0 || obj.inputs.length > MAX_INPUT_BATCH_SIZE) {
    return { ok: false, reason: 'invalid_batch_length' };
  }

  const sanitized: InputCommand[] = [];
  for (let i = 0; i < obj.inputs.length; i++) {
    const item = obj.inputs[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: 'invalid_input_entry' };
    }
    const seq = Number(item.seq);
    const clientTick = Number(item.clientTick);
    const moveX = Number(item.moveX);
    const moveZ = Number(item.moveZ);
    const yaw = Number(item.yaw);
    const flags = Number(item.flags);

    if (
      !Number.isInteger(seq) ||
      seq < 0 ||
      !Number.isInteger(clientTick) ||
      clientTick < 0 ||
      !Number.isFinite(moveX) ||
      !Number.isFinite(moveZ) ||
      !Number.isFinite(yaw) ||
      !Number.isInteger(flags) ||
      flags < 0 ||
      flags > 0xffff
    ) {
      return { ok: false, reason: 'non_finite_input_field' };
    }

    sanitized.push({
      seq,
      clientTick,
      moveX: Math.max(-1, Math.min(1, moveX)),
      moveZ: Math.max(-1, Math.min(1, moveZ)),
      yaw: quantizeYaw(yaw),
      flags,
    });
  }

  return {
    ok: true,
    batch: {
      protocolVersion: PROTOCOL_VERSION,
      worldVersion: WORLD_VERSION,
      inputs: sanitized,
    },
  };
}
