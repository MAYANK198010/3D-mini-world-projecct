/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Users,
  Plus,
  KeyRound,
  RefreshCw,
  Play,
  LogOut,
  Lock,
  Unlock,
  Copy,
  Check,
  ShieldAlert,
  Ban,
  WifiOff,
  Zap,
  X,
} from 'lucide-react';
import { ConnectionStatus, LobbyPlayerInfo, RoomListing } from '../types';
import { DEFAULT_ROOM_MAX_PLAYERS, HARD_ROOM_MAX_PLAYERS } from '../shared/protocol';

export interface ActiveLobbyState {
  roomId: string;
  roomName: string;
  roomCode: string;
  isPrivate: boolean;
  isLocked: boolean;
  maxPlayers: number;
  hostSessionId: string;
  localSessionId: string;
  players: LobbyPlayerInfo[];
}

interface MultiplayerLobbyModalProps {
  isOpen: boolean;
  initialTab?: 'browse' | 'create' | 'join';
  onClose: () => void;
  username: string;
  onChangeUsername: (name: string) => void;
  connectionStatus: ConnectionStatus;
  errorMessage: string | null;
  serverOnline: boolean | null;
  serverStatusHint: string | null;
  publicRooms: RoomListing[];
  isLoadingRooms: boolean;
  activeLobby: ActiveLobbyState | null;
  blockedIds: string[];
  onRefreshRooms: () => void;
  onQuickJoin: () => void;
  onCreateRoom: (opts: { roomName: string; isPrivate: boolean; maxPlayers: number }) => void;
  onJoinRoomById: (roomId: string) => void;
  onJoinRoomByCode: (code: string) => void;
  onEnterMultiplayerWorld: () => void;
  onLeaveRoom: () => void;
  onPlaySinglePlayerFallback: () => void;
  onKickPlayer: (sessionId: string) => void;
  onToggleRoomLock: (locked: boolean) => void;
  onToggleBlockPlayer: (sessionId: string) => void;
  onReportPlayer: (sessionId: string) => void;
}

