import { at, build, shipWay, thresholds } from "@/lib/beats";
import { beamCount, storeys, treads } from "@/lib/lighthouse/interior";
import { lanternParts, lensRingOrder, lensRings } from "@/lib/lighthouse/lantern";
import { boards, items } from "@/lib/lighthouse/rooms";
import { highWater } from "@/lib/lighthouse/tide";
import { arrival, bed, closingStone, courses, geographicRange, solidCourses, stones } from "@/lib/lighthouse/tower";
import { clamp01, smoothstep } from "@/lib/track";

/**
 * The build in story time: each stone's arrival from the schedule (lib/beats.ts build) and its place in the laying
 * order (lib/lighthouse/tower.ts), and the readings that follow. The scene animates the same arrivals in its vertex
 * shader and the DOM shows the readings, so both count the same stones at every story position.
 */

/**
 * Story span in which each course is laid: the first in Foundation, the rest of the solid base evenly after it in
 * Foundation and Courses, the shaft's evenly in The shaft.
 */
export const courseSpans: readonly (readonly [from: number, to: number])[] = courses.map((course) => {
  if (course.index === 0) return build.firstCourse.span;
  const solid = course.index < solidCourses;
  const [from, to] = solid ? build.solidBase.span : build.shaft.span;
  const first = solid ? 1 : solidCourses;
  const count = solid ? solidCourses - 1 : courses.length - solidCourses;
  const length = (to - from) / count;
  return [from + (course.index - first) * length, from + (course.index - first + 1) * length] as const;
});

function stoneShareOf(course: number): number {
  if (course === 0) return build.firstCourse.stoneShare;
  return course < solidCourses ? build.solidBase.stoneShare : build.shaft.stoneShare;
}

/** Story positions, by stone id, at which each stone starts to arrive and at which it is set. */
export const arrivalStart = new Float64Array(stones.length);
export const arrivalSet = new Float64Array(stones.length);

for (const stone of stones) {
  if (stone.id === closingStone.id) {
    // It hangs from the crane at stoneAutoStart; closingProgress sets it.
    arrivalStart[stone.id] = thresholds.stoneAutoStart - build.closingLift;
    arrivalSet[stone.id] = thresholds.stoneAutoStart;
    continue;
  }
  const [from, to] = courseSpans[stone.course] ?? build.solidBase.span;
  const window = stoneShareOf(stone.course) * (to - from);
  const start = from + stone.order * (to - from - window);
  arrivalStart[stone.id] = start;
  arrivalSet[stone.id] = start + window;
}

/**
 * The closing stone's progress from hanging (0) to set (1). It lowers itself as the story runs from stoneAutoStart to
 * stoneAutoSet; "Lower the stone" (`stone`, 0 to 1) can lower it faster but never hold it higher than that, so it is
 * set by stoneAutoSet whatever the visitor did and never jumps.
 */
export function closingProgress(position: number, stone: number): number {
  if (position < thresholds.stoneAutoStart) return 0;
  const auto = clamp01((position - thresholds.stoneAutoStart) / (thresholds.stoneAutoSet - thresholds.stoneAutoStart));
  return Math.max(clamp01(stone), auto);
}

/** What the scene shows of that progress: with reduced motion the stone changes between hanging and set without travel. */
export function closingShown(progress: number, still: boolean): number {
  if (!still) return progress;
  return progress >= 1 ? 1 : 0;
}

/** The closing stone's height above its seat at this progress, metres (0 once set): what the control reads out. */
export function closingHeight(progress: number): number {
  if (progress >= 1) return 0;
  return arrival.hang + (arrival.closingDrop - arrival.hang) * clamp01(progress);
}

/** The share of a full wind (percent) that one turn of the crank adds: a full wind takes four turns. */
export const crankPerTurn = 25;

/**
 * The windings (percent) at which the light changes (docs/ART_DIRECTION.md, Signature moments 5): the lamp lights at a
 * third, and the lens turns from two thirds.
 */
export const clockworkStages = { lamp: 100 / 3, lens: 200 / 3 } as const;

/** The winding (percent) up to which First light's zoom on the weight holds its middle frame. */
const zoomHeld = 85;

/**
 * How much of First light's zoom shows at this winding: whole to zoomHeld, then smoothly none by full, where the frame
 * is the whole tower again (scene/direction.ts zoomOnWeight). The text's scrim there goes with it (components/Scrim.tsx).
 */
