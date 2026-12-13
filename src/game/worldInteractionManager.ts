/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  decodeOccupantsCsv,
  InteractableSlotDef,
  WORLD_INTERACTABLE_BY_ID,
  WORLD_INTERACTABLES,
  WorldInteractableDef,
} from '../shared/worldInteractables';
import { NearbyInteractableUI, SimulationMode } from '../types';

/**
 * Unified World Interaction Manager (Benches, Chairs, Sofas & Beds)
 * Supports both OFFLINE single-player and ONLINE synchronized multiplayer occupancy.
 */
export class WorldInteractionManager {
  private mode: SimulationMode = 'OFFLINE';
  private localSessionId: string = 'local';
  private readonly occupancy = new Map<string, Map<number, string>>();
  private readonly scratchMap = new Map<number, string>();

  public setSimulationMode(mode: SimulationMode, localSessionId = 'local'): void {
    this.mode = mode;
    this.localSessionId = localSessionId || 'local';
    this.occupancy.clear();
  }

  public setLocalSessionId(sessionId: string): void {
    this.localSessionId = sessionId || 'local';
  }

  public reset(): void {
    this.occupancy.clear();
  }

  /**
   * Synchronizes server-authoritative occupancy map from Colyseus room state.
   */
  public syncFromServer(entries: Array<{ id: string; occupantsCsv: string }>): void {
    if (this.mode !== 'ONLINE') return;
    const seen = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      seen.add(e.id);
      let slotMap = this.occupancy.get(e.id);
      if (!slotMap) {
        slotMap = new Map();
        this.occupancy.set(e.id, slotMap);
      }
      decodeOccupantsCsv(e.occupantsCsv, slotMap);
      if (slotMap.size === 0) {
        this.occupancy.delete(e.id);
      }
    }
    for (const id of Array.from(this.occupancy.keys())) {
      if (!seen.has(id)) {
        this.occupancy.delete(id);
      }
    }
  }

  public getDefinition(objectId: string): WorldInteractableDef | undefined {
    return WORLD_INTERACTABLE_BY_ID.get(objectId);
  }

  public getSlotDef(objectId: string, slotIndex: number): InteractableSlotDef | undefined {
    return WORLD_INTERACTABLE_BY_ID.get(objectId)?.slots[slotIndex];
  }

  /**
   * Reserves an available slot in OFFLINE mode (returns assigned slotIndex or -1 if full).
   */
  public occupyOffline(objectId: string, occupantId = 'local', preferredSlot?: number): number {
    const def = WORLD_INTERACTABLE_BY_ID.get(objectId);
    if (!def) return -1;

    let slotMap = this.occupancy.get(objectId);
    if (!slotMap) {
      slotMap = new Map();
      this.occupancy.set(objectId, slotMap);
    }

    if (
      preferredSlot !== undefined &&
      preferredSlot >= 0 &&
      preferredSlot < def.slots.length &&
      !slotMap.has(preferredSlot)
    ) {
      slotMap.set(preferredSlot, occupantId);
      return preferredSlot;
    }

    for (let i = 0; i < def.slots.length; i++) {
      if (!slotMap.has(i)) {
        slotMap.set(i, occupantId);
        return i;
      }
    }
    return -1;
  }

  public releaseOffline(objectId: string, occupantId = 'local'): void {
    const slotMap = this.occupancy.get(objectId);
    if (!slotMap) return;
    for (const [idx, sid] of slotMap.entries()) {
      if (sid === occupantId) slotMap.delete(idx);
    }
    if (slotMap.size === 0) {
      this.occupancy.delete(objectId);
    }
  }

  public findFirstAvailableSlot(objectId: string): number {
    const def = WORLD_INTERACTABLE_BY_ID.get(objectId);
    if (!def) return -1;
    const slotMap = this.occupancy.get(objectId);
    for (let i = 0; i < def.slots.length; i++) {
      const occ = slotMap?.get(i);
      if (!occ || occ === this.localSessionId) return i;
    }
    return -1;
  }

  /**
   * Finds the nearest interactable bench, chair, sofa, or bed within interaction range.
   */
  public findNearestInteractable(playerPos: THREE.Vector3): {
    def: WorldInteractableDef;
    ui: NearbyInteractableUI;
    distance: number;
  } | null {
    let bestDef: WorldInteractableDef | null = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < WORLD_INTERACTABLES.length; i++) {
      const item = WORLD_INTERACTABLES[i];
      const dy = Math.abs(playerPos.y - item.y);
      if (dy > 2.2) continue;

      const dx = playerPos.x - item.x;
      const dz = playerPos.z - item.z;
      const distSq = dx * dx + dz * dz;
      const rSq = item.interactRadius * item.interactRadius;
      if (distSq <= rSq && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestDef = item;
      }
    }

    if (!bestDef) return null;

    const slotMap = this.occupancy.get(bestDef.id) ?? this.scratchMap;
    if (slotMap === this.scratchMap) this.scratchMap.clear();
    const occupiedCount = slotMap.size;
    const capacity = bestDef.slots.length;
    const isFull = occupiedCount >= capacity;

    const verb =
      bestDef.kind === 'bed'
        ? 'REST ON'
        : bestDef.kind === 'bench'
        ? 'SIT ON'
        : 'SIT IN';

    const prompt = isFull
      ? `OCCUPIED · ${bestDef.name.toUpperCase()}`
      : `[E] ${verb} ${bestDef.name.toUpperCase()}`;

    return {
      def: bestDef,
      distance: Math.sqrt(bestDistSq),
      ui: {
        objectId: bestDef.id,
        kind: bestDef.kind,
        name: bestDef.name,
        occupiedCount,
        capacity,
        isFull,
        prompt,
      },
    };
  }
}
