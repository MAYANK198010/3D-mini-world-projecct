/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Room, Client, CloseCode } from '@colyseus/core';
import { StateView } from '@colyseus/schema';
import {
  chunkKeyFromWorld,
  PROTOCOL_VERSION,
  STREAM_CHUNK_SIZE,
  WORLD_VERSION,
} from '../../src/shared/grid';
import {
  ALLOWED_SKINS,
  FAR_ENTITY_SYNC_HZ,
  generateRoomCode,
  InputCommand,
  INTEREST_NEAR_RADIUS_M,
  INTEREST_SUBSCRIBE_RADIUS_M,
  INTEREST_UNSUBSCRIBE_RADIUS_M,
  MSG,
  PingMessage,
  quantizePos,
  quantizeVel,
  quantizeYaw,
  sanitizeRoomCode,
  sanitizeUsername,
  SIM_FIXED_DT,
  SIM_TICK_HZ,
  validateInputBatch,
} from '../../src/shared/protocol';
import {
  createInitialSimState,
  isWithinAuthoritativeEnvelope,
  SharedVehicleType,
  SimEntityState,
  stepEntityPhysics,
} from '../../src/shared/physicsStep';
import {
  createServerColliderGrid,
  getSafeSpawnPoint,
  SERVER_DOOR_DEFS,
  SERVER_VEHICLE_SPAWNS,
} from '../../src/shared/worldColliders';
import {
  createInitialOpenWorldState,
  DoorState,
  OpenWorldStateInstance,
  PlayerState,
  PlayerStateInstance,
  VehicleState,
  VehicleStateInstance,
} from '../../src/shared/schemas';
import { getTerrainElevation } from '../../src/shared/terrainMath';
import { loadServerConfig, logJson, ServerConfig } from '../config';

// Shared immutable collider grid singleton across all rooms — saves RAM on 512 MB Render Free
let sharedColliderGrid: ReturnType<typeof createServerColliderGrid> | null = null;
function getSharedColliderGrid(): ReturnType<typeof createServerColliderGrid> {
  if (!sharedColliderGrid) {
    sharedColliderGrid = createServerColliderGrid();
  }
  return sharedColliderGrid;
}

// Trusted server-side config reference (never read from untrusted client JoinOptions)
let activeRoomServerConfig: ServerConfig | null = null;
export function setActiveRoomServerConfig(config: ServerConfig): void {
  activeRoomServerConfig = config;
}

// Lightweight live room registry for /health diagnostics (zero per-tick overhead)
const activeRoomsRegistry = new Set<OpenWorldRoom>();

export interface AggregatedRoomsDiagnostics {
  activeRooms: number;
  tickP50Ms: number;
  tickP95Ms: number;
  missedTicks: number;
  messagesPerSec: number;
  suppressedSchemaWrites: number;
}

export function getActiveRoomsDiagnostics(): AggregatedRoomsDiagnostics {
  let maxP50 = 0;
  let maxP95 = 0;
  let missedTicks = 0;
  let messagesPerSec = 0;
  let suppressedSchemaWrites = 0;

  for (const room of activeRoomsRegistry) {
    const d = room.getDiagnostics();
    if (d.tickP50Ms > maxP50) maxP50 = d.tickP50Ms;
    if (d.tickP95Ms > maxP95) maxP95 = d.tickP95Ms;
    missedTicks += d.missedTicks;
    messagesPerSec += d.messagesPerSec;
    suppressedSchemaWrites += d.suppressedSchemaWrites;
  }

  return {
    activeRooms: activeRoomsRegistry.size,
    tickP50Ms: +maxP50.toFixed(2),
    tickP95Ms: +maxP95.toFixed(2),
    missedTicks,
    messagesPerSec: Math.round(messagesPerSec),
    suppressedSchemaWrites,
  };
}

interface JoinOptions {
  name?: string;
  skin?: string;
  roomName?: string;
  isPrivate?: boolean;
  roomCode?: string;
  maxPlayers?: number;
  protocolVersion?: number;
  worldVersion?: string;
  clientToken?: string;
}

interface InternalPlayerRecord {
  sessionId: string;
  clientToken: string;
  sim: SimEntityState;
  schema: PlayerStateInstance;
  pendingInputs: InputCommand[];
  lastProcessedSeq: number;
  rateTokens: number;
  lastRateRefillMs: number;
  violations: number;
  subscribedPlayers: Set<string>;
  subscribedVehicles: Set<string>;
  lastSchemaWriteTick: number;
  lastChunkX: number;
  lastChunkZ: number;
  disconnected: boolean;
}

interface InternalVehicleRecord {
  id: string;
  type: Exclude<SharedVehicleType, 'none'>;
  name: string;
  driverSessionId: string;
  sim: SimEntityState;
  schema: VehicleStateInstance;
  lastSchemaWriteTick: number;
  lastChunkX: number;
  lastChunkZ: number;
}

const MAX_KICKED_TOKENS = 64;
const TICK_SAMPLE_RING_SIZE = 64;

