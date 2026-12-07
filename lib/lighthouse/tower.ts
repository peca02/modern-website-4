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
export function ringJoints(course: Course): number[] {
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

/** Half the open joint: every face of a stone but the tower's outer face stands this far inside its share. */
const inset = joint / 2;

/**
 * A point of a stone's template: u along its span (0 at its start, 1 at its end), da metres along the ring's middle
 * circle past that, v across its ring (0 inner, 1 outer) and dr metres outward past that. In a ring stone's own terms
 * its tenon is at the end of its span; a stone with tenon −1 is the mirror image (u → 1 − u, da → −da).
 */
export type TemplatePoint = { readonly u: number; readonly da: number; readonly v: number; readonly dr: number };

/**
 * The plan outline of a ring or facing stone, going round its top face from the inner corner at its start: the
 * inner arc, the end with the tenon, the outer arc, the start with the mortise. Every edge stands `inset` inside the
 * stone's share, the tenon's and mortise's too, so a set stone keeps its joint open on every side but the face.
 */
export function ringStoneOutline(arcSegments: number, facing: boolean): TemplatePoint[] {
  const { neck, head, depth } = dovetail;
  const outerInset = facing ? 0 : -inset;
  const outline: TemplatePoint[] = [];
  for (let k = 0; k <= arcSegments; k += 1) {
    outline.push({ u: k / arcSegments, da: k === 0 ? inset : k === arcSegments ? -inset : 0, v: 0, dr: inset });
  }
  outline.push(
    { u: 1, da: -inset, v: 0.5, dr: -(neck / 2 - inset) },
    { u: 1, da: depth - inset, v: 0.5, dr: -(head / 2 - inset) },
    { u: 1, da: depth - inset, v: 0.5, dr: head / 2 - inset },
    { u: 1, da: -inset, v: 0.5, dr: neck / 2 - inset },
  );
  for (let k = arcSegments; k >= 0; k -= 1) {
    outline.push({ u: k / arcSegments, da: k === 0 ? inset : k === arcSegments ? -inset : 0, v: 1, dr: outerInset });
  }
  outline.push(
    { u: 0, da: inset, v: 0.5, dr: neck / 2 + inset },
    { u: 0, da: depth + inset, v: 0.5, dr: head / 2 + inset },
    { u: 0, da: depth + inset, v: 0.5, dr: -(head / 2 + inset) },
    { u: 0, da: inset, v: 0.5, dr: -(neck / 2 + inset) },
  );
  return outline;
}

/**
 * The radius of a ring's middle circle, where its dovetails sit and along which `da` is measured: halfway across the
 * ring at the course's top, so the dovetails of a facing stone stand plumb while its face follows the profile.
 */
export function ringMiddle(stone: Stone): number {
  const outer = stone.kind === "facing" ? towerRadius(stone.bottom + stone.height) : stone.outer;
  return (stone.inner + outer) / 2;
}

export type Vec3 = { x: number; y: number; z: number };

/**
 * Where a template point of a stone lies once the stone is set, at height share w of its course (0 at its bed, 1 at
 * its top), in world coordinates. The centre stone's template points are (cos, sin) of their angle in u and da and
 * 0 or 1 in v (axis or rim).
 */
export function stonePoint(stone: Stone, point: TemplatePoint, w: number, out: Vec3): Vec3 {
  const y = stone.bottom + inset + w * (stone.height - 2 * inset);
  out.y = y;
  if (stone.kind === "centre") {
    const radius = point.v * (stone.outer - inset);
    out.x = point.u * radius;
    out.z = point.da * radius;
    return out;
  }
  const middle = ringMiddle(stone);
  const outer = stone.kind === "facing" && point.v > 0.99 ? towerRadius(y) : 2 * middle - stone.inner;
  const radius = stone.inner + point.v * (outer - stone.inner) + point.dr;
  const along = stone.tenon < 0 ? (1 - point.u) * stone.span - point.da / middle : point.u * stone.span + point.da / middle;
  const angle = stone.start + along;
  out.x = Math.cos(angle) * radius;
  out.z = Math.sin(angle) * radius;
  return out;
}

/**
 * A stone's arrival over its window (lib/build.ts), t from 0 to 1, in the stone rhythm of lift, place and set: it
 * shows and rises while it is lifted, moves out along the crane's jib until it hangs over its seat, and is lowered,
 * decelerating to a stop just above the seat, then settles the last few centimetres (a pixel or two from the build's
 * cameras). Never an overshoot. The closing stone is lifted and placed, then lowered by "Lower the stone" and drops
 * the last few centimetres into its seat when it is set.
 */
export const arrival = {
  showEnd: 0.22,
  liftEnd: 0.3,
  placeEnd: 0.55,
  lowerEnd: 0.9,
  settleStart: 0.92,
  /** Heights above the seat in metres: where the lift starts, where the stone hangs, where it stops before settling. */
  liftFrom: 1.1,
  hang: 1.7,
  settle: 0.025,
  /** How far toward the axis it hangs before it is placed, metres. */
  inward: 0.6,
  /** The closing stone hangs this far above its seat at the bottom of the control's travel, then drops into it. */
  closingDrop: 0.05,
} as const;

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The set curve: strong deceleration to a stop. */
function setEase(x: number): number {
  const t = 1 - Math.min(Math.max(x, 0), 1);
  return 1 - t * t * t;
}

export type ArrivalPose = { height: number; inward: number; shown: number };

/** The pose of a stone at arrival progress t (0 to 1). */
export function arrivalAt(t: number, out: ArrivalPose): ArrivalPose {
  out.shown = smooth(0, arrival.showEnd, t);
  if (t < arrival.placeEnd) {
    out.height = arrival.liftFrom + (arrival.hang - arrival.liftFrom) * smooth(0, arrival.liftEnd, t);
    out.inward = arrival.inward * (1 - setEase((t - arrival.liftEnd) / (arrival.placeEnd - arrival.liftEnd)));
    return out;
  }
  out.inward = 0;
  const lowered = setEase((t - arrival.placeEnd) / (arrival.lowerEnd - arrival.placeEnd));
  out.height = (arrival.settle + (arrival.hang - arrival.settle) * (1 - lowered)) * (1 - smooth(arrival.settleStart, 1, t));
  return out;
}

/** The closing stone's pose: lifted and placed by `lift` (0 to 1), then lowered by `lowered` (closingProgress). */
export function closingPoseAt(lift: number, lowered: number, out: ArrivalPose): ArrivalPose {
  arrivalAt(lift * arrival.placeEnd, out);
  if (lift >= 1) out.height = lowered >= 1 ? 0 : arrival.hang + (arrival.closingDrop - arrival.hang) * lowered;
  return out;
}

const pose: ArrivalPose = { height: 0, inward: 0, shown: 0 };

/**
 * Where a template point of a stone is at arrival progress t (its own window; for the closing stone, its lift and
 * place), the closing stone lowered by `lowered`: its seat raised by the pose's height and moved toward the axis
 * along the stone's middle. Returns how much of the stone shows.
 */
export function stoneWorld(stone: Stone, point: TemplatePoint, w: number, t: number, lowered: number, out: Vec3): number {
  stonePoint(stone, point, w, out);
  if (stone.id === closingStone.id) closingPoseAt(t, lowered, pose);
  else arrivalAt(t, pose);
  out.y += pose.height;
  if (stone.kind !== "centre") {
    const middle = stone.start + stone.span / 2;
    out.x -= Math.cos(middle) * pose.inward;
    out.z -= Math.sin(middle) * pose.inward;
  }
  return pose.shown;
}

/** GLSL with the same profile alone, towerRadius(y), for shaders that need the tower's outline but not its stones. */
export const towerProfileGlsl = /* glsl */ `
const float towerBaseLevel = ${float(baseLevel)};
const float towerBaseRadius = ${float(baseRadius)};

float towerRadius(float y) {
  if (y <= towerBaseLevel) return towerBaseRadius;
  return ${float(profileAsymptote)} + ${float(profileK)} / (y - ${float(baseLevel - profileB)});
}
`;

/**
 * GLSL with the same profile and stones: towerRadius(y); stonePoint, which places a template point of a stone from
 * its instance data (stone0: cos and sin of its start angle, its span, inner radius; stone1: its ring's middle
 * radius, bed, course height, tenon; kind 0 centre, 1 ring, 2 facing); stoneArrival and closingPose. The angles
 * inside a stone are small, so their cosine and sine come from series exact to single precision: the GPU's own sine
 * is not (lib/lighthouse/reef.ts).
 */
export const towerGlsl = /* glsl */ `
${towerProfileGlsl}

// cos and sin of an angle within about 1.6 rad, by their series.
vec2 towerTurn(float a) {
  float a2 = a * a;
  float c = 1.0 - a2 / 2.0 * (1.0 - a2 / 12.0 * (1.0 - a2 / 30.0 * (1.0 - a2 / 56.0 * (1.0 - a2 / 90.0 * (1.0 - a2 / 132.0)))));
  float s = a * (1.0 - a2 / 6.0 * (1.0 - a2 / 20.0 * (1.0 - a2 / 42.0 * (1.0 - a2 / 72.0 * (1.0 - a2 / 110.0 * (1.0 - a2 / 156.0))))));
  return vec2(c, s);
}

vec3 stonePoint(vec4 stone0, vec4 stone1, float kind, vec4 point, float w) {
  float y = stone1.y + ${float(inset)} + w * (stone1.z - ${float(2 * inset)});
  if (kind < 0.5) {
    float radius = point.z * (stone1.x - ${float(inset)});
    return vec3(point.x * radius, y, point.y * radius);
  }
  float middle = stone1.x;
  float outer = kind > 1.5 && point.z > 0.99 ? towerRadius(y) : 2.0 * middle - stone0.w;
  float radius = stone0.w + point.z * (outer - stone0.w) + point.w;
  float along = stone1.w < 0.0 ? (1.0 - point.x) * stone0.z - point.y / middle : point.x * stone0.z + point.y / middle;
  vec2 turn = towerTurn(along);
  vec2 direction = vec2(stone0.x * turn.x - stone0.y * turn.y, stone0.y * turn.x + stone0.x * turn.y);
  return vec3(direction.x * radius, y, direction.y * radius);
}

// dr/dy of the outer face at height y.
float towerSlope(float y) {
  if (y <= towerBaseLevel) return 0.0;
  float s = y - ${float(baseLevel - profileB)};
  return ${float(-profileK)} / (s * s);
}

float stoneSetEase(float x) {
  float t = 1.0 - clamp(x, 0.0, 1.0);
  return 1.0 - t * t * t;
}

// The pose at arrival progress t: height above the seat, distance toward the axis, and how much of the stone shows.
vec3 stoneArrival(float t) {
  float shown = smoothstep(0.0, ${float(arrival.showEnd)}, t);
  if (t < ${float(arrival.placeEnd)}) {
    float height = ${float(arrival.liftFrom)} + ${float(arrival.hang - arrival.liftFrom)} * smoothstep(0.0, ${float(arrival.liftEnd)}, t);
    float inward = ${float(arrival.inward)} * (1.0 - stoneSetEase((t - ${float(arrival.liftEnd)}) / ${float(arrival.placeEnd - arrival.liftEnd)}));
    return vec3(height, inward, shown);
  }
  float lowered = stoneSetEase((t - ${float(arrival.placeEnd)}) / ${float(arrival.lowerEnd - arrival.placeEnd)});
  float height = (${float(arrival.settle)} + ${float(arrival.hang - arrival.settle)} * (1.0 - lowered)) * (1.0 - smoothstep(${float(arrival.settleStart)}, 1.0, t));
  return vec3(height, 0.0, shown);
}

vec3 closingPose(float lift, float lowered) {
  vec3 pose = stoneArrival(lift * ${float(arrival.placeEnd)});
  if (lift >= 1.0) pose.x = lowered >= 1.0 ? 0.0 : ${float(arrival.hang)} + ${float(arrival.closingDrop - arrival.hang)} * lowered;
  return pose;
}

// stoneWorld: the point at arrival progress t (closing: 1 for the closing stone, lowered by \`lowered\`); w is how much
// of the stone shows.
vec4 stoneWorld(vec4 stone0, vec4 stone1, float kind, float closing, vec4 point, float w, float t, float lowered) {
  vec3 seat = stonePoint(stone0, stone1, kind, point, w);
  vec3 pose = closing > 0.5 ? closingPose(t, lowered) : stoneArrival(t);
  vec3 world = seat + vec3(0.0, pose.x, 0.0);
  if (kind > 0.5) {
    vec2 turn = towerTurn(0.5 * stone0.z);
    vec2 middle = vec2(stone0.x * turn.x - stone0.y * turn.y, stone0.y * turn.x + stone0.x * turn.y);
    world -= vec3(middle.x, 0.0, middle.y) * pose.y;
  }
  return vec4(world, pose.z);
}
`;
