import { lensSections } from "./lantern.ts";
import { waveCount, waves, type Vec3 } from "./sea.ts";

/**
 * The ship of Landfall (docs/ART_DIRECTION.md, Signature moments 6): where she lies, her hull as far as the visitor
 * sees it from her port rail, and how she rides the same waves the sea draws. Her own frame: x to starboard, y up from
 * still water, z aft, metres, with the eye's station abreast of z = 0. Bearings are compass bearings in radians,
 * clockwise from north (−z), so a heading b points along (sin b, −cos b) in world x and z.
 */

const degree = Math.PI / 180;

/** How far from the tower the visitor stands, metres: the tower is lost in the haze, its light is not. */
const stationDistance = 4000;

/**
 * The bearing from the tower on which she lies, as a plan angle: the axis of the lens's westernmost panel at rest, so
 * the light shows to her whenever the lens stands there, a frozen clock's frames included.
 */
const stationAngle = Math.max(...lensSections.filter((section) => section.kind === "panel").map((section) => section.centre));

/** The eye's place on still water, and the bearing from it to the tower. */
export const shipStation = {
  distance: stationDistance,
  angle: stationAngle,
  x: Math.cos(stationAngle) * stationDistance,
  z: Math.sin(stationAngle) * stationDistance,
  toTower: Math.atan2(-Math.cos(stationAngle), Math.sin(stationAngle)),
} as const;

/** The visitor looks this far left of the tower at first, so its light stands among the others; the ship heads this far right of that look. */
const lookLeft = 9.5 * degree;
const headingRight = 10 * degree;

/** The first look and heading; the turn toward safe water, to starboard, brings the tower onto the look's axis. */
export const shipCourse = {
  look: shipStation.toTower - lookLeft,
  heading: shipStation.toTower - lookLeft + headingRight,
  turn: lookLeft,
} as const;

/** The hull above water, metres. */
export const shipHull = {
  /** Half the breadth inside the rail's middle line amidships, and how far ahead of the eye the stem stands. */
  halfBreadth: 4.2,
  stem: 17,
  /** Aft of the eye's station: how far the hull is drawn (nothing beyond shows), and where amidships lies. */
  aft: 7,
  midship: 9,
  /** The deck amidships over still water, its rise to the stem and its crown (camber) at the middle line. */
  deck: 3.35,
  sheer: 0.8,
  camber: 0.09,
  /** The rail's top over the deck. */
  rail: 1.1,
  /** The waterplane she floats on, for how she answers the waves. */
  waterplane: { length: 52, beam: 8.5 },
} as const;

/** The eye on the still, upright ship: a standing person's height over the deck, this far inside the port rail. */
const eyeOverDeck = 1.65;
const eyeInboard = 0.4;

/** Half the hull's breadth `aft` metres behind the stem: round in the bow, full before it reaches the eye. */
export function hullBreadth(aft: number): number {
  const rest = 1 - Math.min(Math.max(aft / shipHull.stem, 0), 1);
  return shipHull.halfBreadth * (1 - rest ** 2.2);
}

/** The deck's height over still water at its edge, `aft` metres behind the stem: level at the eye, rising to the stem. */
export function hullDeck(aft: number): number {
  const rest = Math.max(1 - aft / shipHull.stem, 0);
  return shipHull.deck + shipHull.sheer * rest * rest;
}

export const shipEye: Readonly<Vec3> = { x: -(shipHull.halfBreadth - eyeInboard), y: shipHull.deck + eyeOverDeck, z: 0 };

/**
 * How she lies now: how far she has made way ahead of her station along her heading (metres), her heading, her rise on
 * the swell (metres), her pitch (bow up) and her roll (starboard down), in radians.
 */
export type ShipAttitude = { ahead: number; heading: number; heave: number; pitch: number; roll: number };

/** A ship rolls near her own period, so the swell rolls her more than its slope alone would. */
const rollGain = 2;

