import { float, floatArray, vec2Array } from "./glsl.ts";

/**
 * The sea: a sum of Gerstner waves (docs/ART_DIRECTION.md, Scene and rendering). The same arrays drive the
 * functions here and the GLSL in seaGlsl, so the camera, the DOM and the shaders agree; scripts/check-waves.mjs
 * compares them. World axes: x east, z south, y up, metres. A grid point (x, z) of the still surface moves
 * to (x, z) + offset; the still surface lies at the tide height (tide.ts). Holdfast's storm adds three great waves with
 * a strength and a time of their own (scene/direction.ts stormAt, stormTime), whose crests grow over the reef.
 */

export const gravity = 9.81;

/** Bearing toward which the swell travels, in radians clockwise from north (−z). */
export const swellBearing = 1.75;

/** Gerstner steepness: the share of each wave's amplitude that moves water sideways, sharpening the crests. */
export const chop = 0.85;

/** Fixed-point steps that find the grid point under a world point (seaHeight), at most, and the move in metres that ends them. */
const inverseSteps = 60;
const inverseTolerance = 1e-4;

type WaveSpec = readonly [length: number, steepness: number, turn: number, phase: number];

/**
 * Longest first, since the tiers sum the first 8 (High and Medium), 6 or 4 (lib/quality.ts): wavelength in metres, steepness
 * k·a, turn from the swell bearing in radians, and starting phase. Long swell runs close to the bearing, short
 * wind waves spread wider. Nothing shorter than 6 m: pure sines of 1 to 4 m drew a regular comb over the whole sea.
 */
const specs: readonly WaveSpec[] = [
  [92, 0.035, 0, 0],
  [61, 0.035, 0.19, 2.4],
  [43, 0.037, -0.28, 4.1],
  [29, 0.038, 0.47, 1.3],
  [19.5, 0.04, -0.14, 5.6],
  [13.2, 0.04, 0.66, 3.2],
  [8.9, 0.042, -0.54, 0.7],
  [6.1, 0.042, 0.33, 4.9],
];

export type Wave = {
  /** Unit direction of travel in the xz plane. */
  readonly dirX: number;
  readonly dirZ: number;
  /** Wavenumber 2π/λ and deep-water angular frequency √(g·k). */
  readonly k: number;
  readonly omega: number;
  readonly amplitude: number;
  readonly phase: number;
};

function waveFrom(toward: number, [length, steepness, turn, phase]: WaveSpec): Wave {
  const k = (2 * Math.PI) / length;
  const bearing = toward + turn;
  return { dirX: Math.sin(bearing), dirZ: -Math.cos(bearing), k, omega: Math.sqrt(gravity * k), amplitude: steepness / k, phase };
}

export const waves: readonly Wave[] = specs.map((spec) => waveFrom(swellBearing, spec));

export const waveCount = waves.length;

/**
 * The storm's three great waves (docs/ART_DIRECTION.md, Signature moments 7), on every tier: about 10 m from trough to
 * crest together, running before a wind that has gone round to the north-west, across the swell, so they strike the
 * tower's side toward Holdfast's camera. With the eight waves at the storm's sea state the steepnesses times the chop add
 * up to 0.73, so no crest folds into a loop. The phases let the three crests meet at the tower's weather side 1.5 s
 * before the storm's still (lib/beats.ts holdfastStills).
 */
export const stormBearing = (145 * Math.PI) / 180;

const stormSpecs: readonly WaveSpec[] = [
  [152, 0.105, 0, 4.66],
  [113, 0.1, 0.2, 5.46],
  [84, 0.095, -0.24, 0.12],
];

export const stormWaves: readonly Wave[] = stormSpecs.map((spec) => waveFrom(stormBearing, spec));

export const stormWaveCount = stormWaves.length;

/** The storm as the sea takes it: how much of its waves stands, 0 to 1, and the time they live on, in seconds. */
export type SeaStorm = { readonly strength: number; readonly time: number };

export const noStorm: SeaStorm = { strength: 0, time: 0 };

/**
 * Over the reef the storm's crests grow, as swell does over shoaling water: against a tower of 48 m a wave of 5 m looks
 * small. The height above still water grows by this share on the axis, fading over this many metres from it, and the
 * troughs stay, so they bare the reef. It eases in over the first metre above still water, or the slope would break there.
 */
