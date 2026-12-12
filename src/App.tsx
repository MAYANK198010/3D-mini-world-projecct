/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GTAScene } from './game/gtaScene';
import { GTATitleScreen } from './components/GTATitleScreen';
import { GTAMinimap } from './components/GTAMinimap';
import { GTAPauseMap } from './components/GTAPauseMap';
import { GTAHud } from './components/GTAHud';
import { MobileControls } from './components/MobileControls';
import { GameMode, PlayerStats, MapBlip, CharacterSkinId, GraphicsQuality } from './types';
import { gameAudio } from './audio/soundEngine';
import { useDevicePlatform } from './utils/deviceDetector';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const gtaSceneRef = useRef<GTAScene | null>(null);

  // Automatic PC vs Mobile Device Detection + Live Manual Override
  const { env, controlMode, setControlMode } = useDevicePlatform();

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
    vehicleType: 'none',
  });

  const [playerPos, setPlayerPos] = useState<{ x: number; z: number; heading: number }>({
    x: 14,
    z: 60,
    heading: Math.PI,
  });

  const [blips, setBlips] = useState<MapBlip[]>([]);
  const [customWaypoint, setCustomWaypoint] = useState<{ x: number; z: number } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [activeCharacter, setActiveCharacter] = useState<CharacterSkinId>('luffy');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('medium');

  // Initialize Three.js GTA Engine
  useEffect(() => {
    if (!canvasMountRef.current) return;

    const gta = new GTAScene(canvasMountRef.current);
    gtaSceneRef.current = gta;

    setBlips(gta.world.blips);
    setActiveCharacter(gta.player.activeCharacter);
    setGraphicsQuality(gta.graphicsQuality);
    gta.player.onCharacterChange = (skin) => {
      setActiveCharacter(skin);
    };

    gta.onStatsUpdate = (stats) => {
      setPlayerStats(stats);
      setPlayerPos({
        x: gta.player.playerPosition.x,
        z: gta.player.playerPosition.z,
        heading: gta.player.playerHeading,
      });
    };

    return () => {
      gta.dispose();
      gtaSceneRef.current = null;
    };
  }, []);

  // Keep Three.js scene & PlayerController synchronized with active PC / Mobile control mode
  useEffect(() => {
    gtaSceneRef.current?.setControlMode(controlMode);
  }, [controlMode]);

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
    gtaSceneRef.current?.setControlMode(controlMode);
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
      heading: gtaSceneRef.current?.player.playerHeading || 0,
    });
  };

  const handleToggleWantedLevel = () => {
    setPlayerStats((prev) => {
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

  // Stable mobile control callbacks
  const handleJoystickChange = useCallback((x: number, y: number) => {
    gtaSceneRef.current?.player.setVirtualJoystick(x, y);
  }, []);

  const handleVirtualKeyChange = useCallback((code: string, active: boolean) => {
    gtaSceneRef.current?.player.setVirtualKey(code, active);
  }, []);

  const handleSprintToggle = useCallback((active: boolean) => {
    gtaSceneRef.current?.player.setVirtualSprint(active);
  }, []);

  const handleJump = useCallback(() => {
    gtaSceneRef.current?.player.triggerJump();
  }, []);

  const handleEnterExitVehicle = useCallback(() => {
    gtaSceneRef.current?.player.triggerEnterExitVehicle();
  }, []);

  const handleDoorInteract = useCallback(() => {
    gtaSceneRef.current?.player.triggerDoorInteract();
  }, []);

  const handleHorn = useCallback(() => {
    gtaSceneRef.current?.player.triggerHorn();
  }, []);

  const handleSelectCharacter = useCallback((skin: CharacterSkinId) => {
    setActiveCharacter(skin);
    gtaSceneRef.current?.player.setCharacterSkin(skin);
  }, []);

  const handleCycleCharacter = useCallback(() => {
    const next = gtaSceneRef.current?.player.cycleCharacterSkin();
    if (next) setActiveCharacter(next);
  }, []);

  const handleCycleGraphicsQuality = useCallback(() => {
    const next = gtaSceneRef.current?.cycleGraphicsQuality();
    if (next) setGraphicsQuality(next);
  }, []);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-slate-950 font-sans select-none">
      {/* 3D WebGL Canvas Viewport */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* 1. Title Screen & PC/Mobile Control Selector */}
      {gameMode === 'title' && (
        <GTATitleScreen
          onStartGame={handleStartGame}
          controlMode={controlMode}
          detectedPlatform={env.detectedPlatform}
          onChangeControlMode={setControlMode}
          activeCharacter={activeCharacter}
          onSelectCharacter={handleSelectCharacter}
        />
      )}

      {/* 2. In-Game HUD + Adaptive Minimap + Mobile Touch Gamepad */}
      {gameMode === 'playing' && (
        <>
          <GTAHud
            stats={playerStats}
            isMuted={isMuted}
            controlMode={controlMode}
            detectedPlatform={env.detectedPlatform}
            isPortrait={env.isPortrait}
            activeCharacter={activeCharacter}
            graphicsQuality={graphicsQuality}
            onCycleGraphicsQuality={handleCycleGraphicsQuality}
            onCycleCharacter={handleCycleCharacter}
            onChangeControlMode={setControlMode}
            onToggleMute={handleToggleMute}
            onToggleWantedLevel={handleToggleWantedLevel}
            onOpenPauseMap={handleOpenPauseMap}
            onEnterExitVehicle={handleEnterExitVehicle}
            onCycleCamera={() => gtaSceneRef.current?.player.cycleCameraMode()}
            onCycleTimeOfDay={() => gtaSceneRef.current?.cycleTimeOfDay()}
            onExitGame={handleExitGame}
          />

          {/* Adaptive Radar / Minimap (Bottom-Left on PC, Compact Top-Left on Mobile) */}
          <GTAMinimap
            playerX={playerPos.x}
            playerZ={playerPos.z}
            playerHeading={playerPos.heading}
            stats={playerStats}
            blips={blips}
            customWaypoint={customWaypoint}
            onOpenPauseMap={handleOpenPauseMap}
            controlMode={controlMode}
            isPortrait={env.isPortrait}
          />

          {/* Adaptive Mobile Touch Controls (Works cleanly in Vertical Portrait & Horizontal Landscape) */}
          {controlMode === 'mobile' && (
            <MobileControls
              stats={playerStats}
              isPortrait={env.isPortrait}
              onJoystickChange={handleJoystickChange}
              onKeyChange={handleVirtualKeyChange}
              onSprintToggle={handleSprintToggle}
              onJump={handleJump}
              onEnterExitVehicle={handleEnterExitVehicle}
              onDoorInteract={handleDoorInteract}
              onHorn={handleHorn}
            />
          )}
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
