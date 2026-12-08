import type { AnchorId } from "@/lib/beats";
import { stair, storeys, storeyOf, treads, type Tread } from "@/lib/lighthouse/interior";
import { door, windows, type Opening } from "@/lib/lighthouse/openings";
import { bed, bore, courses, sectionAlong, sectionNormal, type Vec3 } from "@/lib/lighthouse/tower";

/**
 * The model points the labels follow (lib/beats.ts anchorIds), in world metres. Each stands where the cut keeps it in
 * view from its chapter's cameras: the bed at the corner of its floor and wall where the plane cuts it on the side
 * away from the text column, and the first course at the middle of its top, on the axis; in the shaft the door and a
 * window at the middle of their opening in the bore's face, a tread of the flight across the back wall at its open
 * edge, and the weight tube on the axis, inside its opened length.
 */
const firstCourse = courses[0];
if (!firstCourse) throw new Error("the model has no first course");

function polar(angle: number, radius: number, y: number): Vec3 {
  return { x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius };
}

/** The middle of an opening where it meets the bore. */
function openingPoint(opening: Opening): Vec3 {
  const sill = courses[opening.course]?.bottom ?? 0;
  const head = courses[opening.course + opening.courses - 1]?.top ?? sill;
  return polar(opening.angle, bore, (sill + head) / 2);
}

/** Plan angle of the back of the kept half, straight across the bore from the cut. */
const back = Math.atan2(sectionNormal[1], sectionNormal[0]) + Math.PI;
const turn = 2 * Math.PI;
const fromBack = (angle: number) => Math.abs((((angle - back) % turn) + turn * 1.5) % turn - turn / 2);

const water = storeys.find((storey) => storey.id === "water");
const backTread = treads
  .filter((tread) => tread.storey === water?.index)
  .reduce<Tread | undefined>(
    (best, tread) => (!best || fromBack((tread.front + tread.back) / 2) < fromBack((best.front + best.back) / 2) ? tread : best),
    undefined,
  );
if (!backTread) throw new Error("the water storey has no flight");

const store = storeys.find((storey) => storey.id === "store");
if (!store) throw new Error("the model has no store storey");

const bedroomWindow = windows.find((opening) => storeyOf(opening)?.id === "bedroom");
if (!bedroomWindow) throw new Error("the bedroom has no window");

export const anchorPoints: Readonly<Record<AnchorId, Readonly<Vec3>>> = {
  bed: { x: sectionAlong[0] * bed.radius, y: bed.floor, z: sectionAlong[1] * bed.radius },
  "first-course": { x: 0, y: firstCourse.top, z: 0 },
  door: openingPoint(door),
  stair: polar((backTread.front + backTread.back) / 2, stair.inner, backTread.top),
  "weight-tube": { x: 0, y: (store.floor + store.ceiling) / 2, z: 0 },
  windows: openingPoint(bedroomWindow),
};
