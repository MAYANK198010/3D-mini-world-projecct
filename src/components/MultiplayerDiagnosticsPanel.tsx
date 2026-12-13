/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Activity, ChevronDown, ChevronUp, X } from 'lucide-react';
import { MultiplayerDiagnosticsSnapshot } from '../types';

interface MultiplayerDiagnosticsPanelProps {
  snapshot: MultiplayerDiagnosticsSnapshot;
  onClose: () => void;
}

/**
 * Developer-only collapsible Multiplayer & Vehicle Sync Diagnostics overlay.
 * Disabled by default in production; toggled via F9 or Settings.
 */
export const MultiplayerDiagnosticsPanel: React.FC<MultiplayerDiagnosticsPanelProps> = ({
  snapshot,
  onClose,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      data-touch-control="true"
      className="fixed top-20 left-3 z-50 pointer-events-auto w-[290px] max-w-[92vw] rounded-xl bg-slate-950/92 border border-sky-500/45 text-slate-100 shadow-2xl font-mono text-[11px] select-text"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/90">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-bold text-[10px] tracking-wider uppercase text-sky-300">
            MP Sync Diagnostics
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
              snapshot.simulationMode === 'ONLINE'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-slate-800 text-slate-300 border border-slate-700'
            }`}
          >
            {snapshot.simulationMode}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand Diagnostics' : 'Collapse Diagnostics'}
            className="w-6 h-6 rounded bg-slate-900 hover:bg-slate-800 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Diagnostics"
            className="w-6 h-6 rounded bg-slate-900 hover:bg-rose-900/60 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 space-y-1.5 text-[10px] leading-tight">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">FPS</span>
              <span className={snapshot.fps < 30 ? 'text-rose-400 font-bold' : 'text-emerald-300 font-bold'}>
                {snapshot.fps} ({snapshot.frameTimeMs.toFixed(1)}ms)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Ping / Jit</span>
              <span className="text-sky-300">
                {Math.round(snapshot.pingMs)} / {Math.round(snapshot.jitterMs)}ms
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">TX / RX</span>
              <span className="text-slate-200">
                {snapshot.txKbps.toFixed(1)} / {snapshot.rxKbps.toFixed(1)} KB/s
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Players</span>
              <span className="text-slate-200">{snapshot.connectedPlayers}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Active Veh</span>
              <span className="text-slate-200">{snapshot.activeVehicles}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Phys Bodies</span>
              <span className="text-slate-200">{snapshot.activePhysicsBodies}</span>
            </div>
          </div>

          <div className="border-t border-slate-800/80 pt-1.5 space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Local Vehicle</span>
              <span className="text-amber-300 truncate max-w-[165px]">
                {snapshot.localVehicleId ?? 'On Foot'} ({snapshot.localSeatRole})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Vehicle Owner</span>
              <span className="text-slate-200 truncate max-w-[165px]">
                {snapshot.localVehicleOwner ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Interp Buffer / Delay</span>
              <span className="text-sky-300">
                {snapshot.avgBufferOccupancy} smp · {snapshot.interpolationDelayMs}ms
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Pred Err / Dropped</span>
              <span className="text-slate-200">
                {snapshot.predictionErrorM.toFixed(2)}m · {snapshot.droppedSnapshots}d / {snapshot.staleSnapshots}s
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Dup Warnings / NPC Off</span>
              <span className={snapshot.duplicateEntityWarnings > 0 ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                {snapshot.duplicateEntityWarnings} · {snapshot.inactiveNpcCount}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