function copySimStateInto(src: SimEntityState, dst: SimEntityState): void {
  dst.x = src.x;
  dst.y = src.y;
  dst.z = src.z;
  dst.vx = src.vx;
  dst.vy = src.vy;
  dst.vz = src.vz;
  dst.yaw = src.yaw;
  dst.speed = src.speed;
  dst.steerAngle = src.steerAngle;
  dst.grounded = src.grounded;
  dst.swimState = src.swimState;
  dst.poseMode = src.poseMode;
  dst.vehicleType = src.vehicleType;
  dst.vehicleId = src.vehicleId;
  dst.rotorRpm = src.rotorRpm;
}

/**
 * Authoritative Colyseus 0.18 Open-World Room optimized for Render Free (0.1 CPU / 512 MB RAM).
 *
 * Key optimizations & safeguards:
 *  - Shared immutable SpatialColliderGrid across rooms (zero per-room grid duplication)
 *  - Headless 30 Hz fixed simulation loop that idles cleanly when 0 active players are present
 *  - Zero-allocation hot tick path (pre-allocated scratch physics state, idle command, ring buffer)
 *  - Configurable delta patch rate (default 12 Hz) + StateView 260m/320m hysteresis
 *  - Explicit near (patchHz, <=160m) vs far (4 Hz, 160m-320m) schema mutation throttling
 *  - Server-config-enforced caps (default 4 players/room), input validation, rate limiting,
 *    anti-cheat envelope, vehicle ownership lock, host moderation, and socket backpressure guard.
 */
export class OpenWorldRoom extends Room<{ state: OpenWorldStateInstance }> {
  private readonly colliderGrid = getSharedColliderGrid();
  private readonly playerRecords = new Map<string, InternalPlayerRecord>();
  private readonly vehicleRecords = new Map<string, InternalVehicleRecord>();
  private readonly activeTokens = new Map<string, string>(); // clientToken -> sessionId
  private readonly kickedTokens = new Set<string>();

  // Pre-allocated scratch buffers for zero-GC 30 Hz tick execution on 0.1 CPU
  private readonly scratchPrevSim: SimEntityState = createInitialSimState(0, 0, 0);
  private readonly scratchIdleInput: InputCommand = {
    seq: 0,
    clientTick: 0,
    moveX: 0,
    moveZ: 0,
    yaw: 0,
    flags: 0,
  };
  private readonly tickSamples = new Float64Array(TICK_SAMPLE_RING_SIZE);
  private tickSampleCursor = 0;
  private tickSampleCount = 0;

  private serverConfig: ServerConfig = activeRoomServerConfig ?? loadServerConfig();
  private simTimeSec = 0;
  private spawnCounter = 0;
  private emptyDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTickStartMs = 0;
  private missedTickDeadlines = 0;
  private inboundMsgWindowCount = 0;
  private inboundMsgWindowStartMs = performance.now();
  private measuredMessagesPerSec = 0;
  private suppressedSchemaWrites = 0;

  public onCreate(options: JoinOptions): void {
    activeRoomsRegistry.add(this);
    this.serverConfig = activeRoomServerConfig ?? loadServerConfig();
    const cfg = this.serverConfig;

    const requestedMax = Number(options.maxPlayers ?? cfg.defaultMaxPlayersPerRoom);
    const maxPlayers = Math.max(
      2,
      Math.min(
        cfg.hardMaxPlayersPerRoom,
        Number.isFinite(requestedMax) ? requestedMax : cfg.defaultMaxPlayersPerRoom
      )
    );
    const isPrivate = Boolean(options.isPrivate);
    const roomCode = isPrivate
      ? sanitizeRoomCode(options.roomCode) || generateRoomCode(6)
      : generateRoomCode(6);
    const roomName = sanitizeUsername(options.roomName || 'VGrand Open World', 1001).slice(0, 28);

    this.maxClients = maxPlayers;
    this.autoDispose = true;
    this.patchRate = Math.round(1000 / cfg.serverPatchHz);

    this.state = createInitialOpenWorldState({
      roomName,
      roomCode,
      isPrivate,
      maxPlayers,
    });

    this.setMetadata({
      name: roomName,
      roomCode,
      isPrivate,
      maxPlayers,
      hostName: sanitizeUsername(options.name || 'Host'),
      worldVersion: WORLD_VERSION,
    });

    // Seed authoritative shared vehicle fleet
    for (const vDef of SERVER_VEHICLE_SPAWNS) {
      const groundY = Math.max(0.2, getTerrainElevation(vDef.x, vDef.z));
      const sim = createInitialSimState(vDef.x, vDef.z, vDef.yaw);
      sim.y = vDef.y !== undefined ? vDef.y : vDef.type === 'boat' ? 0.1 : groundY + 0.15;
      sim.vehicleType = vDef.type;
      sim.vehicleId = vDef.id;
      const cx = Math.floor(sim.x / STREAM_CHUNK_SIZE);
      const cz = Math.floor(sim.z / STREAM_CHUNK_SIZE);

      const vSchema = new VehicleState();
      vSchema.id = vDef.id;
      vSchema.name = vDef.name;
      vSchema.type = vDef.type;
      vSchema.driverSessionId = '';
      vSchema.x = quantizePos(sim.x);
      vSchema.y = quantizePos(sim.y);
      vSchema.z = quantizePos(sim.z);
      vSchema.vx = 0;
      vSchema.vz = 0;
      vSchema.yaw = quantizeYaw(sim.yaw);
      vSchema.speed = 0;
      vSchema.steer = 0;
      vSchema.rotorRpm = 0;
      vSchema.chunkKey = `${cx},${cz}`;

      this.state.vehicles.set(vDef.id, vSchema);
      this.vehicleRecords.set(vDef.id, {
        id: vDef.id,
        type: vDef.type,
        name: vDef.name,
        driverSessionId: '',
        sim,
        schema: vSchema,
        lastSchemaWriteTick: 0,
        lastChunkX: cx,
        lastChunkZ: cz,
      });
    }

    // Seed interactive doors
    for (const dDef of SERVER_DOOR_DEFS) {
      const door = new DoorState();
      door.id = dDef.id;
      door.isOpen = false;
      this.state.doors.set(dDef.id, door);
    }

    this.registerMessageHandlers();

    // Fixed 30 Hz authoritative server simulation loop
    this.setSimulationInterval(() => {
      this.runSimulationTick();
    }, 1000 / SIM_TICK_HZ);

    logJson('info', 'room_created', {
      roomId: this.roomId,
      roomName,
      isPrivate,
      maxPlayers,
      patchHz: cfg.serverPatchHz,
    });
  }

