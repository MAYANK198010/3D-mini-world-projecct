/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Client, Room } from '@colyseus/sdk';
import {
  CharacterSkinId,
  ConnectionStatus,
  LobbyPlayerInfo,
  RoomListing,
} from '../types';
import { PROTOCOL_VERSION, WORLD_VERSION } from '../shared/grid';
import {
  computeAdaptiveInterpolationDelayMs,
  DEFAULT_ROOM_MAX_PLAYERS,
  INPUT_SEND_HZ,
  InputCommand,
  INTERPOLATION_DELAY_MS,
  MAX_INPUT_BATCH_SIZE,
  MSG,
  PlayerActionMessage,
  PongMessage,
  RECONCILE_SILENT_THRESHOLD_M,
  RECONCILE_SNAP_THRESHOLD_M,
  sanitizeRoomCode,
  sanitizeUsername,
  SIM_TICK_HZ,
  VehicleSeatActionMessage,
  VehicleSeatResultMessage,
  VehicleSnapshotMessage,
  WorldInteractMessage,
  WorldInteractResultMessage,
} from '../shared/protocol';
import { OpenWorldStateInstance, PlayerStateInstance } from '../shared/schemas';
import { RemotePlayerSnapshot } from './remotePlayerManager';

export interface RemoteVehicleSnapshot {
  id: string;
  name: string;
  type: string;
  driverSessionId: string;
  ownerEpoch: number;
  seq: number;
  serverTick: number;
  seatsCsv: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  angVelY: number;
  speed: number;
  steer: number;
  rotorRpm: number;
  animState: string;
  receivedAtMs: number;
}

export interface RemoteInteractableSnapshot {
  id: string;
  occupantsCsv: string;
}

export interface RemoteNpcHealthSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  maxHealth: number;
  healthVersion: number;
  isActive: boolean;
  respawnAtMs: number;
}

