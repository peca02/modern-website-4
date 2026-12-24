import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, UnsignedByteType } from "three";
import { gradientNoise } from "@/lib/lighthouse/noise";
import { generator } from "@/lib/random";
import { smoothstep } from "@/lib/track";
import { chainExpandGlsl, chainOverGlsl } from "@/scene/chain";

/** The field's tiles across and down, and a tile's side in texels: a clump of spray is a few dozen pixels on screen. */
export const sprayTiles = [4, 2] as const;
const side = 64;
/** Drops scattered round a clump, and a drop's smallest and largest radius in tiles' half sides. */
const drops = 34;
const dropRadius = [0.025, 0.075] as const;

/**
 * Thrown water, drawn by a threshold (scene/storm/StormSpray.tsx): how long the water lasts at each point of a clump, 0
 * outside it to 1. A low threshold shows one torn body with frayed ends, a rising one tears holes in it and then leaves
 * threads and drops, so spray comes apart as water does and never fades as smoke does. Its threads run along x, the
 * way the clump flies. One tile a clump; the mipmaps smooth it far off.
 */
function createSprayField(): DataTexture {
  const [across, down] = sprayTiles;
  const width = across * side;
  const data = new Uint8Array(width * down * side);
  const random = generator(23);
  const noise = { value: 0, dx: 0, dy: 0 };
  const lookup = (x: number, y: number) => gradientNoise(x, y, noise).value;
  for (let tile = 0; tile < across * down; tile += 1) {
    const shift = 31.7 * tile;
    const spots = Array.from({ length: drops }, () => {
      const angle = 2 * Math.PI * random();
      const out = 0.25 + 0.65 * Math.sqrt(random());
      return { x: out * Math.cos(angle), y: out * Math.sin(angle), r: dropRadius[0] + (dropRadius[1] - dropRadius[0]) * random() ** 2, lasts: 0.55 + 0.45 * random() };
    });
    for (let row = 0; row < side; row += 1) {
      for (let column = 0; column < side; column += 1) {
        const x = ((column + 0.5) / side) * 2 - 1;
        const y = ((row + 0.5) / side) * 2 - 1;
        const r = Math.hypot(x, y);
        const threads = 0.8 * lookup(x * 1.1 + shift, y * 2.6) + 0.6 * lookup(x * 2.6, y * 6.4 + shift) + 0.75 * lookup(x * 6.3 + shift, y * 13.1);
        let lasts = 0.62 - 0.75 * r * r + 0.75 * threads;
        for (const spot of spots) {
          const d = Math.hypot((x - spot.x) * 0.6, y - spot.y) / spot.r;
          if (d < 1) lasts = Math.max(lasts, spot.lasts * (1 - d * d));
        }
        lasts *= 1 - smoothstep(0.84, 0.97, r);
        const at = ((tile - (tile % across)) / across) * side * width + row * width + (tile % across) * side + column;
        data[at] = Math.round(255 * Math.min(Math.max(lasts, 0), 1));
      }
    }
  }
  const texture = new DataTexture(data, width, down * side, RedFormat, UnsignedByteType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

let made: DataTexture | null = null;

/** The field, made once at mount and shared by everything cut from it. */
export function sprayField(): DataTexture {
  made ??= createSprayField();
  return made;
}

/**
 * The fragment shader of what is cut from the field (StormSpray.tsx, Spindrift.tsx). The vertex shader gives vField, the
 * place in the field; vLook, the threshold, the cover, how far the field shows rather than a plain drop, and the drop's
 * own cover; vEdge, the threshold's softness, never above it; and vLight, the light in radiance with the fog.
 */
export const sprayFragment = /* glsl */ `
  #include <common>
  ${chainExpandGlsl}
  ${chainOverGlsl}
  uniform sampler2D uSprayField;
  uniform vec3 uHorizon;
  varying vec2 vField;
  varying vec2 vCorner;
  varying vec4 vLook;
  varying float vEdge;
  varying vec3 vLight;
  void main() {
    // Water at this point while the field outlasts the clump's age. A clump keeps one colour to its edge, or each
    // would show its own outline in the white of the others.
    float lasts = texture2D(uSprayField, vField).r;
    float water = smoothstep(vLook.x - vEdge, vLook.x + vEdge, lasts);
    float drop = smoothstep(0.0, 0.6, 1.0 - dot(vCorner, vCorner)) * vLook.w;
    float cover = vLook.y * mix(0.9 * drop, 0.9 * water, vLook.z);
    if (cover < 0.01) discard;
    vec3 colour = vLight * mix(1.0, 0.7 + 0.6 * lasts, vLook.z);
    #ifdef TONE_MAPPING
      gl_FragColor = chainOver(colour, cover, uHorizon);
    #else
      gl_FragColor = vec4(colour, cover);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    #endif
  }
`;
