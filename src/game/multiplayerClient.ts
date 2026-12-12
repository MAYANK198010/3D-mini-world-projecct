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
  DEFAULT_ROOM_MAX_PLAYERS,
  INPUT_SEND_HZ,
  InputCommand,
  MAX_INPUT_BATCH_SIZE,
  MSG,
  PongMessage,
  RECONCILE_SILENT_THRESHOLD_M,
  RECONCILE_SNAP_THRESHOLD_M,
  sanitizeRoomCode,
  sanitizeUsername,
  SIM_TICK_HZ,
} from '../shared/protocol';
import { OpenWorldStateInstance, PlayerStateInstance } from '../shared/schemas';
import { RemotePlayerSnapshot } from './remotePlayerManager';

export interface RemoteVehicleSnapshot {
  id: string;
  name: string;
  type: string;
  driverSessionId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  steer: number;
  rotorRpm: number;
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
  onNetworkMetrics?: (metrics: {
    pingMs: number;
    jitterMs: number;
    serverTickHz: number;
    rxKbps: number;
    txKbps: number;
    remotePlayers: number;
  }) => void;
}

const CLIENT_TOKEN_KEY = 'vgrand_mp_client_token';
const USERNAME_KEY = 'vgrand_mp_username';
const BLOCKLIST_KEY = 'vgrand_mp_blocklist';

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
 * Handles room discovery, Quick Join, Public/Private rooms, 20 Hz batched inputs,
 * sequence-tracked prediction reconciliation, RTT/jitter measurement, reconnect recovery,
 * block/report moderation, and graceful offline fallback.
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
  private readonly unackedHistory: Array<{ seq: number; cmd: InputCommand; px: number; py: number; pz: number }> = [];
  private inputSendAccum = 0;

  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private pingMs = 0;
  private jitterMs = 0;
  private lastRtt = 0;
  private lastServerTick = 0;
  private lastTickTimeMs = 0;
  private measuredServerTickHz = SIM_TICK_HZ;
  private rxBytesWindow = 0;
  private txBytesWindow = 0;
  private bwWindowStartMs = performance.now();

  private blockedIds = new Set<string>();
  private knownPeerIds = new Set<string>();
  private hasSyncedInitialSpawn = false;
  private healthAbortCtrl: AbortController | null = null;
  private roomsAbortCtrl: AbortController | null = null;
  private connectGen = 0;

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

  public getBlockedPlayers(): string[] {
    return Array.from(this.blockedIds);
  }

  public toggleBlockPlayer(sessionId: string): string[] {
    if (this.blockedIds.has(sessionId)) this.blockedIds.delete(sessionId);
    else this.blockedIds.add(sessionId);
    this.saveBlocklist();
    return this.getBlockedPlayers();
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

  public async checkHealth(): Promise<{ online: boolean; players?: number; rooms?: number; reason?: string }> {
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
    const timeout = window.setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(`${this.endpoints.httpUrl}/health`, { signal: ctrl.signal });
      window.clearTimeout(timeout);
      if (this.healthAbortCtrl === ctrl) this.healthAbortCtrl = null;
      if (!res.ok) return { online: false, reason: `Server returned HTTP ${res.status}` };
      const data = (await res.json()) as { status?: string; players?: number; rooms?: number };
      return {
        online: data.status === 'ok',
        players: data.players ?? 0,
        rooms: data.rooms ?? 0,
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
    this.setStatus('offline', null);
    this.callbacks.onLobbyChange?.(null);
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
      moveX: Math.max(-1, Math.min(1, +moveX.toFixed(3))),
      moveZ: Math.max(-1, Math.min(1, +moveZ.toFixed(3))),
      yaw: +yaw.toFixed(3),
      flags,
    };

    this.pendingSendQueue.push(cmd);
    if (this.pendingSendQueue.length > MAX_INPUT_BATCH_SIZE) {
      this.pendingSendQueue.splice(0, this.pendingSendQueue.length - MAX_INPUT_BATCH_SIZE);
    }

    this.unackedHistory.push({ seq: cmd.seq, cmd, px: localX, py: localY, pz: localZ });
    if (this.unackedHistory.length > 90) {
      this.unackedHistory.shift();
    }
  }

  /**
   * Flushes batched input commands at 20 Hz and monitors send buffer backpressure.
   */
  public tickNetwork(deltaSec: number): void {
    if (!this.room || this.status !== 'connected') return;

    this.inputSendAccum += deltaSec;
    const sendInterval = 1 / INPUT_SEND_HZ;
    if (this.inputSendAccum >= sendInterval && this.pendingSendQueue.length > 0) {
      this.inputSendAccum = 0;
      const batch = this.pendingSendQueue.splice(0, MAX_INPUT_BATCH_SIZE);
      const payload = {
        protocolVersion: PROTOCOL_VERSION,
        worldVersion: WORLD_VERSION,
        inputs: batch,
      };
      try {
        this.room.send(MSG.INPUT_BATCH, payload);
        this.txBytesWindow += JSON.stringify(payload).length;
      } catch {
        // Socket closing/reconnecting
      }
    }

    // Emit rolling bandwidth & RTT metrics once per second
    const now = performance.now();
    const elapsedSec = (now - this.bwWindowStartMs) / 1000;
    if (elapsedSec >= 1.0) {
      const rxKbps = this.rxBytesWindow / 1024 / elapsedSec;
      const txKbps = this.txBytesWindow / 1024 / elapsedSec;
      this.rxBytesWindow = 0;
      this.txBytesWindow = 0;
      this.bwWindowStartMs = now;
      this.callbacks.onNetworkMetrics?.({
        pingMs: this.pingMs,
        jitterMs: this.jitterMs,
        serverTickHz: this.measuredServerTickHz,
        rxKbps,
        txKbps,
        remotePlayers: this.knownPeerIds.size,
      });
    }
  }

  public sendSkinChange(skin: CharacterSkinId): void {
    this.room?.send(MSG.SKIN_CHANGE, { skin });
  }

  public sendDoorToggle(doorId: string): void {
    this.room?.send(MSG.DOOR_TOGGLE, { doorId });
  }

  public sendVehicleAction(action: 'enter' | 'exit', vehicleId?: string): void {
    if (!this.room || this.status !== 'connected') return;
    this.resetPredictionHistory();
    this.room.send(MSG.VEHICLE_ACTION, { action, vehicleId });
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
      this.attachRoom(room);
    } catch (err) {
      if (myGen !== this.connectGen) return;
      const message = err instanceof Error ? err.message : 'Unable to connect to multiplayer server';
      this.setStatus('error', message);
      throw new Error(message);
    }
  }

  private attachRoom(room: Room<OpenWorldStateInstance>): void {
    this.room = room;
    this.reconnectionToken = room.reconnectionToken ?? null;
    this.hasSyncedInitialSpawn = false;
    this.inputSeq = 0;
    this.clientTick = 0;
    this.pendingSendQueue.length = 0;
    this.unackedHistory.length = 0;
    this.setStatus('connected', null);

    room.onMessage(MSG.PONG, (msg: PongMessage) => {
      const now = Date.now();
      const rtt = Math.max(1, now - msg.clientTime);
      const delta = Math.abs(rtt - this.lastRtt);
      this.lastRtt = rtt;
      this.pingMs = this.pingMs === 0 ? rtt : this.pingMs * 0.75 + rtt * 0.25;
      this.jitterMs = this.jitterMs * 0.8 + delta * 0.2;

      if (this.lastTickTimeMs > 0 && msg.serverTick > this.lastServerTick) {
        const dtSec = (now - this.lastTickTimeMs) / 1000;
        if (dtSec > 0.2) {
          this.measuredServerTickHz = Math.round((msg.serverTick - this.lastServerTick) / dtSec);
        }
      }
      this.lastServerTick = msg.serverTick;
      this.lastTickTimeMs = now;
    });

    room.onStateChange((state) => {
      this.rxBytesWindow += 160; // Conservative delta estimate per patch
      this.syncStateToLocal(state);
    });

    room.onLeave((code) => {
      this.stopTimers();
      // Code 1000 / 4000 consented leave vs unexpected drop
      if (code !== 1000 && code !== 4000 && this.reconnectionToken && this.client) {
        this.attemptReconnect();
      } else {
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

  private attemptReconnect(): void {
    const token = this.reconnectionToken;
    const client = this.client;
    if (!token || !client) {
      this.setStatus('offline', 'Disconnected from server');
      return;
    }

    this.setStatus('reconnecting', 'Connection lost — attempting automatic recovery...');
    let attempts = 0;

    const tryOnce = async () => {
      attempts++;
      try {
        const recovered = await client.reconnect<OpenWorldStateInstance>(token);
        this.attachRoom(recovered);
      } catch {
        if (attempts < 4) {
          this.reconnectTimer = window.setTimeout(tryOnce, 1800 * attempts);
        } else {
          this.room = null;
          this.reconnectionToken = null;
          this.setStatus('error', 'Reconnection timed out. You can switch to Single-Player anytime.');
          this.callbacks.onLobbyChange?.(null);
        }
      }
    };

    this.reconnectTimer = window.setTimeout(tryOnce, 1200);
  }

  private syncStateToLocal(state: OpenWorldStateInstance): void {
    if (!this.room || !state) return;
    const localId = this.room.sessionId;
    const nowMs = performance.now();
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
          return;
        }
        this.reconcileLocalPlayer(p);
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
        swimState: p.swimState || 'none',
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

    // Sync shared authoritative vehicles so all players see driven cars, bikes, ATVs, boats & choppers
    if (this.callbacks.onVehicleSync && state.vehicles) {
      const vehicleList: RemoteVehicleSnapshot[] = [];
      state.vehicles.forEach((v) => {
        vehicleList.push({
          id: v.id,
          name: v.name,
          type: v.type,
          driverSessionId: v.driverSessionId || '',
          x: v.x,
          y: v.y,
          z: v.z,
          vx: v.vx,
          vz: v.vz,
          yaw: v.yaw,
          speed: v.speed,
          steer: v.steer,
          rotorRpm: v.rotorRpm,
        });
      });
      this.callbacks.onVehicleSync(vehicleList, localId);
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

  private reconcileLocalPlayer(serverPlayer: PlayerStateInstance): void {
    const ackSeq = serverPlayer.lastProcessedSeq || 0;
    if (ackSeq <= 0) return;

    // Discard acknowledged entries while finding the predicted state at ackSeq
    let matched: { px: number; py: number; pz: number } | null = null;
    while (this.unackedHistory.length > 0 && this.unackedHistory[0].seq <= ackSeq) {
      const entry = this.unackedHistory.shift()!;
      if (entry.seq === ackSeq) matched = entry;
    }

    if (!matched) return;
    // Delta-offset reconciliation: compare server pos at ackSeq against our predicted pos at ackSeq
    // (NOT against current pos 100ms later!) so high-speed movement never rubber-bands backwards!
    const dx = serverPlayer.x - matched.px;
    const dy = serverPlayer.y - matched.py;
    const dz = serverPlayer.z - matched.pz;
    const err = Math.hypot(dx, dz);
    const silentThreshold = Math.max(RECONCILE_SILENT_THRESHOLD_M, 0.75);
    const snapThreshold = Math.max(RECONCILE_SNAP_THRESHOLD_M, 6.5);
    if (err < silentThreshold) return;

    this.callbacks.onLocalReconcile?.({
      x: serverPlayer.x,
      y: serverPlayer.y,
      z: serverPlayer.z,
      dx,
      dy,
      dz,
      yaw: serverPlayer.yaw,
      lastProcessedSeq: ackSeq,
      snap: err >= snapThreshold,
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
