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
  PLAYER_ACTION_COOLDOWN_MS,
  PLAYER_STRIKE_DAMAGE,
  PLAYER_STRIKE_RANGE_M,
  quantizePos,
  quantizeQuat,
  quantizeVel,
  quantizeYaw,
  sanitizeRoomCode,
  sanitizeUsername,
  SIM_FIXED_DT,
  SIM_TICK_HZ,
  validateInputBatch,
  validatePlayerAction,
  validateVehicleSeatAction,
  validateVehicleSnapshot,
  validateWorldInteract,
  VehicleSeatResultMessage,
  WorldInteractResultMessage,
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
  InteractableState,
  InteractableStateInstance,
  NpcHealthState,
  NpcHealthStateInstance,
  OpenWorldStateInstance,
  PlayerState,
  PlayerStateInstance,
  VehicleState,
  VehicleStateInstance,
} from '../../src/shared/schemas';
import {
  decodeSeatOccupants,
  encodeSeatOccupants,
  findAvailableSeatIndex,
  getVehicleSeatDef,
} from '../../src/shared/vehicleSeats';
import {
  DEFAULT_MAX_HEALTH,
  findNearestUnobstructedPosition,
  HealthComponent,
  NPC_RESPAWN_DELAY_MS,
  NpcRespawnScheduler,
} from '../../src/shared/healthSystem';
import {
  encodeOccupantsCsv,
  WORLD_INTERACTABLE_BY_ID,
} from '../../src/shared/worldInteractables';
import { clampToCoastalBarrier, getTerrainElevation } from '../../src/shared/terrainMath';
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
  seatIndex: number; // -1 when not in a vehicle
  seatRole: 'driver' | 'passenger' | 'none';
  interactObjectId: string;
  interactSlot: number;
  health: HealthComponent;
  isGuarding: boolean;
  actionState: string;
  actionUntilMs: number;
  lastStrikeAtMs: number;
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
  ownerEpoch: number;
  lastSnapshotSeq: number;
  lastSnapshotAtMs: number;
  driverAcquiredAtMs: number;
  usesSnapshotSync: boolean;
  hasPendingSnapshotWrite: boolean;
  seats: Map<number, string>; // seatIndex -> sessionId
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  angVelY: number;
  animState: string;
  sim: SimEntityState;
  schema: VehicleStateInstance;
  lastSchemaWriteTick: number;
  lastChunkX: number;
  lastChunkZ: number;
}

interface InternalNpcRecord {
  id: string;
  npcType: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: HealthComponent;
  schema: NpcHealthStateInstance | null;
}

// Baseline server-tracked NPC anchors matching src/game/npcSystem.ts indices npc_0..npc_22
const SERVER_NPC_SPAWNS: readonly { id: string; type: string; x: number; z: number; fixedY?: number }[] = [
  { id: 'npc_0', type: 'soldier', x: 13.0, z: 73.5, fixedY: 3.25 },
  { id: 'npc_1', type: 'soldier', x: 1.5, z: 67.5, fixedY: 3.25 },
  { id: 'npc_2', type: 'maxim', x: 22.8, z: 58.6, fixedY: 3.25 },
  { id: 'npc_3', type: 'luffy', x: 5.2, z: 55.0, fixedY: 3.25 },
  { id: 'npc_4', type: 'luffy_wano', x: 19.5, z: 65.0, fixedY: 3.25 },
  { id: 'npc_5', type: 'luffy', x: -77.0, z: 41.0, fixedY: 1.2 },
  { id: 'npc_6', type: 'maxim', x: -75.5, z: 33.5, fixedY: 1.2 },
  { id: 'npc_7', type: 'soldier', x: -78.0, z: 56.0, fixedY: 1.2 },
  { id: 'npc_8', type: 'luffy_wano', x: -70.0, z: 84.5, fixedY: 1.0 },
  { id: 'npc_9', type: 'maxim', x: -24.0, z: 21.5 },
  { id: 'npc_10', type: 'luffy', x: -20.5, z: 26.5 },
  { id: 'npc_11', type: 'soldier', x: -32.0, z: 32.0 },
  { id: 'npc_12', type: 'soldier', x: 38.5, z: -18.5 },
  { id: 'npc_13', type: 'maxim', x: 42.5, z: -24.5 },
  { id: 'npc_14', type: 'maxim', x: 251.5, z: 17.5 },
  { id: 'npc_15', type: 'soldier', x: 269.0, z: 18.0 },
  { id: 'npc_16', type: 'luffy', x: 250.0, z: 22.0 },
  { id: 'npc_17', type: 'luffy_wano', x: 82.0, z: 116.0, fixedY: 4.2 },
  { id: 'npc_18', type: 'luffy_wano', x: 74.0, z: 118.0, fixedY: 4.2 },
  { id: 'npc_19', type: 'maxim', x: 88.0, z: 115.0, fixedY: 4.2 },
  { id: 'npc_20', type: 'soldier', x: 113.5, z: -138.0, fixedY: 3.6 },
  { id: 'npc_21', type: 'soldier', x: 111.5, z: -144.0, fixedY: 3.6 },
  { id: 'npc_22', type: 'maxim', x: 104.0, z: -124.5, fixedY: 3.6 },
];

const MAX_KICKED_TOKENS = 64;
const TICK_SAMPLE_RING_SIZE = 64;

function yawToQuatY(yaw: number): { qx: number; qy: number; qz: number; qw: number } {
  const half = yaw * 0.5;
  return {
    qx: 0,
    qy: quantizeQuat(Math.sin(half)),
    qz: 0,
    qw: quantizeQuat(Math.cos(half)),
  };
}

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
 * Key optimizations & authoritative safeguards:
 *  - Shared immutable SpatialColliderGrid across rooms
 *  - Atomic multi-seat Vehicle Ownership & Epoch Arbitration + Validated Driver Vehicle Snapshots
 *  - Seated passengers inherit synchronized vehicle transforms (zero conflicting physics)
 *  - Atomic World Interactable Occupancy (benches, chairs, beds; bed rest never alters global timeCycle)
 *  - Authoritative Player & NPC Health, Stylized Actions, Manual Player Respawn & Centralized 60s NPC Respawn Scheduler
 *  - Configurable delta patch rate (default 12 Hz) + StateView 260m/320m hysteresis + zero-alloc 30 Hz tick
 */
export class OpenWorldRoom extends Room<{ state: OpenWorldStateInstance }> {
  private readonly colliderGrid = getSharedColliderGrid();
  private readonly playerRecords = new Map<string, InternalPlayerRecord>();
  private readonly vehicleRecords = new Map<string, InternalVehicleRecord>();
  private readonly interactableSlots = new Map<string, Map<number, string>>();
  private readonly npcRecords = new Map<string, InternalNpcRecord>();
  private readonly npcRespawnScheduler = new NpcRespawnScheduler(NPC_RESPAWN_DELAY_MS);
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

