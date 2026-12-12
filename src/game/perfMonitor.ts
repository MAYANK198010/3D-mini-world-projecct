/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  BottleneckKind,
  FpsCap,
  GraphicsQuality,
  GraphicsSettings,
  PerformanceSnapshot,
  ResolvedGraphicsTier,
} from '../types';

export interface BenchmarkViewpoint {
  id: string;
  label: string;
  x: number;
  z: number;
  yaw: number;
}

export const REFERENCE_VIEWPOINTS: readonly BenchmarkViewpoint[] = [
  { id: 'downtown_spawn', label: 'Downtown City Spawn', x: 0, z: 18, yaw: 0 },
  { id: 'circuit_straight', label: '100KM Circuit Paddock Straight', x: 240, z: 0, yaw: -Math.PI * 0.5 },
  { id: 'coastal_sea', label: 'Coastal Marina & Ocean', x: -82, z: -20, yaw: Math.PI * 0.5 },
  { id: 'chiliad_overlook', label: 'Mount Chiliad Summit Overlook', x: 95, z: -55, yaw: Math.PI * 0.75 },
];

export interface TierRenderConfig {
  tier: ResolvedGraphicsTier;
  maxDpr: number;
  minDpr: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowUpdateIntervalFrames: number;
  viewDistance: number;
  chunkRadius: number;
  lod0Distance: number;
  lod1Distance: number;
  particleBudgetScale: number;
  npcUpdateInterval: number;
}

export const TIER_CONFIGS: Record<ResolvedGraphicsTier, TierRenderConfig> = {
  ultra_low: {
    tier: 'ultra_low',
    maxDpr: 0.75,
    minDpr: 0.5,
    shadowsEnabled: false,
    shadowMapSize: 512,
    shadowUpdateIntervalFrames: 6,
    viewDistance: 280,
    chunkRadius: 220,
    lod0Distance: 85,
    lod1Distance: 190,
    particleBudgetScale: 0.25,
    npcUpdateInterval: 3,
  },
  low: {
    tier: 'low',
    maxDpr: 0.95,
    minDpr: 0.6,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    shadowUpdateIntervalFrames: 3,
    viewDistance: 420,
    chunkRadius: 320,
    lod0Distance: 120,
    lod1Distance: 280,
    particleBudgetScale: 0.5,
    npcUpdateInterval: 2,
  },
  medium: {
    tier: 'medium',
    maxDpr: 1.15,
    minDpr: 0.75,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowUpdateIntervalFrames: 2,
    viewDistance: 620,
    chunkRadius: 460,
    lod0Distance: 165,
    lod1Distance: 380,
    particleBudgetScale: 0.75,
    npcUpdateInterval: 1,
  },
  high: {
    tier: 'high',
    maxDpr: 1.4,
    minDpr: 0.85,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowUpdateIntervalFrames: 1,
    viewDistance: 860,
    chunkRadius: 620,
    lod0Distance: 220,
    lod1Distance: 520,
    particleBudgetScale: 1.0,
    npcUpdateInterval: 1,
  },
  ultra: {
    tier: 'ultra',
    maxDpr: 1.5,
    minDpr: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowUpdateIntervalFrames: 1,
    viewDistance: 900,
    chunkRadius: 680,
    lod0Distance: 260,
    lod1Distance: 600,
    particleBudgetScale: 1.25,
    npcUpdateInterval: 1,
  },
};

const TIER_ORDER: readonly ResolvedGraphicsTier[] = ['ultra_low', 'low', 'medium', 'high', 'ultra'];

const SETTINGS_STORAGE_KEY = 'vgrand_graphics_settings_v2';

export function getDefaultGraphicsSettings(isLowPowerMobile: boolean, isSoftwareGl = false): GraphicsSettings {
  const initialTier: ResolvedGraphicsTier = isSoftwareGl
    ? 'ultra_low'
    : isLowPowerMobile
    ? 'low'
    : 'medium';
  const cfg = TIER_CONFIGS[initialTier];
  return {
    quality: 'auto',
    fpsCap: isLowPowerMobile ? 30 : 60,
    resolutionScale: cfg.maxDpr,
    shadowsEnabled: cfg.shadowsEnabled,
    viewDistance: cfg.viewDistance,
    showPerfOverlay: false,
  };
}

