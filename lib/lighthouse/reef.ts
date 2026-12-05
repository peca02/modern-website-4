import { float, floatArray } from "./glsl.ts";
import { gradientNoise, noiseGlsl, type NoiseSample } from "./noise.ts";
import { highWater, lowWater } from "./tide.ts";

/**
 * The Anvil: a closed-form height field of the reef in metres above chart datum, centred on the tower's axis
 * (x = z = 0), with its analytic gradient and the same function in GLSL (reefGlsl). A gneiss reef stretched
 * along the strike of its layers: a flat top where the tower stands, steep flanks stepping down into deep water,
 * ridges and gullies along the strike that break the flanks into ledges, bedding planes that terrace every
 * slope, and gradient-noise roughness.
 */

/** The flat top where the tower stands, between low and high water so high water covers it. */
export const reefTop = 3.4;

if (!(lowWater < reefTop && reefTop < highWater)) throw new Error("the reef top must lie between low and high water");

/** Bearing angle (atan2(z, x)) of the strike: the layers, ridges and the reef's long axis run along it. */
const strike = 0.62;
const strikeX = Math.cos(strike);
const strikeZ = Math.sin(strike);

/** Outline radius around the axis: base radius plus harmonics [n, amplitude, phase]; n = 2 stretches it along the strike. */
const outlineBase = 16.5;
const outline: readonly (readonly [number, number, number])[] = [
  [1, 1.6, 2.1],
  [2, 5.2, -2 * strike],
  [3, 1.3, 0.6],
  [5, 0.9, -1.4],
  [7, 0.55, 2.6],
  [9, 0.35, 0.2],
  [12, 0.22, -2.3],
  [15, 0.14, 1.2],
];

/** Depth of the sea floor around the reef. */
const seabed = -9;

/** Steps of the profile across the outline, from the top down: [distance past the outline, drop, width]. */
const steps: readonly (readonly [number, number, number])[] = [
  [0, 1.5, 0.6],
  [5.5, 2.2, 1.4],
  [13, 8.7, 3.6],
];

/** A slight tilt of the whole reef, metres per metre east and south. */
const tilt = [0.02, -0.012] as const;

/** Ridges along the strike: spacing across it, waviness along it, height, and where on the profile they grow. */
const ridgeSpacing = 4.6;
const ridgeWaveLength = 27;
const ridgeWave = 0.9;
const ridgeHeight = 0.62;
/** The ridges are faint on the top and full on the flanks: a ramp over the distance past the outline. */
const ridgeRampAt = -1.5;
const ridgeRampWidth = 2.4;

/** Noise octaves: [amplitude, wavelength, rotation]. */
const octaves: readonly (readonly [number, number, number])[] = [
  [0.42, 9, 0.4],
  [0.2, 4.1, 1.7],
  [0.1, 1.9, 2.6],
  [0.05, 0.9, 0.9],
];

/** Bedding planes: layers of this thickness dipping across the strike, terraced by this share. */
const strataThickness = 0.55;
const strataDip = 0.14;
const strataTerrace = 0.72;

export type Gradient = { x: number; z: number };

const sample: NoiseSample = { value: 0, dx: 0, dy: 0 };

