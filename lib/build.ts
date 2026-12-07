import { build, thresholds } from "@/lib/beats";
import { highWater } from "@/lib/lighthouse/tide";
import { arrival, bed, closingStone, courses, geographicRange, solidCourses, stones } from "@/lib/lighthouse/tower";
import { clamp01 } from "@/lib/track";

/**
 * The build in story time: each stone's arrival from the schedule (lib/beats.ts build) and its place in the laying
 * order (lib/lighthouse/tower.ts), and the readings that follow. The scene animates the same arrivals in its vertex
 * shader and the DOM shows the readings, so both count the same stones at every story position.
 */

/** Story span in which each course of the solid base is laid: the first in Foundation, the rest evenly after it. */
export const courseSpans: readonly (readonly [from: number, to: number])[] = Array.from({ length: solidCourses }, (_, course) => {
  if (course === 0) return build.firstCourse.span;
  const [from, to] = build.solidBase.span;
  const length = (to - from) / (solidCourses - 1);
  return [from + (course - 1) * length, from + course * length] as const;
});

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
  const window = (stone.course === 0 ? build.firstCourse : build.solidBase).stoneShare * (to - from);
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

/** When each course of the solid base is complete: its last stone set (the closing course also needs its closing stone). */
const courseComplete = Float64Array.from(courses.slice(0, solidCourses), (course) =>
  stones.reduce((latest, stone) => (stone.course === course.index && stone.id !== closingStone.id ? Math.max(latest, arrivalSet[stone.id] ?? 0) : latest), -Infinity),
);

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
    if (!course.solid) break;
    const done = (courseComplete[course.index] ?? Infinity) <= position && (course.index !== closingStone.course || closed);
    if (!done) break;
    top = course.top;
  }
  out.top = top;
  out.aboveHighWater = top - highWater;
  out.range = geographicRange(out.aboveHighWater);
  return out;
}
