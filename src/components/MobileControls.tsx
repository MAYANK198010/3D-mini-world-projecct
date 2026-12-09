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

const HoldTouchButton: React.FC<HoldButtonProps> = ({
  onHoldChange,
  className = '',
  activeClassName = '',
  ariaLabel,
  children,
}) => {
  const [pressed, setPressed] = useState(false);
  const activePointerId = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (activePointerId.current !== null) {
        onHoldChange(false);
      }
    };
  }, [onHoldChange]);

  const release = (e?: React.PointerEvent<HTMLButtonElement>) => {
    if (e && activePointerId.current !== null && e.pointerId !== activePointerId.current) return;
    if (activePointerId.current !== null) {
      activePointerId.current = null;
      setPressed(false);
      onHoldChange(false);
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
        if (activePointerId.current !== null) return;
        activePointerId.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
        setPressed(true);
        onHoldChange(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={() => release()}
      className={`touch-none select-none transition-transform duration-75 flex flex-col items-center justify-center ${
        pressed ? `scale-95 ${activeClassName}` : ''
      } ${className}`}
    >
      {children}
    </button>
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
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const maxRadius = compact ? 36 : 42;

  useEffect(() => {
    return () => {
      onChange(0, 0);
    };
  }, [onChange]);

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
    onChange(dx / maxRadius, -dy / maxRadius);
  };

  const release = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e && pointerIdRef.current !== null && e.pointerId !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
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
            // Ignore capture errors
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
        } rounded-full touch-none select-none flex items-center justify-center backdrop-blur-md transition-colors ${
          knob.active
            ? 'bg-slate-900/65 border-2 border-emerald-400/75 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
            : 'bg-slate-950/55 border-2 border-slate-400/45'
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
  onDoorInteract,
  onHorn,
}) => {
  const [sprintLocked, setSprintLocked] = useState(false);

  // Release any latched vehicle/sprint inputs cleanly when switching between foot/car/helo
  useEffect(() => {
    onJoystickChange(0, 0);
    onKeyChange('KeyW', false);
    onKeyChange('KeyS', false);
    onKeyChange('KeyA', false);
    onKeyChange('KeyD', false);
    onKeyChange('KeyQ', false);
    onKeyChange('KeyE', false);
    onKeyChange('Space', false);
    onKeyChange('ShiftLeft', false);
    if (stats.inVehicle && sprintLocked) {
      setSprintLocked(false);
      onSprintToggle(false);
    }
  }, [stats.inVehicle, stats.vehicleType]);

  const isHelo = stats.inVehicle && stats.vehicleType === 'helicopter';
  const isDriving = stats.inVehicle && !isHelo;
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
      <div
        className="fixed pointer-events-auto flex items-end"
        style={{ left: sideInsetLeft, bottom: bottomOffset }}
      >
        {isDriving ? (
          /* Large Frosted Left / Right Steering Pads (Matches Reference Screenshot) */
          <div className={`flex items-center ${isPortrait ? 'gap-2.5' : 'gap-3.5'}`}>
            <HoldTouchButton
              ariaLabel="Steer Left"
              onHoldChange={(active) => onKeyChange('KeyA', active)}
              className={`${
                isPortrait ? 'w-[68px] h-[64px]' : 'w-[82px] h-[74px]'
              } rounded-2xl bg-slate-950/65 backdrop-blur-md border-2 border-slate-400/50 text-white shadow-2xl`}
              activeClassName="!bg-sky-500/80 !border-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.55)]"
            >
              <ChevronLeft className={isPortrait ? 'w-7 h-7 stroke-[2.5]' : 'w-8 h-8 stroke-[2.5]'} />
              <span className="text-[10px] font-black tracking-widest uppercase -mt-0.5">LEFT</span>
            </HoldTouchButton>

            <HoldTouchButton
              ariaLabel="Steer Right"
              onHoldChange={(active) => onKeyChange('KeyD', active)}
              className={`${
                isPortrait ? 'w-[68px] h-[64px]' : 'w-[82px] h-[74px]'
              } rounded-2xl bg-slate-950/65 backdrop-blur-md border-2 border-slate-400/50 text-white shadow-2xl`}
              activeClassName="!bg-sky-500/80 !border-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.55)]"
            >
              <ChevronRight className={isPortrait ? 'w-7 h-7 stroke-[2.5]' : 'w-8 h-8 stroke-[2.5]'} />
              <span className="text-[10px] font-black tracking-widest uppercase -mt-0.5">RIGHT</span>
            </HoldTouchButton>
          </div>
        ) : (
          /* 360° Analog Virtual Joystick for On-Foot Movement & Helicopter Cyclic */
          <VirtualJoystick
            label={isHelo ? 'CYCLIC' : 'MOVE'}
            compact={isPortrait}
            onChange={onJoystickChange}
          />
        )}
      </div>

      {/* ================= RIGHT THUMB ZONE ================= */}
      <div
        className="fixed pointer-events-auto flex flex-col items-end gap-2.5"
        style={{ right: sideInsetRight, bottom: bottomOffset }}
      >
        {isDriving ? (
          /* EXACT 2-COLUMN DRIVING CLUSTER MATCHING REFERENCE SCREENSHOT */
          <div className={`flex flex-col items-end ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
            {/* Row 1: Horn + Orange EXIT */}
            <div className={`flex items-center ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
              <button
                type="button"
                data-touch-control="true"
                aria-label="Horn"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onHorn();
                }}
                className={`touch-none ${
                  isPortrait ? 'w-12 h-10' : 'w-14 h-11'
                } rounded-2xl bg-slate-950/75 active:scale-95 backdrop-blur-md border border-slate-400/40 text-amber-400 flex items-center justify-center shadow-lg`}
              >
                <Volume2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-touch-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onEnterExitVehicle();
                }}
                className={`touch-none ${
                  isPortrait ? 'w-[76px] h-10' : 'w-[90px] h-11'
                } rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 active:scale-95 border border-amber-200/75 text-white font-black text-xs tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-xl`}
              >
                <LogOut className="w-4 h-4" />
                <span>EXIT</span>
              </button>
            </div>

            {/* Row 2: DRIFT + BOOST (Cars & Bikes) */}
            {!isBoat && (
              <div className={`flex items-center ${isPortrait ? 'gap-2' : 'gap-2.5'}`}>
                <HoldTouchButton
                  ariaLabel="Drift"
                  onHoldChange={(active) => onKeyChange('Space', active)}
                  className={`${
                    isPortrait ? 'w-[68px] h-10' : 'w-[78px] h-11'
                  } rounded-2xl bg-slate-950/75 backdrop-blur-md border border-slate-400/40 text-white font-black shadow-lg`}
                  activeClassName="!bg-orange-500 !border-white"
                >
                  <span className="text-[11px] font-black tracking-wider uppercase">DRIFT</span>
                </HoldTouchButton>

                <HoldTouchButton
                  ariaLabel={isBike ? 'Wheelie' : 'M-Boost'}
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
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEnterExitVehicle();
              }}
              className="touch-none h-10 px-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 active:scale-95 border border-amber-200/75 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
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
        ) : (
          /* ON-FOOT CONTROLS: Contextual Door/Enter + Sprint + Jump */
          <div className="flex flex-col items-end gap-2.5">
            <div className="flex items-center gap-2">
              {stats.nearDoorPrompt && (
                <button
                  type="button"
                  data-touch-control="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onDoorInteract();
                  }}
                  className="touch-none h-11 px-4 rounded-2xl bg-emerald-600/95 active:scale-95 border-2 border-emerald-200 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
                >
                  <DoorOpen className="w-4 h-4" />
                  <span>DOOR</span>
                </button>
              )}

              {stats.nearVehiclePrompt && (
                <button
                  type="button"
                  data-touch-control="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onEnterExitVehicle();
                  }}
                  className="touch-none h-11 px-4 rounded-2xl bg-sky-600/95 active:scale-95 border-2 border-sky-200 text-white font-black text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-[0_0_18px_rgba(56,189,248,0.45)]"
                >
                  <Car className="w-4 h-4" />
                  <span>ENTER</span>
                </button>
              )}
            </div>

            <div className="flex items-end gap-2.5">
              <button
                type="button"
                data-touch-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const next = !sprintLocked;
                  setSprintLocked(next);
                  onSprintToggle(next);
                }}
                className={`touch-none ${
                  isPortrait ? 'w-[54px] h-[54px]' : 'w-[62px] h-[62px]'
                } rounded-full backdrop-blur-md border-2 font-black text-[10px] tracking-wider uppercase flex flex-col items-center justify-center shadow-xl active:scale-95 transition-colors ${
                  sprintLocked
                    ? 'bg-amber-400 border-white text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.55)]'
                    : 'bg-slate-950/70 border-slate-400/50 text-white'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>RUN</span>
              </button>

              <button
                type="button"
                data-touch-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onJump();
                }}
                className={`touch-none ${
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
