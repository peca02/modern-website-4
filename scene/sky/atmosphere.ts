import { Vector2, Vector3, Vector4, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { stormBearing } from "@/lib/lighthouse/sea";
import { srgbToLinear, type Rgb } from "@/lib/palette";
import { sample, smoothstep, type Key } from "@/lib/track";
import { moonlightFrom, type Moon } from "@/scene/direction";
import { inverseToneMap } from "@/scene/sky/toneMapping";

/**
 * The sky, its glow and the height fog, shared by every material that shows sky or stands in fog. The Director
 * writes these uniforms once a frame; sky, sea and stone read the same objects. The horizon is anchored to the
 * page: its base radiance is solved through the inverse tone mapping so that the horizon behind the text column
 * displays as the page colour (docs/ART_DIRECTION.md, Scene and rendering).
 */
export const atmosphere = {
  /**
   * Unit vector toward the one light: the sun, and from the climb's end the moon (scene/direction.ts moonAt). The light
   * turns from one to the other while both are dark, so every material lit by it follows the moon at night.
   */
  uSunDirection: { value: new Vector3(0, 1, 0) },
  /** Direct light reaching the scene from it: illuminance colour, after the air mass and the fog. */
  uSunLight: { value: new Vector3() },
  /** Radiance of its disc, for the sky and reflections. */
  uSunDisc: { value: new Vector3() },
  /** Unit vector toward the sun itself, whose glow lights the twilight sky and whose light gives the moon its phase. */
  uTrueSun: { value: new Vector3(0, 1, 0) },
  /** The moon's halo: radiance at its core (rgb); w is 1 while the light and its disc are the moon's. */
  uMoon: { value: new Vector4() },
  /** Radiance of the brightest stars (scene/sky/stars.ts), 0 until they come out. */
  uStars: { value: 0 },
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
  /**
   * The storm's low deck in front of them (scene/direction.ts stormAt): how far it has closed, 0 to 1, and how far the
   * wind has carried it (x, z, in metres). At 0 every expression that reads it gives its plain value exactly.
   */
  uDeck: { value: new Vector3() },
  /**
   * How soft the sea and the sky are drawn behind a near part (scene/direction.ts softnessAt): the share, and the
   * device pixels the sea's detail is spread over. At 0 every expression that reads it gives its plain value exactly.
   */
  uSoftness: { value: new Vector2() },
  /**
   * What a surface near sea level sees all around (skyEnvironment) as nine spherical-harmonic coefficients of its
   * radiance, in the basis of three's SphericalHarmonics3; skyIrradiance turns them into the light on a surface.
   */
  uSkySh: { value: Array.from({ length: 9 }, () => new Vector3()) },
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

/**
 * Angular radius of the sun's and the moon's discs in radians, and the elevation scale of the blend from horizon to
 * zenith.
 */
const discRadius = 0.0047;
const zenithScale = 0.26;

/** At full softness the sea's detail is spread over this share of the frame's height. */
const softWidth = 0.003;

/** Height of the surfaces the environment lights (metres): the reef and the tower's foot look down through this much fog. */
const observerHeight = 2;
/** Light coming back out of deep water, as a share of the sky's ambient (the sea's body colour in scene/sea/Sea.tsx). */
const seaBody = [0.01, 0.024, 0.028] as const;

/**
 * The storm's deck (docs/ART_DIRECTION.md, Signature moments 7): its height in metres; the way the wind carries it (x, z;
 * the storm's waves run before the same wind) and its speed in metres a second; the share of the eye's own way by which it
 * passes overhead (in the flight from the ship the eye covers up to 130 m a frame, under which a deck this low would
 * flicker); its bellies' length down the wind and width across it; the share of the sky's brightness it keeps where it
 * hangs low; and the share of the moon's light that comes through where it is thin, by which its bellies read, with the
 * tint that light takes on the way.
 */
const deck = {
  height: 700,
  wind: [Math.sin(stormBearing), -Math.cos(stormBearing)],
  speed: 20,
  passing: 0.08,
  length: 1700,
  width: 1200,
  ambient: 0.28,
  through: 0.42,
  tint: [0.62, 0.88, 1.1],
} as const;
/** Under the closed deck, with the storm's sea risen, the moon's light falls to this share. */
const underDeck = 0.42;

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
uniform vec3 uDeck;
uniform vec3 uTrueSun;
uniform vec4 uMoon;
uniform vec2 uSoftness;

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
  return uHorizon + uGlow * skyGlowLobe(dot(direction, uTrueSun)) * skyGlowMask(direction);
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
    amplitude *= 0.5 - 0.1 * uSoftness.x;
  }
  return value;
}

