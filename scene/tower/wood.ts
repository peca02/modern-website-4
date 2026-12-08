import { Color, SRGBColorSpace } from "three";

/**
 * The rooms' timber (docs/ART_DIRECTION.md, Materials): new deal, a pale yellow-brown that stays warmer than the
 * granite around it at about its brightness, each piece its own shade, with darker latewood streaks along the grain
 * and a faint mottle where it has been handled. The colour exists only in the scene, never in the page palette.
 */

export const woodColour = new Color().setRGB(0.54, 0.45, 0.34, SRGBColorSpace);
export const woodRoughness = 0.72;
/** End grain, where the section has cut a board: darker and dull. */
export const endGrainShade = 0.62;
export const endGrainRoughness = 0.9;

/**
 * woodGrain(along, across, seed, footprint): the shade the grain gives the base colour at a point, `along` the grain
 * and `across` it (metres; across also takes a part of the height, so a board's edges carry the streaks on), with a
 * piece's own `seed` in [0, 1); streaks finer than a pixel (`footprint`, metres) fade to their mean. Needs noiseGlsl.
 */
export const woodGlsl = /* glsl */ `
  vec3 woodGrain(vec3 base, float along, float across, float seed, float footprint) {
    float shade = 0.86 + 0.26 * seed;
    vec3 tint = mix(vec3(1.0), vec3(1.05, 0.97, 0.9), fract(seed * 7.13));
    float figure = gradientNoise(vec2(along * 0.35 + seed * 31.0, across * 9.0 + seed * 17.0)).x;
    float streak = gradientNoise(vec2(along * 0.22 + seed * 11.0, across * 38.0 + figure * 1.6)).x;
    float fine = 1.0 - smoothstep(0.004, 0.02, footprint);
    float latewood = smoothstep(0.2, 0.55, streak) * fine;
    float handled = gradientNoise(vec2(along, across) * 1.3 + seed * 5.0).x;
    return base * tint * shade * (1.0 + 0.07 * figure) * (1.0 - 0.2 * latewood) * (1.0 + 0.04 * handled);
  }
`;
