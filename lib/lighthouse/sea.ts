import { float, floatArray, vec2Array } from "./glsl.ts";

/**
 * The sea: a sum of Gerstner waves (docs/ART_DIRECTION.md, Scene and rendering). The same arrays drive the
 * functions here and the GLSL in seaGlsl, so the camera, the DOM and the shaders agree; scripts/check-waves.mjs
 * compares them. World axes: x east, z south, y up, metres. A grid point (x, z) of the still surface moves
 * to (x, z) + offset; the still surface lies at the tide height (tide.ts).
 */

export const gravity = 9.81;

/** Bearing toward which the swell travels, in radians clockwise from north (−z). */
export const swellBearing = 1.75;

/** Gerstner steepness: the share of each wave's amplitude that moves water sideways, sharpening the crests. */
export const chop = 0.85;

/** Fixed-point steps that find the grid point under a world point (seaHeight). */
const inverseSteps = 8;

type WaveSpec = readonly [length: number, steepness: number, turn: number, phase: number];

/**
 * Longest first, since the tiers sum the first 12, 8, 6 or 4 (lib/quality.ts): wavelength in metres, steepness
 * k·a, turn from the swell bearing in radians, and starting phase. Long swell runs close to the bearing, short
 * wind waves spread wider.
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
  [4.2, 0.044, -0.91, 2],
  [2.9, 0.044, 1.12, 5.9],
  [2, 0.045, -0.42, 1.6],
  [1.4, 0.045, 0.77, 3.8],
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

export const waves: readonly Wave[] = specs.map(([length, steepness, turn, phase]) => {
  const k = (2 * Math.PI) / length;
  const bearing = swellBearing + turn;
  return { dirX: Math.sin(bearing), dirZ: -Math.cos(bearing), k, omega: Math.sqrt(gravity * k), amplitude: steepness / k, phase };
});

export const waveCount = waves.length;

export type Vec3 = { x: number; y: number; z: number };

const turn = 2 * Math.PI;

/**
 * Each wave's travelled phase ω·t, wrapped to one turn in double precision. The GLSL reads them as uSeaPhase, so
 * its single precision never meets a large time.
 */
export function wavePhases(time: number, out: Float32Array): Float32Array {
  waves.forEach((wave, i) => {
    out[i] = (wave.omega * time) % turn;
  });
  return out;
}

/**
 * Where the still-surface grid point (x, z) has moved at `time` (seconds), summing the first `count` waves with
 * their amplitudes scaled by `amplitude` (the sea state).
 */
export function seaOffset(x: number, z: number, time: number, count: number, amplitude: number, out: Vec3): Vec3 {
  let ox = 0;
  let oy = 0;
  let oz = 0;
  const n = Math.min(count, waveCount);
  for (let i = 0; i < n; i += 1) {
    const wave = waves[i];
    if (!wave) break;
    const theta = wave.k * (wave.dirX * x + wave.dirZ * z) + wave.phase - ((wave.omega * time) % turn);
    const a = wave.amplitude * amplitude;
    const s = Math.sin(theta);
    ox -= chop * a * wave.dirX * s;
    oz -= chop * a * wave.dirZ * s;
    oy += a * Math.cos(theta);
  }
  out.x = ox;
  out.y = oy;
  out.z = oz;
  return out;
}

/** The unit normal of the moved surface at the grid point (x, z), from the analytic tangents. */
export function seaNormal(x: number, z: number, time: number, count: number, amplitude: number, out: Vec3): Vec3 {
  let dxdx = 1;
  let dzdz = 1;
  let dxdz = 0;
  let dydx = 0;
  let dydz = 0;
  const n = Math.min(count, waveCount);
  for (let i = 0; i < n; i += 1) {
    const wave = waves[i];
    if (!wave) break;
    const theta = wave.k * (wave.dirX * x + wave.dirZ * z) + wave.phase - ((wave.omega * time) % turn);
    const a = wave.amplitude * amplitude;
    const kq = wave.k * chop * a * Math.cos(theta);
    const ka = wave.k * a * Math.sin(theta);
    dxdx -= kq * wave.dirX * wave.dirX;
    dzdz -= kq * wave.dirZ * wave.dirZ;
    dxdz -= kq * wave.dirX * wave.dirZ;
    dydx -= ka * wave.dirX;
    dydz -= ka * wave.dirZ;
  }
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
export function seaHeight(x: number, z: number, time: number, count: number, amplitude: number): number {
  let px = x;
  let pz = z;
  for (let i = 0; i < inverseSteps; i += 1) {
    seaOffset(px, pz, time, count, amplitude, scratch);
    px = x - scratch.x;
    pz = z - scratch.z;
  }
  return seaOffset(px, pz, time, count, amplitude, scratch).y;
}

/**
 * GLSL with the same waves. It declares the uniforms uSeaPhase (wavePhases), uSeaWaves (the tier's wave count)
 * and uSeaAmplitude (the sea state), so lowering the tier never recompiles. `width` is the sampling footprint in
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

float seaKeep(int i, float width) {
  return 1.0 - smoothstep(0.12, 0.35, width * seaK[i] * 0.159154943);
}

vec3 seaOffset(vec2 p, float width) {
  vec3 offset = vec3(0.0);
  for (int i = 0; i < SEA_WAVES; i++) {
    if (i >= uSeaWaves) break;
    float theta = seaK[i] * dot(seaDirection[i], p) + seaPhase0[i] - uSeaPhase[i];
    float a = seaA[i] * uSeaAmplitude * seaKeep(i, width);
    float s = sin(theta);
    offset.xz -= seaChop * a * seaDirection[i] * s;
    offset.y += a * cos(theta);
  }
  return offset;
}

vec3 seaNormal(vec2 p, float width, out float jacobian, out float slopeVariance) {
  float dxdx = 1.0;
  float dzdz = 1.0;
  float dxdz = 0.0;
  vec2 dy = vec2(0.0);
  slopeVariance = 0.0;
  for (int i = 0; i < SEA_WAVES; i++) {
    if (i >= uSeaWaves) break;
    vec2 d = seaDirection[i];
    float theta = seaK[i] * dot(d, p) + seaPhase0[i] - uSeaPhase[i];
    float keep = seaKeep(i, width);
    float full = seaA[i] * uSeaAmplitude;
    float a = full * keep;
    float kq = seaK[i] * seaChop * a * cos(theta);
    dxdx -= kq * d.x * d.x;
    dzdz -= kq * d.y * d.y;
    dxdz -= kq * d.x * d.y;
    dy -= seaK[i] * a * sin(theta) * d;
    float slope = seaK[i] * full;
    slopeVariance += 0.5 * slope * slope * (1.0 - keep * keep);
  }
  jacobian = dxdx * dzdz - dxdz * dxdz;
  vec3 tangentX = vec3(dxdx, dy.x, dxdz);
  vec3 tangentZ = vec3(dxdz, dy.y, dzdz);
  return normalize(cross(tangentZ, tangentX));
}
`;
