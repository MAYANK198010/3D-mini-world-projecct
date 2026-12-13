/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowUp,
  Flame,
  Volume2,
  DoorOpen,
  Car,
  LogOut,
  Zap,
  RotateCcw,
  RotateCw,
  Armchair,
  BedDouble,
  Swords,
  Shield,
  Users,
} from 'lucide-react';
import { PlayerStats } from '../types';

interface MobileControlsProps {
  stats: PlayerStats;
  isPortrait: boolean;
  onJoystickChange: (x: number, y: number) => void;
  onKeyChange: (code: string, active: boolean) => void;
  onSprintToggle: (active: boolean) => void;
  onJump: () => void;
  onEnterExitVehicle: () => void;
  onSwitchVehicleSeat?: () => void;
  onWorldInteract?: () => void;
  onActionStrike?: () => void;
  onActionGuard?: (active: boolean) => void;
  onDoorInteract: () => void;
  onHorn: () => void;
}

interface HoldButtonProps {
  onHoldChange: (active: boolean) => void;
  className?: string;
  activeClassName?: string;
  ariaLabel: string;
  children: React.ReactNode;
}

/**
 * Multi-touch safe Hold button.
 * Keeps callback in a ref so frequent HUD stats re-renders NEVER cancel an actively held button,
 * and attaches window pointerup/pointercancel fallbacks so fingers never get stuck.
 */
const HoldTouchButton: React.FC<HoldButtonProps> = ({
  onHoldChange,
  className = '',
  activeClassName = '',
  ariaLabel,
  children,
}) => {
  const [pressed, setPressed] = useState(false);
  const activePointersRef = useRef<Set<number>>(new Set());
  const onHoldChangeRef = useRef(onHoldChange);
  onHoldChangeRef.current = onHoldChange;

  useEffect(() => {
    const handleWindowRelease = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size === 0) {
        setPressed(false);
        onHoldChangeRef.current(false);
      }
    };

    const handleBlur = () => {
      if (activePointersRef.current.size === 0) return;
      activePointersRef.current.clear();
      setPressed(false);
      onHoldChangeRef.current(false);
    };

    window.addEventListener('pointerup', handleWindowRelease);
    window.addEventListener('pointercancel', handleWindowRelease);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('pointerup', handleWindowRelease);
      window.removeEventListener('pointercancel', handleWindowRelease);
      window.removeEventListener('blur', handleBlur);
      if (activePointersRef.current.size > 0) {
        activePointersRef.current.clear();
        onHoldChangeRef.current(false);
      }
    };
  }, []);

  const releasePointer = (pointerId: number) => {
    if (!activePointersRef.current.has(pointerId)) return;
    activePointersRef.current.delete(pointerId);
    if (activePointersRef.current.size === 0) {
      setPressed(false);
      onHoldChangeRef.current(false);
    }
  };

  return (
    <button
      type="button"
      data-touch-control="true"
      aria-label={ariaLabel}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        const wasEmpty = activePointersRef.current.size === 0;
        activePointersRef.current.add(e.pointerId);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Window pointerup fallback handles uncaptured pointers cleanly
        }
        if (wasEmpty) {
          setPressed(true);
          onHoldChangeRef.current(true);
        }
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        releasePointer(e.pointerId);
      }}
      onPointerCancel={(e) => {
        e.stopPropagation();
        releasePointer(e.pointerId);
      }}
      onLostPointerCapture={(e) => {
        releasePointer(e.pointerId);
      }}
      className={`touch-none select-none [-webkit-touch-callout:none] [-webkit-user-select:none] transition-transform duration-75 flex flex-col items-center justify-center ${
        pressed ? `scale-95 ${activeClassName}` : ''
      } ${className}`}
    >
      {children}
    </button>
  );
};

interface SteeringPadProps {
  isPortrait: boolean;
  onSteerKeys: (left: boolean, right: boolean) => void;
}

/**
 * Dual Left / Right steering buttons with seamless thumb-slide support:
 * Tap LEFT or RIGHT for instant steering, OR slide your thumb straight across from LEFT to RIGHT
 * without lifting your finger for effortless chicane and corner control.
 */
