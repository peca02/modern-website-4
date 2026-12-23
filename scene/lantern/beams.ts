import { Matrix4, Vector3, type Camera, type IUniform } from "three";
import { seaState } from "@/lib/beats";
import { beam, beamApex, panelAxes } from "@/lib/light";
import { float } from "@/lib/lighthouse/glsl";
import { lamp } from "@/lib/lighthouse/lantern";
import { highestCrest } from "@/lib/lighthouse/sea";
import { tideHeight } from "@/lib/lighthouse/tide";
import { store } from "@/lib/store";
import { smoothstep } from "@/lib/track";
import { beamsFromBelow, createStorm, stormAt } from "@/scene/direction";
import { atmosphere } from "@/scene/sky/atmosphere";
import { lampColour } from "@/scene/lantern/lampLight";

/**
 * The beams (docs/ART_DIRECTION.md, Beams): the lamp's light leaving the lens along its three panels' axes (lib/light.ts
 * beam), seen where the night haze scatters it toward the eye. Each beam is a cone from behind the focus, as wide as a
 * panel where it leaves the lens and spreading by the flame's size; the light a ray from the eye gathers is the haze's
 * scattering along the part of the ray inside the cone, weighed by the beam's irradiance there (falling with the
 * square of the distance from the cone's apex, and faded at its edge), by how much the haze sends it toward the eye
 * (a little forward: looking toward the lens it reads brighter), and by the haze between the lens and that point and
 * between it and the eye. The integral is taken over the angle the ray sees from the apex, in which the square falloff
 * is constant, so a few samples hold it near the lens as far away. It is lit with the flame's level, so the beams
 * catch, flicker and die with the lamp, and turn with the lens. Where the HDR chain runs the light is added to the
 * buffer's compressed values just before their expansion, so bloom sees it, clipped against the scene's depth
 * (scene/Post.tsx); elsewhere three cones drawn from inside add it to the canvas (scene/lantern/Beams.tsx). In Holdfast
 * the haze round the lantern also takes what the lens spills to every side (beamLook.below).
 */

/** The beams' look (by eye, judged in First light's frames). */
export const beamLook = {
  /**
   * Each beam's intensity in the scene's display units: like the lamp's own light (scene/lantern/lampLight.ts), set
   * apart from the flame's displayed radiance, which is far below a real light's.
   */
  intensity: 280000,
  /**
   * Each beam's radiance with the lamp lit full, held under a soft ceiling: whole up to the first value, approaching the
   * second. Looking into a beam near the lens gathers about twenty times what looking across it there does, so where
   * the lens faces the eye the haze in front of it would cover its rings (First light's camera stands in the central
   * beam while the lens rests); held, the glow stays below the lit lens, which reads through it, and the beams seen
   * from the side keep their light. The flame's level scales what is held, so the glow catches and dies with it.
   */
  hold: [0.15, 0.5],
  /** The haze's Henyey–Greenstein asymmetry: a little forward, so a beam looking toward the lens reads brighter. */
  forward: 0.25,
  /** The beam is whole to this share of its radius and fades to its edge: the flame's limb seen through a panel. */
  edge: 0.55,
  /**
   * The air near the eye is kept clear of the beams' light, from nothing at the first share of the eye's distance
   * from the focus to all of it at the second: inside a beam (First light's camera stands in the central one while the
   * lens rests) the haze round the eye would otherwise veil the whole frame, so the beam reads as the lit lens with a
   * glow round it and the haze between.
   */
  clear: [0.15, 0.6],
  /**
   * Metres from the lantern over which the beams' light fades for the eye: whole to the first, none from the second. From
   * the ship in Landfall the haze round the lantern would flare as a beam faces her and single Holdfast out among the
   * three lights, which only their rhythm tells apart.
   */
  far: [400, 1500],
  /**
   * From Holdfast's camera, low before the tower (scene/direction.ts beamsFromBelow): the eye never stands in a beam, so
   * the lens would stay dark under beams that begin at the glazing with a blunt foot. There the haze round the lantern
   * takes the light the lens spills to every side: its intensity, in the beams' units, and the metres over which it dies
   * away (its plain fall with the distance would tint the whole night frame brown); the lens's glass shows the same spill
   * as a radiance of its own (scene/lantern/topMaterials.ts), brightest where its rings turn away from the eye; and each
   * beam fades in over its first metres, out of that glow.
   */
  below: { glow: 110, reach: 8, foot: 2, glass: 0.75 },
  /** Samples of the integral along each ray, per beam. */
  samples: 8,
} as const;

const focus = new Vector3(lamp.focus[0], lamp.focus[1], lamp.focus[2]);

