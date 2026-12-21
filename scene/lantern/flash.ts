import { Vector3, Vector4, type Camera, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";
import { lamp } from "@/lib/lighthouse/lantern";
import type { Store } from "@/lib/store";
import { flashLevel } from "@/scene/direction";
import { lampColour } from "@/scene/lantern/lampLight";
import { inverseToneMap, toneMapping } from "@/scene/sky/toneMapping";

/**
 * The climax's flash (docs/ART_DIRECTION.md, Signature moments 5): the moment the winding is full the panel facing the
 * camera sends its beam across it (lib/light.ts facePanel), and a lamp-white flash fills the frame at once and dies
 * away on the flash curve (scene/direction.ts flashLevel). It is light, added over the whole frame: a veil of the lamp
 * colour's radiance, through which every dark pixel displays as lamp at its peak, and a glare round the lens, the
 * beam seen from inside it, which outlasts the veil there as it dies. Where the HDR chain runs it is added in radiance
 * after the expansion, before bloom (scene/Post.tsx); elsewhere a full-screen mesh adds the change it makes to the canvas
 * (scene/lantern/Flash.tsx). It plays once a latch of the crank, only where the winding reaches full in view: not on a
 * page that opens full, nor with reduced motion or a frozen clock, where the climax changes the light at once.
 */

/** The flash's look (by eye, judged in First light's frames on the scene clock). */
export const flashLook = {
  /**
   * Over the whole frame at its peak: the lamp colour's radiance (on a dark pixel it displays as lamp) times this. It
   * dies away with the flash's level to the power veilPower, faster than the glare: dim, the lamp colour over the whole
   * night frame reads as a brown tint rather than light, so as the flash dies the frame clears within about half a
   * second and its light gathers round the lens.
   */
  veil: 1,
  veilPower: 3,
  /**
   * Round the lens the glare adds up to this many times the veil's peak, with the flash's level, falling off as
   * 1 / (1 + (d / radius)²)² with the distance d on screen from the focus, in heights of the frame (half at about 0.12
   * frame heights): squared, its tail leaves the frame's far side clear, where a plain Lorentzian's warmed the night grey.
   */
  glare: 3,
  radius: 0.18,
} as const;

/** The lamp colour's radiance: what the tone mapping displays as lamp (the lit lens's core shows the same). */
const lampRadiance = inverseToneMap(lampColour, toneMapping.exposure);

const focus = new Vector3(lamp.focus[0], lamp.focus[1], lamp.focus[2]);
const projected = new Vector3();

export const flashUniforms = {
  /** The lamp colour's radiance times the flash's level (linear), and in w the veil's share of its peak; 0 at rest. */
  uFlash: { value: new Vector4() },
  /** The focus on screen (x, y from 0 to 1 from the bottom left) and the frame's width over its height. */
  uFlashCentre: { value: new Vector3() },
} satisfies Record<string, IUniform>;

/** The flash's radiance at a point on screen (uv, 0 to 1 from the bottom left), for a shader (fragment, top level). */
export const flashGlsl = /* glsl */ `
uniform vec4 uFlash;
uniform vec3 uFlashCentre;

vec3 flashAt(vec2 uv) {
  vec2 d = (uv - uFlashCentre.xy) * vec2(uFlashCentre.z, 1.0);
  float spread = 1.0 + dot(d, d) * ${float(1 / (flashLook.radius * flashLook.radius))};
  float glare = 1.0 / (spread * spread);
  return uFlash.rgb * (${float(flashLook.veil)} * uFlash.w + ${float(flashLook.glare * flashLook.veil)} * glare);
}
`;

/** The flash on the scene clock (store.flash). */
export type Flash = Store["flash"];

/**
 * Advances the flash to the scene clock's time: it starts when the winding turns full in view and dies away on its
 * curve (`ease`, lib/gsap.ts flash). The first call (a page that opens with the winding full) and `instant` (a frozen
 * clock, reduced motion) start none. Returns whether it started now.
 */
export function advanceFlash(flash: Flash, time: number, full: boolean, instant: boolean, ease: (progress: number) => number): boolean {
  const started = flash.full === false && full && !instant;
  flash.full = full;
  if (started) flash.since = time;
  if (instant) flash.since = Number.NaN;
  flash.level = Number.isNaN(flash.since) ? 0 : flashLevel(time - flash.since, ease);
  return started;
}

/** Sets the flash's uniforms for this frame from its level and the camera, after the Director has posed it. */
export function updateFlash(camera: Camera, level: number, aspect: number): void {
  const [r, g, b] = lampRadiance;
  flashUniforms.uFlash.value.set(r * level, g * level, b * level, level ** flashLook.veilPower);
  projected.copy(focus).project(camera);
  // Behind the camera the focus projects mirrored: put the glare far off the frame instead.
  const ahead = projected.z < 1;
  flashUniforms.uFlashCentre.value.set(ahead ? projected.x * 0.5 + 0.5 : 10, ahead ? projected.y * 0.5 + 0.5 : 10, aspect);
}

/** Whether the flash shows this frame. */
export function flashLit(): boolean {
  return flashUniforms.uFlash.value.w > 0;
}
