/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_MAX_HEALTH = 100;
export const NPC_RESPAWN_DELAY_MS = 60_000;

export interface HealthSnapshot {
  health: number;
  maxHealth: number;
  isActive: boolean;
  version: number;
  inactiveAtMs: number;
}

export interface HealthChangeResult {
  changed: boolean;
  becameInactive: boolean;
  becameActive: boolean;
  health: number;
  maxHealth: number;
  isActive: boolean;
  version: number;
}

/**
 * Reusable authoritative health component shared by players (offline & online) and NPCs.
 * Enforces strict 0..maxHealth clamping, monotonic versioning (to reject stale network packets),
 * and single-transition inactive protection (prevents duplicate death/respawn triggers).
 */
export class HealthComponent {
  public maxHealth: number;
  public currentHealth: number;
  public isActive: boolean = true;
  public version: number = 1;
  public inactiveAtMs: number = 0;

  constructor(maxHealth = DEFAULT_MAX_HEALTH, initialHealth?: number) {
    this.maxHealth = Math.max(1, Math.round(maxHealth));
    this.currentHealth = this.clampHealth(initialHealth ?? this.maxHealth);
    this.isActive = this.currentHealth > 0;
  }

  private clampHealth(value: number): number {
    if (!Number.isFinite(value)) return this.currentHealth;
    return Math.max(0, Math.min(this.maxHealth, Math.round(value)));
  }

  public applyDamage(amount: number, nowMs: number, guardMultiplier = 1.0): HealthChangeResult {
    if (!this.isActive || !Number.isFinite(amount) || amount <= 0) {
      return {
        changed: false,
        becameInactive: false,
        becameActive: false,
        health: this.currentHealth,
        maxHealth: this.maxHealth,
        isActive: this.isActive,
        version: this.version,
      };
    }

    const scaled = Math.max(1, Math.round(amount * Math.max(0, Math.min(1, guardMultiplier))));
    const next = this.clampHealth(this.currentHealth - scaled);
    if (next === this.currentHealth) {
      return {
        changed: false,
        becameInactive: false,
        becameActive: false,
        health: this.currentHealth,
        maxHealth: this.maxHealth,
        isActive: this.isActive,
        version: this.version,
      };
    }

    this.currentHealth = next;
    this.version++;
    let becameInactive = false;
    if (this.currentHealth <= 0) {
      this.currentHealth = 0;
      this.isActive = false;
      this.inactiveAtMs = nowMs;
      becameInactive = true;
    }

    return {
      changed: true,
      becameInactive,
      becameActive: false,
      health: this.currentHealth,
      maxHealth: this.maxHealth,
      isActive: this.isActive,
      version: this.version,
    };
  }

  public heal(amount: number): HealthChangeResult {
    if (!this.isActive || !Number.isFinite(amount) || amount <= 0) {
      return {
        changed: false,
        becameInactive: false,
        becameActive: false,
        health: this.currentHealth,
        maxHealth: this.maxHealth,
        isActive: this.isActive,
        version: this.version,
      };
    }

    const next = this.clampHealth(this.currentHealth + amount);
    if (next === this.currentHealth) {
      return {
        changed: false,
        becameInactive: false,
        becameActive: false,
        health: this.currentHealth,
        maxHealth: this.maxHealth,
        isActive: this.isActive,
        version: this.version,
      };
    }

    this.currentHealth = next;
    this.version++;
    return {
      changed: true,
      becameInactive: false,
      becameActive: false,
      health: this.currentHealth,
      maxHealth: this.maxHealth,
      isActive: this.isActive,
      version: this.version,
    };
  }

  public respawn(): HealthChangeResult {
    const wasInactive = !this.isActive;
    this.currentHealth = this.maxHealth;
    this.isActive = true;
    this.inactiveAtMs = 0;
    this.version++;
    return {
      changed: true,
      becameInactive: false,
      becameActive: wasInactive,
      health: this.currentHealth,
      maxHealth: this.maxHealth,
      isActive: true,
      version: this.version,
    };
  }

  /**
   * Synchronizes from authoritative server state while rejecting stale/older health versions.
   */
  public applyAuthoritativeState(
    health: number,
    maxHealth: number,
    isActive: boolean,
    version: number,
    nowMs: number
  ): HealthChangeResult {
    if (version < this.version) {
      return {
        changed: false,
        becameInactive: false,
        becameActive: false,
        health: this.currentHealth,
        maxHealth: this.maxHealth,
        isActive: this.isActive,
        version: this.version,
      };
    }

    const prevActive = this.isActive;
    const prevHealth = this.currentHealth;
    this.maxHealth = Math.max(1, Math.round(maxHealth || DEFAULT_MAX_HEALTH));
    this.currentHealth = this.clampHealth(health);
    this.isActive = isActive && this.currentHealth > 0;
    this.version = version;

    const becameInactive = prevActive && !this.isActive;
    const becameActive = !prevActive && this.isActive;
    if (becameInactive) {
      this.inactiveAtMs = nowMs;
    } else if (becameActive) {
      this.inactiveAtMs = 0;
    }

    return {
      changed: prevHealth !== this.currentHealth || prevActive !== this.isActive,
      becameInactive,
      becameActive,
      health: this.currentHealth,
      maxHealth: this.maxHealth,
      isActive: this.isActive,
      version: this.version,
    };
  }

