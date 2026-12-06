import { float } from "./glsl.ts";
import { reefTop } from "./reef.ts";
import { highWater } from "./tide.ts";

/**
 * The tower: a granite rock lighthouse computed from a few parameters (docs/ART_DIRECTION.md, The lighthouse
 * model). A concave profile, a bed cut into the reef's flat top, courses that grow lower toward the top, and in
 * each course a centre stone and rings of stones dovetailed to their neighbours and doweled to the course below.
 * Heights are metres above chart datum (tide.ts), x and z metres from the tower's axis; plan angles are atan2(z, x).
 * The scene, the readings, the labels and the fallback drawings all read this file.
 */

/** The focal plane stands 42 m above high water: the 42m of the light's notation, Fl(3) W 15s 42m 24M. */
export const focalPlane = highWater + 42;

/** The gallery deck, the top of the masonry, stands this far below the focal plane; the lantern fits between. */
const focalAboveDeck = 2.5;
export const masonryTop = focalPlane - focalAboveDeck;

/** The concave profile starts at the reef's flat top; below it the courses fill the bed at the base radius. */
export const baseLevel = reefTop;
export const baseRadius = 6.6;
/** Radius under the gallery's cornice. */
export const topRadius = 2.9;

/**
 * The profile is a hyperbola, r = c + k / (y − baseLevel + b), as on Skerryvore: it flares strongly at the foot,
 * where the sea strikes hardest and the weight must spread, and stands nearly upright near the top. The asymptote
 * c sets the curvature (toward topRadius all the flare gathers at the foot; far below it the profile becomes a cone).
 */
const profileAsymptote = 1.8;
const profileHeight = masonryTop - baseLevel;
const profileB = ((topRadius - profileAsymptote) * profileHeight) / (baseRadius - topRadius);
const profileK = (baseRadius - profileAsymptote) * profileB;

/** Outer radius of the masonry at height y. */
export function towerRadius(y: number): number {
  if (y <= baseLevel) return baseRadius;
  return profileAsymptote + profileK / (y - baseLevel + profileB);
}

/** dr/dy of the outer face at height y (negative: the tower narrows upward). */
export function towerSlope(y: number): number {
  if (y <= baseLevel) return 0;
  const s = y - baseLevel + profileB;
  return -profileK / (s * s);
}

/** ∫ r(y)² dy from y0 to y1: a stone's volume is its share of this, less what lies inside its inner radius. */
function profileArea(y0: number, y1: number): number {
  const below = Math.max(0, Math.min(y1, baseLevel) - y0) * baseRadius * baseRadius;
  const a = Math.max(y0, baseLevel);
  if (y1 <= a) return below;
  const c = profileAsymptote;
  const k = profileK;
  const antiderivative = (y: number) => {
    const s = y - baseLevel + profileB;
    return c * c * y + 2 * c * k * Math.log(s) - (k * k) / s;
  };
  return below + antiderivative(y1) - antiderivative(a);
}

/**
 * Course heights fall evenly from the first course to the last (granite courses grow lower toward the top, where
 * the stones must be lifted highest). The bed holds the first two courses, so the second ends at baseLevel; the
 * last ends at masonryTop. The count is chosen so the last course stands about half a metre.
 */
const courseCount = 70;
const firstCourseHeight = 0.72;

/** The height of course i falls linearly from firstCourseHeight at i = 0 to lastCourseHeight at i = courseCount − 1. */
const lastCourseHeight = (() => {
  // Courses 2 to courseCount − 1 fill baseLevel to masonryTop: Σ h(i) is linear in the last height.
  const n = courseCount - 1;
  const indexSum = (n * (n + 1)) / 2 - 1;
  const span = masonryTop - baseLevel;
  return firstCourseHeight - (((courseCount - 2) * firstCourseHeight - span) * n) / indexSum;
})();

function courseHeight(i: number): number {
  return firstCourseHeight - ((firstCourseHeight - lastCourseHeight) * i) / (courseCount - 1);
}

if (!(lastCourseHeight > 0.45 && lastCourseHeight < 0.55)) throw new Error(`the last course would stand ${lastCourseHeight} m`);

/** The bed: a level cut into the reef's flat top, deep enough for the first two courses, a joint wider than the base. */
const bedClearance = 0.02;
export const bed = {
  radius: baseRadius + bedClearance,
  floor: baseLevel - courseHeight(0) - courseHeight(1),
} as const;

/** The solid base: courses without a hollow, up to the door sill; the shaft starts on its top (phase 3). */
export const solidCourses = 13;

export type Course = {
  readonly index: number;
  readonly bottom: number;
  readonly height: number;
  readonly top: number;
  readonly solid: boolean;
};

export const courses: readonly Course[] = (() => {
  const list: Course[] = [];
  let bottom = bed.floor;
  for (let index = 0; index < courseCount; index += 1) {
    const height = courseHeight(index);
    list.push({ index, bottom, height, top: bottom + height, solid: index < solidCourses });
    bottom += height;
  }
  return list;
})();

/** Top of the solid base, where the door sill and the shaft begin. */
export const solidTop = courses[solidCourses - 1]?.top ?? baseLevel;

