/**
 * 2D gradient noise with analytic derivatives, the same in JavaScript and GLSL ES 3.0: the lattice hash is
 * 32-bit integer arithmetic (Math.imul in JavaScript, uint in GLSL), so both sides pick the same gradients and
 * differ only by single-precision rounding.
 */

/** Lattice coordinates are shifted positive before hashing, so the int-to-uint conversion never sees a sign. */
const latticeShift = 32768;

function mix32(a: number, b: number): [number, number] {
  let x = (Math.imul(a, 1664525) + 1013904223) >>> 0;
  let y = (Math.imul(b, 1664525) + 1013904223) >>> 0;
  x = (x + Math.imul(y, 1664525)) >>> 0;
  y = (y + Math.imul(x, 1664525)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  y = (y ^ (y >>> 16)) >>> 0;
  x = (x + Math.imul(y, 1664525)) >>> 0;
  y = (y + Math.imul(x, 1664525)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  y = (y ^ (y >>> 16)) >>> 0;
  return [x, y];
}

const unit = 2 / 4294967295;

function gradientAt(i: number, j: number): [number, number] {
  const [x, y] = mix32(i + latticeShift, j + latticeShift);
  return [x * unit - 1, y * unit - 1];
}

export type NoiseSample = { value: number; dx: number; dy: number };

/** Gradient noise at (x, y): value in about −0.7..0.7 and its partial derivatives, written into `out`. */
export function gradientNoise(x: number, y: number, out: NoiseSample): NoiseSample {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const dux = 30 * fx * fx * (fx * (fx - 2) + 1);
  const duy = 30 * fy * fy * (fy * (fy - 2) + 1);
  const [gax, gay] = gradientAt(ix, iy);
  const [gbx, gby] = gradientAt(ix + 1, iy);
  const [gcx, gcy] = gradientAt(ix, iy + 1);
  const [gdx, gdy] = gradientAt(ix + 1, iy + 1);
  const va = gax * fx + gay * fy;
  const vb = gbx * (fx - 1) + gby * fy;
  const vc = gcx * fx + gcy * (fy - 1);
  const vd = gdx * (fx - 1) + gdy * (fy - 1);
  const k = va - vb - vc + vd;
  out.value = va + ux * (vb - va) + uy * (vc - va) + ux * uy * k;
  out.dx = gax + ux * (gbx - gax) + uy * (gcx - gax) + ux * uy * (gax - gbx - gcx + gdx) + dux * (uy * k + vb - va);
  out.dy = gay + ux * (gby - gay) + uy * (gcy - gay) + ux * uy * (gay - gby - gcy + gdy) + duy * (ux * k + vc - va);
  return out;
}

/** The lattice's gradients, two neighbours a texel, for the trial's noise from a table. */
export const noiseTableSize = 512;
export function noiseTableData(): Float32Array {
  const size = noiseTableSize;
  const wrapped = (c: number) => (c & (size - 1)) - ((c & (size - 1)) >= size / 2 ? size : 0);
  const data = new Float32Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const [x, y] = gradientAt(wrapped(i), wrapped(j));
      data.set([x, y], (j * size + i) * 4);
      data.set([x, y], (j * size + ((i + size - 1) & (size - 1))) * 4 + 2);
    }
  }
  return data;
}

export const noiseFromTable = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("noise") === "table";

const tableGlsl = /* glsl */ `
uniform highp sampler2D uNoiseTable;
vec2 noiseGradient(vec2 i) {
  return texelFetch(uNoiseTable, ivec2(i) & 511, 0).xy;
}
vec3 gradientNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  ivec2 c = ivec2(i) & 511;
  vec4 lower = texelFetch(uNoiseTable, c, 0);
  vec4 upper = texelFetch(uNoiseTable, ivec2(c.x, (c.y + 1) & 511), 0);
  vec4 gx = vec4(lower.xz, upper.xz);
  vec4 gy = vec4(lower.yw, upper.yw);
  vec4 v = gx * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + gy * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
  float both = u.x * u.y;
  vec4 w = vec4(1.0 - u.x - u.y + both, u.x - both, u.y - both, both);
  float k = v.x - v.y - v.z + v.w;
  return vec3(dot(w, v), vec2(dot(w, gx), dot(w, gy)) + du * (u.yx * k + v.yz - v.x));
}
`;

const hashGlsl = /* glsl */ `
uvec2 noiseMix(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> 16u);
  return v;
}

vec2 noiseGradient(vec2 i) {
  uvec2 h = noiseMix(uvec2(i + ${latticeShift}.0));
  return vec2(h) * (2.0 / 4294967295.0) - 1.0;
}

// Gradient noise: x is the value, yz its partial derivatives. The four corners' gradients are hashed side by side: this is
// inlined into every shader up to thirty times, and written corner by corner it was most of what they took to compile.
vec3 gradientNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  uvec4 x = uvec4(i.x + vec4(${latticeShift}.0, ${latticeShift + 1}.0, ${latticeShift}.0, ${latticeShift + 1}.0)) * 1664525u + 1013904223u;
  uvec4 y = uvec4(i.y + vec4(${latticeShift}.0, ${latticeShift}.0, ${latticeShift + 1}.0, ${latticeShift + 1}.0)) * 1664525u + 1013904223u;
  x += y * 1664525u;
  y += x * 1664525u;
  x ^= x >> 16u;
  y ^= y >> 16u;
  x += y * 1664525u;
  y += x * 1664525u;
  x ^= x >> 16u;
  y ^= y >> 16u;
  vec4 gx = vec4(x) * (2.0 / 4294967295.0) - 1.0;
  vec4 gy = vec4(y) * (2.0 / 4294967295.0) - 1.0;
  vec4 v = gx * (f.x - vec4(0.0, 1.0, 0.0, 1.0)) + gy * (f.y - vec4(0.0, 0.0, 1.0, 1.0));
  float both = u.x * u.y;
  vec4 w = vec4(1.0 - u.x - u.y + both, u.x - both, u.y - both, both);
  float k = v.x - v.y - v.z + v.w;
  return vec3(dot(w, v), vec2(dot(w, gx), dot(w, gy)) + du * (u.yx * k + v.yz - v.x));
}
`;

export const noiseGlsl = noiseFromTable ? tableGlsl : hashGlsl;
