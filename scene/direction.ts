import type { Vector3 } from "three";
import { at, storyEnd, tide } from "@/lib/beats";
import { highWater, lowWater, tideHeight } from "@/lib/lighthouse/tide";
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

/** The lantern shot's orbit azimuth at sunset (chapter 6); the sun is placed to set right of the tower as seen from it. */
const sunsetAt = at("lantern", 0.7);
const lanternAzimuth = 0.83;

const azimuth: readonly Key[] = [
  [0, -0.35],
  [sunsetAt, lanternAzimuth],
  [storyEnd, Math.PI * 0.5 + 0.35],
];
const distance: readonly Key[] = [[0, 42]];
const height: readonly Key[] = [[0, 10]];
const targetY: readonly Key[] = [[0, 6]];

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

/**
 * The sun over the fictional site: latitude 56° N, declination 8°, solar noon at 12:00, so it rises about 05:10
 * and sets about 18:50. The compass is turned so that, from the lantern shot, the sun sets this far right of
 * the tower, keeping the warm sky on the tower's side and away from the text (docs/ART_DIRECTION.md).
 */
const latitude = (56 * Math.PI) / 180;
const declination = (8 * Math.PI) / 180;
const solarNoon = 12;
const sunsetRightOfTower = 0.15;

/** Local east, north and up components of the sun at an hour angle in radians (afternoon positive). */
function sunLocal(hourAngle: number): readonly [east: number, north: number, up: number] {
  return [
    -Math.cos(declination) * Math.sin(hourAngle),
    Math.sin(declination) * Math.cos(latitude) - Math.cos(declination) * Math.cos(hourAngle) * Math.sin(latitude),
    Math.sin(declination) * Math.sin(latitude) + Math.cos(declination) * Math.cos(hourAngle) * Math.cos(latitude),
  ];
}

/** Compass bearings are clockwise from north (−z); the camera at orbit azimuth a looks along bearing −a. */
const sunsetHourAngle = Math.acos(-Math.tan(latitude) * Math.tan(declination));
const [sunsetEast, sunsetNorth] = sunLocal(sunsetHourAngle);
const compassTurn = -lanternAzimuth + sunsetRightOfTower - Math.atan2(sunsetEast, sunsetNorth);

/** Unit vector toward the sun at this time of day in hours (lib/beats.ts timeOfDay). */
export function sunDirection(hours: number, out: Vector3): Vector3 {
  const [east, north, up] = sunLocal(((hours - solarNoon) * Math.PI) / 12);
  const bearing = Math.atan2(east, north) + compassTurn;
  const horizontal = Math.hypot(east, north);
  return out.set(Math.sin(bearing) * horizontal, up, -Math.cos(bearing) * horizontal).normalize();
}

/** Height fog: density at the sea (per metre) and height scale (metres). Dense at dawn, thinning as the tide falls. */
const fogDensity: readonly Key[] = [
  [0, 0.018],
  [at("low-water", 0.45), 0.009],
  [at("low-water", 0.85), 0.0035],
  [at("foundation", 0.6), 0.0011],
  [at("courses", 0.2), 0.00032],
  [at("lantern", 0.5), 0.00045],
  [at("night", 0), 0.0006],
];
const fogHeight: readonly Key[] = [
  [0, 45],
  [at("low-water", 0.85), 80],
  [at("courses", 0.2), 420],
];

/** How much of the sun-side glow survives the fog. */
const glow: readonly Key[] = [
  [0, 0.3],
  [at("low-water", 0.9), 0.55],
  [at("courses", 0), 1],
];

/** Cloud cover: none above the fog, scattered by day, a broken layer at sunset to catch the colour. */
const cloudCover: readonly Key[] = [
  [at("low-water", 0.9), 0],
  [at("courses", 0), 0.42],
  [at("lantern", 0.3), 0.5],
  [at("night", 0.5), 0.36],
];

export type Air = { fogDensity: number; fogHeight: number; glow: number; cloudCover: number };

export function createAir(): Air {
  return { fogDensity: 0, fogHeight: 0, glow: 0, cloudCover: 0 };
}

/** Fills `out` with the air at this story position. */
export function airAt(position: number, out: Air): Air {
  out.fogDensity = sample(fogDensity, position);
  out.fogHeight = sample(fogHeight, position);
  out.glow = sample(glow, position);
  out.cloudCover = sample(cloudCover, position);
  return out;
}

/**
 * Rock the tide has left dries from the top down: the wet line trails the falling water at this many metres
 * per story unit, so the highest rock dries first and a returning tide wets it again.
 */
const dryingRate = 2.2;
/** Far enough back that the line has fallen from high to low water; sampled in this many steps. */
const dryingWindow = (highWater - lowWater) / dryingRate + 0.25;
const dryingSteps = 96;

/** Height (metres above datum) below which the rock is still wet from the tide at this story position. */
export function wetLine(position: number): number {
  let line = tideHeight(tide(position));
  for (let i = 1; i <= dryingSteps; i += 1) {
    const back = (i / dryingSteps) * dryingWindow;
    line = Math.max(line, tideHeight(tide(position - back)) - dryingRate * back);
  }
  return line;
}
