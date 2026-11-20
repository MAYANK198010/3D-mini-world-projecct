/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { Play, Navigation, Compass, Shield } from 'lucide-react';
import { gameAudio } from '../audio/soundEngine';

interface GTATitleScreenProps {
  onStartGame: () => void;
}

export const GTATitleScreen: React.FC<GTATitleScreenProps> = ({ onStartGame }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        gameAudio.playMissionSuccess();
        onStartGame();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onStartGame]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-between p-10 bg-gradient-to-t from-black/90 via-black/40 to-black/70 text-slate-100 select-none pointer-events-auto">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* Bespoke GTA V Style Title Lockup */}
          <div className="flex items-center gap-2">
            <span className="text-4xl font-black italic tracking-tighter text-amber-400 font-serif drop-shadow-[0_4px_12px_rgba(245,158,11,0.5)]">
              V
            </span>
            <div className="flex flex-col">
              <span className="text-xs font-black tracking-[0.3em] uppercase text-white drop-shadow">
                GRAND SUB-CONTINENT
              </span>
              <span className="text-[10px] font-bold tracking-[0.2em] text-emerald-400 uppercase">
                OPEN WORLD 3D MAP &amp; LIVING REALM
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/80 border border-slate-700/80 text-xs text-slate-300">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Universal Design · Accessible Safehouse &amp; Park</span>
        </div>
      </div>

      {/* Center Cinematic Lockup */}
      <div className="max-w-xl space-y-4">
        <div className="inline-block px-3 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold uppercase tracking-widest">
          3D City · Mountain Pass · Coastal Ocean
        </div>

        <h1 className="text-5xl md:text-6xl font-black tracking-tight uppercase leading-none drop-shadow-[0_6px_24px_rgba(0,0,0,0.9)]">
          Explore The <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400">
            Open World
          </span>
        </h1>

        <p className="text-sm text-slate-300 leading-relaxed max-w-md drop-shadow">
          Drive sports cruisers along coastal highways, climb the high mountain overlook, or relax at the fully accessible luxury safehouse estate and sensory park.
        </p>

        {/* Primary Start CTA Button */}
        <div className="pt-2 flex items-center gap-4">
          <button
            onClick={() => {
              gameAudio.playMissionSuccess();
              onStartGame();
            }}
            className="px-8 py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-sm tracking-widest uppercase flex items-center gap-2.5 shadow-2xl transition-all transform hover:scale-105 active:scale-95"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>START GAME</span>
          </button>

          <span className="text-xs text-slate-400 font-mono">
            Press <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white font-bold">ENTER</kbd> or <kbd className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-white font-bold">SPACE</kbd>
          </span>
        </div>
      </div>

      {/* Bottom Flat Control Hint Line */}
      <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800/80 pt-4">
        <div className="flex items-center gap-6">
          <span><strong className="text-slate-200">WASD</strong> Move / Drive</span>
          <span><strong className="text-slate-200">SHIFT</strong> Sprint</span>
          <span><strong className="text-slate-200">SPACE</strong> Jump / Drift</span>
          <span><strong className="text-slate-200">E</strong> Open/Close Door</span>
          <span><strong className="text-slate-200">F</strong> Enter Car / Rover</span>
          <span><strong className="text-slate-200">M</strong> GPS Radar Map</span>
        </div>

        <div className="text-[11px] text-slate-500 font-mono">
          GTA 5 Open World Inspired Engine
        </div>
      </div>
    </div>
  );
};
