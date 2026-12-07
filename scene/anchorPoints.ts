import type { AnchorId } from "@/lib/beats";
import { bed, courses, sectionAlong, type Vec3 } from "@/lib/lighthouse/tower";

/**
 * The model points the labels follow (lib/beats.ts anchorIds), in world metres. Both stand in the section plane, so
 * the cut keeps them in view from the build's cameras: the bed at the corner of its floor and wall where the plane
 * cuts it on the side away from the text column, and the first course at the middle of its top, on the axis.
 */
const firstCourse = courses[0];
if (!firstCourse) throw new Error("the model has no first course");

export const anchorPoints: Readonly<Record<AnchorId, Readonly<Vec3>>> = {
  bed: { x: sectionAlong[0] * bed.radius, y: bed.floor, z: sectionAlong[1] * bed.radius },
  "first-course": { x: 0, y: firstCourse.top, z: 0 },
};
