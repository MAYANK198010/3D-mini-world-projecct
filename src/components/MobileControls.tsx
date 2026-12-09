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
          compact ? 'w-[110px] h-[110px]' : 'w-[124px] h-[124px]'
        } rounded-full touch-none select-none flex items-center justify-center backdrop-blur-md transition-colors ${
          knob.active
            ? 'bg-slate-900/65 border-2 border-emerald-400/75 shadow-[0_0_24px_rgba(16,185,129,0.28)]'
            : 'bg-slate-950/50 border-2 border-white/25'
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
      {/* Subtle swipe-to-look hint centered at bottom edge */}
      <div
        className="fixed left-1/2 -translate-x-1/2 text-[9px] font-semibold text-white/50 tracking-wide pointer-events-none drop-shadow whitespace-nowrap"
        style={{ bottom: 'max(5px, env(safe-area-inset-bottom))' }}
      >
        Drag screen to look
      </div>

      {/* ================= LEFT THUMB ZONE ================= */}
      <div
        className="fixed pointer-events-auto flex items-end gap-2"
        style={{ left: sideInsetLeft, bottom: bottomOffset }}
      >
        {isDriving ? (
          /* Tactile Left / Right Steering Pads sized cleanly for both Portrait & Landscape */
          <div className={`flex items-center ${isPortrait ? 'gap-2' : 'gap-3'}`}>
            <HoldTouchButton
              ariaLabel="Steer Left"
              onHoldChange={(active) => onKeyChange('KeyA', active)}
              className={`${
                isPortrait ? 'w-[62px] h-[60px]' : 'w-[72px] h-[68px]'
              } rounded-2xl bg-slate-950/65 backdrop-blur-md border-2 border-white/30 text-white shadow-xl`}
              activeClassName="!bg-sky-500/80 !border-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.5)]"
            >
              <ChevronLeft className={isPortrait ? 'w-7 h-7' : 'w-9 h-9'} />
              <span className="text-[8px] font-black tracking-wider uppercase -mt-1">LEFT</span>
            </HoldTouchButton>

            <HoldTouchButton
              ariaLabel="Steer Right"
              onHoldChange={(active) => onKeyChange('KeyD', active)}
              className={`${
                isPortrait ? 'w-[62px] h-[60px]' : 'w-[72px] h-[68px]'
              } rounded-2xl bg-slate-950/65 backdrop-blur-md border-2 border-white/30 text-white shadow-xl`}
              activeClassName="!bg-sky-500/80 !border-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.5)]"
            >
              <ChevronRight className={isPortrait ? 'w-7 h-7' : 'w-9 h-9'} />
              <span className="text-[8px] font-black tracking-wider uppercase -mt-1">RIGHT</span>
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
        className="fixed pointer-events-auto flex flex-col items-end gap-2"
        style={{ right: sideInsetRight, bottom: bottomOffset }}
      >
        {/* Contextual Vehicle / Door / Horn Action Row */}
        <div className="flex items-center gap-1.5">
          {!stats.inVehicle && stats.nearDoorPrompt && (
            <button
              type="button"
              data-touch-control="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onDoorInteract();
              }}
              className="touch-none min-w-[52px] h-10 px-3 rounded-xl bg-emerald-600/90 active:scale-95 border-2 border-emerald-300 text-white font-black text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-xl"
            >
              <DoorOpen className="w-4 h-4" />
              <span>DOOR</span>
            </button>
          )}

          {!stats.inVehicle && stats.nearVehiclePrompt && (
            <button
              type="button"
              data-touch-control="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEnterExitVehicle();
              }}
              className="touch-none min-w-[60px] h-10 px-3 rounded-xl bg-sky-600/95 active:scale-95 border-2 border-sky-200 text-white font-black text-[11px] tracking-wider uppercase flex items-center gap-1.5 shadow-[0_0_18px_rgba(56,189,248,0.45)]"
            >
              <Car className="w-4 h-4" />
              <span>ENTER</span>
            </button>
          )}

          {stats.inVehicle && (
            <>
              {isDriving && (
                <button
                  type="button"
                  data-touch-control="true"
                  aria-label="Horn"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onHorn();
                  }}
                  className="touch-none w-10 h-10 rounded-xl bg-slate-950/70 active:scale-95 border border-white/30 text-amber-300 flex items-center justify-center shadow-lg"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                data-touch-control="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onEnterExitVehicle();
                }}
                className="touch-none h-10 px-3 rounded-xl bg-amber-600/90 active:scale-95 border border-amber-300/80 text-white font-black text-[10px] tracking-wider uppercase flex items-center gap-1 shadow-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>EXIT</span>
              </button>
            </>
          )}
        </div>

        {/* Portrait Driving Aux Row (Boost & Drift sit cleanly above Gas/Brake so width stays compact) */}
        {isDriving && isPortrait && !isBoat && (
          <div className="flex items-center gap-2">
            <HoldTouchButton
              ariaLabel="Drift"
              onHoldChange={(active) => onKeyChange('Space', active)}
              className="w-[56px] h-[38px] rounded-xl bg-slate-950/70 border border-white/35 text-white font-black shadow-lg"
              activeClassName="!bg-orange-500 !border-white"
            >
              <span className="text-[10px] font-black tracking-wide">DRIFT</span>
            </HoldTouchButton>

            <HoldTouchButton
              ariaLabel={isBike ? 'Wheelie' : 'M-Boost'}
              onHoldChange={(active) => onKeyChange('ShiftLeft', active)}
              className="w-[62px] h-[38px] rounded-xl bg-amber-500/80 border border-amber-200/80 text-slate-950 font-black shadow-lg flex-row gap-1"
              activeClassName="!bg-amber-300 !border-white shadow-[0_0_20px_rgba(251,191,36,0.7)]"
            >
              <Flame className="w-3.5 h-3.5" />
              <span className="text-[9px] font-black">{isBike ? 'WHEEL' : 'BOOST'}</span>
            </HoldTouchButton>
          </div>
        )}

        {/* Main Right-Thumb Action Cluster */}
        {!stats.inVehicle ? (
          /* ON-FOOT ACTION BUTTONS: Sprint Toggle + Large Jump */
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
                isPortrait ? 'w-[52px] h-[52px]' : 'w-[60px] h-[60px]'
              } rounded-full backdrop-blur-md border-2 font-black text-[9px] tracking-wider uppercase flex flex-col items-center justify-center shadow-xl active:scale-95 transition-colors ${
                sprintLocked
                  ? 'bg-amber-500/90 border-white text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.5)]'
                  : 'bg-slate-950/65 border-white/30 text-white'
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
                isPortrait ? 'w-[66px] h-[66px]' : 'w-[74px] h-[74px]'
              } rounded-full bg-emerald-600/80 active:bg-emerald-400 active:scale-95 backdrop-blur-md border-2 border-emerald-200/80 text-white font-black text-[10px] tracking-wider uppercase flex flex-col items-center justify-center shadow-2xl`}
            >
              <ArrowUp className="w-5 h-5" />
              <span>JUMP</span>
            </button>
          </div>
        ) : isHelo ? (
          /* HELICOPTER FLIGHT CONTROLS: Yaw L/R + Collective Up/Down */
          <div className="flex items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <HoldTouchButton
                ariaLabel="Yaw Left"
                onHoldChange={(active) => onKeyChange('KeyQ', active)}
                className="w-11 h-11 rounded-xl bg-slate-950/65 border border-white/30 text-white shadow-lg"
                activeClassName="!bg-amber-500/85 !border-white !text-slate-950"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="text-[8px] font-black">YAW L</span>
              </HoldTouchButton>
              <HoldTouchButton
                ariaLabel="Yaw Right"
                onHoldChange={(active) => onKeyChange('KeyE', active)}
                className="w-11 h-11 rounded-xl bg-slate-950/65 border border-white/30 text-white shadow-lg"
                activeClassName="!bg-amber-500/85 !border-white !text-slate-950"
              >
                <RotateCw className="w-4 h-4" />
                <span className="text-[8px] font-black">YAW R</span>
              </HoldTouchButton>
            </div>

            <div className="flex flex-col gap-1.5">
              <HoldTouchButton
                ariaLabel="Ascend"
                onHoldChange={(active) => onKeyChange('Space', active)}
                className="w-[62px] h-[50px] rounded-2xl bg-emerald-600/80 border-2 border-emerald-300/80 text-white shadow-xl"
                activeClassName="!bg-emerald-400 !text-slate-950"
              >
                <ChevronUp className="w-5 h-5" />
                <span className="text-[8px] font-black -mt-0.5">ALT UP</span>
              </HoldTouchButton>

              <HoldTouchButton
                ariaLabel="Descend"
                onHoldChange={(active) => onKeyChange('ShiftLeft', active)}
                className="w-[62px] h-[50px] rounded-2xl bg-rose-600/80 border-2 border-rose-300/80 text-white shadow-xl"
                activeClassName="!bg-rose-400 !text-slate-950"
              >
                <ChevronDown className="w-5 h-5" />
                <span className="text-[8px] font-black -mt-0.5">DOWN</span>
              </HoldTouchButton>
            </div>
          </div>
        ) : (
          /* CAR / BIKE / BOAT PEDALS */
          <div className="flex items-end gap-2">
            {/* Landscape places Boost/Drift beside the pedals; Portrait places them cleanly above */}
            {!isPortrait && !isBoat && (
              <div className="flex flex-col gap-2">
                <HoldTouchButton
                  ariaLabel={isBike ? 'Wheelie' : 'M-Boost'}
                  onHoldChange={(active) => onKeyChange('ShiftLeft', active)}
                  className="w-[54px] h-[46px] rounded-xl bg-amber-500/75 border border-amber-200/80 text-slate-950 font-black shadow-lg"
                  activeClassName="!bg-amber-300 !border-white shadow-[0_0_20px_rgba(251,191,36,0.7)]"
                >
                  <Flame className="w-4 h-4" />
                  <span className="text-[8px] font-black">{isBike ? 'WHEEL' : 'BOOST'}</span>
                </HoldTouchButton>

                <HoldTouchButton
                  ariaLabel="Drift"
                  onHoldChange={(active) => onKeyChange('Space', active)}
                  className="w-[54px] h-[46px] rounded-xl bg-slate-950/70 border border-white/35 text-white font-black shadow-lg"
                  activeClassName="!bg-orange-500 !border-white"
                >
                  <span className="text-[10px] font-black tracking-wide">DRIFT</span>
                </HoldTouchButton>
              </div>
            )}

            {/* Brake / Reverse Pedal */}
            <HoldTouchButton
              ariaLabel="Brake or Reverse"
              onHoldChange={(active) => onKeyChange('KeyS', active)}
              className={`${
                isPortrait ? 'w-[56px] h-[68px]' : 'w-[60px] h-[76px]'
              } rounded-2xl bg-rose-600/75 backdrop-blur-md border-2 border-rose-300/75 text-white shadow-xl`}
              activeClassName="!bg-rose-500 !border-white shadow-[0_0_18px_rgba(244,63,94,0.6)]"
            >
              <ChevronDown className="w-5 h-5" />
              <span className="text-[9px] font-black tracking-wider uppercase">BRAKE</span>
            </HoldTouchButton>

            {/* Gas / Throttle Pedal */}
            <HoldTouchButton
              ariaLabel="Accelerate"
              onHoldChange={(active) => onKeyChange('KeyW', active)}
              className={`${
                isPortrait ? 'w-[62px] h-[84px]' : 'w-[66px] h-[94px]'
              } rounded-2xl bg-emerald-600/80 backdrop-blur-md border-2 border-emerald-200/80 text-white shadow-2xl`}
              activeClassName="!bg-emerald-400 !border-white !text-slate-950 shadow-[0_0_22px_rgba(16,185,129,0.65)]"
            >
              <ChevronUp className="w-6 h-6" />
              <span className="text-[10px] font-black tracking-wider uppercase">GAS</span>
            </HoldTouchButton>
          </div>
        )}
      </div>
    </div>
  );
};
