/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import { MapBlip, PlayerStats, ControlMode } from '../types';

export interface RadarRemotePlayer {
  sessionId: string;
  name: string;
  x: number;
  z: number;
  isHost: boolean;
}

interface GTAMinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  stats: PlayerStats;
  blips: MapBlip[];
  remotePlayers?: RadarRemotePlayer[];
  customWaypoint: { x: number; z: number } | null;
  onOpenPauseMap: () => void;
  controlMode: ControlMode;
  isPortrait?: boolean;
}

export const GTAMinimap: React.FC<GTAMinimapProps> = ({
  playerX,
  playerZ,
  playerHeading,
  stats,
  blips,
  remotePlayers = [],
  customWaypoint,
  onOpenPauseMap,
  controlMode,
  isPortrait = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 180;
    const center = size / 2;
    const radius = 78;
    const zoom = 0.85; // World units to pixels scale

    ctx.clearRect(0, 0, size, size);

    // 1. Radar Circular Mask & Dark Tint Base
    ctx.save();
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#0b131e';
    ctx.fillRect(0, 0, size, size);

    // 2. Rotate Radar World with Player Heading (Player always points UP like GTA 5)
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(playerHeading);

    // Ocean to the West (x < -70)
    ctx.fillStyle = '#07253b';
    ctx.fillRect(-600 - playerX * zoom, -600 - playerZ * zoom, (-70 - playerX) * zoom + 600, 1200);

    // Sharu's Sovereign Empire Island (World's #1 Richest — larger gold-trimmed island at -260, -120)
    ctx.fillStyle = '#a89668';
    ctx.beginPath();
    ctx.arc((-260 - playerX) * zoom, (-120 - playerZ) * zoom, 76 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e4d2b';
    ctx.beginPath();
    ctx.arc((-260 - playerX) * zoom, (-120 - playerZ) * zoom, 56 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.fillRect((-292 - playerX) * zoom, (-136 - playerZ) * zoom, 36 * zoom, 32 * zoom);
    ctx.fillStyle = '#475569';
    ctx.fillRect((-259 - playerX) * zoom, (-160 - playerZ) * zoom, 34 * zoom, 12 * zoom);
    ctx.fillStyle = '#92400e';
    ctx.fillRect((-188 - playerX) * zoom, (-124.5 - playerZ) * zoom, 24 * zoom, 9 * zoom);

    // Sapu's Royal Estate Island (Billionaire Mogul — sapphire-trimmed island at -245, 125)
    ctx.fillStyle = '#9e8e66';
    ctx.beginPath();
    ctx.arc((-245 - playerX) * zoom, (125 - playerZ) * zoom, 56 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b4735';
    ctx.beginPath();
    ctx.arc((-245 - playerX) * zoom, (125 - playerZ) * zoom, 40 * zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect((-269 - playerX) * zoom, (113 - playerZ) * zoom, 26 * zoom, 24 * zoom);
    ctx.fillStyle = '#475569';
    ctx.fillRect((-246 - playerX) * zoom, (95 - playerZ) * zoom, 24 * zoom, 10 * zoom);
    ctx.fillStyle = '#92400e';
    ctx.fillRect((-191 - playerX) * zoom, (121.5 - playerZ) * zoom, 18 * zoom, 7 * zoom);

    // Beach strip
    ctx.fillStyle = '#827453';
    ctx.fillRect((-80 - playerX) * zoom, -600 - playerZ * zoom, 12 * zoom, 1200);

    // Draw Major Roads in gray/slate
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10 * zoom;
    ctx.lineCap = 'round';

    // North-South Avenues (Avenues 1, 2, 3, 4)
    [-62, -26, 10, 46].forEach(rx => {
      ctx.beginPath();
      ctx.moveTo((rx - playerX) * zoom, (-120 - playerZ) * zoom);
      ctx.lineTo((rx - playerX) * zoom, (42 - playerZ) * zoom);
      ctx.stroke();
    });

    // East-West Cross Streets (Cross Streets 0, 1, 2, 3, 4)
    [-106, -70, -34, 2, 38].forEach(rz => {
      ctx.beginPath();
      ctx.moveTo((-70 - playerX) * zoom, (rz - playerZ) * zoom);
      ctx.lineTo((54 - playerX) * zoom, (rz - playerZ) * zoom);
      ctx.stroke();
    });

    // Safehouse Private Driveway Ramp connecting Cross St 4 (z: 38) to Safehouse Motor Court (z: 54)
    ctx.beginPath();
    ctx.moveTo((18 - playerX) * zoom, (38 - playerZ) * zoom);
    ctx.lineTo((18 - playerX) * zoom, (54 - playerZ) * zoom);
    ctx.stroke();

    // Draw Building footprints in dark slate (3x4 grid)
    ctx.fillStyle = '#1e293b';
    [-44, -8, 28].forEach(bx => {
      [-88, -52, -16, 20].forEach(bz => {
        ctx.fillRect(
          (bx - 10 - playerX) * zoom,
          (bz - 10 - playerZ) * zoom,
          20 * zoom,
          20 * zoom
        );
      });
    });

    // Safehouse Mansion footprint & Motor Court
    ctx.fillStyle = '#334155';
    ctx.fillRect((18 - 15 - playerX) * zoom, (54 - 6 - playerZ) * zoom, 30 * zoom, 12 * zoom);
    ctx.fillStyle = '#10b981';
    ctx.fillRect((18 - 14 - playerX) * zoom, (82 - 12 - playerZ) * zoom, 28 * zoom, 24 * zoom);

    // Safehouse Helipad footprint & Walkway
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc((-6 - playerX) * zoom, (72 - playerZ) * zoom, 5 * zoom, 0, Math.PI * 2);
    ctx.fill();

    // Active GPS Waypoint line to player
    if (customWaypoint) {
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo((customWaypoint.x - playerX) * zoom, (customWaypoint.z - playerZ) * zoom);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore(); // Restore unrotated coordinates for blips and HUD overlay
    ctx.restore(); // Restore clip

    // 3. Radar Outer Border Ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle crosshair ticks at North, South, East, West
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach(a => {
      const x1 = center + Math.cos(a) * (radius - 5);
      const y1 = center + Math.sin(a) * (radius - 5);
      const x2 = center + Math.cos(a) * radius;
      const y2 = center + Math.sin(a) * radius;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });

    // 4. Draw Blips on Radar
    blips.forEach(blip => {
      // Relative offset from player
      const dx = blip.x - playerX;
      const dz = blip.z - playerZ;

      // Rotate with player heading
      const rx = dx * Math.cos(-playerHeading) - dz * Math.sin(-playerHeading);
      const rz = dx * Math.sin(-playerHeading) + dz * Math.cos(-playerHeading);

      const px = rx * zoom;
      const pz = rz * zoom;
      const dist = Math.hypot(px, pz);

      // Clamp to edge if outside radar view
      let drawX = center + px;
      let drawY = center + pz;

      if (dist > radius - 10) {
        drawX = center + (px / dist) * (radius - 10);
        drawY = center + (pz / dist) * (radius - 10);
      }

      ctx.fillStyle = blip.color;
      ctx.beginPath();
      if (blip.type === 'safehouse') {
        // Square blip for safehouse
        ctx.fillRect(drawX - 4, drawY - 4, 8, 8);
      } else if (blip.type === 'helicopter' || blip.type === 'helipad') {
        // Diamond blip for helicopter
        ctx.moveTo(drawX, drawY - 5);
        ctx.lineTo(drawX + 4.5, drawY);
        ctx.lineTo(drawX, drawY + 5);
        ctx.lineTo(drawX - 4.5, drawY);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.arc(drawX, drawY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // Draw Custom Waypoint Blip if active
    if (customWaypoint) {
      const dx = customWaypoint.x - playerX;
      const dz = customWaypoint.z - playerZ;
      const rx = dx * Math.cos(-playerHeading) - dz * Math.sin(-playerHeading);
      const rz = dx * Math.sin(-playerHeading) + dz * Math.cos(-playerHeading);
      const dist = Math.hypot(rx * zoom, rz * zoom);

      let wx = center + rx * zoom;
      let wy = center + rz * zoom;
      if (dist > radius - 10) {
        wx = center + ((rx * zoom) / dist) * (radius - 10);
        wy = center + ((rz * zoom) / dist) * (radius - 10);
      }

      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(wx, wy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 4B. Draw Online Multiplayer Peers (bright sky-cyan / gold ringed dots)
    remotePlayers.forEach(peer => {
      const dx = peer.x - playerX;
      const dz = peer.z - playerZ;
      const rx = dx * Math.cos(-playerHeading) - dz * Math.sin(-playerHeading);
      const rz = dx * Math.sin(-playerHeading) + dz * Math.cos(-playerHeading);
      const px = rx * zoom;
      const pz = rz * zoom;
      const dist = Math.hypot(px, pz);

      let drawX = center + px;
      let drawY = center + pz;
      if (dist > radius - 9) {
        drawX = center + (px / dist) * (radius - 9);
        drawY = center + (pz / dist) * (radius - 9);
      }

      ctx.fillStyle = peer.isHost ? '#fbbf24' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(drawX, drawY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // 5. Player Arrow Blip at exact center (always pointing UP)
    ctx.save();
    ctx.translate(center, center);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, playerHeading, stats, blips, remotePlayers, customWaypoint]);

  const isMobile = controlMode === 'mobile';
  const radarSizeClass = isMobile
    ? isPortrait
      ? 'w-[78px] h-[78px]'
      : 'w-[94px] h-[94px]'
    : 'w-[180px] h-[180px]';
  const barWidthClass = isMobile ? (isPortrait ? 'w-[86px]' : 'w-[104px]') : 'w-[170px]';

  return (
    <div
      data-touch-control="true"
      className={
        isMobile
          ? 'fixed top-2.5 left-3 z-30 flex flex-col items-start gap-1.5 select-none pointer-events-auto'
          : 'fixed bottom-4 left-4 z-30 flex flex-col items-start gap-1 select-none pointer-events-auto'
      }
      style={
        isMobile
          ? { left: 'max(12px, env(safe-area-inset-left))', top: 'max(10px, env(safe-area-inset-top))' }
          : undefined
      }
    >
      {/* Clickable Radar Map */}
      <div
        onClick={onOpenPauseMap}
        className="relative cursor-pointer group"
        title={isMobile ? 'Tap to open Full World GPS Map' : "Click or press 'M' to open Full World GPS Map"}
      >
        <canvas
          ref={canvasRef}
          width={180}
          height={180}
          className={`rounded-full transition-transform group-hover:scale-105 ${radarSizeClass} ${
            isMobile
              ? 'border-2 border-emerald-400/75 shadow-[0_0_16px_rgba(52,211,153,0.35)]'
              : 'shadow-2xl filter drop-shadow-[0_8px_16px_rgba(0,0,0,0.8)] border border-slate-700/60'
          }`}
        />

        {/* Hover hint */}
        {!isMobile && (
          <div className="absolute inset-0 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 bg-black/40 text-[10px] text-white font-bold tracking-wider uppercase transition-opacity">
            Open GPS Map [M]
          </div>
        )}
      </div>

      {/* Health & Armor Bars + Zone Label */}
      <div className={`${barWidthClass} flex flex-col gap-1`}>
        <div className="flex gap-1 h-1.5 w-full">
          <div className="flex-1 bg-slate-950/85 rounded-full overflow-hidden border border-white/10">
            <div
              className="h-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${stats.health}%` }}
            />
          </div>
          <div className="flex-1 bg-slate-950/85 rounded-full overflow-hidden border border-white/10">
            <div
              className="h-full bg-cyan-400 transition-all duration-200"
              style={{ width: `${stats.armor}%` }}
            />
          </div>
        </div>

        <div
          className={`flex items-center justify-between text-white font-bold tracking-wider uppercase shadow ${
            isMobile
              ? 'text-[9px] bg-slate-950/75 backdrop-blur-md px-2 py-1 rounded-lg border border-white/15'
              : 'text-[10px] bg-slate-950/85 px-1.5 py-0.5 rounded border border-slate-800'
          }`}
        >
          <span className={`truncate ${isMobile ? (isPortrait ? 'max-w-[74px]' : 'max-w-[92px]') : 'max-w-[110px]'}`}>
            {stats.zoneName}
          </span>
          {!isMobile && (
            <span className="font-mono text-amber-400 tabular-nums text-[10px]">
              {stats.speedKmh.toString().padStart(3, '0')} KM/H
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