export function loadSavedGraphicsSettings(isLowPowerMobile: boolean): GraphicsSettings {
  const fallback = getDefaultGraphicsSettings(isLowPowerMobile);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const validQuality: GraphicsQuality[] = ['ultra_low', 'low', 'medium', 'high', 'ultra', 'auto'];
    const validCaps: FpsCap[] = [30, 45, 60, 0];
    return {
      quality: validQuality.includes(parsed.quality as GraphicsQuality)
        ? (parsed.quality as GraphicsQuality)
        : fallback.quality,
      fpsCap: validCaps.includes(parsed.fpsCap as FpsCap) ? (parsed.fpsCap as FpsCap) : fallback.fpsCap,
      resolutionScale:
        typeof parsed.resolutionScale === 'number' && Number.isFinite(parsed.resolutionScale)
          ? Math.max(0.5, Math.min(1.5, parsed.resolutionScale))
          : fallback.resolutionScale,
      shadowsEnabled:
        typeof parsed.shadowsEnabled === 'boolean' ? parsed.shadowsEnabled : fallback.shadowsEnabled,
      viewDistance:
        typeof parsed.viewDistance === 'number' && Number.isFinite(parsed.viewDistance)
          ? Math.max(240, Math.min(900, parsed.viewDistance))
          : fallback.viewDistance,
      showPerfOverlay: Boolean(parsed.showPerfOverlay),
    };
  } catch {
    return fallback;
  }
}