export const beamsUniforms = {
  /** The lamp colour times the flame's level (linear); 0 while the lamp is dark. */
  uBeamLight: { value: new Vector3() },
  /** The three beams' directions (unit, level), along the panels' axes as the lens has turned. */
  uBeamAxes: { value: [new Vector3(1, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 0, 0)] },
  /** The haze's scattering at the focal plane (per metre) and the clear air near the eye (from, to, metres from it). */
  uBeamAir: { value: new Vector3() },
  /**
   * From Holdfast's camera (beamLook.below): the spill's intensity, the length of the beams' foot and the spill in the
   * lens's glass, which fades for the far eye as the beams do; 0 elsewhere.
   */
  uBeamBelow: { value: new Vector3() },
  /** The height fog (atmosphere.uFog): density at its base, height scale, base height. */
  uBeamFog: atmosphere.uFog,
  /** The eye, the camera's world matrix and its projection's inverse, for the chain's pass, which reconstructs each ray. */
  uBeamEye: { value: new Vector3() },
  uBeamCameraWorld: { value: new Matrix4() },
  uBeamProjectionInverse: { value: new Matrix4() },
  /** Still water's height and the canvas cones' floor above the crests (metres above datum). */
  uBeamSea: { value: new Vector3() },
} satisfies Record<string, IUniform>;

/**
 * The beams' light along a ray, for a shader (fragment, top level): beamsAlong(origin, direction, far) is the radiance
 * the three beams scatter toward origin along direction (a unit vector) up to far metres, and beamLit one beam's share
 * of it per unit of uBeamLight. Needs nothing before it.
 */
export const beamsGlsl = /* glsl */ `
uniform vec3 uBeamLight;
uniform vec3 uBeamAxes[3];
uniform vec3 uBeamAir;
uniform vec3 uBeamBelow;
uniform vec3 uBeamFog;

const vec3 beamFocus = vec3(${float(focus.x)}, ${float(focus.y)}, ${float(focus.z)});
const float beamApex = ${float(beamApex)};
const float beamTan = ${float(Math.tan(beam.spread))};
const float beamCos2 = ${float(Math.cos(beam.spread) ** 2)};
const float beamFrom = ${float(beamApex + beam.start)};
const float beamTo = ${float(beamApex + beam.reach)};
const float beamForward = ${float(beamLook.forward)};
const float beamIntensity = ${float(beamLook.intensity)};

// The haze's phase function (Henyey–Greenstein) for the cosine of the scattering angle.
float beamPhase(float c) {
  float k = 1.0 + beamForward * beamForward - 2.0 * beamForward * c;
  return ${float((1 - beamLook.forward ** 2) / (4 * Math.PI))} / (k * sqrt(k));
}

// Optical depth of the height fog from origin along a unit direction over a distance (skyGlsl's fogDepth, from any eye).
float beamFogDepth(vec3 origin, vec3 direction, float distance) {
  float density = uBeamFog.x * exp(-max(origin.y - uBeamFog.z, 0.0) / uBeamFog.y);
  float k = direction.y / uBeamFog.y * distance;
  float shape = abs(k) < 1e-4 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
  return density * distance * shape;
}

// The light one beam (its unit axis) scatters toward origin along direction within far metres, per unit of light.
float beamScatter(vec3 origin, vec3 direction, float far, vec3 axis) {
  vec3 q = origin - (beamFocus - beamApex * axis);
  float vb = dot(direction, axis);
  float qb = dot(q, axis);
  float vq = dot(direction, q);
  // Inside the cone where (q + t v)·axis >= |q + t v| cos(spread): a quadratic in t, on the forward nappe.
  float a = vb * vb - beamCos2;
  a = abs(a) < 1e-7 ? -1e-7 : a;
  float b = vb * qb - beamCos2 * vq;
  float c = qb * qb - beamCos2 * dot(q, q);
  float disc = b * b - a * c;
  if (disc <= 0.0) return 0.0;
  float root = sqrt(disc);
  float lo = -1e9;
  float hi = 1e9;
  if (a < 0.0) {
    lo = (-b + root) / a;
    hi = (-b - root) / a;
  } else if (vb > 0.0) {
    lo = (-b + root) / a;
  } else {
    hi = (-b - root) / a;
  }
  // Between the glazing and the beam's reach along its axis.
  if (abs(vb) > 1e-6) {
    float t0 = (beamFrom - qb) / vb;
    float t1 = (beamTo - qb) / vb;
    lo = max(lo, min(t0, t1));
    hi = min(hi, max(t0, t1));
  } else if (qb < beamFrom || qb > beamTo) {
    return 0.0;
  }
  lo = max(lo, 0.0);
  hi = min(hi, far);
  if (hi <= lo) return 0.0;
  // Over the angle seen from the apex: t = closest + h tan(phi), where dt over the squared distance is dphi / h.
  float closest = -vq;
  float h = max(length(q + closest * direction), 1e-3);
  float p0 = atan(lo - closest, h);
  float p1 = atan(hi - closest, h);
  float dphi = (p1 - p0) / ${float(beamLook.samples)};
  float sum = 0.0;
  for (int k = 0; k < ${beamLook.samples}; k++) {
    float phi = p0 + (float(k) + 0.5) * dphi;
    float t = closest + h * tan(phi);
    vec3 p = q + t * direction;
    float s = dot(p, axis);
    float rho = sqrt(max(dot(p, p) - s * s, 0.0));
    float profile = 1.0 - smoothstep(${float(beamLook.edge)}, 1.0, rho / (s * beamTan));
    if (uBeamBelow.y > 0.0) profile *= smoothstep(0.0, uBeamBelow.y, s - beamFrom);
    float depth = uBeamAir.x * (s - beamApex) + beamFogDepth(origin, direction, t);
    sum += beamPhase(-sin(phi)) * profile * exp(-depth) * smoothstep(uBeamAir.y, uBeamAir.z, t);
  }
  return sum * dphi / h * uBeamAir.x;
}

// One beam's radiance with the lamp lit full, held under its soft ceiling (beamLook.hold), per unit of uBeamLight.
float beamLit(vec3 origin, vec3 direction, float far, vec3 axis) {
  float light = beamIntensity * beamScatter(origin, direction, far, axis);
  float over = max(light - ${float(beamLook.hold[0])}, 0.0);
  return min(light, ${float(beamLook.hold[0])}) + over / (1.0 + over / ${float(beamLook.hold[1] - beamLook.hold[0])});
}

// The light the lens spills to every side, scattered toward origin by the haze round the lantern, per unit of uBeamLight.
float beamSpill(vec3 origin, vec3 direction, float far) {
  if (uBeamBelow.x <= 0.0) return 0.0;
  vec3 q = origin - beamFocus;
  float closest = -dot(direction, q);
  float h = length(q + closest * direction);
  float seen = atan(far - closest, h + 0.01) + atan(closest, h + 0.01);
  return uBeamBelow.x * uBeamAir.x * seen / sqrt(h * h + 0.8) * exp(-h / ${float(beamLook.below.reach)} - beamFogDepth(origin, direction, max(closest, 0.0)));
}

vec3 beamsAlong(vec3 origin, vec3 direction, float far) {
  float light = 0.0;
  for (int k = 0; k < 3; k++) light += beamLit(origin, direction, far, uBeamAxes[k]);
  light += beamSpill(origin, direction, far);
  return uBeamLight * light;
}
`;

