import { readSwitches, type PerfSwitches } from "@/lib/perf";
import type { TierName } from "@/types/quality";

/** What each tier keeps (docs/ART_DIRECTION.md, Variants). Never lost on any tier: the build, the climb, the lit beams and their rhythm, the readings and the three interactions. */
export type Tier = {
  name: TierName;
  /** Upper bound for the device pixel ratio. */
  maxDpr: number;
  /** Gerstner waves summed in the sea (the first n of the wave set). */
  waves: number;
  /** The lens refracts what lies behind it, or only the computed environment. */
  refraction: "scene" | "environment";
  /** Shadow map size in texels; 0 means contact shading instead. */
  shadowMapSize: number;
  /** Share of the particle count; the storm's spray runs on every tier. */
  particles: number;
  post: { bloom: boolean; grain: boolean; vignette: boolean };
};

export const tierOrder: readonly TierName[] = ["high", "medium", "low", "minimal"];

export const tiers: Readonly<Record<TierName, Tier>> = {
  high: {
    name: "high",
    maxDpr: 2,
    waves: 12,
    refraction: "scene",
    shadowMapSize: 2048,
    particles: 1,
    post: { bloom: true, grain: true, vignette: true },
  },
  medium: {
    name: "medium",
    maxDpr: 1.5,
    waves: 8,
    refraction: "environment",
    shadowMapSize: 1024,
    particles: 0.75,
    post: { bloom: true, grain: false, vignette: false },
  },
  low: {
    name: "low",
    maxDpr: 1.25,
    waves: 6,
    refraction: "environment",
    shadowMapSize: 0,
    particles: 0.4,
    post: { bloom: false, grain: false, vignette: false },
  },
  minimal: {
    name: "minimal",
    maxDpr: 1,
    waves: 4,
    refraction: "environment",
    shadowMapSize: 0,
    particles: 0,
    post: { bloom: false, grain: false, vignette: false },
  },
};

export function isTierName(value: string | null): value is TierName {
  return value !== null && tierOrder.some((name) => name === value);
}

/**
 * Whether the HDR chain runs (scene/Post.tsx) for a scene that starts on this tier: where the tier has post-processing,
 * for the scene's whole life, so a lowered tier keeps the chain with its effects off and no material compiles again
 * (a program depends on whether it draws into the chain's buffer or to the canvas).
 */
export function runsChain(start: TierName): boolean {
  const { post } = tiers[start];
  return post.bloom || post.grain || post.vignette;
}

export function lowerTier(name: TierName): TierName | null {
  return tierOrder[tierOrder.indexOf(name) + 1] ?? null;
}

export type DeviceProfile = {
  cores: number;
  /** Gigabytes, when the browser tells. */
  memory: number | null;
  /** A touch screen is the main pointer. */
  coarse: boolean;
  /** The shorter side of the screen in CSS pixels. */
  shortSide: number;
};

/** The starting tier per device; PerformanceMonitor lowers it on a sustained frame-rate drop. */
export function pickTier(device: DeviceProfile): TierName {
  const weak = device.cores <= 2 || (device.memory !== null && device.memory <= 2);
  if (weak) return "minimal";
  if (device.coarse && device.shortSide < 600) return "low";
  if (device.coarse || device.cores <= 4 || (device.memory !== null && device.memory <= 4)) return "medium";
  return "high";
}

export function readDevice(): DeviceProfile {
  return {
    cores: navigator.hardwareConcurrency || 4,
    memory: navigator.deviceMemory ?? null,
    coarse: window.matchMedia("(pointer: coarse)").matches,
    shortSide: Math.min(window.screen.width, window.screen.height),
  };
}

export type Overrides = {
  /** ?tier= forces a tier and stops lowering. */
  tier: TierName | null;
  /** ?clock= freezes the scene clock at this many seconds, for reproducible shots. */
  clock: number | null;
  /** The measurement build's switches (lib/perf.ts; temporary, phase 6b, step 6). */
  perf: PerfSwitches;
};

export function readOverrides(search: string): Overrides {
  const params = new URLSearchParams(search);
  const tier = params.get("tier");
  const clock = Number.parseFloat(params.get("clock") ?? "");
  return { tier: isTierName(tier) ? tier : null, clock: Number.isFinite(clock) ? clock : null, perf: readSwitches(params) };
}
