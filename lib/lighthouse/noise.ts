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

export const noiseGlsl = /* glsl */ `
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

// Gradient noise: x is the value, yz its partial derivatives.
vec3 gradientNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = noiseGradient(i);
  vec2 gb = noiseGradient(i + vec2(1.0, 0.0));
  vec2 gc = noiseGradient(i + vec2(0.0, 1.0));
  vec2 gd = noiseGradient(i + vec2(1.0, 1.0));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
  vec2 derivative = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va);
  return vec3(value, derivative);
}
`;