  public onAuth(_client: Client, options: JoinOptions): boolean {
    if (options.protocolVersion !== undefined && options.protocolVersion !== PROTOCOL_VERSION) {
      throw new Error(`Incompatible protocol version (expected ${PROTOCOL_VERSION})`);
    }
    if (options.worldVersion !== undefined && options.worldVersion !== WORLD_VERSION) {
      throw new Error(`World version mismatch (expected ${WORLD_VERSION})`);
    }
    if (this.state.isLocked) {
      throw new Error('Room is locked by host');
    }
    if (this.playerRecords.size >= this.maxClients) {
      throw new Error('Room is full');
    }
    if (this.state.isPrivate && this.playerRecords.size > 0) {
      const supplied = sanitizeRoomCode(options.roomCode);
      if (supplied !== this.state.roomCode) {
        throw new Error('Invalid private room code');
      }
    }
    if (options.clientToken && this.kickedTokens.has(options.clientToken)) {
      throw new Error('You were removed from this room by the host');
    }
    return true;
  }

  public onJoin(client: Client, options: JoinOptions): void {
    if (this.emptyDisposeTimer) {
      clearTimeout(this.emptyDisposeTimer);
      this.emptyDisposeTimer = null;
    }

    const clientToken =
      typeof options.clientToken === 'string' && options.clientToken.length >= 6
        ? options.clientToken.slice(0, 64)
        : client.sessionId;

    // Duplicate session protection: gracefully kick older stale connection with same token
    const prevSessionId = this.activeTokens.get(clientToken);
    if (prevSessionId && prevSessionId !== client.sessionId) {
      const prevClient = this.clients.find((c) => c.sessionId === prevSessionId);
      if (prevClient) {
        prevClient.leave(CloseCode.CONSENTED, 'duplicate_session');
      }
    }
    this.activeTokens.set(clientToken, client.sessionId);

    const name = sanitizeUsername(options.name, this.spawnCounter + 1);
    const skin = options.skin && ALLOWED_SKINS.has(options.skin) ? options.skin : 'luffy';
    const spawn = getSafeSpawnPoint(this.spawnCounter++);

    const sim = createInitialSimState(spawn.x, spawn.z, spawn.yaw);
    sim.y = spawn.y;
    const spawnCx = Math.floor(sim.x / STREAM_CHUNK_SIZE);
    const spawnCz = Math.floor(sim.z / STREAM_CHUNK_SIZE);

    const pSchema = new PlayerState();
    pSchema.sessionId = client.sessionId;
    pSchema.name = name;
    pSchema.skin = skin;
    pSchema.isHost = this.state.hostSessionId === '';
    pSchema.x = quantizePos(sim.x);
    pSchema.y = quantizePos(sim.y);
    pSchema.z = quantizePos(sim.z);
    pSchema.vx = 0;
    pSchema.vy = 0;
    pSchema.vz = 0;
    pSchema.yaw = quantizeYaw(sim.yaw);
    pSchema.speed = 0;
    pSchema.poseMode = 'idle';
    pSchema.inVehicleId = '';
    pSchema.vehicleType = 'none';
    pSchema.swimState = 'none';
    pSchema.lastProcessedSeq = 0;
    pSchema.pingMs = 0;
    pSchema.chunkKey = chunkKeyFromWorld(sim.x, sim.z);

    if (pSchema.isHost) {
      this.state.hostSessionId = client.sessionId;
      this.setMetadata({ ...this.metadata, hostName: name });
    }

    this.state.players.set(client.sessionId, pSchema);

    // Initialize Colyseus StateView for this client and always include self
    client.view = new StateView();
    client.view.add(pSchema);

    const rec: InternalPlayerRecord = {
      sessionId: client.sessionId,
      clientToken,
      sim,
      schema: pSchema,
      pendingInputs: [],
      lastProcessedSeq: 0,
      rateTokens: 45,
      lastRateRefillMs: Date.now(),
      violations: 0,
      subscribedPlayers: new Set([client.sessionId]),
      subscribedVehicles: new Set(),
      lastSchemaWriteTick: 0,
      lastChunkX: spawnCx,
      lastChunkZ: spawnCz,
      disconnected: false,
    };

    this.playerRecords.set(client.sessionId, rec);
    this.refreshClientInterestView(client, rec);

    // Immediately expose the newly joined player to nearby existing clients (no periodic delay)
    const subSq = INTEREST_SUBSCRIBE_RADIUS_M * INTEREST_SUBSCRIBE_RADIUS_M;
    for (const otherClient of this.clients) {
      if (otherClient.sessionId === client.sessionId || !otherClient.view) continue;
      const otherRec = this.playerRecords.get(otherClient.sessionId);
      if (!otherRec || otherRec.subscribedPlayers.has(client.sessionId)) continue;
      const dx = sim.x - otherRec.sim.x;
      const dz = sim.z - otherRec.sim.z;
      if (dx * dx + dz * dz <= subSq) {
        otherClient.view.add(pSchema);
        otherRec.subscribedPlayers.add(client.sessionId);
      }
    }

    logJson('info', 'player_joined', {
      roomId: this.roomId,
      sessionId: client.sessionId,
      name,
      players: this.playerRecords.size,
      maxPlayers: this.maxClients,
    });
  }

