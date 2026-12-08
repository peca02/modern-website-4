import { Color, SRGBColorSpace } from "three";
import { mixOklab, rgbOf, type Rgb } from "@/lib/palette";

/**
 * The iron of the works, the crane's and the shaft's alike (docs/ART_DIRECTION.md, Materials): painted in the chart's
 * ink, weathered a little toward the stone, with a mottle in the paint.
 */

export function colourOf(rgb: Rgb): Color {
  return new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
}

export const ironColour = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.1));
export const ironRoughness = 0.62;
/** Bare cast iron, where the paint does not reach: the inside of the weight tube. */
export const bareIronColour = colourOf(mixOklab(rgbOf("chartInk"), rgbOf("granite"), 0.5));

/** Weathered paint: a broad mottle and a finer one over the base colour. Needs noiseGlsl before it. */
export const ironGlsl = /* glsl */ `
  vec3 ironPaint(vec3 base, vec3 p) {
    float mottle = 0.5 * gradientNoise(p.xz * 0.9 + p.y * 0.6).x + 0.5 * gradientNoise(p.zy * 4.0).x;
    return base * (0.92 + 0.12 * mottle);
  }
`;