  public reset(): void {
    this.currentHealth = this.maxHealth;
    this.isActive = true;
    this.inactiveAtMs = 0;
    this.version = 1;
  }

  public getSnapshot(): HealthSnapshot {
    return {
      health: this.currentHealth,
      maxHealth: this.maxHealth,
      isActive: this.isActive,
      version: this.version,
      inactiveAtMs: this.inactiveAtMs,
    };
  }
}

export interface PendingNpcRespawn {
  npcId: string;
  npcType: string;
  lastValidX: number;
  lastValidY: number;
  lastValidZ: number;
  lastYaw: number;
  inactiveAtMs: number;
  respawnAtMs: number;
}

export interface ResolvedNpcRespawn {
  npcId: string;
  npcType: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  respawnedAtMs: number;
}

/**
 * Centralized NPC Respawn Scheduler (single timerless tick queue — zero per-NPC setTimeout!).
 * Respawns inactive NPCs after exactly 60,000 ms (60 seconds) at their last valid position,
 * or falls back cleanly to the nearest unobstructed point if the spot is blocked.
 */
export class NpcRespawnScheduler {
  private readonly pending = new Map<string, PendingNpcRespawn>();
  private readonly delayMs: number;

  constructor(delayMs = NPC_RESPAWN_DELAY_MS) {
    this.delayMs = Math.max(1000, delayMs);
  }

  public schedule(
    npcId: string,
    npcType: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    nowMs: number
  ): PendingNpcRespawn {
    const existing = this.pending.get(npcId);
    if (existing) return existing; // Prevent duplicate respawn entries

    const entry: PendingNpcRespawn = {
      npcId,
      npcType,
      lastValidX: x,
      lastValidY: y,
      lastValidZ: z,
      lastYaw: yaw,
      inactiveAtMs: nowMs,
      respawnAtMs: nowMs + this.delayMs,
    };
    this.pending.set(npcId, entry);
    return entry;
  }

  public cancel(npcId: string): void {
    this.pending.delete(npcId);
  }

  public getPending(npcId: string): PendingNpcRespawn | undefined {
    return this.pending.get(npcId);
  }

  public getPendingCount(): number {
    return this.pending.size;
  }

  public clear(): void {
    this.pending.clear();
  }

  /**
   * Checks all scheduled NPCs against `nowMs` and returns those ready to respawn.
   * Optional `resolveSafePos` allows checking colliders/vehicles/players for obstruction fallback.
   */
  public tick(
    nowMs: number,
    resolveSafePos?: (x: number, y: number, z: number) => { x: number; y: number; z: number }
  ): ResolvedNpcRespawn[] {
    if (this.pending.size === 0) return [];
    const ready: ResolvedNpcRespawn[] = [];

    for (const [npcId, entry] of this.pending.entries()) {
      if (nowMs >= entry.respawnAtMs) {
        this.pending.delete(npcId);
        const safe = resolveSafePos
          ? resolveSafePos(entry.lastValidX, entry.lastValidY, entry.lastValidZ)
          : { x: entry.lastValidX, y: entry.lastValidY, z: entry.lastValidZ };
        ready.push({
          npcId,
          npcType: entry.npcType,
          x: safe.x,
          y: safe.y,
          z: safe.z,
          yaw: entry.lastYaw,
          respawnedAtMs: nowMs,
        });
      }
    }

    return ready;
  }
}

/**
 * Deterministic spiral fallback around a target point when an NPC respawn spot is obstructed
 * (e.g., parked vehicle or solid collider sitting directly on the NPC's last valid location).
 */
export function findNearestUnobstructedPosition(
  x: number,
  y: number,
  z: number,
  isBlocked: (cx: number, cy: number, cz: number) => boolean,
  sampleY?: (cx: number, cz: number) => number
): { x: number; y: number; z: number } {
  if (!isBlocked(x, y, z)) {
    return { x, y, z };
  }

  const radii = [1.5, 2.5, 3.8, 5.2, 7.0];
  const angles = 8;
  for (let r = 0; r < radii.length; r++) {
    const rad = radii[r];
    for (let a = 0; a < angles; a++) {
      const theta = (a / angles) * Math.PI * 2;
      const cx = x + Math.cos(theta) * rad;
      const cz = z + Math.sin(theta) * rad;
      const cy = sampleY ? sampleY(cx, cz) : y;
      if (!isBlocked(cx, cy, cz)) {
        return { x: cx, y: cy, z: cz };
      }
    }
  }

  return { x, y, z };
}