const reefGrowth = { share: 0.8, reach: 42, ease: 1 } as const;

export type Vec3 = { x: number; y: number; z: number };

const turn = 2 * Math.PI;

function travelled(list: readonly Wave[], time: number, out: Float32Array): Float32Array {
  list.forEach((wave, i) => {
    out[i] = (wave.omega * time) % turn;
  });
  return out;
}

/**
 * Each wave's travelled phase ω·t, wrapped to one turn in double precision. The GLSL reads them as uSeaPhase, so
 * its single precision never meets a large time.
 */
export function wavePhases(time: number, out: Float32Array): Float32Array {
  return travelled(waves, time, out);
}

/** The same for the storm's waves at the storm's own time, which the GLSL reads as uStormPhase. */
export function stormPhases(time: number, out: Float32Array): Float32Array {
  return travelled(stormWaves, time, out);
}

/** The highest the crests can reach above still water on open sea at this sea state and this strength of the storm. */
export function highestCrest(amplitude: number, strength: number): number {
  const sum = (list: readonly Wave[]) => list.reduce((height, wave) => height + wave.amplitude, 0);
  return sum(waves) * amplitude + sum(stormWaves) * strength;
}

/** How far a grid point has moved, and the horizontal move's and the height's derivatives there. */
type Surface = Vec3 & { dxdx: number; dzdz: number; dxdz: number; dydx: number; dydz: number };

function addWaves(list: readonly Wave[], count: number, x: number, z: number, time: number, amplitude: number, out: Surface): void {
  const n = Math.min(count, list.length);
  for (let i = 0; i < n; i += 1) {
    const wave = list[i];
    if (!wave) break;
    const theta = wave.k * (wave.dirX * x + wave.dirZ * z) + wave.phase - ((wave.omega * time) % turn);
    const a = wave.amplitude * amplitude;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    out.x -= chop * a * wave.dirX * s;
    out.z -= chop * a * wave.dirZ * s;
    out.y += a * c;
    const kq = wave.k * chop * a * c;
    const ka = wave.k * a * s;
    out.dxdx -= kq * wave.dirX * wave.dirX;
    out.dzdz -= kq * wave.dirZ * wave.dirZ;
    out.dxdz -= kq * wave.dirX * wave.dirZ;
    out.dydx -= ka * wave.dirX;
    out.dydz -= ka * wave.dirZ;
  }
}

const surface: Surface = { x: 0, y: 0, z: 0, dxdx: 1, dzdz: 1, dxdz: 0, dydx: 0, dydz: 0 };

function surfaceAt(x: number, z: number, time: number, count: number, amplitude: number, storm: SeaStorm): Surface {
  const out = surface;
  out.x = 0;
  out.y = 0;
  out.z = 0;
  out.dxdx = 1;
  out.dzdz = 1;
  out.dxdz = 0;
  out.dydx = 0;
  out.dydz = 0;
  addWaves(waves, count, x, z, time, amplitude, out);
  if (storm.strength <= 0) return out;
  addWaves(stormWaves, stormWaveCount, x, z, storm.time, storm.strength, out);
  if (out.y <= 0) return out;
  const { share, reach, ease } = reefGrowth;
  const grown = share * storm.strength * Math.exp(-(x * x + z * z) / (reach * reach));
  const eased = (out.y * out.y) / (out.y + ease);
  const rate = 1 + (grown * out.y * (out.y + 2 * ease)) / ((out.y + ease) * (out.y + ease));
  const fall = (2 * grown * eased) / (reach * reach);
  out.dydx = out.dydx * rate - fall * x;
  out.dydz = out.dydz * rate - fall * z;
  out.y += grown * eased;
  return out;
}

/**
 * Where the still-surface grid point (x, z) has moved at `time` (seconds), summing the first `count` waves with
 * their amplitudes scaled by `amplitude` (the sea state), and the storm's.
 */
export function seaOffset(x: number, z: number, time: number, count: number, amplitude: number, storm: SeaStorm, out: Vec3): Vec3 {
  const at = surfaceAt(x, z, time, count, amplitude, storm);
  out.x = at.x;
  out.y = at.y;
  out.z = at.z;
  return out;
}

/**
 * What seaOffset gives without the storm, at `points` grid points in a straight line from (x, z), a step apart: x, y and z
 * point after point into `out`. Along it each wave's phase grows evenly, so its sine and cosine are turned from point to
 * point instead of computed anew, many times cheaper.
 */
