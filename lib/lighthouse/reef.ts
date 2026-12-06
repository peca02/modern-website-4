import { float, floatArray } from "./glsl.ts";
import { gradientNoise, type NoiseSample } from "./noise.ts";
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
export const reefStrike = 0.62;
const strikeX = Math.cos(reefStrike);
const strikeZ = Math.sin(reefStrike);

/** Outline radius around the axis: base radius plus harmonics [n, amplitude, phase]; n = 2 stretches it along the strike. */
const outlineBase = 16.5;
const outline: readonly (readonly [number, number, number])[] = [
  [1, 1.6, 2.1],
  [2, 5.2, -2 * reefStrike],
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
/** Irregular ridges: their phase wanders by this many radians and their height by this share, over these lengths (across, along). */
const ridgeWander = 1.7;
const ridgeWanderScale = [13, 21] as const;
const ridgeSwell = 0.55;
const ridgeSwellScale = [17, 29] as const;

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
const strataTerrace = 0.88;

/**
 * Joints across the strike: shallow grooves that break the ridges and ledges into blocks, about this far apart
 * along the strike, at most this deep and this wide, wandering by this share of their spacing over these lengths
 * (across, along). Each joint fades in and out along its length, over this length.
 */
const jointSpacing = 6.5;
const jointDepth = 0.2;
const jointWidth = 0.3;
const jointWander = 0.45;
const jointWanderAcross = 9;
const jointWanderAlong = 23;
const jointFade = 7;

export type Gradient = { x: number; z: number };

const sample: NoiseSample = { value: 0, dx: 0, dy: 0 };
const jointSample: NoiseSample = { value: 0, dx: 0, dy: 0 };

/** A joint's strength along its length: 0.2–1 from noise n, and its derivative by n. */
function jointStrength(n: number): [number, number] {
  const t = Math.min(Math.max((n + 0.3) / 0.6, 0), 1);
  return [0.2 + 0.8 * t * t * (3 - 2 * t), (0.8 * 6 * t * (1 - t)) / 0.6];
}

/** The joint groove's share at (x, z), 1 on the floor of a full joint and 0 between joints; its gradient goes into `out`. */
export function reefJoint(x: number, z: number, out: Gradient): number {
  const along = strikeX * x + strikeZ * z;
  const across = -strikeZ * x + strikeX * z;
  gradientNoise(across / jointWanderAcross, along / jointWanderAlong, jointSample);
  const phase = along / jointSpacing + jointWander * jointSample.value;
  const phaseAlong = 1 / jointSpacing + (jointWander * jointSample.dy) / jointWanderAlong;
  const phaseAcross = (jointWander * jointSample.dx) / jointWanderAcross;
  const index = Math.floor(phase + 0.5);
  const offset = (phase + 0.5 - index - 0.5) * jointSpacing;
  gradientNoise(across / jointFade, index * 3.7 + 0.5, jointSample);
  const [strength, strengthSlope] = jointStrength(jointSample.value);
  const strengthAcross = (strengthSlope * jointSample.dx) / jointFade;
  const shape = Math.exp(-((offset / jointWidth) ** 2));
  const slope = ((strength * shape * -2 * offset) / (jointWidth * jointWidth)) * jointSpacing;
  const gradientAlong = slope * phaseAlong;
  const gradientAcross = slope * phaseAcross + shape * strengthAcross;
  out.x = strikeX * gradientAlong - strikeZ * gradientAcross;
  out.z = strikeZ * gradientAlong + strikeX * gradientAcross;
  return strength * shape;
}

const joint: Gradient = { x: 0, z: 0 };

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
  gradientNoise(across / ridgeWanderScale[0], along / ridgeWanderScale[1], sample);
  const phi = (2 * Math.PI * across) / ridgeSpacing + ridgeWave * Math.sin(wave * along + 0.8) + ridgeWander * sample.value;
  const phiAlong = ridgeWave * wave * Math.cos(wave * along + 0.8) + (ridgeWander * sample.dy) / ridgeWanderScale[1];
  const phiAcross = (2 * Math.PI) / ridgeSpacing + (ridgeWander * sample.dx) / ridgeWanderScale[0];
  gradientNoise(across / ridgeSwellScale[0] + 3.3, along / ridgeSwellScale[1] - 1.1, sample);
  const swell = ridgeHeight * (1 + ridgeSwell * sample.value);
  const swellAlong = (ridgeHeight * ridgeSwell * sample.dy) / ridgeSwellScale[1];
  const swellAcross = (ridgeHeight * ridgeSwell * sample.dx) / ridgeSwellScale[0];
  const shape = Math.sin(phi) + 0.38 * Math.sin(2 * phi + 0.4) + 0.14 * Math.sin(3 * phi + 0.9);
  const shapeSlope = Math.cos(phi) + 0.76 * Math.cos(2 * phi + 0.4) + 0.42 * Math.cos(3 * phi + 0.9);
  const ramp = Math.tanh((d - ridgeRampAt) / ridgeRampWidth);
  const reach = 0.5 * (1 + ramp);
  const reachSlope = (0.5 * (1 - ramp * ramp)) / ridgeRampWidth;
  height += swell * reach * shape;
  const ridgeAlong = swell * reach * shapeSlope * phiAlong + reach * shape * swellAlong;
  const ridgeAcross = swell * reach * shapeSlope * phiAcross + reach * shape * swellAcross;
  gx += strikeX * ridgeAlong - strikeZ * ridgeAcross + swell * shape * reachSlope * ddx;
  gz += strikeZ * ridgeAlong + strikeX * ridgeAcross + swell * shape * reachSlope * ddz;

  for (const [amplitude, wavelength, rotation] of octaves) {
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    const f = 1 / wavelength;
    gradientNoise(f * (c * x - s * z), f * (s * x + c * z), sample);
    height += amplitude * sample.value;
    gx += amplitude * f * (sample.dx * c + sample.dy * s);
    gz += amplitude * f * (-sample.dx * s + sample.dy * c);
  }

  height -= jointDepth * reefJoint(x, z, joint);
  gx -= jointDepth * joint.x;
  gz -= jointDepth * joint.z;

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

/** GLSL with the same function: reefHeight(p) and reefHeight(p, gradient), p in world xz. Needs noiseGlsl (noise.ts) before it. */
export const reefGlsl = /* glsl */ `
${floatArray("reefOutlineN", outline.map(([n]) => n))}
${floatArray("reefOutlineA", outline.map(([, amplitude]) => amplitude))}
${floatArray("reefOutlineCos", outline.map(([, , phase]) => Math.cos(phase)))}
${floatArray("reefOutlineSin", outline.map(([, , phase]) => Math.sin(phase)))}
${floatArray("reefStepAt", steps.map(([at]) => at))}
${floatArray("reefStepDrop", steps.map(([, drop]) => drop))}
${floatArray("reefStepWidth", steps.map(([, , width]) => width))}
${floatArray("reefOctaveA", octaves.map(([amplitude]) => amplitude))}
${floatArray("reefOctaveF", octaves.map(([, wavelength]) => 1 / wavelength))}
${floatArray("reefOctaveCos", octaves.map(([, , rotation]) => Math.cos(rotation)))}
${floatArray("reefOctaveSin", octaves.map(([, , rotation]) => Math.sin(rotation)))}

// GPUs lose precision in sin and cos of large arguments: every angle is wrapped into one turn first.
float reefTurn(float angle) {
  return angle - 6.28318531 * floor(angle * 0.159154943);
}

// The joint near p: the groove's share (1 on the floor of a full joint) and its gradient; also the distance to the
// joint's line along the strike (metres) and the joint's strength there (0.2–1).
float reefJoint(vec2 p, out vec2 gradient, out float offset, out float strength) {
  vec2 strike = vec2(${float(strikeX)}, ${float(strikeZ)});
  vec2 acrossAxis = vec2(-strike.y, strike.x);
  float along = dot(strike, p);
  float across = dot(acrossAxis, p);
  vec3 n = gradientNoise(vec2(across / ${float(jointWanderAcross)}, along / ${float(jointWanderAlong)}));
  float phase = along / ${float(jointSpacing)} + ${float(jointWander)} * n.x;
  float phaseAlong = ${float(1 / jointSpacing)} + ${float(jointWander / jointWanderAlong)} * n.z;
  float phaseAcross = ${float(jointWander / jointWanderAcross)} * n.y;
  float index = floor(phase + 0.5);
  offset = (phase - index) * ${float(jointSpacing)};
  vec3 fade = gradientNoise(vec2(across / ${float(jointFade)}, index * 3.7 + 0.5));
  float t = clamp((fade.x + 0.3) / 0.6, 0.0, 1.0);
  strength = 0.2 + 0.8 * t * t * (3.0 - 2.0 * t);
  float strengthAcross = 0.8 * 6.0 * t * (1.0 - t) / 0.6 * fade.y / ${float(jointFade)};
  float shape = exp(-offset * offset / ${float(jointWidth * jointWidth)});
  float slope = strength * shape * -2.0 * offset / ${float(jointWidth * jointWidth)} * ${float(jointSpacing)};
  gradient = strike * (slope * phaseAlong) + acrossAxis * (slope * phaseAcross + shape * strengthAcross);
  return strength * shape;
}

float reefHeight(vec2 p, out vec2 gradient) {
  float r = max(length(p), 1e-4);
  // cos nθ and sin nθ as powers of (cos θ, sin θ) = p / r: exact where GPU sine and cosine are approximations.
  vec2 unit = p / r;
  vec2 power = vec2(1.0, 0.0);
  float radius = ${float(outlineBase)};
  float radiusSlope = 0.0;
  int harmonic = 0;
  for (int n = 1; n <= ${outline[outline.length - 1]?.[0] ?? 0}; n++) {
    power = vec2(power.x * unit.x - power.y * unit.y, power.x * unit.y + power.y * unit.x);
    if (harmonic < ${outline.length} && float(n) == reefOutlineN[harmonic]) {
      float cosine = power.x * reefOutlineCos[harmonic] - power.y * reefOutlineSin[harmonic];
      float sine = power.y * reefOutlineCos[harmonic] + power.x * reefOutlineSin[harmonic];
      radius += reefOutlineA[harmonic] * cosine;
      radiusSlope -= reefOutlineN[harmonic] * reefOutlineA[harmonic] * sine;
      harmonic++;
    }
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
  vec3 wander = gradientNoise(vec2(across / ${float(ridgeWanderScale[0])}, along / ${float(ridgeWanderScale[1])}));
  float phi = ${float((2 * Math.PI) / ridgeSpacing)} * across + ${float(ridgeWave)} * sin(reefTurn(wave * along + 0.8)) + ${float(ridgeWander)} * wander.x;
  float phiAlong = ${float(ridgeWave)} * wave * cos(reefTurn(wave * along + 0.8)) + ${float(ridgeWander / ridgeWanderScale[1])} * wander.z;
  float phiAcross = ${float((2 * Math.PI) / ridgeSpacing)} + ${float(ridgeWander / ridgeWanderScale[0])} * wander.y;
  vec3 swellNoise = gradientNoise(vec2(across / ${float(ridgeSwellScale[0])} + 3.3, along / ${float(ridgeSwellScale[1])} - 1.1));
  float swell = ${float(ridgeHeight)} * (1.0 + ${float(ridgeSwell)} * swellNoise.x);
  vec2 swellGradient = ${float(ridgeHeight * ridgeSwell)} * (strike * swellNoise.z / ${float(ridgeSwellScale[1])} + acrossAxis * swellNoise.y / ${float(ridgeSwellScale[0])});
  phi = reefTurn(phi);
  float phi2 = reefTurn(2.0 * phi + 0.4);
  float phi3 = reefTurn(3.0 * phi + 0.9);
  float shape = sin(phi) + 0.38 * sin(phi2) + 0.14 * sin(phi3);
  float shapeSlope = cos(phi) + 0.76 * cos(phi2) + 0.42 * cos(phi3);
  float ramp = tanh((d - ${float(ridgeRampAt)}) / ${float(ridgeRampWidth)});
  float reach = 0.5 * (1.0 + ramp);
  float reachSlope = 0.5 * (1.0 - ramp * ramp) / ${float(ridgeRampWidth)};
  height += swell * reach * shape;
  g += swell * reach * shapeSlope * (phiAlong * strike + phiAcross * acrossAxis) + reach * shape * swellGradient;
  g += swell * shape * reachSlope * dd;

  for (int i = 0; i < ${octaves.length}; i++) {
    float c = reefOctaveCos[i];
    float s = reefOctaveSin[i];
    float f = reefOctaveF[i];
    vec3 n = gradientNoise(f * vec2(c * p.x - s * p.y, s * p.x + c * p.y));
    height += reefOctaveA[i] * n.x;
    g += reefOctaveA[i] * f * vec2(n.y * c + n.z * s, -n.y * s + n.z * c);
  }

  vec2 jointSlope;
  float jointOffset;
  float jointStrength;
  height -= ${float(jointDepth)} * reefJoint(p, jointSlope, jointOffset, jointStrength);
  g -= ${float(jointDepth)} * jointSlope;

  float plane = ${float(strataDip)} * across;
  float q = (height - plane) / ${float(strataThickness)};
  float turn = 6.28318531 * fract(q);
  float terrace = ${float(strataThickness)} * (q - ${float(strataTerrace)} * sin(turn) / 6.28318531) + plane;
  float keep = 1.0 - ${float(strataTerrace)} * cos(turn);
  vec2 planeSlope = ${float(strataDip)} * acrossAxis;
  gradient = keep * (g - planeSlope) + planeSlope;
  return terrace;
}

float reefHeight(vec2 p) {
  vec2 gradient;
  return reefHeight(p, gradient);
}

// The bedding at a point of the rock: layer boundaries at whole numbers, the terraces' treads on them.
float reefStratum(vec3 p) {
  float across = dot(vec2(${float(-strikeZ)}, ${float(strikeX)}), p.xz);
  return (p.y - ${float(strataDip)} * across) / ${float(strataThickness)};
}
`;