  public async onLeave(client: Client, code?: number): Promise<void> {
    const rec = this.playerRecords.get(client.sessionId);
    if (!rec) return;

    const consented = code === CloseCode.CONSENTED;
    rec.disconnected = true;

    // Allow abrupt network drops to reconnect seamlessly within configured grace window
    if (!consented) {
      try {
        await this.allowReconnection(client, this.serverConfig.reconnectGraceSeconds);
        rec.disconnected = false;
        client.view = new StateView();
        client.view.add(rec.schema);
        rec.subscribedPlayers = new Set([client.sessionId]);
        rec.subscribedVehicles = new Set();
        this.refreshClientInterestView(client, rec);
        logJson('info', 'player_reconnected', { roomId: this.roomId, sessionId: client.sessionId });
        return;
      } catch {
        // Reconnection timed out — proceed with cleanup
      }
    }

    // Release any vehicle owned by leaving player
    if (rec.sim.vehicleId) {
      this.releaseVehicle(rec);
    }

    // Remove from every other client's StateView
    for (const other of this.clients) {
      const otherRec = this.playerRecords.get(other.sessionId);
      if (otherRec && otherRec.subscribedPlayers.has(client.sessionId)) {
        other.view?.remove(rec.schema);
        otherRec.subscribedPlayers.delete(client.sessionId);
      }
    }

    this.state.players.delete(client.sessionId);
    this.playerRecords.delete(client.sessionId);
    if (this.activeTokens.get(rec.clientToken) === client.sessionId) {
      this.activeTokens.delete(rec.clientToken);
    }

    // Promote next remaining player to host if host left
    if (this.state.hostSessionId === client.sessionId) {
      const nextHost = this.playerRecords.values().next().value as InternalPlayerRecord | undefined;
      if (nextHost) {
        this.state.hostSessionId = nextHost.sessionId;
        nextHost.schema.isHost = true;
        this.setMetadata({ ...this.metadata, hostName: nextHost.schema.name });
      } else {
        this.state.hostSessionId = '';
      }
    }

    logJson('info', 'player_left', {
      roomId: this.roomId,
      sessionId: client.sessionId,
      remaining: this.playerRecords.size,
    });

    if (this.playerRecords.size === 0) {
      this.emptyDisposeTimer = setTimeout(() => {
        if (this.playerRecords.size === 0) {
          this.disconnect();
        }
      }, this.serverConfig.emptyRoomGraceSeconds * 1000);
    }
  }

  public onDispose(): void {
    activeRoomsRegistry.delete(this);
    if (this.emptyDisposeTimer) {
      clearTimeout(this.emptyDisposeTimer);
      this.emptyDisposeTimer = null;
    }
    this.playerRecords.clear();
    this.vehicleRecords.clear();
    this.activeTokens.clear();
    this.kickedTokens.clear();
    logJson('info', 'room_disposed', { roomId: this.roomId });
  }

