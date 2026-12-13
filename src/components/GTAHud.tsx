/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { PlayerStats, ControlMode, CharacterSkinId, GraphicsQuality, ConnectionStatus } from '../types';
import { CHARACTER_ROSTER } from '../game/characterAssets';
import {
  Star,
  Car,
  Volume2,
  VolumeX,
  Anchor,
  Plane,
  Power,
  Flag,
  Monitor,
  Smartphone,
  Map as MapIcon,
  Camera,
  User,
  Waves,
  Gauge,
  SlidersHorizontal,
  Users,
  Heart,
  Shield,
  Armchair,
  BedDouble,
  RotateCw,
  Swords,
} from 'lucide-react';

interface GTAHudProps {
  stats: PlayerStats;
  isMuted: boolean;
  controlMode: ControlMode;
  detectedPlatform: ControlMode;
  isPortrait: boolean;
  activeCharacter: CharacterSkinId;
  graphicsQuality: GraphicsQuality;
  isMultiplayer?: boolean;
  connectionStatus?: ConnectionStatus;
  roomCode?: string;
  playerCount?: number;
  onOpenLobby?: () => void;
  onOpenSettings?: () => void;
  onCycleGraphicsQuality: () => void;
  onCycleCharacter: () => void;
  onChangeControlMode: (mode: ControlMode) => void;
  onToggleMute: () => void;
  onToggleWantedLevel: () => void;
  onOpenPauseMap: () => void;
  onEnterExitVehicle: () => void;
  onSelectVehicleSeat?: (seatIndex: number) => void;
  onSwitchVehicleSeat?: () => void;
  onWorldInteract?: () => void;
  onRespawnPlayer?: () => void;
  onCycleCamera: () => void;
  onCycleTimeOfDay: () => void;
  onExitGame: () => void;
}