const SteeringPad: React.FC<SteeringPadProps> = ({ isPortrait, onSteerKeys }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pointerDirRef = useRef<Map<number, 'left' | 'right' | 'center'>>(new Map());
  const onSteerKeysRef = useRef(onSteerKeys);
  onSteerKeysRef.current = onSteerKeys;

  const [activeState, setActiveState] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const lastEmittedRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  const syncDirectionState = () => {
    let left = false;
    let right = false;
    pointerDirRef.current.forEach((dir) => {
      if (dir === 'left') left = true;
      if (dir === 'right') right = true;
    });

    if (left !== lastEmittedRef.current.left || right !== lastEmittedRef.current.right) {
      lastEmittedRef.current = { left, right };
      setActiveState({ left, right });
      onSteerKeysRef.current(left, right);
    }
  };

  const classifyClientX = (clientX: number): 'left' | 'right' | 'center' => {
    const el = containerRef.current;
    if (!el) return 'center';
    const rect = el.getBoundingClientRect();
    const rel = (clientX - rect.left) / Math.max(1, rect.width);
    if (rel < 0.46) return 'left';
    if (rel > 0.54) return 'right';
    return 'center';
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!pointerDirRef.current.has(e.pointerId)) return;
      const dir = classifyClientX(e.clientX);
      pointerDirRef.current.set(e.pointerId, dir);
      syncDirectionState();
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDirRef.current.has(e.pointerId)) return;
      pointerDirRef.current.delete(e.pointerId);
      syncDirectionState();
    };

    const handleBlur = () => {
      if (pointerDirRef.current.size === 0) return;
      pointerDirRef.current.clear();
      syncDirectionState();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('blur', handleBlur);
      if (pointerDirRef.current.size > 0 || lastEmittedRef.current.left || lastEmittedRef.current.right) {
        pointerDirRef.current.clear();
        lastEmittedRef.current = { left: false, right: false };
        onSteerKeysRef.current(false, false);
      }
    };
  }, []);

  const handlePadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const dir = classifyClientX(e.clientX);
    pointerDirRef.current.set(e.pointerId, dir);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Window listeners handle release cleanly
    }
    syncDirectionState();
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDirRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    const dir = classifyClientX(e.clientX);
    pointerDirRef.current.set(e.pointerId, dir);
    syncDirectionState();
  };

  const handlePadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDirRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    pointerDirRef.current.delete(e.pointerId);
    syncDirectionState();
  };

  const btnSize = isPortrait ? 'w-[70px] h-[66px]' : 'w-[84px] h-[76px]';

  return (
    <div
      ref={containerRef}
      data-touch-control="true"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePadPointerDown}
      onPointerMove={handlePadPointerMove}
      onPointerUp={handlePadPointerUp}
      onPointerCancel={handlePadPointerUp}
      onLostPointerCapture={handlePadPointerUp}
      className={`touch-none select-none [-webkit-touch-callout:none] [-webkit-user-select:none] flex items-center ${
        isPortrait ? 'gap-2.5' : 'gap-3.5'
      }`}
    >
      <div
        role="button"
        aria-label="Steer Left"
        className={`${btnSize} pointer-events-none rounded-2xl border-2 text-white shadow-2xl transition-transform duration-75 flex flex-col items-center justify-center ${
          activeState.left
            ? 'scale-95 bg-sky-500/90 border-sky-200 shadow-[0_0_22px_rgba(56,189,248,0.6)]'
            : 'bg-slate-950/82 border-slate-400/50'
        }`}
      >
        <ChevronLeft className={isPortrait ? 'w-7 h-7 stroke-[2.5]' : 'w-8 h-8 stroke-[2.5]'} />
        <span className="text-[10px] font-black tracking-widest uppercase -mt-0.5">LEFT</span>
      </div>

      <div
        role="button"
        aria-label="Steer Right"
        className={`${btnSize} pointer-events-none rounded-2xl border-2 text-white shadow-2xl transition-transform duration-75 flex flex-col items-center justify-center ${
          activeState.right
            ? 'scale-95 bg-sky-500/90 border-sky-200 shadow-[0_0_22px_rgba(56,189,248,0.6)]'
            : 'bg-slate-950/82 border-slate-400/50'
        }`}
      >
        <ChevronRight className={isPortrait ? 'w-7 h-7 stroke-[2.5]' : 'w-8 h-8 stroke-[2.5]'} />
        <span className="text-[10px] font-black tracking-widest uppercase -mt-0.5">RIGHT</span>
      </div>
    </div>
  );
};

