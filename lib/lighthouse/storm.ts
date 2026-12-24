import { seaHeight, stormBearing } from "./sea.ts";

/**
 * The breaks of Holdfast's storm (docs/ART_DIRECTION.md, Signature moments 7): the storm's crests as they reach the reef
 * on the tower's weather side, from which the spray, the water on the wall and the white water behind the tower follow.
 * A break is found, not remembered: the crests are the maxima in time of the storm's waves (sea.ts) at one point, so the
 * list is a pure function of the storm's time (scene/direction.ts stormTime) and runs backwards with it.
 */

/** Where a crest is timed: this many metres up the wind from the tower's axis, over the reef, a little before its face. */
const strikeReach = 12;

/** The wind's direction in the xz plane: the storm's waves run before it, and the spray is torn off down it. */
export const stormWind = { x: Math.sin(stormBearing), z: -Math.cos(stormBearing) } as const;

export const strike = { x: -strikeReach * stormWind.x, z: -strikeReach * stormWind.z } as const;

/** Seconds a crest takes from there to the tower's face (about 13 m/s over the last 6 m). */
export const strikeToFace = 0.4;

/** How many breaks are kept: by the time a fourth crest comes the oldest has long run off (after 26 s at the least). */
export const breakCount = 3;

/** A crest breaks from the first height above still water, in metres, and is whole at the second. */
const breaksFrom = [2, 5] as const;

/**
 * Metres a second at which a crest throws the water up the tower's face: from the first for the smallest toward the sum of
 * both, over this many metres of its height. Against the still air of a jet's core that carries a crest of 6 m to the
 * watch room and the great ones over the gallery.
 */
const throws = { least: 14, more: 19, over: 2.6 } as const;

/** The crests are searched for on a grid of this many seconds, so each is found the same from any later time. */
const step = 0.5;
/**
 * A great crest stands this high at the strike, so its spray goes over the gallery, and the crest that follows it at least
 * this high: two or three such come together about once a minute, never more than about 200 s apart.
 */
const great = { crest: 7, next: 5 } as const;
/** The follower comes within this many seconds, and a great crest is looked for this far ahead. */
const follows = 12;
const ahead = 300;
/** Seconds back from now within which the breaks are searched. */
const memory = 40;

export type Break = {
  /** Seconds since the crest stood at the strike. */
  age: number;
  /** How high it stood above still water, metres; 0 where there is no such break. */
  height: number;
  /** How much of a break it is, 0 for the small crests that only wash over the reef to 1. */
  strength: number;
  /** How fast it throws the water up the tower, metres a second. */
  speed: number;
  /** A number of its own, the same for as long as the break lasts, so no two breaks throw alike. */
  id: number;
};

export function createBreaks(): Break[] {
  return Array.from({ length: breakCount }, () => ({ age: memory, height: 0, strength: 0, speed: 0, id: 0 }));
}

const storm = { strength: 1, time: 0 };

/** The storm's own waves at the strike, metres above still water, at a time of theirs. */
function heightAt(time: number): number {
  storm.time = time;
  return seaHeight(strike.x, strike.z, 0, 0, 0, storm);
}

/** The moment of the maximum between two times that hold one, by golden section. */
function crestBetween(from: number, to: number): number {
  const ratio = (Math.sqrt(5) - 1) / 2;
  let a = from;
  let b = to;
  let c = b - ratio * (b - a);
  let d = a + ratio * (b - a);
  let hc = heightAt(c);
  let hd = heightAt(d);
  while (b - a > 0.002) {
    if (hc > hd) {
      b = d;
      d = c;
      hd = hc;
      c = b - ratio * (b - a);
      hc = heightAt(c);
    } else {
      a = c;
      c = d;
      hc = hd;
      d = a + ratio * (b - a);
      hd = heightAt(d);
    }
  }
  return (a + b) / 2;
}

/**
 * Fills `out` with the last breaks at this moment of the storm's time, the newest first. A break enters with age 0, when
 * nothing of it shows yet, and by the time it leaves everything it threw has fallen, so no break comes or goes in view.
 */
export function breaksAt(time: number, out: Break[]): Break[] {
  let found = 0;
  let n = Math.floor(time / step) + 1;
  const last = n - Math.ceil(memory / step);
  let after = heightAt((n + 1) * step);
  let here = heightAt(n * step);
  for (; n > last && found < out.length; n -= 1) {
    const before = heightAt((n - 1) * step);
    if (here > breaksFrom[0] - 0.5 && here > before && here >= after) {
      const crest = crestBetween((n - 1) * step, (n + 1) * step);
      const height = heightAt(crest);
      const entry = out[found];
      if (entry && crest <= time && height > breaksFrom[0]) {
        const share = Math.min((height - breaksFrom[0]) / (breaksFrom[1] - breaksFrom[0]), 1);
        entry.age = time - crest;
        entry.height = height;
        entry.strength = share * share * (3 - 2 * share);
        entry.speed = throws.least + throws.more * (1 - Math.exp((breaksFrom[0] - height) / throws.over));
        entry.id = n;
        found += 1;
      }
    }
    after = here;
    here = before;
  }
  for (; found < out.length; found += 1) {
    const entry = out[found];
    if (!entry) break;
    entry.age = memory;
    entry.height = 0;
    entry.strength = 0;
    entry.speed = 0;
    entry.id = 0;
  }
  return out;
}

/** The moment of the first great crest from this moment of the storm's time on that another high one follows (great). */
export function nextGreatCrest(time: number): number {
  let lastGreat = Number.NEGATIVE_INFINITY;
  let n = Math.ceil(time / step) + 1;
  const last = n + Math.ceil(ahead / step);
  let before = heightAt((n - 1) * step);
  let here = heightAt(n * step);
  for (; n < last; n += 1) {
    const after = heightAt((n + 1) * step);
    if (here > great.next - 0.5 && here > before && here >= after) {
      const crest = crestBetween((n - 1) * step, (n + 1) * step);
      const height = heightAt(crest);
      if (height >= great.next && crest - lastGreat < follows) return lastGreat;
      if (height >= great.crest) lastGreat = crest;
    }
    before = here;
    here = after;
  }
  return time;
}
