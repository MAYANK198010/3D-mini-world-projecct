/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { Play, Monitor, Smartphone, User, Users, Zap, SlidersHorizontal } from 'lucide-react';
import { InstallGameButton } from './InstallGameButton';
import { gameAudio } from '../audio/soundEngine';
import { ControlMode, CharacterSkinId } from '../types';
import { CHARACTER_ROSTER } from '../game/characterAssets';

interface GTATitleScreenProps {
  onStartGame: () => void;
  onOpenMultiplayer: (tab?: 'browse' | 'create' | 'join') => void;
  onQuickJoinMultiplayer: () => void;
  onOpenSettings: () => void;
  controlMode: ControlMode;
  detectedPlatform: ControlMode;
  onChangeControlMode: (mode: ControlMode) => void;
  activeCharacter: CharacterSkinId;
  onSelectCharacter: (skin: CharacterSkinId) => void;
}

export const GTATitleScreen: React.FC<GTATitleScreenProps> = ({
  onStartGame,
  onOpenMultiplayer,
  onQuickJoinMultiplayer,
  onOpenSettings,
  controlMode,
  detectedPlatform,
  onChangeControlMode,
  activeCharacter,
  onSelectCharacter,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('button, input, a, textarea, select'))) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        gameAudio.playMissionSuccess();
        onStartGame();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onStartGame]);

  const isMobile = controlMode === 'mobile';

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-8 lg:p-10 bg-gradient-to-t from-black/92 via-black/45 to-black/75 text-slate-100 select-none pointer-events-auto overflow-y-auto"
      style={{
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Top Header: Brand Lockup & PC / Mobile Detection Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-3xl sm:text-4xl font-black italic tracking-tighter text-amber-400 font-serif drop-shadow-[0_4px_12px_rgba(245,158,11,0.5)]">
            V
          </span>
          <div className="flex flex-col">
            <span className="text-xs font-black tracking-[0.28em] uppercase text-white drop-shadow">
              GRAND SUB-CONTINENT
            </span>
            <span className="text-[10px] font-bold tracking-[0.18em] text-emerald-400 uppercase">
              OPEN WORLD 3D · ONLINE &amp; OFFLINE
            </span>
          </div>
        </div>

        {/* Auto-Detected Platform Check, Settings & Segmented Control Switcher */}
        <div className="flex items-center gap-2.5">
          <span className="hidden md:inline text-xs text-slate-400">
            Detected: <strong className="text-slate-200">{detectedPlatform === 'mobile' ? 'Mobile Touch' : 'PC'}</strong>
          </span>

          <div
            role="group"
            aria-label="Select Control Profile"
            className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-slate-700/80 shadow-lg"
          >
            <button
              type="button"
              onClick={() => onChangeControlMode('pc')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                !isMobile
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>PC Controls</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeControlMode('mobile')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isMobile
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile Touch</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-200 flex items-center gap-1.5 shadow-lg transition-colors cursor-pointer"
            title="Graphics, FPS Cap & Performance Settings"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Center Cinematic Lockup */}
      <div className="max-w-xl space-y-2.5 sm:space-y-4 my-auto py-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">
          3D City · Mount Chiliad · Coastal Ocean · 116 km Grand Circuit
        </div>

        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase leading-none drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)]">
          Explore The{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400">
            Open World
          </span>
        </h1>

        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md drop-shadow">
          Ride the Yamaha Raptor 700R ATV, BMW M5, and Ninja S2R across the 116 km circuit, explore the Wano Coastal Dojo, or pilot the Kamov Ka-60 helicopter and superyacht — solo offline or live online.
        </p>

        {/* Playable 3D Hero Character Selector */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
            <User className="w-3 h-3 text-amber-400" />
            <span>Select Hero</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">
              {CHARACTER_ROSTER.find((c) => c.id === activeCharacter)?.role}
            </span>
          </div>
          <div
            role="group"
            aria-label="Select Playable Character"
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-700/80 shadow-xl"
          >
            {CHARACTER_ROSTER.map((char) => {
              const selected = activeCharacter === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => onSelectCharacter(char.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selected
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: char.accentColor }}
                  />
                  <span>{char.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Play Actions: Single Player + Online Multiplayer + Quick Join */}
        <div className="pt-1 flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              gameAudio.playMissionSuccess();
              onStartGame();
            }}
            className="px-6 py-3 sm:px-7 sm:py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-xs sm:text-sm tracking-widest uppercase flex items-center gap-2 shadow-2xl transition-all transform hover:scale-[1.03] active:scale-95 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>SINGLE PLAYER</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMultiplayer('browse')}
            className="px-5 py-3 sm:px-6 sm:py-3.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-black text-xs sm:text-sm tracking-widest uppercase flex items-center gap-2 shadow-2xl transition-all transform hover:scale-[1.03] active:scale-95 cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>ONLINE MULTIPLAYER</span>
          </button>

          <button
            type="button"
            onClick={onQuickJoinMultiplayer}
            className="px-4 py-3 sm:py-3.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-amber-400/50 text-amber-300 font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl transition-colors cursor-pointer"
            title="Join or create a public open-world room immediately"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Quick Join</span>
          </button>

          <InstallGameButton />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={() => onOpenMultiplayer('create')}
            className="underline decoration-slate-600 hover:text-white cursor-pointer"
          >
            Create Room
          </button>
          <span>·</span>
          <button
            type="button"
            onClick={() => onOpenMultiplayer('join')}
            className="underline decoration-slate-600 hover:text-white cursor-pointer"
          >
            Join by Code
          </button>
          {!isMobile ? (
            <>
              <span>·</span>
              <span className="font-mono">
                Press <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-white font-bold">ENTER</kbd> for Solo
              </span>
            </>
          ) : (
            <>
              <span>·</span>
              <span className="text-emerald-300/90 font-medium">
                Touch controls ready (Portrait &amp; Landscape)
              </span>
            </>
          )}
        </div>
      </div>

      {/* Bottom Adaptive Control Summary Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-400 border-t border-slate-800/80 pt-3">
        {!isMobile ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span><strong className="text-slate-200">WASD</strong> Move / Drive</span>
            <span><strong className="text-slate-200">MOUSE</strong> Look</span>
            <span><strong className="text-slate-200">SHIFT</strong> Sprint / M-Boost</span>
            <span><strong className="text-slate-200">SPACE</strong> Jump / Drift</span>
            <span><strong className="text-slate-200">F</strong> Vehicle</span>
            <span><strong className="text-slate-200">E</strong> Door</span>
            <span><strong className="text-slate-200">M</strong> World Map</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-x-5">
            <span><strong className="text-slate-200">Left</strong> Stick / Steer</span>
            <span><strong className="text-slate-200">Right</strong> Gas, Brake &amp; Jump</span>
            <span><strong className="text-slate-200">Swipe</strong> 360° Camera</span>
            <span><strong className="text-slate-200">Radar</strong> GPS &amp; Fast Travel</span>
          </div>
        )}

        <div className="hidden sm:block text-[11px] text-slate-500">
          {isMobile ? 'Mobile Touch Mode' : 'PC Keyboard & Mouse Mode'}
        </div>
      </div>
    </div>
  );
};