export const GTAHud: React.FC<GTAHudProps> = ({
  stats,
  isMuted,
  controlMode,
  detectedPlatform,
  isPortrait,
  activeCharacter,
  graphicsQuality,
  isMultiplayer = false,
  connectionStatus = 'offline',
  roomCode,
  playerCount = 1,
  onOpenLobby,
  onOpenSettings,
  onCycleGraphicsQuality,
  onCycleCharacter,
  onChangeControlMode,
  onToggleMute,
  onToggleWantedLevel,
  onOpenPauseMap,
  onEnterExitVehicle,
  onSelectVehicleSeat,
  onSwitchVehicleSeat,
  onWorldInteract,
  onRespawnPlayer,
  onCycleCamera,
  onCycleTimeOfDay,
  onExitGame,
}) => {
  const maxHp = Math.max(1, stats.maxHealth ?? 100);
  const currentHp = Math.max(0, Math.min(maxHp, Math.round(stats.health)));
  const hpPct = (currentHp / maxHp) * 100;
  const hpBarColor =
    hpPct > 60 ? 'bg-emerald-400' : hpPct > 30 ? 'bg-amber-400' : 'bg-rose-500';
  const isPlayerInactive = stats.isActive === false;
  const isMobile = controlMode === 'mobile';
  const activeHeroMeta = CHARACTER_ROSTER.find((c) => c.id === activeCharacter) ?? CHARACTER_ROSTER[0];
  const qualityShort =
    graphicsQuality === 'auto'
      ? 'AUTO'
      : graphicsQuality === 'ultra_low'
      ? 'ULTRA'
      : graphicsQuality === 'low'
      ? 'LOW'
      : graphicsQuality === 'medium'
      ? 'MED'
      : 'HIGH';
  const bikeShortLabel = stats.vehicleName?.toLowerCase().includes('scrambler')
    ? 'CAFÉ 900'
    : stats.vehicleName?.toLowerCase().includes('z-h2')
    ? 'Z-H2 NAKED'
    : 'NINJA ZX-6R';
  const bikeFullLabel = stats.vehicleName?.toLowerCase().includes('scrambler')
    ? 'VINEWOOD 900 SCRAMBLER'
    : stats.vehicleName?.toLowerCase().includes('z-h2')
    ? 'KAWASAKI Z-H2 STREETFIGHTER'
    : 'KAWASAKI NINJA ZX-6R';

  return (
    <div
      className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-3 sm:p-4 select-none"
      style={
        isMobile
          ? {
              paddingTop: 'max(10px, env(safe-area-inset-top))',
              paddingLeft: 'max(12px, env(safe-area-inset-left))',
              paddingRight: 'max(12px, env(safe-area-inset-right))',
              paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
            }
          : undefined
      }
    >
      {/* Subtle Deep-Ocean Vignette Tint When Camera / Character Is Underwater */}
      {stats.isUnderwater && (
        <div
          className="fixed inset-0 pointer-events-none z-10 transition-opacity duration-200"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(6, 182, 212, 0.08) 0%, rgba(4, 78, 114, 0.24) 68%, rgba(2, 34, 58, 0.44) 100%)',
          }}
        />
      )}

      {/* Top Header Row */}
      {isMobile ? (
        <div className="w-full relative">
          {/* Mobile Compact Top-Left Health Bar (Zero overlap with Top-Right controls or Minimap) */}
          <div
            className="fixed left-3 z-20 pointer-events-none bg-slate-950/88 border border-white/15 rounded-xl px-2.5 py-1.5 shadow-xl flex items-center gap-2"
            style={{
              top: 'max(10px, env(safe-area-inset-top))',
              left: 'max(12px, env(safe-area-inset-left))',
            }}
          >
            <Heart
              className={`w-3.5 h-3.5 shrink-0 ${
                hpPct > 60 ? 'text-emerald-400 fill-emerald-400/25' : hpPct > 30 ? 'text-amber-400 fill-amber-400/25' : 'text-rose-500 fill-rose-500/35'
              }`}
            />
            <div className="flex flex-col gap-0.5">
              <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${hpBarColor}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[9px] font-mono font-bold text-slate-200 leading-none">
                <span>{currentHp}/{maxHp}</span>
                {stats.isGuardActive && <Shield className="w-2.5 h-2.5 text-sky-400" />}
              </div>
            </div>
          </div>

          {/* Top-Center Frosted Clock + Speedometer Stack (Matches Reference Screenshot) */}
          <div
            className={
              isPortrait
                ? 'fixed top-[98px] left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none'
                : 'fixed top-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none'
            }
            style={!isPortrait ? { top: 'max(10px, env(safe-area-inset-top))' } : undefined}
          >
            {/* Clock Capsule (Landscape sits top-center; Portrait also cleanly centered below top bar) */}
            {!isPortrait && (
              <button
                type="button"
                data-touch-control="true"
                onClick={onCycleTimeOfDay}
                className="pointer-events-auto bg-slate-950/88 hover:bg-slate-900 border border-white/15 rounded-xl px-4 py-1.5 flex items-center gap-2 shadow-xl cursor-pointer transition-colors"
                title="Tap to switch Dawn / Day / Sunset / Night"
              >
                <span className="text-emerald-400 font-mono font-bold text-xs tracking-wider">
                  {stats.clockTime ?? '18:39'}
                </span>
                <span className="text-slate-500 font-bold">·</span>
                <span className="text-amber-400 font-black text-xs tracking-widest uppercase">
                  {stats.timeOfDayLabel ?? 'DAY'}
                </span>
              </button>
            )}

            {/* Speedometer + Vehicle / RPM Bar */}
            {stats.inVehicle && (
              <div className="bg-slate-950/90 border border-white/15 rounded-2xl px-4 py-1.5 flex items-center gap-3 shadow-2xl">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-white font-mono font-black text-2xl tabular-nums leading-none">
                    {stats.vehicleType === 'boat'
                      ? Math.round(stats.speedKmh * 0.539957).toString().padStart(2, '0')
                      : stats.speedKmh.toString().padStart(3, '0')}
                  </span>
                  <span className="text-[10px] font-bold text-slate-300 uppercase">
                    {stats.vehicleType === 'boat' ? 'KTS' : 'KM/H'}
                  </span>
                </div>

                <div className="h-6 w-px bg-white/20" />

                <div className="flex flex-col gap-1 min-w-[96px]">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-400 leading-none whitespace-nowrap">
                    {stats.vehicleType === 'helicopter'
                      ? `KA-60 HELO · ${stats.altitudeMeters ?? 0}M`
                      : stats.vehicleType === 'boat'
                      ? `YACHT · ${stats.gear ?? 'FWD'}`
                      : stats.vehicleType === 'bike'
                      ? `${bikeShortLabel} - G${stats.gear ?? '1'}`
                      : stats.vehicleType === 'atv'
                      ? `RAPTOR ATV - G${stats.gear ?? '1'}`
                      : `BMW M5 - G${stats.gear ?? '1'}`}
                  </span>
                  <div className="w-24 h-1.5 bg-slate-800/90 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 rounded-full transition-all duration-75"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            8,
                            stats.vehicleType === 'helicopter'
                              ? ((stats.rotorRpm ?? 0) / 450) * 100
                              : ((stats.rpm ?? 1000) /
                                  (stats.vehicleType === 'boat'
                                    ? 3500
                                    : stats.vehicleType === 'bike'
                                    ? 14000
                                    : stats.vehicleType === 'atv'
                                    ? 9000
                                    : 7200)) *
                                  100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Mobile Sea Swimming / Diving Telemetry Pill */}
            {!stats.inVehicle && stats.isSwimming && (
              <div className="bg-slate-950/90 border border-cyan-400/40 rounded-2xl px-3.5 py-1.5 flex items-center gap-3 shadow-2xl">
                <div className="flex items-center gap-1.5">
                  <Waves className="w-4 h-4 text-cyan-400" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 whitespace-nowrap">
                    {stats.swimState === 'dive'
                      ? 'DIVING'
                      : stats.swimState === 'swim'
                      ? 'SWIMMING'
                      : 'FLOATING'}
                  </span>
                </div>
                <div className="h-5 w-px bg-white/20" />
                <span className="text-[10px] font-mono font-bold text-slate-200 whitespace-nowrap">
                  {(stats.waterDepth ?? 0).toFixed(1)}M
                </span>
                {(stats.isUnderwater || (stats.oxygen ?? 100) < 99) && (
                  <>
                    <div className="h-5 w-px bg-white/20" />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-black text-sky-300">O₂</span>
                      <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-100 ${
                            (stats.oxygen ?? 100) < 25
                              ? 'bg-rose-500'
                              : (stats.oxygen ?? 100) < 50
                              ? 'bg-amber-400'
                              : 'bg-cyan-400'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, stats.oxygen ?? 100))}%` }}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 100KM Grand Circuit Marker & Live Alerts */}
            {stats.onRaceTrack && (
              <div className="bg-rose-600/90 border border-rose-300/60 text-white font-mono font-black text-[10px] px-2.5 py-0.5 rounded-lg tracking-wider uppercase flex items-center gap-1 shadow-lg whitespace-nowrap">
                <Flag className="w-3 h-3" />
                <span>
                  100KM CIRCUIT · KM {(stats.trackKmMark ?? 0).toFixed(1)} / {(stats.trackTotalKm ?? 100).toFixed(0)}
                </span>
              </div>
            )}

            {stats.isDrifting && (
              <div className="bg-amber-500 text-slate-950 font-black text-[10px] px-3 py-0.5 rounded-md uppercase tracking-widest shadow-[0_0_14px_rgba(245,158,11,0.75)] whitespace-nowrap">
                {stats.driftLabel || 'DRIFT'}
              </div>
            )}

            {(stats.isBoatInAbyss || stats.nearWorldBoundary) && (
              <div className="bg-amber-600/95 text-white font-bold text-[9px] px-2.5 py-0.5 rounded-md uppercase tracking-wider whitespace-nowrap">
                100M SEA LIMIT
              </div>
            )}

            {stats.isBoatGrounded && (
              <div className="bg-rose-600 text-white font-black text-[9px] px-2.5 py-0.5 rounded-md uppercase tracking-wider whitespace-nowrap">
                BEACHED · HOLD BRAKE TO REVERSE
              </div>
            )}
          </div>

          {/* Top-Right Single Clean Action Row (Icons + Cash + Red EXIT, matching Reference Screenshot) */}
          <div
            data-touch-control="true"
            className="pointer-events-auto fixed top-2.5 right-3 z-30 flex flex-col items-end gap-1.5"
            style={{
              top: 'max(10px, env(safe-area-inset-top))',
              right: 'max(12px, env(safe-area-inset-right))',
            }}
          >
            <div className="flex items-center gap-1.5">
              {/* Control Mode Icon Button */}
              <button
                type="button"
                onClick={() => onChangeControlMode('pc')}
                className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
                title={`Detected: ${detectedPlatform.toUpperCase()} — Tap to switch to PC controls`}
              >
                <Smartphone className="w-4 h-4 text-emerald-400" />
              </button>

              {/* Graphics Quality Preset Toggle (AUTO / ULTRA / LOW / MED / HIGH) */}
              <button
                type="button"
                onClick={onCycleGraphicsQuality}
                className="h-9 px-2 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-[10px] font-black tracking-wider text-sky-300 shadow-lg active:scale-95 transition-transform cursor-pointer"
                title={`Graphics Quality: ${graphicsQuality.toUpperCase()} — Tap to cycle presets`}
              >
                {qualityShort}
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-sky-300 shadow-lg active:scale-95 transition-transform cursor-pointer"
                  title="Performance & Settings"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}

              {isMultiplayer && onOpenLobby && (
                <button
                  type="button"
                  onClick={onOpenLobby}
                  className="h-9 px-2 rounded-xl bg-sky-950/90 hover:bg-sky-900 border border-sky-400/50 flex items-center gap-1 text-[10px] font-black text-sky-200 shadow-lg active:scale-95 transition-transform cursor-pointer"
                  title="Open Multiplayer Room & Players"
                >
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span>{playerCount}</span>
                </button>
              )}

              {/* Mute Icon Button */}
              <button
                type="button"
                onClick={onToggleMute}
                className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center shadow-lg active:scale-95 transition-transform cursor-pointer"
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
              </button>

              {/* Camera Cycle Icon Button */}
              <button
                type="button"
                onClick={onCycleCamera}
                className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-white shadow-lg active:scale-95 transition-transform cursor-pointer"
                title="Cycle Camera View"
              >
                <Camera className="w-4 h-4" />
              </button>

              {/* Switch 3D Hero Character Icon Button */}
              <button
                type="button"
                onClick={onCycleCharacter}
                className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-white shadow-lg active:scale-95 transition-transform cursor-pointer"
                title={`Hero: ${activeHeroMeta.name} — Tap to switch character`}
              >
                <User className="w-4 h-4" style={{ color: activeHeroMeta.accentColor }} />
              </button>

              {/* GPS Map Icon Button */}
              <button
                type="button"
                onClick={onOpenPauseMap}
                className="w-9 h-9 rounded-xl bg-slate-950/88 hover:bg-slate-900 border border-white/15 flex items-center justify-center text-white shadow-lg active:scale-95 transition-transform cursor-pointer"
                title="Open World GPS Map"
              >
                <MapIcon className="w-4 h-4" />
              </button>

              {/* Inline Cash Readout on Landscape */}
              {!isPortrait && (
                <div className="flex items-baseline gap-0.5 px-2">
                  <span className="text-emerald-400 font-bold text-sm">$</span>
                  <span className="text-white font-mono font-black text-base tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
                    {stats.cash.toLocaleString()}
                  </span>
                </div>
              )}

              {/* Vibrant Coral/Red EXIT Button */}
              <button
                type="button"
                onClick={onExitGame}
                className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 border border-rose-400/50 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
                title="Stop Game & Return to Title Screen"
              >
                <Power className="w-3.5 h-3.5" />
                <span>EXIT</span>
              </button>
            </div>

            {/* Compact Portrait Row 2: Clock + Cash cleanly right-aligned */}
            {isPortrait && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCycleTimeOfDay}
                  className="bg-slate-950/88 border border-white/15 rounded-lg px-2 py-0.5 flex items-center gap-1.5 text-[10px] font-mono font-bold shadow cursor-pointer"
                >
                  <span className="text-emerald-400">{stats.clockTime ?? '18:39'}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-amber-400">{stats.timeOfDayLabel ?? 'DAY'}</span>
                </button>
                <div className="flex items-baseline gap-0.5">
                  <span className="text-emerald-400 font-bold text-xs">$</span>
                  <span className="text-white font-mono font-black text-xs drop-shadow">
                    {stats.cash.toLocaleString()}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between w-full gap-2">
          {/* Top-Left Full Objective Banner + Player Health Bar (PC) */}
          <div className="flex flex-col gap-2 max-w-sm">
            <div className="pointer-events-auto bg-black/80 border border-slate-700/80 text-white px-4 py-2.5 rounded-lg shadow-2xl">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                {stats.onRaceTrack ? '100KM Grand Racing Circuit' : 'Current Objective'}
              </div>
              <div className="text-xs font-bold text-slate-100 mt-0.5">
                {stats.onRaceTrack
                  ? `KM ${(stats.trackKmMark ?? 0).toFixed(1)} / ${(stats.trackTotalKm ?? 100).toFixed(0)} KM — Full throttle on the extended East racing circuit! Hold [SHIFT] for M-Boost.`
                  : stats.activeInteractable
                  ? `${stats.activeInteractable.kind === 'bed' ? 'Resting on' : 'Seated on'} ${stats.activeInteractable.name} — Press [E] or [SPACE] to ${stats.activeInteractable.kind === 'bed' ? 'wake up' : 'stand up'}`
                  : stats.inVehicle && stats.vehicleSeatRole === 'passenger'
                  ? `Riding as Passenger in ${stats.vehicleName ?? 'Vehicle'} — Press [G] to switch seat or [F] to exit`
                  : stats.vehicleType === 'helicopter'
                  ? 'Helicopter: Ascend with [SPACE], descend with [SHIFT], pitch with [W/S], bank with [A/D], yaw with [Q/E]'
                  : stats.vehicleType === 'boat'
                  ? 'Superyacht: Cruise deep water, observe waves and fish; be careful of shallow beaches!'
                  : stats.isSwimming && !stats.inVehicle
                  ? 'Open Sea Swimming: Move with [WASD], fast swim [SHIFT], dive underwater [C / Q], surface [SPACE]'
                  : stats.zoneName.includes(' - ')
                  ? `${stats.zoneName}: Inspect infrastructure gear, sit/rest [E], or tour the 2nd-floor suite`
                  : stats.zoneName.includes('Safehouse')
                  ? 'Safehouse Estate: Drive East to the 100KM Racing Circuit & Mount Chiliad peak, or launch the Helo & Yacht'
                  : stats.inVehicle
                  ? 'Head East past Downtown for the 100KM Grand Racing Circuit, climb Mount Chiliad, or open [M] Map to fast-travel'
                  : 'Explore buildings & benches/beds [E], strike [J], guard [K], or enter a vehicle [F / G]'}
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                Press <kbd className="px-1 py-0.2 bg-slate-800 rounded text-slate-200">M</kbd> for GPS Map · <kbd className="px-1 py-0.2 bg-slate-800 rounded text-slate-200">J</kbd> Action · <kbd className="px-1 py-0.2 bg-slate-800 rounded text-slate-200">K</kbd> Guard
              </div>
            </div>

            {/* PC Player Health Bar */}
            <div className="pointer-events-none bg-black/82 border border-slate-700/80 rounded-lg px-3.5 py-2 shadow-xl w-64 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="flex items-center gap-1.5 text-slate-200 uppercase tracking-wider text-[10px]">
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      hpPct > 60
                        ? 'text-emerald-400 fill-emerald-400/25'
                        : hpPct > 30
                        ? 'text-amber-400 fill-amber-400/25'
                        : 'text-rose-500 fill-rose-500/35'
                    }`}
                  />
                  <span>Health</span>
                  {stats.isGuardActive && (
                    <span className="ml-1 px-1.5 py-0.2 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[9px] flex items-center gap-0.5">
                      <Shield className="w-2.5 h-2.5" /> GUARD
                    </span>
                  )}
                </span>
                <span className="font-mono text-white">
                  {currentHp} / {maxHp}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-700/70">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${hpBarColor}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Top-Right Controls, Clock, Cash & Mode Switcher (PC) */}
          <div data-touch-control="true" className="pointer-events-auto flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCycleTimeOfDay}
                className="bg-black/75 hover:bg-slate-900 px-2.5 py-1 rounded border border-slate-700/90 text-amber-400 font-mono font-bold text-xs shadow tracking-wider cursor-pointer transition-colors"
                title="Click or press [T] to switch Dawn / Day / Sunset / Night"
              >
                {stats.clockTime ?? '10:05'} · {stats.timeOfDayLabel ?? 'DAY'} [T]
              </button>

              <div className="flex items-baseline gap-0.5 text-right">
                <span className="text-emerald-500 font-bold text-sm">$</span>
                <span className="text-white font-mono font-black text-2xl tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                  {stats.cash.toLocaleString()}
                </span>
              </div>
            </div>

            <div
              onClick={onToggleWantedLevel}
              className="flex items-center gap-1 cursor-pointer bg-black/60 px-2 py-1 rounded border border-slate-800 hover:border-slate-700 transition-colors"
              title="Click to toggle Wanted Level (0 to 5 stars)"
            >
              {[1, 2, 3, 4, 5].map((starIdx) => {
                const isFilled = stats.wantedLevel >= starIdx;
                return (
                  <Star
                    key={starIdx}
                    className={`w-4 h-4 transition-all ${
                      isFilled ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeControlMode('mobile')}
                className="h-8 px-2.5 rounded bg-black/85 border border-slate-700 text-[10px] font-bold text-slate-200 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                title={`Detected: ${detectedPlatform.toUpperCase()} — Click to preview Mobile Touch controls`}
              >
                <Monitor className="w-3.5 h-3.5 text-sky-400" />
                <span>PC</span>
              </button>

              <button
                type="button"
                onClick={onCycleGraphicsQuality}
                className="h-8 px-2.5 rounded bg-black/85 border border-slate-700 text-[10px] font-bold text-sky-300 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                title={`Graphics Quality: ${graphicsQuality.toUpperCase()} — Click to cycle AUTO / ULTRA / LOW / MED / HIGH`}
              >
                <Gauge className="w-3.5 h-3.5 text-sky-400" />
                <span>GFX: {qualityShort}</span>
              </button>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="h-8 w-8 rounded bg-black/85 border border-slate-700 text-sky-300 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                  title="Settings & Performance"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              )}

              {isMultiplayer && onOpenLobby && (
                <button
                  type="button"
                  onClick={onOpenLobby}
                  className={`h-8 px-2.5 rounded border text-[10px] font-black tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer ${
                    connectionStatus === 'connected'
                      ? 'bg-sky-950/90 border-sky-400/50 text-sky-200 hover:bg-sky-900'
                      : 'bg-amber-950/90 border-amber-400/60 text-amber-200'
                  }`}
                  title="Manage Online Room, Room Code & Players"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    {connectionStatus === 'reconnecting'
                      ? 'RECONNECTING...'
                      : `ONLINE (${playerCount})${roomCode ? ` · ${roomCode}` : ''}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onToggleMute}
                className="h-8 w-8 rounded bg-black/85 border border-slate-800 text-slate-300 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
              </button>

              <button
                type="button"
                onClick={onCycleCharacter}
                className="h-8 px-2.5 rounded bg-black/75 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                title={`Active Hero: ${activeHeroMeta.name} — Click or press [U] to switch`}
              >
                <User className="w-3.5 h-3.5" style={{ color: activeHeroMeta.accentColor }} />
                <span>{activeHeroMeta.shortName.toUpperCase()} [U]</span>
              </button>

              <button
                type="button"
                onClick={onCycleCamera}
                className="h-8 px-2.5 rounded bg-black/75 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                title="Cycle Camera View [V]"
              >
                <Camera className="w-3.5 h-3.5 text-slate-400" />
                <span>CAM: {stats.cameraModeName ?? 'CHASE'} [V]</span>
              </button>

              <button
                type="button"
                onClick={onOpenPauseMap}
                className="h-8 px-2.5 rounded bg-black/75 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
              >
                <MapIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>WORLD MAP [M]</span>
              </button>

              <button
                type="button"
                onClick={onExitGame}
                className="h-8 px-2.5 rounded bg-rose-600/90 hover:bg-rose-500 border border-rose-400/60 text-[11px] font-black text-white tracking-wider transition-colors flex items-center gap-1 shadow-lg cursor-pointer"
                title="Stop Game & Return to Title Screen"
              >
                <Power className="w-3.5 h-3.5" />
                <span>EXIT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= PC-ONLY BOTTOM RIGHT COCKPIT & BOTTOM CENTER SHORTCUTS ================= */}
      {!isMobile && (
        <>
          {/* Live 100KM Grand Circuit Marker (On-foot) */}
          {stats.onRaceTrack && !stats.inVehicle && (
            <div className="fixed bottom-6 right-6 pointer-events-none z-30 bg-black/85 border border-rose-500/70 px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2">
              <Flag className="w-4 h-4 text-rose-400" />
              <div className="text-xs font-mono font-black text-white tracking-wider">
                100KM CIRCUIT · KM {(stats.trackKmMark ?? 0).toFixed(1)} / {(stats.trackTotalKm ?? 100).toFixed(0)}
              </div>
            </div>
          )}

          {/* Sea Swimming & Underwater Diving Telemetry (Bottom Right on PC) */}
          {stats.isSwimming && !stats.inVehicle && (
            <div className="fixed bottom-6 right-6 pointer-events-none z-30 bg-black/90 border border-cyan-500/45 rounded-xl p-3 shadow-2xl flex flex-col gap-2 min-w-[205px]">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-cyan-400">
                  <Waves className="w-3.5 h-3.5" />
                  <span>
                    {stats.swimState === 'dive'
                      ? 'UNDERWATER DIVE'
                      : stats.swimState === 'swim'
                      ? 'SEA SWIMMING'
                      : 'SEA FLOATING'}
                  </span>
                </span>
                <span className="font-mono font-bold text-xs text-white">
                  {(stats.waterDepth ?? 0).toFixed(1)}m
                </span>
              </div>

              <div className="w-full flex flex-col gap-1">
                <div className="flex justify-between text-[9px] font-mono text-slate-300">
                  <span>O₂ BREATH</span>
                  <span
                    className={
                      (stats.oxygen ?? 100) < 25
                        ? 'text-rose-400 font-bold'
                        : (stats.oxygen ?? 100) < 50
                        ? 'text-amber-400 font-bold'
                        : 'text-cyan-300 font-bold'
                    }
                  >
                    {Math.round(stats.oxygen ?? 100)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-700/60 p-[1px]">
                  <div
                    className={`h-full rounded-full transition-all duration-100 ${
                      (stats.oxygen ?? 100) < 25
                        ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
                        : (stats.oxygen ?? 100) < 50
                        ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                        : 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, stats.oxygen ?? 100))}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Vehicle Cockpit Instrument Cluster (Bottom Right on PC) */}
          {stats.inVehicle && (
            <div className="fixed bottom-6 right-6 pointer-events-none z-30 flex flex-col items-end gap-1.5">
              {stats.onRaceTrack && (
                <div className="bg-rose-600/95 border border-rose-300/60 text-white font-mono font-black text-[11px] px-3 py-1 rounded-lg tracking-wider uppercase shadow-[0_0_18px_rgba(225,29,72,0.55)] flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5" />
                  <span>
                    GRAND CIRCUIT · KM {(stats.trackKmMark ?? 0).toFixed(1)} / {(stats.trackTotalKm ?? 100).toFixed(0)}
                  </span>
                </div>
              )}

              {stats.isDrifting && (
                <div className="bg-amber-500 text-slate-950 font-black text-[11px] px-3 py-0.5 rounded tracking-widest uppercase shadow-[0_0_15px_#f59e0b] animate-pulse whitespace-nowrap">
                  {stats.driftLabel || 'POWER DRIFT'}
                </div>
              )}

              {stats.isBoatGrounded && (
                <div className="bg-rose-600 text-white font-black text-[11px] px-3.5 py-1 rounded-lg tracking-wider uppercase shadow-[0_0_20px_#e11d48] animate-bounce flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                  <span>BEACHED! ENGAGE REVERSE [S] TO RETURN TO WATER</span>
                </div>
              )}

              {(stats.isBoatInAbyss || stats.nearWorldBoundary) && (
                <div className="bg-amber-600/95 text-white font-bold text-[10px] px-3 py-1 rounded-lg tracking-wider uppercase shadow-[0_0_15px_#d97706] flex items-center gap-1.5">
                  <span>COASTAL SEA PERIMETER (100M LIMIT)</span>
                </div>
              )}

              {/* Telemetry Dashboard */}
              <div className="bg-black/90 border border-slate-800/90 rounded-xl p-3 shadow-2xl flex flex-col items-end gap-2 min-w-[210px]">
                <div className="flex items-baseline justify-between w-full">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest ${
                      stats.vehicleType === 'helicopter'
                        ? 'text-amber-400 drop-shadow-[0_0_8px_#f59e0b]'
                        : stats.vehicleType === 'boat'
                        ? 'text-cyan-400 drop-shadow-[0_0_8px_#22d3ee]'
                        : stats.vehicleType === 'bike'
                        ? 'text-emerald-400 drop-shadow-[0_0_8px_#22c55e]'
                        : stats.vehicleType === 'atv'
                        ? 'text-orange-400 drop-shadow-[0_0_8px_#fb923c]'
                        : stats.vehicleType === 'rover'
                        ? 'text-cyan-400'
                        : 'text-blue-400 drop-shadow-[0_0_8px_#3b82f6]'
                    }`}
                  >
                    {stats.vehicleType === 'helicopter'
                      ? 'KAMOV KA-60 KASATKA'
                      : stats.vehicleType === 'boat'
                      ? 'SOVEREIGN 50 SUPERYACHT'
                      : stats.vehicleType === 'bike'
                      ? bikeFullLabel
                      : stats.vehicleType === 'atv'
                      ? 'YAMAHA RAPTOR 700R ATV'
                      : stats.vehicleType === 'rover'
                      ? 'ROVER ELEC DUAL'
                      : 'BMW M5 TWIN-TURBO'}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-slate-400 font-bold">STATE</span>
                    <span
                      className={`font-black text-sm px-1.5 py-0.2 rounded border ${
                        stats.vehicleType === 'helicopter'
                          ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                          : stats.vehicleType === 'boat'
                          ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                          : stats.vehicleType === 'bike'
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                          : stats.vehicleType === 'atv'
                          ? 'bg-orange-500/20 text-orange-400 border-orange-500/40'
                          : 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                      }`}
                    >
                      {stats.gear ?? (stats.vehicleType === 'helicopter' ? 'FLY' : stats.vehicleType === 'boat' ? 'FWD' : '1')}
                    </span>
                  </div>
                </div>

                {/* Speedometer readout */}
                <div className="flex items-baseline gap-1.5 text-right">
                  <span className="text-white font-mono font-black text-3xl tabular-nums drop-shadow">
                    {stats.vehicleType === 'boat'
                      ? Math.round(stats.speedKmh * 0.539957).toString().padStart(2, '0')
                      : stats.speedKmh.toString().padStart(3, '0')}
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    {stats.vehicleType === 'boat' ? 'KTS (MARINE)' : 'KM/H'}
                  </span>
                </div>

                {stats.vehicleType === 'helicopter' && (
                  <div className="w-full flex items-center justify-between text-[10px] font-mono border-t border-slate-800/80 pt-1 text-slate-300">
                    <span>
                      ALT: <strong className="text-amber-400">{stats.altitudeMeters ?? 0}m</strong>
                    </span>
                    <span>
                      VS:{' '}
                      <strong
                        className={
                          (stats.verticalSpeedMps ?? 0) > 0.5
                            ? 'text-emerald-400'
                            : (stats.verticalSpeedMps ?? 0) < -0.5
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }
                      >
                        {(stats.verticalSpeedMps ?? 0) > 0 ? `+${stats.verticalSpeedMps}` : stats.verticalSpeedMps ?? 0} m/s
                      </strong>
                    </span>
                  </div>
                )}

                {/* RPM / Rotor Speed Tachometer Bar */}
                <div className="w-full flex flex-col gap-0.5">
                  <div className="flex justify-between text-[9px] font-mono text-slate-400">
                    <span>0</span>
                    <span>{stats.vehicleType === 'helicopter' ? 'ROTOR RPM' : 'RPM x1000'}</span>
                    <span className="text-rose-400 font-bold">
                      {stats.vehicleType === 'helicopter'
                        ? '450'
                        : stats.vehicleType === 'boat'
                        ? '3.5'
                        : stats.vehicleType === 'bike'
                        ? '14.0'
                        : stats.vehicleType === 'atv'
                        ? '9.0'
                        : '7.2'}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-700/60 p-[1px]">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${
                        stats.vehicleType === 'helicopter'
                          ? 'bg-amber-400 shadow-[0_0_8px_#f59e0b]'
                          : stats.vehicleType === 'boat'
                          ? (stats.rpm ?? 1000) > 3000
                            ? 'bg-rose-500 shadow-[0_0_10px_#f43f5e]'
                            : (stats.rpm ?? 1000) > 2300
                            ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                            : 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]'
                          : stats.vehicleType === 'bike'
                          ? (stats.rpm ?? 1200) > 12000
                            ? 'bg-rose-500 shadow-[0_0_10px_#f43f5e]'
                            : (stats.rpm ?? 1200) > 8500
                            ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                            : 'bg-emerald-400'
                          : stats.vehicleType === 'atv'
                          ? (stats.rpm ?? 1400) > 7600
                            ? 'bg-rose-500 shadow-[0_0_10px_#f43f5e]'
                            : (stats.rpm ?? 1400) > 5600
                            ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                            : 'bg-orange-400'
                          : (stats.rpm ?? 1000) > 6200
                          ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]'
                          : (stats.rpm ?? 1000) > 4500
                          ? 'bg-amber-400'
                          : 'bg-blue-400'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            5,
                            stats.vehicleType === 'helicopter'
                              ? ((stats.rotorRpm ?? 0) / 450) * 100
                              : ((stats.rpm ??
                                  (stats.vehicleType === 'boat'
                                    ? 700
                                    : stats.vehicleType === 'bike'
                                    ? 1200
                                    : stats.vehicleType === 'atv'
                                    ? 1400
                                    : 1000)) /
                                  (stats.vehicleType === 'boat'
                                    ? 3500
                                    : stats.vehicleType === 'bike'
                                    ? 14000
                                    : stats.vehicleType === 'atv'
                                    ? 9000
                                    : 7200)) *
                                  100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Center Controls Reminder HUD, Vehicle & Door Prompts (PC Only) */}
          <div className="self-center flex flex-col items-center gap-1.5">
            {!stats.inVehicle && stats.nearWorldBoundary && (
              <div className="bg-amber-600/95 text-white font-bold text-[10px] px-3.5 py-1 rounded-lg tracking-wider uppercase shadow-lg">
                COASTAL SEA PERIMETER REACHED (100M LIMIT)
              </div>
            )}

            {stats.nearVehiclePrompt && !stats.inVehicle && (
              <div className="pointer-events-auto flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={onEnterExitVehicle}
                  className="bg-black/95 border border-sky-400/90 text-sky-200 hover:bg-sky-950/90 px-5 py-2 rounded-xl text-xs font-bold tracking-wide shadow-2xl flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                  <span>{stats.nearVehiclePrompt}</span>
                </button>
                {stats.nearbyVehicleSeatUI && stats.nearbyVehicleSeatUI.seats.length > 1 && (
                  <div className="bg-slate-950/92 border border-slate-700/85 rounded-xl px-2.5 py-1.5 flex flex-wrap items-center justify-center gap-1.5 shadow-xl">
                    {stats.nearbyVehicleSeatUI.seats.map((seat) => (
                      <button
                        key={seat.seatIndex}
                        type="button"
                        disabled={seat.occupied}
                        onClick={() => onSelectVehicleSeat?.(seat.seatIndex)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider border transition-colors ${
                          seat.occupied
                            ? 'bg-slate-900/80 border-slate-800 text-slate-500 cursor-not-allowed'
                            : seat.role === 'driver'
                            ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 hover:bg-sky-500/35 cursor-pointer'
                            : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer'
                        }`}
                      >
                        {seat.label}{seat.occupied ? ' (Full)' : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {stats.inVehicle && stats.nearbyVehicleSeatUI && stats.nearbyVehicleSeatUI.seats.length > 1 && (
              <div className="pointer-events-auto bg-slate-950/90 border border-slate-700/85 rounded-xl px-2.5 py-1 flex items-center gap-1.5 shadow-lg">
                {stats.nearbyVehicleSeatUI.seats.map((seat) => (
                  <button
                    key={seat.seatIndex}
                    type="button"
                    disabled={seat.occupied && !seat.occupiedByLocal}
                    onClick={() => {
                      if (!seat.occupiedByLocal && !seat.occupied) {
                        onSelectVehicleSeat?.(seat.seatIndex);
                      }
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border transition-colors ${
                      seat.occupiedByLocal
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : seat.occupied
                        ? 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400 cursor-pointer'
                    }`}
                  >
                    {seat.label}{seat.occupiedByLocal ? ' ★' : ''}
                  </button>
                ))}
                {onSwitchVehicleSeat && (
                  <button
                    type="button"
                    onClick={onSwitchVehicleSeat}
                    className="px-2 py-0.5 rounded bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/50 text-[10px] font-bold text-sky-200 cursor-pointer"
                  >
                    Switch [G]
                  </button>
                )}
              </div>
            )}

            {stats.nearDoorPrompt && !stats.inVehicle && !stats.activeInteractable && (
              <div className="bg-black/95 border border-emerald-500/90 text-emerald-300 px-5 py-2 rounded-xl text-xs font-bold tracking-wide shadow-2xl flex items-center gap-2.5 pointer-events-auto">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                <span>{stats.nearDoorPrompt}</span>
              </div>
            )}

            {stats.nearInteractable && !stats.inVehicle && !stats.activeInteractable && (
              <button
                type="button"
                disabled={stats.nearInteractable.isFull}
                onClick={onWorldInteract}
                className={`pointer-events-auto px-5 py-2 rounded-xl text-xs font-bold tracking-wide shadow-2xl flex items-center gap-2 border transition-colors ${
                  stats.nearInteractable.isFull
                    ? 'bg-slate-950/90 border-slate-700 text-slate-400 cursor-not-allowed'
                    : 'bg-black/95 border-amber-400/85 text-amber-200 hover:bg-amber-950/70 cursor-pointer'
                }`}
              >
                {stats.nearInteractable.kind === 'bed' ? (
                  <BedDouble className="w-4 h-4 text-amber-400" />
                ) : (
                  <Armchair className="w-4 h-4 text-amber-400" />
                )}
                <span>{stats.nearInteractable.prompt}</span>
              </button>
            )}

            {stats.activeInteractable && !stats.inVehicle && (
              <button
                type="button"
                onClick={onWorldInteract}
                className="pointer-events-auto bg-amber-500/95 hover:bg-amber-400 text-slate-950 border border-amber-200 px-5 py-2 rounded-xl text-xs font-black tracking-wider uppercase shadow-2xl flex items-center gap-2 cursor-pointer"
              >
                <span>
                  [E / SPACE] {stats.activeInteractable.kind === 'bed' ? 'WAKE UP' : 'STAND UP'}
                </span>
              </button>
            )}

            {stats.inVehicle ? (
              <div className="bg-black/85 border border-slate-800/80 px-4 py-1.5 rounded-full text-[11px] font-medium text-slate-300 shadow-xl flex flex-wrap items-center justify-center gap-3">
                <span
                  className={`flex items-center gap-1 font-bold ${
                    stats.vehicleType === 'helicopter'
                      ? 'text-amber-400'
                      : stats.vehicleType === 'boat'
                      ? 'text-cyan-400'
                      : stats.vehicleType === 'bike'
                      ? 'text-emerald-400'
                      : stats.vehicleType === 'atv'
                      ? 'text-orange-400'
                      : 'text-blue-400'
                  }`}
                >
                  {stats.vehicleType === 'helicopter' ? (
                    <Plane className="w-3.5 h-3.5" />
                  ) : stats.vehicleType === 'boat' ? (
                    <Anchor className="w-3.5 h-3.5" />
                  ) : (
                    <Car className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {stats.vehicleSeatRole === 'passenger'
                      ? `PASSENGER · ${stats.vehicleName ?? 'VEHICLE'}`
                      : stats.vehicleType === 'helicopter'
                      ? 'KAMOV KA-60'
                      : stats.vehicleType === 'boat'
                      ? 'SUPERYACHT'
                      : stats.vehicleType === 'bike'
                      ? bikeShortLabel
                      : stats.vehicleType === 'atv'
                      ? 'RAPTOR 700R ATV'
                      : '2025 BMW M5'}
                  </span>
                </span>

                {stats.vehicleSeatRole === 'passenger' ? (
                  <>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">G</kbd> Switch Seat</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">V</kbd> Cam</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Exit</span>
                  </>
                ) : stats.vehicleType === 'helicopter' ? (
                  <>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Up</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> Down</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">WASD</kbd> Fly</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">Q/E</kbd> Yaw</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">G</kbd> Seat</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Exit</span>
                  </>
                ) : (
                  <>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">W/S</kbd> {stats.vehicleType === 'boat' ? 'Throttle / Rev' : 'Drive / Rev'}</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">A/D</kbd> Steer</span>
                    {stats.vehicleType !== 'boat' && (
                      <>
                        <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> {stats.vehicleType === 'bike' ? 'Wheelie / 360°' : stats.vehicleType === 'atv' ? 'Turbo / 360°' : 'M-Boost / 360°'}</span>
                        <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Drift</span>
                      </>
                    )}
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">G</kbd> Seat</span>
                    <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Exit</span>
                  </>
                )}
              </div>
            ) : stats.isSwimming ? (
              <div className="bg-black/85 border border-cyan-500/40 px-4 py-1.5 rounded-full text-[11px] font-medium text-slate-200 shadow-xl flex flex-wrap items-center justify-center gap-3">
                <span className="flex items-center gap-1 font-bold text-cyan-400">
                  <Waves className="w-3.5 h-3.5" />
                  <span>{stats.isUnderwater ? 'DIVING' : 'SWIMMING'}</span>
                </span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">WASD</kbd> Swim</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> Fast</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">C / Q</kbd> Dive</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Surface</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Board</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">U</kbd> Hero</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">V</kbd> Cam</span>
              </div>
            ) : (
              <div className="bg-black/80 border border-slate-800/80 px-4 py-1.5 rounded-full text-[11px] font-medium text-slate-300 shadow-xl flex flex-wrap items-center justify-center gap-3">
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">WASD</kbd> Move</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> Sprint</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Jump</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">E</kbd> Interact</span>
                <span className="flex items-center gap-1">
                  <Swords className="w-3 h-3 text-amber-400" />
                  <kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">J/K</kbd> Action/Guard
                </span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F/G</kbd> Vehicle/Seat</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">U</kbd> Hero</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">M</kbd> Map</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Player Inactive / Game Over Overlay — Manual Respawn Only (Never Auto-Respawns!) */}
      {isPlayerInactive && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Player Inactive"
          data-touch-control="true"
          className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center bg-slate-950/78 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-slate-950 border border-rose-500/50 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center">
              <Heart className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-black tracking-wider uppercase text-white">
                Out of Action
              </h2>
              <p className="text-xs text-slate-300">
                Your health reached 0. Press Respawn whenever you are ready to re-enter VGrand at full health.
              </p>
            </div>
            <button
              type="button"
              onClick={onRespawnPlayer}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-black text-sm tracking-widest uppercase flex items-center justify-center gap-2 shadow-xl transition-all cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>RESPAWN</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
