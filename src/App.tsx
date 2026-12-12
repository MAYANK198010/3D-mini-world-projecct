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
import { SettingsModal } from './components/SettingsModal';
import { PerformanceOverlay } from './components/PerformanceOverlay';
import { ActiveLobbyState, MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import {
  GameMode,
  PlayerStats,
  MapBlip,
  CharacterSkinId,
  GraphicsSettings,
  PerformanceSnapshot,
  ConnectionStatus,
  RoomListing,
  SessionMode,
} from './types';
import { gameAudio } from './audio/soundEngine';
import { useDevicePlatform } from './utils/deviceDetector';
import { loadSavedGraphicsSettings } from './game/perfMonitor';
import {
  loadSavedUsername,
  saveUsername,
  VGrandMultiplayerClient,
} from './game/multiplayerClient';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const gtaSceneRef = useRef<GTAScene | null>(null);
  const mpClientRef = useRef<VGrandMultiplayerClient | null>(null);

  // Automatic PC vs Mobile Device Detection + Live Manual Override
  const { env, controlMode, setControlMode } = useDevicePlatform();

  // Game & Session States
  const [gameMode, setGameMode] = useState<GameMode>('title');
  const [sessionMode, setSessionMode] = useState<SessionMode>('singleplayer');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [lobbyOpen, setLobbyOpen] = useState<boolean>(false);
  const [lobbyTab, setLobbyTab] = useState<'browse' | 'create' | 'join'>('browse');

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
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(() =>
    loadSavedGraphicsSettings(env.isLowPowerMobile)
  );
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceSnapshot | null>(null);

  // Multiplayer States
  const [username, setUsername] = useState<string>(() => loadSavedUsername());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('offline');
  const [mpError, setMpError] = useState<string | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [serverStatusHint, setServerStatusHint] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<RoomListing[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState<boolean>(false);
  const [activeLobby, setActiveLobby] = useState<ActiveLobbyState | null>(null);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  // Initialize Three.js VGrand Engine + Colyseus Multiplayer Client
  useEffect(() => {
    if (!canvasMountRef.current) return;

    const gta = new GTAScene(canvasMountRef.current);
    gtaSceneRef.current = gta;

    setBlips(gta.world.blips);
    setActiveCharacter(gta.player.activeCharacter);
    setGraphicsSettings({ ...gta.graphicsSettings });

    const mp = new VGrandMultiplayerClient({
      onStatusChange: (status, errMsg) => {
        setConnectionStatus(status);
        setMpError(errMsg ?? null);
      },
      onLobbyChange: (lobby) => {
        setActiveLobby(lobby);
      },
      onRemotePlayerUpsert: (snap) => {
        gta.remotePlayers.upsertSnapshot(snap);
      },
      onRemotePlayerRemove: (sessionId) => {
        gta.remotePlayers.removePeer(sessionId);
      },
      onLocalReconcile: (corr) => {
        gta.player.applyServerReconciliation(corr.x, corr.y, corr.z, corr.yaw, corr.snap);
      },
      onDoorSync: (doorId, isOpen) => {
        const door = gta.world.doors.find((d) => d.id === doorId);
        if (door) door.isOpen = isOpen;
      },
      onNetworkMetrics: (metrics) => {
        gta.updateNetworkTelemetry(metrics);
      },
    });
    mpClientRef.current = mp;
    const initialBlocked = mp.getBlockedPlayers();
    setBlockedIds(initialBlocked);
    gta.remotePlayers.setBlockedPlayers(initialBlocked);

    gta.player.onCharacterChange = (skin) => {
      setActiveCharacter(skin);
      mp.sendSkinChange(skin);
    };

    gta.onStatsUpdate = (stats) => {
      setPlayerStats(stats);
      setPlayerPos({
        x: gta.player.playerPosition.x,
        z: gta.player.playerPosition.z,
        heading: gta.player.playerHeading,
      });
    };

    gta.onPerformanceUpdate = (snap) => {
      setPerfSnapshot(snap);
    };

    gta.onSimulationTick = (dt) => {
      if (mp.isConnected() && gta.gameMode === 'playing') {
        const input = gta.player.getNetworkInputState();
        const pos = gta.player.inVehicle && gta.player.activeVehicle
          ? gta.player.activeVehicle.position
          : gta.player.playerPosition;
        mp.recordLocalInput(input.moveX, input.moveZ, input.yaw, input.flags, pos.x, pos.y, pos.z);
        mp.tickNetwork(dt);
      }
    };

    return () => {
      void mp.leaveRoom();
      mpClientRef.current = null;
      gta.dispose();
      gtaSceneRef.current = null;
    };
  }, []);

  // Keep Three.js scene & PlayerController synchronized with active PC / Mobile control mode
  useEffect(() => {
    gtaSceneRef.current?.setControlMode(controlMode);
  }, [controlMode]);

  // Global Keyboard Shortcuts (M or Esc for GPS World Map, T for Time of Day)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen || lobbyOpen) {
        if (e.code === 'Escape') {
          setSettingsOpen(false);
          setLobbyOpen(false);
        }
        return;
      }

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
  }, [gameMode, settingsOpen, lobbyOpen]);

  const refreshMultiplayerState = useCallback(async () => {
    const mp = mpClientRef.current;
    if (!mp) return;
    setIsLoadingRooms(true);
    try {
      const health = await mp.checkHealth();
      setServerOnline(health.online);
      setServerStatusHint(health.reason ?? null);
      if (health.online) {
        const rooms = await mp.fetchPublicRooms();
        setPublicRooms(rooms);
      } else {
        setPublicRooms([]);
      }
    } catch {
      setServerOnline(false);
      setPublicRooms([]);
    } finally {
      setIsLoadingRooms(false);
    }
  }, []);

  const handleStartSinglePlayer = useCallback(() => {
    if (mpClientRef.current?.isConnected()) {
      void mpClientRef.current.leaveRoom();
      gtaSceneRef.current?.remotePlayers.clearAll();
    }
    setSessionMode('singleplayer');
    setLobbyOpen(false);
    setGameMode('playing');
    gtaSceneRef.current?.setControlMode(controlMode);
    gtaSceneRef.current?.setGameMode('playing');
  }, [controlMode]);

  const handleOpenMultiplayer = useCallback(
    (tab: 'browse' | 'create' | 'join' = 'browse') => {
      setLobbyTab(tab);
      setLobbyOpen(true);
      setMpError(null);
      if (gameMode === 'playing') {
        gtaSceneRef.current?.player.exitPointerLock();
      }
      void refreshMultiplayerState();
    },
    [gameMode, refreshMultiplayerState]
  );

  const handleQuickJoin = useCallback(async () => {
    const mp = mpClientRef.current;
    if (!mp) return;
    setLobbyTab('browse');
    setLobbyOpen(true);
    setMpError(null);
    try {
      await mp.quickJoin(username, activeCharacter);
      setSessionMode('multiplayer');
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Quick Join failed');
      void refreshMultiplayerState();
    }
  }, [username, activeCharacter, refreshMultiplayerState]);

  const handleCreateRoom = useCallback(
    async (opts: { roomName: string; isPrivate: boolean; maxPlayers: number }) => {
      const mp = mpClientRef.current;
      if (!mp) return;
      setMpError(null);
      try {
        await mp.createRoom({
          name: username,
          skin: activeCharacter,
          roomName: opts.roomName,
          isPrivate: opts.isPrivate,
          maxPlayers: opts.maxPlayers,
        });
        setSessionMode('multiplayer');
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to create room');
      }
    },
    [username, activeCharacter]
  );

  const handleJoinRoomById = useCallback(
    async (roomId: string) => {
      const mp = mpClientRef.current;
      if (!mp) return;
      setMpError(null);
      try {
        await mp.joinRoomById(roomId, username, activeCharacter);
        setSessionMode('multiplayer');
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to join room');
      }
    },
    [username, activeCharacter]
  );

  const handleJoinRoomByCode = useCallback(
    async (code: string) => {
      const mp = mpClientRef.current;
      if (!mp) return;
      setMpError(null);
      try {
        await mp.joinRoomByCode(code, username, activeCharacter);
        setSessionMode('multiplayer');
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to join room with code');
      }
    },
    [username, activeCharacter]
  );

  const handleEnterMultiplayerWorld = useCallback(() => {
    setSessionMode('multiplayer');
    setLobbyOpen(false);
    setGameMode('playing');
    gtaSceneRef.current?.setControlMode(controlMode);
    gtaSceneRef.current?.setGameMode('playing');
    gameAudio.playMissionSuccess();
  }, [controlMode]);

  const handleLeaveRoom = useCallback(async () => {
    await mpClientRef.current?.leaveRoom();
    gtaSceneRef.current?.remotePlayers.clearAll();
    setSessionMode('singleplayer');
    setActiveLobby(null);
    void refreshMultiplayerState();
  }, [refreshMultiplayerState]);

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
    if (mpClientRef.current?.isConnected()) {
      void mpClientRef.current.leaveRoom();
      gtaSceneRef.current?.remotePlayers.clearAll();
    }
    setSessionMode('singleplayer');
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
      const nextLevel = (prev.wantedLevel + 1) % 6;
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
    const gta = gtaSceneRef.current;
    if (!gta) return;
    const wasInVehicle = gta.player.inVehicle;
    gta.player.triggerEnterExitVehicle();
    if (mpClientRef.current?.isConnected()) {
      if (!wasInVehicle && gta.player.inVehicle && gta.player.activeVehicle) {
        mpClientRef.current.sendVehicleAction('enter', gta.player.activeVehicle.id);
      } else if (wasInVehicle && !gta.player.inVehicle) {
        mpClientRef.current.sendVehicleAction('exit');
      }
    }
  }, []);

  const handleDoorInteract = useCallback(() => {
    const gta = gtaSceneRef.current;
    if (!gta) return;
    const before = gta.world.doors.map((d) => d.isOpen);
    gta.player.triggerDoorInteract();
    if (mpClientRef.current?.isConnected()) {
      gta.world.doors.forEach((d, idx) => {
        if (d.isOpen !== before[idx]) {
          mpClientRef.current?.sendDoorToggle(d.id);
        }
      });
    }
  }, []);

  const handleHorn = useCallback(() => {
    gtaSceneRef.current?.player.triggerHorn();
  }, []);

  const handleSelectCharacter = useCallback((skin: CharacterSkinId) => {
    setActiveCharacter(skin);
    gtaSceneRef.current?.player.setCharacterSkin(skin);
    mpClientRef.current?.sendSkinChange(skin);
  }, []);

  const handleCycleCharacter = useCallback(() => {
    const next = gtaSceneRef.current?.player.cycleCharacterSkin();
    if (next) {
      setActiveCharacter(next);
      mpClientRef.current?.sendSkinChange(next);
    }
  }, []);

  const handleCycleGraphicsQuality = useCallback(() => {
    const gta = gtaSceneRef.current;
    if (!gta) return;
    gta.cycleGraphicsQuality();
    setGraphicsSettings({ ...gta.graphicsSettings });
  }, []);

  const handleChangeGraphicsSettings = useCallback((next: GraphicsSettings) => {
    setGraphicsSettings(next);
    gtaSceneRef.current?.applyGraphicsSettings(next);
  }, []);

  const handleChangeUsername = useCallback((raw: string) => {
    setUsername(raw);
    saveUsername(raw);
  }, []);

  const handleToggleBlockPlayer = useCallback((sessionId: string) => {
    const mp = mpClientRef.current;
    if (!mp) return;
    const next = mp.toggleBlockPlayer(sessionId);
    setBlockedIds(next);
    gtaSceneRef.current?.remotePlayers.setBlockedPlayers(next);
  }, []);

  const handleReportPlayer = useCallback((sessionId: string) => {
    mpClientRef.current?.reportPlayer(sessionId, 'in_game_report');
  }, []);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-slate-950 font-sans select-none">
      {/* 3D WebGL Canvas Viewport */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full cursor-crosshair" />

      {/* 1. Title Screen & PC/Mobile Control Selector */}
      {gameMode === 'title' && (
        <GTATitleScreen
          onStartGame={handleStartSinglePlayer}
          onOpenMultiplayer={handleOpenMultiplayer}
          onQuickJoinMultiplayer={() => void handleQuickJoin()}
          onOpenSettings={() => setSettingsOpen(true)}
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
            graphicsQuality={graphicsSettings.quality}
            isMultiplayer={sessionMode === 'multiplayer'}
            connectionStatus={connectionStatus}
            roomCode={activeLobby?.roomCode}
            playerCount={activeLobby?.players.length ?? 1}
            onOpenLobby={() => handleOpenMultiplayer('browse')}
            onOpenSettings={() => {
              gtaSceneRef.current?.player.exitPointerLock();
              setSettingsOpen(true);
            }}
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

          {/* Adaptive Radar / Minimap */}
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

          {/* Adaptive Mobile Touch Controls */}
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

      {/* 4. Optional Live Performance & Network Overlay (off by default, toggle in Settings) */}
      {graphicsSettings.showPerfOverlay && perfSnapshot && (
        <PerformanceOverlay
          snapshot={perfSnapshot}
          isMultiplayer={sessionMode === 'multiplayer'}
        />
      )}

      {/* 5. Graphics, FPS Cap & Performance Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={graphicsSettings}
        onChangeSettings={handleChangeGraphicsSettings}
        controlMode={controlMode}
        onChangeControlMode={setControlMode}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
      />

      {/* 6. Online Multiplayer Lobby, Room Browser & Moderation Modal */}
      <MultiplayerLobbyModal
        isOpen={lobbyOpen}
        initialTab={lobbyTab}
        onClose={() => setLobbyOpen(false)}
        username={username}
        onChangeUsername={handleChangeUsername}
        connectionStatus={connectionStatus}
        errorMessage={mpError}
        serverOnline={serverOnline}
        serverStatusHint={serverStatusHint}
        publicRooms={publicRooms}
        isLoadingRooms={isLoadingRooms}
        activeLobby={activeLobby}
        blockedIds={blockedIds}
        onRefreshRooms={() => void refreshMultiplayerState()}
        onQuickJoin={() => void handleQuickJoin()}
        onCreateRoom={(opts) => void handleCreateRoom(opts)}
        onJoinRoomById={(id) => void handleJoinRoomById(id)}
        onJoinRoomByCode={(code) => void handleJoinRoomByCode(code)}
        onEnterMultiplayerWorld={handleEnterMultiplayerWorld}
        onLeaveRoom={() => void handleLeaveRoom()}
        onPlaySinglePlayerFallback={handleStartSinglePlayer}
        onKickPlayer={(sid) => mpClientRef.current?.kickPlayer(sid)}
        onToggleRoomLock={(locked) => mpClientRef.current?.setRoomLocked(locked)}
        onToggleBlockPlayer={handleToggleBlockPlayer}
        onReportPlayer={handleReportPlayer}
      />
    </div>
  );
}
