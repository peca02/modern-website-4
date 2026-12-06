import { Vector3, Vector4, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { srgbToLinear, type Rgb } from "@/lib/palette";
import { sample, type Key } from "@/lib/track";
import { inverseToneMap, type Operator } from "@/scene/sky/toneMapping";

/**
 * The sky, its glow and the height fog, shared by every material that shows sky or stands in fog. The Director
 * writes these uniforms once a frame; sky, sea and stone read the same objects. The horizon is anchored to the
 * page: its base radiance is solved through the inverse tone mapping so that the horizon behind the text column
 * displays as the page colour (docs/ART_DIRECTION.md, Scene and rendering).
 */
export const atmosphere = {
  /** Unit vector toward the sun. */
  uSunDirection: { value: new Vector3(0, 1, 0) },
  /** Direct sunlight reaching the scene: illuminance colour, after the air mass and the fog. */
  uSunLight: { value: new Vector3() },
  /** Radiance of the sun's disc, for the sky and reflections. */
  uSunDisc: { value: new Vector3() },
  /** Base horizon radiance (solved), the zenith, and the sun-side glow added near the horizon. */
  uHorizon: { value: new Vector3(1, 1, 1) },
  /**
   * Where the glow gives way to the text: the horizontal direction behind the text column (x, z) and whether
   * the glow fades out around it (1) or not (0), so the warm sky stays on the tower's side.
   */
  uGlowMask: { value: new Vector3(0, -1, 0) },
  uZenith: { value: new Vector3(0.5, 0.6, 0.9) },
  uGlow: { value: new Vector3() },
  /** Height fog: density at its base (per metre), height scale (metres), base height. */
  uFog: { value: new Vector3(0.01, 50, 0) },
  /** Clouds: cover 0–1, sunlit brightness, shadowed brightness, drift time in seconds. */
  uCloud: { value: new Vector4(0, 1, 0.5, 0) },
} satisfies Record<string, IUniform>;

/** Sun-side glow: a broad lobe and a tighter one around the sun's direction (mu = cos of the angle to it). */
const glowBroad = 4;
const glowTight = 28;
const glowTightShare = 0.35;

export function glowLobe(mu: number): number {
  const m = Math.max(mu, 0);
  return (1 - glowTightShare) * m ** glowBroad + glowTightShare * m ** glowTight;
}

/** Within these angles of the text column's direction the glow is gone, beyond them whole (cosines). */
const maskInner = Math.cos((16 * Math.PI) / 180);
const maskOuter = Math.cos((36 * Math.PI) / 180);

/** Angular radius of the sun's disc in radians, and the elevation scale of the blend from horizon to zenith. */
const discRadius = 0.0047;
const zenithScale = 0.26;

/** Needs noiseGlsl (lib/lighthouse/noise.ts) before it. */
export const skyGlsl = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uSunLight;
uniform vec3 uSunDisc;
uniform vec3 uHorizon;
uniform vec3 uGlowMask;
uniform vec3 uZenith;
uniform vec3 uGlow;
uniform vec3 uFog;
uniform vec4 uCloud;

float skyGlowLobe(float mu) {
  float m = max(mu, 0.0);
  return ${float(1 - glowTightShare)} * pow(m, ${float(glowBroad)}) + ${float(glowTightShare)} * pow(m, ${float(glowTight)});
}

float skyGlowMask(vec3 direction) {
  float level = length(direction.xz);
  float toText = level > 1e-4 ? dot(direction.xz / level, uGlowMask.xy) : 0.0;
  return mix(1.0, 1.0 - smoothstep(${float(maskOuter)}, ${float(maskInner)}, toText), uGlowMask.z);
}

// The sky at the horizon in this direction; fog takes the same colour, so sea and sky meet without a seam.
vec3 skyHorizon(vec3 direction) {
  return uHorizon + uGlow * skyGlowLobe(dot(direction, uSunDirection)) * skyGlowMask(direction);
}

// From horizon to zenith: flat at the horizon, so the band behind the text column holds the horizon colour.
float skyZenithBlend(float up) {
  float e = max(up, 0.0) / ${float(zenithScale)};
  return 1.0 - exp(-e * e);
}

float skyFbm(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    value += amplitude * gradientNoise(p).x;
    p = turn * p * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return value;
}

// Two cloud layers seen along this direction from the camera: density and colour (premultiplied by density).
vec4 skyClouds(vec3 direction, int octaves) {
  if (uCloud.x <= 0.0 || direction.y <= 0.0) return vec4(0.0);
  float mu = dot(direction, uSunDirection);
  float forward = 0.5 + 0.5 * pow(max(mu, 0.0), 6.0);
  vec3 ambient = mix(uHorizon, uZenith, 0.6);
  vec3 lit = uSunLight * ${float(1 / Math.PI)};

  float distance = (1500.0 - cameraPosition.y) / max(direction.y, 0.02);
  vec2 drift = vec2(uCloud.w * 2.2, uCloud.w * 0.7);
  vec2 p = (cameraPosition.xz + direction.xz * distance + drift) / 2600.0;
  float shape = skyFbm(p, octaves) * 0.85 + 0.5;
  float density = smoothstep(1.0 - uCloud.x, 1.0 - uCloud.x + 0.28, shape);
  float thickness = smoothstep(1.0 - uCloud.x, 1.25 - uCloud.x * 0.5, shape);
  vec3 colour = ambient * mix(uCloud.y, uCloud.z, thickness) + lit * forward * mix(1.0, 0.35, thickness);

  float high = (9000.0 - cameraPosition.y) / max(direction.y, 0.02);
  vec2 q = (cameraPosition.xz + direction.xz * high + drift * 3.0) / vec2(9000.0, 2400.0);
  float streak = smoothstep(0.62 - uCloud.x * 0.25, 0.95, skyFbm(q, max(octaves - 2, 1)) + 0.5) * 0.45;
  vec3 cirrus = ambient * 1.1 + lit * forward * 0.8;

  // Clouds thin out toward the horizon, so the band behind the text column holds the horizon colour.
  float fade = smoothstep(0.02, 0.14, direction.y) * exp(-distance / 40000.0);
  density *= fade;
  streak *= fade * (1.0 - density);
  return vec4(colour * density + cirrus * streak, density + streak);
}

vec3 skyRadiance(vec3 direction, int octaves) {
  float mu = dot(direction, uSunDirection);
  vec3 horizon = skyHorizon(direction);
  vec3 zenith = uZenith + uGlow * 0.25 * skyGlowLobe(mu);
  vec3 sky = mix(horizon, zenith, skyZenithBlend(direction.y));
  float disc = smoothstep(cos(${float(discRadius * 1.25)}), cos(${float(discRadius * 0.75)}), mu);
  sky += uSunDisc * disc * smoothstep(-0.004, 0.004, direction.y);
  vec4 clouds = skyClouds(direction, octaves);
  return sky * (1.0 - clouds.a) + clouds.rgb;
}

// Optical depth of the height fog from the camera along a unit direction over a distance (infinite when < 0).
float fogDepth(vec3 direction, float distance) {
  float density = uFog.x * exp(-max(cameraPosition.y - uFog.z, 0.0) / uFog.y);
  float rise = direction.y / uFog.y;
  if (distance < 0.0) return rise > 1e-5 ? density / rise : 1e9;
  float k = rise * distance;
  float shape = abs(k) < 1e-4 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
  return density * distance * shape;
}

// A surface at this world position, seen through the fog.
vec3 applyFog(vec3 colour, vec3 worldPosition) {
  vec3 ray = worldPosition - cameraPosition;
  float distance = length(ray);
  vec3 direction = ray / max(distance, 1e-4);
  return mix(skyHorizon(direction), colour, exp(-fogDepth(direction, distance)));
}
`;

const zenithTint: readonly (readonly [number, readonly [number, number, number]])[] = [
  [-18, [0.22, 0.3, 0.62]],
  [-6, [0.22, 0.3, 0.72]],
  [0, [0.3, 0.42, 0.86]],
  [8, [0.36, 0.55, 1]],
  [30, [0.38, 0.6, 1.05]],
];

const glowTint: readonly (readonly [number, readonly [number, number, number]])[] = [
  [-12, [0, 0, 0]],
  [-4, [0.7, 0.28, 0.16]],
  [0, [1.5, 0.72, 0.34]],
  [6, [1, 0.74, 0.5]],
  [20, [0.55, 0.5, 0.45]],
  [45, [0.4, 0.4, 0.38]],
];

function tintAt(table: typeof zenithTint, degrees: number, out: Vector3): Vector3 {
  const keys = (channel: 0 | 1 | 2): Key[] => table.map(([at, rgb]) => [at, rgb[channel]]);
  return out.set(sample(keys(0), degrees, "linear"), sample(keys(1), degrees, "linear"), sample(keys(2), degrees, "linear"));
}

/** Relative air mass toward the sun (Kasten and Young), and the clear-air extinction per channel at the zenith. */
function airMass(elevation: number): number {
  const degrees = Math.max(elevation * (180 / Math.PI), -1);
  return 1 / (Math.sin(Math.max(elevation, -0.017)) + 0.50572 * (degrees + 6.07995) ** -1.6364);
}
const extinction = [0.16, 0.22, 0.38] as const;

/** Sunlight on a surface facing the overhead sun in clear air, in the units of the horizon radiance. */
const sunIlluminance = 16;
const discRadiance = 2400;

export type AtmosphereInput = {
  sunDirection: Vector3;
  /** The page colour (sRGB 0–1) the horizon must display as behind the text column. */
  page: Rgb;
  operator: Operator;
  exposure: number;
  /** Unit direction at the horizon behind the text column. */
  probe: Vector3;
  /** The glow fades out around the probe (wide screens with the text at the side). */
  maskGlow: boolean;
  fogDensity: number;
  fogHeight: number;
  /** Share of the sun-side glow that survives the fog (direction.ts). */
  glow: number;
  cloudCover: number;
  time: number;
};

const zenith = new Vector3();
const glow = new Vector3();

/** Writes the shared uniforms for this frame. */
export function updateAtmosphere(input: AtmosphereInput): void {
  const { sunDirection, page, operator, exposure, probe } = input;
  const elevation = Math.asin(Math.min(Math.max(sunDirection.y, -1), 1));
  const degrees = elevation * (180 / Math.PI);

  const display: [number, number, number] = [srgbToLinear(page[0]), srgbToLinear(page[1]), srgbToLinear(page[2])];
  const target = inverseToneMap(display, operator, exposure);
  const luminance = 0.2126 * target[0] + 0.7152 * target[1] + 0.0722 * target[2];

  tintAt(glowTint, degrees, glow).multiplyScalar(luminance * input.glow);
  // Masked, the glow is gone behind the text; otherwise it is solved away at the probe.
  const lobe = input.maskGlow ? 0 : glowLobe(probe.dot(sunDirection));
  atmosphere.uGlow.value.copy(glow);
  atmosphere.uGlowMask.value.set(probe.x, probe.z, input.maskGlow ? 1 : 0);
  atmosphere.uHorizon.value.set(
    Math.max(target[0] - glow.x * lobe, 1e-5),
    Math.max(target[1] - glow.y * lobe, 1e-5),
    Math.max(target[2] - glow.z * lobe, 1e-5),
  );
  atmosphere.uZenith.value.copy(tintAt(zenithTint, degrees, zenith).multiplyScalar(luminance));
  atmosphere.uSunDirection.value.copy(sunDirection);

  const mass = airMass(elevation);
  const above = Math.min(Math.max((degrees + 0.6) / 1.2, 0), 1);
  // Direct sun through the fog layer: the path through the height fog toward the sun.
  const fogPath = (input.fogDensity * input.fogHeight) / Math.max(Math.sin(elevation), 0.02);
  const fogTransmittance = Math.exp(-fogPath);
  const transmittance = extinction.map((beta) => Math.exp(-beta * mass) * above);
  atmosphere.uSunLight.value.set(
    sunIlluminance * (transmittance[0] ?? 0) * fogTransmittance,
    sunIlluminance * (transmittance[1] ?? 0) * fogTransmittance,
    sunIlluminance * (transmittance[2] ?? 0) * fogTransmittance,
  );
  atmosphere.uSunDisc.value.set(
    discRadiance * (transmittance[0] ?? 0),
    discRadiance * (transmittance[1] ?? 0),
    discRadiance * (transmittance[2] ?? 0),
  );

  atmosphere.uFog.value.set(input.fogDensity, input.fogHeight, 0);
  const day = Math.min(Math.max((degrees + 4) / 14, 0), 1);
  atmosphere.uCloud.value.set(input.cloudCover, 0.55 + 0.5 * day, 0.28 + 0.3 * day, input.time);
}
