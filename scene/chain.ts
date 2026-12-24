import { ShaderChunk } from "three";

/**
 * What the HDR chain's buffer holds (scene/Post.tsx). The buffer is multisampled, and its samples are averaged before
 * the chain's tone mapping: averaged as radiance, an edge between the bright fog and the dark reef, or a glint, is
 * nearly as bright as its bright side and shows its pixel steps. So under a render target every material writes its
 * radiance compressed, c / (1 + max(c)), where three would tone-map it on the canvas (three's tone mapping chunk, which
 * every material of the scene includes: the standard materials through three, the scene's own shaders by name); the
 * samples then average much as the canvas's display values did, and transparent parts blend over the compressed
 * values as they blended over display values. The chain expands the resolved buffer back to radiance before its first
 * effect (chainExpandGlsl), and so does whatever samples the buffer's copy (the lens's panels on High). The canvas's
 * programs, where three tone-maps, do not change (no material of the scene turns its tone mapping off, so only a render
 * target leaves the chunk without it; the shadow map and the stencil passes write no colour). Every channel of a
 * compressed colour lies below 1, where the half-float buffer keeps a radiance to within 1 % up to about 40; the tone
 * mapping displays a grey of radiance 20 as white already.
 */
export const chainExpandGlsl = /* glsl */ `
  vec3 chainExpand(vec3 compressed) {
    float m = clamp(max(compressed.r, max(compressed.g, compressed.b)), 0.0, 0.9995);
    return compressed / (1.0 - m);
  }
`;

/**
 * chainOver(radiance, cover, horizon): the colour and the cover by which the canvas shows a transparent light over the
 * horizon as the chain would. The chain's buffer blends compressed radiance; the canvas holds what the tone mapping
 * displayed, where the same share of a warm light reads grey. For a fragment shader that tone-maps (TONE_MAPPING), after
 * `#include <common>` and chainExpandGlsl.
 */
export const chainOverGlsl = /* glsl */ `
  #ifdef TONE_MAPPING
    float chainBrightest(vec3 colour) {
      return max(colour.r, max(colour.g, colour.b));
    }
    vec4 chainOver(vec3 radiance, float cover, vec3 horizon) {
      vec3 blended = mix(horizon / (1.0 + chainBrightest(horizon)), radiance / (1.0 + chainBrightest(radiance)), cover);
      vec3 shown = linearToOutputTexel(vec4(toneMapping(chainExpand(blended)), 1.0)).rgb;
      vec3 behind = linearToOutputTexel(vec4(toneMapping(horizon), 1.0)).rgb;
      float over = max(max(cover, chainBrightest((shown - behind) / (1.0 - behind))), 1e-4);
      return vec4(behind + (shown - behind) / over, over);
    }
  #endif
`;

const compressed = /* glsl */ `
#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#else
	gl_FragColor.rgb /= 1.0 + max( max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ), 0.0 );
	#define CHAIN_COMPRESSED
#endif
`;

// A half-float buffer does not quantize what it holds: the chain dithers its 8-bit output instead (scene/Post.tsx),
// and a material's dither in the buffer would only add noise to the dark night. The chain's own passes, which include
// no tone mapping chunk, keep theirs.
const dithered = /* glsl */ `
#if defined( DITHERING ) && ! defined( CHAIN_COMPRESSED )
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif
`;

/**
 * Makes three's tone mapping chunk compress where it does not tone-map, and its dithering chunk skip what it
 * compressed; called before any program is built.
 */
export function compressUnderTargets(): void {
  ShaderChunk.tonemapping_fragment = compressed;
  ShaderChunk.dithering_fragment = dithered;
}
