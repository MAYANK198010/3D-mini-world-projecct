/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameMode = 'title' | 'lobby' | 'playing' | 'map' | 'paused';

export type ControlMode = 'pc' | 'mobile';

export type GraphicsQuality = 'ultra_low' | 'low' | 'medium' | 'high' | 'ultra' | 'auto';
export type ResolvedGraphicsTier = 'ultra_low' | 'low' | 'medium' | 'high' | 'ultra';
export type FpsCap = 30 | 45 | 60 | 0; // 0 = uncapped
export type BottleneckKind = 'balanced' | 'cpu' | 'gpu' | 'network';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  fpsCap: FpsCap;
  resolutionScale: number; // 0.5 to 1.5 (auto overrides when quality === 'auto')
  shadowsEnabled: boolean;
  viewDistance: number; // 240 to 900 meters
  showPerfOverlay: boolean;
}

export interface PerformanceSnapshot {
  fps: number;
  onePercentLowFps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  cpuTimeMs: number;
  simTimeMs: number;
  remoteUpdateMs: number;
  gpuWaitMs: number;
  longFrameCount: number;
  targetFrameMs: number;
  bottleneck: BottleneckKind;
  resolvedTier: ResolvedGraphicsTier;
  dpr: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapUsedMB: number | null;
  activeChunks: number;
  downloadedMB: number;
  // Network telemetry (0 / offline in single-player)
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
  remotePlayers: number;
  connectionStatus: ConnectionStatus;
}

export type SessionMode = 'singleplayer' | 'multiplayer';
export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RoomListing {
  roomId: string;
  name: string;
  roomCode?: string;
  isPrivate: boolean;
  players: number;
  maxPlayers: number;
  hostName: string;
}

export interface LobbyPlayerInfo {
  sessionId: string;
  name: string;
  skin: CharacterSkinId;
  isHost: boolean;
  pingMs: number;
  isLocal?: boolean;
}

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
