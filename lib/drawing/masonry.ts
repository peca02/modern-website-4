import { deck, hatches, within } from "@/lib/lighthouse/interior";
import { cornice, corniceRadius, deckBuild } from "@/lib/lighthouse/lantern";
import { bed, bore, courses, dowel, masonryTop, ringJoints, ringStoneOutline, sectionAlong, solidCourses, solidTop, stonePoint, stones, templateEnds, towerRadius, type Course } from "@/lib/lighthouse/tower";
import { simplified, steps, trace, type Point, type Trace } from "@/lib/drawing/trace";
import { across, acrossAt, toward, towardAt } from "@/lib/drawing/view";

/** The cut masonry: the faces the section's plane leaves, in parts that stand for how far the build has come. */

const face = (from: number, to: number, side: 1 | -1) => simplified(steps(from, to, 120).map((y): Point => [side * towerRadius(y), y]), 0.008);

/** The solid base's outline up to a course's top. */
const solidOutline = (top: number) =>
  trace((path) => path.closed([...face(bed.floor, top, 1), ...face(bed.floor, top, -1).reverse()]));

export const firstCourseOutline = solidOutline(courses[0]?.top ?? bed.floor);
export const baseOutline = solidOutline(solidTop);
/** The whole tower's wall, the hollow bore open at the top. */
export const wallOutline = trace((path) =>
  path.closed([...face(bed.floor, masonryTop, 1), [bore, masonryTop], [bore, solidTop], [-bore, solidTop], [-bore, masonryTop], ...face(bed.floor, masonryTop, -1).reverse()]),
);

/** The cornice's curved underside, from the tower's face out. */
const cove = simplified(steps(cornice.bottom, cornice.top - cornice.fascia, 40).map((y): Point => [corniceRadius(y), y]), 0.006);

/** The gallery's cornice and the deck, which the plane opens where it crosses the deck's hatch. */
export const crownOutline = trace((path) => {
  const hatch = hatches[hatches.length - 1];
  const east = Math.atan2(sectionAlong[1], sectionAlong[0]);
  for (const side of [1, -1] as const) {
    const facing = side > 0 ? east : east + Math.PI;
    const edge = hatch && within(facing, hatch.from, hatch.to) ? hatch.inner : bore;
    path.closed(
      [[towerRadius(cornice.bottom), cornice.bottom], ...cove, [cornice.edge, cornice.top], [towerRadius(cornice.top), cornice.top]].map(([r = 0, y = 0]): Point => [side * r, y]),
    );
    path.rect([side * deckBuild.hole, deck.underside], [side * edge, deck.top]);
  }
});

/** The gallery as it stands from outside. */
export const galleryOutline = trace((path) => {
  const right: Point[] = [...cove, [cornice.edge, cornice.top]];
  path.closed([...right, ...[...right].reverse().map(([r, y]): Point => [-r, y])]);
});

/** The joints between rings in a course's cut face. */
function ringJointsOf(path: Trace, course: Course): void {
  const joints = ringJoints(course).slice(course.solid ? 0 : 1, -1);
  for (const r of joints) for (const side of [1, -1]) path.segment([side * r, course.bottom], [side * r, course.top]);
}

/** The bed joint a course lies on, across the whole face below the bore and across the wall's two sides beside it. */
function bedJointOf(path: Trace, course: Course): void {
  const r = towerRadius(course.bottom);
  if (course.solid) path.segment([-r, course.bottom], [r, course.bottom]);
  else for (const side of [-1, 1]) path.segment([side * bore, course.bottom], [side * r, course.bottom]);
}

const jointsOf = (from: number, to: number) =>
  trace((path) => {
    for (const course of courses.slice(from, to)) {
      if (course.index > 0) bedJointOf(path, course);
      ringJointsOf(path, course);
    }
  });

/** The dowels a course stands on: one through every ring's bed joint, and one on the axis for the centre stone. */
const dowelsOf = (from: number, to: number) =>
  trace((path) => {
    for (const course of courses.slice(Math.max(1, from), to)) {
      const joints = ringJoints(course);
      const middles = joints.slice(1).map((outer, i) => (outer + (joints[i] ?? 0)) / 2);
      const places = [...(course.solid ? [0] : []), ...middles.flatMap((r) => [r, -r])];
      for (const r of places) path.rect([r - dowel.radius, course.bottom - dowel.length / 2], [r + dowel.radius, course.bottom + dowel.length / 2]);
    }
  });

export const firstCourseJoints = jointsOf(0, 1);
export const baseJoints = jointsOf(1, solidCourses);
export const shaftJoints = jointsOf(solidCourses, courses.length);
export const baseDowels = dowelsOf(1, solidCourses);
export const shaftDowels = dowelsOf(solidCourses, courses.length);

/** A course from above, its dovetails locked into each other, the cut's side toward the foot of the sheet. */
export type Plan = { readonly outline: string; readonly joints: string; readonly dowels: string; readonly radius: number };

/** How many straight pieces an arc of a stone's outline takes where only its end with the tenon is drawn. */
const arcPieces = 1;

export function planOf(index: number): Plan {
  const course = courses[index];
  if (!course) throw new Error(`no course ${index} to draw from above`);
  const radius = towerRadius(course.top);
  const laid = stones.filter((stone) => stone.course === index);
  const at = { x: 0, y: 0, z: 0 };
  const joints = trace((path) => {
    for (const r of ringJoints(course).slice(0, -1)) path.circle([0, 0], r);
    for (const stone of laid) {
      if (stone.kind === "centre") continue;
      // Each joint once: the end with the tenon, from the inner arc's last point to the outer arc's first.
      const end = ringStoneOutline(arcPieces, stone.kind === "facing", templateEnds(stone)).slice(arcPieces, arcPieces + 6);
      path.open(
        end.map((point): Point => {
          stonePoint(stone, point, 1, at);
          return [across(at.x, at.z), -toward(at.x, at.z)];
        }),
      );
    }
  });
  const dowels = trace((path) => {
    path.dot([0, 0]);
    for (const stone of laid) {
      const middle = (stone.inner + Math.min(stone.outer, radius)) / 2;
      for (const angle of stone.kind === "centre" ? [] : stone.dowels) path.dot([acrossAt(middle, angle), -towardAt(middle, angle)]);
    }
  });
  return { outline: trace((path) => path.circle([0, 0], radius)), joints, dowels, radius };
}

