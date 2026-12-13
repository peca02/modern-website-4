import { door, openings, type Opening } from "./openings.ts";
import { swellBearing } from "./sea.ts";
import { bore, courses, masonryTop, sectionAzimuth, solidTop, towerRadius } from "./tower.ts";

/**
 * Inside the shaft: eight storeys from the door to the gallery deck, their floors, the stair that winds up the wall
 * through all of them, and the weight tube on the axis. Heights are metres above chart datum, plan angles atan2(z, x)
 * like the rest of the model (tower.ts). The scene, the labels, the climb's rail camera (its walking line) and the
 * fallback drawings read this file.
 *
 * The floors are timber boards on radial iron beams; the beams are built into the wall as the shaft's courses rise,
 * where they also brace the weight tube, and the boards are laid in Rooms. The stair is cast iron: treads cantilevered
 * from the wall, built in with the courses, rising by about a half turn a storey in one continuous spiral.
 */

const degrees = Math.PI / 180;

export const storeyIds = ["entrance", "water", "oil", "store", "kitchen", "bedroom", "sitting", "watch"] as const;
export type StoreyId = (typeof storeyIds)[number];

/** The five rooms furnished in Rooms, from the store up; below them the entrance, the water tanks and the oil store. */
export const roomIds = ["store", "kitchen", "bedroom", "sitting", "watch"] as const satisfies readonly StoreyId[];

/** A floor: boards on iron beams. The beams sit on a bed joint of the course below, their ends built into the wall. */
export const floorBuild = { beamDepth: 0.2, beamFlange: 0.1, boards: 0.05 } as const;
const floorDepth = floorBuild.beamDepth + floorBuild.boards;

/** The courses on whose tops the beams of each floor above the entrance sit: seven courses a storey. */
const floorCourses = [19, 26, 33, 40, 47, 54, 61] as const;

/** The gallery deck, the lantern's floor, closes the top of the shaft on the last course's bed (phase 4 builds it). */
export const deck = { top: masonryTop, underside: courses[courses.length - 2]?.top ?? masonryTop } as const;

/** The weight tube: cast iron on the axis, from the entrance floor up through every floor to the deck. */
export const weightTube = { outer: 0.2, inner: 0.18, bottom: solidTop, top: deck.underside, collar: 0.3 } as const;

/**
 * The stair: cast-iron treads from the wall to an open inner edge with its handrail, the walking line between them.
 * The going is measured on the walking line; risers are as near riserTarget as each storey's height allows.
 */
export const stair = {
  inner: 1.45,
  walking: bore - 0.4,
  going: 0.24,
  riserTarget: 0.2,
  /** Each tread: a plate with a rib under its front edge, overhanging the riser line by the nosing. */
  plate: 0.04,
  rib: 0.12,
  nosing: 0.03,
  handrail: 0.9,
  /** Clear height above the pitch line (the line through the nosings), and over the walking line on the floors. */
  headroom: 2.0,
} as const;

/** Plan angle a tread spans on the walking line. */
export const treadAngle = stair.going / stair.walking;

/** The stair starts just past the section plane's east edge, beside the door: the first flight runs through the cut half. */
const sectionEdge = Math.PI - sectionAzimuth;
export const stairStart = 11 * degrees;
/** On each floor the walking line crosses two goings of boards before the next flight's first riser. */
const landing = 2 * treadAngle;

export type Flight = {
  /** Plan angle of its first riser, its risers and their height, and the plan angle of its last riser (onto the floor above). */
  readonly start: number;
  readonly risers: number;
  readonly rise: number;
  readonly end: number;
  /** The floor it starts on and the one it reaches (or the deck). */
  readonly from: number;
  readonly to: number;
};

export type Storey = {
  readonly id: StoreyId;
  readonly index: number;
  /** Its floor's surface, and its ceiling: the underside of the beams above (or of the deck). */
  readonly floor: number;
  readonly ceiling: number;
  /** The course whose top carries its floor's beams (−1: the entrance stands on the solid base). */
  readonly floorCourse: number;
  /** The flight that rises from its floor. */
  readonly flight: Flight;
};

const floorLevels = [solidTop, ...floorCourses.map((course) => (courses[course]?.top ?? 0) + floorDepth), deck.top];

export const storeys: readonly Storey[] = (() => {
  const list: Storey[] = [];
  let start = stairStart;
  storeyIds.forEach((id, index) => {
    const from = floorLevels[index] ?? 0;
    const to = floorLevels[index + 1] ?? 0;
    const risers = Math.round((to - from) / stair.riserTarget);
    const end = start + (risers - 1) * treadAngle;
    const ceiling = index < floorCourses.length ? to - floorDepth : deck.underside;
    list.push({ id, index, floor: from, ceiling, floorCourse: index === 0 ? -1 : (floorCourses[index - 1] ?? -1), flight: { start, risers, rise: (to - from) / risers, end, from, to } });
    start = end + landing;
  });
  return list;
})();

