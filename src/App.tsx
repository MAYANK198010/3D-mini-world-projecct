/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GTAScene } from './game/gtaScene';
import { GTATitleScreen } from './components/GTATitleScreen';
import { GTAMinimap } from './components/GTAMinimap';
import { GTAPauseMap } from './components/GTAPauseMap';
import { GTAHud } from './components/GTAHud';
import { GameMode, PlayerStats, MapBlip } from './types';
import { gameAudio } from './audio/soundEngine';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const gtaSceneRef = useRef<GTAScene | null>(null);

  // Game States
  const [gameMode, setGameMode] = useState<GameMode>('title');
  const [playerStats, setPlayerStats] = useState<PlayerStats>({
    health: 100,
    armor: 100,
    cash: 1250000,
    wantedLevel: 0,
    zoneName: 'Universal Safehouse Hill',
    speedKmh: 0,
    inVehicle: false,
    vehicleType: 'none'
  });

  const [playerPos, setPlayerPos] = useState<{ x: number; z: number; heading: number }>({
    x: 14,
    z: 60,
    heading: Math.PI
  });

  const [blips, setBlips] = useState<MapBlip[]>([]);
  const [customWaypoint, setCustomWaypoint] = useState<{ x: number; z: number } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Initialize Three.js GTA Engine
  useEffect(() => {
    if (!canvasMountRef.current) return;

    const gta = new GTAScene(canvasMountRef.current);
    gtaSceneRef.current = gta;

    setBlips(gta.world.blips);

    gta.onStatsUpdate = (stats) => {
      setPlayerStats(stats);
      setPlayerPos({
        x: gta.player.playerPosition.x,
        z: gta.player.playerPosition.z,
        heading: gta.player.playerHeading
      });
    };

    return () => {
      gta.dispose();
      gtaSceneRef.current = null;
    };
  }, []);

  // Global Keyboard Shortcuts (M or Esc to open/close GPS World Map)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyM') {
        if (gameMode === 'playing') {
          setGameMode('map');
          gtaSceneRef.current?.setGameMode('map');
          gameAudio.switchRadioStation('map_open');
        } else if (gameMode === 'map') {
          setGameMode('playing');
          gtaSceneRef.current?.setGameMode('playing');
        }
      } else if (e.code === 'Escape' && gameMode === 'map') {
        setGameMode('playing');
        gtaSceneRef.current?.setGameMode('playing');
      } else if (e.code === 'KeyT' && gameMode === 'playing') {
        gtaSceneRef.current?.cycleTimeOfDay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gameMode]);

  const handleStartGame = () => {
    setGameMode('playing');
    gtaSceneRef.current?.setGameMode('playing');
  };

  const handleOpenPauseMap = () => {
    setGameMode('map');
    gtaSceneRef.current?.setGameMode('map');
  };

  const handleClosePauseMap = () => {
    setGameMode('playing');
    gtaSceneRef.current?.setGameMode('playing');
  };

  const handleExitGame = () => {
    gameAudio.stopAll();
    setGameMode('title');
    gtaSceneRef.current?.setGameMode('title');
  };

  const handleTeleportPlayer = (x: number, z: number) => {
    gtaSceneRef.current?.player.teleport(x, z);
    setPlayerPos({
      x,
      z,
      heading: gtaSceneRef.current?.player.playerHeading || 0
    });
  };

  const handleToggleWantedLevel = () => {
    setPlayerStats(prev => {
      const nextLevel = (prev.wantedLevel + 1) % 6; // 0 to 5 stars
      if (gtaSceneRef.current) {
        gtaSceneRef.current.player.stats.wantedLevel = nextLevel;
      }
      gameAudio.setWantedSiren(nextLevel);
      return { ...prev, wantedLevel: nextLevel };
    });
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    gameAudio.setMuted(next);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none">
      {/* 3D WebGL Canvas Viewport */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* 1. Title Screen & Cinematic Game Shell */}
      {gameMode === 'title' && (
        <GTATitleScreen onStartGame={handleStartGame} />
      )}

      {/* 2. In-Game HUD (Cash, Wanted Level Stars, Mission Objectives) */}
      {gameMode === 'playing' && (
        <>
          <GTAHud
            stats={playerStats}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onToggleWantedLevel={handleToggleWantedLevel}
            onOpenPauseMap={handleOpenPauseMap}
            onEnterExitVehicle={() => gtaSceneRef.current?.player.triggerEnterExitVehicle()}
            onCycleCamera={() => gtaSceneRef.current?.player.cycleCameraMode()}
            onCycleTimeOfDay={() => gtaSceneRef.current?.cycleTimeOfDay()}
            onExitGame={handleExitGame}
          />

          {/* GTA 5 Radar / Minimap in Bottom-Left */}
          <GTAMinimap
            playerX={playerPos.x}
            playerZ={playerPos.z}
            playerHeading={playerPos.heading}
            stats={playerStats}
            blips={blips}
            customWaypoint={customWaypoint}
            onOpenPauseMap={handleOpenPauseMap}
          />
        </>
      )}

      {/* 3. Fullscreen GTA 5 World / GPS Pause Map */}
      <GTAPauseMap
        isOpen={gameMode === 'map'}
        onClose={handleClosePauseMap}
        onExitGame={handleExitGame}
        playerX={playerPos.x}
        playerZ={playerPos.z}
        playerHeading={playerPos.heading}
        blips={blips}
        customWaypoint={customWaypoint}
        onSetWaypoint={setCustomWaypoint}
        onTeleportPlayer={handleTeleportPlayer}
        stats={playerStats}
      />
    </div>
  );
}
