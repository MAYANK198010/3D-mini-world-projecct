/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { MapBlip, PlayerStats } from '../types';
import { X, Navigation, LocateFixed, FastForward, Compass, Shield, Power } from 'lucide-react';
import { gameAudio } from '../audio/soundEngine';

import { RadarRemotePlayer } from './GTAMinimap';

interface GTAPauseMapProps {
  isOpen: boolean;
  onClose: () => void;
  onExitGame?: () => void;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  blips: MapBlip[];
  remotePlayers?: RadarRemotePlayer[];
  isMultiplayer?: boolean;
  customWaypoint: { x: number; z: number } | null;
  onSetWaypoint: (pos: { x: number; z: number } | null) => void;
  onTeleportPlayer: (x: number, z: number) => void;
  stats: PlayerStats;
}

export const GTAPauseMap: React.FC<GTAPauseMapProps> = ({
  isOpen,
  onClose,
  onExitGame,
  playerX,
  playerZ,
  playerHeading,
  blips,
  remotePlayers = [],
  isMultiplayer = false,
  customWaypoint,
  onSetWaypoint,
  onTeleportPlayer,
  stats
}) => {
  const [selectedBlip, setSelectedBlip] = useState<MapBlip | null>(null);

  if (!isOpen) return null;

  // Coordinate mapping: Linear 2.5px/m scale across Sharu/Sapu Islands (-360) -> City Core (-160..160) -> East 100km Valley
  const worldToMap = (wx: number, wz: number) => {
    const rawMx = ((wx + 160) / 320) * 800 + 100;
    const rawMy = ((wz + 160) / 320) * 800 + 100;
    return {
      x: Math.max(-390, Math.min(955, rawMx)),
      y: Math.max(40, Math.min(960, rawMy))
    };
  };

  const mapToWorld = (mx: number, my: number) => {
    const wx = ((mx - 100) / 800) * 320 - 160;
    const wz = ((my - 100) / 800) * 320 - 160;
    return { x: wx, z: wz };
  };

  const pMap = worldToMap(playerX, playerZ);
  const wpMap = customWaypoint ? worldToMap(customWaypoint.x, customWaypoint.z) : null;

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickSvgX = -420 + ((e.clientX - rect.left) / rect.width) * 1420;
    const clickSvgY = ((e.clientY - rect.top) / rect.height) * 1000;

    const wPos = mapToWorld(clickSvgX, clickSvgY);
    onSetWaypoint({ x: Math.round(wPos.x), z: Math.round(wPos.z) });
    gameAudio.switchRadioStation('waypoint');
  };

  const handleTeleportToBlip = (blip: MapBlip) => {
    onTeleportPlayer(blip.x, blip.z);
    gameAudio.playMissionSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col text-slate-100 select-none animate-in fade-in duration-200">
      {/* GTA 5 Pause Menu Top Navigation Bar */}
      <header className="h-12 sm:h-14 bg-slate-900 border-b border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-4 sm:gap-8 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-lg sm:text-xl font-black italic tracking-tighter text-amber-400 font-serif">V</span>
            <span className="text-xs sm:text-sm font-bold tracking-widest uppercase text-slate-200 truncate">
              Open World GPS Map
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            <button className="px-4 py-1.5 rounded bg-white text-slate-950 font-black text-xs tracking-wider uppercase shadow">
              MAP
            </button>
            <button className="px-4 py-1.5 text-slate-400 hover:text-white font-bold text-xs tracking-wider uppercase transition-colors">
              BRIEF
            </button>
            <button className="px-4 py-1.5 text-slate-400 hover:text-white font-bold text-xs tracking-wider uppercase transition-colors">
              STATS
            </button>
            <button className="px-4 py-1.5 text-slate-400 hover:text-white font-bold text-xs tracking-wider uppercase transition-colors">
              SETTINGS
            </button>
          </nav>
        </div>

        {/* Player Cash, Stop/Exit Game & Close */}
        <div className="flex items-center gap-4">
          <div className="text-emerald-400 font-mono font-bold text-base tracking-wide">
            ${stats.cash.toLocaleString()}
          </div>
          {onExitGame && (
            <button
              onClick={onExitGame}
              className="px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 border border-rose-400/50 text-white font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Stop Game & Return to Title Screen"
            >
              <Power className="w-3.5 h-3.5" />
              <span>EXIT GAME</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            title="Return to Game [ESC / M]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Map Playfield & Side Legend (Vertical split on portrait phone, horizontal on landscape/PC) */}
      <div className="flex-1 flex flex-col sm:flex-row overflow-hidden min-h-0">
        {/* Full Interactive Vector & Topographic Map */}
        <div className="h-[52%] sm:h-auto sm:flex-1 relative bg-[#0a1624] overflow-hidden flex items-center justify-center shrink-0 sm:shrink">
          <svg
            viewBox="-420 0 1420 1000"
            className="w-full h-full max-h-full cursor-crosshair"
            onClick={handleMapClick}
          >
            {/* Background Grid */}
            <defs>
              <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect x="-420" y="0" width="1420" height="1000" fill="url(#grid)" />

            {/* Ocean (West side) */}
            <rect x="-420" y="0" width="740" height="1000" fill="#061c30" />
            <text x="140" y="510" fill="rgba(255,255,255,0.14)" fontSize="24" fontWeight="bold" transform="rotate(-90 140 510)">
              ARABIAN SEA / OCEAN
            </text>

            {/* SHARU'S SOVEREIGN EMPIRE ISLAND (World's #1 Richest — $480B, center -150, 200, r=190) */}
            <circle cx="-150" cy="200" r="190" fill="#7c6d4a" stroke="#facc15" strokeWidth="4" />
            <circle cx="-150" cy="200" r="142" fill="#1b4328" />
            {/* Sharu Gold Palace, Mega-Garage, Helipad & Mega-Ship Pier */}
            <rect x="-230" y="160" width="90" height="80" rx="8" fill="#ca8a04" stroke="#fef08a" strokeWidth="3" />
            <rect x="-148" y="100" width="85" height="30" rx="5" fill="#334155" stroke="#f59e0b" strokeWidth="2" />
            <rect x="30" y="188" width="62" height="24" rx="4" fill="#92400e" />
            <rect x="64" y="108" width="60" height="20" rx="8" fill="#fef3c7" stroke="#facc15" strokeWidth="2" />
            <text x="-150" y="74" textAnchor="middle" fill="#fde047" fontSize="16" fontWeight="900">
              👑 SHARU&apos;S SOVEREIGN ISLAND ($480B)
            </text>
            <text x="-150" y="290" textAnchor="middle" fill="#fef08a" fontSize="12" fontWeight="bold">
              GOLD PALACE · MEGA-GARAGE · 48M SHIP
            </text>

            {/* SAPU'S ROYAL ESTATE ISLAND (Billionaire Mogul — $95B, center -112.5, 812.5, r=140) */}
            <circle cx="-112.5" cy="812.5" r="140" fill="#6f6246" stroke="#38bdf8" strokeWidth="3.5" />
            <circle cx="-112.5" cy="812.5" r="102" fill="#163c33" />
            {/* Sapu Sapphire Palace, Luxury Garage & Yacht Pier */}
            <rect x="-172" y="782" width="65" height="60" rx="6" fill="#0284c7" stroke="#bae6fd" strokeWidth="2.5" />
            <rect x="-115" y="738" width="60" height="24" rx="4" fill="#334155" stroke="#38bdf8" strokeWidth="2" />
            <rect x="22" y="803" width="46" height="19" rx="4" fill="#92400e" />
            <rect x="52" y="852" width="46" height="16" rx="6" fill="#1e3a8a" stroke="#7dd3fc" strokeWidth="2" />
            <text x="-112.5" y="712" textAnchor="middle" fill="#7dd3fc" fontSize="15" fontWeight="900">
              💎 SAPU&apos;S ROYAL ISLAND ($95B)
            </text>
            <text x="-112.5" y="892" textAnchor="middle" fill="#bae6fd" fontSize="12" fontWeight="bold">
              SAPPHIRE PALACE · GARAGE · 32M SHIP
            </text>

            {/* Sandy Coastline */}
            <rect x="310" y="0" width="30" height="1000" fill="#524835" />

            {/* Main Landmass */}
            <rect x="340" y="0" width="660" height="1000" fill="#172617" opacity="0.6" />

            {/* Northern Pine Forest Wilderness */}
            <rect x="340" y="0" width="660" height="220" fill="#0f2918" opacity="0.85" />
            <text x="560" y="90" fill="rgba(34,197,94,0.4)" fontSize="18" fontWeight="bold" letterSpacing="4">
              NORTHERN PINE FOREST
            </text>

            {/* Mountain Ridge Topography (East / North-East) */}
            <circle cx="750" cy="300" r="160" fill="#2d3b25" opacity="0.8" />
            <circle cx="750" cy="300" r="110" fill="#445538" opacity="0.8" />
            <circle cx="750" cy="300" r="60" fill="#627751" opacity="0.9" />
            <text x="710" y="290" fill="rgba(255,255,255,0.3)" fontSize="16" fontWeight="bold">
              MOUNT PEAK
            </text>

            {/* Southern Redwood Highlands Forest */}
            <rect x="340" y="780" width="660" height="220" fill="#132b1b" opacity="0.85" />
            <text x="540" y="920" fill="rgba(34,197,94,0.4)" fontSize="18" fontWeight="bold" letterSpacing="4">
              SOUTHERN REDWOOD HIGHLANDS
            </text>

            {/* Safehouse Hills Topography (South) */}
            <circle cx="560" cy="720" r="110" fill="#2d3f2a" opacity="0.8" />
            <text x="500" y="740" fill="rgba(255,255,255,0.3)" fontSize="14" fontWeight="bold">
              SAFEHOUSE HILL & DRIVEWAY
            </text>

            {/* Major Arterial Roads & Boulevards */}
            {/* North-South Avenues (Avenues 1, 2, 3, 4) */}
            <line x1="345" y1="220" x2="345" y2="610" stroke="#334155" strokeWidth="15" strokeLinecap="round" />
            <line x1="345" y1="220" x2="345" y2="610" stroke="#facc15" strokeWidth="1.5" strokeDasharray="8 8" />

            <line x1="435" y1="220" x2="435" y2="610" stroke="#334155" strokeWidth="15" strokeLinecap="round" />
            <line x1="435" y1="220" x2="435" y2="610" stroke="#facc15" strokeWidth="1.5" strokeDasharray="8 8" />

            <line x1="525" y1="220" x2="525" y2="610" stroke="#334155" strokeWidth="15" strokeLinecap="round" />
            <line x1="525" y1="220" x2="525" y2="610" stroke="#facc15" strokeWidth="1.5" strokeDasharray="8 8" />

            <line x1="615" y1="220" x2="615" y2="610" stroke="#334155" strokeWidth="15" strokeLinecap="round" />
            <line x1="615" y1="220" x2="615" y2="610" stroke="#facc15" strokeWidth="1.5" strokeDasharray="8 8" />

            {/* East-West Cross Streets (Cross Streets 0, 1, 2, 3, 4) */}
            <line x1="330" y1="235" x2="630" y2="235" stroke="#334155" strokeWidth="13" />
            <line x1="330" y1="325" x2="630" y2="325" stroke="#334155" strokeWidth="13" />
            <line x1="330" y1="415" x2="630" y2="415" stroke="#334155" strokeWidth="13" />
            <line x1="330" y1="505" x2="630" y2="505" stroke="#334155" strokeWidth="13" />
            <line x1="330" y1="595" x2="630" y2="595" stroke="#334155" strokeWidth="13" />

            {/* Private Driveway Ramp to Safehouse Motor Court & Cliffside Helipad */}
            <line x1="545" y1="595" x2="545" y2="635" stroke="#475569" strokeWidth="12" strokeLinecap="round" />
            <rect x="525" y="635" width="40" height="20" fill="#334155" rx="3" />
            <rect x="520" y="670" width="50" height="40" fill="#10b981" rx="4" />
            {/* Safehouse Cliffside Helipad */}
            <line x1="525" y1="645" x2="485" y2="675" stroke="#475569" strokeWidth="6" strokeLinecap="round" />
            <circle cx="485" cy="680" r="14" fill="#1e293b" stroke="#f59e0b" strokeWidth="2.5" />
            <text x="485" y="684" textAnchor="middle" fill="#facc15" fontSize="12" fontWeight="black">H</text>

            {/* Mountain switchback road */}
            <path d="M 620 380 Q 720 350 750 300" stroke="#475569" strokeWidth="10" fill="none" />

            {/* East Access Highway -> Extended Parkland & 100+ KM Grand Racing Circuit */}
            <line x1="615" y1="505" x2="960" y2="505" stroke="#475569" strokeWidth="14" strokeLinecap="round" />
            <line x1="615" y1="505" x2="960" y2="505" stroke="#f43f5e" strokeWidth="2.5" strokeDasharray="10 8" />
            <rect x="820" y="455" width="168" height="34" rx="6" fill="rgba(15,23,42,0.88)" stroke="#f43f5e" strokeWidth="1.5" />
            <text x="904" y="476" textAnchor="middle" fill="#fda4af" fontSize="11" fontWeight="bold">
              EAST: 100KM CIRCUIT →
            </text>

            {/* Marina Pier extending into the sea */}
            <rect x="230" y="600" width="110" height="35" fill="#78350f" rx="4" />
            <circle cx="215" cy="617" r="12" fill="#dc2626" />
            <text x="175" y="660" fill="#38bdf8" fontSize="13" fontWeight="bold">
              OCEAN PIER
            </text>

            {/* Wano Coastal Dojo Sanctuary (South-East Highlands: x=82, z=122 -> SVG ~705, 805) */}
            <rect x="678" y="782" width="54" height="46" rx="6" fill="#451a1a" stroke="#ef4444" strokeWidth="2" />
            <text x="705" y="844" textAnchor="middle" fill="#fca5a5" fontSize="12" fontWeight="bold">
              WANO DOJO
            </text>

            {/* Mount Chiliad Tactical Airbase & ATV Stunt Park (North-East: x=118, z=-136 -> SVG ~795, 160) */}
            <rect x="760" y="132" width="70" height="56" rx="6" fill="#1e293b" stroke="#f59e0b" strokeWidth="2" />
            <circle cx="810" cy="156" r="13" fill="#0f172a" stroke="#facc15" strokeWidth="2" />
            <text x="810" y="160" textAnchor="middle" fill="#facc15" fontSize="11" fontWeight="black">H</text>
            <text x="795" y="204" textAnchor="middle" fill="#fde68a" fontSize="11" fontWeight="bold">
              CHILIAD AIRBASE &amp; ATV
            </text>

            {/* GPS Waypoint Route Trail */}
            {wpMap && (
              <>
                <line
                  x1={pMap.x}
                  y1={pMap.y}
                  x2={wpMap.x}
                  y2={wpMap.y}
                  stroke="#c084fc"
                  strokeWidth="4"
                  strokeDasharray="6 6"
                />
                <circle cx={wpMap.x} cy={wpMap.y} r="10" fill="#c084fc" />
                <circle cx={wpMap.x} cy={wpMap.y} r="15" fill="none" stroke="#ffffff" strokeWidth="2" />
              </>
            )}

            {/* Map Blips */}
            {blips.map(blip => {
              const bPos = worldToMap(blip.x, blip.z);
              const isHelo = blip.type === 'helicopter' || blip.type === 'helipad';
              return (
                <g
                  key={blip.id}
                  className="cursor-pointer transition-transform hover:scale-125"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedBlip(blip);
                    gameAudio.switchRadioStation('click');
                  }}
                >
                  {isHelo ? (
                    <>
                      <polygon
                        points={`${bPos.x},${bPos.y - 12} ${bPos.x + 11},${bPos.y} ${bPos.x},${bPos.y + 12} ${bPos.x - 11},${bPos.y}`}
                        fill={blip.color}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <text x={bPos.x} y={bPos.y + 4} textAnchor="middle" fill="#09090b" fontSize="10" fontWeight="black">
                        H
                      </text>
                    </>
                  ) : (
                    <circle cx={bPos.x} cy={bPos.y} r="10" fill={blip.color} stroke="#ffffff" strokeWidth="2" />
                  )}
                  <text
                    x={bPos.x}
                    y={bPos.y + 22}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="11"
                    fontWeight="bold"
                    className="drop-shadow"
                  >
                    {blip.name.split(' ')[0]}
                  </text>
                </g>
              );
            })}

            {/* Online Multiplayer Peers */}
            {remotePlayers.map(peer => {
              const rPos = worldToMap(peer.x, peer.z);
              return (
                <g
                  key={peer.sessionId}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetWaypoint({ x: Math.round(peer.x), z: Math.round(peer.z) });
                  }}
                >
                  <circle
                    cx={rPos.x}
                    cy={rPos.y}
                    r="14"
                    fill={peer.isHost ? 'rgba(251, 191, 36, 0.25)' : 'rgba(56, 189, 248, 0.28)'}
                  />
                  <circle
                    cx={rPos.x}
                    cy={rPos.y}
                    r="8"
                    fill={peer.isHost ? '#fbbf24' : '#38bdf8'}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x={rPos.x}
                    y={rPos.y - 16}
                    textAnchor="middle"
                    fill={peer.isHost ? '#fde68a' : '#7dd3fc'}
                    fontSize="12"
                    fontWeight="bold"
                  >
                    {peer.isHost ? `★ ${peer.name}` : peer.name}
                  </text>
                </g>
              );
            })}

            {/* Player Location Arrow Marker */}
            <g transform={`translate(${pMap.x}, ${pMap.y}) rotate(${(playerHeading * 180) / Math.PI})`}>
              <circle cx="0" cy="0" r="14" fill="rgba(59, 130, 246, 0.3)" />
              <polygon points="0,-12 9,8 0,3 -9,8" fill="#ffffff" stroke="#1e3a8a" strokeWidth="2" />
            </g>
          </svg>

          {/* Compass Rose */}
          <div className="absolute top-4 right-4 bg-slate-900/80 border border-slate-700/80 p-2 rounded-xl flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span>N</span>
          </div>

          {/* Waypoint Active Badge */}
          {customWaypoint && (
            <div className="absolute top-4 left-4 bg-purple-900/90 border border-purple-500/80 px-3 py-1.5 rounded-xl text-xs font-semibold text-purple-200 flex items-center gap-2 shadow-lg">
              <Navigation className="w-4 h-4 text-purple-300 animate-bounce" />
              <span>WAYPOINT SET</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSetWaypoint(null);
                }}
                className="ml-1 text-[10px] bg-purple-800 hover:bg-purple-700 px-1.5 py-0.5 rounded"
              >
                CLEAR
              </button>
            </div>
          )}
        </div>

        {/* Bottom (Portrait) / Right (Landscape/PC) Location Legend & Fast Travel */}
        <div className="flex-1 sm:flex-none w-full sm:w-72 md:w-80 bg-slate-900/90 border-t sm:border-t-0 sm:border-l border-slate-800 p-3 sm:p-4 flex flex-col justify-between overflow-hidden min-h-0">
          <div className="flex flex-col min-h-0 flex-1">
            <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 sm:mb-3 flex items-center gap-2 shrink-0">
              <LocateFixed className="w-4 h-4 text-emerald-400" />
              <span>Locations &amp; Fast Travel</span>
            </div>

            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {blips.map(blip => {
                const isSelected = selectedBlip?.id === blip.id;
                return (
                  <div
                    key={blip.id}
                    onClick={() => setSelectedBlip(blip)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800 border-blue-500 shadow-md'
                        : 'bg-slate-800/50 border-slate-700/50 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 mb-1">
                      <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: blip.color }} />
                      <div className="font-bold text-xs text-slate-200 truncate">{blip.name}</div>
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                      {blip.description}
                    </p>

                    {isSelected && (
                      isMultiplayer ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSetWaypoint({ x: Math.round(blip.x), z: Math.round(blip.z) });
                          }}
                          className="mt-2.5 w-full py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>SET GPS WAYPOINT</span>
                        </button>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTeleportToBlip(blip);
                          }}
                          className="mt-2.5 w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow"
                        >
                          <FastForward className="w-3.5 h-3.5" />
                          <span>FAST TRAVEL HERE</span>
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Action Hint */}
          <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">GPS Navigation Controls:</div>
            <div>• Click anywhere on the map to set GPS Waypoint</div>
            <div>• Click any blip above for instant Fast Travel</div>
            <div>• Press [M] or [ESC] to return to 3D world</div>
          </div>
        </div>
      </div>

      {/* GTA 5 Bottom Prompt Bar (Hidden on short landscape phones to maximize map canvas) */}
      <footer className="hidden sm:flex h-9 bg-slate-900 border-t border-slate-800 px-6 items-center justify-between text-xs text-slate-400 shrink-0">
        <div className="flex items-center gap-6">
          <span><kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono">ESC / M</kbd> Back</span>
          <span><kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono">CLICK / TAP</kbd> Set Waypoint</span>
          <span><kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-200 font-mono">F</kbd> Enter/Exit Vehicle</span>
        </div>
        <div className="flex items-center gap-2 text-emerald-400 font-medium">
          <Shield className="w-3.5 h-3.5" />
          <span>116 km Grand Racing Circuit &amp; Open World Active</span>
        </div>
      </footer>
    </div>
  );
};
