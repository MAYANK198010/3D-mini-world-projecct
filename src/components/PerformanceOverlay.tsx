/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { PerformanceSnapshot } from '../types';

interface PerformanceOverlayProps {
  snapshot: PerformanceSnapshot;
  isMultiplayer: boolean;
}

export const PerformanceOverlay: React.FC<PerformanceOverlayProps> = ({
  snapshot,
  isMultiplayer,
}) => {
  const bottleneckColor =
    snapshot.bottleneck === 'balanced'
      ? 'text-emerald-400'
      : snapshot.bottleneck === 'network'
      ? 'text-amber-400'
      : 'text-rose-400';

  return (
    <div
      aria-label="Performance Telemetry"
      className="fixed bottom-3 left-3 z-40 pointer-events-none select-none bg-slate-950/88 border border-slate-700/80 rounded-lg px-2.5 py-2 text-[10px] font-mono text-slate-200 shadow-xl backdrop-blur-xs min-w-[215px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1 mb-1">
        <span className="font-black tracking-wider text-sky-400">
          {snapshot.fps} FPS{' '}
          <span className="text-slate-400 font-normal">
            ({snapshot.frameTimeMs}ms / p95 {snapshot.p95FrameTimeMs}ms)
          </span>
        </span>
        <span className={`uppercase font-bold ${bottleneckColor}`}>{snapshot.bottleneck}</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-300">
        <span>
          CPU: <strong className="text-white">{snapshot.cpuTimeMs}ms</strong>
        </span>
        <span>
          TIER: <strong className="text-white uppercase">{snapshot.resolvedTier}</strong> ({snapshot.dpr}x)
        </span>
        <span>
          CALLS: <strong className="text-white">{snapshot.drawCalls}</strong>
        </span>
        <span>
          TRIS: <strong className="text-white">{(snapshot.triangles / 1000).toFixed(1)}k</strong>
        </span>
        <span>
          CHUNKS: <strong className="text-white">{snapshot.activeChunks}</strong>
        </span>
        <span>
          GEOM/TEX: <strong className="text-white">{snapshot.geometries}/{snapshot.textures}</strong>
        </span>
        {snapshot.heapUsedMB !== null && (
          <span>
            HEAP: <strong className="text-white">{snapshot.heapUsedMB} MB</strong>
          </span>
        )}
        <span>
          NET DL: <strong className="text-white">{snapshot.downloadedMB} MB</strong>
        </span>
      </div>

      {isMultiplayer && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-300 border-t border-slate-800 mt-1 pt-1">
          <span>
            PING: <strong className="text-emerald-300">{snapshot.pingMs}ms</strong> (±{snapshot.jitterMs})
          </span>
          <span>
            TICK: <strong className="text-sky-300">{snapshot.serverTickHz} Hz</strong>
          </span>
          <span>
            BW: <strong className="text-white">↓{snapshot.rxKbps} ↑{snapshot.txKbps} KB/s</strong>
          </span>
          <span>
            PEERS: <strong className="text-white">{snapshot.remotePlayers}</strong>
          </span>
        </div>
      )}
    </div>
  );
};
