/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { PlayerStats } from '../types';
import { Star, Radio, Car, Volume2, VolumeX, ShieldAlert, Anchor, Plane } from 'lucide-react';
import { gameAudio } from '../audio/soundEngine';

interface GTAHudProps {
  stats: PlayerStats;
  isMuted: boolean;
  onToggleMute: () => void;
  onToggleWantedLevel: () => void;
  onOpenPauseMap: () => void;
}

export const GTAHud: React.FC<GTAHudProps> = ({
  stats,
  isMuted,
  onToggleMute,
  onToggleWantedLevel,
  onOpenPauseMap
}) => {
  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-4 select-none">
      {/* Top Header Row */}
      <div className="flex items-start justify-between w-full">
        {/* Top-Left Active Mission Banner */}
        <div className="pointer-events-auto bg-black/80 border-l-4 border-amber-500 text-white px-4 py-2 rounded-r-lg shadow-2xl max-w-sm">
          <div className="text-[10px] font-black uppercase tracking-widest text-amber-400">
            Current Objective
          </div>
          <div className="text-xs font-bold text-slate-100 mt-0.5">
            {stats.vehicleType === 'helicopter'
              ? 'Helicopter: Ascend with [SPACE], descend with [SHIFT], pitch with [W/S], bank with [A/D], yaw with [Q/E]'
              : stats.vehicleType === 'boat'
              ? 'Superyacht: Cruise deep water, observe waves and fish; be careful of shallow beaches!'
              : stats.zoneName.includes(' - ')
              ? `${stats.zoneName}: Inspect infrastructure gear, climb stairs, or tour the 2nd-floor suite`
              : stats.zoneName.includes('Safehouse')
              ? 'Safehouse Estate: Helicopter parked on cliffside helipad; M5 & Ninja outside on motor court; yacht in slip'
              : stats.inVehicle
              ? 'Cruise downtown to any infrastructure center (Bank, Grid Substation, Transit, Biotech, Telecom)'
              : 'Explore city buildings [E] or head to Helipad / Marina to take flight or pilot the yacht [F]'}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            Press <kbd className="px-1 py-0.2 bg-slate-800 rounded text-slate-200">M</kbd> for GPS Map & Teleport
          </div>
        </div>

        {/* Top-Right GTA 5 Cash, Clock & Wanted Level Stars */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          {/* Time & Cash Readout */}
          <div className="flex items-center gap-3">
            <div className="bg-black/75 px-2.5 py-1 rounded border border-slate-800 text-amber-400 font-mono font-bold text-xs shadow tracking-wider">
              {stats.clockTime ?? '12:00'}
            </div>
            <div className="flex items-baseline gap-1 text-right">
              <span className="text-emerald-500 font-bold text-sm">$</span>
              <span className="text-white font-mono font-black text-2xl tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
                {stats.cash.toLocaleString()}
              </span>
            </div>
          </div>

          {/* 5-Star Wanted Level */}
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
                    isFilled
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-slate-600'
                  }`}
                />
              );
            })}
          </div>

          {/* Quick Sound Mute & Map Icon */}
          <div className="flex items-center gap-1.5 mt-1">
            <button
              onClick={onToggleMute}
              className="p-1.5 rounded bg-black/70 border border-slate-800 text-slate-300 hover:text-white transition-colors"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
            <button
              onClick={onOpenPauseMap}
              className="px-2.5 py-1 rounded bg-black/70 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white transition-colors"
            >
              WORLD MAP [M]
            </button>
          </div>
        </div>
      </div>

      {/* Vehicle Cockpit Instrument Cluster (Bottom Right) */}
      {stats.inVehicle && (
        <div className="fixed bottom-6 right-6 pointer-events-none z-30 flex flex-col items-end gap-1.5">
          {/* Drift Indicator Badge */}
          {stats.isDrifting && (
            <div className="bg-amber-500 text-slate-950 font-black text-[11px] px-3 py-0.5 rounded tracking-widest uppercase shadow-[0_0_15px_#f59e0b] animate-pulse">
              POWER SLIDE DRIFT
            </div>
          )}

          {/* Boat Run Aground / Beached Warning Alert */}
          {stats.isBoatGrounded && (
            <div className="bg-rose-600 text-white font-black text-[11px] px-3.5 py-1 rounded-lg tracking-wider uppercase shadow-[0_0_20px_#e11d48] animate-bounce flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span>BEACHED! ENGAGE REVERSE [S] TO RETURN TO WATER</span>
            </div>
          )}

          {/* Boat Territorial Abyss Warning Alert */}
          {stats.isBoatInAbyss && (
            <div className="bg-amber-600 text-white font-bold text-[10px] px-3 py-0.5 rounded-lg tracking-wider uppercase shadow-[0_0_15px_#d97706] flex items-center gap-1.5">
              <span>OCEAN ABYSS BOUNDARY — AUTOTURN ACTIVE</span>
            </div>
          )}

          {/* Telemetry Dashboard */}
          <div className="bg-black/85 border border-slate-800/90 rounded-xl p-3 shadow-2xl flex flex-col items-end gap-2 min-w-[210px] backdrop-blur-md">
            <div className="flex items-baseline justify-between w-full">
              <span className={`text-[10px] font-black uppercase tracking-widest ${
                stats.vehicleType === 'helicopter'
                  ? 'text-amber-400 drop-shadow-[0_0_8px_#f59e0b]'
                  : stats.vehicleType === 'boat'
                  ? 'text-cyan-400 drop-shadow-[0_0_8px_#22d3ee]'
                  : stats.vehicleType === 'bike'
                  ? 'text-emerald-400 drop-shadow-[0_0_8px_#22c55e]'
                  : stats.vehicleType === 'rover'
                  ? 'text-cyan-400'
                  : 'text-blue-400 drop-shadow-[0_0_8px_#3b82f6]'
              }`}>
                {stats.vehicleType === 'helicopter'
                  ? 'BUCKINGHAM SWIFT HELO'
                  : stats.vehicleType === 'boat'
                  ? 'SOVEREIGN 50 SUPERYACHT'
                  : stats.vehicleType === 'bike'
                  ? 'NINJA S2R SUPERBIKE'
                  : stats.vehicleType === 'rover'
                  ? 'ROVER ELEC DUAL'
                  : 'BMW M5 TWIN-TURBO'}
              </span>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400 font-bold">STATE</span>
                <span className={`font-black text-sm px-1.5 py-0.2 rounded border ${
                  stats.vehicleType === 'helicopter'
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                    : stats.vehicleType === 'boat'
                    ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40'
                    : stats.vehicleType === 'bike'
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                    : 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                }`}>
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

            {/* Helicopter Altimeter & Vertical Climb Speed readout */}
            {stats.vehicleType === 'helicopter' && (
              <div className="w-full flex items-center justify-between text-[10px] font-mono border-t border-slate-800/80 pt-1 text-slate-300">
                <span>ALT: <strong className="text-amber-400">{stats.altitudeMeters ?? 0}m</strong></span>
                <span>VS: <strong className={(stats.verticalSpeedMps ?? 0) > 0.5 ? 'text-emerald-400' : (stats.verticalSpeedMps ?? 0) < -0.5 ? 'text-rose-400' : 'text-slate-400'}>{(stats.verticalSpeedMps ?? 0) > 0 ? `+${stats.verticalSpeedMps}` : stats.verticalSpeedMps ?? 0} m/s</strong></span>
              </div>
            )}

            {/* RPM / Rotor Speed Tachometer Bar */}
            <div className="w-full flex flex-col gap-0.5">
              <div className="flex justify-between text-[9px] font-mono text-slate-400">
                <span>0</span>
                <span>{stats.vehicleType === 'helicopter' ? 'ROTOR RPM' : 'RPM x1000'}</span>
                <span className="text-rose-400 font-bold">
                  {stats.vehicleType === 'helicopter' ? '450' : stats.vehicleType === 'boat' ? '3.5' : stats.vehicleType === 'bike' ? '14.0' : '7.2'}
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
                          : ((stats.rpm ?? (stats.vehicleType === 'boat' ? 700 : stats.vehicleType === 'bike' ? 1200 : 1000)) /
                            (stats.vehicleType === 'boat' ? 3500 : stats.vehicleType === 'bike' ? 14000 : 7200)) *
                            100
                      )
                    )}%`
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Center / Controls Reminder HUD & Door Prompt */}
      <div className="self-center flex flex-col items-center gap-1.5">
        {/* Interactive Door Prompt Banner */}
        {stats.nearDoorPrompt && !stats.inVehicle && (
          <div className="bg-black/95 border border-emerald-500/90 text-emerald-300 px-5 py-2 rounded-xl text-xs font-bold tracking-wide shadow-2xl flex items-center gap-2.5 pointer-events-auto">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span>{stats.nearDoorPrompt}</span>
          </div>
        )}

        {stats.inVehicle ? (
          <div className="bg-black/85 border border-slate-800/80 px-4 py-1.5 rounded-full text-[11px] font-medium text-slate-300 shadow-xl flex items-center gap-3">
            <span className={`flex items-center gap-1 font-bold ${
              stats.vehicleType === 'helicopter'
                ? 'text-amber-400'
                : stats.vehicleType === 'boat'
                ? 'text-cyan-400'
                : stats.vehicleType === 'bike'
                ? 'text-emerald-400'
                : 'text-blue-400'
            }`}>
              {stats.vehicleType === 'helicopter' ? <Plane className="w-3.5 h-3.5" /> : stats.vehicleType === 'boat' ? <Anchor className="w-3.5 h-3.5" /> : <Car className="w-3.5 h-3.5" />}
              <span>
                {stats.vehicleType === 'helicopter'
                  ? 'FLYING HELICOPTER'
                  : stats.vehicleType === 'boat'
                  ? 'PILOTING SUPERYACHT'
                  : stats.vehicleType === 'bike'
                  ? 'RIDING NINJA'
                  : 'DRIVING M5'}
              </span>
            </span>

            {stats.vehicleType === 'helicopter' ? (
              <>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Ascend</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> Descend</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">W/S</kbd> Pitch</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">A/D</kbd> Bank</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">Q/E</kbd> Rudder</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Land & Exit</span>
              </>
            ) : (
              <>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">W/S</kbd> {stats.vehicleType === 'boat' ? 'Twin Propellers / Reverse' : 'Throttle / Brake'}</span>
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">A/D</kbd> {stats.vehicleType === 'boat' ? 'Rudder Turning' : 'Steer & Lean'}</span>
                {stats.vehicleType !== 'boat' && (
                  <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">{stats.vehicleType === 'bike' ? 'SHIFT' : 'SPACE'}</kbd> {stats.vehicleType === 'bike' ? 'Wheelie Boost' : 'Power Slide'}</span>
                )}
                <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> {stats.vehicleType === 'boat' ? 'Disembark Pier' : 'Dismount'}</span>
              </>
            )}
          </div>
        ) : (
          <div className="bg-black/80 border border-slate-800/80 px-4 py-1.5 rounded-full text-[11px] font-medium text-slate-300 shadow-xl flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">WASD</kbd> Run / Swim</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SHIFT</kbd> Sprint</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">SPACE</kbd> Jump</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">E</kbd> Enter Door</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">F</kbd> Drive M5 / Ride Bike / Fly Chopper / Pilot Yacht</span>
            <span><kbd className="px-1.5 py-0.5 bg-slate-800 rounded font-mono text-white">M</kbd> GPS Map</span>
          </div>
        )}
      </div>
    </div>
  );
};
