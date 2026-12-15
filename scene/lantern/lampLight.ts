import { Vector3, Vector4, type IUniform } from "three";
import { clockworkStages } from "@/lib/build";
import { float } from "@/lib/lighthouse/glsl";
import { deck } from "@/lib/lighthouse/interior";
import { domeSpring, lamp, lantern, lensFrame } from "@/lib/lighthouse/lantern";
import { hexToRgb, palette, srgbToLinear } from "@/lib/palette";
import { bullseyePass, slabPass } from "@/scene/lantern/glass";
import { baseMiddle } from "@/scene/lantern/lanternLight";
import { inverseToneMap, toneMapping } from "@/scene/sky/toneMapping";

/**
 * The lamp (docs/ART_DIRECTION.md, Light and Glass): lit once the clockwork is wound a third (lib/build.ts
 * clockworkStages), at once, and dark again below it. Its flame at the focus (lib/lighthouse/lantern.ts lamp.flame)
 * has the radiance that the tone mapping turns into the lamp colour where a bullseye it fills shows it, so the lit
 * lens displays as lamp and stands brightest. Its light is computed in the lit materials' light patches like the keeper's
 * hand lamp (scene/handLamp.ts), from uniforms, after the sun's `sunlit` share: directly only where the lens leaves
 * the flame open (up through the crown ring's opening to the dome, and the burner's top beside the flame), since
 * the lens sends the rest into the beams, and as a spill round the lantern's room, the share of the light the lens's
 * glass reflects and scatters back into it. Nothing outside the room takes it. Its uniforms are 0 while it is unlit,
 * so every frame before First light is as it was.
 */

const [lampRed, lampGreen, lampBlue] = hexToRgb(palette.lamp);
const lampColour = [srgbToLinear(lampRed), srgbToLinear(lampGreen), srgbToLinear(lampBlue)] as const;

/**
 * The flame's radiance at its core: the lamp colour through the inverse of the tone mapping, raised by what the
 * chimney's wall and a bullseye take, so that a panel lit whole (seen from within its beam) displays as lamp at its
 * core. The flame itself, which the lens hides from every side, would display a little whiter.
 */
const flameCore = inverseToneMap(lampColour, toneMapping.exposure);
const flameRadiance = [flameCore[0] / (slabPass * bullseyePass[0]), flameCore[1] / (slabPass * bullseyePass[1]), flameCore[2] / (slabPass * bullseyePass[2])] as const;

/**
 * The light's intensity (candela, by eye: the flame's displayed radiance is far below a real flame's, so its light
 * is set apart from it, as the moon's is) and the share of it the lantern's glass spills round the room.
 */
const light = { candela: 4, spill: 0.6 } as const;

/** The light's falloff is the inverse square softened over this many metres, so the burner's top beside the flame does not glare. */
const softness = 0.25;
/** The spill comes from the whole lens round the focus, not from a point: its falloff is softened over the lens's size. */
const spillSoftness = 1.1;

/** Up through the crown ring's opening: the elevation of its inner top edge from the focus, softened by the flame's size seen from there. */
const crownRise = lensFrame.crown.heights[1] - lamp.focus[1];
const crownInner = lensFrame.crown.radii[0];
const crownEdge = Math.atan2(crownRise, crownInner);
const crownSpread = Math.atan2(lamp.flame.radius, Math.hypot(crownRise, crownInner));

/** Within this distance of the focus nothing but the lamp's own parts stand inside the lens's glass. */
const near = [0.75, 0.85] as const;

/** The share of the flame's light the chimney's glass scatters into a glow round it, falling with the square of the distance. */
const glowShare = 0.08;

export const lampUniforms = {
  /** The flame's radiance at its core (linear), 0 while the lamp is unlit. */
  uLampFlame: { value: new Vector3() },
  /** The lamp's light: its colour times its intensity, and in w the share the glass spills round the room; 0 while unlit. */
  uLampLight: { value: new Vector4() },
} satisfies Record<string, IUniform>;

export function updateLamp(wound: number): void {
  const lit = wound >= clockworkStages.lamp ? 1 : 0;
  const [fr, fg, fb] = flameRadiance;
  const [lr, lg, lb] = lampColour;
  lampUniforms.uLampFlame.value.set(fr * lit, fg * lit, fb * lit);
  lampUniforms.uLampLight.value.set(lr * light.candela * lit, lg * light.candela * lit, lb * light.candela * lit, light.spill);
}

/** Whether the lamp is lit this frame (scene/lantern/sceneCopy.ts: the lens's copy returns with it). */
export function lampLit(): boolean {
  return lampUniforms.uLampLight.value.x > 0;
}

const focusGlsl = /* glsl */ `
#ifndef LAMP_FOCUS
#define LAMP_FOCUS
const vec3 lampFocus = vec3(0.0, ${float(lamp.focus[1])}, 0.0);
#endif
`;

