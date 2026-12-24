import { Vector4, type IUniform, type Vector3 } from "three";
import { holdfastAt, thresholds } from "@/lib/beats";
import { holdfastLight, seaLights } from "@/lib/light";
import { float } from "@/lib/lighthouse/glsl";
import { towerRadius } from "@/lib/lighthouse/tower";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { beamLook } from "@/scene/lantern/beams";
import { lampColour } from "@/scene/lantern/lampLight";
import { inverseToneMap, toneMapping } from "@/scene/sky/toneMapping";

/**
 * The three lights on Landfall's horizon (lib/light.ts seaLights) as the ship sees them, all drawn alike: their levels,
 * from the scene clock and the lens's turn, for the points on the horizon (scene/ship/SeaLights.tsx) and for their
 * glints on the swell (scene/sea/Sea.tsx). Holdfast's point comes in as its lens shrinks to one and its beams fade for
 * the far eye; the other two are lit before they enter the frame.
 */

/** The look of a light from the ship, in CSS pixels on a screen lookHeight high, growing with the screen (by eye). */
export const seaLightLook = {
  screen: 900,
  /** The core: the Gaussian width of a disc that is whole in its middle and displays as lamp. */
  core: 1.7,
  /** The glare round it: its radius, its share of cover at the core, and where the quad ends. */
  glare: 6,
  glareShare: 0.3,
  reach: 60,
  /** Each light's intensity for the glints on the sea (by eye, like the lamp's own light set apart from its display). */
  glint: 0.016,
  /**
   * Metres from the tower over which the two other lights and their towers appear, while both still stand out of the
   * frame; on the way back the camera swings them out over its left edge before the eye comes near the tower, and through
   * the storm and the calm they are put out (othersOut).
   */
  others: [91, 97],
  /** Metres from the tower over which Holdfast's silhouette takes the real tower's place. */
  holdfast: [2000, 3700],
  /**
   * How much darker than the horizon the hazed far sea stands in Landfall, so the sea has an edge for the towers to stand
   * on, and the metres from the tower over which it darkens.
   */
  farSea: 0.2,
  farSeaFrom: [90, 250],
  /** The core's half-width in radians, over which the tower hides a light that passes behind it. */
  coreAngle: 0.0017,
  /** How much darker than the horizon behind them those towers stand (scene/ship/Silhouettes.tsx). */
  silhouette: 0.25,
} as const;

/**
 * Metres from the eye at which the lights and their towers are drawn on the line of sight: beyond the stem, so the bow
 * hides them, and nearer than any sea they stand over, since a light's glare is in the eye and the haze and the horizon
 * must not cut it. No swell reaches a light's own height from the deck (it stands half a degree over the horizon).
 */
export const drawnAt = 60;

/**
 * The end of the way back, over which the two others go out: every screen shape has lost them by its start, and the
 * storm's steep waves would throw their light far into the frame.
 */
const othersOut = [holdfastAt(0.29), thresholds.tower] as const;

/** How far the two other lights and their towers show at this story position, 0 to 1. */
export function othersShare(eye: Vector3, position: number): number {
  const near = smoothstep(seaLightLook.others[0], seaLightLook.others[1], Math.hypot(eye.x, eye.z));
  return near * (1 - smoothstep(othersOut[0], othersOut[1], position));
}

/** The share of a light at `light` that the Anvil's tower leaves to the eye: 0 while it stands behind the shaft. */
function clearOfTower(eye: Vector3, light: Vector4): number {
  const x = light.x - eye.x;
  const z = light.z - eye.z;
  const along = -(eye.x * x + eye.z * z) / (x * x + z * z);
  if (along <= 0 || along >= 1) return 1;
  const aside = Math.hypot(eye.x + along * x, eye.z + along * z);
  const core = seaLightLook.coreAngle * Math.hypot(eye.x, eye.z);
  const shaft = towerRadius(eye.y + along * (light.y - eye.y));
  return smoothstep(shaft - core, shaft + core, aside);
}

/** The lamp colour's radiance through the inverse of the tone mapping: a light's core displays as lamp. */
export const seaLightRadiance = inverseToneMap(lampColour, toneMapping.exposure);

export const seaLightUniforms = {
  /** 1 while the eye stands so far out that any of the points shows, else 0: nothing of the lights is computed. */
  uSeaLightsShown: { value: 0 },
  /** Each light's place in the world and what the ship sees of it now (0 to 1). */
  uSeaLights: { value: seaLights.map(({ position: [x, y, z] }) => new Vector4(x, y, z, 0)) },
  /** How much darker than the horizon the hazed far sea stands (seaLightLook.farSea), 0 outside Landfall. */
  uFarSea: { value: 0 },
} satisfies Record<string, IUniform>;

/** Sets the lights for this frame as the eye sees them, after the Director has turned the lens and posed the camera. */
export function updateSeaLights(eye: Vector3): boolean {
  const distance = Math.hypot(eye.x, eye.z);
  const others = othersShare(eye, store.story.position);
  const shown = distance > beamLook.far[0] || others > 0;
  seaLightUniforms.uFarSea.value = seaLightLook.farSea * smoothstep(seaLightLook.farSeaFrom[0], seaLightLook.farSeaFrom[1], distance);
  seaLightUniforms.uSeaLightsShown.value = shown ? 1 : 0;
  if (!shown) return false;
  const bearing = Math.atan2(eye.z, eye.x);
  const holdfast = smoothstep(beamLook.far[0], beamLook.far[1], distance);
  seaLights.forEach((light, k) => {
    const uniform = seaLightUniforms.uSeaLights.value[k];
    if (!uniform) return;
    const share = k === holdfastLight ? holdfast * store.lamp.level : others * clearOfTower(eye, uniform);
    uniform.w = light.seen(store.clock.time, store.lens.angle, bearing) * share;
  });
  return true;
}

/**
 * seaLightGlint(world, normal, view, nDotV, alpha2): the lights' reflection on the sea toward the eye, the sun's glint of
 * scene/sea/Sea.tsx with each light in the sun's place. Needs three's PI.
 */
export const seaLightsGlsl = /* glsl */ `
uniform float uSeaLightsShown;
uniform float uFarSea;
uniform vec4 uSeaLights[${seaLights.length}];

vec3 seaLightGlint(vec3 world, vec3 normal, vec3 view, float nDotV, float alpha2) {
  float sum = 0.0;
  for (int i = 0; i < ${seaLights.length}; i++) {
    if (uSeaLights[i].w <= 0.0) continue;
    vec3 toLight = normalize(uSeaLights[i].xyz - world);
    vec3 halfway = normalize(toLight + view);
    float nDotL = max(dot(normal, toLight), 0.0);
    float nDotH = max(dot(normal, halfway), 0.0);
    float d = nDotH * nDotH * (alpha2 - 1.0) + 1.0;
    float k = sqrt(alpha2) * 0.5;
    float visibility = 0.25 / ((nDotL * (1.0 - k) + k) * (nDotV * (1.0 - k) + k));
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(view, halfway), 0.0), 5.0);
    sum += uSeaLights[i].w * (alpha2 / (PI * d * d)) * visibility * fresnel * nDotL;
  }
  return vec3(${lampColour.map((c) => float(c * seaLightLook.glint)).join(", ")}) * sum;
}
`;
