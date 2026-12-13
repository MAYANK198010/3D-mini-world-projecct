/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Gauge, Monitor, Smartphone, Volume2, VolumeX, Activity } from 'lucide-react';
import { ControlMode, FpsCap, GraphicsQuality, GraphicsSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GraphicsSettings;
  onChangeSettings: (next: GraphicsSettings) => void;
  controlMode: ControlMode;
  onChangeControlMode: (mode: ControlMode) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  showDiagnostics?: boolean;
  onToggleDiagnostics?: () => void;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string; desc: string }> = [
  { id: 'auto', label: 'Auto', desc: 'Adaptive frame-time budget' },
  { id: 'ultra_low', label: 'Ultra Low', desc: 'Budget phones / old GPUs' },
  { id: 'low', label: 'Low', desc: 'Smooth integrated graphics' },
  { id: 'medium', label: 'Medium', desc: 'Balanced visuals & shadows' },
  { id: 'high', label: 'High', desc: 'Full detail & draw distance' },
  { id: 'ultra', label: 'Ultra', desc: 'Max view distance & shadows' },
];

const FPS_CAP_OPTIONS: Array<{ value: FpsCap; label: string }> = [
  { value: 30, label: '30 FPS' },
  { value: 45, label: '45 FPS' },
  { value: 60, label: '60 FPS' },
  { value: 0, label: 'Uncapped' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onChangeSettings,
  controlMode,
  onChangeControlMode,
  isMuted,
  onToggleMute,
  showDiagnostics = false,
  onToggleDiagnostics,
}) => {
  if (!isOpen) return null;

  const update = (patch: Partial<GraphicsSettings>) => {
    onChangeSettings({ ...settings, ...patch });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Game Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 pointer-events-auto"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-950 border border-slate-700/90 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-5 h-5 text-sky-400" />
            <h2 className="text-base font-black tracking-wider uppercase">Settings & Performance</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Graphics Quality Preset */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-slate-300">Graphics Profile</span>
              <span className="text-[11px] text-slate-400">
                {QUALITY_OPTIONS.find((o) => o.id === settings.quality)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ quality: opt.id })}
                  className={`py-2 px-1.5 rounded-lg font-bold transition-colors cursor-pointer border ${
                    settings.quality === opt.id
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* FPS Cap */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-slate-300">Frame Rate Limit</span>
              <span className="text-[11px] text-slate-400">Physics always runs at fixed 30 Hz</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {FPS_CAP_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => update({ fpsCap: opt.value })}
                  className={`py-2 rounded-lg font-bold transition-colors cursor-pointer border ${
                    settings.fpsCap === opt.value
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Resolution Scale */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-slate-300">Resolution Scale</span>
              <span className="font-mono text-sky-300">{Math.round(settings.resolutionScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={settings.resolutionScale}
              onChange={(e) => update({ resolutionScale: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* View Distance */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-slate-300">View & Streaming Distance</span>
              <span className="font-mono text-sky-300">{settings.viewDistance}m</span>
            </div>
            <input
              type="range"
              min={240}
              max={900}
              step={40}
              value={settings.viewDistance}
              onChange={(e) => update({ viewDistance: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Toggles: Shadows & Performance Overlay */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => update({ shadowsEnabled: !settings.shadowsEnabled })}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                settings.shadowsEnabled
                  ? 'bg-slate-900 border-sky-500/60 text-white'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400'
              }`}
            >
              <span className="font-bold">Dynamic Shadows</span>
              <span className="font-mono text-[11px]">{settings.shadowsEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => update({ showPerfOverlay: !settings.showPerfOverlay })}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                settings.showPerfOverlay
                  ? 'bg-slate-900 border-emerald-500/60 text-white'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400'
              }`}
            >
              <span className="font-bold flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <span>Perf Overlay</span>
              </span>
              <span className="font-mono text-[11px]">{settings.showPerfOverlay ? 'ON' : 'OFF'}</span>
            </button>

            {onToggleDiagnostics && (
              <button
                type="button"
                onClick={onToggleDiagnostics}
                className={`sm:col-span-2 flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                  showDiagnostics
                    ? 'bg-slate-900 border-sky-500/60 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400'
                }`}
              >
                <span className="font-bold flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-sky-400" />
                  <span>Dev Multiplayer Diagnostics [F9]</span>
                </span>
                <span className="font-mono text-[11px]">{showDiagnostics ? 'ON' : 'OFF'}</span>
              </button>
            )}
          </div>

          {/* Controls & Audio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => onChangeControlMode('pc')}
                className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  controlMode === 'pc' ? 'bg-white text-slate-950' : 'text-slate-400'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>PC</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeControlMode('mobile')}
                className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                  controlMode === 'mobile' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-600 cursor-pointer"
            >
              <span className="font-bold flex items-center gap-1.5">
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
                <span>Game Audio</span>
              </span>
              <span className="font-mono text-[11px]">{isMuted ? 'MUTED' : 'ACTIVE'}</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