const sinc = (u: number) => (Math.abs(u) < 1e-4 ? 1 - (u * u) / 6 : Math.sin(u) / u);
/** The slope of the plane fitted to a wave across a span, as a share of the wave's own slope; u is the wavenumber times half the span. */
const slopeShare = (u: number) => (Math.abs(u) < 1e-2 ? 1 - (u * u) / 10 : (3 * (Math.sin(u) - u * Math.cos(u))) / (u * u * u));

/** Where amidships lies on still water: she turns about the eye's station, so her turn does not carry the visitor off, and makes way along her heading. */
function amidships({ ahead, heading }: ShipAttitude, out: Vec3): Vec3 {
  const x = shipEye.x;
  const z = shipEye.z - shipHull.midship;
  out.x = shipStation.x + ahead * Math.sin(heading) - (x * Math.cos(heading) - z * Math.sin(heading));
  out.y = 0;
  out.z = shipStation.z - ahead * Math.cos(heading) - (x * Math.sin(heading) + z * Math.cos(heading));
  return out;
}

const rideScratch: Vec3 = { x: 0, y: 0, z: 0 };
const pointScratch: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * Sets her heave, pitch and roll at `time` (seconds) on the first `count` waves at this sea state (lib/lighthouse/sea.ts,
 * the waves the sea draws): the plane that fits the surface best over her waterplane, wave by wave in closed form, so
 * swell longer than the hull carries her and shorter waves pass under it.
 */
export function rideWaves(out: ShipAttitude, time: number, count: number, amplitude: number): ShipAttitude {
  const { length, beam } = shipHull.waterplane;
  const aheadX = Math.sin(out.heading);
  const aheadZ = -Math.cos(out.heading);
  const middle = amidships(out, rideScratch);
  let heave = 0;
  let ahead = 0;
  let starboard = 0;
  const n = Math.min(count, waveCount);
  for (let i = 0; i < n; i += 1) {
    const wave = waves[i];
    if (!wave) break;
    const along = wave.k * (wave.dirX * aheadX + wave.dirZ * aheadZ);
    const across = wave.k * (wave.dirZ * aheadX - wave.dirX * aheadZ);
    const u = (along * length) / 2;
    const v = (across * beam) / 2;
    const theta = wave.k * (wave.dirX * middle.x + wave.dirZ * middle.z) + wave.phase - wave.omega * time;
    const a = wave.amplitude * amplitude;
    heave += a * Math.cos(theta) * sinc(u) * sinc(v);
    ahead -= a * Math.sin(theta) * along * slopeShare(u) * sinc(v);
    starboard -= a * Math.sin(theta) * across * sinc(u) * slopeShare(v);
  }
  out.heave = heave;
  out.pitch = Math.atan(ahead);
  out.roll = -Math.atan(rollGain * starboard);
  return out;
}

/** Turns a direction in the ship's frame into the world, `share` of her pitch and roll taken (1: as the deck moves). */
export function shipTurned(x: number, y: number, z: number, attitude: ShipAttitude, share: number, out: Vec3): Vec3 {
  const pitch = attitude.pitch * share;
  const roll = attitude.roll * share;
  const x1 = x * Math.cos(roll) + y * Math.sin(roll);
  const y1 = y * Math.cos(roll) - x * Math.sin(roll);
  const y2 = y1 * Math.cos(pitch) - z * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + z * Math.cos(pitch);
  out.x = x1 * Math.cos(attitude.heading) - z2 * Math.sin(attitude.heading);
  out.y = y2;
  out.z = x1 * Math.sin(attitude.heading) + z2 * Math.cos(attitude.heading);
  return out;
}

/** A point of the ship in the world, with still water at this height: she pitches and rolls about amidships at the waterline. */
export function shipPoint(x: number, y: number, z: number, attitude: ShipAttitude, still: number, out: Vec3): Vec3 {
  const middle = amidships(attitude, pointScratch);
  shipTurned(x, y, z - shipHull.midship, attitude, 1, out);
  out.x += middle.x;
  out.y += still + attitude.heave;
  out.z += middle.z;
  return out;
}