interface VirtualJoystickProps {
  label: string;
  compact: boolean;
  onChange: (x: number, y: number) => void;
}

const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ label, compact, onChange }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const maxRadius = compact ? 36 : 42;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy, active: true });
    onChangeRef.current(dx / maxRadius, -dy / maxRadius);
  };

  useEffect(() => {
    const handleWindowRelease = (e: PointerEvent) => {
      if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
      pointerIdRef.current = null;
      setKnob({ x: 0, y: 0, active: false });
      onChangeRef.current(0, 0);
    };

    const handleBlur = () => {
      if (pointerIdRef.current === null) return;
      pointerIdRef.current = null;
      setKnob({ x: 0, y: 0, active: false });
      onChangeRef.current(0, 0);
    };

    window.addEventListener('pointerup', handleWindowRelease);
    window.addEventListener('pointercancel', handleWindowRelease);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('pointerup', handleWindowRelease);
      window.removeEventListener('pointercancel', handleWindowRelease);
      window.removeEventListener('blur', handleBlur);
      pointerIdRef.current = null;
      onChangeRef.current(0, 0);
    };
  }, []);

  const release = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
    if (pointerIdRef.current === null) return;
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChangeRef.current(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        ref={baseRef}
        data-touch-control="true"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (pointerIdRef.current !== null) return;
          pointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Window listener fallback handles release
          }
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== pointerIdRef.current) return;
          e.stopPropagation();
          e.preventDefault();
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={() => release()}
        className={`relative ${
          compact ? 'w-[112px] h-[112px]' : 'w-[124px] h-[124px]'
        } rounded-full touch-none select-none [-webkit-touch-callout:none] flex items-center justify-center transition-colors ${
          knob.active
            ? 'bg-slate-900/82 border-2 border-emerald-400/75 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
            : 'bg-slate-950/76 border-2 border-slate-400/45'
        }`}
      >
        <span className="absolute top-1.5 text-[9px] font-bold text-white/35">▲</span>
        <span className="absolute bottom-1.5 text-[9px] font-bold text-white/35">▼</span>
        <span className="absolute left-2 text-[9px] font-bold text-white/35">◄</span>
        <span className="absolute right-2 text-[9px] font-bold text-white/35">►</span>

        <div
          className={`${
            compact ? 'w-11 h-11' : 'w-12 h-12'
          } rounded-full pointer-events-none flex items-center justify-center shadow-xl border-2 ${
            knob.active
              ? 'bg-emerald-400/90 border-white text-slate-950'
              : 'bg-white/25 border-white/60 text-white'
          }`}
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        >
          <div className="w-2.5 h-2.5 rounded-full bg-white/80" />
        </div>
      </div>
      <span className="text-[9px] font-bold uppercase tracking-widest text-white/65 drop-shadow">
        {label}
      </span>
    </div>
  );
};