/** Height of the rock above chart datum at (x, z); its gradient goes into `out` when given. */
export function reefHeight(x: number, z: number, out?: Gradient): number {
  const r = Math.max(Math.hypot(x, z), 1e-4);
  const theta = Math.atan2(z, x);

  let radius = outlineBase;
  let radiusSlope = 0;
  for (const [n, amplitude, phase] of outline) {
    radius += amplitude * Math.cos(n * theta + phase);
    radiusSlope -= n * amplitude * Math.sin(n * theta + phase);
  }
  const d = r - radius;
  // ∂d/∂x and ∂d/∂z through r and θ (∂θ/∂x = −z/r², ∂θ/∂z = x/r²).
  const ddx = x / r + (radiusSlope * z) / (r * r);
  const ddz = z / r - (radiusSlope * x) / (r * r);

  let height = seabed + tilt[0] * x + tilt[1] * z;
  let profileSlope = 0;
  for (const [at, drop, width] of steps) {
    const t = Math.tanh((d - at) / width);
    height += drop * 0.5 * (1 - t);
    profileSlope -= (drop * 0.5 * (1 - t * t)) / width;
  }
  let gx = profileSlope * ddx + tilt[0];
  let gz = profileSlope * ddz + tilt[1];

  // Ridges: an asymmetric wave across the strike (steep scarp, gentle dip slope), wavy along it.
  const along = strikeX * x + strikeZ * z;
  const across = -strikeZ * x + strikeX * z;
  const wave = (2 * Math.PI) / ridgeWaveLength;
  const phi = (2 * Math.PI * across) / ridgeSpacing + ridgeWave * Math.sin(wave * along + 0.8);
  const phiAlong = ridgeWave * wave * Math.cos(wave * along + 0.8);
  const phiAcross = (2 * Math.PI) / ridgeSpacing;
  const shape = Math.sin(phi) + 0.38 * Math.sin(2 * phi + 0.4) + 0.14 * Math.sin(3 * phi + 0.9);
  const shapeSlope = Math.cos(phi) + 0.76 * Math.cos(2 * phi + 0.4) + 0.42 * Math.cos(3 * phi + 0.9);
  const ramp = Math.tanh((d - ridgeRampAt) / ridgeRampWidth);
  const reach = 0.5 * (1 + ramp);
  const reachSlope = (0.5 * (1 - ramp * ramp)) / ridgeRampWidth;
  height += ridgeHeight * reach * shape;
  const ridgeAlong = ridgeHeight * reach * shapeSlope * phiAlong;
  const ridgeAcross = ridgeHeight * reach * shapeSlope * phiAcross;
  gx += strikeX * ridgeAlong - strikeZ * ridgeAcross + ridgeHeight * shape * reachSlope * ddx;
  gz += strikeZ * ridgeAlong + strikeX * ridgeAcross + ridgeHeight * shape * reachSlope * ddz;

  for (const [amplitude, wavelength, rotation] of octaves) {
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    const f = 1 / wavelength;
    gradientNoise(f * (c * x - s * z), f * (s * x + c * z), sample);
    height += amplitude * sample.value;
    gx += amplitude * f * (sample.dx * c + sample.dy * s);
    gz += amplitude * f * (-sample.dx * s + sample.dy * c);
  }

  // Terrace along the dipping bedding planes: g(q) = q − σ·sin(2πq)/(2π) flattens each plane.
  const plane = strataDip * across;
  const q = (height - plane) / strataThickness;
  const terrace = strataThickness * (q - (strataTerrace * Math.sin(2 * Math.PI * q)) / (2 * Math.PI)) + plane;
  if (out) {
    const keep = 1 - strataTerrace * Math.cos(2 * Math.PI * q);
    const planeX = -strataDip * strikeZ;
    const planeZ = strataDip * strikeX;
    out.x = keep * (gx - planeX) + planeX;
    out.z = keep * (gz - planeZ) + planeZ;
  }
  return terrace;
}

/** Outline radius at the angle θ = atan2(z, x): where the top ends and the first flank starts. */
export function reefOutline(theta: number): number {
  let radius = outlineBase;
  for (const [n, amplitude, phase] of outline) radius += amplitude * Math.cos(n * theta + phase);
  return radius;
}

