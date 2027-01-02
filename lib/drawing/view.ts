import { shapePoints, type Shape } from "@/lib/lighthouse/solids";
import { sectionAlong, sectionNormal } from "@/lib/lighthouse/tower";
import { hull, simplified, type Point } from "@/lib/drawing/trace";

/**
 * The drawings' one view: straight into the cut, without perspective, as an engineer's sectional drawing. A point of the
 * plan (x, z) lies so many metres across and so many toward the eye, past the section's plane; what stands behind the
 * plane is the kept half the cut shows.
 */
export const across = (x: number, z: number) => x * sectionAlong[0] + z * sectionAlong[1];
export const toward = (x: number, z: number) => x * sectionNormal[0] + z * sectionNormal[1];

/** The same for a point at this distance from the axis and plan angle. */
export const acrossAt = (radius: number, angle: number) => radius * across(Math.cos(angle), Math.sin(angle));
export const towardAt = (radius: number, angle: number) => radius * toward(Math.cos(angle), Math.sin(angle));

export const behindCut = (angle: number) => towardAt(1, angle) < 0;

/** A solid as the view shows it: its outline, the upright edge of a box seen on its corner, and its nearest point's depth. */
export type Seen = { readonly outline: readonly Point[]; readonly edge: readonly Point[]; readonly depth: number };

/** A box seen nearly square on shows no corner: the edge would stand this close to its side. */
const narrowFace = 0.04;

export function seen(shape: Shape): Seen {
  if (shape.kind === "box") {
    const [x, y, z] = shape.centre;
    const [length, height, width] = shape.size;
    const [c, s] = [Math.cos(shape.yaw), Math.sin(shape.yaw)];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a = 0, b = 0]) => {
      const [px, pz] = [x + (a * length * c - b * width * s) / 2, z + (a * length * s + b * width * c) / 2];
      return { at: across(px, pz), depth: toward(px, pz) };
    });
    const left = Math.min(...corners.map((corner) => corner.at));
    const right = Math.max(...corners.map((corner) => corner.at));
    const nearest = corners.reduce((best, corner) => (corner.depth > best.depth ? corner : best));
    const [low, high] = [y - height / 2, y + height / 2];
    const showsCorner = nearest.at - left > narrowFace && right - nearest.at > narrowFace;
    return {
      outline: [[left, low], [right, low], [right, high], [left, high]],
      edge: showsCorner ? [[nearest.at, low], [nearest.at, high]] : [],
      depth: nearest.depth,
    };
  }
  const points = shapePoints(shape, 0.06);
  const outline = hull(points.map(([x, y, z]): Point => [across(x, z), y]));
  const [first] = outline;
  return {
    outline: first ? simplified([...outline, first], 0.006).slice(0, -1) : [],
    edge: [],
    depth: Math.max(...points.map(([x, , z]) => toward(x, z))),
  };
}
