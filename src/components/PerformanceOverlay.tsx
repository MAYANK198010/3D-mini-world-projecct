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

function getConnectionQuality(pingMs: number, jitterMs: number, status: string): { label: string; color: string } {
  if (status !== 'connected') {
    return { label: status.toUpperCase(), color: 'text-rose-400' };
  }
  if (pingMs <= 80 && jitterMs <= 18) return { label: 'EXCELLENT', color: 'text-emerald-400' };
  if (pingMs <= 150 && jitterMs <= 35) return { label: 'GOOD', color: 'text-sky-400' };
  if (pingMs <= 250 && jitterMs <= 65) return { label: 'FAIR', color: 'text-amber-400' };
  return { label: 'POOR', color: 'text-rose-400' };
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

  const quality = getConnectionQuality(snapshot.pingMs, snapshot.jitterMs, snapshot.connectionStatus);

  return (
    <div
      aria-label="Performance Telemetry"
      className="fixed bottom-3 left-3 z-40 pointer-events-none select-none bg-slate-950/90 border border-slate-700/80 rounded-lg px-2.5 py-2 text-[10px] font-mono text-slate-200 shadow-xl backdrop-blur-xs min-w-[255px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1 mb-1">
        <span className="font-black tracking-wider text-sky-400">
          {snapshot.fps} FPS{' '}
          <span className="text-slate-400 font-normal">
            (1% {snapshot.onePercentLowFps} · {snapshot.frameTimeMs}ms / p95 {snapshot.p95FrameTimeMs}ms)
          </span>
        </span>
        <span className={`uppercase font-bold ${bottleneckColor}`}>{snapshot.bottleneck}</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-300">
        <span>
          CPU/SIM: <strong className="text-white">{snapshot.cpuTimeMs}/{snapshot.simTimeMs}ms</strong>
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
          REM/HITCH: <strong className="text-white">{snapshot.remoteUpdateMs}ms / {snapshot.longFrameCount}</strong>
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
        <div className="border-t border-slate-800 mt-1.5 pt-1 space-y-0.5 text-slate-300">
          <div className="flex items-center justify-between">
            <span>
              LINK: <strong className={quality.color}>{quality.label}</strong>
            </span>
            <span>
              PEERS: <strong className="text-white">{snapshot.remotePlayers}</strong>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
            <span>
              PING: <strong className="text-emerald-300">{snapshot.pingMs}ms</strong> (±{snapshot.jitterMs})
            </span>
            <span>
              SIM/PATCH: <strong className="text-sky-300">{snapshot.serverTickHz}/{snapshot.serverPatchHz} Hz</strong>
            </span>
            <span>
              SNAP/INTERP: <strong className="text-white">{snapshot.snapshotAgeMs}/{snapshot.interpDelayMs}ms</strong>
            </span>
            <span>
              ACK/CORR: <strong className="text-white">{snapshot.ackDelayMs}ms / {snapshot.correctionCount}</strong>
            </span>
            <span>
              BW: <strong className="text-white">↓{snapshot.rxKbps} ↑{snapshot.txKbps} KB/s</strong>
            </span>
            <span>
              WS BUF/REC: <strong className="text-white">{snapshot.wsBufferedBytes}B / {snapshot.reconnectCount}</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