// The storm's deck along this direction from the camera: its density (w) and its colour times it. It closes from
// scattered rags into one ragged layer that lets nothing through: bellies hanging dark, paler creases between them where
// the moon's light comes through, drawn out a little down the wind.
vec4 skyDeck(vec3 direction, int octaves) {
  const vec2 wind = vec2(${float(deck.wind[0])}, ${float(deck.wind[1])});
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  float distance = (${float(deck.height)} - cameraPosition.y) / max(direction.y, 0.02);
  vec2 p = ${float(deck.passing)} * cameraPosition.xz + direction.xz * distance - uDeck.yz;
  vec2 q = vec2(dot(p, wind) / ${float(deck.length)}, dot(p, vec2(-wind.y, wind.x)) / ${float(deck.width)});
  float shape = gradientNoise(q).x;
  float amplitude = 0.75;
  for (int i = 1; i < 6; i++) {
    if (i >= octaves) break;
    q = turn * q * 2.13 + 17.1;
    shape += amplitude * (abs(gradientNoise(q).x) - 0.2);
    amplitude *= 0.58;
  }
  float edge = mix(0.6, -1.05, uDeck.x);
  float density = smoothstep(edge, edge + 0.25, shape);
  float thickness = smoothstep(-0.4, 0.3, shape);
  // The sea's mirror (few octaves) is not seen through the haze, so there the deck evens out with the distance: its far
  // bellies would be drawn as rings by every wave.
  if (octaves < 3) thickness = mix(0.6, thickness, exp(-distance / 2500.0));
  float through = (1.0 - thickness) * (1.0 - thickness);
  vec3 lit = uSunLight * vec3(${deck.tint.map(float).join(", ")}) * ${float(1 / Math.PI)};
  float forward = 0.5 + 0.5 * pow(max(dot(direction, uSunDirection), 0.0), 4.0);
  vec3 colour = mix(uHorizon, uZenith, 0.3) * ${float(deck.ambient)} + lit * forward * mix(${float(deck.through)} * through, 0.3, 1.0 - density);
  density *= smoothstep(0.02, 0.12, direction.y);
  return vec4(colour * density, density);
}

// The cloud layers seen along this direction from the camera: density and colour (premultiplied by density).
vec4 skyClouds(vec3 direction, int octaves) {
  if (uCloud.x <= 0.0 || direction.y <= 0.0) return vec4(0.0);
  vec4 front = uDeck.x > 0.0 ? skyDeck(direction, octaves) : vec4(0.0);
  if (front.a > 0.995) return front;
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
  // Drawn soft, a cloud has one thickness, so no bright rim is left round it.
  thickness = mix(thickness, 0.5, uSoftness.x);
  vec3 colour = ambient * mix(uCloud.y, uCloud.z, thickness) + lit * forward * mix(1.0, 0.35, thickness);

  float high = (9000.0 - cameraPosition.y) / max(direction.y, 0.02);
  vec2 q = (cameraPosition.xz + direction.xz * high + drift * 3.0) / vec2(9000.0, 2400.0);
  float streak = smoothstep(0.62 - uCloud.x * 0.25, 0.95, skyFbm(q, max(octaves - 2, 1)) + 0.5) * 0.45;
  vec3 cirrus = ambient * 1.1 + lit * forward * 0.8;

  // Clouds thin out toward the horizon, so the band behind the text column holds the horizon colour.
  float fade = smoothstep(0.02, 0.14, direction.y) * exp(-distance / 40000.0);
  density *= fade;
  streak *= fade * (1.0 - density);
  vec4 clouds = vec4(colour * density + cirrus * streak, density + streak);
  return uDeck.x > 0.0 ? front + (1.0 - front.a) * clouds : clouds;
}