export const MobileControls: React.FC<MobileControlsProps> = ({
  stats,
  isPortrait,
  onJoystickChange,
  onKeyChange,
  onSprintToggle,
  onJump,
  onEnterExitVehicle,
  onSwitchVehicleSeat,
  onWorldInteract,
  onActionStrike,
  onActionGuard,
  onDoorInteract,
  onHorn,
}) => {
  const [sprintLocked, setSprintLocked] = useState(false);
  const lastVehicleToggleAt = useRef<number>(0);

  const onJoystickChangeRef = useRef(onJoystickChange);
  onJoystickChangeRef.current = onJoystickChange;
  const onKeyChangeRef = useRef(onKeyChange);
  onKeyChangeRef.current = onKeyChange;
  const onSprintToggleRef = useRef(onSprintToggle);
  onSprintToggleRef.current = onSprintToggle;

  // Release any latched vehicle/sprint inputs cleanly ONLY when actually switching between foot/car/helo
  useEffect(() => {
    onJoystickChangeRef.current(0, 0);
    onKeyChangeRef.current('KeyW', false);
    onKeyChangeRef.current('KeyS', false);
    onKeyChangeRef.current('KeyA', false);
    onKeyChangeRef.current('KeyD', false);
    onKeyChangeRef.current('KeyQ', false);
    onKeyChangeRef.current('KeyE', false);
    onKeyChangeRef.current('KeyC', false);
    onKeyChangeRef.current('Space', false);
    onKeyChangeRef.current('ShiftLeft', false);
    if (stats.inVehicle) {
      setSprintLocked(false);
      onSprintToggleRef.current(false);
    }
  }, [stats.inVehicle, stats.vehicleType]);

  // Cleanly release Dive / Surface keys when stepping back onto dry land
  useEffect(() => {
    if (!stats.isSwimming) {
      onKeyChangeRef.current('KeyC', false);
      onKeyChangeRef.current('Space', false);
    }
  }, [stats.isSwimming]);

  const handleSafeEnterExit = () => {
    const now = performance.now();
    if (now - lastVehicleToggleAt.current < 320) return;
    lastVehicleToggleAt.current = now;
    onEnterExitVehicle();
  };

  if (stats.isActive === false) {
    return null;
  }

  const isPassenger = stats.inVehicle && stats.vehicleSeatRole === 'passenger';
  const isHelo = stats.inVehicle && !isPassenger && stats.vehicleType === 'helicopter';
  const isDriving = stats.inVehicle && !isPassenger && !isHelo;
  const isSeatedOrResting = !stats.inVehicle && Boolean(stats.activeInteractable);
  const isSwimming = !stats.inVehicle && !isSeatedOrResting && Boolean(stats.isSwimming);
  const isBoat = stats.vehicleType === 'boat';
  const isBike = stats.vehicleType === 'bike';

  // Keep controls comfortably above Android/iOS bottom navigation bars
  const bottomOffset = isPortrait
    ? 'max(22px, env(safe-area-inset-bottom))'
    : 'max(14px, env(safe-area-inset-bottom))';
  const sideInsetLeft = isPortrait
    ? 'max(12px, env(safe-area-inset-left))'
    : 'max(16px, env(safe-area-inset-left))';
  const sideInsetRight = isPortrait
    ? 'max(12px, env(safe-area-inset-right))'
    : 'max(16px, env(safe-area-inset-right))';

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none">
      {/* ================= LEFT THUMB ZONE ================= */}
      {!isPassenger && !isSeatedOrResting && (
        <div
          className="fixed pointer-events-auto flex items-end"
          style={{ left: sideInsetLeft, bottom: bottomOffset }}
        >
          {isDriving ? (
            /* Large Frosted Left / Right Steering Pads with Smooth Thumb-Slide Support */
            <SteeringPad
              isPortrait={isPortrait}
              onSteerKeys={(left, right) => {
                onKeyChange('KeyA', left);
                onKeyChange('KeyD', right);
              }}
            />
          ) : (
            /* 360° Analog Virtual Joystick for On-Foot, Swimming/Diving & Helicopter Cyclic */
            <VirtualJoystick
              label={isHelo ? 'CYCLIC' : isSwimming ? 'SWIM' : 'MOVE'}
              compact={isPortrait}
              onChange={onJoystickChange}
            />
          )}
        </div>
      )}

      {/* ================= RIGHT THUMB ZONE ================= */}
      <div
        className="fixed pointer-events-auto flex flex-col items-end gap-2.5"
        style={{ right: sideInsetRight, bottom: bottomOffset }}
      >
        {isPassenger ? (
          <div className="flex items-center gap-2">
            {onSwitchVehicleSeat && (
              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onSwitchVehicleSeat();
                }}
                className="touch-none select-none h-11 px-4 rounded-2xl bg-sky-600/95 active:scale-95 border-2 border-sky-200 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
              >
                <Users className="w-4 h-4" />
                <span>SEAT</span>
              </button>
            )}
            <button
              type="button"
              data-touch-control="true"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleSafeEnterExit();
              }}
              className="touch-none select-none h-11 px-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 active:scale-95 border border-amber-200/75 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
            >
              <LogOut className="w-4 h-4" />
              <span>EXIT</span>
            </button>
          </div>
        ) : isSeatedOrResting ? (
          <button
            type="button"
            data-touch-control="true"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onWorldInteract?.();
            }}
            className="touch-none select-none h-12 px-5 rounded-2xl bg-amber-400 active:scale-95 border-2 border-amber-100 text-slate-950 font-black text-xs tracking-wider uppercase flex items-center gap-2 shadow-2xl"
          >
            {stats.activeInteractable?.kind === 'bed' ? (
              <BedDouble className="w-4 h-4" />
            ) : (
              <Armchair className="w-4 h-4" />
            )}
            <span>{stats.activeInteractable?.kind === 'bed' ? 'WAKE UP' : 'STAND UP'}</span>
          </button>
        ) : isDriving ? (
          /* EXACT 2-COLUMN DRIVING CLUSTER MATCHING REFERENCE SCREENSHOT */
          <div className={`flex flex-col items-end ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
            {/* Row 1: Seat Switch + Horn + Orange EXIT */}
            <div className={`flex items-center ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
              {onSwitchVehicleSeat && (stats.nearbyVehicleSeatUI?.seats.length ?? 0) > 1 && (
                <button
                  type="button"
                  data-touch-control="true"
                  aria-label="Switch Seat"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onSwitchVehicleSeat();
                  }}
                  className={`touch-none select-none ${
                    isPortrait ? 'w-11 h-10' : 'w-12 h-11'
                  } rounded-2xl bg-slate-950/85 active:scale-95 border border-sky-400/50 text-sky-300 flex items-center justify-center shadow-lg transition-transform duration-75`}
                >
                  <Users className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                data-touch-control="true"
                aria-label="Horn"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onHorn();
                }}
                className={`touch-none select-none ${
                  isPortrait ? 'w-12 h-10' : 'w-14 h-11'
                } rounded-2xl bg-slate-950/85 active:scale-95 active:bg-amber-500/30 border border-slate-400/40 text-amber-400 flex items-center justify-center shadow-lg transition-transform duration-75`}
              >
                <Volume2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  handleSafeEnterExit();
                }}
                className={`touch-none select-none ${
                  isPortrait ? 'w-[76px] h-10' : 'w-[90px] h-11'
                } rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 active:scale-95 border border-amber-200/75 text-white font-black text-xs tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-xl transition-transform duration-75`}
              >
                <LogOut className="w-4 h-4" />
                <span>EXIT</span>
              </button>
            </div>

            {/* Row 2: DRIFT + BOOST / WHEEL (Cars & Bikes) */}
            {!isBoat && (
              <div className={`flex items-center ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
                <HoldTouchButton
                  ariaLabel="Drift"
                  onHoldChange={(active) => onKeyChange('Space', active)}
                  className={`${
                    isPortrait ? 'w-[68px] h-10' : 'w-[78px] h-11'
                  } rounded-2xl bg-slate-950/85 border border-slate-400/40 text-white font-black shadow-lg`}
                  activeClassName="!bg-orange-500 !border-white shadow-[0_0_18px_rgba(249,115,22,0.65)]"
                >
                  <span className="text-[11px] font-black tracking-wider uppercase">DRIFT</span>
                </HoldTouchButton>

                <HoldTouchButton
                  ariaLabel={isBike ? 'Wheelie Boost' : 'M-Boost'}
                  onHoldChange={(active) => onKeyChange('ShiftLeft', active)}
                  className={`${
                    isPortrait ? 'w-[76px] h-10' : 'w-[90px] h-11'
                  } rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 border border-amber-200/75 text-slate-950 font-black shadow-xl flex-row gap-1`}
                  activeClassName="!from-amber-300 !to-amber-400 !border-white shadow-[0_0_22px_rgba(251,191,36,0.75)]"
                >
                  <Flame className="w-4 h-4" />
                  <span className="text-[11px] font-black tracking-wider uppercase">
                    {isBike ? 'WHEEL' : 'BOOST'}
                  </span>
                </HoldTouchButton>
              </div>
            )}

            {/* Row 3: Primary Crimson BRAKE + Tall Emerald GAS Pedals */}
            <div className={`flex items-end ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
              <HoldTouchButton
                ariaLabel="Brake or Reverse"
                onHoldChange={(active) => onKeyChange('KeyS', active)}
                className={`${
                  isPortrait ? 'w-[72px] h-[78px]' : 'w-[84px] h-[88px]'
                } rounded-2xl bg-gradient-to-b from-rose-500 to-rose-600 border-2 border-rose-300/70 text-white shadow-xl`}
                activeClassName="!from-rose-400 !to-rose-500 !border-white shadow-[0_0_20px_rgba(244,63,94,0.65)]"
              >
                <ChevronDown className="w-7 h-7 stroke-[2.5]" />
                <span className="text-[11px] font-black tracking-wider uppercase">BRAKE</span>
              </HoldTouchButton>

              <HoldTouchButton
                ariaLabel="Accelerate"
                onHoldChange={(active) => onKeyChange('KeyW', active)}
                className={`${
                  isPortrait ? 'w-[76px] h-[94px]' : 'w-[90px] h-[108px]'
                } rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-600 border-2 border-emerald-200/80 text-white shadow-2xl`}
                activeClassName="!from-emerald-400 !to-emerald-500 !border-white !text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.7)]"
              >
                <ChevronUp className="w-8 h-8 stroke-[2.5]" />
                <span className="text-[11px] font-black tracking-wider uppercase">GAS</span>
              </HoldTouchButton>
            </div>
          </div>
        ) : isHelo ? (
          /* HELICOPTER FLIGHT CONTROLS: EXIT + Yaw L/R + Collective Up/Down */
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              data-touch-control="true"
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleSafeEnterExit();
              }}
              className="touch-none select-none h-10 px-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 active:scale-95 border border-amber-200/75 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
            >
              <LogOut className="w-4 h-4" />
              <span>EXIT</span>
            </button>

            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-2">
                <HoldTouchButton
                  ariaLabel="Yaw Left"
                  onHoldChange={(active) => onKeyChange('KeyQ', active)}
                  className="w-12 h-12 rounded-2xl bg-slate-950/75 border border-slate-400/40 text-white shadow-lg"
                  activeClassName="!bg-amber-500 !border-white !text-slate-950"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span className="text-[8px] font-black">YAW L</span>
                </HoldTouchButton>
                <HoldTouchButton
                  ariaLabel="Yaw Right"
                  onHoldChange={(active) => onKeyChange('KeyE', active)}
                  className="w-12 h-12 rounded-2xl bg-slate-950/75 border border-slate-400/40 text-white shadow-lg"
                  activeClassName="!bg-amber-500 !border-white !text-slate-950"
                >
                  <RotateCw className="w-4 h-4" />
                  <span className="text-[8px] font-black">YAW R</span>
                </HoldTouchButton>
              </div>

              <div className="flex flex-col gap-2">
                <HoldTouchButton
                  ariaLabel="Ascend"
                  onHoldChange={(active) => onKeyChange('Space', active)}
                  className="w-[68px] h-[52px] rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-600 border-2 border-emerald-200/80 text-white shadow-xl"
                  activeClassName="!from-emerald-400 !to-emerald-500 !text-slate-950"
                >
                  <ChevronUp className="w-5 h-5" />
                  <span className="text-[9px] font-black -mt-0.5">ALT UP</span>
                </HoldTouchButton>

                <HoldTouchButton
                  ariaLabel="Descend"
                  onHoldChange={(active) => onKeyChange('ShiftLeft', active)}
                  className="w-[68px] h-[52px] rounded-2xl bg-gradient-to-b from-rose-500 to-rose-600 border-2 border-rose-300/70 text-white shadow-xl"
                  activeClassName="!from-rose-400 !to-rose-500"
                >
                  <ChevronDown className="w-5 h-5" />
                  <span className="text-[9px] font-black -mt-0.5">DOWN</span>
                </HoldTouchButton>
              </div>
            </div>
          </div>
        ) : isSwimming ? (
          /* SEA SWIMMING & UNDERWATER DIVING CONTROLS: Contextual Board + Fast Swim + Surface Up + Dive Down */
          <div className="flex flex-col items-end gap-2.5">
            {stats.nearVehiclePrompt && (
              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  handleSafeEnterExit();
                }}
                className="touch-none select-none h-11 px-4 rounded-2xl bg-sky-600/95 active:scale-95 border-2 border-sky-200 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-[0_0_18px_rgba(56,189,248,0.45)]"
              >
                <Car className="w-4 h-4" />
                <span>BOARD</span>
              </button>
            )}

            <div className="flex items-end gap-2.5">
              {/* Fast Swim Toggle */}
              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const next = !sprintLocked;
                  setSprintLocked(next);
                  onSprintToggle(next);
                }}
                className={`touch-none select-none ${
                  isPortrait ? 'w-[54px] h-[54px]' : 'w-[62px] h-[62px]'
                } rounded-full border-2 font-black text-[10px] tracking-wider uppercase flex flex-col items-center justify-center shadow-xl active:scale-95 transition-colors ${
                  sprintLocked
                    ? 'bg-cyan-400 border-white text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.65)]'
                    : 'bg-slate-950/85 border-cyan-400/50 text-cyan-200'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>FAST</span>
              </button>

              {/* Stacked Surface Up & Dive Down Buttons */}
              <div className="flex flex-col gap-2">
                <HoldTouchButton
                  ariaLabel="Swim Up or Surface"
                  onHoldChange={(active) => onKeyChange('Space', active)}
                  className={`${
                    isPortrait ? 'w-[68px] h-[52px]' : 'w-[76px] h-[58px]'
                  } rounded-2xl bg-gradient-to-b from-cyan-400 to-teal-600 border-2 border-cyan-100/80 text-white shadow-xl`}
                  activeClassName="!from-cyan-300 !to-teal-500 !border-white !text-slate-950 shadow-[0_0_22px_rgba(34,211,238,0.75)]"
                >
                  <ChevronUp className="w-5 h-5 stroke-[2.6]" />
                  <span className="text-[10px] font-black tracking-wider uppercase -mt-0.5">UP</span>
                </HoldTouchButton>

                <HoldTouchButton
                  ariaLabel="Dive Underwater"
                  onHoldChange={(active) => onKeyChange('KeyC', active)}
                  className={`${
                    isPortrait ? 'w-[68px] h-[52px]' : 'w-[76px] h-[58px]'
                  } rounded-2xl bg-gradient-to-b from-blue-600 to-indigo-800 border-2 border-sky-300/75 text-white shadow-xl`}
                  activeClassName="!from-sky-500 !to-blue-700 !border-white shadow-[0_0_22px_rgba(56,189,248,0.75)]"
                >
                  <ChevronDown className="w-5 h-5 stroke-[2.6]" />
                  <span className="text-[10px] font-black tracking-wider uppercase -mt-0.5">DIVE</span>
                </HoldTouchButton>
              </div>
            </div>
          </div>
        ) : (
          /* ON-FOOT CONTROLS: Contextual Door/Sit/Rest/Enter/Pax + Action/Guard + Sprint + Jump */
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {stats.nearDoorPrompt && (
                <button
                  type="button"
                  data-touch-control="true"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onDoorInteract();
                  }}
                  className="touch-none select-none h-10 px-3.5 rounded-2xl bg-emerald-600/95 active:scale-95 border-2 border-emerald-200 text-white font-black text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
                >
                  <DoorOpen className="w-4 h-4" />
                  <span>DOOR</span>
                </button>
              )}

              {stats.nearInteractable && !stats.nearInteractable.isFull && onWorldInteract && (
                <button
                  type="button"
                  data-touch-control="true"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onWorldInteract();
                  }}
                  className="touch-none select-none h-10 px-3.5 rounded-2xl bg-amber-500/95 active:scale-95 border-2 border-amber-200 text-slate-950 font-black text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
                >
                  {stats.nearInteractable.kind === 'bed' ? (
                    <BedDouble className="w-4 h-4" />
                  ) : (
                    <Armchair className="w-4 h-4" />
                  )}
                  <span>{stats.nearInteractable.kind === 'bed' ? 'REST' : 'SIT'}</span>
                </button>
              )}

              {stats.nearVehiclePrompt && !stats.nearbyVehicleSeatUI?.isFull && (
                <button
                  type="button"
                  data-touch-control="true"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleSafeEnterExit();
                  }}
                  className="touch-none select-none h-10 px-3.5 rounded-2xl bg-sky-600/95 active:scale-95 border-2 border-sky-200 text-white font-black text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-[0_0_18px_rgba(56,189,248,0.45)]"
                >
                  <Car className="w-4 h-4" />
                  <span>{stats.nearbyVehicleSeatUI && !stats.nearbyVehicleSeatUI.hasFreeDriverSeat ? 'RIDE' : 'ENTER'}</span>
                </button>
              )}

              {stats.nearbyVehicleSeatUI?.hasFreePassengerSeat && stats.nearbyVehicleSeatUI?.hasFreeDriverSeat && onSwitchVehicleSeat && (
                <button
                  type="button"
                  data-touch-control="true"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onSwitchVehicleSeat();
                  }}
                  className="touch-none select-none h-10 px-3 rounded-2xl bg-emerald-700/95 active:scale-95 border border-emerald-300/75 text-white font-black text-[10px] tracking-wider uppercase flex items-center gap-1 shadow-lg"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>PAX</span>
                </button>
              )}
            </div>

            {/* Stylized Action (Strike) & Guard Row */}
            {(onActionStrike || onActionGuard) && (
              <div className="flex items-center gap-2">
                {onActionGuard && (
                  <HoldTouchButton
                    ariaLabel="Guard Block"
                    onHoldChange={onActionGuard}
                    className={`${
                      isPortrait ? 'w-12 h-10' : 'w-14 h-11'
                    } rounded-2xl bg-slate-950/85 border border-sky-400/50 text-sky-200 shadow-lg`}
                    activeClassName="!bg-sky-500 !border-white !text-slate-950"
                  >
                    <Shield className="w-4 h-4" />
                    <span className="text-[8px] font-black uppercase">GUARD</span>
                  </HoldTouchButton>
                )}
                {onActionStrike && (
                  <button
                    type="button"
                    data-touch-control="true"
                    aria-label="Action Strike"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onActionStrike();
                    }}
                    className={`touch-none select-none ${
                      isPortrait ? 'w-14 h-10' : 'w-16 h-11'
                    } rounded-2xl bg-gradient-to-b from-amber-500 to-orange-600 active:scale-95 border border-amber-200/80 text-white font-black text-[9px] uppercase flex flex-col items-center justify-center shadow-lg`}
                  >
                    <Swords className="w-4 h-4" />
                    <span>ACTION</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex items-end gap-2.5">
              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const next = !sprintLocked;
                  setSprintLocked(next);
                  onSprintToggle(next);
                }}
                className={`touch-none select-none ${
                  isPortrait ? 'w-[54px] h-[54px]' : 'w-[62px] h-[62px]'
                } rounded-full border-2 font-black text-[10px] tracking-wider uppercase flex flex-col items-center justify-center shadow-xl active:scale-95 transition-colors ${
                  sprintLocked
                    ? 'bg-amber-400 border-white text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                    : 'bg-slate-950/85 border-slate-400/50 text-white'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>RUN</span>
              </button>

              <button
                type="button"
                data-touch-control="true"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onJump();
                }}
                className={`touch-none select-none ${
                  isPortrait ? 'w-[68px] h-[68px]' : 'w-[76px] h-[76px]'
                } rounded-full bg-gradient-to-b from-emerald-500 to-emerald-600 active:from-emerald-400 active:to-emerald-500 active:scale-95 border-2 border-emerald-200/80 text-white font-black text-[11px] tracking-wider uppercase flex flex-col items-center justify-center shadow-2xl`}
              >
                <ArrowUp className="w-6 h-6" />
                <span>JUMP</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
