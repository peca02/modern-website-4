import { jambAngle, openings } from "@/lib/lighthouse/openings";
import { cornice } from "@/lib/lighthouse/lantern";
import { bore, courses, masonryTop, stones, towerRadius } from "@/lib/lighthouse/tower";
import { simplified, steps, trace, type Point } from "@/lib/drawing/trace";
import { acrossAt, towardAt } from "@/lib/drawing/view";

/** The whole tower from outside, seen from where its cut faced, its foot under the water. */
const foot = 2.8;
const heights = steps(foot, masonryTop, 24);

const meridian = (share: number, tolerance: number) => simplified(heights.map((y): Point => [towerRadius(y) * share, y]), tolerance);

export const outline = trace((path) => path.closed([...meridian(-1, 0.008), ...meridian(1, 0.008).reverse()]));

/** The light falls across the round face from the right: every shade lies over all of the face to the right of its edge. */
const shadeCount = 6;
export const shades = Array.from({ length: shadeCount }, (_, k) => {
  const edge = Math.sin(-Math.PI / 2 + (Math.PI * (k + 1)) / (shadeCount + 1));
  return trace((path) => path.closed([...meridian(edge, 0.02), ...meridian(1, 0.008).reverse()]));
});

/** Under the gallery's cornice the courses stand in the open; near its sides the face turns too far away for a joint to show. */
const showing = (angle: number) => towardAt(1, angle) > 0.12;
const inOpen = (top: number) => top > foot && top < cornice.bottom;

export const faceJoints = trace((path) => {
  for (const course of courses) if (inOpen(course.top)) path.segment([-towerRadius(course.top), course.top], [towerRadius(course.top), course.top]);
  for (const stone of stones) {
    const top = stone.bottom + stone.height;
    const angle = stone.start + stone.cut[1];
    if (stone.kind !== "facing" || stone.plain[0] || !inOpen(top) || stone.bottom < foot || !showing(angle)) continue;
    path.segment([acrossAt(towerRadius(stone.bottom), angle), stone.bottom], [acrossAt(towerRadius(top), angle), top]);
  }
});

export const faceOpenings = trace((path) => {
  for (const opening of openings) {
    const sill = courses[opening.course]?.bottom;
    const head = courses[opening.course + opening.courses - 1]?.top;
    if (sill === undefined || head === undefined || !showing(opening.angle)) continue;
    const face = towerRadius((sill + head) / 2);
    const [a, b] = ([-1, 1] as const).map((side) => acrossAt(face, jambAngle(opening, side, face, bore, face)));
    if (a !== undefined && b !== undefined) path.rect([Math.min(a, b), sill], [Math.max(a, b), head]);
  }
});
