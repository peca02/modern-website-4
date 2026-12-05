import { at, storyEnd } from "@/lib/beats";
import { sample, type Key } from "@/lib/track";

/**
 * All scene timing: keyframe tracks over the story position, like a shot list. Story camera moves
 * (azimuth, distance, height, target) are the same on every screen; framing per screen shape is a lens
 * shift (setViewOffset) plus a field of view, so the subject looks the same and only stands elsewhere.
 */

export type Shape = "wide" | "portrait";

export type Shot = {
  /** Orbit around the tower's axis in radians; 0 looks from +z toward the axis. */
  azimuth: number;
  distance: number;
  height: number;
  /** Height of the point on the axis the camera looks at. */
  targetY: number;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Where the view's centre lands on screen, as a fraction of the viewport from its centre (x right, y up). */
  shiftX: number;
  shiftY: number;
};

type PerShape = Readonly<Record<Shape, readonly Key[]>>;

/** The climb is first person and centred; the subject returns right of centre (wide) or up (portrait) for Night. */
const climbIn = at("climb", 0);
const climbCentred = at("climb", 0.12);
const climbOut = at("climb", 0.92);
const nightFramed = at("night", 0.05);
/** Holdfast closes centred: the subject on the vertical axis above the text, a little wider. */
const closingIn = at("landfall", 0.9);
const closingFramed = at("holdfast", 0.1);

const azimuth: readonly Key[] = [
  [0, -0.35],
  [storyEnd, Math.PI * 0.5 + 0.35],
];
const distance: readonly Key[] = [[0, 26]];
const height: readonly Key[] = [[0, 3.5]];
const targetY: readonly Key[] = [[0, 3.2]];

const fov: PerShape = {
  wide: [
    [closingIn, 32],
    [closingFramed, 38],
  ],
  portrait: [
    [closingIn, 44],
    [closingFramed, 52],
  ],
};

const shiftX: PerShape = {
  wide: [
    [climbIn, 0.2],
    [climbCentred, 0],
    [climbOut, 0],
    [nightFramed, 0.2],
    [closingIn, 0.2],
    [closingFramed, 0],
  ],
  portrait: [[0, 0]],
};

const shiftY: PerShape = {
  wide: [
    [closingIn, 0],
    [closingFramed, 0.14],
  ],
  portrait: [
    [climbIn, 0.18],
    [climbCentred, 0],
    [climbOut, 0],
    [nightFramed, 0.18],
    [closingIn, 0.18],
    [closingFramed, 0.22],
  ],
};

export function createShot(): Shot {
  return { azimuth: 0, distance: 0, height: 0, targetY: 0, fov: 0, shiftX: 0, shiftY: 0 };
}

/** Fills `out` with the shot at this story position, so the Director allocates nothing per frame. */
export function shotAt(position: number, shape: Shape, out: Shot): Shot {
  out.azimuth = sample(azimuth, position, "linear");
  out.distance = sample(distance, position);
  out.height = sample(height, position);
  out.targetY = sample(targetY, position);
  out.fov = sample(fov[shape], position);
  out.shiftX = sample(shiftX[shape], position);
  out.shiftY = sample(shiftY[shape], position);
  return out;
}
