/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SharedVehicleType } from './physicsStep';

export type VehicleSeatRole = 'driver' | 'passenger';

export type VehicleSeatPoseMode = 'drive' | 'passenger' | 'bike' | 'atv' | 'pilot' | 'boat';

export interface VehicleSeatDefinition {
  seatIndex: number;
  seatId: string;
  label: string;
  role: VehicleSeatRole;
  /** Local seat anchor relative to vehicle group origin (+X left, +Y up, +Z front). */
  localX: number;
  localY: number;
  localZ: number;
  /** Local exit offset relative to vehicle group origin (+X left, +Z front). */
  exitLocalX: number;
  exitLocalZ: number;
  /** Pose mode for CharacterMotionSystem when occupying this seat. */
  poseMode: VehicleSeatPoseMode;
  /** True when the occupant sits inside an opaque cabin (car/rover); false for open-cockpit vehicles. */
  hideBodyInCabin: boolean;
}

export const VEHICLE_SEAT_CONFIGS: Record<Exclude<SharedVehicleType, 'none'>, readonly VehicleSeatDefinition[]> = {
  car: [
    {
      seatIndex: 0,
      seatId: 'driver',
      label: 'Driver',
      role: 'driver',
      localX: 0.48,
      localY: 0.42,
      localZ: 0.12,
      exitLocalX: 2.35,
      exitLocalZ: 0.15,
      poseMode: 'drive',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 1,
      seatId: 'front_passenger',
      label: 'Front Passenger',
      role: 'passenger',
      localX: -0.48,
      localY: 0.42,
      localZ: 0.12,
      exitLocalX: -2.35,
      exitLocalZ: 0.15,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 2,
      seatId: 'rear_left',
      label: 'Rear Left',
      role: 'passenger',
      localX: 0.46,
      localY: 0.42,
      localZ: -0.76,
      exitLocalX: 2.35,
      exitLocalZ: -0.85,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 3,
      seatId: 'rear_right',
      label: 'Rear Right',
      role: 'passenger',
      localX: -0.46,
      localY: 0.42,
      localZ: -0.76,
      exitLocalX: -2.35,
      exitLocalZ: -0.85,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
  ],
  rover: [
    {
      seatIndex: 0,
      seatId: 'driver',
      label: 'Driver',
      role: 'driver',
      localX: 0.42,
      localY: 0.48,
      localZ: 0.15,
      exitLocalX: 2.1,
      exitLocalZ: 0.15,
      poseMode: 'drive',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 1,
      seatId: 'passenger',
      label: 'Passenger',
      role: 'passenger',
      localX: -0.42,
      localY: 0.48,
      localZ: 0.15,
      exitLocalX: -2.1,
      exitLocalZ: 0.15,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
  ],
  bike: [
    {
      seatIndex: 0,
      seatId: 'rider',
      label: 'Rider',
      role: 'driver',
      localX: 0,
      localY: 0.28,
      localZ: -0.26,
      exitLocalX: 1.4,
      exitLocalZ: -0.2,
      poseMode: 'bike',
      hideBodyInCabin: false,
    },
    {
      seatIndex: 1,
      seatId: 'pillion',
      label: 'Passenger',
      role: 'passenger',
      localX: 0,
      localY: 0.34,
      localZ: -0.78,
      exitLocalX: -1.4,
      exitLocalZ: -0.7,
      poseMode: 'passenger',
      hideBodyInCabin: false,
    },
  ],
  atv: [
    {
      seatIndex: 0,
      seatId: 'rider',
      label: 'Rider',
      role: 'driver',
      localX: 0,
      localY: 0.34,
      localZ: -0.24,
      exitLocalX: 1.65,
      exitLocalZ: -0.15,
      poseMode: 'atv',
      hideBodyInCabin: false,
    },
    {
      seatIndex: 1,
      seatId: 'passenger',
      label: 'Passenger',
      role: 'passenger',
      localX: 0,
      localY: 0.38,
      localZ: -0.72,
      exitLocalX: -1.65,
      exitLocalZ: -0.65,
      poseMode: 'passenger',
      hideBodyInCabin: false,
    },
  ],
  boat: [
    {
      seatIndex: 0,
      seatId: 'captain',
      label: 'Captain',
      role: 'driver',
      localX: 0,
      localY: 3.12,
      localZ: -0.2,
      exitLocalX: 3.6,
      exitLocalZ: -0.2,
      poseMode: 'boat',
      hideBodyInCabin: false,
    },
    {
      seatIndex: 1,
      seatId: 'co_captain',
      label: 'Helm Passenger',
      role: 'passenger',
      localX: -0.72,
      localY: 3.08,
      localZ: -0.35,
      exitLocalX: -3.6,
      exitLocalZ: -0.35,
      poseMode: 'passenger',
      hideBodyInCabin: false,
    },
    {
      seatIndex: 2,
      seatId: 'deck_port',
      label: 'Deck Port',
      role: 'passenger',
      localX: 1.05,
      localY: 1.55,
      localZ: -2.2,
      exitLocalX: 3.8,
      exitLocalZ: -2.2,
      poseMode: 'passenger',
      hideBodyInCabin: false,
    },
    {
      seatIndex: 3,
      seatId: 'deck_starboard',
      label: 'Deck Starboard',
      role: 'passenger',
      localX: -1.05,
      localY: 1.55,
      localZ: -2.2,
      exitLocalX: -3.8,
      exitLocalZ: -2.2,
      poseMode: 'passenger',
      hideBodyInCabin: false,
    },
  ],
  helicopter: [
    {
      seatIndex: 0,
      seatId: 'pilot',
      label: 'Pilot',
      role: 'driver',
      localX: 0.42,
      localY: 0.85,
      localZ: 1.45,
      exitLocalX: 2.5,
      exitLocalZ: 1.2,
      poseMode: 'pilot',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 1,
      seatId: 'copilot',
      label: 'Co-Pilot',
      role: 'passenger',
      localX: -0.42,
      localY: 0.85,
      localZ: 1.45,
      exitLocalX: -2.5,
      exitLocalZ: 1.2,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 2,
      seatId: 'cabin_left',
      label: 'Cabin Left',
      role: 'passenger',
      localX: 0.52,
      localY: 0.85,
      localZ: 0.35,
      exitLocalX: 2.5,
      exitLocalZ: 0.35,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
    {
      seatIndex: 3,
      seatId: 'cabin_right',
      label: 'Cabin Right',
      role: 'passenger',
      localX: -0.52,
      localY: 0.85,
      localZ: 0.35,
      exitLocalX: -2.5,
      exitLocalZ: 0.35,
      poseMode: 'passenger',
      hideBodyInCabin: true,
    },
  ],
};

export function getVehicleSeats(type: SharedVehicleType): readonly VehicleSeatDefinition[] {
  if (type === 'none') return [];
  return VEHICLE_SEAT_CONFIGS[type] ?? VEHICLE_SEAT_CONFIGS.car;
}

export function getVehicleSeatDef(
  type: SharedVehicleType,
  seatIndex: number
): VehicleSeatDefinition | null {
  const list = getVehicleSeats(type);
  if (seatIndex < 0 || seatIndex >= list.length) return null;
  return list[seatIndex] ?? null;
}

export function getVehicleSeatCapacity(type: SharedVehicleType): number {
  return getVehicleSeats(type).length;
}

/**
 * Compact deterministic serialization of seatIndex -> sessionId map (e.g. "0:s1,1:s2").
 * Avoids nested MapSchema allocations on 512 MB Render Free while staying delta-friendly.
 */
export function encodeSeatOccupants(seats: Map<number, string>): string {
  if (seats.size === 0) return '';
  const entries = Array.from(seats.entries())
    .filter(([, sid]) => Boolean(sid))
    .sort((a, b) => a[0] - b[0]);
  return entries.map(([idx, sid]) => `${idx}:${sid}`).join(',');
}

export function decodeSeatOccupants(csv: string, out?: Map<number, string>): Map<number, string> {
  const map = out ?? new Map<number, string>();
  map.clear();
  if (!csv) return map;
  const parts = csv.split(',');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const sep = part.indexOf(':');
    if (sep <= 0) continue;
    const seatIdx = Number(part.slice(0, sep));
    const sid = part.slice(sep + 1);
    if (Number.isInteger(seatIdx) && seatIdx >= 0 && sid.length > 0) {
      map.set(seatIdx, sid);
    }
  }
  return map;
}

/**
 * Finds the best available seat given a preferred seat index or role.
 * Returns -1 when the vehicle is completely full.
 */
export function findAvailableSeatIndex(
  type: SharedVehicleType,
  occupiedSeats: Map<number, string>,
  preferredSeatIndex?: number,
  preferPassengerOnly = false
): number {
  const seats = getVehicleSeats(type);
  if (seats.length === 0) return -1;

  if (
    preferredSeatIndex !== undefined &&
    Number.isInteger(preferredSeatIndex) &&
    preferredSeatIndex >= 0 &&
    preferredSeatIndex < seats.length &&
    !occupiedSeats.has(preferredSeatIndex)
  ) {
    if (!preferPassengerOnly || seats[preferredSeatIndex].role === 'passenger') {
      return preferredSeatIndex;
    }
  }

  for (let i = 0; i < seats.length; i++) {
    if (preferPassengerOnly && seats[i].role !== 'passenger') continue;
    if (!occupiedSeats.has(i)) return i;
  }
  return -1;
}