/** GLSL with the same function: reefHeight(p) and reefHeight(p, gradient), p in world xz. Includes noiseGlsl. */
export const reefGlsl = /* glsl */ `
${noiseGlsl}
${floatArray("reefOutlineN", outline.map(([n]) => n))}
${floatArray("reefOutlineA", outline.map(([, amplitude]) => amplitude))}
${floatArray("reefOutlinePhase", outline.map(([, , phase]) => phase))}
${floatArray("reefStepAt", steps.map(([at]) => at))}
${floatArray("reefStepDrop", steps.map(([, drop]) => drop))}
${floatArray("reefStepWidth", steps.map(([, , width]) => width))}
${floatArray("reefOctaveA", octaves.map(([amplitude]) => amplitude))}
${floatArray("reefOctaveF", octaves.map(([, wavelength]) => 1 / wavelength))}
${floatArray("reefOctaveRotation", octaves.map(([, , rotation]) => rotation))}

float reefHeight(vec2 p, out vec2 gradient) {
  float r = max(length(p), 1e-4);
  float theta = atan(p.y, p.x);
  float radius = ${float(outlineBase)};
  float radiusSlope = 0.0;
  for (int i = 0; i < ${outline.length}; i++) {
    float angle = reefOutlineN[i] * theta + reefOutlinePhase[i];
    radius += reefOutlineA[i] * cos(angle);
    radiusSlope -= reefOutlineN[i] * reefOutlineA[i] * sin(angle);
  }
  float d = r - radius;
  vec2 dd = vec2(p.x / r + radiusSlope * p.y / (r * r), p.y / r - radiusSlope * p.x / (r * r));

  vec2 tilt = vec2(${float(tilt[0])}, ${float(tilt[1])});
  float height = ${float(seabed)} + dot(tilt, p);
  float profileSlope = 0.0;
  for (int i = 0; i < ${steps.length}; i++) {
    float t = tanh((d - reefStepAt[i]) / reefStepWidth[i]);
    height += reefStepDrop[i] * 0.5 * (1.0 - t);
    profileSlope -= reefStepDrop[i] * 0.5 * (1.0 - t * t) / reefStepWidth[i];
  }
  vec2 g = profileSlope * dd + tilt;

  vec2 strike = vec2(${float(strikeX)}, ${float(strikeZ)});
  vec2 acrossAxis = vec2(-strike.y, strike.x);
  float along = dot(strike, p);
  float across = dot(acrossAxis, p);
  float wave = ${float((2 * Math.PI) / ridgeWaveLength)};
  float phi = ${float((2 * Math.PI) / ridgeSpacing)} * across + ${float(ridgeWave)} * sin(wave * along + 0.8);
  float phiAlong = ${float(ridgeWave)} * wave * cos(wave * along + 0.8);
  float shape = sin(phi) + 0.38 * sin(2.0 * phi + 0.4) + 0.14 * sin(3.0 * phi + 0.9);
  float shapeSlope = cos(phi) + 0.76 * cos(2.0 * phi + 0.4) + 0.42 * cos(3.0 * phi + 0.9);
  float ramp = tanh((d - ${float(ridgeRampAt)}) / ${float(ridgeRampWidth)});
  float reach = 0.5 * (1.0 + ramp);
  float reachSlope = 0.5 * (1.0 - ramp * ramp) / ${float(ridgeRampWidth)};
  height += ${float(ridgeHeight)} * reach * shape;
  g += ${float(ridgeHeight)} * reach * shapeSlope * (phiAlong * strike + ${float((2 * Math.PI) / ridgeSpacing)} * acrossAxis);
  g += ${float(ridgeHeight)} * shape * reachSlope * dd;

  for (int i = 0; i < ${octaves.length}; i++) {
    float c = cos(reefOctaveRotation[i]);
    float s = sin(reefOctaveRotation[i]);
    float f = reefOctaveF[i];
    vec3 n = gradientNoise(f * vec2(c * p.x - s * p.y, s * p.x + c * p.y));
    height += reefOctaveA[i] * n.x;
    g += reefOctaveA[i] * f * vec2(n.y * c + n.z * s, -n.y * s + n.z * c);
  }

  float plane = ${float(strataDip)} * across;
  float q = (height - plane) / ${float(strataThickness)};
  float terrace = ${float(strataThickness)} * (q - ${float(strataTerrace)} * sin(6.28318531 * q) / 6.28318531) + plane;
  float keep = 1.0 - ${float(strataTerrace)} * cos(6.28318531 * q);
  vec2 planeSlope = ${float(strataDip)} * acrossAxis;
  gradient = keep * (g - planeSlope) + planeSlope;
  return terrace;
}

float reefHeight(vec2 p) {
  vec2 gradient;
  return reefHeight(p, gradient);
}
`;
