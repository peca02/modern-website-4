import { build, thresholds } from "@/lib/beats";
import { arrivalSet, arrivalStart, courseSpans } from "@/lib/build";
import { reefHeight } from "@/lib/lighthouse/reef";
import {
  closingStone,
  courses,
  sectionAlong,
  sectionNormal,
  solidCourses,
  stones,
  stoneWorld,
  type Stone,
  type Vec3,
} from "@/lib/lighthouse/tower";
import { clamp01, sample, smoothstep, type Key } from "@/lib/track";
import { crane as timing } from "@/scene/direction";
import { lanternExtent } from "@/scene/lantern/lanternGeometry";

/**
 * The crane that lays the stones: a tower crane on the reef behind the work, in the half the section keeps, so it
 * never stands in front of the cut and never where a stone goes. Its slewing head climbs the mast with the work (the
 * mast grows inside its climbing frame), its jib slews back and forth with the laying sweep, and its hook carries
 * the closing stone. Pure functions of the story position, the closing stone's progress and its moment of setting;
 * scene/tower/Crane.tsx draws it.
 */

/** The mast stands this far from the tower's axis, turned this far from straight behind the cut toward its +along edge. */
const mastDistance = 9.5;
const mastTurn = (40 * Math.PI) / 180;
const [normalX, normalZ] = sectionNormal;
const [alongX, alongZ] = sectionAlong;

export const mast = {
  x: (-normalX * Math.cos(mastTurn) + alongX * Math.sin(mastTurn)) * mastDistance,
  z: (-normalZ * Math.cos(mastTurn) + alongZ * Math.sin(mastTurn)) * mastDistance,
  /** Distance between the chords' centres; the mast is built in sections of this height. */
  width: 1,
  section: 1.25,
} as const;

/** The footing: a granite plinth set into the rock, its top level just above the highest rock under it. */
export const plinth = (() => {
  const half = 1.3;
  let top = -Infinity;
  let bottom = Infinity;
  for (let i = 0; i <= 8; i += 1) {
    for (let j = 0; j <= 8; j += 1) {
      const h = reefHeight(mast.x - half + (2 * half * i) / 8, mast.z - half + (2 * half * j) / 8);
      top = Math.max(top, h);
      bottom = Math.min(bottom, h);
    }
  }
  return { half, top: top + 0.12, bottom: bottom - 0.6 };
})();

export const jib = {
  /** From the mast's axis to the tip, and the counter-jib behind it. */
  length: 16,
  counter: 5,
  /** The trolley's travel along the jib, from the mast's axis. */
  reachMin: 2.4,
  reachMax: 15.4,
  /** The jib's bottom chords never stand lower than this above datum, clear of the flood and its crests. */
  lowest: 10,
  /** Above the bed of the course being laid: room for a hanging stone, the hook and the ropes. */
  aboveCourse: 5,
  /** The head's apex over the mast stands this far above the jib's bottom chords. */
  apex: 3.4,
} as const;

/** The hook block's height above its tip, and the sling from the tip to the stone's lifting points. */
export const hookBlockHeight = 0.62;
const slingHeight = 0.75;
/** At rest the hook hangs this far under the jib. */
const restDrop = 2;
/** Once a stone is set the hook rises this far, and between stones it swings this far higher at mid-travel. */
const releaseRise = 1.4;
const travelHump = 0.7;

/**
 * The jib climbs with the bed of the course being laid, from the first course's start to the last's. Between the solid
 * base and the shaft it waits over the closing stone, then climbs to the shaft's first course over the span of one;
 * over the top it climbs once more, before the lantern's frame rises, so its hook at rest hangs clear of the finial.
 */
const levelKeys: readonly Key[] = (() => {
  const keys: Key[] = [];
  for (const course of courses) {
    const [start, end] = courseSpans[course.index] ?? [0, 0];
    const previous = keys[keys.length - 1];
    if (course.index === solidCourses && previous) keys.push([start - (end - start), previous[1]]);
    keys.push([start, course.bottom]);
  }
  // Over the top it climbs from the deck's level until the hook at rest clears the finial by the jib's usual margin.
  const [climbFrom, climbTo] = timing.topClimb;
  const last = keys[keys.length - 1];
  if (last) keys.push([climbFrom, last[1]], [climbTo, lanternExtent.top]);
  return keys;
})();