export const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  isOpen,
  initialTab = 'browse',
  onClose,
  username,
  onChangeUsername,
  connectionStatus,
  errorMessage,
  serverOnline,
  serverStatusHint,
  publicRooms,
  isLoadingRooms,
  activeLobby,
  blockedIds,
  onRefreshRooms,
  onQuickJoin,
  onCreateRoom,
  onJoinRoomById,
  onJoinRoomByCode,
  onEnterMultiplayerWorld,
  onLeaveRoom,
  onPlaySinglePlayerFallback,
  onKickPlayer,
  onToggleRoomLock,
  onToggleBlockPlayer,
  onReportPlayer,
}) => {
  const [tab, setTab] = useState<'browse' | 'create' | 'join'>(initialTab);
  const [roomName, setRoomName] = useState('VGrand Open World');
  const [isPrivate, setIsPrivate] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(DEFAULT_ROOM_MAX_PLAYERS);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, isOpen]);

  if (!isOpen) return null;

  const isHost = Boolean(activeLobby && activeLobby.hostSessionId === activeLobby.localSessionId);
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  const handleCopyCode = () => {
    if (!activeLobby?.roomCode) return;
    navigator.clipboard?.writeText(activeLobby.roomCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Online Multiplayer Lobby"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-sm p-3 sm:p-5 pointer-events-auto"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-950 border border-slate-700/90 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-black tracking-wider uppercase leading-none">
                {activeLobby ? activeLobby.roomName : 'VGrand Online Multiplayer'}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {activeLobby
                  ? `${activeLobby.players.length} / ${activeLobby.maxPlayers} Players · ${
                      activeLobby.isPrivate ? 'Private Room' : 'Public Room'
                    }`
                  : `Authoritative 30 Hz Open World · Up to ${HARD_ROOM_MAX_PLAYERS} Players Per Room · Single-Player Runs 100% Locally`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Multiplayer"
            className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Checking / Cold-Starting Render Free Notice */}
          {isLoadingRooms && serverOnline === null && !activeLobby && (
            <div className="rounded-xl bg-sky-950/50 border border-sky-500/40 p-3 flex items-center justify-between gap-3 text-sky-200">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
                <span>Connecting to multiplayer server (Render Free may take 15–45s to wake)...</span>
              </div>
              <button
                type="button"
                onClick={onPlaySinglePlayerFallback}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase tracking-wider text-[10px] cursor-pointer"
              >
                Play Single-Player
              </button>
            </div>
          )}

          {/* Server Offline / Error Notice + Guaranteed Single-Player Fallback */}
          {(serverOnline === false || errorMessage) && (
            <div className="rounded-xl bg-amber-950/50 border border-amber-500/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold text-amber-200">
                    {errorMessage || 'Multiplayer Backend Unavailable'}
                  </div>
                  {serverStatusHint && <div className="text-[11px] text-amber-300/80">{serverStatusHint}</div>}
                </div>
              </div>
              <button
                type="button"
                onClick={onPlaySinglePlayerFallback}
                className="shrink-0 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase tracking-wider text-[11px] cursor-pointer"
              >
                Play Single-Player
              </button>
            </div>
          )}

          {/* ACTIVE LOBBY VIEW */}
          {activeLobby ? (
            <div className="space-y-4">
              {/* Room Code & Host Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="text-slate-400 uppercase font-bold tracking-wider">Room Code:</span>
                  <span className="font-mono font-black text-base tracking-[0.22em] text-amber-300">
                    {activeLobby.roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => onToggleRoomLock(!activeLobby.isLocked)}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 border cursor-pointer ${
                      activeLobby.isLocked
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                        : 'bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    {activeLobby.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{activeLobby.isLocked ? 'Room Locked' : 'Lock Room'}</span>
                  </button>
                )}
              </div>

              {/* Player Roster */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Connected Players ({activeLobby.players.length}/{activeLobby.maxPlayers})
                </div>
                <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                  {activeLobby.players.map((p) => {
                    const isBlocked = blockedIds.includes(p.sessionId);
                    return (
                      <div key={p.sessionId} className="flex items-center justify-between px-3.5 py-2.5 gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                          <span className="font-bold text-white truncate">
                            {p.name} {p.isLocal ? '(You)' : ''}
                          </span>
                          {p.isHost && (
                            <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              HOST
                            </span>
                          )}
                          <span className="text-[10px] uppercase text-slate-400">{p.skin}</span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[11px] text-slate-400 mr-1">
                            {p.pingMs > 0 ? `${p.pingMs}ms` : '—'}
                          </span>
                          {!p.isLocal && (
                            <>
                              <button
                                type="button"
                                onClick={() => onToggleBlockPlayer(p.sessionId)}
                                title={isBlocked ? 'Unblock Player' : 'Block Player'}
                                className={`p-1.5 rounded-md border cursor-pointer ${
                                  isBlocked
                                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onReportPlayer(p.sessionId)}
                                title="Report Player"
                                className="p-1.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 hover:text-amber-300 cursor-pointer"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                              </button>
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => onKickPlayer(p.sessionId)}
                                  className="px-2 py-1 rounded-md bg-rose-600/85 hover:bg-rose-500 text-white font-bold text-[10px] uppercase cursor-pointer"
                                >
                                  Kick
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Lobby Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-rose-400" />
                  <span>Leave Room</span>
                </button>

                <button
                  type="button"
                  onClick={onEnterMultiplayerWorld}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black uppercase tracking-wider flex items-center gap-2 shadow-xl cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Enter Open World</span>
                </button>
              </div>
            </div>
          ) : (
            /* ROOM DISCOVERY / CREATE / JOIN CODE VIEW */
            <>
              {/* Guest Username */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label className="font-bold uppercase tracking-wider text-slate-300 shrink-0">
                  Player Name
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={username}
                  onChange={(e) => onChangeUsername(e.target.value)}
                  placeholder="Enter display name..."
                  className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2 text-white font-bold focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onQuickJoin}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>{isBusy ? 'Connecting...' : 'Quick Join'}</span>
                </button>
              </div>

              {/* Tabs */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setTab('browse')}
                  className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'browse' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Public Rooms</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('create')}
                  className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'create' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Room</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('join')}
                  className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === 'join' ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Join Code</span>
                </button>
              </div>

              {tab === 'browse' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 font-bold uppercase tracking-wider">
                      Active Public Sessions ({publicRooms.length})
                    </span>
                    <button
                      type="button"
                      onClick={onRefreshRooms}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRooms ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {publicRooms.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-slate-400 space-y-2">
                      <div>No public rooms active right now.</div>
                      <div className="text-[11px] text-slate-500">
                        Use Quick Join or Create Room to start a new 30 Hz world session.
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                      {publicRooms.map((r) => (
                        <div key={r.roomId} className="flex items-center justify-between px-4 py-3 gap-3">
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{r.name}</div>
                            <div className="text-[11px] text-slate-400">
                              Host: {r.hostName} · {r.players}/{r.maxPlayers} players
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy || r.players >= r.maxPlayers}
                            onClick={() => onJoinRoomById(r.roomId)}
                            className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-black uppercase text-[11px] cursor-pointer"
                          >
                            {r.players >= r.maxPlayers ? 'Full' : 'Join'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'create' && (
                <div className="space-y-3.5 rounded-xl bg-slate-900/60 border border-slate-800 p-4">
                  <div className="space-y-1">
                    <label className="font-bold uppercase tracking-wider text-slate-300">Room Name</label>
                    <input
                      type="text"
                      maxLength={28}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="font-bold uppercase tracking-wider text-slate-300">
                        Max Players ({maxPlayers})
                      </label>
                      <input
                        type="range"
                        min={2}
                        max={HARD_ROOM_MAX_PLAYERS}
                        step={1}
                        value={maxPlayers}
                        onChange={(e) => setMaxPlayers(Number(e.target.value))}
                        className="w-full accent-emerald-400 cursor-pointer"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsPrivate(!isPrivate)}
                      className={`flex items-center justify-between px-3.5 py-2 rounded-lg border cursor-pointer ${
                        isPrivate
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-slate-950 border-slate-700 text-slate-300'
                      }`}
                    >
                      <span className="font-bold flex items-center gap-1.5">
                        {isPrivate ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        <span>{isPrivate ? 'Private (Code Only)' : 'Public Discovery'}</span>
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onCreateRoom({ roomName, isPrivate, maxPlayers })}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black uppercase tracking-wider cursor-pointer"
                  >
                    {isBusy ? 'Creating Room...' : 'Create & Open Lobby'}
                  </button>
                </div>
              )}

              {tab === 'join' && (
                <div className="space-y-3 rounded-xl bg-slate-900/60 border border-slate-800 p-4">
                  <label className="font-bold uppercase tracking-wider text-slate-300 block">
                    Enter 6-Character Room Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="e.g. K7M4QX"
                      className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-white font-mono font-black tracking-[0.25em] uppercase focus:outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={isBusy || joinCode.trim().length < 4}
                      onClick={() => onJoinRoomByCode(joinCode)}
                      className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-black uppercase tracking-wider cursor-pointer"
                    >
                      Join
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
