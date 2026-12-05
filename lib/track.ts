/** A keyframe: a story position and the value there. Keys are sorted by position. */
export type Key = readonly [at: number, value: number];

export type Interpolation = "smooth" | "linear" | "step";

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
    return lerp(from[1], to[1], interpolation === "smooth" ? t * t * (3 - 2 * t) : t);
  }
  return last[1];
}