export type Tread = {
  readonly storey: number;
  /** 1 for the lowest tread of its flight. */
  readonly step: number;
  /** Plan angles of its front edge (with the nosing) and its back edge, and the height of its top. */
  readonly front: number;
  readonly back: number;
  readonly top: number;
};

export const treads: readonly Tread[] = storeys.flatMap((storey) => {
  const { start, risers, rise, from } = storey.flight;
  return Array.from({ length: risers - 1 }, (_, i) => ({
    storey: storey.index,
    step: i + 1,
    front: start + i * treadAngle - stair.nosing / stair.walking,
    back: start + (i + 1) * treadAngle,
    top: from + (i + 1) * rise,
  }));
});

/** Height of a flight's pitch line (through its nosings) at an unwrapped plan angle. */
export function pitchLine(flight: Flight, angle: number): number {
  return flight.from + flight.rise + ((angle - flight.start) * flight.rise) / treadAngle;
}

/**
 * The opening in each floor where the flight below comes up through it, along the wall from the inner edge of the
 * stair: from the first riser whose pitch line comes within the headroom of the beams' underside to the last riser.
 * Index 0 is the opening in the first floor above the entrance; the last is the deck's.
 */
export const hatches: readonly { readonly from: number; readonly to: number; readonly inner: number }[] = storeys.map((storey) => {
  const { flight, ceiling } = storey;
  const reach = flight.start + ((ceiling - stair.headroom - flight.from - flight.rise) * treadAngle) / flight.rise;
  // One tread of margin, so a climber's head clears the edge as well as the feet.
  const from = flight.start + (Math.floor((reach - flight.start) / treadAngle) - 1) * treadAngle;
  return { from, to: flight.end, inner: stair.inner - 0.05 };
});

/** A plan angle wrapped into [0, 2π). */
export function wrapTurn(angle: number): number {
  const turn = 2 * Math.PI;
  return ((angle % turn) + turn) % turn;
}

/** A plan angle wrapped into (−π, π]. */
export function wrapHalf(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Whether a plan angle lies within an unwrapped span [from, to] (less than a turn). */
export function within(angle: number, from: number, to: number): boolean {
  return wrapTurn(angle - from) <= to - from;
}

/**
 * The beams of each floor (index as in hatches): radial from the tube's collar to the wall, spread evenly over the
 * floor clear of its hatch, and turned away from the section plane so none lies in it.
 */
export const beamCount = 5;
const beamPlaneClearance = 15 * degrees;
const beamHatchClearance = 6 * degrees;

export const beams: readonly (readonly number[])[] = hatches.slice(0, floorCourses.length).map((hatch) => {
  const from = hatch.to + beamHatchClearance;
  const span = 2 * Math.PI - (hatch.to - hatch.from) - 2 * beamHatchClearance;
  return Array.from({ length: beamCount }, (_, i) => {
    let angle = from + (span * i) / (beamCount - 1);
    for (const edge of [sectionEdge, sectionEdge + Math.PI]) {
      const off = wrapHalf(angle - edge);
      if (Math.abs(off) < beamPlaneClearance) angle = edge + Math.sign(off || 1) * beamPlaneClearance;
    }
    return wrapTurn(angle);
  });
});

/**
 * The walking line, which The climb's rail camera follows: from the door's outer face straight in through the
 * passage to the walking radius, then round the shaft at that radius on the entrance floor to the first flight, up
 * every flight and across every landing, to the deck. Sampled as a polyline of (x, height of the walking surface, z).
 */
const walkSamples: readonly (readonly [number, number, number])[] = (() => {
  const points: [number, number, number][] = [];
  const doorFace = towerRadius(solidTop);
  const inward = 24;
  for (let i = 0; i <= inward; i += 1) {
    const radius = doorFace + ((stair.walking - doorFace) * i) / inward;
    points.push([Math.cos(door.angle) * radius, solidTop, Math.sin(door.angle) * radius]);
  }
  // The flights' angles are unwrapped from stairStart; the walk round to it starts at the door, a little less than a turn back.
  let angle = door.angle - 2 * Math.PI;
  const last = storeys[storeys.length - 1]?.flight;
  const finish = (last?.end ?? 0) + treadAngle / 2;
  const step = treadAngle / 4;
  while (angle < finish) {
    angle = Math.min(finish, angle + step);
    points.push([Math.cos(angle) * stair.walking, walkingHeight(angle), Math.sin(angle) * stair.walking]);
  }
  return points;
})();

/** The walking surface's height at an unwrapped plan angle of the walking line (stairStart is the first flight's first riser). */
export function walkingHeight(angle: number): number {
  let height = solidTop;
  for (const storey of storeys) {
    const { start, end, rise, from, to } = storey.flight;
    if (angle < start - treadAngle / 2) return height;
    if (angle <= end + treadAngle / 2) return from + rise / 2 + ((angle - start) * rise) / treadAngle;
    height = to;
  }
  return height;
}

const walkLengths = (() => {
  const lengths = [0];
  for (let i = 1; i < walkSamples.length; i += 1) {
    const a = walkSamples[i - 1];
    const b = walkSamples[i];
    lengths.push((lengths[i - 1] ?? 0) + (a && b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : 0));
  }
  return lengths;
})();

/** The climber's eye stands this high over the walking surface: The climb's rail camera, and lantern.ts lensPassage. */
export const walkingEye = 1.6;

/** Length of the walking line, metres. */
export const walkLength = walkLengths[walkLengths.length - 1] ?? 0;

/** The point of the walking line at this distance along it (0 at the door's outer face), on the walking surface. */
export function walkAt(distance: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const d = Math.min(Math.max(distance, 0), walkLength);
  let low = 0;
  let high = walkLengths.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((walkLengths[middle] ?? 0) <= d) low = middle;
    else high = middle;
  }
  const a = walkSamples[low];
  const b = walkSamples[high];
  const from = walkLengths[low] ?? 0;
  const to = walkLengths[high] ?? 1;
  const t = to > from ? (d - from) / (to - from) : 0;
  if (!a || !b) return out;
  out.x = a[0] + (b[0] - a[0]) * t;
  out.y = a[1] + (b[1] - a[1]) * t;
  out.z = a[2] + (b[2] - a[2]) * t;
  return out;
}

