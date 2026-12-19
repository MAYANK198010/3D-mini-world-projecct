/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GTAScene } from './game/gtaScene';
import { GTATitleScreen } from './components/GTATitleScreen';
import { GTAMinimap, RadarRemotePlayer } from './components/GTAMinimap';
import { GTAPauseMap } from './components/GTAPauseMap';
import { GTAHud } from './components/GTAHud';
import { MobileControls } from './components/MobileControls';
import { SettingsModal } from './components/SettingsModal';
import { PerformanceOverlay } from './components/PerformanceOverlay';
import { MultiplayerDiagnosticsPanel } from './components/MultiplayerDiagnosticsPanel';
import { ActiveLobbyState, MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import {
  GameMode,
  PlayerStats,
  MapBlip,
  CharacterSkinId,
  GraphicsSettings,
  PerformanceSnapshot,
  MultiplayerDiagnosticsSnapshot,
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
  const sessionModeRef = useRef<SessionMode>('singleplayer');
  const lobbyOpenRef = useRef<boolean>(false);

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
  const [remoteMapPlayers, setRemoteMapPlayers] = useState<RadarRemotePlayer[]>([]);
  const [customWaypoint, setCustomWaypoint] = useState<{ x: number; z: number } | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [activeCharacter, setActiveCharacter] = useState<CharacterSkinId>('luffy');
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(() =>
    loadSavedGraphicsSettings(env.isLowPowerMobile)
  );
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceSnapshot | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState<boolean>(false);
  const [diagSnapshot, setDiagSnapshot] = useState<MultiplayerDiagnosticsSnapshot | null>(null);

  // Multiplayer States (strictly dormant until user explicitly enters Multiplayer)
  const [username, setUsername] = useState<string>(() => loadSavedUsername());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('offline');
  const [mpError, setMpError] = useState<string | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [serverStatusHint, setServerStatusHint] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<RoomListing[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState<boolean>(false);
  const [activeLobby, setActiveLobby] = useState<ActiveLobbyState | null>(null);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  useEffect(() => {
    sessionModeRef.current = sessionMode;
  }, [sessionMode]);

  useEffect(() => {
    lobbyOpenRef.current = lobbyOpen;
  }, [lobbyOpen]);

  /**
   * Lazily instantiates VGrandMultiplayerClient ONLY when the user explicitly opens
   * Multiplayer or clicks Quick Join. Single-Player runs 100% on local device resources
   * with zero Render backend requests or WebSocket traffic.
   */
  const getOrCreateMultiplayerClient = useCallback((): VGrandMultiplayerClient | null => {
    if (mpClientRef.current) return mpClientRef.current;
    const gta = gtaSceneRef.current;
    if (!gta) return null;

    const mp = new VGrandMultiplayerClient({
      onStatusChange: (status, errMsg) => {
        setConnectionStatus(status);
        setMpError(errMsg ?? null);
        gta.updateNetworkTelemetry({ connectionStatus: status });
      },
      onLobbyChange: (lobby) => {
        setActiveLobby(lobby);
      },
      onInitialSpawn: (spawn) => {
        if (sessionModeRef.current === 'multiplayer' || mp.isConnected()) {
          gta.player.syncInitialSpawn(spawn.x, spawn.y, spawn.z, spawn.yaw);
        }
      },
      onRemotePlayerUpsert: (snap) => {
        gta.remotePlayers.upsertSnapshot(snap);
      },
      onRemotePlayerRemove: (sessionId) => {
        gta.remotePlayers.removePeer(sessionId);
      },
      onVehicleSync: (vehicles, localSessionId) => {
        gta.syncRemoteVehicles(vehicles, localSessionId);
      },
      onVehicleSeatResult: (result) => {
        gta.applyVehicleSeatResult(result, mp.getSessionId() ?? 'local');
      },
      onWorldInteractResult: (result) => {
        gta.applyWorldInteractResult(result);
      },
      onInteractablesSync: (entries) => {
        gta.syncServerInteractables(entries);
      },
      onLocalPlayerAuthoritativeSync: (sync) => {
        gta.syncLocalAuthoritativePlayer(sync);
      },
      onNpcHealthSync: (npcs) => {
        gta.syncServerNpcHealth(npcs);
      },
      onTimeCycleSync: (timeCycle) => {
        if (sessionModeRef.current === 'multiplayer') {
          gta.syncMultiplayerTimeCycle(timeCycle);
        }
      },
      onLocalReconcile: (corr) => {
        if (sessionModeRef.current === 'multiplayer' && mp.isConnected()) {
          gta.player.applyServerReconciliation(
            corr.x,
            corr.y,
            corr.z,
            corr.dx,
            corr.dy,
            corr.dz,
            corr.yaw,
            corr.snap
          );
        }
      },
      onDoorSync: (doorId, isOpen) => {
        const door = gta.world.doors.find((d) => d.id === doorId);
        if (door && door.isOpen !== isOpen) {
          door.isOpen = isOpen;
          door.targetProgress = isOpen ? 1.0 : 0.0;
        }
      },
      onInterpolationDelayChange: (delayMs) => {
        gta.setRemoteInterpolationDelayMs(delayMs);
      },
      onResetInterpolationBuffers: () => {
        gta.resetRemoteInterpolationBuffers();
      },
      onNetworkMetrics: (metrics) => {
        gta.updateNetworkTelemetry(metrics);
      },
    });

    mpClientRef.current = mp;
    const initialBlocked = mp.getBlockedPlayers();
    setBlockedIds(initialBlocked);
    gta.remotePlayers.setBlockedPlayers(initialBlocked);
    return mp;
  }, []);

  // Initialize local 3D Three.js VGrand Engine (100% local device resources by default)
  useEffect(() => {
    if (!canvasMountRef.current) return;

    const gta = new GTAScene(canvasMountRef.current);
    gtaSceneRef.current = gta;
    gta.setSimulationMode('OFFLINE');

    setBlips(gta.world.blips);
    setActiveCharacter(gta.player.activeCharacter);
    setGraphicsSettings({ ...gta.graphicsSettings });

    // Local + Multiplayer gameplay event bridges (no-op in Single-Player)
    gta.player.onCharacterChange = (skin) => {
      setActiveCharacter(skin);
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendSkinChange(skin);
      }
    };

    gta.player.onVehicleStateChange = (action, vehicleId) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendVehicleAction(action, vehicleId);
      }
    };

    gta.player.onVehicleSeatAction = (action, vehicleId, seatIndex) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendVehicleSeatAction({ action, vehicleId, seatIndex });
      }
    };

    gta.player.onWorldInteractAction = (action, objectId, slotIndex) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendWorldInteract({ action, objectId, slotIndex });
      }
    };

    gta.player.onPlayerAction = (action, active, targetNpcId) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        const protoAction = action === 'strike' ? 'strike' : active ? 'guard_start' : 'guard_end';
        mpClientRef.current.sendPlayerAction({ action: protoAction, targetNpcId });
      }
    };

    gta.player.onRequestRespawn = () => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendPlayerRespawn();
      }
    };

    gta.onDriverSnapshotEmit = (snap) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendVehicleSnapshot(snap);
      }
    };

    gta.player.onDoorToggled = (doorId) => {
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        mpClientRef.current.sendDoorToggle(doorId);
      }
    };

    gta.onStatsUpdate = (stats) => {
      setPlayerStats(stats);
      setPlayerPos({
        x: gta.player.playerPosition.x,
        z: gta.player.playerPosition.z,
        heading: gta.player.playerHeading,
      });
      if (sessionModeRef.current === 'multiplayer' && mpClientRef.current?.isConnected()) {
        setRemoteMapPlayers(gta.remotePlayers.getRemotePositions());
      } else {
        setRemoteMapPlayers((prev) => (prev.length > 0 ? [] : prev));
      }
    };

    gta.onPerformanceUpdate = (snap) => {
      setPerfSnapshot(snap);
    };

    gta.onSimulationTick = (dt) => {
      // Strictly skip all multiplayer logic in Single-Player so 100% local device loop runs untouched
      if (sessionModeRef.current !== 'multiplayer') return;
      const mp = mpClientRef.current;
      if (!mp || !mp.isConnected()) return;

      if (
        gta.gameMode === 'playing' &&
        !gta.player.inVehicle &&
        !gta.player.activeInteractable &&
        gta.player.health.isActive
      ) {
        const input = gta.player.getNetworkInputState();
        const pos = gta.player.playerPosition;
        mp.recordLocalInput(input.moveX, input.moveZ, input.yaw, input.flags, pos.x, pos.y, pos.z);
      }
      mp.tickNetwork(dt);
    };

    return () => {
      void mpClientRef.current?.leaveRoom();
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
      } else if (e.code === 'F9') {
        e.preventDefault();
        setDiagnosticsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gameMode, settingsOpen, lobbyOpen]);

  // Poll developer-only multiplayer diagnostics ONLY while panel is explicitly open (zero idle overhead)
  useEffect(() => {
    if (!diagnosticsOpen) {
      setDiagSnapshot(null);
      return;
    }
    const updateDiag = () => {
      if (gtaSceneRef.current) {
        setDiagSnapshot(gtaSceneRef.current.getMultiplayerDiagnostics());
      }
    };
    updateDiag();
    const timer = window.setInterval(updateDiag, 250);
    return () => window.clearInterval(timer);
  }, [diagnosticsOpen]);

  const refreshMultiplayerState = useCallback(async () => {
    const mp = getOrCreateMultiplayerClient();
    if (!mp) return;
    setIsLoadingRooms(true);
    setServerOnline(null);
    setServerStatusHint(null);
    try {
      const health = await mp.checkHealth();
      // Ignore stale responses if user already switched to Single-Player
      if (!lobbyOpenRef.current && sessionModeRef.current === 'singleplayer') return;
      setServerOnline(health.online);
      setServerStatusHint(health.reason ?? null);
      if (health.online) {
        const rooms = await mp.fetchPublicRooms();
        if (!lobbyOpenRef.current && sessionModeRef.current === 'singleplayer') return;
        setPublicRooms(rooms);
      } else {
        setPublicRooms([]);
      }
    } catch {
      if (!lobbyOpenRef.current && sessionModeRef.current === 'singleplayer') return;
      setServerOnline(false);
      setPublicRooms([]);
    } finally {
      setIsLoadingRooms(false);
    }
  }, [getOrCreateMultiplayerClient]);

  // Disconnect & purge ALL multiplayer state so Single-Player runs 100% on local device resources
  const ensureLocalSinglePlayerIsolation = useCallback(() => {
    if (mpClientRef.current) {
      void mpClientRef.current.leaveRoom();
    }
    gtaSceneRef.current?.setSimulationMode('OFFLINE');
    gtaSceneRef.current?.updateNetworkTelemetry({
      pingMs: 0,
      jitterMs: 0,
      serverTickHz: 0,
      serverPatchHz: 0,
      snapshotAgeMs: 0,
      interpDelayMs: 0,
      ackDelayMs: 0,
      correctionCount: 0,
      reconnectCount: 0,
      wsBufferedBytes: 0,
      rxKbps: 0,
      txKbps: 0,
      remotePlayers: 0,
      connectionStatus: 'offline',
    });
    sessionModeRef.current = 'singleplayer';
    setSessionMode('singleplayer');
    setActiveLobby(null);
    setRemoteMapPlayers([]);
    setConnectionStatus('offline');
    setMpError(null);
    setIsLoadingRooms(false);
  }, []);

  const handleStartSinglePlayer = useCallback(() => {
    ensureLocalSinglePlayerIsolation();
    setLobbyOpen(false);
    setGameMode('playing');
    gtaSceneRef.current?.setControlMode(controlMode);
    gtaSceneRef.current?.setGameMode('playing');
  }, [controlMode, ensureLocalSinglePlayerIsolation]);

  const handleOpenMultiplayer = useCallback(
    (tab: 'browse' | 'create' | 'join' = 'browse') => {
      lobbyOpenRef.current = true;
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

  const handleCloseLobby = useCallback(() => {
    lobbyOpenRef.current = false;
    setLobbyOpen(false);
    // If not connected to an online room, cancel any pending Render health/room fetch immediately
    if (sessionModeRef.current !== 'multiplayer' && !mpClientRef.current?.isConnected()) {
      mpClientRef.current?.abortPendingRequests();
      setIsLoadingRooms(false);
    }
  }, []);

  const handleQuickJoin = useCallback(async () => {
    const mp = getOrCreateMultiplayerClient();
    if (!mp) return;
    lobbyOpenRef.current = true;
    setLobbyTab('browse');
    setLobbyOpen(true);
    setMpError(null);
    try {
      await mp.quickJoin(username, activeCharacter);
      if (mp.isConnected()) {
        sessionModeRef.current = 'multiplayer';
        setSessionMode('multiplayer');
      }
    } catch (err) {
      setMpError(err instanceof Error ? err.message : 'Quick Join failed');
      if (lobbyOpenRef.current) {
        void refreshMultiplayerState();
      }
    }
  }, [username, activeCharacter, getOrCreateMultiplayerClient, refreshMultiplayerState]);

  const handleCreateRoom = useCallback(
    async (opts: { roomName: string; isPrivate: boolean; maxPlayers: number }) => {
      const mp = getOrCreateMultiplayerClient();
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
        if (mp.isConnected()) {
          sessionModeRef.current = 'multiplayer';
          setSessionMode('multiplayer');
        }
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to create room');
      }
    },
    [username, activeCharacter, getOrCreateMultiplayerClient]
  );

  const handleJoinRoomById = useCallback(
    async (roomId: string) => {
      const mp = getOrCreateMultiplayerClient();
      if (!mp) return;
      setMpError(null);
      try {
        await mp.joinRoomById(roomId, username, activeCharacter);
        if (mp.isConnected()) {
          sessionModeRef.current = 'multiplayer';
          setSessionMode('multiplayer');
        }
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to join room');
      }
    },
    [username, activeCharacter, getOrCreateMultiplayerClient]
  );

  const handleJoinRoomByCode = useCallback(
    async (code: string) => {
      const mp = getOrCreateMultiplayerClient();
      if (!mp) return;
      setMpError(null);
      try {
        await mp.joinRoomByCode(code, username, activeCharacter);
        if (mp.isConnected()) {
          sessionModeRef.current = 'multiplayer';
          setSessionMode('multiplayer');
        }
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Failed to join room with code');
      }
    },
    [username, activeCharacter, getOrCreateMultiplayerClient]
  );

  const handleEnterMultiplayerWorld = useCallback(() => {
    sessionModeRef.current = 'multiplayer';
    setSessionMode('multiplayer');
    const sid = mpClientRef.current?.getSessionId() ?? 'local';
    gtaSceneRef.current?.setSimulationMode('ONLINE', sid);
    setLobbyOpen(false);
    setGameMode('playing');
    gtaSceneRef.current?.setControlMode(controlMode);
    gtaSceneRef.current?.setGameMode('playing');
    gameAudio.playMissionSuccess();
  }, [controlMode]);

  const handleLeaveRoom = useCallback(async () => {
    await mpClientRef.current?.leaveRoom();
    gtaSceneRef.current?.setSimulationMode('OFFLINE');
    sessionModeRef.current = 'singleplayer';
    setSessionMode('singleplayer');
    setActiveLobby(null);
    setRemoteMapPlayers([]);
    if (lobbyOpenRef.current) {
      void refreshMultiplayerState();
    }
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
    ensureLocalSinglePlayerIsolation();
    setGameMode('title');
    gtaSceneRef.current?.setGameMode('title');
  };

  const handleTeleportPlayer = (x: number, z: number) => {
    // Fast travel is Single-Player only (in Multiplayer, GPS sets a waypoint instead)
    if (sessionModeRef.current === 'multiplayer') return;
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

  // Stable mobile control callbacks (vehicle & door network sync is now driven centrally by PlayerController callbacks)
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

  const handleSelectVehicleSeat = useCallback((seatIndex: number) => {
    gtaSceneRef.current?.player.triggerSelectVehicleSeat(seatIndex);
  }, []);

  const handleSwitchVehicleSeat = useCallback(() => {
    gtaSceneRef.current?.player.triggerEnterPassengerOrSwitchSeat();
  }, []);

  const handleWorldInteract = useCallback(() => {
    gtaSceneRef.current?.player.triggerWorldInteract();
  }, []);

  const handleActionStrike = useCallback(() => {
    gtaSceneRef.current?.player.triggerActionStrike();
  }, []);

  const handleActionGuard = useCallback((active: boolean) => {
    gtaSceneRef.current?.player.setActionGuard(active);
  }, []);

  const handleRespawnPlayer = useCallback(() => {
    gtaSceneRef.current?.player.requestRespawn();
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
    if (next) {
      setActiveCharacter(next);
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
            onSelectVehicleSeat={handleSelectVehicleSeat}
            onSwitchVehicleSeat={handleSwitchVehicleSeat}
            onWorldInteract={handleWorldInteract}
            onRespawnPlayer={handleRespawnPlayer}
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
            remotePlayers={sessionMode === 'multiplayer' ? remoteMapPlayers : []}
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
              onSwitchVehicleSeat={handleSwitchVehicleSeat}
              onWorldInteract={handleWorldInteract}
              onActionStrike={handleActionStrike}
              onActionGuard={handleActionGuard}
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
        remotePlayers={sessionMode === 'multiplayer' ? remoteMapPlayers : []}
        isMultiplayer={sessionMode === 'multiplayer'}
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

      {/* 4B. Developer-Only Multiplayer Vehicle Sync Diagnostics (off by default, F9 / Settings) */}
      {diagnosticsOpen && diagSnapshot && (
        <MultiplayerDiagnosticsPanel
          snapshot={diagSnapshot}
          onClose={() => setDiagnosticsOpen(false)}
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
        showDiagnostics={diagnosticsOpen}
        onToggleDiagnostics={() => setDiagnosticsOpen((prev) => !prev)}
      />

      {/* 6. Online Multiplayer Lobby, Room Browser & Moderation Modal */}
      <MultiplayerLobbyModal
        isOpen={lobbyOpen}
        initialTab={lobbyTab}
        onClose={handleCloseLobby}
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