/**
 * What the hook does over a span of the story: rests over the work, or carries a stone from the moment it appears
 * hanging to the moment it is set. Between two holds the hook travels from where the first left it to where the next
 * finds it. The stones it carries are stones of the kept half other than the centre stones, one after another as far
 * apart as the hook needs to travel between them; the others arrive in the stone rhythm without it
 * (docs/ART_DIRECTION.md, Scene and rendering, Crane).
 */
type Hold = { readonly from: number; readonly to: number; readonly stone: Stone | null };

const holds: readonly Hold[] = (() => {
  const list: Hold[] = [];
  // The closing stone hangs from the hook until it is set, at the latest by stoneAutoSet, and the hook has let go.
  const closingFrom = arrivalStart[closingStone.id] ?? thresholds.stoneAutoStart;
  const closingTo = thresholds.stoneAutoSet + timing.restMargin;
  const periods = [
    { period: build.firstCourse, courses: [0] },
    { period: build.solidBase, courses: courses.filter((course) => course.solid && course.index > 0).map((course) => course.index) },
    { period: build.shaft, courses: courses.filter((course) => !course.solid).map((course) => course.index) },
  ];
  let restFrom = -Infinity;
  for (const { period, courses: indices } of periods) {
    const [from, to] = period.span;
    if (from > closingTo) restFrom = Math.max(restFrom, closingTo + timing.restMargin);
    list.push({ from: restFrom, to: from - timing.restMargin, stone: null });
    const window = period.stoneShare * ((courseSpans[indices[0] ?? 0]?.[1] ?? to) - (courseSpans[indices[0] ?? 0]?.[0] ?? from));
    const gap = timing.travelShare * window;
    let free = from;
    const candidates = stones
      .filter((stone) => indices.includes(stone.course) && stone.kind !== "centre" && stone.id !== closingStone.id)
      .filter((stone) => stone.x * normalX + stone.z * normalZ < 0)
      .sort((a, b) => (arrivalStart[a.id] ?? 0) - (arrivalStart[b.id] ?? 0));
    for (const stone of candidates) {
      const start = arrivalStart[stone.id] ?? 0;
      const set = arrivalSet[stone.id] ?? 0;
      if (start < free || (set > closingFrom - gap && start < closingTo + gap)) continue;
      list.push({ from: start, to: set, stone });
      free = set + gap;
    }
    restFrom = to + timing.restMargin;
  }
  list.push({ from: closingFrom, to: closingTo, stone: closingStone });
  list.push({ from: restFrom, to: Infinity, stone: null });
  return list.sort((a, b) => a.from - b.from);
})();

export type CranePose = {
  shown: number;
  /** World height of the jib's bottom chords. */
  jibY: number;
  /** Plan angle of the jib from the mast, atan2(z, x). */
  slew: number;
  /** The trolley's distance from the mast's axis. */
  reach: number;
  /** World height of the hook's tip. */
  hookY: number;
  /** A stone hangs from the hook by its sling, from the tip to these lifting points. */
  sling: boolean;
  slingA: Vec3;
  slingB: Vec3;
};

export function createCranePose(): CranePose {
  return { shown: 0, jibY: 0, slew: 0, reach: 0, hookY: 0, sling: false, slingA: { x: 0, y: 0, z: 0 }, slingB: { x: 0, y: 0, z: 0 } };
}

type Polar = { slew: number; reach: number; hookY: number };

function polarOf(x: number, z: number, hookY: number, out: Polar): Polar {
  out.slew = Math.atan2(z - mast.z, x - mast.x);
  out.reach = Math.min(Math.max(Math.hypot(x - mast.x, z - mast.z), jib.reachMin), jib.reachMax);
  out.hookY = hookY;
  return out;
}