if (Math.abs((courses[courseCount - 1]?.top ?? 0) - masonryTop) > 1e-9) throw new Error("the courses do not reach the masonry top");

/** Granite, tonnes per cubic metre. */
export const graniteDensity = 2.65;

/**
 * Joints between stones are left this open (metres), so neighbouring faces never coincide and the joints read; the
 * stone's volume and weight are those of its full share (the joints are filled).
 */
export const joint = 0.006;

/**
 * The dovetail at each radial joint, in metres at the ring's mid-radius: the tenon's width at its neck (on the
 * joint) and at its head, and how far it reaches into the neighbour. One end of every ring stone carries the tenon,
 * the other the mortise for its neighbour's, so a stone set between two neighbours can only go in from above.
 */
export const dovetail = { neck: 0.3, head: 0.46, depth: 0.24 } as const;

/** Each stone is doweled to the course below: a granite dowel across the bed joint, half in each course. */
export const dowel = { radius: 0.06, length: 0.44 } as const;
/** Shares of a ring stone's span where its two dowels stand, at its mid-radius; the centre stone's stands on the axis. */
const dowelShares = [0.25, 0.75] as const;

/**
 * The ring joints of even and odd courses lie half a ring apart everywhere, so no circumferential joint runs
 * through two courses: the centre stone and any narrow first ring, rings of equal width, then the facing ring,
 * wide in even courses and narrow in odd ones (its width is measured at the course's top).
 */
const ringWidth = 1.1;
const jointPatterns: readonly { readonly inner: readonly number[]; readonly facing: number }[] = [
  { inner: [0.85], facing: 0.8 + ringWidth / 2 },
  { inner: [0.55, 0.85 + ringWidth / 2], facing: 0.8 },
];
/** Target length of a stone along its ring, metres: about three tonnes a stone. */
const stoneLength = 1.5;

/**
 * The section: a vertical plane through the axis, facing the camera at this orbit azimuth (scene/direction.ts: the
 * camera stands at (sin a, cos a) times its distance). The half toward that camera is cut away, so the cut face
 * looks at it; the other half stays.
 */
export const sectionAzimuth = -0.15;
/** Unit normal of the section plane, pointing into the half that is cut away (x, z). */
export const sectionNormal = [Math.sin(sectionAzimuth), Math.cos(sectionAzimuth)] as const;
/** Unit direction along the section plane in plan (x, z), the normal turned a quarter clockwise from above. */
export const sectionAlong = [Math.cos(sectionAzimuth), -Math.sin(sectionAzimuth)] as const;
/** Plan angle of one half-line of the plane: the kept half runs from it through the far side to the other, half a turn on. */
const sectionEdge = Math.PI - sectionAzimuth;

export type StoneKind = "centre" | "ring" | "facing";

export type Stone = {
  /** Index in `stones`: by course, then in laying order. */
  readonly id: number;
  readonly course: number;
  /** 0 for the centre stone, then the rings outward; the last ring is the facing ring. */
  readonly ring: number;
  /** Position in its ring, counting from its ring's first stone. */
  readonly index: number;
  readonly kind: StoneKind;
  /** Plan angle where its span starts, and the span (radians); the centre stone spans the whole turn. */
  readonly start: number;
  readonly span: number;
  /** Inner radius (0 for the centre stone) and outer radius; a facing stone's outer face follows towerRadius. */
  readonly inner: number;
  readonly outer: number;
  readonly bottom: number;
  readonly height: number;
  /** +1: the tenon at the end of its span and the mortise at its start; −1 the other way; 0 for the centre stone. */
  readonly tenon: -1 | 0 | 1;
  /** Plan area of its share (square metres), volume (cubic metres) and weight (tonnes). */
  readonly area: number;
  readonly volume: number;
  readonly weight: number;
  /** The middle of its plan at its mid-radius, metres. */
  readonly x: number;
  readonly z: number;
  /** When it is laid within its course: 0 first to 1 last. */
  readonly order: number;
};

function wrapTurn(angle: number): number {
  const turn = 2 * Math.PI;
  return ((angle % turn) + turn) % turn;
}

/**
 * Laying order within a course: the centre stone first, then a sweep across the kept half from one edge of the cut
 * to the other, the direction alternating from course to course, so the crane slews back and forth. Stones in the
 * half that is cut away are laid with their mirror images across the plane.
 */
function orderOf(angle: number, course: number): number {
  const fromEdge = wrapTurn(angle - sectionEdge);
  const kept = fromEdge <= Math.PI ? fromEdge : 2 * Math.PI - fromEdge;
  const share = kept / Math.PI;
  return course % 2 === 0 ? share : 1 - share;
}

/** A plan angle facing away from the cut, at the back of the kept half. */
const farSide = sectionEdge + Math.PI / 2;

