/** A keyframe: a story position and the value there. Keys are sorted by position. */
export type Key = readonly [at: number, value: number];

/**
 * smooth eases into and out of every key, so each key is a stop; monotone passes through the keys without stopping
 * (C1, never overshooting between them) and stops only at the first and the last.
 */
export type Interpolation = "smooth" | "monotone" | "linear" | "step";

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Samples a keyframe track at a story position. Outside the keys the track holds its end values,
 * so a track is a pure function of the position and plays backwards exactly.
 */
export function sample(keys: readonly Key[], at: number, interpolation: Interpolation = "smooth"): number {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return 0;
  if (at <= first[0]) return first[1];
  if (at >= last[0]) return last[1];
  for (let i = 1; i < keys.length; i += 1) {
    const to = keys[i];
    const from = keys[i - 1];
    if (!to || !from || at > to[0]) continue;
    const t = (at - from[0]) / (to[0] - from[0]);
    if (interpolation === "step") return from[1];
    if (interpolation === "monotone") return monotone(keys, i, t);
    return lerp(from[1], to[1], interpolation === "smooth" ? t * t * (3 - 2 * t) : t);
  }
  return last[1];
}

/** The slope of the track at key k (Steffen's monotone tangents; 0 at the first and the last key). */
function tangent(keys: readonly Key[], k: number): number {
  const before = keys[k - 1];
  const here = keys[k];
  const after = keys[k + 1];
  if (!before || !here || !after) return 0;
  const hBefore = here[0] - before[0];
  const hAfter = after[0] - here[0];
  const sBefore = (here[1] - before[1]) / hBefore;
  const sAfter = (after[1] - here[1]) / hAfter;
  const through = (sBefore * hAfter + sAfter * hBefore) / (hBefore + hAfter);
  return (Math.sign(sBefore) + Math.sign(sAfter)) * Math.min(Math.abs(sBefore), Math.abs(sAfter), 0.5 * Math.abs(through));
}

/** Cubic Hermite between key i − 1 and key i at t (0 to 1), with monotone tangents. */
function monotone(keys: readonly Key[], i: number, t: number): number {
  const from = keys[i - 1];
  const to = keys[i];
  if (!from || !to) return 0;
  const h = to[0] - from[0];
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * from[1] +
    (t3 - 2 * t2 + t) * h * tangent(keys, i - 1) +
    (-2 * t3 + 3 * t2) * to[1] +
    (t3 - t2) * h * tangent(keys, i)
  );
}