const lifting = [
  { u: 0.5, da: 0, v: 0.5, dr: 0 },
  { u: 0.28, da: 0, v: 0.5, dr: 0 },
  { u: 0.72, da: 0, v: 0.5, dr: 0 },
] as const;
const point: Vec3 = { x: 0, y: 0, z: 0 };

function jibAt(position: number): number {
  return Math.max(jib.lowest, sample(levelKeys, position, "linear") + jib.aboveCourse);
}

/**
 * A height above datum that the crane never reaches at this story position: its apex over the jib, with room to spare;
 * once it has left, nothing.
 */
export function craneTop(position: number): number {
  if (position >= (timing.shown[timing.shown.length - 1]?.[0] ?? Infinity)) return -Infinity;
  return jibAt(position) + jib.apex + 0.5;
}

/**
 * The hook during a hold at this position: over the tower's axis at rest, or holding its stone's lifting point (the
 * closing stone lowered by `closing` and released `sinceSet` seconds after it was set). Fills the sling when a stone
 * hangs from it.
 */
function holdPose(hold: Hold, position: number, closing: number, sinceSet: number, out: Polar, pose: CranePose | null): Polar {
  const { stone } = hold;
  if (!stone) return polarOf(0, 0, jibAt(position) - restDrop, out);
  const start = arrivalStart[stone.id] ?? 0;
  const set = arrivalSet[stone.id] ?? 0;
  const t = clamp01((position - start) / Math.max(set - start, 1e-6));
  const closingStoneHold = stone.id === closingStone.id;
  const lowered = closingStoneHold ? closing : 0;
  stoneWorld(stone, lifting[0], 1, t, lowered, point);
  const released = closingStoneHold ? (closing >= 1 ? smoothstep(0, timing.releaseSeconds, sinceSet) : 0) : 0;
  polarOf(point.x, point.z, point.y + slingHeight + releaseRise * released, out);
  if (pose && released <= 0 && (closingStoneHold || t < 1)) {
    pose.sling = true;
    stoneWorld(stone, lifting[1], 1, t, lowered, pose.slingA);
    stoneWorld(stone, lifting[2], 1, t, lowered, pose.slingB);
  }
  return out;
}

const before: Polar = { slew: 0, reach: 0, hookY: 0 };
const after: Polar = { slew: 0, reach: 0, hookY: 0 };

/**
 * The crane at this story position, with the closing stone's shown progress (lib/build.ts closingShown) and the scene
 * clock's seconds since it was set (Infinity when it was set unseen; read only once it is set).
 */
export function craneAt(position: number, closing: number, sinceSet: number, out: CranePose): CranePose {
  out.shown = sample(timing.shown, position);
  out.jibY = jibAt(position);
  out.sling = false;

  let next = holds.findIndex((hold) => hold.from > position);
  if (next < 0) next = holds.length;
  const current = holds[next - 1];
  const following = holds[next];
  if (current && position <= current.to) {
    holdPose(current, position, closing, sinceSet, before, out);
  } else if (current && following) {
    // Travel: from where the last hold left the hook to where the next finds it, swinging up over the work between.
    holdPose(current, current.to, closing, sinceSet, before, null);
    holdPose(following, following.from, closing, sinceSet, after, null);
    const u = smoothstep(current.to, following.from, position);
    const turn = Math.atan2(Math.sin(after.slew - before.slew), Math.cos(after.slew - before.slew));
    before.slew += turn * u;
    before.reach += (after.reach - before.reach) * u;
    before.hookY += (after.hookY - before.hookY) * u + travelHump * Math.sin(Math.PI * u) + releaseRise * Math.sin(0.5 * Math.PI * Math.min(u * 3, 1)) * (1 - u);
  } else if (current) {
    holdPose(current, position, closing, sinceSet, before, out);
  }

  out.slew = before.slew;
  out.reach = before.reach;
  out.hookY = Math.min(before.hookY, out.jibY - hookBlockHeight - 0.5);
  return out;
}