export function zoomShare(wound: number): number {
  return 1 - smoothstep(zoomHeld, 100, wound);
}

/**
 * How far the clockwork is wound, 0 to 100. The keeper winds it as the story runs from crankAutoStart to
 * crankAutoWound; "Wind the clockwork" (`visitor`, 0 to 100) can wind it further but never let it run below that, so
 * it is a pure function of the story and the visitor's input. With reduced motion the keeper's winding has no travel:
 * run down until crankAutoWound, then full.
 */
export function crankWound(position: number, visitor: number, still: boolean): number {
  const share = (position - thresholds.crankAutoStart) / (thresholds.crankAutoWound - thresholds.crankAutoStart);
  const keeper = still ? (share >= 1 ? 100 : 0) : 100 * clamp01(share);
  return Math.max(100 * clamp01(visitor / 100), keeper);
}

const firstLight = at("first-light", 0);

/**
 * How far the clockwork is wound at this story position, as the scene shows it and the DOM reads it: run down above
 * First light, where the tower is dark (scrolling back there resets the crank), else crankWound.
 */
export function clockworkAt(position: number, visitor: number, still: boolean): number {
  return position < firstLight ? 0 : crankWound(position, visitor, still);
}

const landfall = at("landfall", 0);

/**
 * How far Landfall's ship has turned toward safe water, 0 to 1: the larger of the story's turn, over
 * thresholds.landfallTurn, and the visitor's (`visitor`, which runs evenly from 0 to 1 after the right answer), both
 * eased at both ends, so an answer given while the story turns her never makes her jump. With reduced motion the
 * story's turn is one step, at its end. Above Landfall she lies on her first course.
 */
export function shipTurnAt(position: number, visitor: number, still: boolean): number {
  if (position < landfall) return 0;
  const [from, to] = thresholds.landfallTurn;
  const story = still ? (position >= to ? 1 : 0) : smoothstep(from, to, position);
  return Math.max(smoothstep(0, 1, visitor), story);
}

/** How long the ship makes way after the right answer, from rest to rest, seconds. */
export const shipWaySeconds = shipWay.gather + shipWay.sail + shipWay.rest;

/** How far the ship has made way after this many seconds of it, metres: gathering speed evenly, sailing, gliding to rest. */
export function shipAheadAt(seconds: number): number {
  const { gather, sail, rest, speed } = shipWay;
  const gathering = clamp01(seconds / gather);
  const resting = clamp01((seconds - gather - sail) / rest);
  const sailing = Math.min(Math.max(seconds - gather, 0), sail);
  return speed * ((gather * gathering * gathering) / 2 + sailing + rest * resting * (1 - resting / 2));
}

/** Her speed then, as a share of shipWay.speed: 0 at rest, 1 while she sails. */
export function shipSpeedAt(seconds: number): number {
  const { gather, sail, rest } = shipWay;
  return clamp01(seconds / gather) * (1 - clamp01((seconds - gather - sail) / rest));
}

/** Every stone but the closing one, in the order they are set, with the weight laid up to and including each. */
const setOrder = stones
  .filter((stone) => stone.id !== closingStone.id)
  .sort((a, b) => (arrivalSet[a.id] ?? 0) - (arrivalSet[b.id] ?? 0));
const setAt = Float64Array.from(setOrder, (stone) => arrivalSet[stone.id] ?? 0);
const weightTo = (() => {
  const sums = new Float64Array(setOrder.length);
  let sum = 0;
  setOrder.forEach((stone, i) => {
    sum += stone.weight;
    sums[i] = sum;
  });
  return sums;
})();

/** When each course is complete: its last stone set (the closing course also needs its closing stone). */
const courseComplete = (() => {
  const complete = new Float64Array(courses.length).fill(-Infinity);
  for (const stone of stones) {
    if (stone.id === closingStone.id) continue;
    complete[stone.course] = Math.max(complete[stone.course] ?? -Infinity, arrivalSet[stone.id] ?? 0);
  }
  return complete;
})();

/**
 * The iron that arrives with the shaft, as [start, set] story positions: each stair tread once the course at its
 * height is laid, so the wall holds its tail; each floor's beams (by floor, from the first above the entrance) once
 * the course they sit on is laid, one after another; and the weight tube a storey at a time, with the beams that brace
 * its top (the last length with the deck's course).
 */