// The moon's face at a direction on its disc: the sphere lit from the sun's side, its phase, with darker seas.
float skyMoonFace(vec3 direction) {
  vec3 moon = uSunDirection;
  vec3 across = normalize(vec3(-moon.z, 0.0, moon.x) + vec3(1e-5, 0.0, 0.0));
  vec3 up = cross(across, moon);
  vec2 q = vec2(dot(direction, across), dot(direction, up)) / ${float(discRadius)};
  vec3 normal = q.x * across + q.y * up - sqrt(max(1.0 - dot(q, q), 0.0)) * moon;
  float lit = smoothstep(-0.06, 0.1, dot(normal, uTrueSun));
  float seas = smoothstep(-0.05, 0.3, gradientNoise(q * 1.4 + vec2(3.7, 1.9)).x + 0.5 * gradientNoise(q * 3.1 - vec2(5.2, 0.6)).x);
  return lit * (1.0 - 0.3 * seas);
}

// The light's disc in a direction, its edge softened, cut by the horizon: times uSunDisc, its radiance. The moon's
// disc shows its face.
float skyDisc(vec3 direction) {
  float disc = smoothstep(cos(${float(discRadius * 1.25)}), cos(${float(discRadius * 0.75)}), dot(direction, uSunDirection));
  disc *= smoothstep(-0.004, 0.004, direction.y);
  if (disc > 0.0 && uMoon.w > 0.0) disc *= skyMoonFace(direction);
  return disc;
}

// The moon's halo, light scattered round its disc in the air: a tight core and a broad glow, fading toward the horizon.
vec3 skyMoonHalo(vec3 direction) {
  if (uMoon.w <= 0.0) return vec3(0.0);
  float angle = sqrt(max(2.0 - 2.0 * dot(direction, uSunDirection), 0.0));
  float halo = 0.65 * exp(-angle / 0.03) + 0.35 * exp(-angle / 0.16);
  return uMoon.rgb * halo * smoothstep(0.0, 0.12, direction.y);
}

// The sky with what lies beyond the air (the stars, scene/sky/stars.ts) added behind the clouds, which are taken along
// a direction of their own (the sea's mirror while it is drawn soft).
vec3 skyRadianceWith(vec3 direction, vec3 cloudward, int octaves, vec3 beyond) {
  float mu = dot(direction, uTrueSun);
  vec3 horizon = skyHorizon(direction);
  vec3 zenith = uZenith + uGlow * 0.25 * skyGlowLobe(mu);
  vec3 sky = mix(horizon, zenith, skyZenithBlend(direction.y)) + beyond + skyMoonHalo(direction);
  sky += uSunDisc * skyDisc(direction);
  vec4 clouds = skyClouds(cloudward, octaves);
  return sky * (1.0 - clouds.a) + clouds.rgb;
}