/** The uniforms and the room's tests, for a patch at three's lights_pars_begin (fragment shader, top level). */
export const lampParsGlsl = /* glsl */ `
${focusGlsl}
uniform vec4 uLampLight;

// Inside the lantern's room, facing into it: over the deck, inside the glazing (the base plates' outer faces, just
// inside its plane, face the night) and under the dome.
bool lampRoom(vec3 p, vec3 n) {
  if (p.y < ${float(deck.top - 0.02)}) return false;
  float r2 = dot(p.xz, p.xz);
  if (p.y < ${float(domeSpring)}) return r2 < ${float(lantern.glazing * lantern.glazing)} && (dot(p.xz, n.xz) <= 0.0 || r2 < ${float(baseMiddle * baseMiddle)});
  vec2 e = vec2(sqrt(r2) / ${float(lantern.dome.radius)}, (p.y - ${float(domeSpring)}) / ${float(lantern.dome.height)});
  return dot(e, e) < 0.999;
}

// The share of the flame a point at d from the focus sees directly: up through the crown ring's opening, or near the
// flame above the burner's top, which shades all below it.
float lampOpen(vec3 d, float span, float y) {
  float up = smoothstep(${float(Math.sin(crownEdge - crownSpread))}, ${float(Math.sin(crownEdge + crownSpread))}, d.y / span);
  float beside = (1.0 - smoothstep(${float(near[0])}, ${float(near[1])}, span)) * step(${float(lamp.burner.top - 0.003)}, y);
  return max(up, beside);
}
`;

/**
 * Adds the lamp's light for a patch after three's lights_fragment_maps, after the sun's share is applied: its direct
 * light through three's BRDF (RE_Direct) where the flame is open, and its spill as irradiance and as the room's
 * radiance in reflections, stronger on faces turned to the lens. `world` names the fragment's world position. Needs
 * three's lighting variables (geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material,
 * reflectedLight, iblIrradiance, radiance) and viewMatrix.
 */
export function lampFragmentGlsl(world: string): string {
  return /* glsl */ `
  if (uLampLight.x > 0.0) {
    vec3 lampNormal = inverseTransformDirection(geometryNormal, viewMatrix);
    if (lampRoom(${world}, lampNormal)) {
      vec3 fromFlame = ${world} - lampFocus;
      float flameDistance = max(length(fromFlame), 1e-4);
      vec3 toFlame = -fromFlame / flameDistance;
      float lampShare = lampOpen(fromFlame, flameDistance, ${world}.y);
      if (lampShare > 0.0) {
        IncidentLight lampLight;
        lampLight.direction = normalize((viewMatrix * vec4(lampFocus, 1.0)).xyz - geometryPosition);
        lampLight.color = uLampLight.xyz * (lampShare / (flameDistance * flameDistance + ${float(softness * softness)}));
        lampLight.visible = true;
        RE_Direct(lampLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
      vec3 spill = uLampLight.xyz * (uLampLight.w / (flameDistance * flameDistance + ${float(spillSoftness * spillSoftness)}));
      vec3 lampMirror = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
      iblIrradiance += spill * (0.5 + 0.5 * dot(lampNormal, toFlame));
      radiance += spill * (RECIPROCAL_PI * (0.5 + 0.5 * dot(lampMirror, toFlame)));
    }
  }
`;
}

/**
 * The flame for the glass (scene/lantern/glass.ts) and the flame's own shape (scene/lantern/Lamp.tsx): what a line of
 * sight that passes a distance from its centre meets of it, seen through the chimney's wall, and the share of that
 * line it covers, whole in its core and fading at its edge (the flame hides what lies behind it); and the chimney's
 * glow round it. Needs nothing before it.
 */
export const flameGlsl = /* glsl */ `
${focusGlsl}
uniform vec3 uLampFlame;

float flameSeen(float passing, out vec3 radiance) {
  float x = passing / ${float(lamp.flame.radius)};
  radiance = uLampFlame * (${float(slabPass)} * (1.0 - 0.22 * x * x));
  return 1.0 - smoothstep(0.82, 1.0, x);
}

// What a ray from o (relative to the focus) along d (a unit vector) meets of the flame: nothing where it leads away.
float flameAlong(vec3 o, vec3 d, out vec3 radiance) {
  float t = -dot(o, d);
  radiance = vec3(0.0);
  if (t <= 0.0) return 0.0;
  return flameSeen(length(o + t * d), radiance);
}

// The glow the chimney's glass gives at p: a little of the flame's light scattered in it.
vec3 flameGlow(vec3 p) {
  vec3 q = p - lampFocus;
  return uLampFlame * (${float(glowShare * lamp.flame.radius * lamp.flame.radius)} / (${float(lamp.flame.radius * lamp.flame.radius)} + dot(q, q)));
}
`;
