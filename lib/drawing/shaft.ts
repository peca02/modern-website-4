import { beams, floorBuild, pitchLine, stair, storeys, treads, weightTube } from "@/lib/lighthouse/interior";
import { weightAt, weightProfile } from "@/lib/lighthouse/lantern";
import { jambAngle, openings } from "@/lib/lighthouse/openings";
import { boardLayout, boards } from "@/lib/lighthouse/rooms";
import { bore, courses, masonryTop, solidTop, stones, towerRadius } from "@/lib/lighthouse/tower";
import { simplified, steps, trace, type Point } from "@/lib/drawing/trace";
import { across, acrossAt, behindCut, toward, towardAt } from "@/lib/drawing/view";

/** What the cut shows inside the tower: the bore's far wall with its openings, the stair, the floors, the weight's tube. */

type Span = readonly [from: number, to: number];
const spanOf = (values: readonly number[]): Span => [Math.min(...values), Math.max(...values)];

export const hollow = trace((path) => path.rect([-bore, solidTop], [bore, masonryTop]));

/** The door and the windows in the far wall: the opening at the bore, and through it the outer one's share in view. */
const farOpenings = openings.flatMap((opening) => {
  const sill = courses[opening.course]?.bottom;
  const head = courses[opening.course + opening.courses - 1]?.top;
  if (!behindCut(opening.angle) || sill === undefined || head === undefined) return [];
  const face = towerRadius((sill + head) / 2);
  const jambs = (radius: number) => spanOf(([-1, 1] as const).map((side) => acrossAt(radius, jambAngle(opening, side, radius, bore, face))));
  return [{ sill, head, inner: jambs(bore), outer: jambs(face) }];
});

export const reveals = trace((path) => {
  for (const { sill, head, inner } of farOpenings) path.rect([inner[0], sill], [inner[1], head]);
});

/** An outer opening narrower than this on the sheet is no opening to look through. */
const slit = 0.02;

export const daylight = trace((path) => {
  for (const { sill, head, inner, outer } of farOpenings) {
    const [from, to] = [Math.max(inner[0], outer[0]), Math.min(inner[1], outer[1])];
    if (to - from > slit) path.rect([from, sill], [to, head]);
  }
});

/** The joints of the far wall: every course's bed, broken at the openings, and the ends of its stones. */
export const hollowJoints = trace((path) => {
  const shaft = courses.filter((course) => !course.solid);
  for (const course of shaft.slice(0, -1)) {
    const through = farOpenings.filter(({ sill, head }) => course.top > sill + 1e-6 && course.top < head - 1e-6).map(({ inner }) => inner);
    let from = -bore;
    for (const [left, right] of [...through].sort((a, b) => a[0] - b[0])) {
      if (left > from) path.segment([from, course.top], [left, course.top]);
      from = Math.max(from, right);
    }
    path.segment([from, course.top], [bore, course.top]);
  }
  for (const stone of stones) {
    if (stone.ring !== 1 || courses[stone.course]?.solid !== false || stone.plain[0]) continue;
    const angle = stone.start + stone.cut[0];
    if (towardAt(1, angle) < -0.02) path.segment([acrossAt(bore, angle), stone.bottom], [acrossAt(bore, angle), stone.bottom + stone.height]);
  }
});

/** The treads behind the cut: each its plate, and the rib under its front edge where the view sees it along its length. */
export const stairTreads = trace((path) => {
  for (const tread of treads) {
    if (!behindCut((tread.front + tread.back) / 2)) continue;
    const ends = [stair.inner, bore];
    const [left, right] = spanOf(ends.flatMap((radius) => [acrossAt(radius, tread.front), acrossAt(radius, tread.back)]));
    path.rect([left, tread.top - stair.plate], [right, tread.top]);
    const [from, to] = spanOf(ends.map((radius) => acrossAt(radius, tread.front)));
    if (to - from > slit) path.rect([from, tread.top - stair.plate - stair.rib], [to, tread.top - stair.plate]);
  }
});

/** The handrail along the stair's open edge with a baluster on every tread, unbroken up each flight behind the cut. */
export const stairRails = trace((path) => {
  for (const { index, flight } of storeys) {
    const railAt = (angle: number): Point => [acrossAt(stair.inner, angle), pitchLine(flight, angle) + stair.handrail];
    const rail = steps(flight.start, flight.end, 90).filter(behindCut);
    path.open(simplified(rail.map(railAt), 0.01));
    for (const tread of treads) {
      const angle = (tread.front + tread.back) / 2;
      if (tread.storey === index && behindCut(angle)) path.segment([acrossAt(stair.inner, angle), tread.top], railAt(angle));
    }
  }
});

/** A floor's boards where the cut shows them, as unbroken bands. */
export const floors = trace((path) => {
  for (const { index, floor } of storeys.slice(1)) {
    const ends = boards
      .filter((board) => board.storey === index)
      .map((board) => board.outline.filter(([x, z]) => toward(x, z) < 0.01).map(([x, z]) => Math.min(bore, Math.max(-bore, across(x, z)))))
      .filter((points) => points.length > 1)
      .map(spanOf)
      .sort((a, b) => a[0] - b[0]);
    const bands: Span[] = [];
    for (const [from, to] of ends) {
      const last = bands[bands.length - 1];
      if (last && from <= last[1] + 2 * boardLayout.joint + 0.02) bands[bands.length - 1] = [last[0], Math.max(last[1], to)];
      else bands.push([from, to]);
    }
    for (const [from, to] of bands) path.rect([from, floor - floorBuild.boards], [to, floor]);
  }
});

/** The iron beams behind the cut that carry each floor, from the tube's collar to the wall. */
export const floorBeams = trace((path) => {
  storeys.slice(1).forEach(({ floor }, i) => {
    const top = floor - floorBuild.boards;
    for (const angle of beams[i] ?? []) {
      if (!behindCut(angle)) continue;
      const [from, to] = spanOf([acrossAt(weightTube.collar, angle), acrossAt(bore, angle)]);
      path.rect([from, top - floorBuild.beamDepth], [to, top]);
    }
  });
});

export const tube = trace((path) => path.rect([-weightTube.outer, weightTube.bottom], [weightTube.outer, weightTube.top]));
export const tubeHollow = trace((path) => path.rect([-weightTube.inner, weightTube.bottom], [weightTube.inner, weightTube.top]));

/** The clockwork's weight on its cable, at a winding (0 run down to 100 full): the cable up to the deck, over which the lantern's plates hide it. */
export const weightAtWinding = (wound: number) => ({
  weight: trace((path) => {
    const foot = weightAt(wound);
    const side = weightProfile.map(([r, y]): Point => [r, foot + y]);
    path.closed([...side, ...[...side].reverse().map(([r, y]): Point => [-r, y])]);
  }),
  cable: trace((path) => path.segment([0, weightAt(wound) + 1], [0, masonryTop])),
});