/** Ring joints of a course, from the centre stone's edge out to the face (at the course's top). */
function ringJoints(course: Course): number[] {
  const pattern = jointPatterns[course.index % 2] ?? jointPatterns[0];
  if (!pattern) return [];
  const last = pattern.inner[pattern.inner.length - 1] ?? 0;
  const face = towerRadius(course.top);
  const facingJoint = face - pattern.facing;
  const rings = Math.max(1, Math.round((facingJoint - last) / ringWidth));
  const joints = [...pattern.inner];
  for (let r = 1; r <= rings; r += 1) joints.push(last + ((facingJoint - last) * r) / rings);
  joints.push(face);
  return joints;
}

function ringStones(course: Course, first: number): Stone[] {
  const parity = course.index % 2;
  const joints = ringJoints(course);
  const centre = joints[0] ?? 0;
  const tenon = parity === 0 ? 1 : -1;
  const outerBottom = towerRadius(course.bottom);
  const list: Omit<Stone, "id">[] = [];
  const centreArea = Math.PI * centre * centre;
  list.push({
    course: course.index,
    ring: 0,
    index: 0,
    kind: "centre",
    start: 0,
    span: 2 * Math.PI,
    inner: 0,
    outer: centre,
    bottom: course.bottom,
    height: course.height,
    tenon: 0,
    area: centreArea,
    volume: centreArea * course.height,
    weight: centreArea * course.height * graniteDensity,
    x: 0,
    z: 0,
    order: 0,
  });
  const rings = joints.length - 1;
  for (let r = 0; r < rings; r += 1) {
    const inner = joints[r] ?? 0;
    const facing = r === rings - 1;
    const outer = facing ? outerBottom : (joints[r + 1] ?? inner);
    const mid = (inner + (joints[r + 1] ?? inner)) / 2;
    const count = 2 * Math.max(3, Math.round((Math.PI * mid) / stoneLength));
    const span = (2 * Math.PI) / count;
    // The plane passes through a dowel of each ring: at a quarter of a stone in even courses, three quarters in odd
    // ones, so the joints of one course fall between those of the next and the cut shows a dowel in every ring.
    const offset = sectionEdge - (dowelShares[parity] ?? dowelShares[0]) * span;
    for (let index = 0; index < count; index += 1) {
      const start = offset + index * span;
      const middle = start + span / 2;
      const area = (span / 2) * (outer * outer - inner * inner);
      const volume = facing
        ? (span / 2) * (profileArea(course.bottom, course.top) - inner * inner * course.height)
        : area * course.height;
      list.push({
        course: course.index,
        ring: r + 1,
        index,
        kind: facing ? "facing" : "ring",
        start: wrapTurn(start),
        span,
        inner,
        outer,
        bottom: course.bottom,
        height: course.height,
        tenon,
        area,
        volume,
        weight: volume * graniteDensity,
        x: Math.cos(middle) * mid,
        z: Math.sin(middle) * mid,
        order: orderOf(middle, course.index),
      });
    }
  }
  list.sort((a, b) => a.order - b.order || a.ring - b.ring);
  return list.map((stone, i) => ({ ...stone, id: first + i }));
}

/** Every stone of the solid base, by course and in laying order (the shaft's courses follow in phase 3). */
export const stones: readonly Stone[] = (() => {
  const list: Stone[] = [];
  for (const course of courses) {
    if (!course.solid) break;
    list.push(...ringStones(course, list.length));
  }
  return list;
})();

/**
 * The closing stone of the solid base: the facing stone of its last course nearest the back of the kept half. It
 * hangs from the crane after the rest of its course is set, and "Lower the stone" sets it.
 */
export const closingStone: Stone = (() => {
  let best: Stone | undefined;
  let bestDistance = Infinity;
  for (const stone of stones) {
    if (stone.course !== solidCourses - 1 || stone.kind !== "facing") continue;
    const middle = stone.start + stone.span / 2;
    const distance = Math.abs(Math.atan2(Math.sin(middle - farSide), Math.cos(middle - farSide)));
    if (distance < bestDistance) {
      best = stone;
      bestDistance = distance;
    }
  }
  if (!best) throw new Error("the last solid course has no facing stone");
  return best;
})();

/** Where a stone's dowels stand in plan (x, z), at its bottom joint. */
export function dowelsOf(stone: Stone): (readonly [number, number])[] {
  if (stone.kind === "centre") return [[0, 0]];
  const mid = (stone.inner + Math.min(stone.outer, towerRadius(stone.bottom + stone.height))) / 2;
  return dowelShares.map((share) => {
    const angle = stone.start + share * stone.span;
    return [Math.cos(angle) * mid, Math.sin(angle) * mid] as const;
  });
}

/** Geographic range in nautical miles of a light this high above high water, for an eye 5 m above the sea. */
export const eyeHeight = 5;
export function geographicRange(height: number): number {
  return 2.08 * (Math.sqrt(eyeHeight) + Math.sqrt(Math.max(0, height)));
}

/** GLSL with the same profile: towerRadius(y). */
export const towerGlsl = /* glsl */ `
const float towerBaseLevel = ${float(baseLevel)};
const float towerBaseRadius = ${float(baseRadius)};

float towerRadius(float y) {
  if (y <= towerBaseLevel) return towerBaseRadius;
  return ${float(profileAsymptote)} + ${float(profileK)} / (y - ${float(baseLevel - profileB)});
}
`;