/** Whether the beams show this frame (the lamp burns). */
export function beamsLit(): boolean {
  return beamsUniforms.uBeamLight.value.y > 0;
}

const axes: number[] = [];
const storm = createStorm();

/**
 * Sets the beams' uniforms for this frame from the store (the flame's level, the lens's turn, the tide, the
 * swell and the storm) and the camera, after the Director has posed it and written the atmosphere.
 */
export function updateBeams(camera: Camera): void {
  const eye = beamsUniforms.uBeamEye.value.setFromMatrixPosition(camera.matrixWorld);
  const distance = eye.distanceTo(focus);
  const near = 1 - smoothstep(beamLook.far[0], beamLook.far[1], distance);
  const level = store.lamp.level * near;
  const [r, g, b] = lampColour;
  beamsUniforms.uBeamLight.value.set(r * level, g * level, b * level);
  panelAxes(store.lens.angle, axes).forEach((angle, k) => {
    beamsUniforms.uBeamAxes.value[k]?.set(Math.cos(angle), 0, Math.sin(angle));
  });
  const fog = atmosphere.uFog.value;
  const haze = fog.x * Math.exp(-Math.max(focus.y - fog.z, 0) / fog.y);
  beamsUniforms.uBeamAir.value.set(haze, beamLook.clear[0] * distance, beamLook.clear[1] * distance);
  beamsUniforms.uBeamCameraWorld.value.copy(camera.matrixWorld);
  beamsUniforms.uBeamProjectionInverse.value.copy(camera.projectionMatrixInverse);
  const still = tideHeight(store.tide);
  const { position } = store.story;
  const below = beamsFromBelow(position);
  beamsUniforms.uBeamBelow.value.set(beamLook.below.glow * below, beamLook.below.foot * below, beamLook.below.glass * below * near);
  beamsUniforms.uBeamSea.value.set(still, still + highestCrest(seaState(position), stormAt(position, storm).sea), 0);
}