export function saveGraphicsSettings(settings: GraphicsSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export interface NetworkMetricsInput {
  pingMs: number;
  jitterMs: number;
  serverTickHz: number;
  serverPatchHz: number;
  snapshotAgeMs: number;
  interpDelayMs: number;
  ackDelayMs: number;
  correctionCount: number;
  reconnectCount: number;
  wsBufferedBytes: number;
  rxKbps: number;
  txKbps: number;
  remotePlayers: number;
  connectionStatus: import('../types').ConnectionStatus;
}

/**
 * Frame-Time-Budget Performance Monitor & Hysteresis-Guarded Adaptive Graphics Controller.
 * Computes scaling relative to selected FPS target budget (1000 / targetFps) so FPS-capped
 * devices (e.g. 30 FPS cap) can still upgrade cleanly when frame times stay comfortably below budget.
 */
export class PerformanceMonitor {
  private readonly sampleSize = 120;
  private readonly frameTimes = new Float32Array(120);
  private readonly cpuTimes = new Float32Array(120);
  private readonly simTimes = new Float32Array(120);
  private readonly remoteUpdateTimes = new Float32Array(120);
  private readonly sortedScratch = new Float32Array(120);
  private sampleIndex = 0;
  private sampleCount = 0;
  private longFrameCount = 0;

  private resolvedTier: ResolvedGraphicsTier;
  private currentDpr: number;
  private overBudgetSeconds = 0;
  private underBudgetSeconds = 0;
  private adjustCooldownSeconds = 0;

  private networkMetrics: NetworkMetricsInput = {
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
  };

  private activeChunks = 0;

  constructor(initialTier: ResolvedGraphicsTier, initialDpr: number) {
    this.resolvedTier = initialTier;
    this.currentDpr = initialDpr;
  }

  public setResolvedTier(tier: ResolvedGraphicsTier, dpr: number): void {
    this.resolvedTier = tier;
    this.currentDpr = dpr;
    this.overBudgetSeconds = 0;
    this.underBudgetSeconds = 0;
  }

  public getResolvedTier(): ResolvedGraphicsTier {
    return this.resolvedTier;
  }

  public getCurrentDpr(): number {
    return this.currentDpr;
  }

  public setActiveChunks(count: number): void {
    this.activeChunks = count;
  }

  public updateNetworkMetrics(metrics: Partial<NetworkMetricsInput>): void {
    Object.assign(this.networkMetrics, metrics);
  }

  /**
   * Records one rendered frame's wall delta, JS CPU work, simulation cost, and remote update cost,
   * and returns an adaptive adjustment if auto-mode hysteresis triggers.
   */
  public recordFrame(
    frameDeltaMs: number,
    cpuWorkMs: number,
    settings: GraphicsSettings,
    simWorkMs = 0,
    remoteUpdateMs = 0
  ): { changed: boolean; nextTier: ResolvedGraphicsTier; nextDpr: number } {
    const clampedFrame = Math.max(1, Math.min(250, frameDeltaMs));
    const clampedCpu = Math.max(0, Math.min(clampedFrame, cpuWorkMs));

    if (clampedFrame > 50) {
      this.longFrameCount++;
    }

    this.frameTimes[this.sampleIndex] = clampedFrame;
    this.cpuTimes[this.sampleIndex] = clampedCpu;
    this.simTimes[this.sampleIndex] = Math.max(0, simWorkMs);
    this.remoteUpdateTimes[this.sampleIndex] = Math.max(0, remoteUpdateMs);
    this.sampleIndex = (this.sampleIndex + 1) % this.sampleSize;
    if (this.sampleCount < this.sampleSize) this.sampleCount++;

    if (settings.quality !== 'auto') {
      const explicitTier = settings.quality as ResolvedGraphicsTier;
      const changed = explicitTier !== this.resolvedTier;
      this.resolvedTier = explicitTier;
      return { changed, nextTier: explicitTier, nextDpr: this.currentDpr };
    }

    const dtSec = clampedFrame / 1000;
    if (this.adjustCooldownSeconds > 0) {
      this.adjustCooldownSeconds = Math.max(0, this.adjustCooldownSeconds - dtSec);
      return { changed: false, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
    }

    if (this.sampleCount < 30) {
      return { changed: false, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
    }

    const targetFps = settings.fpsCap > 0 ? settings.fpsCap : 60;
    const targetFrameMs = 1000 / targetFps;
    const avgFrame = this.getAverage(this.frameTimes);

    // Budget-relative thresholds: works accurately at 30 FPS cap, 45 FPS cap, 60 FPS, and uncapped
    if (avgFrame > targetFrameMs * 1.18) {
      this.overBudgetSeconds += dtSec;
      this.underBudgetSeconds = Math.max(0, this.underBudgetSeconds - dtSec * 2);
    } else if (avgFrame < targetFrameMs * 0.72) {
      this.underBudgetSeconds += dtSec;
      this.overBudgetSeconds = Math.max(0, this.overBudgetSeconds - dtSec * 2);
    } else {
      this.overBudgetSeconds = Math.max(0, this.overBudgetSeconds - dtSec);
      this.underBudgetSeconds = Math.max(0, this.underBudgetSeconds - dtSec);
    }

    const cfg = TIER_CONFIGS[this.resolvedTier];
    const tierIdx = TIER_ORDER.indexOf(this.resolvedTier);

    // Downgrade after 3.0s sustained over-budget
    if (this.overBudgetSeconds >= 3.0) {
      this.overBudgetSeconds = 0;
      this.adjustCooldownSeconds = 4.5;
      if (this.currentDpr > cfg.minDpr + 0.05) {
        this.currentDpr = Math.max(cfg.minDpr, +(this.currentDpr - 0.15).toFixed(2));
        return { changed: true, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
      }
      if (tierIdx > 0) {
        this.resolvedTier = TIER_ORDER[tierIdx - 1];
        this.currentDpr = TIER_CONFIGS[this.resolvedTier].maxDpr;
        return { changed: true, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
      }
    }

    // Upgrade only after 10.0s sustained comfortable headroom (prevents oscillation)
    // Auto mode caps automatic promotion at 'high' so 'ultra' stays intentional for high-end GPUs
    const maxAutoTierIdx = TIER_ORDER.indexOf('high');
    if (this.underBudgetSeconds >= 10.0) {
      this.underBudgetSeconds = 0;
      this.adjustCooldownSeconds = 8.0;
      if (this.currentDpr < cfg.maxDpr - 0.05) {
        this.currentDpr = Math.min(cfg.maxDpr, +(this.currentDpr + 0.1).toFixed(2));
        return { changed: true, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
      }
      if (tierIdx < maxAutoTierIdx) {
        this.resolvedTier = TIER_ORDER[tierIdx + 1];
        this.currentDpr = TIER_CONFIGS[this.resolvedTier].minDpr + 0.1;
        return { changed: true, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
      }
    }

    return { changed: false, nextTier: this.resolvedTier, nextDpr: this.currentDpr };
  }

  public getSnapshot(renderer: THREE.WebGLRenderer | null, fpsCap: FpsCap): PerformanceSnapshot {
    const avgFrame = this.sampleCount > 0 ? this.getAverage(this.frameTimes) : 16.67;
    const avgCpu = this.sampleCount > 0 ? this.getAverage(this.cpuTimes) : 0;
    const avgSim = this.sampleCount > 0 ? this.getAverage(this.simTimes) : 0;
    const avgRemote = this.sampleCount > 0 ? this.getAverage(this.remoteUpdateTimes) : 0;
    const p95Frame = this.sampleCount > 0 ? this.getPercentile(this.frameTimes, 0.95) : avgFrame;
    const p99Frame = this.sampleCount > 0 ? this.getPercentile(this.frameTimes, 0.99) : p95Frame;
    const targetFps = fpsCap > 0 ? fpsCap : 60;
    const targetFrameMs = 1000 / targetFps;

    const bottleneck = this.diagnoseBottleneck(avgFrame, avgCpu, targetFrameMs);

    const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const heapUsedMB = perfMem ? +(perfMem.usedJSHeapSize / 1048576).toFixed(1) : null;

    let downloadedBytes = 0;
    if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      for (let i = 0; i < entries.length; i++) {
        downloadedBytes += entries[i].transferSize || entries[i].encodedBodySize || 0;
      }
    }

    const renderInfo = renderer?.info;

    return {
      fps: Math.round(1000 / Math.max(1, avgFrame)),
      onePercentLowFps: Math.round(1000 / Math.max(1, p99Frame)),
      frameTimeMs: +avgFrame.toFixed(1),
      p95FrameTimeMs: +p95Frame.toFixed(1),
      cpuTimeMs: +avgCpu.toFixed(1),
      simTimeMs: +avgSim.toFixed(2),
      remoteUpdateMs: +avgRemote.toFixed(2),
      gpuWaitMs: +Math.max(0, avgFrame - avgCpu).toFixed(1),
      longFrameCount: this.longFrameCount,
      targetFrameMs: +targetFrameMs.toFixed(1),
      bottleneck,
      resolvedTier: this.resolvedTier,
      dpr: +this.currentDpr.toFixed(2),
      drawCalls: renderInfo?.render.calls ?? 0,
      triangles: renderInfo?.render.triangles ?? 0,
      geometries: renderInfo?.memory.geometries ?? 0,
      textures: renderInfo?.memory.textures ?? 0,
      heapUsedMB,
      activeChunks: this.activeChunks,
      downloadedMB: +(downloadedBytes / 1048576).toFixed(2),
      pingMs: Math.round(this.networkMetrics.pingMs),
      jitterMs: Math.round(this.networkMetrics.jitterMs),
      serverTickHz: this.networkMetrics.serverTickHz,
      serverPatchHz: this.networkMetrics.serverPatchHz,
      snapshotAgeMs: Math.round(this.networkMetrics.snapshotAgeMs),
      interpDelayMs: Math.round(this.networkMetrics.interpDelayMs),
      ackDelayMs: Math.round(this.networkMetrics.ackDelayMs),
      correctionCount: this.networkMetrics.correctionCount,
      reconnectCount: this.networkMetrics.reconnectCount,
      wsBufferedBytes: this.networkMetrics.wsBufferedBytes,
      rxKbps: +this.networkMetrics.rxKbps.toFixed(1),
      txKbps: +this.networkMetrics.txKbps.toFixed(1),
      remotePlayers: this.networkMetrics.remotePlayers,
      connectionStatus: this.networkMetrics.connectionStatus,
    };
  }

  private diagnoseBottleneck(avgFrameMs: number, avgCpuMs: number, targetFrameMs: number): BottleneckKind {
    if (this.networkMetrics.pingMs > 180 || this.networkMetrics.jitterMs > 45) {
      return 'network';
    }
    if (avgCpuMs > targetFrameMs * 0.55) {
      return 'cpu';
    }
    if (avgFrameMs > targetFrameMs * 1.12 && avgCpuMs < targetFrameMs * 0.45) {
      return 'gpu';
    }
    return 'balanced';
  }

  private getAverage(buf: Float32Array): number {
    let sum = 0;
    for (let i = 0; i < this.sampleCount; i++) sum += buf[i];
    return this.sampleCount > 0 ? sum / this.sampleCount : 0;
  }

  private getPercentile(buf: Float32Array, p: number): number {
    if (this.sampleCount === 0) return 0;
    for (let i = 0; i < this.sampleCount; i++) this.sortedScratch[i] = buf[i];
    const slice = this.sortedScratch.subarray(0, this.sampleCount);
    slice.sort();
    const idx = Math.min(this.sampleCount - 1, Math.floor(this.sampleCount * p));
    return slice[idx];
  }
}

export interface VGrandBenchmarkAPI {
  getViewpoints: () => readonly BenchmarkViewpoint[];
  teleportToViewpoint: (id: string) => boolean;
  getSnapshot: () => PerformanceSnapshot;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
}

declare global {
  interface Window {
    __VGRAND_BENCH__?: VGrandBenchmarkAPI;
  }
}