function afterCourse(course: number, delay: number, share: number): readonly [number, number] {
  const [from, to] = courseSpans[course] ?? build.shaft.span;
  const length = to - from;
  return [to + delay * length, to + (delay + share) * length] as const;
}

function courseAt(height: number): number {
  return courses.findIndex((course) => course.top >= height);
}

export const treadArrival: readonly (readonly [number, number])[] = treads.map((tread) => afterCourse(courseAt(tread.top), 0, 0.6));

export const beamArrival: readonly (readonly (readonly [number, number])[])[] = storeys.slice(1).map((storey) =>
  Array.from({ length: beamCount }, (_, i) => afterCourse(storey.floorCourse, 0.1 * i, 0.5)),
);

export const tubeArrival: readonly (readonly [number, number])[] = storeys.map((storey, index) => {
  const above = storeys[index + 1];
  return afterCourse(above ? above.floorCourse : courses.length - 2, 0.2, 0.8);
});

/**
 * Rooms, as [start, set] story positions (lib/beats.ts build.storeys): each floor's boards over its floor's span in
 * their laying order, then each storey's furniture item by item over its furnish span (lib/lighthouse/rooms.ts).
 */
function inSpan(span: readonly [number, number], order: number, window: number): readonly [number, number] {
  const [from, to] = span;
  const length = Math.min(window, to - from);
  const start = from + order * (to - from - length);
  return [start, start + length] as const;
}

export const boardArrival: readonly (readonly [number, number])[] = boards.map((board) => {
  const span = build.storeys[board.storey]?.floor ?? build.shaft.span;
  return inSpan(span, board.order, build.boardShare * (span[1] - span[0]));
});

const itemCounts = storeys.map((storey) => items.filter((item) => item.storey === storey.index).length);

export const itemArrival: readonly (readonly [number, number])[] = items.map((item) => {
  const span = build.storeys[item.storey]?.furnish ?? build.shaft.span;
  return inSpan(span, item.order, (build.itemShares * (span[1] - span[0])) / Math.max(1, itemCounts[item.storey] ?? 1));
});

/**
 * The top, as [start, set] story positions (lib/beats.ts build.lantern): each part of the deck, the gallery, the
 * lantern, the pedestal, the clockwork and the lamp in its group's laying order (lib/lighthouse/lantern.ts), and the
 * lens's glass ring by ring, each ring in all its sections at once.
 */
function lanternSpan(group: keyof typeof build.lantern, order: number): readonly [number, number] {
  const { span, share } = build.lantern[group];
  return inSpan(span, order, share * (span[1] - span[0]));
}

export const lanternArrival: readonly (readonly [number, number])[] = lanternParts.map((part) => lanternSpan(part.group, part.order));

export const lensRingArrival: readonly (readonly [number, number])[] = lensRings.map((ring) => lanternSpan("lens", lensRingOrder(ring)));

export type Readings = {
  /** Top of the highest complete course, metres above chart datum (the bed's floor before the first). */
  top: number;
  /** The top's height above high water; negative while high water still covers it. */
  aboveHighWater: number;
  stones: number;
  /** Tonnes of granite laid. */
  weight: number;
  /** Geographic range of a light at the top, in nautical miles, for an eye 5 m above the sea. */
  range: number;
};

export function createReadings(): Readings {
  return { top: bed.floor, aboveHighWater: bed.floor - highWater, stones: 0, weight: 0, range: 0 };
}

/** Fills `out` with the readings at this story position, with the closing stone's progress (closingProgress). */
export function readingsAt(position: number, closing: number, out: Readings): Readings {
  let low = 0;
  let high = setAt.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((setAt[middle] ?? 0) <= position) low = middle + 1;
    else high = middle;
  }
  const closed = closing >= 1;
  out.stones = low + (closed ? 1 : 0);
  out.weight = (low > 0 ? (weightTo[low - 1] ?? 0) : 0) + (closed ? closingStone.weight : 0);
  let top = bed.floor;
  for (const course of courses) {
    const done = (courseComplete[course.index] ?? Infinity) <= position && (course.index !== closingStone.course || closed);
    if (!done) break;
    top = course.top;
  }
  out.top = top;
  out.aboveHighWater = top - highWater;
  out.range = geographicRange(out.aboveHighWater);
  return out;
}