    // Seed authoritative shared vehicle fleet with initial quaternion & ownership epoch
    for (const vDef of SERVER_VEHICLE_SPAWNS) {
      const groundY = Math.max(0.2, getTerrainElevation(vDef.x, vDef.z));
      const sim = createInitialSimState(vDef.x, vDef.z, vDef.yaw);
      sim.y = vDef.y !== undefined ? vDef.y : vDef.type === 'boat' ? 0.1 : groundY + 0.15;
      sim.vehicleType = vDef.type;
      sim.vehicleId = vDef.id;
      const cx = Math.floor(sim.x / STREAM_CHUNK_SIZE);
      const cz = Math.floor(sim.z / STREAM_CHUNK_SIZE);
      const q = yawToQuatY(sim.yaw);

      const vSchema = new VehicleState();
      vSchema.id = vDef.id;
      vSchema.name = vDef.name;
      vSchema.type = vDef.type;
      vSchema.driverSessionId = '';
      vSchema.ownerEpoch = 1;
      vSchema.seq = 0;
      vSchema.serverTick = 0;
      vSchema.seatsCsv = '';
      vSchema.x = quantizePos(sim.x);
      vSchema.y = quantizePos(sim.y);
      vSchema.z = quantizePos(sim.z);
      vSchema.qx = q.qx;
      vSchema.qy = q.qy;
      vSchema.qz = q.qz;
      vSchema.qw = q.qw;
      vSchema.vx = 0;
      vSchema.vy = 0;
      vSchema.vz = 0;
      vSchema.yaw = quantizeYaw(sim.yaw);
      vSchema.angVelY = 0;
      vSchema.speed = 0;
      vSchema.steer = 0;
      vSchema.rotorRpm = 0;
      vSchema.animState = 'parked';
      vSchema.chunkKey = `${cx},${cz}`;

      this.state.vehicles.set(vDef.id, vSchema);
      this.vehicleRecords.set(vDef.id, {
        id: vDef.id,
        type: vDef.type,
        name: vDef.name,
        driverSessionId: '',
        ownerEpoch: 1,
        lastSnapshotSeq: 0,
        lastSnapshotAtMs: 0,
        driverAcquiredAtMs: 0,
        usesSnapshotSync: false,
        hasPendingSnapshotWrite: false,
        seats: new Map(),
        qx: q.qx,
        qy: q.qy,
        qz: q.qz,
        qw: q.qw,
        angVelY: 0,
        animState: 'parked',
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

    // Seed lightweight server-side NPC health registry (schema entries created lazily on damage to save bandwidth)
    for (const nDef of SERVER_NPC_SPAWNS) {
      const y = nDef.fixedY ?? getTerrainElevation(nDef.x, nDef.z);
      this.npcRecords.set(nDef.id, {
        id: nDef.id,
        npcType: nDef.type,
        x: nDef.x,
        y,
        z: nDef.z,
        yaw: 0,
        health: new HealthComponent(DEFAULT_MAX_HEALTH),
        schema: null,
      });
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
    const health = new HealthComponent(DEFAULT_MAX_HEALTH);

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
    pSchema.seatIndex = -1;
    pSchema.seatRole = 'none';
    pSchema.interactObjectId = '';
    pSchema.interactSlot = -1;
    pSchema.swimState = 'none';
    pSchema.health = health.currentHealth;
    pSchema.maxHealth = health.maxHealth;
    pSchema.healthVersion = health.version;
    pSchema.isActive = true;
    pSchema.actionState = 'none';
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
      seatIndex: -1,
      seatRole: 'none',
      interactObjectId: '',
      interactSlot: -1,
      health,
      isGuarding: false,
      actionState: 'none',
      actionUntilMs: 0,
      lastStrikeAtMs: 0,
      rateTokens: 50,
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

    // Immediately expose the newly joined player to nearby existing clients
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

    // Immediately vacate driver authority on abrupt disconnect so vehicle does not freeze stuck for other players
    // (Passengers can switch into driver seat or exit cleanly while reconnection grace runs)
    if (!consented && rec.sim.vehicleId && rec.seatRole === 'driver') {
      const veh = this.vehicleRecords.get(rec.sim.vehicleId);
      if (veh && veh.driverSessionId === rec.sessionId) {
        this.advanceVehicleEpoch(veh, '');
        this.writeVehicleSchema(veh, true);
      }
    }

    // Allow abrupt network drops to reconnect seamlessly within configured grace window
    if (!consented) {
      try {
        await this.allowReconnection(client, this.serverConfig.reconnectGraceSeconds);
        rec.disconnected = false;
        // If player was still assigned to seat 0 and nobody else took driver seat, restore authority
        if (rec.sim.vehicleId && rec.seatIndex === 0) {
          const veh = this.vehicleRecords.get(rec.sim.vehicleId);
          if (veh && veh.driverSessionId === '' && veh.seats.get(0) === rec.sessionId) {
            this.advanceVehicleEpoch(veh, rec.sessionId);
            this.writeVehicleSchema(veh, true);
          }
        }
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

    // Release any vehicle seat and world interactable held by leaving player
    if (rec.sim.vehicleId) {
      this.releaseVehicleSeat(rec, false);
    }
    if (rec.interactObjectId) {
      this.releaseWorldInteractable(rec);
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
    this.interactableSlots.clear();
    this.npcRecords.clear();
    this.npcRespawnScheduler.clear();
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
      if (!rec.health.isActive) return;

      const validated = validateInputBatch(raw);
      if (!validated.ok) {
        rec.violations++;
        if (rec.violations > 40) {
          client.leave(CloseCode.WITH_ERROR, 'invalid_input_flood');
        }
        return;
      }

      for (const cmd of validated.batch.inputs) {
        if (cmd.seq <= rec.lastProcessedSeq) continue;
        if (rec.pendingInputs.length < 18) {
          rec.pendingInputs.push(cmd);
        }
      }
    });

    // Validated authoritative driver vehicle snapshot handler (eliminates client/server vehicle physics fight!)
    this.onMessage(MSG.VEHICLE_SNAPSHOT, (client, raw) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 0.9)) return;
      if (!rec.health.isActive) return;

      const validated = validateVehicleSnapshot(raw);
      if (!validated.ok) {
        rec.violations++;
        return;
      }
      const snap = validated.snapshot;
      const veh = this.vehicleRecords.get(snap.vehicleId);
      if (!veh) return;

      // Strict ownership, epoch, and monotonic sequence checks
      if (veh.driverSessionId !== client.sessionId || rec.sim.vehicleId !== veh.id || rec.seatRole !== 'driver') {
        return;
      }
      if (snap.ownerEpoch !== veh.ownerEpoch) {
        return; // Reject stale epoch from previous owner
      }
      if (snap.seq <= veh.lastSnapshotSeq) {
        return; // Reject out-of-order or duplicate snapshot
      }

      const nowMs = Date.now();
      const rawElapsedSec =
        veh.lastSnapshotAtMs > 0
          ? Math.max(0.025, (nowMs - veh.lastSnapshotAtMs) / 1000)
          : veh.driverAcquiredAtMs > 0
          ? Math.max(0.25, (nowMs - veh.driverAcquiredAtMs) / 1000)
          : 0.5;
      // Allow up to 3.5s elapsed window so transient WiFi/mobile stalls recover without envelope deadlock
      const dtSec = Math.min(3.5, rawElapsedSec);

      // Authoritative speed/displacement anti-cheat envelope check (aligned with actual vehicle + boost speeds)
      const maxVehicleSpeed =
        veh.type === 'car'
          ? 132
          : veh.type === 'bike'
          ? 120
          : veh.type === 'helicopter'
          ? 85
          : veh.type === 'rover'
          ? 80
          : veh.type === 'atv'
          ? 68
          : 45;
      const dx = snap.x - veh.sim.x;
      const dy = snap.y - veh.sim.y;
      const dz = snap.z - veh.sim.z;
      const horizDist = Math.hypot(dx, dz);
      const maxAllowedDist = maxVehicleSpeed * dtSec + 18.0;
      if (horizDist > maxAllowedDist || Math.abs(dy) > 55 * dtSec + 16.0) {
        rec.violations++;
        // Push authoritative correction immediately so out-of-sync driver resyncs cleanly instead of silent freeze
        this.writeVehicleSchema(veh, true);
        return;
      }

      // Clamp to shared coastal perimeter barrier
      const clamped = clampToCoastalBarrier(snap.x, snap.z);
      veh.sim.x = clamped.x;
      veh.sim.z = clamped.z;
      veh.sim.y = veh.type === 'helicopter' ? Math.max(-2, Math.min(325, snap.y)) : snap.y;
      veh.sim.vx = snap.vx;
      veh.sim.vy = snap.vy;
      veh.sim.vz = snap.vz;
      veh.sim.yaw = snap.yaw;
      veh.sim.speed = snap.speed;
      veh.sim.steerAngle = snap.steer;
      veh.sim.rotorRpm = snap.rotorRpm;
      veh.qx = snap.qx;
      veh.qy = snap.qy;
      veh.qz = snap.qz;
      veh.qw = snap.qw;
      veh.angVelY = snap.angVelY;
      veh.animState = snap.animState ?? 'drive';
      veh.lastSnapshotSeq = snap.seq;
      veh.lastSnapshotAtMs = nowMs;
      veh.usesSnapshotSync = true;
      veh.hasPendingSnapshotWrite = true;

      // Keep every seated occupant (driver + all passengers) attached to vehicle transform on server
      this.syncVehicleOccupantPositions(veh);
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
      if (!rec || !rec.health.isActive || !this.consumeRateLimit(rec, 2)) return;
      if (typeof payload?.doorId !== 'string') return;
      const door = this.state.doors.get(payload.doorId);
      const def = SERVER_DOOR_DEFS.find((d) => d.id === payload.doorId);
      if (!door || !def) return;
      if (Math.hypot(rec.sim.x - def.x, rec.sim.z - def.z) <= 8.0) {
        door.isOpen = !door.isOpen;
      }
    });

    // Backward-compatible legacy MSG.VEHICLE_ACTION mapped directly to atomic multi-seat handler
    this.onMessage(MSG.VEHICLE_ACTION, (client, payload: { action?: string; vehicleId?: string; seatIndex?: number }) => {
      this.recordInboundMessage();
      if (payload?.action === 'enter' || payload?.action === 'exit') {
        this.handleVehicleSeatAction(client, {
          action: payload.action,
          vehicleId: typeof payload.vehicleId === 'string' ? payload.vehicleId : undefined,
          seatIndex: typeof payload.seatIndex === 'number' ? payload.seatIndex : undefined,
        });
      }
    });

    // Authoritative multi-seat enter / exit / switch arbitration
    this.onMessage(MSG.VEHICLE_SEAT_ACTION, (client, raw) => {
      this.recordInboundMessage();
      const validated = validateVehicleSeatAction(raw);
      if (!validated.ok) return;
      this.handleVehicleSeatAction(client, validated.message);
    });

    // Authoritative World Interactables (benches, chairs, sofas, beds)
    this.onMessage(MSG.WORLD_INTERACT, (client, raw) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 2.5)) return;
      const validated = validateWorldInteract(raw);
      if (!validated.ok) return;
      this.handleWorldInteract(client, rec, validated.message);
    });

    // Authoritative stylized non-graphic action controls (strike & guard)
    this.onMessage(MSG.PLAYER_ACTION, (client, raw) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 2)) return;
      const validated = validatePlayerAction(raw);
      if (!validated.ok) return;
      this.handlePlayerAction(rec, validated.message);
    });

    // Authoritative manual player respawn (only when player is inactive at 0 HP)
    this.onMessage(MSG.PLAYER_RESPAWN, (client) => {
      this.recordInboundMessage();
      const rec = this.playerRecords.get(client.sessionId);
      if (!rec || !this.consumeRateLimit(rec, 3)) return;
      this.handlePlayerRespawn(rec);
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

  private handleVehicleSeatAction(
    client: Client,
    msg: { action: 'enter' | 'exit' | 'switch'; vehicleId?: string; seatIndex?: number; preferPassenger?: boolean }
  ): void {
    const rec = this.playerRecords.get(client.sessionId);
    if (!rec || !this.consumeRateLimit(rec, 3)) return;

    const sendResult = (res: VehicleSeatResultMessage) => {
      client.send(MSG.VEHICLE_SEAT_RESULT, res);
    };

    if (msg.action === 'exit') {
      const prevVehId = rec.sim.vehicleId;
      if (!prevVehId) {
        sendResult({
          accepted: false,
          action: 'exit',
          vehicleId: '',
          seatIndex: -1,
          seatRole: 'none',
          ownerEpoch: 0,
          reason: 'not_in_vehicle',
        });
        return;
      }
      const veh = this.vehicleRecords.get(prevVehId);
      this.releaseVehicleSeat(rec, true);
      sendResult({
        accepted: true,
        action: 'exit',
        vehicleId: prevVehId,
        seatIndex: -1,
        seatRole: 'none',
        ownerEpoch: veh?.ownerEpoch ?? 0,
      });
      return;
    }

    if (!rec.health.isActive) {
      sendResult({
        accepted: false,
        action: msg.action,
        vehicleId: msg.vehicleId ?? '',
        seatIndex: -1,
        seatRole: 'none',
        ownerEpoch: 0,
        reason: 'player_inactive',
      });
      return;
    }

    if (msg.action === 'switch') {
      if (!rec.sim.vehicleId) {
        sendResult({
          accepted: false,
          action: 'switch',
          vehicleId: '',
          seatIndex: -1,
          seatRole: 'none',
          ownerEpoch: 0,
          reason: 'not_in_vehicle',
        });
        return;
      }
      const veh = this.vehicleRecords.get(rec.sim.vehicleId);
      if (!veh) return;

      const targetSeatIdx = findAvailableSeatIndex(veh.type, veh.seats, msg.seatIndex, false);
      if (targetSeatIdx < 0) {
        sendResult({
          accepted: false,
          action: 'switch',
          vehicleId: veh.id,
          seatIndex: rec.seatIndex,
          seatRole: rec.seatRole,
          ownerEpoch: veh.ownerEpoch,
          reason: 'no_free_seat',
        });
        return;
      }

      const targetDef = getVehicleSeatDef(veh.type, targetSeatIdx);
      if (!targetDef) return;

      // Atomically vacate previous seat & claim new seat
      const prevWasDriver = rec.seatRole === 'driver';
      veh.seats.delete(rec.seatIndex);
      if (prevWasDriver && veh.driverSessionId === rec.sessionId) {
        this.advanceVehicleEpoch(veh, '');
      }

      veh.seats.set(targetSeatIdx, rec.sessionId);
      rec.seatIndex = targetSeatIdx;
      rec.seatRole = targetDef.role;
      rec.sim.poseMode = targetDef.role === 'driver' ? 'drive' : 'passenger';

      if (targetDef.role === 'driver') {
        this.advanceVehicleEpoch(veh, rec.sessionId);
      }

      this.syncVehicleOccupantPositions(veh);
      this.writeVehicleSchema(veh, true);
      this.writePlayerSchema(rec);

      sendResult({
        accepted: true,
        action: 'switch',
        vehicleId: veh.id,
        seatIndex: targetSeatIdx,
        seatRole: targetDef.role,
        ownerEpoch: veh.ownerEpoch,
      });
      return;
    }

    // ENTER vehicle seat
    if (rec.sim.vehicleId) {
      sendResult({
        accepted: false,
        action: 'enter',
        vehicleId: msg.vehicleId ?? '',
        seatIndex: rec.seatIndex,
        seatRole: rec.seatRole,
        ownerEpoch: 0,
        reason: 'already_in_vehicle',
      });
      return;
    }

    let best: InternalVehicleRecord | null = null;
    let bestDist = Infinity;
    for (const v of this.vehicleRecords.values()) {
      if (msg.vehicleId && v.id !== msg.vehicleId) continue;
      const maxEnterDist = v.type === 'boat' ? 11.5 : v.type === 'helicopter' ? 9.5 : 8.5;
      const d = Math.hypot(v.sim.x - rec.sim.x, v.sim.z - rec.sim.z);
      if (d <= maxEnterDist && d < bestDist) {
        bestDist = d;
        best = v;
      }
    }

    if (!best) {
      sendResult({
        accepted: false,
        action: 'enter',
        vehicleId: msg.vehicleId ?? '',
        seatIndex: -1,
        seatRole: 'none',
        ownerEpoch: 0,
        reason: 'vehicle_out_of_range',
      });
      return;
    }

    // If caller explicitly requested a specific seat (e.g. driver seat 0), reject if already taken!
    let assignedSeat = -1;
    if (msg.seatIndex !== undefined) {
      const def = getVehicleSeatDef(best.type, msg.seatIndex);
      if (def && !best.seats.has(msg.seatIndex)) {
        assignedSeat = msg.seatIndex;
      } else {
        sendResult({
          accepted: false,
          action: 'enter',
          vehicleId: best.id,
          seatIndex: -1,
          seatRole: 'none',
          ownerEpoch: best.ownerEpoch,
          reason: 'seat_occupied',
        });
        return;
      }
    } else {
      assignedSeat = findAvailableSeatIndex(best.type, best.seats, undefined, Boolean(msg.preferPassenger));
    }

    if (assignedSeat < 0) {
      sendResult({
        accepted: false,
        action: 'enter',
        vehicleId: best.id,
        seatIndex: -1,
        seatRole: 'none',
        ownerEpoch: best.ownerEpoch,
        reason: 'vehicle_full',
      });
      return;
    }

    const seatDef = getVehicleSeatDef(best.type, assignedSeat);
    if (!seatDef) return;

    // Release any bench/chair/bed occupancy cleanly before entering vehicle
    if (rec.interactObjectId) {
      this.releaseWorldInteractable(rec);
    }

    best.seats.set(assignedSeat, rec.sessionId);
    if (seatDef.role === 'driver') {
      this.advanceVehicleEpoch(best, rec.sessionId);
    }

    rec.sim.vehicleId = best.id;
    rec.sim.vehicleType = best.type;
    rec.seatIndex = assignedSeat;
    rec.seatRole = seatDef.role;
    rec.sim.poseMode = seatDef.role === 'driver' ? 'drive' : 'passenger';
    rec.isGuarding = false;
    rec.actionState = 'none';
    rec.pendingInputs.length = 0;

    this.syncVehicleOccupantPositions(best);
    this.writeVehicleSchema(best, true);
    this.writePlayerSchema(rec);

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

    sendResult({
      accepted: true,
      action: 'enter',
      vehicleId: best.id,
      seatIndex: assignedSeat,
      seatRole: seatDef.role,
      ownerEpoch: best.ownerEpoch,
    });
  }

  private syncVehicleOccupantPositions(veh: InternalVehicleRecord): void {
    const sinH = Math.sin(veh.sim.yaw);
    const cosH = Math.cos(veh.sim.yaw);

    for (const [seatIdx, sessionId] of veh.seats.entries()) {
      const occupant = this.playerRecords.get(sessionId);
      if (!occupant) continue;
      const def = getVehicleSeatDef(veh.type, seatIdx);
      const lx = def?.localX ?? 0;
      const ly = def?.localY ?? 0.4;
      const lz = def?.localZ ?? 0;

      occupant.sim.x = veh.sim.x + cosH * lx + sinH * lz;
      occupant.sim.y = veh.sim.y + ly;
      occupant.sim.z = veh.sim.z - sinH * lx + cosH * lz;
      occupant.sim.vx = veh.sim.vx;
      occupant.sim.vy = veh.sim.vy;
      occupant.sim.vz = veh.sim.vz;
      occupant.sim.yaw = veh.sim.yaw;
      occupant.sim.speed = veh.sim.speed;
      occupant.sim.steerAngle = veh.sim.steerAngle;
      occupant.sim.rotorRpm = veh.sim.rotorRpm;
    }
  }

  private releaseVehicleSeat(rec: InternalPlayerRecord, placeAtExitOffset: boolean): void {
    const veh = this.vehicleRecords.get(rec.sim.vehicleId);
    const seatIdx = rec.seatIndex;
    if (veh) {
      if (veh.seats.get(seatIdx) === rec.sessionId) {
        veh.seats.delete(seatIdx);
      } else {
        // Defensive sweep in case of seat desync
        for (const [idx, sid] of veh.seats.entries()) {
          if (sid === rec.sessionId) veh.seats.delete(idx);
        }
      }

      if (veh.driverSessionId === rec.sessionId) {
        this.advanceVehicleEpoch(veh, '');
        veh.sim.speed *= 0.45;
        veh.sim.vx *= 0.45;
        veh.sim.vz *= 0.45;
        veh.animState = veh.seats.size > 0 ? 'occupied' : 'parked';
      }

      if (placeAtExitOffset) {
        const def = getVehicleSeatDef(veh.type, seatIdx);
        const exitLX = def?.exitLocalX ?? 2.2;
        const exitLZ = def?.exitLocalZ ?? 0;
        const sinH = Math.sin(veh.sim.yaw);
        const cosH = Math.cos(veh.sim.yaw);
        rec.sim.x = veh.sim.x + cosH * exitLX + sinH * exitLZ;
        rec.sim.z = veh.sim.z - sinH * exitLX + cosH * exitLZ;
        rec.sim.y = Math.max(0.2, getTerrainElevation(rec.sim.x, rec.sim.z));
      }

      this.writeVehicleSchema(veh, true);
    }

    rec.sim.vehicleId = '';
    rec.sim.vehicleType = 'none';
    rec.seatIndex = -1;
    rec.seatRole = 'none';
    rec.sim.poseMode = rec.health.isActive ? 'idle' : 'inactive';
    rec.sim.vx = 0;
    rec.sim.vy = 0;
    rec.sim.vz = 0;
    rec.sim.speed = 0;
    this.writePlayerSchema(rec);
  }

  private handleWorldInteract(
    client: Client,
    rec: InternalPlayerRecord,
    msg: { action: 'enter' | 'exit'; objectId?: string; slotIndex?: number }
  ): void {
    const sendResult = (res: WorldInteractResultMessage) => {
      client.send(MSG.WORLD_INTERACT_RESULT, res);
    };

    if (msg.action === 'exit') {
      const prevObj = rec.interactObjectId;
      if (!prevObj) {
        sendResult({ accepted: false, action: 'exit', objectId: '', slotIndex: -1, reason: 'not_interacting' });
        return;
      }
      this.releaseWorldInteractable(rec);
      sendResult({ accepted: true, action: 'exit', objectId: prevObj, slotIndex: -1 });
      return;
    }

    if (!rec.health.isActive || rec.sim.vehicleId) {
      sendResult({
        accepted: false,
        action: 'enter',
        objectId: msg.objectId ?? '',
        slotIndex: -1,
        reason: !rec.health.isActive ? 'player_inactive' : 'in_vehicle',
      });
      return;
    }

    const def = msg.objectId ? WORLD_INTERACTABLE_BY_ID.get(msg.objectId) : undefined;
    if (!def) {
      sendResult({ accepted: false, action: 'enter', objectId: msg.objectId ?? '', slotIndex: -1, reason: 'unknown_object' });
      return;
    }

    const dist = Math.hypot(rec.sim.x - def.x, rec.sim.z - def.z);
    if (dist > def.interactRadius + 2.8) {
      sendResult({ accepted: false, action: 'enter', objectId: def.id, slotIndex: -1, reason: 'too_far' });
      return;
    }

    // Release any previous interactable slot cleanly
    if (rec.interactObjectId) {
      this.releaseWorldInteractable(rec);
    }

    let slotMap = this.interactableSlots.get(def.id);
    if (!slotMap) {
      slotMap = new Map();
      this.interactableSlots.set(def.id, slotMap);
    }

    let chosenSlot = -1;
    if (msg.slotIndex !== undefined && msg.slotIndex >= 0 && msg.slotIndex < def.slots.length && !slotMap.has(msg.slotIndex)) {
      chosenSlot = msg.slotIndex;
    } else {
      for (let i = 0; i < def.slots.length; i++) {
        if (!slotMap.has(i)) {
          chosenSlot = i;
          break;
        }
      }
    }

    if (chosenSlot < 0) {
      sendResult({ accepted: false, action: 'enter', objectId: def.id, slotIndex: -1, kind: def.kind, reason: 'occupied' });
      return;
    }

    const slotDef = def.slots[chosenSlot];
    slotMap.set(chosenSlot, rec.sessionId);
    rec.interactObjectId = def.id;
    rec.interactSlot = chosenSlot;
    rec.sim.x = slotDef.x;
    rec.sim.y = slotDef.y;
    rec.sim.z = slotDef.z;
    rec.sim.yaw = slotDef.yaw;
    rec.sim.vx = 0;
    rec.sim.vy = 0;
    rec.sim.vz = 0;
    rec.sim.speed = 0;
    rec.isGuarding = false;
    rec.actionState = 'none';
    rec.sim.poseMode = def.kind === 'bed' ? 'rest' : 'sit';

    this.syncInteractableSchema(def.id, slotMap);
    this.writePlayerSchema(rec);

    // Note: Bed resting intentionally NEVER skips or alters global `this.state.timeCycle`!
    sendResult({
      accepted: true,
      action: 'enter',
      objectId: def.id,
      slotIndex: chosenSlot,
      kind: def.kind,
    });
  }

  private releaseWorldInteractable(rec: InternalPlayerRecord): void {
    const objId = rec.interactObjectId;
    if (!objId) return;

    const def = WORLD_INTERACTABLE_BY_ID.get(objId);
    const slotDef = def?.slots[rec.interactSlot];
    const slotMap = this.interactableSlots.get(objId);
    if (slotMap) {
      if (slotMap.get(rec.interactSlot) === rec.sessionId) {
        slotMap.delete(rec.interactSlot);
      } else {
        for (const [idx, sid] of slotMap.entries()) {
          if (sid === rec.sessionId) slotMap.delete(idx);
        }
      }
      this.syncInteractableSchema(objId, slotMap);
    }

    if (slotDef && rec.health.isActive) {
      rec.sim.x = slotDef.exitX;
      rec.sim.y = slotDef.exitY;
      rec.sim.z = slotDef.exitZ;
    }
    rec.interactObjectId = '';
    rec.interactSlot = -1;
    rec.sim.poseMode = rec.health.isActive ? 'idle' : 'inactive';
    this.writePlayerSchema(rec);
  }

  private syncInteractableSchema(objectId: string, slotMap: Map<number, string>): void {
    const csv = encodeOccupantsCsv(slotMap);
    let schemaObj: InteractableStateInstance | undefined = this.state.interactables.get(objectId);
    if (!csv) {
      if (schemaObj) {
        schemaObj.occupantsCsv = '';
      }
      return;
    }
    if (!schemaObj) {
      schemaObj = new InteractableState();
      schemaObj.id = objectId;
      this.state.interactables.set(objectId, schemaObj);
    }
    if (schemaObj.occupantsCsv !== csv) {
      schemaObj.occupantsCsv = csv;
    }
  }

  private handlePlayerAction(
    rec: InternalPlayerRecord,
    msg: { action: 'strike' | 'guard_start' | 'guard_end'; targetNpcId?: string; targetPlayerId?: string }
  ): void {
    if (!rec.health.isActive || rec.sim.vehicleId || rec.interactObjectId) return;

    const nowMs = Date.now();
    if (msg.action === 'guard_start') {
      rec.isGuarding = true;
      rec.actionState = 'guard';
      rec.sim.poseMode = 'action_guard';
      this.writePlayerSchema(rec);
      return;
    }

    if (msg.action === 'guard_end') {
      rec.isGuarding = false;
      if (rec.actionState === 'guard') {
        rec.actionState = 'none';
        rec.sim.poseMode = 'idle';
        this.writePlayerSchema(rec);
      }
      return;
    }

    // Stylized non-graphic strike with server cooldown & proximity check
    if (nowMs - rec.lastStrikeAtMs < PLAYER_ACTION_COOLDOWN_MS) return;
    rec.lastStrikeAtMs = nowMs;
    rec.isGuarding = false;
    rec.actionState = 'strike';
    rec.actionUntilMs = nowMs + 360;
    rec.sim.poseMode = 'action_strike';
    this.writePlayerSchema(rec);

    const maxRange = PLAYER_STRIKE_RANGE_M + 1.8;

    // 1. Check targeted or nearest NPC within strike range
    if (msg.targetNpcId) {
      const npc = this.npcRecords.get(msg.targetNpcId);
      if (npc && npc.health.isActive) {
        const d = Math.hypot(npc.x - rec.sim.x, npc.z - rec.sim.z);
        if (d <= maxRange + 8.0) {
          this.applyDamageToNpc(npc, PLAYER_STRIKE_DAMAGE, nowMs);
          return;
        }
      }
    }

    // 2. Check targeted or nearest other active player within strike range
    let hitPlayer: InternalPlayerRecord | null = null;
    let bestDist = maxRange;
    if (msg.targetPlayerId) {
      const candidate = this.playerRecords.get(msg.targetPlayerId);
      if (candidate && candidate.sessionId !== rec.sessionId && candidate.health.isActive) {
        const d = Math.hypot(candidate.sim.x - rec.sim.x, candidate.sim.z - rec.sim.z);
        if (d <= maxRange) hitPlayer = candidate;
      }
    } else {
      for (const other of this.playerRecords.values()) {
        if (other.sessionId === rec.sessionId || !other.health.isActive || other.disconnected) continue;
        const d = Math.hypot(other.sim.x - rec.sim.x, other.sim.z - rec.sim.z);
        if (d <= bestDist) {
          bestDist = d;
          hitPlayer = other;
        }
      }
    }

    if (hitPlayer) {
      this.applyDamageToPlayer(hitPlayer, PLAYER_STRIKE_DAMAGE, nowMs);
      return;
    }

    // 3. Fallback: find closest active NPC within melee strike range
    let nearestNpc: InternalNpcRecord | null = null;
    let nearestNpcDist = maxRange;
    for (const npc of this.npcRecords.values()) {
      if (!npc.health.isActive) continue;
      const d = Math.hypot(npc.x - rec.sim.x, npc.z - rec.sim.z);
      if (d <= nearestNpcDist) {
        nearestNpcDist = d;
        nearestNpc = npc;
      }
    }
    if (nearestNpc) {
      this.applyDamageToNpc(nearestNpc, PLAYER_STRIKE_DAMAGE, nowMs);
    }
  }

  /**
   * Authoritative damage application for a player (exported via method for automated testing too).
   */
  public applyDamageToPlayer(target: InternalPlayerRecord, amount: number, nowMs = Date.now()): void {
    const guardMult = target.isGuarding ? 0.4 : 1.0;
    const res = target.health.applyDamage(amount, nowMs, guardMult);
    if (!res.changed) return;

    if (res.becameInactive) {
      target.isGuarding = false;
      target.actionState = 'none';
      target.pendingInputs.length = 0;
      if (target.sim.vehicleId) {
        this.releaseVehicleSeat(target, true);
      }
      if (target.interactObjectId) {
        this.releaseWorldInteractable(target);
      }
      target.sim.vx = 0;
      target.sim.vy = 0;
      target.sim.vz = 0;
      target.sim.speed = 0;
      target.sim.poseMode = 'inactive';
    }

    this.writePlayerSchema(target);
  }

  public applyDamageToNpc(npc: InternalNpcRecord, amount: number, nowMs = Date.now()): void {
    const res = npc.health.applyDamage(amount, nowMs, 1.0);
    if (!res.changed) return;

    let respawnAtMs = 0;
    if (res.becameInactive) {
      const scheduled = this.npcRespawnScheduler.schedule(
        npc.id,
        npc.npcType,
        npc.x,
        npc.y,
        npc.z,
        npc.yaw,
        nowMs
      );
      respawnAtMs = scheduled.respawnAtMs;
    }

    this.syncNpcSchema(npc, respawnAtMs);
  }

  private syncNpcSchema(npc: InternalNpcRecord, respawnAtMs: number): void {
    let s = npc.schema;
    if (!s) {
      s = new NpcHealthState();
      s.id = npc.id;
      npc.schema = s;
      this.state.npcs.set(npc.id, s);
    }
    s.x = quantizePos(npc.x);
    s.y = quantizePos(npc.y);
    s.z = quantizePos(npc.z);
    s.yaw = quantizeYaw(npc.yaw);
    s.health = npc.health.currentHealth;
    s.maxHealth = npc.health.maxHealth;
    s.healthVersion = npc.health.version;
    s.isActive = npc.health.isActive;
    s.respawnAtMs = respawnAtMs;
  }

  private handlePlayerRespawn(rec: InternalPlayerRecord): void {
    // Only allow respawn when player is actually inactive (prevents duplicate or premature respawn!)
    if (rec.health.isActive) return;

    if (rec.sim.vehicleId) {
      this.releaseVehicleSeat(rec, false);
    }
    if (rec.interactObjectId) {
      this.releaseWorldInteractable(rec);
    }

    const spawn = getSafeSpawnPoint(this.spawnCounter++);
    rec.health.respawn();
    rec.isGuarding = false;
    rec.actionState = 'none';
    rec.actionUntilMs = 0;
    rec.pendingInputs.length = 0;
    rec.sim.x = spawn.x;
    rec.sim.y = spawn.y;
    rec.sim.z = spawn.z;
    rec.sim.vx = 0;
    rec.sim.vy = 0;
    rec.sim.vz = 0;
    rec.sim.yaw = spawn.yaw;
    rec.sim.speed = 0;
    rec.sim.poseMode = 'idle';

    this.writePlayerSchema(rec);
  }

  private consumeRateLimit(rec: InternalPlayerRecord, cost: number): boolean {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - rec.lastRateRefillMs) / 1000);
    rec.lastRateRefillMs = now;
    rec.rateTokens = Math.min(60, rec.rateTokens + elapsedSec * 45);
    if (rec.rateTokens < cost) {
      rec.violations++;
      return false;
    }
    rec.rateTokens -= cost;
    return true;
  }

  private runSimulationTick(): void {
    // Skip all simulation & schema work on empty rooms to save 0.1 vCPU
    if (this.playerRecords.size === 0) {
      this.lastTickStartMs = 0;
      return;
    }

    const t0 = performance.now();
    const nowMs = Date.now();
    const budgetMs = 1000 / SIM_TICK_HZ;
    if (this.lastTickStartMs > 0 && t0 - this.lastTickStartMs > budgetMs * 1.85) {
      this.missedTickDeadlines++;
    }
    this.lastTickStartMs = t0;

    this.state.serverTick++;
    this.simTimeSec += SIM_FIXED_DT;
    this.state.timeCycle = (this.state.timeCycle + SIM_FIXED_DT * 0.0028) % 1.0;

    // 1. Step connected on-foot players deterministically (seated passengers/drivers/interacting/inactive players skip conflicting on-foot physics!)
    for (const rec of this.playerRecords.values()) {
      if (rec.disconnected) continue;

      // Expire brief strike animation state cleanly
      if (rec.actionState === 'strike' && nowMs >= rec.actionUntilMs) {
        rec.actionState = rec.isGuarding ? 'guard' : 'none';
      }

      if (!rec.health.isActive) {
        rec.sim.poseMode = 'inactive';
        rec.sim.speed = 0;
        rec.sim.vx = 0;
        rec.sim.vz = 0;
        continue;
      }

      // Seated in a bench/chair/bed: lock transform cleanly until explicit exit
      if (rec.interactObjectId) {
        const def = WORLD_INTERACTABLE_BY_ID.get(rec.interactObjectId);
        rec.sim.poseMode = def?.kind === 'bed' ? 'rest' : 'sit';
        rec.pendingInputs.length = 0;
        continue;
      }

      // Inside a vehicle:
      // - Passengers inherit the vehicle transform directly (never simulate vehicle physics!)
      // - Drivers who send authoritative VEHICLE_SNAPSHOT packets update vehicle directly;
      //   fallback to stepEntityPhysics ONLY if a legacy client sends INPUT_BATCH without snapshots.
      if (rec.sim.vehicleId) {
        const veh = this.vehicleRecords.get(rec.sim.vehicleId);
        if (!veh) {
          this.releaseVehicleSeat(rec, false);
          continue;
        }
        if (rec.seatRole === 'passenger') {
          rec.pendingInputs.length = 0;
          rec.sim.poseMode = 'passenger';
          continue;
        }
        // Drivers use authoritative VEHICLE_SNAPSHOT sync. Never run legacy stepEntityPhysics
        // on idle/snapshot drivers — only fallback if a legacy client actually streams INPUT_BATCH
        // for >200ms without submitting any VEHICLE_SNAPSHOT.
        const shouldUseLegacyFallback =
          !veh.usesSnapshotSync &&
          rec.pendingInputs.length > 0 &&
          veh.driverAcquiredAtMs > 0 &&
          nowMs - veh.driverAcquiredAtMs >= 200;
        if (!shouldUseLegacyFallback) {
          // Consume any stray input seq acks without mutating vehicle physics
          while (rec.pendingInputs.length > 0) {
            const cmd = rec.pendingInputs.shift()!;
            rec.lastProcessedSeq = cmd.seq;
          }
          continue;
        }
      }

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

      if (rec.actionState === 'strike') {
        rec.sim.poseMode = 'action_strike';
      } else if (rec.isGuarding) {
        rec.sim.poseMode = 'action_guard';
      }

      // Legacy fallback: sync vehicle from driver sim if driven via INPUT_BATCH
      if (rec.sim.vehicleId && rec.seatRole === 'driver') {
        const veh = this.vehicleRecords.get(rec.sim.vehicleId);
        if (veh && veh.driverSessionId === rec.sessionId) {
          veh.sim.x = rec.sim.x;
          veh.sim.y = rec.sim.y;
          veh.sim.z = rec.sim.z;
          veh.sim.vx = rec.sim.vx;
          veh.sim.vy = rec.sim.vy;
          veh.sim.vz = rec.sim.vz;
          veh.sim.yaw = rec.sim.yaw;
          veh.sim.speed = rec.sim.speed;
          veh.sim.steerAngle = rec.sim.steerAngle;
          veh.sim.rotorRpm = rec.sim.rotorRpm;
          const q = yawToQuatY(veh.sim.yaw);
          veh.qx = q.qx;
          veh.qy = q.qy;
          veh.qz = q.qz;
          veh.qw = q.qw;
          this.syncVehicleOccupantPositions(veh);
        }
      }
    }

    // 2. Gently coast unoccupied moving vehicles to rest so abandoned vehicles settle cleanly
    for (const veh of this.vehicleRecords.values()) {
      if (veh.driverSessionId === '' && Math.abs(veh.sim.speed) >= 0.05) {
        const damp = Math.exp(-2.8 * SIM_FIXED_DT);
        veh.sim.speed *= damp;
        veh.sim.vx *= damp;
        veh.sim.vz *= damp;
        veh.sim.x += veh.sim.vx * SIM_FIXED_DT;
        veh.sim.z += veh.sim.vz * SIM_FIXED_DT;
        const clamped = clampToCoastalBarrier(veh.sim.x, veh.sim.z);
        veh.sim.x = clamped.x;
        veh.sim.z = clamped.z;
        if (veh.type !== 'helicopter' && veh.type !== 'boat') {
          veh.sim.y = Math.max(0.2, getTerrainElevation(veh.sim.x, veh.sim.z)) + 0.15;
        }
        if (Math.abs(veh.sim.speed) < 0.08) {
          veh.sim.speed = 0;
          veh.sim.vx = 0;
          veh.sim.vz = 0;
        }
        this.syncVehicleOccupantPositions(veh);
      }
    }

    // 3. Centralized 60-second automatic NPC respawn check (O(inactive NPCs) — zero per-NPC timers)
    const readyNpcs = this.npcRespawnScheduler.tick(nowMs, (lx, ly, lz) =>
      findNearestUnobstructedPosition(
        lx,
        ly,
        lz,
        (cx, cy, cz) => {
          // Avoid spawning inside a solid building collider or parked vehicle
          const check = this.colliderGrid.resolveSolid(cx, cz, cy, cy + 1.8, 0.55);
          if (check.collided) return true;
          for (const veh of this.vehicleRecords.values()) {
            const dx = veh.sim.x - cx;
            const dz = veh.sim.z - cz;
            if (dx * dx + dz * dz < 6.25) return true;
          }
          return false;
        },
        (cx, cz) => Math.max(0.2, getTerrainElevation(cx, cz))
      )
    );
    for (let i = 0; i < readyNpcs.length; i++) {
      const respawned = readyNpcs[i];
      const npc = this.npcRecords.get(respawned.npcId);
      if (!npc) continue;
      npc.x = respawned.x;
      npc.y = respawned.y;
      npc.z = respawned.z;
      npc.yaw = respawned.yaw;
      npc.health.respawn();
      this.syncNpcSchema(npc, 0);
    }

    // 4. Explicit near (aligned with serverPatchHz via floor to eliminate 10Hz/12Hz beat-frequency aliasing) vs far (4 Hz)
    const farStrideTicks = Math.max(1, Math.round(SIM_TICK_HZ / FAR_ENTITY_SYNC_HZ));
    const nearStrideTicks = Math.max(1, Math.floor(SIM_TICK_HZ / this.serverConfig.serverPatchHz));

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
      const isActive =
        veh.driverSessionId !== '' ||
        veh.seats.size > 0 ||
        Math.abs(veh.sim.speed) >= 0.05 ||
        veh.hasPendingSnapshotWrite;
      if (!isActive) continue;
      const hasNearby = this.hasObserverWithin(veh.sim.x, veh.sim.z, INTEREST_NEAR_RADIUS_M);
      const stride = hasNearby ? nearStrideTicks : farStrideTicks;
      if (this.state.serverTick - veh.lastSchemaWriteTick >= stride) {
        veh.lastSchemaWriteTick = this.state.serverTick;
        veh.hasPendingSnapshotWrite = false;
        this.writeVehicleSchema(veh);
      }
    }

    // 5. Refresh spatial interest views every 9 ticks (~3.3 Hz) with 260m/320m hysteresis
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
    if (s.inVehicleId !== rec.sim.vehicleId) { s.inVehicleId = rec.sim.vehicleId; changed = true; }
    if (s.vehicleType !== rec.sim.vehicleType) { s.vehicleType = rec.sim.vehicleType; changed = true; }
    if (s.seatIndex !== rec.seatIndex) { s.seatIndex = rec.seatIndex; changed = true; }
    if (s.seatRole !== rec.seatRole) { s.seatRole = rec.seatRole; changed = true; }
    if (s.interactObjectId !== rec.interactObjectId) { s.interactObjectId = rec.interactObjectId; changed = true; }
    if (s.interactSlot !== rec.interactSlot) { s.interactSlot = rec.interactSlot; changed = true; }
    if (s.swimState !== rec.sim.swimState) { s.swimState = rec.sim.swimState; changed = true; }
    if (s.health !== rec.health.currentHealth) { s.health = rec.health.currentHealth; changed = true; }
    if (s.maxHealth !== rec.health.maxHealth) { s.maxHealth = rec.health.maxHealth; changed = true; }
    if (s.healthVersion !== rec.health.version) { s.healthVersion = rec.health.version; changed = true; }
    if (s.isActive !== rec.health.isActive) { s.isActive = rec.health.isActive; changed = true; }
    if (s.actionState !== rec.actionState) { s.actionState = rec.actionState; changed = true; }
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

  /**
   * Atomically advances a vehicle's ownership epoch and resets schema sequence cleanly to 0
   * so the next driver's 1, 2, 3... snapshots are never dropped as stale on remote clients.
   */
  private advanceVehicleEpoch(veh: InternalVehicleRecord, nextDriverSessionId: string): void {
    veh.driverSessionId = nextDriverSessionId;
    veh.ownerEpoch++;
    veh.lastSnapshotSeq = 0;
    veh.lastSnapshotAtMs = 0;
    veh.driverAcquiredAtMs = nextDriverSessionId ? Date.now() : 0;
    veh.usesSnapshotSync = false;
    veh.hasPendingSnapshotWrite = false;
    veh.schema.seq = 0;
    veh.schema.driverSessionId = nextDriverSessionId;
    veh.schema.ownerEpoch = veh.ownerEpoch;
  }

  private writeVehicleSchema(veh: InternalVehicleRecord, forceMeta = false): void {
    const s = veh.schema;
    const qx = quantizePos(veh.sim.x);
    const qy = quantizePos(veh.sim.y);
    const qz = quantizePos(veh.sim.z);
    const qvx = quantizeVel(veh.sim.vx);
    const qvy = quantizeVel(veh.sim.vy);
    const qvz = quantizeVel(veh.sim.vz);
    const qyaw = quantizeYaw(veh.sim.yaw);
    const qspeed = quantizeVel(veh.sim.speed);
    const qsteer = quantizeYaw(veh.sim.steerAngle);
    const qrpm = Math.round(veh.sim.rotorRpm);
    const seatsCsv = encodeSeatOccupants(veh.seats);

    let changed = forceMeta;
    if (s.driverSessionId !== veh.driverSessionId) { s.driverSessionId = veh.driverSessionId; changed = true; }
    if (s.ownerEpoch !== veh.ownerEpoch) { s.ownerEpoch = veh.ownerEpoch; changed = true; }
    if (s.seatsCsv !== seatsCsv) { s.seatsCsv = seatsCsv; changed = true; }
    if (s.x !== qx) { s.x = qx; changed = true; }
    if (s.y !== qy) { s.y = qy; changed = true; }
    if (s.z !== qz) { s.z = qz; changed = true; }
    if (s.qx !== veh.qx) { s.qx = veh.qx; changed = true; }
    if (s.qy !== veh.qy) { s.qy = veh.qy; changed = true; }
    if (s.qz !== veh.qz) { s.qz = veh.qz; changed = true; }
    if (s.qw !== veh.qw) { s.qw = veh.qw; changed = true; }
    if (s.vx !== qvx) { s.vx = qvx; changed = true; }
    if (s.vy !== qvy) { s.vy = qvy; changed = true; }
    if (s.vz !== qvz) { s.vz = qvz; changed = true; }
    if (s.yaw !== qyaw) { s.yaw = qyaw; changed = true; }
    if (s.angVelY !== veh.angVelY) { s.angVelY = veh.angVelY; changed = true; }
    if (s.speed !== qspeed) { s.speed = qspeed; changed = true; }
    if (s.steer !== qsteer) { s.steer = qsteer; changed = true; }
    if (s.rotorRpm !== qrpm) { s.rotorRpm = qrpm; changed = true; }
    if (s.animState !== veh.animState) { s.animState = veh.animState; changed = true; }

    if (changed) {
      if (veh.lastSnapshotSeq > 0) {
        s.seq = veh.lastSnapshotSeq;
      } else if (veh.driverSessionId !== '') {
        s.seq = 0;
      } else {
        s.seq = s.seq + 1;
      }
      s.serverTick = this.state.serverTick;
    }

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
      const isOccupiedBySelf = rec.sim.vehicleId === veh.id;

      if (!subscribed && (isOccupiedBySelf || (!isCongested && dSq <= subSq))) {
        client.view.add(veh.schema);
        rec.subscribedVehicles.add(veh.id);
      } else if (subscribed && !isOccupiedBySelf && dSq > unsubSq) {
        client.view.remove(veh.schema);
        rec.subscribedVehicles.delete(veh.id);
      }
    }
  }
}

// Re-export decodeSeatOccupants helper for server inspection tests
export { decodeSeatOccupants };
