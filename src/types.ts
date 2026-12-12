/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameMode = 'title' | 'playing' | 'map' | 'paused';

export type ControlMode = 'pc' | 'mobile';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CharacterSkinId = 'luffy' | 'luffy_wano' | 'maxim' | 'soldier' | 'classic';

export interface DeviceEnvironment {
  detectedPlatform: ControlMode;
  isTouchDevice: boolean;
  isPortrait: boolean;
  isLowPowerMobile: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

export interface PlayerStats {
  health: number; // 0 to 100
  armor: number;  // 0 to 100
  cash: number;
  wantedLevel: number; // 0 to 5 stars
  zoneName: string;
  speedKmh: number;
  inVehicle: boolean;
  vehicleType: 'car' | 'rover' | 'bike' | 'atv' | 'boat' | 'helicopter' | 'none';
  vehicleName?: string;
  activeCharacter?: CharacterSkinId;
  nearDoorPrompt?: string | null;
  nearVehiclePrompt?: string | null;
  cameraModeName?: string;
  gear?: string;
  rpm?: number;
  clockTime?: string;
  isDrifting?: boolean;
  driftLabel?: string;
  // Helicopter Flight Telemetry
  altitudeMeters?: number;
  rotorRpm?: number;
  verticalSpeedMps?: number;
  // Boat & World Perimeter Telemetry
  isBoatGrounded?: boolean;
  isBoatInAbyss?: boolean;
  nearWorldBoundary?: boolean;
  isPointerLocked?: boolean;
  timeOfDayLabel?: string;
  // 100+ KM Grand Racing Circuit Telemetry
  onRaceTrack?: boolean;
  trackKmMark?: number;
  trackTotalKm?: number;
  // Sea Swimming, Floating & Underwater Diving Telemetry
  isSwimming?: boolean;
  isUnderwater?: boolean;
  swimState?: 'none' | 'float' | 'swim' | 'dive';
  waterDepth?: number;
  oxygen?: number;
}

export interface MapBlip {
  id: string;
  name: string;
  type: 'safehouse' | 'park' | 'garage' | 'marina' | 'mountain' | 'mission' | 'custom' | 'car' | 'bike' | 'atv' | 'boat' | 'helicopter' | 'helipad';
  x: number;
  z: number;
  color: string;
  description: string;
}

export interface RadioStation {
  id: string;
  name: string;
  genre: string;
  frequency: string;
}

export interface MissionObjective {
  id: string;
  title: string;
  description: string;
  targetBlipId: string;
  rewardCash: number;
  isCompleted: boolean;
}