  public getDiagnostics(): {
    tickP50Ms: number;
    tickP95Ms: number;
    missedTicks: number;
    messagesPerSec: number;
    suppressedSchemaWrites: number;
    players: number;
    vehicles: number;
  } {
    const count = this.tickSampleCount;
    if (count === 0) {
      return {
        tickP50Ms: 0,
        tickP95Ms: 0,
        missedTicks: this.missedTickDeadlines,
        messagesPerSec: this.measuredMessagesPerSec,
        suppressedSchemaWrites: this.suppressedSchemaWrites,
        players: this.playerRecords.size,
        vehicles: this.vehicleRecords.size,
      };
    }
    const sorted = Array.from(this.tickSamples.subarray(0, count)).sort((a, b) => a - b);
    const p50 = sorted[Math.min(count - 1, Math.floor(count * 0.5))];
    const p95 = sorted[Math.min(count - 1, Math.floor(count * 0.95))];
    return {
      tickP50Ms: +p50.toFixed(2),
      tickP95Ms: +p95.toFixed(2),
      missedTicks: this.missedTickDeadlines,
      messagesPerSec: this.measuredMessagesPerSec,
      suppressedSchemaWrites: this.suppressedSchemaWrites,
      players: this.playerRecords.size,
      vehicles: this.vehicleRecords.size,
    };
  }

  private recordInboundMessage(): void {
    this.inboundMsgWindowCount++;
    const now = performance.now();
    const elapsedSec = (now - this.inboundMsgWindowStartMs) / 1000;
    if (elapsedSec >= 1.0) {
      this.measuredMessagesPerSec = +(this.inboundMsgWindowCount / elapsedSec).toFixed(1);
      this.inboundMsgWindowCount = 0;
      this.inboundMsgWindowStartMs = now;
    }
  }

  private registerMessageHandlers(): void {
    this.onMessage(MSG.INPUT_BATCH, (client, raw) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 1)) return;

      // Wire-level maxPayload (8 KB) + strict validateInputBatch() guard size without JSON.stringify CPU burn
      const validated = validateInputBatch(raw);
      if (!validated.ok) {
        rec.violations++;
        if (rec.violations > 40) {
          client.leave(CloseCode.WITH_ERROR, 'invalid_input_flood');
        }
        return;
      }

