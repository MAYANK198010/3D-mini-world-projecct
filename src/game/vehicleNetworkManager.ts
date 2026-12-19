/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { DriveableVehicle } from './worldGenerator';
import {
  INTERPOLATION_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
  MAX_INTERPOLATION_DELAY_MS,
  MIN_INTERPOLATION_DELAY_MS,
  quantizePos,
  quantizeQuat,
  quantizeVel,
  quantizeYaw,
  SIM_TICK_HZ,
  STALE_EXTRAPOLATION_CUTOFF_MS,
  VEHICLE_SNAPSHOT_IDLE_HZ,
  VEHICLE_SNAPSHOT_SEND_HZ,
  VehicleSnapshotMessage,
} from '../shared/protocol';
import {
  decodeSeatOccupants,
  getVehicleSeats,
} from '../shared/vehicleSeats';
import { NearbyVehicleSeatUI, SimulationMode, VehicleSeatUIInfo } from '../types';
import { RemoteVehicleSnapshot } from './multiplayerClient';

export type VehicleAuthorityState =
  | 'UNOCCUPIED'
  | 'LOCALLY_CONTROLLED'
  | 'REMOTELY_CONTROLLED'
  | 'OWNERSHIP_TRANSITION';

interface VehicleRingSample {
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
  timestampMs: number;
  seq: number;
}

interface VehicleSyncRecord {
  vehicleId: string;
  authority: VehicleAuthorityState;
  driverSessionId: string;
  ownerEpoch: number;
  lastAcceptedSeq: number;
  lastAcceptedTick: number;
  seats: Map<number, string>;
  // Fixed-capacity pre-allocated ring buffer (zero per-frame heap allocations)
  samples: VehicleRingSample[];
  sampleCount: number;
  sampleHead: number;
  initialized: boolean;
  lastSampleReceivedAtMs: number;
  lastHardSnapAtMs: number;
  hasClockOffset: boolean;
  clockOffsetMs: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetSpeed: number;
  targetSteer: number;
  targetRotorRpm: number;
  targetQuat: THREE.Quaternion;
}

const MAX_BUFFER_SAMPLES = 16;
const SEVERE_SNAP_DIST_SQ = 18 * 18; // Snap cleanly only on teleport / severe >18m desync
const DIRTY_POS_SQ = 0.015 * 0.015;
const DIRTY_YAW_RAD = 0.008;

function createEmptySample(): VehicleRingSample {
  return {
    x: 0,
    y: 0,
    z: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    angVelY: 0,
    speed: 0,
    steer: 0,
    rotorRpm: 0,
    timestampMs: 0,
    seq: 0,
  };
}

/**
 * Dedicated Vehicle Synchronization, Ownership Authority & Smooth Quaternion Interpolation Engine.
 *
 * Architectural guarantees:
 *  - Clean OFFLINE vs ONLINE mode isolation with complete state reset on mode switch
 *  - Strict single-authority rule: remote vehicles NEVER run local physics; local vehicle NEVER gets overwritten by stale packets
 *  - Fixed-capacity pre-allocated snapshot ring buffers + reusable scratch Vector3/Quaternion (zero GC pressure in hot loop)
 *  - Linear position interpolation + Quaternion SLERP rotation (ZERO double-smoothing / latency stacking!)
 *  - Bounded velocity extrapolation (<=150ms) with clean stale-peer freeze cutoff (450ms)
 *  - Parked unoccupied vehicles also synchronize cleanly when arriving players enter interest range
 *  - Decoupled 20 Hz moving / 4 Hz stationary driver snapshot publisher with dirty thresholds
 */
export class VehicleNetworkManager {
  private simulationMode: SimulationMode = 'OFFLINE';
  private localSessionId: string = '';
  private interpolationDelayMs: number = INTERPOLATION_DELAY_MS;

  private readonly vehicleById = new Map<string, DriveableVehicle>();
  private readonly records = new Map<string, VehicleSyncRecord>();
  private readonly seenIdsScratch = new Set<string>();
  private readonly offlineSeats = new Map<string, Map<number, string>>();

  // Driver snapshot publisher state
  private driverSeq = 0;
  private driverPublishAccumSec = 0;
  private lastPublishedVehicleId = '';
  private driverSessionVehicleId = '';
  private driverSessionEpoch = 0;
  private lastPubX = 0;
  private lastPubY = 0;
  private lastPubZ = 0;
  private lastPubYaw = 0;
  private lastPubSpeed = 0;
  private lastPubSteer = 0;
  private lastPubRotor = 0;
  private prevDriverPos = new THREE.Vector3();
  private prevDriverYaw = 0;
  private hasPrevDriverSample = false;

  // Reusable scratch math objects (zero allocations per frame)
  private readonly scratchQuatA = new THREE.Quaternion();
  private readonly scratchQuatB = new THREE.Quaternion();
  private readonly scratchQuatOut = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchVec = new THREE.Vector3();