export function seaOffsetsAlong(
  line: { readonly x: number; readonly z: number; readonly stepX: number; readonly stepZ: number; readonly points: number },
  time: number,
  count: number,
  amplitude: number,
  out: Float32Array,
): Float32Array {
  out.fill(0, 0, line.points * 3);
  const n = Math.min(count, waves.length);
  for (let i = 0; i < n; i += 1) {
    const wave = waves[i];
    if (!wave) break;
    const theta = wave.k * (wave.dirX * line.x + wave.dirZ * line.z) + wave.phase - ((wave.omega * time) % turn);
    const step = wave.k * (wave.dirX * line.stepX + wave.dirZ * line.stepZ);
    const a = wave.amplitude * amplitude;
    const sideX = chop * a * wave.dirX;
    const sideZ = chop * a * wave.dirZ;
    const stepSin = Math.sin(step);
    const stepCos = Math.cos(step);
    let s = Math.sin(theta);
    let c = Math.cos(theta);
    for (let j = 0; j < line.points * 3; j += 3) {
      out[j] = (out[j] ?? 0) - sideX * s;
      out[j + 1] = (out[j + 1] ?? 0) + a * c;
      out[j + 2] = (out[j + 2] ?? 0) - sideZ * s;
      const next = s * stepCos + c * stepSin;
      c = c * stepCos - s * stepSin;
      s = next;
    }
  }
  return out;
}

/** The unit normal of the moved surface at the grid point (x, z), from the analytic tangents. */
export function seaNormal(x: number, z: number, time: number, count: number, amplitude: number, storm: SeaStorm, out: Vec3): Vec3 {
  const { dxdx, dzdz, dxdz, dydx, dydz } = surfaceAt(x, z, time, count, amplitude, storm);
  // normal = (∂P/∂z) × (∂P/∂x), with ∂P/∂x = (dxdx, dydx, dxdz) and ∂P/∂z = (dxdz, dydz, dzdz).
  const nx = dydz * dxdz - dzdz * dydx;
  const ny = dzdz * dxdx - dxdz * dxdz;
  const nz = dxdz * dydx - dydz * dxdx;
  const length = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / length;
  out.y = ny / length;
  out.z = nz / length;
  return out;
}

const scratch: Vec3 = { x: 0, y: 0, z: 0 };

/** Height of the surface above the still level at the world point (x, z): the grid point that moves there is found by fixed-point steps. */
export function seaHeight(x: number, z: number, time: number, count: number, amplitude: number, storm: SeaStorm): number {
  let px = x;
  let pz = z;
  for (let i = 0; i < inverseSteps; i += 1) {
    seaOffset(px, pz, time, count, amplitude, storm, scratch);
    const moved = Math.abs(x - scratch.x - px) + Math.abs(z - scratch.z - pz);
    px = x - scratch.x;
    pz = z - scratch.z;
    if (moved < inverseTolerance) break;
  }
  return seaOffset(px, pz, time, count, amplitude, storm, scratch).y;
}

/**
 * GLSL with the same waves. It declares the uniforms uSeaPhase (wavePhases), uSeaWaves (the tier's wave count),
 * uSeaAmplitude (the sea state), uStormSea (the storm's strength; at 0 its waves are skipped) and uStormPhase
 * (stormPhases), so neither lowering the tier nor the storm recompiles. `width` is the sampling footprint in
 * metres (a grid cell, or a pixel's footprint): waves too short for it fade out instead of aliasing, and
 * seaNormal returns the slope variance they would have added, for the shading to widen its highlight.
 */