      for (const cmd of validated.batch.inputs) {
        if (cmd.seq <= rec.lastProcessedSeq) continue; // Deduplicate replayed/stale packets
        if (rec.pendingInputs.length < 18) {
          rec.pendingInputs.push(cmd);
        }
      }
    });

    this.onMessage(MSG.PING, (client, payload: PingMessage) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 0.5)) return;
      const clientTime = Number(payload?.clientTime);
      if (!Number.isFinite(clientTime)) return;
      client.send(MSG.PONG, {
        clientTime,
        serverTime: Date.now(),
        serverTick: this.state.serverTick,
        patchHz: this.serverConfig.serverPatchHz,
        simHz: SIM_TICK_HZ,
      });
    });

    this.onMessage(MSG.SKIN_CHANGE, (client, payload: { skin?: string }) => {
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 2)) return;
      if (payload?.skin && ALLOWED_SKINS.has(payload.skin)) {
        rec.schema.skin = payload.skin;
      }
    });

    this.onMessage(MSG.DOOR_TOGGLE, (client, payload: { doorId?: string }) => {
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 2)) return;
      if (typeof payload?.doorId !== 'string') return;
      const door = this.state.doors.get(payload.doorId);
      const def = SERVER_DOOR_DEFS.find((d) => d.id === payload.doorId);
      if (!door || !def) return;
      if (Math.hypot(rec.sim.x - def.x, rec.sim.z - def.z) <= 8.0) {
        door.isOpen = !door.isOpen;
      }
    });

    this.onMessage(MSG.VEHICLE_ACTION, (client, payload: { action?: string; vehicleId?: string }) => {
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 3)) return;

      if (payload?.action === 'exit') {
        this.releaseVehicle(rec);
        return;
      }

      if (payload?.action === 'enter') {
        if (rec.sim.vehicleId) return;
        let best: InternalVehicleRecord | null = null;
        let bestDist = Infinity;
        for (const v of this.vehicleRecords.values()) {
          if (v.driverSessionId !== '') continue;
          if (payload.vehicleId && v.id !== payload.vehicleId) continue;
          const maxEnterDist = v.type === 'boat' ? 10.5 : v.type === 'helicopter' ? 8.5 : 7.5;
          const d = Math.hypot(v.sim.x - rec.sim.x, v.sim.z - rec.sim.z);
          if (d <= maxEnterDist && d < bestDist) {
            bestDist = d;
            best = v;
          }
        }
        if (best) {
          best.driverSessionId = client.sessionId;
          best.schema.driverSessionId = client.sessionId;
          rec.sim.vehicleId = best.id;
          rec.sim.vehicleType = best.type;
          rec.sim.x = best.sim.x;
          rec.sim.y = best.sim.y;
          rec.sim.z = best.sim.z;
          rec.sim.yaw = best.sim.yaw;
          rec.sim.speed = best.sim.speed;
          rec.sim.poseMode = 'drive';
          rec.schema.inVehicleId = best.id;
          rec.schema.vehicleType = best.type;
          this.writePlayerSchema(rec);
          this.writeVehicleSchema(best);

          // Immediately expose active vehicle to nearby clients
          const subSq = INTEREST_SUBSCRIBE_RADIUS_M * INTEREST_SUBSCRIBE_RADIUS_M;
          for (const otherClient of this.clients) {
            if (!otherClient.view) continue;
            const otherRec = this.playerRecords.get(otherClient.sessionId);
            if (!otherRec || otherRec.subscribedVehicles.has(best.id)) continue;
            const dx = best.sim.x - otherRec.sim.x;
            const dz = best.sim.z - otherRec.sim.z;
            if (dx * dx + dz * dz <= subSq) {
              otherClient.view.add(best.schema);
              otherRec.subscribedVehicles.add(best.id);
            }
          }
        }
      }
    });

    this.onMessage(MSG.ADMIN_KICK, (client, payload: { targetSessionId?: string }) => {
      if (this.state.hostSessionId !== client.sessionId) return;
      const targetId = typeof payload?.targetSessionId === 'string' ? payload.targetSessionId : '';
      if (!targetId || targetId === client.sessionId) return;
      const targetRec = this.playerRecords.get(targetId);
      const targetClient = this.clients.find((c) => c.sessionId === targetId);
      if (targetRec) {
        if (this.kickedTokens.size >= MAX_KICKED_TOKENS) {
          const oldest = this.kickedTokens.values().next().value;
          if (oldest) this.kickedTokens.delete(oldest);
        }
        this.kickedTokens.add(targetRec.clientToken);
      }
      if (targetClient) {
        targetClient.leave(CloseCode.WITH_ERROR, 'kicked_by_host');
      }
    });

    this.onMessage(MSG.ADMIN_LOCK, (client, payload: { locked?: boolean }) => {
      if (this.state.hostSessionId !== client.sessionId) return;
      this.state.isLocked = Boolean(payload?.locked);
    });

    this.onMessage(MSG.REPORT_PLAYER, (client, payload: { targetSessionId?: string; reason?: string }) => {
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 5)) return;
      logJson('warn', 'player_report', {
        roomId: this.roomId,
        reporter: client.sessionId,
        target: String(payload?.targetSessionId || '').slice(0, 64),
        reason: String(payload?.reason || '').slice(0, 120),
      });
    });
  }

  private consumeRateLimit(rec: InternalPlayerRecord, cost: number): boolean {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - rec.lastRateRefillMs) / 1000);
    rec.lastRateRefillMs = now;
    rec.rateTokens = Math.min(50, rec.rateTokens + elapsedSec * 35);
    if (rec.rateTokens < cost) {
      rec.violations++;
      return false;
    }
    rec.rateTokens -= cost;
    return true;
  }

  private releaseVehicle(rec: InternalPlayerRecord): void {
    const veh = this.vehicleRecords.get(rec.sim.vehicleId);
    if (veh && veh.driverSessionId === rec.sessionId) {
      veh.driverSessionId = '';
      veh.schema.driverSessionId = '';
      veh.sim.speed *= 0.4;
      veh.sim.vx = 0;
      veh.sim.vz = 0;
      this.writeVehicleSchema(veh);
    }
    rec.sim.vehicleId = '';
    rec.sim.vehicleType = 'none';
    rec.sim.poseMode = 'idle';
    rec.sim.x -= Math.cos(rec.sim.yaw) * 2.2;
    rec.sim.z += Math.sin(rec.sim.yaw) * 2.2;
    rec.sim.y = Math.max(0.2, getTerrainElevation(rec.sim.x, rec.sim.z));
    rec.sim.vx = 0;
    rec.sim.vy = 0;
    rec.sim.vz = 0;
    rec.sim.speed = 0;
    rec.schema.inVehicleId = '';
    rec.schema.vehicleType = 'none';
    this.writePlayerSchema(rec);
  }

  private runSimulationTick(): void {
    // Skip all simulation & schema work on empty rooms to save 0.1 vCPU
    if (this.playerRecords.size === 0) {
      this.lastTickStartMs = 0;
      return;
    }

    const t0 = performance.now();
    const budgetMs = 1000 / SIM_TICK_HZ;
    if (this.lastTickStartMs > 0 && t0 - this.lastTickStartMs > budgetMs * 1.85) {
      this.missedTickDeadlines++;
    }
    this.lastTickStartMs = t0;

    this.state.serverTick++;
    this.simTimeSec += SIM_FIXED_DT;
    this.state.timeCycle = (this.state.timeCycle + SIM_FIXED_DT * 0.0028) % 1.0;

    // 1. Step every connected player deterministically using shared 30 Hz physics (zero-alloc)
    for (const rec of this.playerRecords.values()) {
      if (rec.disconnected) continue;

      copySimStateInto(rec.sim, this.scratchPrevSim);
      const maxStepsThisTick = Math.min(2, rec.pendingInputs.length);

      if (maxStepsThisTick === 0) {
        this.scratchIdleInput.seq = rec.lastProcessedSeq;
        this.scratchIdleInput.clientTick = this.state.serverTick;
        this.scratchIdleInput.yaw = rec.sim.yaw;
        stepEntityPhysics(
          rec.sim,
          this.scratchIdleInput,
          this.simTimeSec,
          this.colliderGrid,
          SIM_FIXED_DT
        );
      } else {
        for (let i = 0; i < maxStepsThisTick; i++) {
          const cmd = rec.pendingInputs.shift()!;
          stepEntityPhysics(rec.sim, cmd, this.simTimeSec, this.colliderGrid, SIM_FIXED_DT);
          rec.lastProcessedSeq = cmd.seq;
        }
      }

      // Authoritative anti-cheat envelope check
      if (
        !isWithinAuthoritativeEnvelope(
          this.scratchPrevSim,
          rec.sim,
          SIM_FIXED_DT * Math.max(1, maxStepsThisTick)
        )
      ) {
        copySimStateInto(this.scratchPrevSim, rec.sim);
        rec.violations++;
      }

      // Sync authoritative vehicle state if driving
      if (rec.sim.vehicleId) {
        const veh = this.vehicleRecords.get(rec.sim.vehicleId);
        if (veh) {
          veh.sim.x = rec.sim.x;
          veh.sim.y = rec.sim.y;
          veh.sim.z = rec.sim.z;
          veh.sim.vx = rec.sim.vx;
          veh.sim.vz = rec.sim.vz;
          veh.sim.yaw = rec.sim.yaw;
          veh.sim.speed = rec.sim.speed;
          veh.sim.steerAngle = rec.sim.steerAngle;
          veh.sim.rotorRpm = rec.sim.rotorRpm;
        }
      }
    }

    // 2. Explicit near (serverPatchHz, <=160m) vs far (4 Hz, 160m-320m) schema update scheduling
    const farStrideTicks = Math.max(1, Math.round(SIM_TICK_HZ / FAR_ENTITY_SYNC_HZ));
    const nearStrideTicks = Math.max(1, Math.round(SIM_TICK_HZ / this.serverConfig.serverPatchHz));

    for (const rec of this.playerRecords.values()) {
      const hasNearbyPeer = this.hasObserverWithin(
        rec.sim.x,
        rec.sim.z,
        INTEREST_NEAR_RADIUS_M,
        rec.sessionId
      );
      const hasUnbroadcastedAck = rec.lastProcessedSeq !== rec.schema.lastProcessedSeq;
      const stride =
        hasNearbyPeer || rec.pendingInputs.length > 0 || hasUnbroadcastedAck
          ? nearStrideTicks
          : farStrideTicks;
      if (this.state.serverTick - rec.lastSchemaWriteTick >= stride) {
        rec.lastSchemaWriteTick = this.state.serverTick;
        this.writePlayerSchema(rec);
      }
    }

    for (const veh of this.vehicleRecords.values()) {
      if (!veh.driverSessionId && Math.abs(veh.sim.speed) < 0.05) continue;
      const hasNearby = this.hasObserverWithin(veh.sim.x, veh.sim.z, INTEREST_NEAR_RADIUS_M);
      const stride = hasNearby ? nearStrideTicks : farStrideTicks;
      if (this.state.serverTick - veh.lastSchemaWriteTick >= stride) {
        veh.lastSchemaWriteTick = this.state.serverTick;
        this.writeVehicleSchema(veh);
      }
    }

    // 3. Refresh spatial interest views every 9 ticks (~3.3 Hz) with 260m/320m hysteresis
    if (this.state.serverTick % 9 === 0) {
      for (const client of this.clients) {
        const rec = this.playerRecords.get(client.sessionId);
        if (rec) this.refreshClientInterestView(client, rec);
      }
    }

    const dur = performance.now() - t0;
    if (dur > budgetMs) {
      this.missedTickDeadlines++;
    }
    this.tickSamples[this.tickSampleCursor] = dur;
    this.tickSampleCursor = (this.tickSampleCursor + 1) % TICK_SAMPLE_RING_SIZE;
    if (this.tickSampleCount < TICK_SAMPLE_RING_SIZE) {
      this.tickSampleCount++;
    }
  }

  private hasObserverWithin(x: number, z: number, radiusM: number, excludeSessionId?: string): boolean {
    const rSq = radiusM * radiusM;
    for (const other of this.playerRecords.values()) {
      if (other.sessionId === excludeSessionId || other.disconnected) continue;
      const dx = other.sim.x - x;
      const dz = other.sim.z - z;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
  }

  /**
   * Idle-entity delta suppression: only assigns schema properties when quantized values change,
   * eliminating redundant Colyseus binary patches & serialization CPU for stationary players.
   */
  private writePlayerSchema(rec: InternalPlayerRecord): void {
    const s = rec.schema;
    const qx = quantizePos(rec.sim.x);
    const qy = quantizePos(rec.sim.y);
    const qz = quantizePos(rec.sim.z);
    const qvx = quantizeVel(rec.sim.vx);
    const qvy = quantizeVel(rec.sim.vy);
    const qvz = quantizeVel(rec.sim.vz);
    const qyaw = quantizeYaw(rec.sim.yaw);
    const qspeed = quantizeVel(rec.sim.speed);

    let changed = false;
    if (s.x !== qx) { s.x = qx; changed = true; }
    if (s.y !== qy) { s.y = qy; changed = true; }
    if (s.z !== qz) { s.z = qz; changed = true; }
    if (s.vx !== qvx) { s.vx = qvx; changed = true; }
    if (s.vy !== qvy) { s.vy = qvy; changed = true; }
    if (s.vz !== qvz) { s.vz = qvz; changed = true; }
    if (s.yaw !== qyaw) { s.yaw = qyaw; changed = true; }
    if (s.speed !== qspeed) { s.speed = qspeed; changed = true; }
    if (s.poseMode !== rec.sim.poseMode) { s.poseMode = rec.sim.poseMode; changed = true; }
    if (s.swimState !== rec.sim.swimState) { s.swimState = rec.sim.swimState; changed = true; }
    if (s.lastProcessedSeq !== rec.lastProcessedSeq) { s.lastProcessedSeq = rec.lastProcessedSeq; changed = true; }

    const cx = Math.floor(rec.sim.x / STREAM_CHUNK_SIZE);
    const cz = Math.floor(rec.sim.z / STREAM_CHUNK_SIZE);
    if (cx !== rec.lastChunkX || cz !== rec.lastChunkZ) {
      rec.lastChunkX = cx;
      rec.lastChunkZ = cz;
      s.chunkKey = `${cx},${cz}`;
      changed = true;
    }

    if (!changed) {
      this.suppressedSchemaWrites++;
    }
  }

  private writeVehicleSchema(veh: InternalVehicleRecord): void {
    const s = veh.schema;
    const qx = quantizePos(veh.sim.x);
    const qy = quantizePos(veh.sim.y);
    const qz = quantizePos(veh.sim.z);
    const qvx = quantizeVel(veh.sim.vx);
    const qvz = quantizeVel(veh.sim.vz);
    const qyaw = quantizeYaw(veh.sim.yaw);
    const qspeed = quantizeVel(veh.sim.speed);
    const qsteer = quantizeYaw(veh.sim.steerAngle);
    const qrpm = Math.round(veh.sim.rotorRpm);

    let changed = false;
    if (s.x !== qx) { s.x = qx; changed = true; }
    if (s.y !== qy) { s.y = qy; changed = true; }
    if (s.z !== qz) { s.z = qz; changed = true; }
    if (s.vx !== qvx) { s.vx = qvx; changed = true; }
    if (s.vz !== qvz) { s.vz = qvz; changed = true; }
    if (s.yaw !== qyaw) { s.yaw = qyaw; changed = true; }
    if (s.speed !== qspeed) { s.speed = qspeed; changed = true; }
    if (s.steer !== qsteer) { s.steer = qsteer; changed = true; }
    if (s.rotorRpm !== qrpm) { s.rotorRpm = qrpm; changed = true; }

    const cx = Math.floor(veh.sim.x / STREAM_CHUNK_SIZE);
    const cz = Math.floor(veh.sim.z / STREAM_CHUNK_SIZE);
    if (cx !== veh.lastChunkX || cz !== veh.lastChunkZ) {
      veh.lastChunkX = cx;
      veh.lastChunkZ = cz;
      s.chunkKey = `${cx},${cz}`;
      changed = true;
    }

    if (!changed) {
      this.suppressedSchemaWrites++;
    }
  }

  /**
   * Hysteresis-guarded per-client interest management via Colyseus StateView:
   *  - Subscribe entities entering <= 260m
   *  - Unsubscribe entities leaving > 320m (prevents boundary oscillation)
   *  - Backpressure guard: skip adding far vehicles if client socket send queue is congested.
   */
  private refreshClientInterestView(client: Client, rec: InternalPlayerRecord): void {
    if (!client.view) return;

    const rawSocket = (client as unknown as { ref?: { bufferedAmount?: number } }).ref;
    const isCongested = (rawSocket?.bufferedAmount ?? 0) > this.serverConfig.maxBufferedAmountBytes;
    const subSq = INTEREST_SUBSCRIBE_RADIUS_M * INTEREST_SUBSCRIBE_RADIUS_M;
    const unsubSq = INTEREST_UNSUBSCRIBE_RADIUS_M * INTEREST_UNSUBSCRIBE_RADIUS_M;

    for (const other of this.playerRecords.values()) {
      if (other.sessionId === rec.sessionId) continue;
      const dx = other.sim.x - rec.sim.x;
      const dz = other.sim.z - rec.sim.z;
      const dSq = dx * dx + dz * dz;
      const subscribed = rec.subscribedPlayers.has(other.sessionId);

      if (!subscribed && dSq <= subSq) {
        client.view.add(other.schema);
        rec.subscribedPlayers.add(other.sessionId);
      } else if (subscribed && dSq > unsubSq) {
        client.view.remove(other.schema);
        rec.subscribedPlayers.delete(other.sessionId);
      }
    }

    for (const veh of this.vehicleRecords.values()) {
      const dx = veh.sim.x - rec.sim.x;
      const dz = veh.sim.z - rec.sim.z;
      const dSq = dx * dx + dz * dz;
      const subscribed = rec.subscribedVehicles.has(veh.id);

      if (!subscribed && !isCongested && dSq <= subSq) {
        client.view.add(veh.schema);
        rec.subscribedVehicles.add(veh.id);
      } else if (subscribed && dSq > unsubSq) {
        client.view.remove(veh.schema);
        rec.subscribedVehicles.delete(veh.id);
      }
    }
  }
}
