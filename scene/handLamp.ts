import { Color, SRGBColorSpace, Vector3, Vector4, type Camera, type IUniform } from "three";
import { float } from "@/lib/lighthouse/glsl";

/**
 * The keeper's hand lamp (docs/ART_DIRECTION.md, Light): a warm point light the climber carries a little below and
 * right of the eye, so the inside of the closed tower reads at dusk. It is computed in the lit materials' own light
 * patches (scene/sky/skyLight.ts, scene/reef/rock.ts) after the sun's `sunlit` share, so the contact shading never
 * dims it, with the light the room round it gives back, and it is a uniform, not a three light: no program depends on it, and with its intensity at 0 outside the
 * climb every frame before it is unchanged. Its intensity and reach are tracks in scene/direction.ts (handLampAt).
 */

/** An oil flame behind glass, warmer than the lamp's emissive colour; it exists only in the scene. */
const flame = new Color().setRGB(1, 0.86, 0.7, SRGBColorSpace);

/**
 * Where the lamp is carried, in metres along the camera's right, up and forward: low and to the right, a little
 * ahead, so near faces take its light at an angle and it never stands in the frame.
 */
const carried = { right: 0.22, up: -0.32, forward: 0.12 } as const;

/**
 * The falloff is the inverse square of the distance softened over this many metres (a flame is no point, and its
 * glass spreads it), so a wall within arm's reach does not glare while a room's far side still reads; it ends
 * smoothly at the reach.
 */
const softness = 1.7;

export const handLampUniforms = {
  /** The lamp's world position and its reach (metres; 0 where it is out). */
  uHandLamp: { value: new Vector4(0, 0, 0, 0) },
  /** Its colour times its intensity (candela), linear. */
  uHandLampColour: { value: new Vector3(0, 0, 0) },
  /** The share of the light that the walls and the furniture round it give back: none among the clockwork and the lens. */
  uHandLampFill: { value: 0 },
} satisfies Record<string, IUniform>;

/** The uniforms' declarations, for a patch at three's lights_pars_begin (fragment shader, top level). */
export const handLampParsGlsl = /* glsl */ `
  uniform vec4 uHandLamp;
  uniform vec3 uHandLampColour;
  uniform float uHandLampFill;
`;

/**
 * Adds the lamp's direct light through three's own BRDF (RE_Direct), for a patch after three's lights_fragment_begin
 * and after the sun's share is applied. Needs three's lighting variables (geometryPosition, geometryNormal,
 * geometryViewDir, geometryClearcoatNormal, material, reflectedLight) and viewMatrix.
 */
export const handLampFragmentGlsl = /* glsl */ `
  if (uHandLamp.w > 0.0) {
    vec3 toLamp = (viewMatrix * vec4(uHandLamp.xyz, 1.0)).xyz - geometryPosition;
    float lampDistance = length(toLamp);
    float reach = clamp(1.0 - pow(lampDistance / uHandLamp.w, 4.0), 0.0, 1.0);
    IncidentLight lampLight;
    lampLight.direction = toLamp / max(lampDistance, 1e-4);
    lampLight.color = uHandLampColour * (reach * reach / (lampDistance * lampDistance + ${float(softness * softness)}));
    lampLight.visible = reach > 0.0;
    // What the walls, the boards and the furniture round the lamp give back, from every side.
    reflectedLight.indirectDiffuse += uHandLampColour * (0.35 * uHandLampFill * reach * reach / (lampDistance * lampDistance + 9.0)) * BRDF_Lambert(material.diffuseColor);
    if (lampLight.visible) {
      RE_Direct(lampLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
`;

const scratch = { right: new Vector3(), up: new Vector3(), back: new Vector3() };

/** Carries the lamp with the camera at this intensity (candela), reach (metres) and share given back by the room (`fill`); the Director calls it every frame. */
export function updateHandLamp(camera: Camera, intensity: number, reach: number, fill: number): void {
  handLampUniforms.uHandLampFill.value = fill;
  const { uHandLamp, uHandLampColour } = handLampUniforms;
  if (intensity <= 0 || reach <= 0) {
    uHandLamp.value.w = 0;
    uHandLampColour.value.set(0, 0, 0);
    return;
  }
  const { right, up, back } = scratch;
  camera.matrixWorld.extractBasis(right, up, back);
  const eye = camera.position;
  uHandLamp.value.set(
    eye.x + right.x * carried.right + up.x * carried.up - back.x * carried.forward,
    eye.y + right.y * carried.right + up.y * carried.up - back.y * carried.forward,
    eye.z + right.z * carried.right + up.z * carried.up - back.z * carried.forward,
    reach,
  );
  uHandLampColour.value.set(flame.r * intensity, flame.g * intensity, flame.b * intensity);
}