vec3 skyRadiance(vec3 direction, vec3 cloudward, int octaves) {
  return skyRadianceWith(direction, cloudward, octaves, vec3(0.0));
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

// The sky seen from sea level through the fog, without the sun's disc and the clouds.
vec3 skyClear(vec3 direction) {
  float up = max(direction.y, 0.0);
  vec3 horizon = skyHorizon(direction);
  vec3 sky = mix(horizon, uZenith + uGlow * 0.25 * skyGlowLobe(dot(direction, uTrueSun)), skyZenithBlend(up));
  return mix(horizon, sky, exp(-uFog.x * uFog.y / max(up, 1e-3)));
}

// What a surface near sea level sees in a direction: above the horizon the clear sky, below it the sea mirroring
// that sky over its dark body, through the fog. Mirrored in JavaScript to fill uSkySh.
vec3 skyEnvironment(vec3 direction) {
  if (direction.y >= 0.0) return skyClear(direction);
  float down = -direction.y;
  float fresnel = 0.02 + 0.98 * pow(1.0 - down, 5.0);
  vec3 body = mix(uHorizon, uZenith, 0.45) * vec3(${float(seaBody[0])}, ${float(seaBody[1])}, ${float(seaBody[2])});
  vec3 sea = mix(body, skyClear(vec3(direction.x, down, direction.z)), fresnel);
  return mix(skyHorizon(direction), sea, exp(-uFog.x * ${float(observerHeight)} / max(down, 1e-3)));
}

uniform vec3 uSkySh[9];

// Irradiance on a surface with this world normal from the whole environment (three's shGetIrradianceAt).
vec3 skyIrradiance(vec3 normal) {
  float x = normal.x;
  float y = normal.y;
  float z = normal.z;
  vec3 result = uSkySh[0] * 0.886227;
  result += uSkySh[1] * 1.023328 * y;
  result += uSkySh[2] * 1.023328 * z;
  result += uSkySh[3] * 1.023328 * x;
  result += uSkySh[4] * 0.858086 * x * y;
  result += uSkySh[5] * 0.858086 * y * z;
  result += uSkySh[6] * (0.743125 * z * z - 0.247708);
  result += uSkySh[7] * 0.858086 * x * z;
  result += uSkySh[8] * 0.429043 * (x * x - y * y);
  return max(result, vec3(0.0));
}

// Environment light reflected about the normal: the mirrored direction for smooth surfaces, turning toward the
// normal and into the irradiance's average as the surface roughens.
vec3 skySpecular(vec3 mirrored, vec3 normal, float roughness) {
  float a = roughness * roughness;
  vec3 dominant = normalize(mix(normal, mirrored, (1.0 - a) * (sqrt(1.0 - a) + a)));
  return mix(skyEnvironment(dominant), skyIrradiance(normal) * ${float(1 / Math.PI)}, smoothstep(0.1, 0.7, a));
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
/** The sun's light is gone below this elevation in degrees (the `above` share in updateAtmosphere). */
const sunGone = -0.6;
if (moonlightFrom >= sunGone) throw new Error("the light may turn to the moon only once the sun's is gone");

/**
 * The moon, in multiples of the luminance the horizon is solved to (the night page's, night-water), so its levels are
 * display values under the tone mapping (docs/ART_DIRECTION.md, Sky, Light): its light on a surface facing it, the
 * radiance of its disc (below the lamp's display brightness) and of its halo's core, and the brightest stars'. Its light
 * is a cool silver; its disc a pale, faintly warm white.
 */
const moonLevels = {
  illuminance: 100,
  colour: [0.88, 0.96, 1.12],
  disc: 30,
  discColour: [1, 0.96, 0.88],
  halo: 1.2,
  stars: 22,
} as const;

export type AtmosphereInput = {
  sunDirection: Vector3;
  /** The moon and the stars (scene/direction.ts moonAt). */
  moon: Moon;
  /** The page colour (sRGB 0–1) the horizon must display as behind the text column. */
  page: Rgb;
  exposure: number;
  /** Unit direction at the horizon behind the text column. */
  probe: Vector3;
  /** The glow fades out around the probe (wide screens with the text at the side). */
  maskGlow: boolean;
  /**
   * Unmasked, the share of the glow toward the probe that need not be solved away: 1 where the horizon stands clear
   * of every text column on screen, 0 where it lies behind one.
   */
  glowFree: number;
  fogDensity: number;
  fogHeight: number;
  /** Share of the sun-side glow that survives the fog (direction.ts). */
  glow: number;
  cloudCover: number;
  /**
   * How far the storm's deck has closed and dims the moon's light, 0 to 1, and the storm's own time in seconds
   * (direction.ts stormAt, stormTime).
   */
  deck: number;
  dimmed: number;
  stormTime: number;
  /** How soft the sea and the sky are drawn (direction.ts softnessAt), and the frame's height in device pixels. */
  softness: number;
  pixels: number;
  time: number;
};

const zenith = new Vector3();
const glow = new Vector3();

/**
 * The environment's spherical harmonics, projected on an equal-area grid (rows even in height, columns in
 * azimuth) with three's SphericalHarmonics3 basis, from a JavaScript twin of skyEnvironment.
 */
const shRows = 24;
const shColumns = 48;
const shSamples = shRows * shColumns;
const shDirections = new Float64Array(shSamples * 3);
const shBasis = new Float64Array(shSamples * 9);
for (let row = 0; row < shRows; row += 1) {
  const y = -1 + ((row + 0.5) * 2) / shRows;
  const ring = Math.sqrt(1 - y * y);
  for (let column = 0; column < shColumns; column += 1) {
    const phi = ((column + 0.5) * 2 * Math.PI) / shColumns;
    const x = ring * Math.cos(phi);
    const z = ring * Math.sin(phi);
    const i = row * shColumns + column;
    shDirections.set([x, y, z], i * 3);
    shBasis.set(
      [
        0.282095,
        0.488603 * y,
        0.488603 * z,
        0.488603 * x,
        1.092548 * x * y,
        1.092548 * y * z,
        0.315392 * (3 * z * z - 1),
        1.092548 * x * z,
        0.546274 * (x * x - y * y),
      ],
      i * 9,
    );
  }
}
const shSums = new Float64Array(27);
type Rgb3 = [number, number, number];
const horizonScratch: Rgb3 = [0, 0, 0];
const zenithScratch: Rgb3 = [0, 0, 0];
const clearScratch: Rgb3 = [0, 0, 0];
const environmentScratch: Rgb3 = [0, 0, 0];

const channel = (v: Vector3, c: number) => (c === 0 ? v.x : c === 1 ? v.y : v.z);

/** skyHorizon: the horizon radiance plus the glow, faded around the text column. */
function horizonAt(x: number, y: number, z: number, out: Rgb3): void {
  const { uHorizon, uGlow, uGlowMask, uTrueSun } = atmosphere;
  const sun = uTrueSun.value;
  const mask = uGlowMask.value;
  const level = Math.hypot(x, z);
  const toText = level > 1e-4 ? (x * mask.x + z * mask.y) / level : 0;
  const lobe = glowLobe(x * sun.x + y * sun.y + z * sun.z) * (1 - smoothstep(maskOuter, maskInner, toText) * mask.z);
  for (let c = 0; c < 3; c += 1) out[c] = channel(uHorizon.value, c) + channel(uGlow.value, c) * lobe;
}

/** skyClear. */
function clearAt(x: number, y: number, z: number, out: Rgb3): void {
  const { uZenith, uGlow, uFog, uTrueSun } = atmosphere;
  const sun = uTrueSun.value;
  const up = Math.max(y, 0);
  horizonAt(x, y, z, horizonScratch);
  const zenithGlow = 0.25 * glowLobe(x * sun.x + y * sun.y + z * sun.z);
  const e = up / zenithScale;
  const blend = 1 - Math.exp(-e * e);
  const clear = Math.exp((-uFog.value.x * uFog.value.y) / Math.max(up, 1e-3));
  for (let c = 0; c < 3; c += 1) {
    zenithScratch[c] = channel(uZenith.value, c) + channel(uGlow.value, c) * zenithGlow;
    const horizon = horizonScratch[c];
    out[c] = horizon + (zenithScratch[c] - horizon) * blend * clear;
  }
}

/** skyEnvironment. */
function environmentAt(x: number, y: number, z: number, out: Rgb3): void {
  if (y >= 0) {
    clearAt(x, y, z, out);
    return;
  }
  const { uHorizon, uZenith, uFog } = atmosphere;
  const down = -y;
  const fresnel = 0.02 + 0.98 * (1 - down) ** 5;
  clearAt(x, down, z, clearScratch);
  horizonAt(x, y, z, horizonScratch);
  const clear = Math.exp((-uFog.value.x * observerHeight) / Math.max(down, 1e-3));
  for (let c = 0; c < 3; c += 1) {
    const ambient = channel(uHorizon.value, c) + (channel(uZenith.value, c) - channel(uHorizon.value, c)) * 0.45;
    const body = ambient * seaBody[c];
    const sea = body + (clearScratch[c] - body) * fresnel;
    const horizon = horizonScratch[c];
    out[c] = horizon + (sea - horizon) * clear;
  }
}

/** Projects the environment of this frame's uniforms onto uSkySh. */
function projectEnvironment(): void {
  shSums.fill(0);
  for (let i = 0; i < shSamples; i += 1) {
    environmentAt(shDirections[i * 3], shDirections[i * 3 + 1], shDirections[i * 3 + 2], environmentScratch);
    for (let k = 0; k < 9; k += 1) {
      const basis = shBasis[i * 9 + k];
      for (let c = 0; c < 3; c += 1) shSums[k * 3 + c] += environmentScratch[c] * basis;
    }
  }
  const weight = (4 * Math.PI) / shSamples;
  atmosphere.uSkySh.value.forEach((coefficient, k) => {
    coefficient.set(shSums[k * 3] * weight, shSums[k * 3 + 1] * weight, shSums[k * 3 + 2] * weight);
  });
}

/** Writes the shared uniforms for this frame. */
export function updateAtmosphere(input: AtmosphereInput): void {
  const { sunDirection, page, exposure, probe } = input;
  const elevation = Math.asin(Math.min(Math.max(sunDirection.y, -1), 1));
  const degrees = elevation * (180 / Math.PI);

  const display: [number, number, number] = [srgbToLinear(page[0]), srgbToLinear(page[1]), srgbToLinear(page[2])];
  const target = inverseToneMap(display, exposure);
  const luminance = 0.2126 * target[0] + 0.7152 * target[1] + 0.0722 * target[2];

  tintAt(glowTint, degrees, glow).multiplyScalar(luminance * input.glow);
  // Masked, the glow is gone behind the text; otherwise it is solved away at the probe as far as text is near the
  // horizon, and stays whole where none is.
  const lobe = input.maskGlow ? 0 : glowLobe(probe.dot(sunDirection)) * (1 - input.glowFree);
  // Near sunset the glow toward the probe can outshine the horizon solved there; it is dimmed until the horizon
  // keeps a tenth of the target in every channel, so the solve still holds instead of clipping at zero.
  const room = Math.min(
    (0.9 * target[0]) / Math.max(glow.x * lobe, 1e-9),
    (0.9 * target[1]) / Math.max(glow.y * lobe, 1e-9),
    (0.9 * target[2]) / Math.max(glow.z * lobe, 1e-9),
  );
  if (room < 1) glow.multiplyScalar(room);
  atmosphere.uGlow.value.copy(glow);
  atmosphere.uGlowMask.value.set(probe.x, probe.z, input.maskGlow ? 1 : 0);
  atmosphere.uHorizon.value.set(
    Math.max(target[0] - glow.x * lobe, 1e-5),
    Math.max(target[1] - glow.y * lobe, 1e-5),
    Math.max(target[2] - glow.z * lobe, 1e-5),
  );
  atmosphere.uZenith.value.copy(tintAt(zenithTint, degrees, zenith).multiplyScalar(luminance));
  atmosphere.uTrueSun.value.copy(sunDirection);

  // The one light: the sun, or the moon once nightfall has turned it to the moon, long after the sun's has gone.
  const night = input.moon;
  const byMoon = night.light > 0;
  const light = byMoon ? night.direction : sunDirection;
  atmosphere.uSunDirection.value.copy(light);
  const lightElevation = Math.asin(Math.min(Math.max(light.y, -1), 1));
  // Direct light through the fog layer: the path through the height fog toward the light.
  const fogPath = (input.fogDensity * input.fogHeight) / Math.max(Math.sin(lightElevation), 0.02);
  const fogTransmittance = Math.exp(-fogPath);
  if (byMoon) {
    const level = luminance * night.light;
    const above = smoothstep(-0.01, 0.01, light.y);
    const [r, g, b] = moonLevels.colour;
    const illuminance = moonLevels.illuminance * level * above * fogTransmittance * (1 - (1 - underDeck) * input.dimmed);
    atmosphere.uSunLight.value.set(r * illuminance, g * illuminance, b * illuminance);
    const [dr, dg, db] = moonLevels.discColour;
    const disc = moonLevels.disc * level;
    atmosphere.uSunDisc.value.set(dr * disc, dg * disc, db * disc);
    const halo = moonLevels.halo * level;
    atmosphere.uMoon.value.set(r * halo, g * halo, b * halo, 1);
  } else {
    const mass = airMass(elevation);
    const above = Math.min(Math.max((degrees - sunGone) / 1.2, 0), 1);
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
    atmosphere.uMoon.value.set(0, 0, 0, 0);
  }
  atmosphere.uStars.value = moonLevels.stars * luminance * night.stars;

  atmosphere.uSoftness.value.set(input.softness, input.softness * softWidth * input.pixels);
  atmosphere.uFog.value.set(input.fogDensity, input.fogHeight, 0);
  const day = Math.min(Math.max((degrees + 4) / 14, 0), 1);
  atmosphere.uCloud.value.set(input.cloudCover, 0.55 + 0.5 * day, 0.28 + 0.3 * day, input.time);
  const carried = deck.speed * input.stormTime;
  atmosphere.uDeck.value.set(input.deck, deck.wind[0] * carried, deck.wind[1] * carried);
  projectEnvironment();
}
