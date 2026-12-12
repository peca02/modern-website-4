import { colourOf, ironColour, ironRoughness } from "@/scene/tower/iron";
import { float } from "@/lib/lighthouse/glsl";

/**
 * The top's metals (docs/ART_DIRECTION.md, Materials): bronze for the lantern's frame, the railing, the dome's ribs,
 * the lens's frame and the rollers, a dark gold-brown a little weathered; new copper for the dome and the ventilator,
 * warm, not yet green; brass for the clockwork and the lamp, paler and yellower; and the pedestal in the works' painted
 * iron (scene/tower/iron.ts). These colours exist only in the scene, never in the page palette. The index of each is
 * scene/lantern/lanternGeometry.ts metalIndex.
 */

const bronze = colourOf([0.46, 0.33, 0.2]);
const copper = colourOf([0.84, 0.52, 0.37]);
const brass = colourOf([0.86, 0.74, 0.45]);

const vec3Of = (c: { r: number; g: number; b: number }) => `vec3(${float(c.r)}, ${float(c.g)}, ${float(c.b)})`;

/**
 * metalSurface(index, p, seed): the albedo (for a metal its reflectance), metalness and roughness at a world point of
 * a part with its own seed in [0, 1). Bronze is weathered in a broad mottle, darker and rougher in patches; copper and
 * brass carry a faint polish mottle; the iron is painted. Needs noiseGlsl and ironGlsl before it.
 */
export const metalGlsl = /* glsl */ `
  void metalSurface(float index, vec3 p, float seed, out vec3 albedo, out float metalness, out float roughness) {
    float broad = gradientNoise(p.xz * 2.3 + p.y * 1.7 + seed * 13.0).x;
    float fine = gradientNoise(p.zy * 11.0 + p.x * 7.0 + seed * 5.0).x;
    if (index < 0.5) {
      float weathered = smoothstep(-0.3, 0.6, broad + 0.3 * fine);
      albedo = ${vec3Of(bronze)} * (0.94 + 0.12 * seed) * mix(1.0, 0.72, weathered);
      metalness = 1.0;
      roughness = mix(0.5, 0.68, weathered);
    } else if (index < 1.5) {
      albedo = ${vec3Of(copper)} * (0.95 + 0.08 * broad + 0.04 * fine);
      metalness = 1.0;
      roughness = 0.3 + 0.06 * broad;
    } else if (index < 2.5) {
      albedo = ${vec3Of(brass)} * (0.96 + 0.06 * broad);
      metalness = 1.0;
      roughness = 0.26 + 0.05 * fine;
    } else {
      albedo = ironPaint(${vec3Of(ironColour)}, p);
      metalness = 0.0;
      roughness = ${float(ironRoughness)};
    }
  }
`;