export interface LocalAuthoritativePlayerSync {
  health: number;
  maxHealth: number;
  healthVersion: number;
  isActive: boolean;
  inVehicleId: string;
  seatIndex: number;
  seatRole: 'driver' | 'passenger' | 'none';
  interactObjectId: string;
  interactSlot: number;
  actionState: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface MultiplayerNetworkMetrics {
  pingMs: number;
  jitterMs: number;
  serverTickHz: number;
  serverPatchHz: number;
  snapshotAgeMs: number;
  interpDelayMs: number;
  ackDelayMs: number;
  correctionCount: number;
  reconnectCount: number;
  wsBufferedBytes: number;
  rxKbps: number;
  txKbps: number;
  txMessagesPerSec?: number;
  rxMessagesPerSec?: number;
  remotePlayers: number;
  connectionStatus: ConnectionStatus;
}

export interface MultiplayerCallbacks {
  onStatusChange?: (status: ConnectionStatus, errorMessage?: string | null) => void;
  onLobbyChange?: (info: {
    roomId: string;
    roomName: string;
    roomCode: string;
    isPrivate: boolean;
    isLocked: boolean;
    maxPlayers: number;
    hostSessionId: string;
    localSessionId: string;
    players: LobbyPlayerInfo[];
  } | null) => void;
  onRemotePlayerUpsert?: (snap: RemotePlayerSnapshot) => void;
  onRemotePlayerRemove?: (sessionId: string) => void;
  onVehicleSync?: (vehicles: RemoteVehicleSnapshot[], localSessionId: string) => void;
  onVehicleSeatResult?: (result: VehicleSeatResultMessage) => void;
  onInteractablesSync?: (items: RemoteInteractableSnapshot[]) => void;
  onWorldInteractResult?: (result: WorldInteractResultMessage) => void;
  onLocalPlayerAuthoritativeSync?: (state: LocalAuthoritativePlayerSync) => void;
  onNpcHealthSync?: (npcs: RemoteNpcHealthSnapshot[]) => void;
  onTimeCycleSync?: (timeCycle: number) => void;
  onInitialSpawn?: (spawn: { x: number; y: number; z: number; yaw: number }) => void;
  onLocalReconcile?: (correction: {
    x: number;
    y: number;
    z: number;
    dx: number;
    dy: number;
    dz: number;
    yaw: number;
    lastProcessedSeq: number;
    snap: boolean;
  }) => void;
  onDoorSync?: (doorId: string, isOpen: boolean) => void;
  onInterpolationDelayChange?: (delayMs: number) => void;
  onResetInterpolationBuffers?: () => void;
  onNetworkMetrics?: (metrics: MultiplayerNetworkMetrics) => void;
}

const CLIENT_TOKEN_KEY = 'vgrand_mp_client_token';
const USERNAME_KEY = 'vgrand_mp_username';
const BLOCKLIST_KEY = 'vgrand_mp_blocklist';
const CLIENT_WS_BACKPRESSURE_LIMIT_BYTES = 32768;

function getOrCreateClientToken(): string {
  if (typeof window === 'undefined') return `tok_${Math.random().toString(36).slice(2, 12)}`;
  try {
    // Use sessionStorage (per browser tab) so opening 2+ local tabs on http://localhost:3000
    // gives each tab a distinct player token for multi-tab multiplayer & kick/reconnect testing.
    let tok = window.sessionStorage.getItem(CLIENT_TOKEN_KEY);
    if (!tok || tok.length < 8) {
      tok = `vg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(CLIENT_TOKEN_KEY, tok);
    }
    return tok;
  } catch {
    return `vg_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function loadSavedUsername(): string {
  if (typeof window === 'undefined') return 'Player_1001';
  try {
    const tabName = window.sessionStorage.getItem(USERNAME_KEY);
    if (tabName) return sanitizeUsername(tabName, 1001);
    const raw = window.localStorage.getItem(USERNAME_KEY);
    if (raw) return sanitizeUsername(raw, 1001);
    const generated = sanitizeUsername('', Math.floor(Math.random() * 8999) + 1);
    window.sessionStorage.setItem(USERNAME_KEY, generated);
    return generated;
  } catch {
    return 'Player_1001';
  }
}

export function saveUsername(name: string): string {
  const clean = sanitizeUsername(name);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(USERNAME_KEY, clean);
      window.localStorage.setItem(USERNAME_KEY, clean);
    } catch {
      // ignore
    }
  }
  return clean;
}

export function resolveMultiplayerEndpoints(override?: {
  envWsUrl?: string;
  protocol?: string;
  host?: string;
  hostname?: string;
}): { wsUrl: string; httpUrl: string; configured: boolean } {
  const envWs = (
    override?.envWsUrl !== undefined
      ? override.envWsUrl
      : ((import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
          ?.VITE_MULTIPLAYER_WS_URL ?? '')
  ).trim();

  if (envWs) {
    const cleanWs = envWs.replace(/\/$/, '');
    const httpUrl = cleanWs.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
    return { wsUrl: cleanWs, httpUrl, configured: true };
  }

  const hasWindow = typeof window !== 'undefined';
  if (!hasWindow && !override?.host) {
    return { wsUrl: 'ws://127.0.0.1:3000', httpUrl: 'http://127.0.0.1:3000', configured: false };
  }

  const host = override?.host ?? window.location.host;
  const hostname = override?.hostname ?? window.location.hostname;
  const protocol = override?.protocol ?? window.location.protocol;
  const isHttps = protocol === 'https:';
  // Production GitHub Pages (vgrand.uiapp.in / *.github.io) is frontend-only until a backend is deployed
  // and VITE_MULTIPLAYER_WS_URL is explicitly configured. Never attempt failing WS calls to GitHub Pages.
  const isStaticPagesHost = /github\.io$|vgrand\.uiapp\.in$/i.test(hostname);
  if (isStaticPagesHost) {
    return { wsUrl: '', httpUrl: '', configured: false };
  }
  const wsProto = isHttps ? 'wss:' : 'ws:';
  const httpProto = isHttps ? 'https:' : 'http:';
  return {
    wsUrl: `${wsProto}//${host}`,
    httpUrl: `${httpProto}//${host}`,
    configured: true,
  };
}

/**
 * Authoritative Colyseus 0.18 Multiplayer Client Engine.
 * Features:
 *  - 20 Hz batched inputs with client WS backpressure guard (zero JSON.stringify in hot path)
 *  - Sequence-tracked prediction & delta-offset server reconciliation with ack-delay tracking
 *  - NTP-gated smoothed server clock offset + RFC-3550 jitter estimator
 *  - Automatic jitter-adaptive interpolation delay tuned to server patch rate (12 Hz on Render Free)
 *  - Exponential backoff + randomized jitter reconnection with online/visibility recovery
 *  - Clean Single-Player offline isolation & zero background network activity when disconnected.
 */
export class VGrandMultiplayerClient {
  private client: Client | null = null;
  private room: Room<OpenWorldStateInstance> | null = null;
  private callbacks: MultiplayerCallbacks;

  private status: ConnectionStatus = 'offline';
  private endpoints = resolveMultiplayerEndpoints();
  private readonly clientToken = getOrCreateClientToken();
  private reconnectionToken: string | null = null;

  private inputSeq = 0;
  private clientTick = 0;
  private readonly pendingSendQueue: InputCommand[] = [];
  private readonly unackedHistory: Array<{
    seq: number;
    cmd: InputCommand;
    px: number;
    py: number;
    pz: number;
    sentAtMs: number;
  }> = [];
  private inputSendAccum = 0;

  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private pingMs = 0;
  private jitterMs = 0;
  private lastRtt = 0;
  private minRttWindow = Infinity;
  private lastServerTick = 0;
  private lastTickTimeMs = 0;
  private measuredServerTickHz = SIM_TICK_HZ;
  private serverPatchHz = 12;
  private currentInterpDelayMs = INTERPOLATION_DELAY_MS;
  private lastPatchReceivedAtMs = 0;
  private snapshotAgeMs = 0;
  private ackDelayMs = 0;
  private correctionCount = 0;
  private reconnectCount = 0;
  private rxBytesWindow = 0;
  private txBytesWindow = 0;
  private bwWindowStartMs = performance.now();

  // Slew-limited server render timeline (eliminates v*Δclock stutter)
  private serverOffsetMs = 0;
  private hasServerOffset = false;
  private renderOffsetMs = 0;
  private lastRenderClockNowMs = 0;

  private blockedIds = new Set<string>();
  private knownPeerIds = new Set<string>();
  private hasSyncedInitialSpawn = false;
  private healthAbortCtrl: AbortController | null = null;
  private roomsAbortCtrl: AbortController | null = null;
  private connectGen = 0;
  private isRecovering = false;
  private lifecycleListenersAttached = false;

  constructor(callbacks: MultiplayerCallbacks = {}) {
    this.callbacks = callbacks;
    this.loadBlocklist();
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.room !== null;
  }

  public getLocalSessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  public getInterpolationDelayMs(): number {
    return this.currentInterpDelayMs;
  }

  public getBlockedPlayers(): string[] {
    return Array.from(this.blockedIds);
  }

  public toggleBlockPlayer(sessionId: string): string[] {
    if (this.blockedIds.has(sessionId)) this.blockedIds.delete(sessionId);
    else this.blockedIds.add(sessionId);
    this.saveBlocklist();
    return this.getBlockedPlayers();
  }

  /**
   * Returns a slew-limited monotonic timestamp (ms) suitable for snapshot interpolation buffers.
   * Smoothly servos clock offset changes to eliminate remote-entity velocity wobble.
   */
  public getRenderClockMs(localNowMs = performance.now()): number {
    if (!this.hasServerOffset) return localNowMs;
    if (this.lastRenderClockNowMs <= 0) {
      this.lastRenderClockNowMs = localNowMs;
      this.renderOffsetMs = this.serverOffsetMs;
      return localNowMs + this.renderOffsetMs;
    }
    const dtMs = Math.max(0, Math.min(250, localNowMs - this.lastRenderClockNowMs));
    this.lastRenderClockNowMs = localNowMs;
    const gap = this.serverOffsetMs - this.renderOffsetMs;
    if (Math.abs(gap) > 250) {
      this.renderOffsetMs = this.serverOffsetMs;
    } else {
      const alpha = 1 - Math.exp(-dtMs / 250);
      this.renderOffsetMs += gap * alpha;
    }
    return localNowMs + this.renderOffsetMs;
  }

  public abortPendingRequests(): void {
    this.connectGen++;
    if (this.healthAbortCtrl) {
      this.healthAbortCtrl.abort();
      this.healthAbortCtrl = null;
    }
    if (this.roomsAbortCtrl) {
      this.roomsAbortCtrl.abort();
      this.roomsAbortCtrl = null;
    }
  }

  public async checkHealth(): Promise<{
    online: boolean;
    players?: number;
    rooms?: number;
    patchHz?: number;
    probeMs?: number;
    reason?: string;
  }> {
    this.endpoints = resolveMultiplayerEndpoints();
    if (!this.endpoints.configured) {
      return {
        online: false,
        reason: 'Multiplayer backend URL (VITE_MULTIPLAYER_WS_URL) is not configured for this static host.',
      };
    }
    if (this.healthAbortCtrl) {
      this.healthAbortCtrl.abort();
    }
    const ctrl = new AbortController();
    this.healthAbortCtrl = ctrl;
    const t0 = performance.now();
    const timeout = window.setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(`${this.endpoints.httpUrl}/health`, { signal: ctrl.signal });
      window.clearTimeout(timeout);
      if (this.healthAbortCtrl === ctrl) this.healthAbortCtrl = null;
      if (!res.ok) return { online: false, reason: `Server returned HTTP ${res.status}` };
      const data = (await res.json()) as {
        status?: string;
        players?: number;
        rooms?: number;
        patchHz?: number;
      };
      if (typeof data.patchHz === 'number' && data.patchHz >= 4) {
        this.serverPatchHz = data.patchHz;
      }
      return {
        online: data.status === 'ok',
        players: data.players ?? 0,
        rooms: data.rooms ?? 0,
        patchHz: data.patchHz,
        probeMs: Math.round(performance.now() - t0),
      };
    } catch {
      window.clearTimeout(timeout);
      if (this.healthAbortCtrl === ctrl) this.healthAbortCtrl = null;
      return {
        online: false,
        reason:
          'Multiplayer server is offline or cold-starting (Render Free takes 15–45s to wake). Click Refresh or play Single-Player offline.',
      };
    }
  }

  public async fetchPublicRooms(roomCode?: string): Promise<RoomListing[]> {
    this.endpoints = resolveMultiplayerEndpoints();
    if (!this.endpoints.configured) return [];
    if (this.roomsAbortCtrl) {
      this.roomsAbortCtrl.abort();
    }
    const ctrl = new AbortController();
    this.roomsAbortCtrl = ctrl;
    const timeout = window.setTimeout(() => ctrl.abort(), 10000);
    try {
      const qs = roomCode ? `?code=${encodeURIComponent(sanitizeRoomCode(roomCode))}` : '';
      const res = await fetch(`${this.endpoints.httpUrl}/api/rooms${qs}`, { signal: ctrl.signal });
      window.clearTimeout(timeout);
      if (this.roomsAbortCtrl === ctrl) this.roomsAbortCtrl = null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { rooms?: RoomListing[] };
      return data.rooms ?? [];
    } catch (err) {
      window.clearTimeout(timeout);
      if (this.roomsAbortCtrl === ctrl) this.roomsAbortCtrl = null;
      throw err;
    }
  }

  public async quickJoin(name: string, skin: CharacterSkinId): Promise<void> {
    await this.connectWith(async (client) => {
      return client.joinOrCreate<OpenWorldStateInstance>('open_world', {
        name: sanitizeUsername(name),
        skin,
        isPrivate: false,
        maxPlayers: DEFAULT_ROOM_MAX_PLAYERS,
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: this.clientToken,
      });
    });
  }

  public async createRoom(opts: {
    name: string;
    skin: CharacterSkinId;
    roomName: string;
    isPrivate: boolean;
    maxPlayers: number;
  }): Promise<void> {
    await this.connectWith(async (client) => {
      return client.create<OpenWorldStateInstance>('open_world', {
        name: sanitizeUsername(opts.name),
        skin: opts.skin,
        roomName: opts.roomName,
        isPrivate: opts.isPrivate,
        maxPlayers: opts.maxPlayers,
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: this.clientToken,
      });
    });
  }

  public async joinRoomById(roomId: string, name: string, skin: CharacterSkinId, roomCode?: string): Promise<void> {
    await this.connectWith(async (client) => {
      return client.joinById<OpenWorldStateInstance>(roomId, {
        name: sanitizeUsername(name),
        skin,
        roomCode: roomCode ? sanitizeRoomCode(roomCode) : undefined,
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        clientToken: this.clientToken,
      });
    });
  }

  public async joinRoomByCode(roomCode: string, name: string, skin: CharacterSkinId): Promise<void> {
    const clean = sanitizeRoomCode(roomCode);
    if (clean.length < 4) throw new Error('Enter a valid 6-character room code');
    const matches = await this.fetchPublicRooms(clean);
    if (matches.length === 0) {
      throw new Error(`No active room found for code ${clean}`);
    }
    await this.joinRoomById(matches[0].roomId, name, skin, clean);
  }

  public async leaveRoom(): Promise<void> {
    this.abortPendingRequests();
    this.stopTimers();
    this.detachLifecycleListeners();
    this.isRecovering = false;
    this.reconnectionToken = null;
    this.hasSyncedInitialSpawn = false;
    if (this.room) {
      const r = this.room;
      this.room = null;
      try {
        await r.leave(true);
      } catch {
        // ignore already closed
      }
    }
    for (const id of this.knownPeerIds) {
      this.callbacks.onRemotePlayerRemove?.(id);
    }
    this.knownPeerIds.clear();
    this.pendingSendQueue.length = 0;
    this.unackedHistory.length = 0;
    this.lastPatchReceivedAtMs = 0;
    this.snapshotAgeMs = 0;
    this.ackDelayMs = 0;
    this.setStatus('offline', null);
    this.callbacks.onLobbyChange?.(null);
  }

  public getSessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  public resetPredictionHistory(): void {
    this.unackedHistory.length = 0;
  }

  /**
   * Queues one 30 Hz local simulation input command for 20 Hz batched transmission.
   */
  public recordLocalInput(
    moveX: number,
    moveZ: number,
    yaw: number,
    flags: number,
    localX: number,
    localY: number,
    localZ: number
  ): void {
    if (!this.room || this.status !== 'connected') return;
    this.inputSeq++;
    this.clientTick++;
    const cmd: InputCommand = {
      seq: this.inputSeq,
      clientTick: this.clientTick,
      moveX: Math.max(-1, Math.min(1, Math.round(moveX * 1000) / 1000)),
      moveZ: Math.max(-1, Math.min(1, Math.round(moveZ * 1000) / 1000)),
      yaw: Math.round(yaw * 1000) / 1000,
      flags,
    };

    this.pendingSendQueue.push(cmd);
    if (this.pendingSendQueue.length > MAX_INPUT_BATCH_SIZE) {
      this.pendingSendQueue.splice(0, this.pendingSendQueue.length - MAX_INPUT_BATCH_SIZE);
    }

    this.unackedHistory.push({
      seq: cmd.seq,
      cmd,
      px: localX,
      py: localY,
      pz: localZ,
      sentAtMs: performance.now(),
    });
    if (this.unackedHistory.length > 60) {
      this.unackedHistory.shift();
    }
  }

  /**
   * Flushes batched input commands at 20 Hz with WS backpressure protection and zero JSON.stringify overhead.
   */
  public tickNetwork(deltaSec: number): void {
    if (!this.room || this.status !== 'connected') return;

    const wsBufferedBytes = this.getWsBufferedBytes();

    this.inputSendAccum += deltaSec;
    const sendInterval = 1 / INPUT_SEND_HZ;
    if (this.inputSendAccum >= sendInterval && this.pendingSendQueue.length > 0) {
      this.inputSendAccum = 0;

      // Backpressure guard: if socket send queue is congested, drop older redundant frames
      // and keep only the latest 2 commands to avoid head-of-line latency pileup
      if (wsBufferedBytes > CLIENT_WS_BACKPRESSURE_LIMIT_BYTES) {
        if (this.pendingSendQueue.length > 2) {
          this.pendingSendQueue.splice(0, this.pendingSendQueue.length - 2);
        }
      } else {
        const batch = this.pendingSendQueue.splice(0, MAX_INPUT_BATCH_SIZE);
        const payload = {
          protocolVersion: PROTOCOL_VERSION,
          worldVersion: WORLD_VERSION,
          inputs: batch,
        };
        try {
          this.room.send(MSG.INPUT_BATCH, payload);
          // Analytical compact wire-size estimate (avoids JSON.stringify GC in 20 Hz hot path)
          this.txBytesWindow += 48 + batch.length * 46;
        } catch {
          // Socket closing/reconnecting
        }
      }
    }

    // Emit rolling bandwidth & netcode telemetry once per second
    const now = performance.now();
    const elapsedSec = (now - this.bwWindowStartMs) / 1000;
    if (elapsedSec >= 1.0) {
      const rxKbps = this.rxBytesWindow / 1024 / elapsedSec;
      const txKbps = this.txBytesWindow / 1024 / elapsedSec;
      this.rxBytesWindow = 0;
      this.txBytesWindow = 0;
      this.bwWindowStartMs = now;
      this.snapshotAgeMs =
        this.lastPatchReceivedAtMs > 0 ? Math.max(0, Math.round(now - this.lastPatchReceivedAtMs)) : 0;

      this.callbacks.onNetworkMetrics?.({
        pingMs: this.pingMs,
        jitterMs: this.jitterMs,
        serverTickHz: this.measuredServerTickHz,
        serverPatchHz: this.serverPatchHz,
        snapshotAgeMs: this.snapshotAgeMs,
        interpDelayMs: this.currentInterpDelayMs,
        ackDelayMs: this.ackDelayMs,
        correctionCount: this.correctionCount,
        reconnectCount: this.reconnectCount,
        wsBufferedBytes,
        rxKbps,
        txKbps,
        remotePlayers: this.knownPeerIds.size,
        connectionStatus: this.status,
      });
    }
  }

  public sendSkinChange(skin: CharacterSkinId): void {
    this.room?.send(MSG.SKIN_CHANGE, { skin });
  }

  public sendDoorToggle(doorId: string): void {
    this.room?.send(MSG.DOOR_TOGGLE, { doorId });
  }

  public sendVehicleAction(action: 'enter' | 'exit', vehicleId?: string, seatIndex?: number): void {
    if (!this.room || this.status !== 'connected') return;
    this.resetPredictionHistory();
    this.room.send(MSG.VEHICLE_SEAT_ACTION, { action, vehicleId, seatIndex });
  }

  public sendVehicleSeatAction(msg: VehicleSeatActionMessage): void {
    if (!this.room || this.status !== 'connected') return;
    this.resetPredictionHistory();
    this.room.send(MSG.VEHICLE_SEAT_ACTION, msg);
  }

  public sendVehicleSnapshot(snap: VehicleSnapshotMessage): void {
    if (!this.room || this.status !== 'connected') return;
    const wsBufferedBytes = this.getWsBufferedBytes();
    if (wsBufferedBytes > CLIENT_WS_BACKPRESSURE_LIMIT_BYTES) return;
    try {
      this.room.send(MSG.VEHICLE_SNAPSHOT, snap);
      this.txBytesWindow += 96;
    } catch {
      // Socket closing/reconnecting
    }
  }

  public sendWorldInteract(msg: WorldInteractMessage): void {
    if (!this.room || this.status !== 'connected') return;
    this.room.send(MSG.WORLD_INTERACT, msg);
  }

  public sendPlayerAction(msg: PlayerActionMessage): void {
    if (!this.room || this.status !== 'connected') return;
    this.room.send(MSG.PLAYER_ACTION, msg);
  }

  public sendPlayerRespawn(): void {
    if (!this.room || this.status !== 'connected') return;
    this.resetPredictionHistory();
    this.room.send(MSG.PLAYER_RESPAWN, { requestedAtMs: Date.now() });
  }

  public kickPlayer(targetSessionId: string): void {
    this.room?.send(MSG.ADMIN_KICK, { targetSessionId });
  }

  public setRoomLocked(locked: boolean): void {
    this.room?.send(MSG.ADMIN_LOCK, { locked });
  }

  public reportPlayer(targetSessionId: string, reason: string): void {
    this.room?.send(MSG.REPORT_PLAYER, { targetSessionId, reason });
  }

  private getWsBufferedBytes(): number {
    const conn = (this.room as unknown as { connection?: { transport?: { ws?: { bufferedAmount?: number } } } })
      ?.connection;
    return conn?.transport?.ws?.bufferedAmount ?? 0;
  }

  private async connectWith(
    fn: (client: Client) => Promise<Room<OpenWorldStateInstance>>
  ): Promise<void> {
    await this.leaveRoom();
    const myGen = ++this.connectGen;
    this.endpoints = resolveMultiplayerEndpoints();
    if (!this.endpoints.configured) {
      const msg = 'No multiplayer server configured for this deployment. Play Single-Player offline!';
      this.setStatus('error', msg);
      throw new Error(msg);
    }

    this.setStatus('connecting', null);
    try {
      this.client = new Client(this.endpoints.wsUrl);
      const room = await fn(this.client);
      // If user switched to Single-Player while connecting, immediately close this late room!
      if (myGen !== this.connectGen) {
        try {
          await room.leave(true);
        } catch {
          // ignore
        }
        return;
      }
      this.attachRoom(room, false);
    } catch (err) {
      if (myGen !== this.connectGen) return;
      const message = err instanceof Error ? err.message : 'Unable to connect to multiplayer server';
      this.setStatus('error', message);
      throw new Error(message);
    }
  }

  private attachRoom(room: Room<OpenWorldStateInstance>, isReconnect: boolean): void {
    this.room = room;
    this.reconnectionToken = room.reconnectionToken ?? null;
    this.isRecovering = false;
    this.hasSyncedInitialSpawn = isReconnect; // Preserve current spawn on reconnect
    this.inputSeq = 0;
    this.clientTick = 0;
    this.pendingSendQueue.length = 0;
    this.unackedHistory.length = 0;
    this.minRttWindow = Infinity;
    this.hasServerOffset = false;
    this.lastRenderClockNowMs = 0;
    this.lastPatchReceivedAtMs = performance.now();

    if (isReconnect) {
      this.reconnectCount++;
    } else {
      this.correctionCount = 0;
      this.reconnectCount = 0;
    }

    // Reset remote interpolation buffers cleanly so entities never glide across stale gaps
    this.callbacks.onResetInterpolationBuffers?.();
    this.updateAdaptiveInterpolationDelay();
    this.attachLifecycleListeners();
    this.setStatus('connected', null);

    room.onMessage(MSG.PONG, (msg: PongMessage) => {
      const nowWall = Date.now();
      const nowPerf = performance.now();
      const rtt = Math.max(1, nowWall - msg.clientTime);
      const delta = this.lastRtt > 0 ? Math.abs(rtt - this.lastRtt) : 0;
      this.lastRtt = rtt;

      // Reject extreme tab-sleep outlier spikes once RTT is initialized
      const isOutlier = this.pingMs > 0 && rtt > Math.max(400, this.pingMs * 3.5);
      if (!isOutlier) {
        this.pingMs = this.pingMs === 0 ? rtt : this.pingMs * 0.78 + rtt * 0.22;
        this.jitterMs = this.jitterMs * 0.85 + delta * 0.15;
        if (rtt < this.minRttWindow) this.minRttWindow = rtt;
        else this.minRttWindow = this.minRttWindow * 0.98 + rtt * 0.02;

        // NTP/QUIC low-delay-gated clock offset estimation
        const offsetSample = msg.serverTime + rtt * 0.5 - nowPerf;
        if (!this.hasServerOffset) {
          this.serverOffsetMs = offsetSample;
          this.renderOffsetMs = offsetSample;
          this.hasServerOffset = true;
        } else if (rtt <= this.minRttWindow * 1.45) {
          this.serverOffsetMs = this.serverOffsetMs * 0.88 + offsetSample * 0.12;
        }
      }

      if (typeof msg.patchHz === 'number' && msg.patchHz >= 4 && msg.patchHz <= 60) {
        this.serverPatchHz = msg.patchHz;
      }

      if (this.lastTickTimeMs > 0 && msg.serverTick > this.lastServerTick) {
        const dtSec = (nowWall - this.lastTickTimeMs) / 1000;
        if (dtSec > 0.2) {
          this.measuredServerTickHz = Math.round((msg.serverTick - this.lastServerTick) / dtSec);
        }
      }
      this.lastServerTick = msg.serverTick;
      this.lastTickTimeMs = nowWall;

      this.updateAdaptiveInterpolationDelay();
    });

    room.onMessage(MSG.VEHICLE_SEAT_RESULT, (res: VehicleSeatResultMessage) => {
      this.callbacks.onVehicleSeatResult?.(res);
    });

    room.onMessage(MSG.WORLD_INTERACT_RESULT, (res: WorldInteractResultMessage) => {
      this.callbacks.onWorldInteractResult?.(res);
    });

    room.onStateChange((state) => {
      const now = performance.now();
      this.lastPatchReceivedAtMs = now;
      const peerCount = state.players?.size ?? 1;
      const activeVehCount = state.vehicles?.size ?? 0;
      // Compact binary delta estimate proportional to visible entities
      this.rxBytesWindow += 28 + peerCount * 36 + Math.min(4, activeVehCount) * 24;
      this.syncStateToLocal(state, now);
    });

    room.onLeave((code) => {
      this.stopTimers();
      // Code 1000 / 4000 consented leave vs unexpected drop
      if (code !== 1000 && code !== 4000 && this.reconnectionToken && this.client) {
        this.attemptReconnect();
      } else {
        this.detachLifecycleListeners();
        this.room = null;
        this.setStatus('offline', null);
        this.callbacks.onLobbyChange?.(null);
      }
    });

    room.onError((_code, message) => {
      this.setStatus('error', message || 'Connection error');
    });

    // Periodic 2s RTT & server tick probe
    this.pingTimer = window.setInterval(() => {
      if (this.room && this.status === 'connected') {
        this.room.send(MSG.PING, { clientTime: Date.now() });
      }
    }, 2000);
    this.room.send(MSG.PING, { clientTime: Date.now() });
  }

  private updateAdaptiveInterpolationDelay(): void {
    const next = computeAdaptiveInterpolationDelayMs(this.serverPatchHz, this.jitterMs);
    if (Math.abs(next - this.currentInterpDelayMs) >= 4) {
      this.currentInterpDelayMs = next;
      this.callbacks.onInterpolationDelayChange?.(next);
    }
  }

  private onBrowserOnline = (): void => {
    if (this.status === 'reconnecting' && this.reconnectionToken && this.client && !this.isRecovering) {
      this.attemptReconnect();
    } else if (this.room && this.status === 'connected') {
      try {
        this.room.send(MSG.PING, { clientTime: Date.now() });
      } catch {
        // ignore
      }
    }
  };

  private onVisibilityChange = (): void => {
    if (typeof document === 'undefined' || document.hidden) return;
    if (this.room && this.status === 'connected') {
      // Tab resumed: reset stale prediction backlog and probe fresh server time immediately
      this.unackedHistory.length = 0;
      this.lastRenderClockNowMs = 0;
      try {
        this.room.send(MSG.PING, { clientTime: Date.now() });
      } catch {
        // ignore
      }
    }
  };

  private attachLifecycleListeners(): void {
    if (this.lifecycleListenersAttached || typeof window === 'undefined') return;
    this.lifecycleListenersAttached = true;
    window.addEventListener('online', this.onBrowserOnline);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private detachLifecycleListeners(): void {
    if (!this.lifecycleListenersAttached || typeof window === 'undefined') return;
    this.lifecycleListenersAttached = false;
    window.removeEventListener('online', this.onBrowserOnline);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private attemptReconnect(): void {
    const token = this.reconnectionToken;
    const client = this.client;
    if (!token || !client) {
      this.setStatus('offline', 'Disconnected from server');
      return;
    }

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.isRecovering = true;
    this.setStatus('reconnecting', 'Connection lost — attempting automatic recovery...');
    let attempts = 0;
    const maxAttempts = 5;

    const tryOnce = async () => {
      if (!this.isRecovering) return;
      attempts++;
      try {
        const recovered = await client.reconnect<OpenWorldStateInstance>(token);
        if (!this.isRecovering) {
          await recovered.leave(true).catch(() => {});
          return;
        }
        this.attachRoom(recovered, true);
      } catch {
        if (!this.isRecovering) return;
        if (attempts < maxAttempts) {
          // Exponential backoff with randomized jitter (avoids thundering herd on Render Free)
          const baseMs = Math.min(10000, 1000 * Math.pow(2, attempts - 1));
          const jitterMs = Math.round(Math.random() * 450);
          this.reconnectTimer = window.setTimeout(tryOnce, baseMs + jitterMs);
        } else {
          this.isRecovering = false;
          this.detachLifecycleListeners();
          this.room = null;
          this.reconnectionToken = null;
          this.setStatus('error', 'Reconnection timed out. You can switch to Single-Player anytime.');
          this.callbacks.onLobbyChange?.(null);
        }
      }
    };

    const initialDelayMs = 800 + Math.round(Math.random() * 350);
    this.reconnectTimer = window.setTimeout(tryOnce, initialDelayMs);
  }

  private syncStateToLocal(state: OpenWorldStateInstance, nowMs: number): void {
    if (!this.room || !state) return;
    const localId = this.room.sessionId;
    const seenIds = new Set<string>();
    const lobbyPlayers: LobbyPlayerInfo[] = [];

    state.players?.forEach((p: PlayerStateInstance, sessionId: string) => {
      lobbyPlayers.push({
        sessionId,
        name: p.name,
        skin: (p.skin as CharacterSkinId) || 'luffy',
        isHost: Boolean(p.isHost),
        pingMs: p.pingMs || (sessionId === localId ? Math.round(this.pingMs) : 0),
        isLocal: sessionId === localId,
      });

      if (sessionId === localId) {
        if (!this.hasSyncedInitialSpawn) {
          this.hasSyncedInitialSpawn = true;
          this.callbacks.onInitialSpawn?.({
            x: p.x,
            y: p.y,
            z: p.z,
            yaw: p.yaw,
          });
        } else {
          this.reconcileLocalPlayer(p, nowMs);
        }

        this.callbacks.onLocalPlayerAuthoritativeSync?.({
          health: p.health ?? 100,
          maxHealth: p.maxHealth ?? 100,
          healthVersion: p.healthVersion ?? 1,
          isActive: p.isActive !== false,
          inVehicleId: p.inVehicleId || '',
          seatIndex: typeof p.seatIndex === 'number' ? p.seatIndex : -1,
          seatRole: (p.seatRole as 'driver' | 'passenger' | 'none') || 'none',
          interactObjectId: p.interactObjectId || '',
          interactSlot: typeof p.interactSlot === 'number' ? p.interactSlot : -1,
          actionState: p.actionState || 'none',
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
        });
        return;
      }

      seenIds.add(sessionId);
      this.knownPeerIds.add(sessionId);
      this.callbacks.onRemotePlayerUpsert?.({
        sessionId,
        name: p.name,
        skin: (p.skin as CharacterSkinId) || 'luffy',
        isHost: Boolean(p.isHost),
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vz: p.vz,
        yaw: p.yaw,
        speed: p.speed,
        poseMode: p.poseMode || 'idle',
        inVehicleId: p.inVehicleId || '',
        vehicleType: p.vehicleType || 'none',
        seatIndex: typeof p.seatIndex === 'number' ? p.seatIndex : -1,
        seatRole: (p.seatRole as 'driver' | 'passenger' | 'none') || 'none',
        interactObjectId: p.interactObjectId || '',
        interactSlot: typeof p.interactSlot === 'number' ? p.interactSlot : -1,
        swimState: p.swimState || 'none',
        health: p.health ?? 100,
        maxHealth: p.maxHealth ?? 100,
        isActive: p.isActive !== false,
        actionState: p.actionState || 'none',
        receivedAtMs: nowMs,
      });
    });

    // Remove peers that left interest view or disconnected
    for (const oldId of Array.from(this.knownPeerIds)) {
      if (!seenIds.has(oldId)) {
        this.knownPeerIds.delete(oldId);
        this.callbacks.onRemotePlayerRemove?.(oldId);
      }
    }

    // Sync shared authoritative vehicles with epoch, sequence, quaternion, 3D velocity & multi-seat map
    if (this.callbacks.onVehicleSync && state.vehicles) {
      const vehicleList: RemoteVehicleSnapshot[] = [];
      state.vehicles.forEach((v) => {
        vehicleList.push({
          id: v.id,
          name: v.name,
          type: v.type,
          driverSessionId: v.driverSessionId || '',
          ownerEpoch: v.ownerEpoch ?? 1,
          seq: v.seq ?? 0,
          serverTick: v.serverTick ?? 0,
          seatsCsv: v.seatsCsv || '',
          x: v.x,
          y: v.y,
          z: v.z,
          qx: v.qx ?? 0,
          qy: v.qy ?? Math.sin((v.yaw || 0) * 0.5),
          qz: v.qz ?? 0,
          qw: v.qw ?? Math.cos((v.yaw || 0) * 0.5),
          vx: v.vx,
          vy: v.vy ?? 0,
          vz: v.vz,
          yaw: v.yaw,
          angVelY: v.angVelY ?? 0,
          speed: v.speed,
          steer: v.steer,
          rotorRpm: v.rotorRpm,
          animState: v.animState || 'parked',
          receivedAtMs: nowMs,
        });
      });
      this.callbacks.onVehicleSync(vehicleList, localId);
    }

    // Sync authoritative world interactable occupancy (benches, chairs, beds)
    if (this.callbacks.onInteractablesSync && state.interactables) {
      const list: RemoteInteractableSnapshot[] = [];
      state.interactables.forEach((item) => {
        list.push({ id: item.id, occupantsCsv: item.occupantsCsv || '' });
      });
      this.callbacks.onInteractablesSync(list);
    }

    // Sync authoritative NPC health & 60s respawn status
    if (this.callbacks.onNpcHealthSync && state.npcs && state.npcs.size > 0) {
      const list: RemoteNpcHealthSnapshot[] = [];
      state.npcs.forEach((n) => {
        list.push({
          id: n.id,
          x: n.x,
          y: n.y,
          z: n.z,
          yaw: n.yaw,
          health: n.health,
          maxHealth: n.maxHealth,
          healthVersion: n.healthVersion,
          isActive: Boolean(n.isActive),
          respawnAtMs: n.respawnAtMs || 0,
        });
      });
      this.callbacks.onNpcHealthSync(list);
    }

    // Sync room day/night time-of-day smoothly
    if (typeof state.timeCycle === 'number' && Number.isFinite(state.timeCycle)) {
      this.callbacks.onTimeCycleSync?.(state.timeCycle);
    }

    state.doors?.forEach((door, doorId) => {
      this.callbacks.onDoorSync?.(doorId, Boolean(door.isOpen));
    });

    this.callbacks.onLobbyChange?.({
      roomId: this.room.roomId,
      roomName: state.roomName || 'VGrand Open World',
      roomCode: state.roomCode || '',
      isPrivate: Boolean(state.isPrivate),
      isLocked: Boolean(state.isLocked),
      maxPlayers: state.maxPlayers || DEFAULT_ROOM_MAX_PLAYERS,
      hostSessionId: state.hostSessionId || '',
      localSessionId: localId,
      players: lobbyPlayers,
    });
  }

  private reconcileLocalPlayer(serverPlayer: PlayerStateInstance, nowMs: number): void {
    // CRITICAL FIX: While inside a vehicle (driver OR passenger), seated on a bench/bed, or inactive,
    // do NOT run on-foot delta-offset reconciliation against the vehicle!
    // - Drivers publish validated VEHICLE_SNAPSHOTs via VehicleNetworkManager (zero physics-model conflict!)
    // - Passengers attach directly to the synchronized vehicle transform!
    if (serverPlayer.inVehicleId || serverPlayer.interactObjectId || serverPlayer.isActive === false) {
      this.unackedHistory.length = 0;
      return;
    }

    const ackSeq = serverPlayer.lastProcessedSeq || 0;
    if (ackSeq <= 0) return;

    // Discard acknowledged entries while finding the predicted state at ackSeq
    let matched: { px: number; py: number; pz: number; sentAtMs: number } | null = null;
    while (this.unackedHistory.length > 0 && this.unackedHistory[0].seq <= ackSeq) {
      const entry = this.unackedHistory.shift()!;
      if (entry.seq === ackSeq) matched = entry;
    }

    if (!matched) return;
    this.ackDelayMs = Math.max(0, Math.round(nowMs - matched.sentAtMs));

    const dx = serverPlayer.x - matched.px;
    const dy = serverPlayer.y - matched.py;
    const dz = serverPlayer.z - matched.pz;
    const err = Math.hypot(dx, dz);
    const silentThreshold = Math.max(RECONCILE_SILENT_THRESHOLD_M, 0.45);
    const snapThreshold = Math.max(RECONCILE_SNAP_THRESHOLD_M, 6.0);
    if (err < silentThreshold) return;

    const snap = err >= snapThreshold;
    if (snap) {
      this.unackedHistory.length = 0;
    }
    this.correctionCount++;

    this.callbacks.onLocalReconcile?.({
      x: serverPlayer.x,
      y: serverPlayer.y,
      z: serverPlayer.z,
      dx,
      dy,
      dz,
      yaw: serverPlayer.yaw,
      lastProcessedSeq: ackSeq,
      snap,
    });
  }

  private setStatus(status: ConnectionStatus, errorMessage?: string | null): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status, errorMessage ?? null);
  }

  private stopTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private loadBlocklist(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(BLOCKLIST_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        for (const id of arr) if (typeof id === 'string') this.blockedIds.add(id);
      }
    } catch {
      // ignore
    }
  }

  private saveBlocklist(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(BLOCKLIST_KEY, JSON.stringify(Array.from(this.blockedIds)));
    } catch {
      // ignore
    }
  }
}
