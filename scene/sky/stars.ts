import { float } from "@/lib/lighthouse/glsl";

/**
 * Stars fixed to directions (docs/ART_DIRECTION.md, Sky): each face of a cube round the eye is a grid of cells, and a
 * share of the cells holds one star at a random point inside it, with a random brightness (most of them faint) and a
 * colour from warm to cool. A star is drawn as a small Gaussian at least about a pixel wide that keeps its flux, so as
 * the view moves it neither shimmers between pixels nor vanishes at one device pixel per CSS pixel. They come out as
 * the sun goes down (uStars, scene/direction.ts moonAt) and fade toward the horizon, so the horizon behind the text
 * stays the page colour; the sky dome adds them behind the clouds and the fog (scene/sky/Sky.tsx). They do not twinkle.
 */

/** Cells along a cube face's edge (a face spans 90°), and the share of them that holds a star. */
const cells = 44;
const share = 0.42;
/** A star's smallest drawn spread in radians (its Gaussian's sigma), and its spread in pixels where pixels are coarser. */
const sigmaFloor = 0.0005;
const sigmaPixels = 0.7;
/** The spread at which a star shows uStars times its brightness at its centre. */
const sigmaReference = 0.0006;

export const starsGlsl = /* glsl */ `
uniform float uStars;

uvec4 starHash(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  return v;
}

// The stars' radiance in a direction, for a pixel the footprint (radians) wide.
vec3 skyStars(vec3 direction, float footprint) {
  if (uStars <= 0.0 || direction.y <= 0.0) return vec3(0.0);
  vec3 a = abs(direction);
  vec3 major;
  vec3 u;
  vec3 v;
  float face;
  if (a.x >= a.y && a.x >= a.z) {
    major = vec3(sign(direction.x), 0.0, 0.0);
    u = vec3(0.0, 1.0, 0.0);
    v = vec3(0.0, 0.0, 1.0);
    face = direction.x > 0.0 ? 0.0 : 1.0;
  } else if (a.y >= a.z) {
    major = vec3(0.0, sign(direction.y), 0.0);
    u = vec3(1.0, 0.0, 0.0);
    v = vec3(0.0, 0.0, 1.0);
    face = direction.y > 0.0 ? 2.0 : 3.0;
  } else {
    major = vec3(0.0, 0.0, sign(direction.z));
    u = vec3(1.0, 0.0, 0.0);
    v = vec3(0.0, 1.0, 0.0);
    face = direction.z > 0.0 ? 4.0 : 5.0;
  }
  float onMajor = dot(direction, major);
  vec2 uv = vec2(dot(direction, u), dot(direction, v)) / onMajor;
  vec2 cell = floor((uv * 0.5 + 0.5) * ${float(cells)});
  uvec4 h = starHash(uvec4(uvec2(cell), uint(face), 7u));
  vec4 r = vec4(h) / 4294967295.0;
  if (r.z > ${float(share)}) return vec3(0.0);
  vec2 at = ((cell + 0.15 + 0.7 * r.xy) / ${float(cells)}) * 2.0 - 1.0;
  vec3 star = normalize(major + at.x * u + at.y * v);
  vec3 offset = direction - star;
  float sigma = max(${float(sigmaFloor)}, ${float(sigmaPixels)} * footprint);
  float spread = exp(-dot(offset, offset) / (2.0 * sigma * sigma));
  float t = r.z / ${float(share)};
  float brightness = t * t * t * t;
  vec3 colour = mix(vec3(1.0, 0.86, 0.72), vec3(0.78, 0.88, 1.0), r.w);
  float horizon = smoothstep(0.03, 0.3, direction.y);
  return colour * (uStars * brightness * horizon * spread * ${float(sigmaReference * sigmaReference)} / (sigma * sigma));
}
`;