export const seaGlsl = /* glsl */ `
const int SEA_WAVES = ${waveCount};
uniform float uSeaPhase[SEA_WAVES];
uniform int uSeaWaves;
uniform float uSeaAmplitude;
${vec2Array("seaDirection", waves.map((wave) => [wave.dirX, wave.dirZ]))}
${floatArray("seaK", waves.map((wave) => wave.k))}
${floatArray("seaA", waves.map((wave) => wave.amplitude))}
${floatArray("seaPhase0", waves.map((wave) => wave.phase))}
const float seaChop = ${float(chop)};

const int STORM_WAVES = ${stormWaveCount};
uniform float uStormSea;
uniform float uStormPhase[STORM_WAVES];
${vec2Array("stormDirection", stormWaves.map((wave) => [wave.dirX, wave.dirZ]))}
${floatArray("stormK", stormWaves.map((wave) => wave.k))}
${floatArray("stormA", stormWaves.map((wave) => wave.amplitude))}
${floatArray("stormPhase0", stormWaves.map((wave) => wave.phase))}

float seaKeep(float k, float width) {
  return 1.0 - smoothstep(0.12, 0.35, width * k * 0.159154943);
}

// How much the storm's crests grow over the reef at a grid point.
float stormGrowth(vec2 p) {
  return ${float(reefGrowth.share)} * uStormSea * exp(-dot(p, p) / ${float(reefGrowth.reach ** 2)});
}

vec3 seaOffset(vec2 p, float width) {
  vec3 offset = vec3(0.0);
  for (int i = 0; i < SEA_WAVES; i++) {
    if (i >= uSeaWaves) break;
    float theta = seaK[i] * dot(seaDirection[i], p) + seaPhase0[i] - uSeaPhase[i];
    float a = seaA[i] * uSeaAmplitude * seaKeep(seaK[i], width);
    float s = sin(theta);
    offset.xz -= seaChop * a * seaDirection[i] * s;
    offset.y += a * cos(theta);
  }
  if (uStormSea > 0.0) {
    for (int i = 0; i < STORM_WAVES; i++) {
      float theta = stormK[i] * dot(stormDirection[i], p) + stormPhase0[i] - uStormPhase[i];
      float a = stormA[i] * uStormSea * seaKeep(stormK[i], width);
      offset.xz -= seaChop * a * stormDirection[i] * sin(theta);
      offset.y += a * cos(theta);
    }
    if (offset.y > 0.0) offset.y += stormGrowth(p) * offset.y * offset.y / (offset.y + ${float(reefGrowth.ease)});
  }
  return offset;
}

vec3 seaNormal(vec2 p, float width, out float jacobian, out float slopeVariance) {
  float dxdx = 1.0;
  float dzdz = 1.0;
  float dxdz = 0.0;
  float height = 0.0;
  vec2 dy = vec2(0.0);
  slopeVariance = 0.0;
  for (int i = 0; i < SEA_WAVES; i++) {
    if (i >= uSeaWaves) break;
    vec2 d = seaDirection[i];
    float theta = seaK[i] * dot(d, p) + seaPhase0[i] - uSeaPhase[i];
    float keep = seaKeep(seaK[i], width);
    float full = seaA[i] * uSeaAmplitude;
    float a = full * keep;
    height += a * cos(theta);
    float kq = seaK[i] * seaChop * a * cos(theta);
    dxdx -= kq * d.x * d.x;
    dzdz -= kq * d.y * d.y;
    dxdz -= kq * d.x * d.y;
    dy -= seaK[i] * a * sin(theta) * d;
    float slope = seaK[i] * full;
    slopeVariance += 0.5 * slope * slope * (1.0 - keep * keep);
  }
  if (uStormSea > 0.0) {
    for (int i = 0; i < STORM_WAVES; i++) {
      vec2 d = stormDirection[i];
      float theta = stormK[i] * dot(d, p) + stormPhase0[i] - uStormPhase[i];
      float keep = seaKeep(stormK[i], width);
      float slope = stormK[i] * stormA[i] * uStormSea;
      float rise = stormA[i] * uStormSea * keep * cos(theta);
      height += rise;
      float kq = stormK[i] * seaChop * rise;
      dxdx -= kq * d.x * d.x;
      dzdz -= kq * d.y * d.y;
      dxdz -= kq * d.x * d.y;
      dy -= slope * keep * sin(theta) * d;
      slopeVariance += 0.5 * slope * slope * (1.0 - keep * keep);
    }
    if (height > 0.0) {
      float grown = stormGrowth(p);
      float over = height + ${float(reefGrowth.ease)};
      dy = dy * (1.0 + grown * height * (over + ${float(reefGrowth.ease)}) / (over * over))
        - ${float(2 / reefGrowth.reach ** 2)} * grown * height * height / over * p;
    }
  }
  jacobian = dxdx * dzdz - dxdz * dxdz;
  vec3 tangentX = vec3(dxdx, dy.x, dxdz);
  vec3 tangentZ = vec3(dxdz, dy.y, dzdz);
  return normalize(cross(tangentZ, tangentX));
}
`;
