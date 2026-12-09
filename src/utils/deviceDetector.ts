/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ControlMode, DeviceEnvironment } from '../types';

const MOBILE_UA_REGEX = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i;

export function detectDeviceEnvironment(): DeviceEnvironment {
  if (typeof window === 'undefined') {
    return {
      detectedPlatform: 'pc',
      isTouchDevice: false,
      isPortrait: false,
      isLowPowerMobile: false,
      viewportWidth: 1280,
      viewportHeight: 720,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(hover: none)').matches);
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;
  const isTouchDevice = hasCoarsePointer || maxTouchPoints > 0 || 'ontouchstart' in window;

  const uaDataMobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  const uaIsMobile = MOBILE_UA_REGEX.test(navigator.userAgent || '');
  const shortSide = Math.min(width, height);

  // Classify as mobile when UA says mobile, OR coarse-pointer touch device with phone/tablet dimensions
  const isMobile =
    Boolean(uaDataMobile) ||
    uaIsMobile ||
    (hasCoarsePointer && shortSide <= 920) ||
    (isTouchDevice && shortSide <= 768);

  const cores = navigator.hardwareConcurrency ?? 8;
  const isLowPowerMobile = isMobile && (cores <= 6 || shortSide <= 480);

  return {
    detectedPlatform: isMobile ? 'mobile' : 'pc',
    isTouchDevice,
    isPortrait: height > width,
    isLowPowerMobile,
    viewportWidth: width,
    viewportHeight: height,
  };
}

/**
 * Attempts to enter fullscreen and lock orientation to horizontal landscape on supported mobile browsers.
 * Safe no-op on browsers (like iOS Safari) that disallow programmatic orientation lock.
 */
export async function tryEnterLandscapeFullscreen(): Promise<void> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await docEl.requestFullscreen();
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Fullscreen may be blocked inside iframe or iOS Safari; ignore cleanly
  }

  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
    }
  } catch {
    // Orientation lock requires fullscreen on Android Chrome and is unsupported on iOS Safari
  }
}

export function useDevicePlatform() {
  const [env, setEnv] = useState<DeviceEnvironment>(() => detectDeviceEnvironment());
  const [manualMode, setManualMode] = useState<ControlMode | null>(null);

  useEffect(() => {
    const update = () => {
      setEnv(detectDeviceEnvironment());
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    coarseMq?.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      coarseMq?.removeEventListener?.('change', update);
    };
  }, []);

  const controlMode: ControlMode = manualMode ?? env.detectedPlatform;

  return {
    env,
    controlMode,
    isManualOverride: manualMode !== null,
    setControlMode: (mode: ControlMode) => setManualMode(mode),
    resetAutoDetect: () => setManualMode(null),
  };
}