/**
 * Whether a point is in the stair's space, where nothing may stand: over each flight and landing, from the walking
 * band's inner edge (less a hand's breadth for the handrail) to the wall, from under the treads to the headroom above
 * them; and the way in from the door to the first flight on the entrance floor.
 */
export function inStairSpace(x: number, y: number, z: number): boolean {
  const radius = Math.hypot(x, z);
  if (radius > bore) return false;
  const angle = Math.atan2(z, x);
  const entrance = storeys[0];
  if (entrance && y < entrance.floor + stair.headroom + 0.1 && radius >= stair.inner - 0.1) {
    if (within(angle, door.angle, stairStart + 2 * Math.PI)) return true;
  }
  if (radius < stair.inner - 0.1) return false;
  for (const storey of storeys) {
    const { start, end, rise, to } = storey.flight;
    // The flight and the landing beyond it, unwrapped onto the flight's own turn.
    const from = start - treadAngle / 2;
    const until = end + landing;
    if (!within(angle, from, until)) continue;
    const unwrapped = from + wrapTurn(angle - from);
    const surface = unwrapped <= end + treadAngle / 2 ? walkingHeight(unwrapped) : to;
    if (y > surface - rise / 2 - stair.rib - 0.05 && y < surface + stair.headroom + 0.1) return true;
  }
  return false;
}

/** The plan angle the swell runs toward (sea.ts: bearings are clockwise from north, −z). */
const leeAngle = Math.atan2(-Math.cos(swellBearing), Math.sin(swellBearing));

/** The storey an opening lies in: the one whose floor and ceiling bracket its sill. */
export function storeyOf(opening: Opening): Storey | undefined {
  const sill = courses[opening.course]?.bottom ?? 0;
  return storeys.find((storey) => sill >= storey.floor - 1e-9 && sill < storey.ceiling);
}

/** Checks the openings against the storeys and the stair; it throws, so a model that breaks them never loads. */
function checkOpenings(): void {
  for (const opening of openings) {
    const sill = courses[opening.course]?.bottom ?? 0;
    const head = courses[opening.course + opening.courses - 1]?.top ?? 0;
    const storey = storeyOf(opening);
    if (!storey) throw new Error(`no storey holds the opening at ${opening.angle}`);
    if (head > storey.ceiling - 0.05) throw new Error(`the opening at ${opening.angle} reaches the beams above`);
    if (opening.kind === "window" && Math.abs(wrapHalf(opening.angle - leeAngle)) > Math.PI / 2) {
      throw new Error(`the window at ${opening.angle} faces the weather`);
    }
    // Its jambs at the bore stand clear of the section plane, so the plane never passes through an opening.
    const half = Math.asin(opening.inside / bore);
    for (const edge of [sectionEdge, sectionEdge + Math.PI]) {
      if (bore * Math.sin(Math.max(0, Math.abs(wrapHalf(opening.angle - edge)) - half)) < 0.2) {
        throw new Error(`the opening at ${opening.angle} stands in the section plane`);
      }
    }
    // No tread crosses it: those within its width at the bore pass below its sill or above its head.
    for (const tread of treads) {
      const middle = (tread.front + tread.back) / 2;
      if (Math.abs(wrapHalf(middle - opening.angle)) > half + (tread.back - tread.front) / 2) continue;
      if (tread.top > sill - 0.1 && tread.top - stair.plate - stair.rib < head + 0.05) {
        throw new Error(`a tread of storey ${tread.storey} crosses the opening at ${opening.angle}`);
      }
    }
  }
  if (Math.abs((courses[door.course]?.bottom ?? 0) - solidTop) > 1e-9) throw new Error("the door's sill is not the entrance floor");
}

checkOpenings();