  // Diagnostics telemetry counters
  public droppedSnapshots = 0;
  public staleSnapshots = 0;
  public duplicateEntityWarnings = 0;
  public lastPredictionErrorM = 0;
  public txSnapshotCountWindow = 0;

  constructor(vehicles: DriveableVehicle[] = []) {
    if (vehicles.length > 0) {
      this.registerVehicles(vehicles);
    }
  }

  public registerVehicles(vehicles: DriveableVehicle[]): void {
    this.vehicleById.clear();
    this.duplicateEntityWarnings = 0;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (this.vehicleById.has(v.id)) {
        this.duplicateEntityWarnings++;
        continue;
      }
      this.vehicleById.set(v.id, v);
      this.ensureRecord(v.id);
    }
  }

  public setSimulationMode(mode: SimulationMode): void {
    if (this.simulationMode === mode) return;
    this.simulationMode = mode;
    this.resetAll();
  }

  public getSimulationMode(): SimulationMode {
    return this.simulationMode;
  }

  public setLocalSessionId(sessionId: string): void {
    this.localSessionId = sessionId;
  }

  public setInterpolationDelayMs(delayMs: number): void {
    if (!Number.isFinite(delayMs)) return;
    this.interpolationDelayMs = Math.max(
      MIN_INTERPOLATION_DELAY_MS,
      Math.min(MAX_INTERPOLATION_DELAY_MS, Math.round(delayMs))
    );
  }

  public getInterpolationDelayMs(): number {
    return this.interpolationDelayMs;
  }

  public resetAll(): void {
    this.driverSeq = 0;
    this.driverPublishAccumSec = 0;
    this.lastPublishedVehicleId = '';
    this.driverSessionVehicleId = '';
    this.driverSessionEpoch = 0;
    this.hasPrevDriverSample = false;
    this.droppedSnapshots = 0;
    this.staleSnapshots = 0;
    this.lastPredictionErrorM = 0;
    this.offlineSeats.clear();

    for (const rec of this.records.values()) {
      rec.authority = 'UNOCCUPIED';
      rec.driverSessionId = '';
      rec.ownerEpoch = 1;
      rec.lastAcceptedSeq = 0;
      rec.lastAcceptedTick = 0;
      rec.seats.clear();
      rec.sampleCount = 0;
      rec.sampleHead = 0;
      rec.initialized = false;
      rec.lastSampleReceivedAtMs = 0;
      rec.hasClockOffset = false;
      rec.clockOffsetMs = 0;
    }
  }

  public resetInterpolationBuffers(): void {
    for (const rec of this.records.values()) {
      rec.sampleCount = 0;
      rec.sampleHead = 0;
      rec.initialized = false;
      rec.hasClockOffset = false;
    }
  }

  private ensureRecord(vehicleId: string): VehicleSyncRecord {
    let rec = this.records.get(vehicleId);
    if (!rec) {
      const samples: VehicleRingSample[] = [];
      for (let i = 0; i < MAX_BUFFER_SAMPLES; i++) {
        samples.push(createEmptySample());
      }
      rec = {
        vehicleId,
        authority: 'UNOCCUPIED',
        driverSessionId: '',
        ownerEpoch: 1,
        lastAcceptedSeq: 0,
        lastAcceptedTick: 0,
        seats: new Map(),
        samples,
        sampleCount: 0,
        sampleHead: 0,
        initialized: false,
        lastSampleReceivedAtMs: 0,
        lastHardSnapAtMs: 0,
        hasClockOffset: false,
        clockOffsetMs: 0,
        targetX: 0,
        targetY: 0,
        targetZ: 0,
        targetYaw: 0,
        targetSpeed: 0,
        targetSteer: 0,
        targetRotorRpm: 0,
        targetQuat: new THREE.Quaternion(),
      };
      this.records.set(vehicleId, rec);
    }
    return rec;
  }

  /**
   * Updates local offline seat tracking when running in OFFLINE single-player mode.
   */
  public setOfflineSeat(vehicleId: string, seatIndex: number, occupied: boolean): void {
    if (!vehicleId) return;
    let map = this.offlineSeats.get(vehicleId);
    if (!map) {
      map = new Map();
      this.offlineSeats.set(vehicleId, map);
    }
    if (occupied) {
      for (const [idx, sid] of map.entries()) {
        if (sid === 'local') map.delete(idx);
      }
      map.set(seatIndex, 'local');
    } else {
      for (const [idx, sid] of map.entries()) {
        if (sid === 'local') map.delete(idx);
      }
    }
  }

  public clearOfflineSeats(): void {
    this.offlineSeats.clear();
  }

  /**
   * Explicitly records confirmed local authority after server VEHICLE_SEAT_RESULT acceptance.
   */
  public applySeatConfirmation(
    vehicleId: string,
    seatIndex: number,
    seatRole: 'driver' | 'passenger' | 'none',
    ownerEpoch: number,
    localSessionId: string
  ): void {
    if (!vehicleId) return;
    this.localSessionId = localSessionId;
    const rec = this.ensureRecord(vehicleId);
    if (ownerEpoch >= rec.ownerEpoch) {
      rec.ownerEpoch = ownerEpoch;
    }

    // Clear previous local seat in this vehicle
    for (const [idx, sid] of rec.seats.entries()) {
      if (sid === localSessionId) rec.seats.delete(idx);
    }

    if (seatIndex >= 0) {
      rec.seats.set(seatIndex, localSessionId);
      if (seatRole === 'driver') {
        const sameDrivingEpoch =
          this.driverSessionVehicleId === vehicleId &&
          this.driverSessionEpoch === rec.ownerEpoch;
        rec.driverSessionId = localSessionId;
        rec.authority = 'LOCALLY_CONTROLLED';
        if (!sameDrivingEpoch) {
          this.driverSessionVehicleId = vehicleId;
          this.driverSessionEpoch = rec.ownerEpoch;
          this.driverSeq = 0;
          this.lastPublishedVehicleId = '';
          this.hasPrevDriverSample = false;
        }
        rec.sampleCount = 0;
        rec.sampleHead = 0;
        rec.hasClockOffset = false;
      } else {
        if (this.driverSessionVehicleId === vehicleId) {
          this.driverSessionVehicleId = '';
          this.driverSessionEpoch = 0;
        }
        rec.authority = rec.driverSessionId && rec.driverSessionId !== localSessionId
          ? 'REMOTELY_CONTROLLED'
          : 'UNOCCUPIED';
      }
    } else if (rec.driverSessionId === localSessionId) {
      if (this.driverSessionVehicleId === vehicleId) {
        this.driverSessionVehicleId = '';
        this.driverSessionEpoch = 0;
      }
      rec.driverSessionId = '';
      rec.authority = 'UNOCCUPIED';
    }
  }

  public getVehicleOwnerEpoch(vehicleId: string): number {
    return this.records.get(vehicleId)?.ownerEpoch ?? 1;
  }

  public getVehicleDriverId(vehicleId: string): string {
    if (this.simulationMode === 'OFFLINE') {
      return this.offlineSeats.get(vehicleId)?.get(0) ?? '';
    }
    return this.records.get(vehicleId)?.driverSessionId ?? '';
  }

  public getVehicleSeatsMap(vehicleId: string): Map<number, string> {
    if (this.simulationMode === 'OFFLINE') {
      let map = this.offlineSeats.get(vehicleId);
      if (!map) {
        map = new Map();
        this.offlineSeats.set(vehicleId, map);
      }
      return map;
    }
    return this.ensureRecord(vehicleId).seats;
  }

  public canEnterVehicleSeat(vehicleId: string, seatIndex?: number): boolean {
    const v = this.vehicleById.get(vehicleId);
    if (!v) return false;
    const seats = this.getVehicleSeatsMap(vehicleId);
    const defs = getVehicleSeats(v.type);
    if (seatIndex !== undefined) {
      if (seatIndex < 0 || seatIndex >= defs.length) return false;
      const occupant = seats.get(seatIndex);
      return !occupant || occupant === this.localSessionId || occupant === 'local';
    }
    return seats.size < defs.length;
  }

  /**
   * Builds a clean UI summary of seats for a nearby or occupied vehicle.
   */
  public buildSeatUI(
    vehicle: DriveableVehicle,
    localSeatIndex: number,
    playerNameLookup?: (sessionId: string) => string | undefined
  ): NearbyVehicleSeatUI {
    const defs = getVehicleSeats(vehicle.type);
    const occupiedMap = this.getVehicleSeatsMap(vehicle.id);
    const localKey = this.simulationMode === 'ONLINE' ? this.localSessionId : 'local';

    const seats: VehicleSeatUIInfo[] = [];
    let hasFreeDriverSeat = false;
    let hasFreePassengerSeat = false;

    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      const occ = occupiedMap.get(def.seatIndex);
      const isLocal = Boolean(occ && (occ === localKey || def.seatIndex === localSeatIndex));
      const occupied = Boolean(occ) || isLocal;
      if (!occupied) {
        if (def.role === 'driver') hasFreeDriverSeat = true;
        else hasFreePassengerSeat = true;
      }
      seats.push({
        seatIndex: def.seatIndex,
        label: def.label,
        role: def.role,
        occupied,
        occupiedByLocal: isLocal,
        occupantName: isLocal ? 'You' : occ ? playerNameLookup?.(occ) ?? 'Player' : undefined,
      });
    }

    return {
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      vehicleType: vehicle.type,
      seats,
      hasFreeDriverSeat,
      hasFreePassengerSeat,
      isFull: !hasFreeDriverSeat && !hasFreePassengerSeat,
      localSeatIndex,
    };
  }

  /**
   * Ingests authoritative vehicle snapshots from Colyseus room state patches.
   * Rejects NaN, stale epochs, and out-of-order sequences cleanly.
   */
  public ingestServerVehicles(
    snapshots: RemoteVehicleSnapshot[],
    localSessionId: string,
    localActiveVehicleId: string | null,
    localSeatRole: 'driver' | 'passenger' | 'none'
  ): void {
    if (this.simulationMode !== 'ONLINE') return;
    this.localSessionId = localSessionId;
    this.seenIdsScratch.clear();

    for (let i = 0; i < snapshots.length; i++) {
      const snap = snapshots[i];
      if (!snap || !snap.id) continue;
      this.seenIdsScratch.add(snap.id);

      if (
        !Number.isFinite(snap.x) ||
        !Number.isFinite(snap.y) ||
        !Number.isFinite(snap.z) ||
        !Number.isFinite(snap.yaw)
      ) {
        this.droppedSnapshots++;
        continue;
      }

      const v = this.vehicleById.get(snap.id);
      if (!v) continue;

      const rec = this.ensureRecord(snap.id);
      const snapEpoch = snap.ownerEpoch ?? 1;
      const snapSeq = snap.seq ?? 0;
      const snapTick = snap.serverTick ?? 0;

      // Update seats & ownership metadata immediately from authoritative state
      decodeSeatOccupants(snap.seatsCsv ?? '', rec.seats);
      if (snap.driverSessionId && !rec.seats.has(0)) {
        rec.seats.set(0, snap.driverSessionId);
      }

      const epochChanged = snapEpoch > rec.ownerEpoch;
      if (snapEpoch < rec.ownerEpoch) {
        this.staleSnapshots++;
        continue;
      }
      if (epochChanged) {
        rec.ownerEpoch = snapEpoch;
        rec.lastAcceptedSeq = 0;
        rec.lastAcceptedTick = 0;
        rec.hasClockOffset = false;
      }

      rec.driverSessionId = snap.driverSessionId || '';

      // Determine authority state
      const isLocallyDriven =
        localActiveVehicleId === snap.id &&
        localSeatRole === 'driver' &&
        (rec.driverSessionId === localSessionId || rec.driverSessionId === '');

      if (isLocallyDriven) {
        rec.authority = 'LOCALLY_CONTROLLED';
        // Track prediction error for dev diagnostics (never fight local driver physics unless >18m teleport)
        const err = Math.hypot(v.position.x - snap.x, v.position.z - snap.z);
        this.lastPredictionErrorM = +err.toFixed(2);
        if (err > 18 && rec.driverSessionId === localSessionId) {
          v.position.set(snap.x, snap.y, snap.z);
          v.group.position.copy(v.position);
          this.hasPrevDriverSample = false;
          rec.lastHardSnapAtMs = snap.receivedAtMs;
        }
        continue;
      }

      rec.authority = rec.driverSessionId !== '' ? 'REMOTELY_CONTROLLED' : 'UNOCCUPIED';

      // Ignore identical unchanged patches without polluting staleSnapshots
      if (
        rec.initialized &&
        !epochChanged &&
        snapSeq === rec.lastAcceptedSeq &&
        snapTick === rec.lastAcceptedTick
      ) {
        continue;
      }

      // Reject stale/out-of-order snapshot within the same ownership epoch
      const isNewer =
        !rec.initialized ||
        epochChanged ||
        snapSeq > rec.lastAcceptedSeq ||
        (snapSeq === rec.lastAcceptedSeq && snapTick > rec.lastAcceptedTick);

      if (!isNewer) {
        this.staleSnapshots++;
        continue;
      }

      // Skip buffering motionless parked vehicles that are already visually synced
      const distSqFromVisual =
        (v.position.x - snap.x) * (v.position.x - snap.x) +
        (v.position.y - snap.y) * (v.position.y - snap.y) +
        (v.position.z - snap.z) * (v.position.z - snap.z);
      if (
        rec.authority === 'UNOCCUPIED' &&
        Math.abs(snap.speed) < 0.05 &&
        distSqFromVisual < 0.0025 &&
        rec.sampleCount === 0
      ) {
        rec.lastAcceptedSeq = snapSeq;
        rec.lastAcceptedTick = snapTick;
        rec.initialized = true;
        continue;
      }

      rec.lastAcceptedSeq = snapSeq;
      rec.lastAcceptedTick = snapTick;
      rec.lastSampleReceivedAtMs = snap.receivedAtMs;

      // Compute jitter-smoothed monotonic timeline using serverTick when available
      let sampleTimeMs = snap.receivedAtMs;
      if (snapTick > 0) {
        const serverTimeMs = snapTick * (1000 / SIM_TICK_HZ);
        const rawOffset = snap.receivedAtMs - serverTimeMs;
        if (!rec.hasClockOffset) {
          rec.hasClockOffset = true;
          rec.clockOffsetMs = rawOffset;
        } else {
          // Track minimum RTT baseline quickly and drift upward gently
          const alpha = rawOffset < rec.clockOffsetMs ? 0.35 : 0.08;
          rec.clockOffsetMs += (rawOffset - rec.clockOffsetMs) * alpha;
        }
        sampleTimeMs = Math.max(
          snap.receivedAtMs - 75,
          Math.min(snap.receivedAtMs + 75, serverTimeMs + rec.clockOffsetMs)
        );
      }
      if (rec.sampleCount > 0) {
        const prevLatestIdx = (rec.sampleHead + rec.sampleCount - 1) % MAX_BUFFER_SAMPLES;
        const prevLatestTime = rec.samples[prevLatestIdx].timestampMs;
        if (sampleTimeMs <= prevLatestTime) {
          sampleTimeMs = prevLatestTime + 1;
        }
      }

      // Push into fixed-capacity ring buffer with ZERO heap allocations
      const writeIdx =
        rec.sampleCount < MAX_BUFFER_SAMPLES
          ? (rec.sampleHead + rec.sampleCount) % MAX_BUFFER_SAMPLES
          : rec.sampleHead;
      if (rec.sampleCount < MAX_BUFFER_SAMPLES) {
        rec.sampleCount++;
      } else {
        rec.sampleHead = (rec.sampleHead + 1) % MAX_BUFFER_SAMPLES;
      }

      const slot = rec.samples[writeIdx];
      slot.x = snap.x;
      slot.y = snap.y;
      slot.z = snap.z;

      // Use authoritative quaternion if valid, otherwise derive from yaw
      const qx = snap.qx ?? 0;
      const qy = snap.qy ?? Math.sin(snap.yaw * 0.5);
      const qz = snap.qz ?? 0;
      const qw = snap.qw ?? Math.cos(snap.yaw * 0.5);
      const qLen = Math.hypot(qx, qy, qz, qw);
      if (qLen > 0.01) {
        slot.qx = qx / qLen;
        slot.qy = qy / qLen;
        slot.qz = qz / qLen;
        slot.qw = qw / qLen;
      } else {
        slot.qx = 0;
        slot.qy = Math.sin(snap.yaw * 0.5);
        slot.qz = 0;
        slot.qw = Math.cos(snap.yaw * 0.5);
      }

      slot.vx = snap.vx ?? 0;
      slot.vy = snap.vy ?? 0;
      slot.vz = snap.vz ?? 0;
      slot.yaw = snap.yaw;
      slot.angVelY = snap.angVelY ?? 0;
      slot.speed = snap.speed;
      slot.steer = snap.steer;
      slot.rotorRpm = snap.rotorRpm;
      slot.timestampMs = sampleTimeMs;
      slot.seq = snapSeq;

      // Initial snap for vehicles far from their spawn (e.g., parked elsewhere before join)
      if (!rec.initialized && distSqFromVisual > SEVERE_SNAP_DIST_SQ) {
        v.position.set(slot.x, slot.y, slot.z);
        v.heading = slot.yaw;
        v.speed = slot.speed;
        v.steerAngle = slot.steer;
        v.rotorRpm = slot.rotorRpm;
        v.group.position.copy(v.position);
        v.group.quaternion.set(slot.qx, slot.qy, slot.qz, slot.qw);
        if (v.bodyGroup) {
          v.bodyGroup.rotation.set(0, 0, 0);
        }
        rec.lastHardSnapAtMs = snap.receivedAtMs;
      }
      rec.initialized = true;
    }

    // Reset vehicles that left StateView interest radius so re-entry snaps/resyncs cleanly
    if (snapshots.length > 0) {
      for (const rec of this.records.values()) {
        if (
          rec.initialized &&
          !this.seenIdsScratch.has(rec.vehicleId) &&
          rec.authority !== 'LOCALLY_CONTROLLED'
        ) {
          rec.initialized = false;
          rec.sampleCount = 0;
          rec.sampleHead = 0;
          rec.hasClockOffset = false;
        }
      }
    }
  }

  /**
   * Advances smooth interpolation for all remote & unoccupied synced vehicles.
   * Performs ONE clean interpolation stage (linear pos + Quaternion SLERP) with zero double-damping!
   */
  public updateRemoteVehicles(
    delta: number,
    nowMs: number,
    localActiveVehicleId: string | null,
    localSeatRole: 'driver' | 'passenger' | 'none'
  ): void {
    if (this.simulationMode !== 'ONLINE') return;
    const dt = Math.min(0.1, Math.max(0.001, delta));
    const renderTime = nowMs - this.interpolationDelayMs;

    for (const rec of this.records.values()) {
      if (rec.authority === 'LOCALLY_CONTROLLED') continue;
      if (localActiveVehicleId === rec.vehicleId && localSeatRole === 'driver') continue;
      if (rec.sampleCount === 0) continue;

      const v = this.vehicleById.get(rec.vehicleId);
      if (!v) continue;

      // Drop samples older than needed while keeping at least 1 bracketing sample <= renderTime
      while (rec.sampleCount >= 2) {
        const nextIdx = (rec.sampleHead + 1) % MAX_BUFFER_SAMPLES;
        if (rec.samples[nextIdx].timestampMs <= renderTime) {
          rec.sampleHead = nextIdx;
          rec.sampleCount--;
        } else {
          break;
        }
      }

      const oldest = rec.samples[rec.sampleHead];
      const latestIdx = (rec.sampleHead + rec.sampleCount - 1) % MAX_BUFFER_SAMPLES;
      const latest = rec.samples[latestIdx];

      let outX = latest.x;
      let outY = latest.y;
      let outZ = latest.z;
      let outYaw = latest.yaw;
      let outSpeed = latest.speed;
      let outSteer = latest.steer;
      let outRotor = latest.rotorRpm;

      if (rec.sampleCount >= 2 && renderTime >= oldest.timestampMs && renderTime <= latest.timestampMs) {
        // Exact timestamp-bracketing interpolation
        let a = oldest;
        let b = oldest;
        for (let k = 0; k < rec.sampleCount - 1; k++) {
          const s0 = rec.samples[(rec.sampleHead + k) % MAX_BUFFER_SAMPLES];
          const s1 = rec.samples[(rec.sampleHead + k + 1) % MAX_BUFFER_SAMPLES];
          if (renderTime >= s0.timestampMs && renderTime <= s1.timestampMs) {
            a = s0;
            b = s1;
            break;
          }
        }
        const span = Math.max(1, b.timestampMs - a.timestampMs);
        const t = Math.max(0, Math.min(1, (renderTime - a.timestampMs) / span));

        outX = a.x + (b.x - a.x) * t;
        outY = a.y + (b.y - a.y) * t;
        outZ = a.z + (b.z - a.z) * t;
        outSpeed = a.speed + (b.speed - a.speed) * t;
        outSteer = a.steer + (b.steer - a.steer) * t;
        outRotor = a.rotorRpm + (b.rotorRpm - a.rotorRpm) * t;

        const dyaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
        outYaw = a.yaw + dyaw * t;

        this.scratchQuatA.set(a.qx, a.qy, a.qz, a.qw);
        this.scratchQuatB.set(b.qx, b.qy, b.qz, b.qw);
        this.scratchQuatOut.slerpQuaternions(this.scratchQuatA, this.scratchQuatB, t);
      } else if (renderTime < oldest.timestampMs) {
        outX = oldest.x;
        outY = oldest.y;
        outZ = oldest.z;
        outYaw = oldest.yaw;
        outSpeed = oldest.speed;
        outSteer = oldest.steer;
        outRotor = oldest.rotorRpm;
        this.scratchQuatOut.set(oldest.qx, oldest.qy, oldest.qz, oldest.qw);
      } else {
        // Bounded velocity extrapolation with smooth fade-out & stale peer freeze cutoff
        const ageSinceLatestMs = Math.max(0, nowMs - latest.timestampMs);
        const extraMs =
          ageSinceLatestMs > STALE_EXTRAPOLATION_CUTOFF_MS
            ? 0
            : Math.min(MAX_EXTRAPOLATION_MS, Math.max(0, renderTime - latest.timestampMs));
        const extraSec = extraMs * 0.001;
        outX = latest.x + latest.vx * extraSec;
        outY = latest.y + latest.vy * extraSec;
        outZ = latest.z + latest.vz * extraSec;
        outYaw = latest.yaw + latest.angVelY * extraSec;
        outSpeed = ageSinceLatestMs > STALE_EXTRAPOLATION_CUTOFF_MS ? 0 : latest.speed;
        outSteer = latest.steer;
        outRotor = latest.rotorRpm;

        this.scratchQuatOut.set(latest.qx, latest.qy, latest.qz, latest.qw);
        if (Math.abs(latest.angVelY) > 0.01 && extraSec > 0) {
          this.scratchEuler.setFromQuaternion(this.scratchQuatOut, 'YXZ');
          this.scratchEuler.y = outYaw;
          this.scratchQuatOut.setFromEuler(this.scratchEuler);
        }
      }

      // Apply interpolated transform directly (NO second exponential damp stage that stacks latency!)
      const snapDistSq =
        (outX - v.position.x) * (outX - v.position.x) +
        (outY - v.position.y) * (outY - v.position.y) +
        (outZ - v.position.z) * (outZ - v.position.z);

      if (snapDistSq > SEVERE_SNAP_DIST_SQ) {
        rec.lastHardSnapAtMs = nowMs;
      }

      v.position.set(outX, outY, outZ);
      v.heading = outYaw;
      v.speed = outSpeed;
      v.steerAngle = outSteer;
      v.rotorRpm = outRotor;
      v.group.position.copy(v.position);
      v.group.quaternion.copy(this.scratchQuatOut);
      // Remote quaternion already includes chassis pitch/roll/lean from the driver
      if (v.bodyGroup) {
        v.bodyGroup.rotation.set(0, 0, 0);
      }

      // Update wheel spin, front steering pivots, and helicopter rotors cleanly
      const wheelRotDelta = outSpeed * dt * 2.55;
      for (let w = 0; w < v.wheels.length; w++) {
        v.wheels[w].rotation.x += wheelRotDelta;
      }
      if (v.frontLeftSteerPivot) v.frontLeftSteerPivot.rotation.y = outSteer;
      if (v.frontRightSteerPivot) v.frontRightSteerPivot.rotation.y = outSteer;
      if (v.forkPivot) {
        v.forkPivot.rotation.y = outSteer;
      }
      if (v.type === 'helicopter' && v.mainRotor && v.tailRotor) {
        const omega = Math.max(0, outRotor) * ((Math.PI * 2) / 60) * dt;
        v.rotorAngle = (v.rotorAngle ?? 0) + omega;
        v.mainRotor.rotation.y = v.rotorAngle;
        v.tailRotor.rotation.z = v.rotorAngle * 4.5;
      }

      // Prune finished parked vehicles once visually settled so idle vehicles cost 0 CPU
      if (
        rec.authority === 'UNOCCUPIED' &&
        Math.abs(outSpeed) < 0.05 &&
        nowMs - latest.timestampMs > this.interpolationDelayMs + 250
      ) {
        rec.sampleCount = 0;
        rec.sampleHead = 0;
      }
    }
  }

  /**
   * Decoupled Driver Snapshot Publisher:
   * Emits compact, quantized vehicle state snapshots at 20 Hz while moving/steering
   * and 4 Hz (or suppressed below dirty threshold) when stationary.
   */
  public tickDriverPublisher(
    delta: number,
    activeVehicle: DriveableVehicle | null,
    seatRole: 'driver' | 'passenger' | 'none',
    sendFn: (snap: VehicleSnapshotMessage) => void
  ): void {
    if (this.simulationMode !== 'ONLINE') return;
    if (!activeVehicle || seatRole !== 'driver') {
      this.hasPrevDriverSample = false;
      this.lastPublishedVehicleId = '';
      return;
    }

    const rec = this.ensureRecord(activeVehicle.id);
    if (rec.driverSessionId && this.localSessionId && rec.driverSessionId !== this.localSessionId) {
      return; // Never publish snapshots for a vehicle we do not own
    }

    const dt = Math.max(0.001, Math.min(0.1, delta));
    const epochChanged =
      this.driverSessionVehicleId !== activeVehicle.id ||
      this.driverSessionEpoch !== rec.ownerEpoch;
    if (this.lastPublishedVehicleId !== activeVehicle.id || epochChanged) {
      this.lastPublishedVehicleId = activeVehicle.id;
      if (epochChanged) {
        this.driverSessionVehicleId = activeVehicle.id;
        this.driverSessionEpoch = rec.ownerEpoch;
        this.driverSeq = 0;
      }
      this.driverPublishAccumSec = 1; // Force immediate initial snapshot on ownership acquire
      this.prevDriverPos.copy(activeVehicle.position);
      this.prevDriverYaw = activeVehicle.heading;
      this.hasPrevDriverSample = true;
    }

    const isMoving =
      Math.abs(activeVehicle.speed) > 0.08 ||
      Math.abs(activeVehicle.steerAngle) > 0.03 ||
      (activeVehicle.type === 'helicopter' && (activeVehicle.rotorRpm ?? 0) > 30);

    const targetInterval = 1 / (isMoving ? VEHICLE_SNAPSHOT_SEND_HZ : VEHICLE_SNAPSHOT_IDLE_HZ);
    this.driverPublishAccumSec += dt;
    if (this.driverPublishAccumSec < targetInterval) return;

    const elapsedSec = Math.max(0.016, this.driverPublishAccumSec);
    this.driverPublishAccumSec = 0;

    // Dirty check: suppress redundant stationary snapshots, but always flush stop-to-zero once
    const dxDirty = activeVehicle.position.x - this.lastPubX;
    const dyDirty = activeVehicle.position.y - this.lastPubY;
    const dzDirty = activeVehicle.position.z - this.lastPubZ;
    const posMovedSq = dxDirty * dxDirty + dyDirty * dyDirty + dzDirty * dzDirty;
    const yawDiff = Math.abs(
      Math.atan2(
        Math.sin(activeVehicle.heading - this.lastPubYaw),
        Math.cos(activeVehicle.heading - this.lastPubYaw)
      )
    );
    const steerDiff = Math.abs(activeVehicle.steerAngle - this.lastPubSteer);
    const rotorDiff = Math.abs((activeVehicle.rotorRpm ?? 0) - this.lastPubRotor);
    const stoppedNow =
      Math.abs(activeVehicle.speed) < 0.05 && Math.abs(this.lastPubSpeed) >= 0.05;

    if (
      this.driverSeq > 0 &&
      !stoppedNow &&
      posMovedSq < DIRTY_POS_SQ &&
      yawDiff < DIRTY_YAW_RAD &&
      Math.abs(activeVehicle.speed - this.lastPubSpeed) < 0.05 &&
      steerDiff < 0.02 &&
      rotorDiff < 5
    ) {
      return;
    }

    // Compute true 3D linear velocity & angular yaw rate from frame delta
    const vx = this.hasPrevDriverSample
      ? (activeVehicle.position.x - this.prevDriverPos.x) / elapsedSec
      : Math.sin(activeVehicle.heading) * activeVehicle.speed;
    const vy = this.hasPrevDriverSample
      ? (activeVehicle.position.y - this.prevDriverPos.y) / elapsedSec
      : 0;
    const vz = this.hasPrevDriverSample
      ? (activeVehicle.position.z - this.prevDriverPos.z) / elapsedSec
      : Math.cos(activeVehicle.heading) * activeVehicle.speed;
    const dYaw = this.hasPrevDriverSample
      ? Math.atan2(
          Math.sin(activeVehicle.heading - this.prevDriverYaw),
          Math.cos(activeVehicle.heading - this.prevDriverYaw)
        )
      : 0;
    const angVelY = dYaw / elapsedSec;

    this.prevDriverPos.copy(activeVehicle.position);
    this.prevDriverYaw = activeVehicle.heading;
    this.hasPrevDriverSample = true;

    activeVehicle.group.updateMatrixWorld(false);
    if (activeVehicle.bodyGroup) {
      this.scratchQuatOut.multiplyQuaternions(
        activeVehicle.group.quaternion,
        activeVehicle.bodyGroup.quaternion
      );
    } else {
      this.scratchQuatOut.copy(activeVehicle.group.quaternion);
    }
    const q = this.scratchQuatOut;
    this.driverSeq++;

    const animState =
      activeVehicle.type === 'helicopter'
        ? (activeVehicle.rotorRpm ?? 0) > 80
          ? 'flying'
          : 'idle'
        : Math.abs(activeVehicle.driftSlip ?? 0) > 0.25
        ? 'drift'
        : Math.abs(activeVehicle.speed) > 0.2
        ? 'drive'
        : 'idle';

    this.lastPubX = activeVehicle.position.x;
    this.lastPubY = activeVehicle.position.y;
    this.lastPubZ = activeVehicle.position.z;
    this.lastPubYaw = activeVehicle.heading;
    this.lastPubSpeed = activeVehicle.speed;
    this.lastPubSteer = activeVehicle.steerAngle;
    this.lastPubRotor = activeVehicle.rotorRpm ?? 0;
    this.txSnapshotCountWindow++;

    sendFn({
      vehicleId: activeVehicle.id,
      ownerEpoch: rec.ownerEpoch,
      seq: this.driverSeq,
      clientTimeMs: Math.round(performance.now()),
      x: quantizePos(activeVehicle.position.x),
      y: quantizePos(activeVehicle.position.y),
      z: quantizePos(activeVehicle.position.z),
      qx: quantizeQuat(q.x),
      qy: quantizeQuat(q.y),
      qz: quantizeQuat(q.z),
      qw: quantizeQuat(q.w),
      vx: quantizeVel(vx),
      vy: quantizeVel(vy),
      vz: quantizeVel(vz),
      yaw: quantizeYaw(activeVehicle.heading),
      angVelY: Math.round(angVelY * 100) / 100,
      speed: quantizeVel(activeVehicle.speed),
      steer: Math.round(activeVehicle.steerAngle * 100) / 100,
      rotorRpm: Math.round(activeVehicle.rotorRpm ?? 0),
      animState,
    });
  }

  /**
   * Computes exact world-space seat position & orientation directly from the vehicle's
   * synchronized transform (zero competing world-space interpolation for passengers!).
   */
  public computeSeatWorldTransform(
    vehicleId: string,
    seatIndex: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): DriveableVehicle | null {
    const v = this.vehicleById.get(vehicleId);
    if (!v) return null;
    const seats = getVehicleSeats(v.type);
    const def = seats[seatIndex] ?? seats[0];
    if (!def) return null;

    this.scratchVec.set(def.localX, def.localY, def.localZ);
    this.scratchVec.applyQuaternion(v.group.quaternion);
    outPos.copy(v.group.position).add(this.scratchVec);
    outQuat.copy(v.group.quaternion);
    return v;
  }

  public getDiagnosticsSummary(localVehicleId: string | null): {
    activeVehicles: number;
    localVehicleOwner: string | null;
    avgBufferOccupancy: number;
    droppedSnapshots: number;
    staleSnapshots: number;
    predictionErrorM: number;
    duplicateEntityWarnings: number;
  } {
    let activeCount = 0;
    let totalBuf = 0;
    let bufCount = 0;

    for (const rec of this.records.values()) {
      if (rec.driverSessionId !== '' || rec.seats.size > 0 || rec.sampleCount > 0) {
        activeCount++;
      }
      if (rec.sampleCount > 0) {
        totalBuf += rec.sampleCount;
        bufCount++;
      }
    }

    const localOwner = localVehicleId
      ? this.getVehicleDriverId(localVehicleId) || null
      : null;

    return {
      activeVehicles: activeCount,
      localVehicleOwner: localOwner,
      avgBufferOccupancy: bufCount > 0 ? +(totalBuf / bufCount).toFixed(1) : 0,
      droppedSnapshots: this.droppedSnapshots,
      staleSnapshots: this.staleSnapshots,
      predictionErrorM: this.lastPredictionErrorM,
      duplicateEntityWarnings: this.duplicateEntityWarnings,
    };
  }
}
